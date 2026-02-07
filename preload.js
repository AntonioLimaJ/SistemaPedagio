const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('api', {
  listPorts: () => ipcRenderer.invoke('list-ports'),
  connect: (path) => ipcRenderer.invoke('connect-arduino', path),
  send: (cmd) => ipcRenderer.send('send-command', cmd),
  onData: (callback) => ipcRenderer.on('arduino-data', (event, data) => callback(data)),
  
  // Novas funções de Banco de Dados
  getUsers: () => ipcRenderer.invoke('get-users'),
  saveUser: (user) => ipcRenderer.invoke('save-user', user),
  deleteUser: (rfid) => ipcRenderer.invoke('delete-user', rfid),
  processPayment: (data) => ipcRenderer.invoke('process-payment', data)
});