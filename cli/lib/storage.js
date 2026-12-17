const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { decrypt } = require('../../shell/common/utils/encrypt.js');

const STORAGE_ITEM = '__PT_LOCAL_STORAGE__';
const SESSIONS_NAME = 'SESSIONS';
const GLOBAL_PROFILE_NAME = '__GLOBAL_PROFILE__';

function getAppDataDir() {
  if (process.env.NXSHELL_DATA_DIR) {
    return path.resolve(process.env.NXSHELL_DATA_DIR);
  }
  switch (process.platform) {
    case 'darwin':
      return path.join(os.homedir(), 'Library', 'Application Support');
    case 'win32':
      return process.env.APPDATA || path.join(os.homedir(), 'AppData', 'Roaming');
    default:
      return process.env.XDG_CONFIG_HOME || path.join(os.homedir(), '.config');
  }
}

function decodeStorageFile(filePath) {
  const raw = fs.readFileSync(filePath, 'utf8');
  const encrypted = JSON.parse(raw);
  const decrypted = decrypt(encrypted);
  let text = decrypted;
  let value = text;
  for (let i = 0; i < 4; i++) {
    value = JSON.parse(text);
    if (typeof value !== 'string') {
      return value;
    }
    text = value;
  }
  return value;
}

function getStorageDir() {
  if (process.env.NXSHELL_DATA_DIR) {
    return path.resolve(process.env.NXSHELL_DATA_DIR);
  }

  let dir = getAppDataDir();
  let nxconfig;

  try {
    const profileFile = path.join(dir, `${STORAGE_ITEM}${GLOBAL_PROFILE_NAME}`);
    if (fs.existsSync(profileFile)) {
      const profile = decodeStorageFile(profileFile);
      nxconfig = profile && profile.xterm && profile.xterm.nxconfig;
    }
  } catch (e) {
    // Unreadable profile should not prevent using the default data dir.
  }

  try {
    const softConfigFile = path.join(os.homedir(), '.nxsoftconfig', 'nxsoft.config');
    if (fs.existsSync(softConfigFile)) {
      const softConfig = decodeStorageFile(softConfigFile);
      if (softConfig && softConfig.xterm && softConfig.xterm.nxconfig !== undefined) {
        nxconfig = softConfig.xterm.nxconfig;
      }
    }
  } catch (e) {
    // Ignore unreadable soft config.
  }

  if (nxconfig) {
    try {
      if (fs.statSync(nxconfig).isDirectory()) {
        dir = nxconfig;
      }
    } catch (e) {
      // Keep default data dir when custom path does not exist.
    }
  }

  return dir;
}

function getStoragePaths() {
  const storageDir = getStorageDir();
  return {
    appDataDir: getAppDataDir(),
    storageDir,
    sessionsFile: path.join(storageDir, `${STORAGE_ITEM}${SESSIONS_NAME}`),
  };
}

function loadSessions() {
  const { sessionsFile } = getStoragePaths();
  if (!fs.existsSync(sessionsFile)) {
    return [];
  }
  const data = decodeStorageFile(sessionsFile);
  if (!Array.isArray(data)) {
    throw new Error(`Unexpected sessions data in ${sessionsFile}`);
  }
  return data;
}

module.exports = {
  getAppDataDir,
  getStorageDir,
  getStoragePaths,
  decodeStorageFile,
  loadSessions,
};
