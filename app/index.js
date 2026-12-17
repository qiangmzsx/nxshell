const { app, BrowserWindow, ipcMain, screen } = require('electron')
const path = require('node:path')
const SSH = require('../legacy/ssh/ssh.js')

// Panel
var curPanelId = 0;

// Panel
function panelCreatePanelId() {
  curPanelId = curPanelId + 1;
  console.log("panelCreatePanelId ", curPanelId);
  return curPanelId;
}

const createWindow = () => {
  const { width, height } = screen.getPrimaryDisplay().workAreaSize;
  const win = new BrowserWindow({
    title: 'NxShell2',
    width: Math.max(Math.floor(width / 2), 800),
    height: Math.max(height, 500),
    minWidth: 800,
    minHeight: 500,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: true,
    },
  });

  // 开发模式才默认打开调试面板，打包后的应用保持干净
  if (!app.isPackaged) {
    win.webContents.openDevTools();
  }

  // 使用绝对路径，兼容 asar 打包后的目录结构
  win.loadFile(path.join(__dirname, 'index.html'));
}

// 保证应用使用固定的显示名称（macOS 菜单栏、关于面板）
app.setName('NxShell2');

app.whenReady().then(() => {
  createWindow()

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      createWindow()
    }
  })

  var ssh = new SSH();
  // Panel native method
  ipcMain.handle('panel:createPanelId', panelCreatePanelId)

})

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    app.quit()
  }
})
