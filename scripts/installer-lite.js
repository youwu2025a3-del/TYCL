'use strict';

const fs = require('fs');
const path = require('path');
const { spawnSync } = require('child_process');

const root = path.join(__dirname, '..');
const version = '1.0.0';
const appDir = path.join(root, 'dist-lite', 'TYCL Lite-win32-x64');
const script = path.join(root, 'installer', 'TYCL-Lite.iss');

if (!fs.existsSync(path.join(appDir, 'TYCL Lite.exe'))) {
  console.error('没有找到已打包的 TYCL Lite，请先运行 npm run package:lite');
  process.exit(1);
}

const candidates = [
  process.env.INNO_SETUP_ISCC,
  path.join(process.env.LOCALAPPDATA || '', 'Programs', 'Inno Setup 6', 'ISCC.exe'),
  'C:\\Program Files (x86)\\Inno Setup 6\\ISCC.exe',
  'C:\\Program Files\\Inno Setup 6\\ISCC.exe',
].filter(Boolean);

const iscc = candidates.find((candidate) => fs.existsSync(candidate));
if (!iscc) {
  console.error('没有找到 Inno Setup 的 ISCC.exe。');
  process.exit(1);
}

const result = spawnSync(iscc, [script], {
  cwd: root,
  stdio: 'inherit',
  env: { ...process.env, TYCL_VERSION: version },
});

if (result.status !== 0) {
  console.error('Lite 安装器编译失败。');
  process.exit(result.status || 1);
}

const output = path.join(root, 'dist-lite', `TYCL-Lite-Setup-${version}.exe`);
if (!fs.existsSync(output)) {
  console.error('Lite 安装器没有生成：' + output);
  process.exit(1);
}
console.log('Lite 安装器已生成：' + output);
console.log('大小：' + (fs.statSync(output).size / 1024 / 1024).toFixed(1) + ' MB');
