// --- CONFIGURAÇÕES GLOBAIS ---
const TOLL_PRICE = 5.00; // Valor a cobrar
let userDatabase = [];   // Cache local dos usuários

// Configuração das Cabines
const booths = [
    { id: 1, type: 'Sem Parar', icon: 'ph-car-profile', label: 'Expresso 01' },
    { id: 2, type: 'Sem Parar', icon: 'ph-car-profile', label: 'Expresso 02' },
    { id: 3, type: 'Manual', icon: 'ph-hand-coins', label: 'Manual 01' },
    { id: 4, type: 'Manual', icon: 'ph-hand-coins', label: 'Manual 02' },
    { id: 5, type: 'Caminhão', icon: 'ph-truck', label: 'Carga Pesada', hasAxle: true }
];

// --- INICIALIZAÇÃO DO SISTEMA ---
async function init() {
    startClock();       // <--- INICIA O RELÓGIO
    renderBooths();     // Desenha as cabines
    refreshUserList();  // Carrega o banco de dados
    
    // Carrega portas seriais
    const ports = await window.api.listPorts();
    const select = document.getElementById('port-select');
    if(ports.length > 0) {
        select.innerHTML = ports.map(p => `<option value="${p.path}">${p.path}</option>`).join('');
    } else {
        select.innerHTML = '<option>Sem portas</option>';
    }
}

// --- FUNÇÃO DO RELÓGIO ---
function startClock() {
    // Atualiza imediatamente
    updateTime();
    // E depois a cada 1 segundo
    setInterval(updateTime, 1000);
}

function updateTime() {
    const now = new Date();
    const timeString = now.toLocaleTimeString('pt-BR');
    const el = document.getElementById('clock');
    if(el) el.innerText = timeString;
}

// --- NAVEGAÇÃO ENTRE TELAS ---
window.showScreen = (screenName) => {
    // Esconde todas
    document.querySelectorAll('.screen').forEach(s => s.style.display = 'none');
    // Mostra a desejada
    const target = document.getElementById(`screen-${screenName}`);
    if(target) target.style.display = 'block';
    
    // Atualiza botões do menu
    document.querySelectorAll('.nav-btn').forEach(b => b.classList.remove('active'));
    // Encontra o botão clicado (truque para pegar o elemento que disparou o evento)
    const btn = event.currentTarget || document.querySelector(`button[onclick="showScreen('${screenName}')"]`);
    if(btn) btn.classList.add('active');
};

// --- PROCESSAMENTO DE DADOS (ARDUINO) ---
window.api.onData(async (data) => {
    console.log("Arduino:", data);

    // 1. RFID e PAGAMENTO
    if (data.type === 'rfid' && data.card) {
        // Processa pagamento no Back-end
        const result = await window.api.processPayment({ 
            rfid: data.card, 
            amount: TOLL_PRICE 
        });

        const rfidLabel = document.getElementById(`rfid-${data.booth}`);
        
        if (result.success) {
            // SUCESSO
            if(rfidLabel) rfidLabel.innerHTML = `<span style="color:#10b981; font-weight:bold;">${result.name}<br>Saldo: R$${result.newBalance.toFixed(2)}</span>`;
            
            // Abre portão visual e físico
            updateGateUI(data.booth, true); 
            window.api.send({ cmd: "GATE", id: data.booth, action: "open" });
            
            // Atualiza tabela se estiver aberta
            refreshUserList(); 
        } else {
            // FALHA (Saldo ou Não Cadastrado)
            if(rfidLabel) rfidLabel.innerHTML = `<span style="color:#ef4444; font-weight:bold;">${result.msg}</span>`;
            
            // Pisca alerta de fraude/erro
            const card = document.getElementById(`card-${data.booth}`);
            if(card) {
                card.style.borderColor = "#ef4444";
                setTimeout(() => card.style.borderColor = "#3f3f46", 2000);
            }
            
            // Manda alerta para o Arduino (Opcional)
            // window.api.send({ cmd: "ALARM", id: data.booth }); 
        }
    }

    // 2. SENSOR DE PRESENÇA
    if (data.type === 'sensor') {
        const el = document.getElementById(`sensor-${data.booth}`);
        if(el) {
            el.innerText = data.active ? "OCUPADO" : "LIVRE";
            el.style.color = data.active ? "var(--warning)" : "var(--text-muted)";
        }
    }

    // 3. CONTADOR DE EIXOS
    if (data.type === 'axle') {
        const axleVal = document.getElementById('axle-val');
        const axlePrice = document.getElementById('axle-price');
        if(axleVal && axlePrice) {
            axleVal.innerText = data.count;
            axlePrice.innerText = `R$ ${(data.count * 5).toFixed(2)}`;
        }
    }
});

// --- GERENCIAMENTO DE USUÁRIOS (CRUD) ---

async function refreshUserList() {
    userDatabase = await window.api.getUsers();
    const tbody = document.getElementById('user-list');
    if(!tbody) return;

    tbody.innerHTML = userDatabase.map(u => `
        <tr>
            <td>${u.name}</td>
            <td><code style="background:#333; padding:2px 5px; border-radius:4px; color:#fff;">${u.rfid}</code></td>
            <td style="font-weight:bold; color: ${u.balance < 5 ? '#ef4444' : '#10b981'}">R$ ${parseFloat(u.balance).toFixed(2)}</td>
            <td>
                <button class="btn-edit" onclick="editUser('${u.rfid}')"><i class="ph-bold ph-pencil"></i></button>
                <button class="btn-delete" onclick="removeUser('${u.rfid}')"><i class="ph-bold ph-trash"></i></button>
            </td>
        </tr>
    `).join('');
}

window.saveUser = async () => {
    const name = document.getElementById('inp-name').value;
    const rfid = document.getElementById('inp-rfid').value;
    const balance = parseFloat(document.getElementById('inp-balance').value);

    if(!name || !rfid || isNaN(balance)) return alert("Preencha todos os campos corretamente!");

    await window.api.saveUser({ name, rfid, balance });
    clearForm();
    refreshUserList();
    alert("Usuário salvo com sucesso!");
};

window.removeUser = async (rfid) => {
    if(confirm(`Tem certeza que deseja remover o usuário com tag ${rfid}?`)) {
        await window.api.deleteUser(rfid);
        refreshUserList();
    }
};

window.editUser = (rfid) => {
    const user = userDatabase.find(u => u.rfid === rfid);
    if(user) {
        document.getElementById('inp-name').value = user.name;
        document.getElementById('inp-rfid').value = user.rfid;
        document.getElementById('inp-rfid').disabled = true; // Bloqueia ID na edição
        document.getElementById('inp-balance').value = user.balance;
        // Se estivermos em outra tela, força ir para a de usuários? Já estamos nela se clicou no botão.
    }
};

window.clearForm = () => {
    document.getElementById('inp-name').value = '';
    const rfidInp = document.getElementById('inp-rfid');
    rfidInp.value = '';
    rfidInp.disabled = false;
    document.getElementById('inp-balance').value = '';
};

// --- INTERFACE (RENDERIZAÇÃO E CONTROLES) ---

function renderBooths() {
    const container = document.getElementById('booth-container');
    if(!container) return;

    container.innerHTML = booths.map(b => `
        <div class="card" id="card-${b.id}">
            <div class="card-header">
                <span class="card-title"><i class="ph-fill ${b.icon}"></i> ${b.label}</span>
                <div id="led-${b.id}" class="indicator"></div>
            </div>
            
            <div class="card-body" style="display:flex; flex-direction:column; gap:10px;">
                <div class="data-row">
                    <span>Cancela</span>
                    <span id="gate-txt-${b.id}" class="data-val closed">FECHADA</span>
                </div>
                <div class="data-row">
                    <span>Sensor</span>
                    <span id="sensor-${b.id}" class="data-val">---</span>
                </div>

                ${b.type === 'Sem Parar' ? `
                <div class="info-box">
                    <div style="font-size:0.7rem; color:#aaa; margin-bottom:4px;">STATUS TAG RFID</div>
                    <div id="rfid-${b.id}" class="rfid-status">Aguardando...</div>
                </div>` : ''}

                ${b.hasAxle ? `
                <div class="info-box">
                    <div style="font-size:0.7rem; color:#aaa;">EIXOS DETECTADOS</div>
                    <span id="axle-val" class="axle-display">0</span>
                    <span id="axle-price" class="price-display">R$ 0,00</span>
                </div>` : ''}
            </div>

            <div class="card-actions">
                <button onclick="togglePower(${b.id})" class="btn-toggle">
                    <i class="ph-bold ph-power"></i> Power
                </button>
                <button id="btn-gate-${b.id}" onclick="toggleGate(${b.id})" class="btn-toggle">
                    <i class="ph-bold ph-barricade"></i> Cancela
                </button>
            </div>
        </div>
    `).join('');
}

// Botão Ligar/Desligar
window.togglePower = (id) => {
    const led = document.getElementById(`led-${id}`);
    const isActive = led.classList.contains('active');
    
    if(isActive) led.classList.remove('active');
    else led.classList.add('active');
    
    window.api.send({ cmd: "POWER", id, state: !isActive });
};

// Botão Abrir/Fechar Cancela
window.toggleGate = (id) => {
    const btn = document.getElementById(`btn-gate-${id}`);
    // Verifica se está aberto baseado na classe 'active'
    const isOpen = btn.classList.contains('active');
    
    updateGateUI(id, !isOpen);
    window.api.send({ cmd: "GATE", id, action: !isOpen ? "open" : "close" });
};

function updateGateUI(id, open) {
    const btn = document.getElementById(`btn-gate-${id}`);
    const txt = document.getElementById(`gate-txt-${id}`);
    
    if(open) {
        btn.classList.add('active');
        btn.innerHTML = `<i class="ph-bold ph-arrow-down"></i> Fechar`;
        txt.innerText = "ABERTA";
        txt.classList.replace('closed', 'open');
    } else {
        btn.classList.remove('active');
        btn.innerHTML = `<i class="ph-bold ph-barricade"></i> Abrir`;
        txt.innerText = "FECHADA";
        txt.classList.replace('open', 'closed');
    }
}

// Atualizar Placa de LED
window.updateSign = () => {
    const text = document.getElementById('sign-input').value;
    window.api.send({ cmd: "SIGN", text });
};

// Evento de Conexão Serial
document.getElementById('btn-connect').addEventListener('click', async () => {
    const path = document.getElementById('port-select').value;
    const connected = await window.api.connect(path);
    const statusBadge = document.getElementById('connection-status');
    
    if(connected) {
        statusBadge.innerText = "ONLINE";
        statusBadge.classList.replace('offline', 'online');
    } else {
        alert("Erro ao conectar na porta " + path);
    }
});

// Inicializa tudo
init();