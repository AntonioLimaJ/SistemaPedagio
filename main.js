const { app, BrowserWindow, ipcMain } = require('electron');
const path = require('path');
const fs = require('fs');
const { SerialPort } = require('serialport');
const { ReadlineParser } = require('@serialport/parser-readline');

let mainWindow;
let port;

// Caminho do Banco de Dados
const DB_PATH = path.join(app.getPath('userData'), 'users.json');

// --- FUNÇÕES DE BANCO DE DADOS ---
function loadUsers() {
    if (!fs.existsSync(DB_PATH)) return [];
    try {
        return JSON.parse(fs.readFileSync(DB_PATH));
    } catch {
        return [];
    }
}

function saveUsers(users) {
    fs.writeFileSync(DB_PATH, JSON.stringify(users, null, 2));
}

function createWindow() {
    mainWindow = new BrowserWindow({
        width: 1280,
        height: 850,
        webPreferences: {
            preload: path.join(__dirname, 'preload.js'),
            contextIsolation: true,
            nodeIntegration: false
        }
    });
    mainWindow.loadFile('index.html');
}

// --- IPC HANDLERS (COMUNICAÇÃO) ---

// 1. CRUD de Usuários
ipcMain.handle('get-users', () => loadUsers());

ipcMain.handle('save-user', (event, user) => {
    const users = loadUsers();
    // Procura se já existe pelo RFID
    const index = users.findIndex(u => u.rfid === user.rfid);
    
    if (index >= 0) {
        users[index] = user; // Edita existente
    } else {
        users.push(user); // Cria novo
    }
    
    saveUsers(users);
    return true;
});

ipcMain.handle('delete-user', (event, rfid) => {
    let users = loadUsers();
    users = users.filter(u => u.rfid !== rfid);
    saveUsers(users);
    return true;
});

// 2. Lógica de Pagamento Automático
ipcMain.handle('process-payment', (event, { rfid, amount }) => {
    const users = loadUsers();
    const user = users.find(u => u.rfid === rfid);

    if (!user) {
        return { success: false, msg: 'Tag Não Cadastrada' };
    }
    
    if (user.balance < amount) {
        return { success: false, msg: 'Saldo Insuficiente', balance: user.balance };
    }

    // Deduz o saldo
    user.balance -= amount;
    saveUsers(users); // Salva no arquivo
    
    return { 
        success: true, 
        msg: 'Pagamento Aprovado', 
        newBalance: user.balance, 
        name: user.name 
    };
});

// --- COMUNICAÇÃO ARDUINO ---
ipcMain.handle('list-ports', async () => await SerialPort.list());

ipcMain.handle('connect-arduino', (event, path) => {
    try {
        // Se já houver porta aberta, fecha antes de abrir outra
        if (port && port.isOpen) {
            port.close();
        }

        port = new SerialPort({ path: path, baudRate: 9600 });
        const parser = port.pipe(new ReadlineParser({ delimiter: '\n' }));
        
        // Evento de abertura
        port.on('open', () => {
            console.log('Porta serial aberta:', path);
        });

        // Recebimento de dados
        parser.on('data', (line) => {
            try {
                // Filtra linhas vazias ou ruído
                if(line.trim().startsWith('{')) {
                    const data = JSON.parse(line);
                    if(mainWindow) {
                        mainWindow.webContents.send('arduino-data', data);
                    }
                }
            } catch (e) {
                console.log("Erro ao processar JSON do Arduino:", line);
            }
        });

        return true;
    } catch (err) {
        console.error("Erro ao conectar:", err);
        return false;
    }
});

ipcMain.on('send-command', (event, command) => {
    if (port && port.isOpen) {
        port.write(JSON.stringify(command) + '\n');
    }
});

app.whenReady().then(createWindow);

app.on('window-all-closed', () => {
    if (process.platform !== 'darwin') app.quit();
});