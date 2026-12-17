const { contextBridge, ipcRenderer } = require('electron')

contextBridge.exposeInMainWorld('electronAPI', {
  // UI call Native
  sshStartConnect: (body) => ipcRenderer.invoke('ssh-start-connect', body),
  sshRecvKey: (body) => ipcRenderer.send('ssh-recv-key', body),
  sshResize: (body) => ipcRenderer.send('ssh-resize', body),

  // UI listen Native，返回取消监听的函数，避免组件卸载后泄漏
  onUpdateSSHContentsArea: (callback) => {
    const listener = (_event, value) => callback(value);
    ipcRenderer.on('ssh-contents', listener);
    return () => ipcRenderer.removeListener('ssh-contents', listener);
  },
  onSSHExit: (callback) => {
    const listener = (_event, value) => callback(value);
    ipcRenderer.on('ssh-exit', listener);
    return () => ipcRenderer.removeListener('ssh-exit', listener);
  },

  // Panel -> Native
  panelCreatePanelId: () => ipcRenderer.invoke('panel:createPanelId'),

})
