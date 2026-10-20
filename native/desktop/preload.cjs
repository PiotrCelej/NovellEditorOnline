const {contextBridge,ipcRenderer}=require('electron');
contextBridge.exposeInMainWorld('atramentHost',Object.freeze({platform:process.platform,
  request:(method,payload={})=>ipcRenderer.invoke('atrament:request',method,payload)}));
