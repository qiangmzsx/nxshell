const fs = require('node:fs');
const path = require('node:path');
const { execFileSync } = require('node:child_process');

const rootDir = path.resolve(__dirname, '..');
const shellDir = path.join(rootDir, 'shell');

// vscode-material-icon-theme-js needs its TypeScript source compiled in postinstall.
const iconThemeDir = path.join(shellDir, 'node_modules', 'vscode-material-icon-theme-js');
if (fs.existsSync(iconThemeDir) && !fs.existsSync(path.join(iconThemeDir, 'dist', 'index.js'))) {
  execFileSync(process.execPath, [path.join(iconThemeDir, 'node_modules', 'typescript', 'bin', 'tsc')], {
    cwd: iconThemeDir,
    stdio: 'inherit',
  });
}

// node-pty prebuilds are shipped without the executable bit on spawn-helper.
const spawnHelper = path.join(shellDir, 'node_modules', 'node-pty', 'prebuilds', `${process.platform}-${process.arch}`, 'spawn-helper');
if (fs.existsSync(spawnHelper)) {
  fs.chmodSync(spawnHelper, 0o755);
}

const bundledSpawnHelper = path.join(shellDir, 'node_modules', 'node-pty', 'build', 'Release', 'spawn-helper');
if (fs.existsSync(bundledSpawnHelper)) {
  fs.chmodSync(bundledSpawnHelper, 0o755);
}
