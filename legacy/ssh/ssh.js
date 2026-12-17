var os = require('os');
var fs = require('fs');
var pty = require('node-pty');
const { BrowserWindow, ipcMain } = require('electron');

// macOS 上优先使用系统自带的 ssh 绝对路径，避免 GUI 启动时 PATH 不完整
function resolveSshBinary() {
  if (process.platform !== 'win32') {
    const candidates = ['/usr/bin/ssh', '/usr/local/bin/ssh', '/opt/homebrew/bin/ssh'];
    for (const candidate of candidates) {
      if (fs.existsSync(candidate)) {
        return candidate;
      }
    }
  }
  return 'ssh';
}

// A ssh instance
class SSHInstance {
  constructor(sessionId) {
    this.ssh_remote = null;
    this.sid = sessionId;
  }

  link (bw, ip, port, username, authtype, password, keyPath) {
    const args = [];
    if (port) {
      args.push('-p', String(port));
    }
    if (authtype === 'sshkey' && keyPath) {
      args.push('-i', keyPath);
    }
    args.push(`${username}@${ip}`);

    const sshBin = resolveSshBinary();
    console.log("Startup ssh with cmd", sshBin, args.join(' '));
    var ptyProcess = pty.spawn(sshBin, args, {
      name: 'xterm-256color',
      // Should same with UI
      cols: 120,
      rows: 40,
      cwd: os.homedir(),
      env: {
        ...process.env,
        TERM: 'xterm-256color',
        LANG: process.env.LANG || 'en_US.UTF-8',
      },
    });

    /* Fork a native ssh process */
    this.ssh_remote = ptyProcess;
    ptyProcess.onData((data) => {
      if (!bw.isDestroyed()) {
        // sshd to UI
        bw.webContents.send('ssh-contents', { contents: data, sessionId: this.sid });
      }
    });
    ptyProcess.onExit(({ exitCode, signal }) => {
      if (!bw.isDestroyed()) {
        bw.webContents.send('ssh-exit', { sessionId: this.sid, exitCode, signal });
      }
    });
  }

  resize(cols, rows) {
    if (this.ssh_remote && cols > 0 && rows > 0) {
      this.ssh_remote.resize(cols, rows);
    }
  }

  unlink() {
    if (this.ssh_remote) {
      try {
        this.ssh_remote.kill();
      } catch (e) {
        console.error('Failed to kill ssh session', this.sid, e);
      }
      this.ssh_remote = null;
    }
  }

  stdin(bw, body) {
    if (this.ssh_remote) {
      this.ssh_remote.write(body.value);
    }
  }
}

// The ssh manager
function sshStartConnect(event, body) {
  const webContents = event.sender
  const win = BrowserWindow.fromWebContents(webContents)
  console.log("ssh-start-connect with body", Object.assign({}, body, { authpassword: body.authpassword ? '******' : undefined, authsshkey: body.authsshkey ? '******' : undefined }));
  var id = this.create(win, body.ip, body.port, body.username, body.authtype, body.authpassword, body.authsshkey);
  return {sessionId:id}
}

function sshRecvKey(event, body) {
    const webContents = event.sender
    const win = BrowserWindow.fromWebContents(webContents)
    console.log("ssh-recv-key", body);
    const instance = this.instances.find((item) => item.sid === body.sessionId);
    if (instance) {
      instance.stdin(win, body);
    }
}

function sshResize(event, body) {
    const instance = this.instances.find((item) => item.sid === body.sessionId);
    if (instance) {
      instance.resize(body.cols, body.rows);
    }
}

class SSH {
    constructor() {
      this.sid = 0;
      this.instances = []

      // SSH native method
      ipcMain.handle('ssh-start-connect', sshStartConnect.bind(this));
      ipcMain.on('ssh-recv-key', sshRecvKey.bind(this));
      ipcMain.on('ssh-resize', sshResize.bind(this));
    }
  
    create (bw, ip, port, username, authtype, authkey, keyPath) {
      var id = this.sid++;
      var ssh = new SSHInstance(id);
      ssh.link(bw, ip, port, username, authtype, authkey, keyPath);
      this.instances.push(ssh);
      return id;
    }

    delete (sid) {
      const idx = this.instances.findIndex((item) => item.sid === sid);
      if (idx >= 0) {
        this.instances[idx].unlink();
        this.instances.splice(idx, 1);
      }
    }
  }
  

  // 导出类的一个实例
  module.exports = SSH;
