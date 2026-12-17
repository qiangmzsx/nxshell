const fs = require('node:fs');
const path = require('node:path');

const rootDir = path.resolve(__dirname, '..');
const shellDir = path.join(rootDir, 'shell');
const shellDist = path.join(shellDir, 'dist');
const outDir = path.join(rootDir, 'stage', 'apps', 'powertools-shell');

function copyDir(src, dest) {
  fs.mkdirSync(dest, { recursive: true });
  for (const entry of fs.readdirSync(src, { withFileTypes: true })) {
    if (entry.name === '.DS_Store') continue;
    const srcPath = path.join(src, entry.name);
    const destPath = path.join(dest, entry.name);
    if (entry.isDirectory()) {
      copyDir(srcPath, destPath);
    } else if (entry.isSymbolicLink()) {
      fs.symlinkSync(fs.readlinkSync(srcPath), destPath);
    } else {
      fs.copyFileSync(srcPath, destPath);
    }
  }
}

if (!fs.existsSync(path.join(shellDist, 'index.html'))) {
  console.error('shell/dist is missing. Run "npm run build:shell" first.');
  process.exit(1);
}

fs.rmSync(outDir, { recursive: true, force: true });
fs.mkdirSync(outDir, { recursive: true });

copyDir(shellDist, outDir);
copyDir(path.join(shellDir, 'ptservices'), path.join(outDir, 'ptservices'));
copyDir(path.join(shellDir, 'common'), path.join(outDir, 'common'));

const packageJson = {
  name: 'powertools-shell',
  version: require(path.join(rootDir, 'package.json')).version,
  main: 'ptservices/index.js',
  resources: {
    icon: '',
    path: './',
    index: 'index.html',
  },
  start: {
    view: 'mainWindow',
    viewFlags: ['frameless', 'hidden'],
  },
};

fs.writeFileSync(path.join(outDir, 'package.json'), JSON.stringify(packageJson, null, 2) + '\n');
console.log('Staged powertools-shell app at', outDir);
