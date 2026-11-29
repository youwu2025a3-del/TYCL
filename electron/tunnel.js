'use strict';

const { spawn } = require('child_process');
const path = require('path');
const fs = require('fs');
const { app } = require('electron');
const AdmZip = require('adm-zip');
const { paths, ensureDir } = require('./paths');
const { downloadToFile } = require('./net');

const tunnels = new Map();
const BORE_URL = 'https://github.com/ekzhang/bore/releases/download/v0.6.0/bore-v0.6.0-x86_64-pc-windows-msvc.zip';

function borePath() {
  const candidates = app.isPackaged
    ? [
        path.join(process.resourcesPath, 'third_party', 'bore', 'bore.exe'),
        path.join(process.resourcesPath, 'bore', 'bore.exe'),
        path.join(process.resourcesPath, 'app.asar.unpacked', 'third_party', 'bore', 'bore.exe'),
        path.join(paths.data(), 'tools', 'bore.exe'),
      ]
    : [path.join(__dirname, '..', 'third_party', 'bore', 'bore.exe'), path.join(paths.data(), 'tools', 'bore.exe')];
  return candidates.find((candidate) => fs.existsSync(candidate)) || candidates[0];
}

function borePayloadPath() {
  return path.join(__dirname, '..', 'src', 'assets', 'bore.b64');
}

function hasBore() {
  return fs.existsSync(borePath()) || fs.existsSync(borePayloadPath());
}

async function ensureBore(onProgress) {
  const existing = borePath();
  if (fs.existsSync(existing)) return existing;
  const tools = ensureDir(path.join(paths.data(), 'tools'));
  const target = path.join(tools, 'bore.exe');
  const report = (patch) => { try { onProgress?.(patch); } catch { /* ignore */ } };

  // 安装包内置 base64，避免把 bore.exe 直接写进安装器触发杀毒误报。
  const bundled = path.join(__dirname, '..', 'src', 'assets', 'bore.b64');
  if (fs.existsSync(bundled)) {
    try {
      report({ stage: '释放联机组件', percent: 70, detail: '从安装包解出 bore.exe' });
      const data = Buffer.from(fs.readFileSync(bundled, 'utf8'), 'base64');
      if (data.length > 1024) {
        fs.writeFileSync(target, data);
        report({ stage: '完成', percent: 100, detail: '联机组件已就绪' });
        return target;
      }
    } catch { /* fall back to download */ }
  }

  const zip = path.join(tools, 'bore.zip');
  report({ stage: '准备下载', percent: 0, detail: '连接 GitHub' });
  await downloadToFile([BORE_URL], zip, {
    timeout: 90000,
    skipIfExists: false,
    retries: 2,
    onProgress: ({ downloaded = 0, total = 0 }) => {
      const percent = total ? Math.min(95, Math.round((downloaded / total) * 100)) : 0;
      report({
        stage: '下载联机组件',
        percent,
        detail: total ? `${(downloaded / 1024 / 1024).toFixed(1)} / ${(total / 1024 / 1024).toFixed(1)} MB` : `${(downloaded / 1024 / 1024).toFixed(1)} MB`,
      });
    },
  });
  report({ stage: '解压联机组件', percent: 96, detail: '正在解压 bore.exe' });
  const archive = new AdmZip(zip);
  const entry = archive.getEntries().find((item) => !item.isDirectory && item.entryName.endsWith('bore.exe'));
  if (!entry) throw new Error('联机组件下载不完整');
  fs.writeFileSync(target, entry.getData());
  try { fs.rmSync(zip, { force: true }); } catch { /* ignore */ }
  report({ stage: '完成', percent: 100, detail: '联机组件已就绪' });
  return target;
}

function stopTunnel(id = '') {
  const ids = id ? [id] : Array.from(tunnels.keys());
  for (const key of ids) {
    const state = tunnels.get(key);
    if (!state) continue;
    try { state.child.kill(); } catch { /* ignore */ }
    tunnels.delete(key);
  }
  return { ok: true };
}

async function startTunnel({ id = 'game', port = 25565, server = 'bore.pub', secret = '' } = {}) {
  const localPort = Number(port);
  if (!Number.isInteger(localPort) || localPort < 1 || localPort > 65535) throw new Error('本地端口无效');
  if (!/^[a-zA-Z0-9.-]+$/.test(String(server || 'bore.pub'))) throw new Error('隧道服务器地址无效');
  stopTunnel(id);
  const exe = await ensureBore();
  if (!fs.existsSync(exe)) throw new Error('缺少联机组件 bore.exe，请检查网络后重试');
  const args = ['local', String(localPort), '--to', String(server || 'bore.pub')];
  if (secret) args.push('--secret', String(secret));
  const child = spawn(exe, args, { windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] });
  const state = { child, id, port: localPort, server, address: '', startedAt: Date.now(), error: '' };
  tunnels.set(id, state);
  return new Promise((resolve, reject) => {
    let output = '';
    let settled = false;
    const finishError = (message) => {
      if (settled) return;
      settled = true;
      state.error = message;
      stopTunnel(id);
      reject(new Error(message));
    };
    const onData = (chunk) => {
      output += String(chunk);
      const match = /remote_port=(\d+)/.exec(output) || /listening at\s+([a-zA-Z0-9.-]+):(\d+)/.exec(output);
      if (!match) return;
      const remotePort = Number(match[2] || match[1]);
      const host = match[1] && Number.isNaN(Number(match[1])) ? match[1] : String(server || 'bore.pub');
      state.address = `${host}:${remotePort}`;
      if (settled) return;
      settled = true;
      resolve({ ok: true, id, address: state.address, localPort, server: host, startedAt: state.startedAt });
    };
    child.stdout.on('data', onData);
    child.stderr.on('data', onData);
    child.on('error', (error) => finishError(error.message));
    child.on('close', (code) => {
      if (!settled) finishError(`联机隧道启动失败（退出码 ${code}）`);
      else if (tunnels.get(id) === state) tunnels.delete(id);
    });
    setTimeout(() => finishError('连接联机服务器超时，请检查网络后重试'), 20000);
  });
}

function getTunnelState(id = 'game') {
  const state = tunnels.get(id);
  if (!state) return { active: false };
  return {
    active: true,
    id,
    address: state.address,
    localPort: state.port,
    server: state.server,
    startedAt: state.startedAt,
    error: state.error,
  };
}

module.exports = { startTunnel, stopTunnel, getTunnelState, borePath, hasBore, ensureBore };
