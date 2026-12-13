'use strict';

const fs = require('fs');
const path = require('path');
const os = require('os');
const { execFile } = require('child_process');
const AdmZip = require('adm-zip');
const { store } = require('./store');
const { paths, ensureDir } = require('./paths');
const { fetchJson, downloadToFile } = require('./net');

const JAVA_EXE = process.platform === 'win32' ? 'java.exe' : 'java';
const JAVA_CACHE = new Map();

function runVersion(javaPath) {
  return new Promise((resolve) => {
    execFile(javaPath, ['-version'], { windowsHide: true, timeout: 10000 }, (error, stdout, stderr) => {
      if (error) return resolve(null);
      const text = String(stderr || '') + String(stdout || '');
      const match = text.match(/version\s+"([^"]+)"/i);
      if (!match) return resolve(null);
      const version = match[1];
      const majorMatch = version.match(/^(?:1\.)?(\d+)/);
      const major = majorMatch ? Number(majorMatch[1]) : 0;
      const vendorMatch = text.match(/Runtime Environment[^\n]*\((.*?)\)/i) || text.match(/^(.+?)\s+version/im);
      resolve({ version, major, vendor: vendorMatch ? vendorMatch[1].slice(0, 80) : 'Java' });
    });
  });
}

async function inspectJava(javaPath) {
  if (!javaPath) return null;
  const isCommand = !javaPath.includes(path.sep) && !fs.existsSync(javaPath);
  if (!isCommand) {
    if (!fs.existsSync(javaPath)) return null;
    const stat = fs.statSync(javaPath);
    if (!stat.isFile()) return null;
  }
  const key = javaPath + ':' + (isCommand ? 'cmd' : fs.statSync(javaPath).mtimeMs);
  if (JAVA_CACHE.has(key)) return JAVA_CACHE.get(key);
  const info = await runVersion(javaPath);
  if (!info) return null;
  const result = { path: javaPath, ...info };
  JAVA_CACHE.set(key, result);
  return result;
}

function addCandidate(set, p) {
  if (!p) return;
  try {
    if (fs.existsSync(p) && fs.statSync(p).isFile()) set.add(path.resolve(p));
  } catch {
    // 忽略无权限目录
  }
}

function scanJavaRoot(root, set, depth = 2) {
  if (!root || depth < 0) return;
  let entries;
  try {
    entries = fs.readdirSync(root, { withFileTypes: true });
  } catch {
    return;
  }
  if (entries.some((entry) => entry.name.toLowerCase() === JAVA_EXE)) {
    addCandidate(set, path.join(root, JAVA_EXE));
    return;
  }
  const bin = path.join(root, 'bin');
  addCandidate(set, path.join(bin, JAVA_EXE));
  if (depth === 0) return;
  for (const entry of entries) {
    if (entry.isDirectory() && !entry.name.startsWith('.')) {
      scanJavaRoot(path.join(root, entry.name), set, depth - 1);
    }
  }
}

function queryJavaRegistry() {
  if (process.platform !== 'win32') return Promise.resolve([]);
  const keys = [
    'HKLM\\SOFTWARE\\JavaSoft\\JDK',
    'HKLM\\SOFTWARE\\JavaSoft\\JRE',
    'HKLM\\SOFTWARE\\Eclipse Adoptium\\JDK',
    'HKLM\\SOFTWARE\\Azul Systems\\Zulu',
    'HKLM\\SOFTWARE\\GraalVM',
    'HKCU\\SOFTWARE\\JavaSoft\\JDK',
    'HKCU\\SOFTWARE\\Eclipse Adoptium\\JDK',
  ];
  const readKey = (key) => new Promise((resolve) => {
    execFile('reg', ['query', key, '/s'], { windowsHide: true, timeout: 5000 }, (error, stdout) => {
      if (error) return resolve([]);
      const paths = [];
      for (const line of String(stdout || '').split(/\r?\n/)) {
        const match = line.match(/(?:JavaHome|InstallationPath|Path)\s+REG_[A-Z_]+\s+(.+)$/i);
        if (match) paths.push(match[1].trim());
      }
      resolve(paths);
    });
  });
  return Promise.all(keys.map(readKey)).then((groups) => groups.flat());
}

async function candidatePaths() {
  const candidates = new Set();
  const settings = store.getSettings();
  addCandidate(candidates, settings.javaPath);
  if (process.env.JAVA_HOME) addCandidate(candidates, path.join(process.env.JAVA_HOME, 'bin', JAVA_EXE));
  addCandidate(candidates, path.join(process.env.LOCALAPPDATA || '', 'Programs', 'Eclipse Adoptium', 'bin', JAVA_EXE));
  addCandidate(candidates, path.join(process.env.LOCALAPPDATA || '', 'Programs', 'Microsoft', 'bin', JAVA_EXE));

  const roots = [
    'C:\\Program Files\\Java',
    'C:\\Program Files\\Eclipse Adoptium',
    'C:\\Program Files\\Microsoft',
    'C:\\Program Files\\Amazon Corretto',
    'C:\\Program Files\\Zulu',
    'C:\\Program Files\\BellSoft',
    'C:\\Program Files\\Semeru',
    'C:\\Program Files\\JetBrains',
    'C:\\Program Files\\GraalVM',
    'C:\\Program Files\\Azul',
    'C:\\Program Files\\BellSoft',
    'C:\\Program Files\\Android\\Android Studio\\jbr',
    path.join(process.env.LOCALAPPDATA || '', 'Programs', 'Microsoft'),
    path.join(process.env.LOCALAPPDATA || '', 'Programs', 'Eclipse Adoptium'),
    path.join(process.env.LOCALAPPDATA || '', 'Programs', 'Amazon Corretto'),
    path.join(process.env.LOCALAPPDATA || '', 'Programs', 'Zulu'),
    path.join(os.homedir(), '.jdks'),
    path.join(os.homedir(), '.sdkman', 'candidates', 'java'),
    path.join(os.homedir(), 'scoop', 'apps'),
    paths.runtimes(),
    '/usr/lib/jvm',
    '/Library/Java/JavaVirtualMachines',
    '/opt/homebrew/opt',
    '/usr/local/opt',
  ];
  for (const root of roots) scanJavaRoot(root, candidates, 2);
  for (const home of await queryJavaRegistry()) {
    addCandidate(candidates, path.join(home, 'bin', JAVA_EXE));
    addCandidate(candidates, path.join(home, JAVA_EXE));
  }

  return Array.from(candidates);
}

let DETECT_CACHE = { at: 0, list: [] };

async function detectJava({ refresh = false } = {}) {
  if (!refresh && Date.now() - DETECT_CACHE.at < 30000) return DETECT_CACHE.list;
  if (refresh) JAVA_CACHE.clear();
  const candidates = await candidatePaths();
  const results = [];
  const seen = new Set();
  for (const candidate of candidates) {
    let real;
    try {
      real = fs.realpathSync(candidate);
    } catch {
      real = candidate;
    }
    if (seen.has(real)) continue;
    seen.add(real);
    const info = await inspectJava(candidate);
    if (info) results.push(info);
  }
  // PATH 中的 java 作为兜底候选
  const pathJava = process.platform === 'win32' ? 'java.exe' : 'java';
  const pathInfo = await inspectJava(pathJava);
  if (pathInfo) results.push({ ...pathInfo, path: pathJava });
  results.sort((a, b) => b.major - a.major || a.path.localeCompare(b.path));
  DETECT_CACHE = { at: Date.now(), list: results };
  return results;
}

function requiredJavaMajor(mcVersion, versionJson = null) {
  if (versionJson && versionJson.javaVersion && Number(versionJson.javaVersion.majorVersion)) {
    return Number(versionJson.javaVersion.majorVersion);
  }
  const parts = String(mcVersion).split('.').map(Number);
  const minor = parts[1] || 0;
  const patch = parts[2] || 0;
  if (minor > 20 || (minor === 20 && patch >= 5)) return 21;
  if (minor >= 18) return 17;
  if (minor === 17) return 16;
  return 8;
}

function pickJava(list, required) {
  if (!list.length) return null;
  const exact = list.find((item) => item.major === required);
  if (exact) return exact;
  // 1.17 官方要求 Java 16，Java 17 是稳定组合；其余版本只接受精确版本，避免 1.20.1 被 Java 21 拉起后闪退。
  if (required === 16) return list.find((item) => item.major === 17) || null;
  return null;
}

async function javaDownloadUrls(major) {
  const urls = [];
  if (major === 8) {
    try {
      const assets = await fetchJson('https://api.azul.com/metadata/v1/zulu/packages/?java_version=8&os=windows&arch=x64&archive_type=zip&java_package_type=jre&release_status=ga&latest=true', { timeout: 20000 });
      if (assets?.[0]?.download_url) urls.push(assets[0].download_url);
    } catch { /* ignore */ }
    urls.push('https://cdn.azul.com/zulu/bin/zulu8.98.0.107-ca-jre8.0.512-win_x64.zip');
    try {
      const assets = await fetchJson('https://api.adoptium.net/v3/assets/latest/8/hotspot?architecture=x64&image_type=jdk&os=windows&vendor=eclipse', { timeout: 20000 });
      if (assets?.[0]?.binary?.package?.link) urls.push(assets[0].binary.package.link);
    } catch { /* ignore */ }
  } else {
    const known = {
      11: 'https://aka.ms/download-jdk/microsoft-jdk-11-windows-x64.zip',
      16: 'https://aka.ms/download-jdk/microsoft-jdk-16-windows-x64.zip',
      17: 'https://aka.ms/download-jdk/microsoft-jdk-17-windows-x64.zip',
      21: 'https://aka.ms/download-jdk/microsoft-jdk-21-windows-x64.zip',
      25: 'https://aka.ms/download-jdk/microsoft-jdk-25-windows-x64.zip',
    };
    if (known[major]) urls.push(known[major]);
  }
  return Array.from(new Set(urls.filter(Boolean)));
}

function findJavaExe(root, depth = 4) {
  if (!root || depth < 0) return null;
  let entries = [];
  try {
    entries = fs.readdirSync(root, { withFileTypes: true });
  } catch {
    return null;
  }
  const direct = entries.find((entry) => entry.isFile() && entry.name.toLowerCase() === JAVA_EXE);
  if (direct) return path.join(root, direct.name);
  for (const entry of entries) {
    if (entry.isDirectory()) {
      const found = findJavaExe(path.join(root, entry.name), depth - 1);
      if (found) return found;
    }
  }
  return null;
}

function freeBytes(dir) {
  try {
    const stat = fs.statfsSync(dir);
    return Number(stat.bavail) * Number(stat.bsize);
  } catch {
    return null;
  }
}

function runtimeRootForDownload() {
  const settings = store.getSettings();
  const primary = paths.runtimes();
  const alternate = settings.gameDir ? path.join(settings.gameDir, '.tycl-runtimes') : '';
  const primaryFree = freeBytes(primary);
  const alternateFree = alternate ? freeBytes(path.dirname(alternate)) : null;
  if (primaryFree == null) return primary;
  const need = 800 * 1024 * 1024;
  if (primaryFree >= need) return primary;
  if (alternate && alternateFree != null && alternateFree > primaryFree) return ensureDir(alternate);
  return primary;
}

async function downloadJavaRuntime(major, { signal, onProgress } = {}) {
  if (process.platform !== 'win32' || process.arch !== 'x64') {
    throw new Error('当前平台暂不支持自动下载 Java，请手动安装 Java ' + major);
  }
  const urls = await javaDownloadUrls(major);
  if (!urls.length) throw new Error(`暂不支持自动下载 Java ${major}，请手动安装后到设置中选择 java.exe`);
  const runtimeRoot = runtimeRootForDownload();
  const cacheDir = ensureDir(path.join(runtimeRoot, '.downloads'));
  const zipFile = path.join(cacheDir, `microsoft-jdk-${major}-windows-x64.zip`);
  const destRoot = ensureDir(path.join(runtimeRoot, `jdk-${major}`));
  const existing = findJavaExe(destRoot);
  if (existing) return { path: existing, major };
  const free = freeBytes(runtimeRoot);
  if (free != null && free < 800 * 1024 * 1024) {
    throw new Error(`磁盘空间不足：Java ${major} 至少需要 800 MB 可用空间，当前 ${(free / 1024 / 1024).toFixed(0)} MB。请清理磁盘或把游戏目录换到空间更大的盘。`);
  }
  if (onProgress) onProgress({ stage: '下载 Java 运行时', percent: 0, detail: `Java ${major} · 首次启动需要一次下载` });
  await downloadToFile(urls, zipFile, {
    signal,
    timeout: 900000,
    skipIfExists: true,
    onProgress: ({ downloaded, total }) => {
      if (onProgress) {
        const percent = total ? Math.min(100, Math.round((downloaded / total) * 100)) : 0;
        onProgress({
          stage: '下载 Java 运行时',
          percent,
          detail: total ? `${(downloaded / 1024 / 1024).toFixed(0)} / ${(total / 1024 / 1024).toFixed(0)} MB` : '正在下载',
        });
      }
    },
  });
  if (onProgress) onProgress({ stage: '解压 Java 运行时', percent: 100, detail: '' });
  const tempDir = path.join(paths.runtimes(), `.extract-${major}-${process.pid}`);
  try {
    fs.rmSync(tempDir, { recursive: true, force: true });
    ensureDir(tempDir);
    const zip = new AdmZip(zipFile);
    zip.extractAllTo(tempDir, true);
    const javaExe = findJavaExe(tempDir);
    if (!javaExe) throw new Error('解压后未找到 java.exe');
    const relative = path.relative(tempDir, javaExe);
    fs.rmSync(destRoot, { recursive: true, force: true });
    fs.renameSync(tempDir, destRoot);
    const target = path.join(destRoot, relative);
    const info = await inspectJava(target);
    if (!info || info.major !== major) throw new Error('下载的 Java 运行时无法运行');
    try {
      fs.rmSync(zipFile, { force: true });
    } catch {
      // ignore
    }
    return { path: target, major, version: info.version };
  } catch (error) {
    try {
      fs.rmSync(zipFile, { force: true });
    } catch {
      // ignore
    }
    if (error?.code === 'ENOSPC' || /no space left|磁盘空间/i.test(error?.message || '')) {
      throw new Error(`磁盘空间不足，无法安装 Java ${major}。请清理 ${runtimeRoot} 所在磁盘，或把游戏目录换到空间更大的盘后重试。`);
    }
    throw error;
  } finally {
    try {
      fs.rmSync(tempDir, { recursive: true, force: true });
    } catch {
      // ignore
    }
  }
}

async function resolveJava({ mcVersion, versionJson, explicitPath, autoDownload = false, anyVersion = false, onProgress } = {}) {
  const settings = store.getSettings();
  const required = requiredJavaMajor(mcVersion, versionJson);
  const target = explicitPath || settings.javaPath;
  if (target) {
    const info = await inspectJava(target);
    if (!info) throw new Error('指定的 Java 路径无效：' + target);
    if (info.major > required && required <= 17) {
      const list = await detectJava({ refresh: true });
      let picked = pickJava(list, required);
      if (!picked && autoDownload) {
        await downloadJavaRuntime(required, { onProgress });
        picked = pickJava(await detectJava({ refresh: true }), required);
      }
      if (picked) return { ...picked, required, explicit: false, replacedExplicit: info.path };
      throw new Error(`Minecraft ${mcVersion} 需要 Java ${required}，当前指定的 Java ${info.major} 版本过高，请在设置中改选 Java ${required}`);
    }
    return { ...info, required, explicit: true };
  }
  let list = await detectJava();
  if (anyVersion) {
    if (list.length) return { ...list[0], required, explicit: false };
    if (autoDownload) await downloadJavaRuntime(required, { onProgress });
    list = await detectJava({ refresh: true });
    if (list.length) return { ...list[0], required, explicit: false };
  }
  let picked = pickJava(list, required);
  if (!picked && autoDownload) {
    await downloadJavaRuntime(required, { onProgress });
    list = await detectJava({ refresh: true });
    picked = pickJava(list, required);
  }
  if (!picked) {
    const error = new Error(`未找到可用的 Java ${required}，请先在设置中选择 Java 路径`);
    error.code = 'JAVA_NOT_FOUND';
    throw error;
  }
  return { ...picked, required, explicit: false };
}

module.exports = { detectJava, inspectJava, resolveJava, requiredJavaMajor, downloadJavaRuntime };
