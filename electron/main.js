'use strict';

const { app, BrowserWindow, ipcMain, dialog, shell, nativeTheme, Menu } = require('electron');
const path = require('path');
const fs = require('fs');
const os = require('os');

const IS_LITE = /tycl[- ]?lite/i.test(path.basename(process.execPath)) || process.env.TYCL_EDITION === 'lite';
if (IS_LITE) {
  app.setName('TYCL Lite');
  try {
    const liteRoot = path.join(app.getPath('appData'), 'TYCL Lite');
    fs.mkdirSync(liteRoot, { recursive: true });
    app.setPath('userData', liteRoot);
  } catch { /* 使用 Electron 默认目录 */ }
}

const { store } = require('./store');
const { TaskManager } = require('./tasks');
const { getSkinState, setActiveSkin, setPlayerProfile, uploadSkin } = require('./skin');
const { listVersions, getLoaders } = require('./versions');
const { installGameTask, installVersionCore } = require('./installer');
const { listInstances, deleteInstance, getInstance } = require('./instances');
const instanceTools = require('./instance-tools');
const { launchInstance, getActiveGame, stopGame, recentLogs, repairInstanceFiles } = require('./launcher');
const modrinth = require('./modrinth');
const { detectJava } = require('./java');
const { downloadJavaRuntime } = require('./java');
const { ensureDir, paths } = require('./paths');
const auth = require('./auth');
const updater = require('./updater');
const news = require('./news');
const translate = require('./translate');
const diagnostics = require('./diagnostics');
const network = require('./network');
const servers = require('./servers');
const tunnel = require('./tunnel');
const lan = require('./lan');
const serverManager = require('./server-manager');
const curseforge = require('./curseforge');
const roomService = require('./room-service');
const messages = require('./messages');
const lab = require('./lab');

const lowMemoryMode = IS_LITE || store.getSettings().lowMemoryMode !== false;
if (lowMemoryMode) {
  app.disableHardwareAcceleration();
  app.commandLine.appendSwitch('disable-gpu');
  app.commandLine.appendSwitch('in-process-gpu');
  app.commandLine.appendSwitch('disable-software-rasterizer');
  app.commandLine.appendSwitch('enable-low-end-device-mode');
  app.commandLine.appendSwitch('disable-background-networking');
  app.commandLine.appendSwitch('disable-component-update');
  app.commandLine.appendSwitch('disable-domain-reliability');
  app.commandLine.appendSwitch('disable-back-forward-cache');
  app.commandLine.appendSwitch('no-first-run');
  app.commandLine.appendSwitch('disable-breakpad');
  app.commandLine.appendSwitch('js-flags', IS_LITE ? '--max-old-space-size=128' : '--max-old-space-size=192');
}

const crashLogFile = path.join(app.getPath('userData'), 'crash.log');
const startupLogFile = path.join(app.getPath('userData'), 'startup.log');
const runningMarkerFile = path.join(app.getPath('userData'), 'running.flag');
let lastCrashAt = 0;
let lastAbnormalExit = false;

function writeStartup(message) {
  try {
    ensureDir(path.dirname(startupLogFile));
    if (fs.existsSync(startupLogFile) && fs.statSync(startupLogFile).size > 1024 * 1024) fs.writeFileSync(startupLogFile, '', 'utf8');
    fs.appendFileSync(startupLogFile, `[${new Date().toISOString()}] ${message}\n`, 'utf8');
  } catch { /* ignore */ }
}

try {
  lastAbnormalExit = fs.existsSync(runningMarkerFile);
  fs.writeFileSync(runningMarkerFile, new Date().toISOString(), 'utf8');
  writeStartup(`start v${app.getVersion()} ${process.platform}/${process.arch}`);
  if (lastAbnormalExit) writeStartup('previous session did not exit cleanly');
} catch { /* ignore */ }

app.on('before-quit', () => {
  try { fs.rmSync(runningMarkerFile, { force: true }); } catch { /* ignore */ }
  writeStartup('clean exit');
});

function recordCrash(kind, error) {
  const now = Date.now();
  const message = error && error.stack ? error.stack : String(error || '');
  try {
    ensureDir(path.dirname(crashLogFile));
    if (fs.existsSync(crashLogFile) && fs.statSync(crashLogFile).size > 2 * 1024 * 1024) {
      fs.writeFileSync(crashLogFile, '', 'utf8');
    }
    fs.appendFileSync(crashLogFile, `[${new Date().toISOString()}] ${kind}\n${message}\n\n`, 'utf8');
  } catch { /* ignore */ }
  lastCrashAt = now;
}

process.on('uncaughtException', (error) => {
  const recent = Date.now() - lastCrashAt < 5000;
  recordCrash('uncaughtException', error);
  if (app.isReady() && !recent) {
    try { dialog.showErrorBox('TYCL 遇到错误', '错误已写入 crash.log。\n\n' + (error?.message || String(error))); } catch { /* ignore */ }
  }
});
process.on('unhandledRejection', (error) => recordCrash('unhandledRejection', error));
const intent = require('./intent');
const ai = require('./ai');

let disclaimerPending = false;
let mainWindow = null;
let loginWindow = null;
let splashWindow = null;
let tasks = null;
let mainReady = false;
let revealScheduled = false;
let splashStartedAt = 0;

const isDev = process.argv.includes('--dev');

function broadcast(channel, payload) {
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.webContents.send(channel, payload);
  }
}

function createWindow(options = {}) {
  mainWindow = new BrowserWindow({
    width: 1320,
    height: 860,
    minWidth: 1060,
    minHeight: 700,
    frame: false,
    transparent: false,
    backgroundColor: '#f6f7f9',
    show: Boolean(options.immediate),
    title: 'TYCL',
    icon: path.join(__dirname, '..', 'src', 'assets', 'icon.png'),
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false,
      spellcheck: false,
    },
  });

  Menu.setApplicationMenu(null);
  mainWindow.loadFile(path.join(__dirname, '..', 'src', 'index.html'));
  mainWindow.once('ready-to-show', () => {
    mainReady = true;
    revealMainWindow();
  });
  mainWindow.webContents.once('did-finish-load', () => {
    mainReady = true;
    revealMainWindow();
    const settings = store.getSettings();
    if (!IS_LITE && settings.autoCheckUpdates && settings.updateFeedUrl) {
      setTimeout(async () => {
        try {
          const result = await updater.checkForUpdates();
          if (result.hasUpdate) broadcast('update:available', result);
        } catch {
          // 自动更新检查失败不打扰启动
        }
      }, 5000);
    }
  });
  mainWindow.on('closed', () => {
    mainWindow = null;
  });
  mainWindow.webContents.on('render-process-gone', (event, details) => {
    recordCrash('render-process-gone', JSON.stringify(details));
    if (details.reason === 'clean-exit' || !mainWindow || mainWindow.isDestroyed()) return;
    // 渲染进程崩溃后自动恢复一次，避免直接闪退到桌面。
    setTimeout(() => {
      if (mainWindow && !mainWindow.isDestroyed()) mainWindow.reload();
    }, 800);
  });
  mainWindow.on('unresponsive', () => recordCrash('window-unresponsive', 'renderer not responding'));
  mainWindow.webContents.on('did-fail-load', (event, code, description, url) => {
    recordCrash('did-fail-load', `${code} ${description} ${url}`);
  });
  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https?:\/\//i.test(url)) shell.openExternal(url);
    return { action: 'deny' };
  });
  mainWindow.webContents.on('will-navigate', (event, url) => {
    if (!url.startsWith('file://')) {
      event.preventDefault();
      if (/^https?:\/\//i.test(url)) shell.openExternal(url);
    }
  });
  mainWindow.on('maximize', () => broadcast('window:maximized', true));
  mainWindow.on('unmaximize', () => broadcast('window:maximized', false));
  setTimeout(() => {
    if (!mainWindow || mainWindow.isDestroyed()) return;
    if (!mainWindow.isVisible()) mainWindow.show();
    if (splashWindow && !splashWindow.isDestroyed()) splashWindow.close();
  }, 8000);
}

function createSplashWindow() {
  if (process.argv.includes('--no-splash')) return;
  const superSplash = store.getSettings().superEffects === true;
  splashStartedAt = Date.now();
  splashWindow = new BrowserWindow({
    width: 620,
    height: 400,
    frame: false,
    transparent: false,
    resizable: false,
    maximizable: false,
    minimizable: false,
    skipTaskbar: true,
    alwaysOnTop: true,
    hasShadow: true,
    show: false,
    backgroundColor: superSplash ? '#070d10' : '#eef4f1',
    webPreferences: {
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });
  splashWindow.loadFile(path.join(__dirname, '..', 'src', 'splash.html'), superSplash ? { query: { super: '1' } } : undefined);
  splashWindow.once('ready-to-show', () => {
    if (splashWindow && !splashWindow.isDestroyed()) splashWindow.show();
  });
  splashWindow.on('closed', () => {
    splashWindow = null;
  });
  setTimeout(() => {
    if (!mainReady) revealMainWindow(true);
  }, 5000);
}

function revealMainWindow(force = false) {
  if (!mainWindow || revealScheduled) return;
  if (!mainReady && !force) return;
  revealScheduled = true;
  const minimum = 2600;
  const delay = splashStartedAt ? Math.max(0, minimum - (Date.now() - splashStartedAt)) : 0;
  setTimeout(() => {
    if (splashWindow && !splashWindow.isDestroyed()) splashWindow.close();
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.show();
      mainWindow.focus();
    }
  }, delay);
}

function bootstrap() {
  const settings = store.getSettings();
  return {
    settings,
    ...getSkinState(),
    instances: listInstances(),
    activeGame: getActiveGame(),
    account: auth.getPublicState(),
    system: {
      platform: process.platform,
      arch: process.arch,
      totalMemoryMb: Math.round(os.totalmem() / 1024 / 1024),
      appVersion: app.getVersion(),
      gameDir: settings.gameDir,
      isMaximized: mainWindow ? mainWindow.isMaximized() : false,
      dev: isDev,
      edition: IS_LITE ? 'lite' : 'full',
    },
  };
}

function normalizeGameDir(input) {
  if (!input || typeof input !== 'string') return store.getSettings().gameDir;
  const resolved = path.resolve(input);
  ensureDir(resolved);
  return resolved;
}

function openMicrosoftLoginWindow() {
  return new Promise((resolve, reject) => {
    if (loginWindow && !loginWindow.isDestroyed()) {
      loginWindow.focus();
      reject(new Error('Microsoft 登录窗口已经打开'));
      return;
    }
    let settled = false;
    let finished = false;
    const finish = (error, code) => {
      if (settled) return;
      settled = true;
      clearTimeout(timeout);
      if (loginWindow && !loginWindow.isDestroyed()) {
        finished = true;
        loginWindow.close();
      }
      if (error) reject(error);
      else resolve(code);
    };
    const timeout = setTimeout(() => finish(new Error('Microsoft 登录超时，请重试')), 10 * 60 * 1000);
    loginWindow = new BrowserWindow({
      width: 520,
      height: 720,
      parent: mainWindow || undefined,
      modal: Boolean(mainWindow),
      show: false,
      title: '登录 Microsoft',
      backgroundColor: '#ffffff',
      autoHideMenuBar: true,
      webPreferences: {
        nodeIntegration: false,
        contextIsolation: true,
        sandbox: true,
        partition: 'persist:tycl-microsoft-login',
        spellcheck: false,
      },
    });
    loginWindow.setMenuBarVisibility(false);
    const userAgent = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36 Edg/131.0.0.0';
    loginWindow.webContents.setUserAgent(userAgent);
    loginWindow.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
    const checkUrl = (event, url) => {
      if (!url.startsWith(auth.REDIRECT_URI)) return;
      if (event) event.preventDefault();
      try {
        const parsed = new URL(url);
        const error = parsed.searchParams.get('error');
        const description = parsed.searchParams.get('error_description');
        const code = parsed.searchParams.get('code');
        if (error) finish(new Error(description || `Microsoft 登录失败：${error}`));
        else if (code) finish(null, code);
      } catch {
        finish(new Error('无法解析 Microsoft 登录响应'));
      }
    };
    loginWindow.webContents.on('will-redirect', (event, url) => checkUrl(event, url));
    loginWindow.webContents.on('will-navigate', (event, url) => checkUrl(event, url));
    loginWindow.webContents.on('did-navigate', (_event, url) => checkUrl(null, url));
    loginWindow.once('ready-to-show', () => loginWindow.show());
    loginWindow.on('closed', () => {
      loginWindow = null;
      if (!settled) {
        settled = true;
        clearTimeout(timeout);
        reject(new Error(finished ? 'Microsoft 登录已取消' : 'Microsoft 登录窗口已关闭'));
      }
    });
    loginWindow.loadURL(auth.getAuthUrl()).catch((error) => finish(error));
  });
}

function registerIpc() {
  tasks = new TaskManager(broadcast);

  ipcMain.handle('app:bootstrap', async () => bootstrap());
  ipcMain.handle('messages:list', async () => messages.list());
  ipcMain.handle('messages:refresh', async () => messages.refresh());
  ipcMain.handle('messages:read', async (_, ids) => messages.markRead(ids));
  ipcMain.handle('app:discover-egg', async (_, kind) => {
    const allowed = new Set(['creeper', 'dev', 'herobrine', 'christmas', 'supernova', 'starlight']);
    if (!allowed.has(kind)) throw new Error('未知彩蛋');
    const settings = store.getSettings();
    const discovered = [...new Set([...(settings.discoveredEggs || []), kind])];
    store.saveSettings({ discoveredEggs: discovered });
    broadcast('bootstrap:changed', bootstrap());
    return discovered;
  });
  ipcMain.handle('app:open-path', async (_, target) => {
    if (!target) return { ok: false };
    const error = await shell.openPath(path.resolve(target));
    return { ok: !error, error };
  });
  ipcMain.handle('app:show-in-folder', async (_, target) => {
    if (target && fs.existsSync(target)) shell.showItemInFolder(path.resolve(target));
    return { ok: true };
  });
  ipcMain.handle('app:open-external', async (_, url) => {
    const allowed = /^https:\/\/([a-z0-9-]+\.)?(modrinth\.com|github\.com|minecraft\.net|fabricmc\.net|quiltmc\.org|minecraftforge\.net|mojang\.com)/i;
    if (!allowed.test(url) && !/^mailto:[^\s]+@[^\s]+\.[^\s]+$/i.test(url)) return { ok: false };
    await shell.openExternal(url);
    return { ok: true };
  });

  ipcMain.handle('settings:save', async (_, patch) => {
    const current = store.getSettings();
    const next = { ...patch };
    if (typeof next.gameDir === 'string') next.gameDir = normalizeGameDir(next.gameDir);
    if (Array.isArray(next.instances)) delete next.instances;
    if (next.player) {
      next.player = { ...current.player, ...next.player };
    }
    const settings = store.saveSettings(next);
    nativeTheme.themeSource = settings.theme === 'dark' ? 'dark' : settings.theme === 'system' ? 'system' : 'light';
    return { settings, ...getSkinState(), instances: listInstances() };
  });

  ipcMain.handle('dialog:directory', async (_, options = {}) => {
    const result = await dialog.showOpenDialog(mainWindow, {
      title: options.title || '选择文件夹',
      defaultPath: options.defaultPath || store.getSettings().gameDir,
      properties: ['openDirectory', 'createDirectory'],
    });
    return { canceled: result.canceled, path: result.filePaths[0] || '' };
  });

  ipcMain.handle('dialog:file', async (_, options = {}) => {
    const result = await dialog.showOpenDialog(mainWindow, {
      title: options.title || '选择文件',
      defaultPath: options.defaultPath || '',
      filters: options.filters || [{ name: '所有文件', extensions: ['*'] }],
      properties: ['openFile'],
    });
    return { canceled: result.canceled, path: result.filePaths[0] || '' };
  });

  ipcMain.handle('java:detect', async () => {
    const javas = await detectJava({ refresh: true });
    return { javas, settings: store.getSettings() };
  });
  ipcMain.handle('java:install', async (_, major = 21) => downloadJavaRuntime(Number(major) || 21));

  ipcMain.handle('skin:set', async (_, payload) => setActiveSkin(payload));
  ipcMain.handle('skin:upload', async (_, payload) => uploadSkin(payload));
  ipcMain.handle('player:update', async (_, payload) => setPlayerProfile(payload));

  ipcMain.handle('account:microsoft-login', async () => {
    const code = await openMicrosoftLoginWindow();
    const account = await auth.loginWithCode(code);
    broadcast('account:changed', auth.getPublicState());
    return { account: auth.getPublicState(), ...bootstrap() };
  });
  ipcMain.handle('account:logout', async () => {
    const account = auth.logoutMicrosoft();
    broadcast('account:changed', account);
    return { account, ...bootstrap() };
  });
  ipcMain.handle('account:offline', async () => {
    const account = auth.setOfflineMode();
    broadcast('account:changed', account);
    return { account, ...bootstrap() };
  });
  ipcMain.handle('account:cancel-login', async () => {
    if (loginWindow && !loginWindow.isDestroyed()) loginWindow.close();
    return { ok: true };
  });

  ipcMain.handle('updates:check', async () => updater.checkForUpdates());
  ipcMain.handle('updates:rollback', async () => updater.rollbackUpdate());
  ipcMain.handle('updates:import', async () => {
    const result = await dialog.showOpenDialog(mainWindow, {
      title: '选择 TYCL 更新包',
      filters: [
        { name: 'TYCL 更新包', extensions: ['zip', 'tyclupdate'] },
        { name: '应用资源包', extensions: ['asar'] },
        { name: '所有文件', extensions: ['*'] },
      ],
      properties: ['openFile'],
    });
    if (result.canceled || !result.filePaths[0]) return { canceled: true };
    return updater.prepareUpdate(result.filePaths[0]);
  });
  ipcMain.handle('updates:download', async (_, options) => updater.downloadUpdate(options));
  ipcMain.handle('updates:install', async (_, options) => {
    const result = updater.scheduleInstall(options);
    if (result.ok) {
      setTimeout(() => app.quit(), 600);
    }
    return result;
  });
  ipcMain.handle('updates:info', async () => updater.getInfo());

  ipcMain.handle('versions:list', async () => listVersions());
  ipcMain.handle('versions:loaders', async (_, mcVersion) => getLoaders(mcVersion));

  ipcMain.handle('versions:install', async (_, options) => {
    if (!options || !options.mcVersion) throw new Error('缺少游戏版本');
    const loader = ['vanilla', 'fabric', 'forge', 'quilt'].includes(options.loader) ? options.loader : 'vanilla';
    const title = options.loader === 'vanilla'
      ? `安装 Minecraft ${options.mcVersion}`
      : `安装 ${options.mcVersion} · ${options.loader}`;
    return tasks.start({
      kind: 'install',
      title,
      worker: (task) => installGameTask(task, { ...options, loader }),
    });
  });

  ipcMain.handle('instances:launch', async (_, instanceId, options = {}) => {
    const instance = getInstance(instanceId);
    if (!instance) throw new Error('实例不存在');
    return tasks.start({
      kind: 'launch',
      title: options.serverAddress ? `联机 · ${instance.name}` : options.worldName ? `继续 · ${instance.name}` : `启动 ${instance.name}`,
      worker: async (task) => {
        if (options.safeMode) instanceTools.setAllModsEnabled(instanceId, false);
        try { await instanceTools.ensureLaunchSnapshot(instanceId); } catch { /* ignore */ }
        return launchInstance(instanceId, task, {
          onStatus: (status) => {
            broadcast('game:status', status);
            if (status.type === 'running' && store.getSettings().minimizeOnLaunch !== false && mainWindow && !mainWindow.isDestroyed()) {
              mainWindow.minimize();
            }
          },
          serverAddress: options.serverAddress || '',
          worldName: options.worldName || '',
        });
      },
    });
  });
  ipcMain.handle('instances:worlds', async (_, instanceId) => instanceTools.listWorlds(instanceId));
  ipcMain.handle('servers:list', async () => servers.listServers());
  ipcMain.handle('servers:add', async (_, payload) => servers.addServer(payload));
  ipcMain.handle('servers:remove', async (_, id) => servers.removeServer(id));
  ipcMain.handle('servers:ping', async (_, address) => servers.pingServer(address));
  ipcMain.handle('servers:ping-all', async () => servers.pingAll());
  ipcMain.handle('tunnel:start', async (_, options) => tunnel.startTunnel(options));
  ipcMain.handle('tunnel:stop', async () => tunnel.stopTunnel());
  ipcMain.handle('tunnel:state', async () => tunnel.getTunnelState());
  ipcMain.handle('tunnel:check', async () => ({ installed: tunnel.hasBore(), path: tunnel.hasBore() ? tunnel.borePath() : '' }));
  ipcMain.handle('tunnel:prepare', async () => {
    const file = await tunnel.ensureBore((patch) => broadcast('tunnel:progress', patch));
    return { installed: fs.existsSync(file), path: file };
  });
  ipcMain.handle('ai:intent', async (_, text) => intent.find(text));
  ipcMain.handle('ai:chat', async (_, messages) => ai.chat(messages));
  ipcMain.handle('ai:test', async () => ai.testConnection());
  ipcMain.handle('ai:local-status', async () => ai.localStatus(store.getSettings()));
  ipcMain.handle('ai:knowledge', async () => ({ count: require('./knowledge').count() }));
  ipcMain.handle('ai:analyze-crash', async (_, instanceId) => ai.analyzeCrash(instanceId));
  ipcMain.handle('ai:fix-crash', async (_, instanceId) => ai.fixCrash(instanceId));
  ipcMain.handle('ai:prepare', async (_, options) => tasks.start({
    kind: 'ai',
    title: `AI 准备 · ${options.title || '整合包'}`,
    worker: async (task) => {
      const result = await modrinth.installModpackTask(task, options);
      const instance = result.instance;
      instanceTools.updateSettings(instance.id, { javaMemoryMb: 4096 });
      if (options.autoRoom === false) return { instance, room: null, warning: '' };
      let room = null;
      let warning = '';
      try {
        const server = await serverManager.startDedicatedServer(instance.id, { port: 25565, motd: 'TYCL AI Room', memoryMb: 4096 });
        const tunnelInfo = await tunnel.startTunnel({ id: 'game', port: server.port });
        const roomInfo = await roomService.start({ instanceId: instance.id, password: '', whitelist: false });
        const gamePort = String(tunnelInfo.address).split(':').pop();
        const servicePort = String(roomInfo.address).split(':').pop();
        room = { code: `${gamePort}-${servicePort}`, address: tunnelInfo.address, serviceAddress: roomInfo.address, port: server.port };
      } catch (error) {
        warning = error.message;
      }
      return { instance, room, warning };
    },
  }));
  ipcMain.handle('ai:parse-intent', async (_, text) => intent.parse(text));
  ipcMain.handle('room:start', async (_, options) => roomService.start(options));
  ipcMain.handle('room:stop', async () => roomService.stop());
  ipcMain.handle('room:state', async () => roomService.getState());
  ipcMain.handle('room:join', async (_, options) => roomService.join(options));
  ipcMain.handle('room:authorize', async (_, options) => roomService.authorize(options));
  ipcMain.handle('lan:start', async () => lan.start());
  ipcMain.handle('lan:list', async () => lan.list());
  ipcMain.handle('server:start', async (_, options) => serverManager.startDedicatedServer(options.instanceId, {
    ...options,
    onProgress: (progress) => broadcast('server:progress', { instanceId: options.instanceId, ...progress }),
  }));
  ipcMain.handle('server:state', async () => serverManager.getServerState());
  ipcMain.handle('server:stop', async () => serverManager.stopDedicatedServer());
  ipcMain.handle('server:force-stop', async () => serverManager.forceStopServer());
  ipcMain.handle('server:snapshots', async (_, instanceId) => serverManager.listSnapshots(instanceId));
  ipcMain.handle('server:snapshot-create', async (_, instanceId, label) => serverManager.takeSnapshot(instanceId, label));
  ipcMain.handle('server:snapshot-restore', async (_, instanceId, snapshotId) => serverManager.restoreSnapshot(instanceId, snapshotId));
  ipcMain.handle('instances:server-fingerprint', async (_, instanceId) => serverManager.getServerFingerprint(instanceId));
  ipcMain.handle('instances:delete', async (_, instanceId) => deleteInstance(instanceId));
  ipcMain.handle('instances:details', async (_, instanceId) => {
    const instance = getInstance(instanceId);
    if (!instance) throw new Error('实例不存在');
    return {
      instance,
      mods: instanceTools.listMods(instanceId),
      worlds: instanceTools.listWorlds(instanceId),
      screenshots: instanceTools.listScreenshots(instanceId),
      backups: instanceTools.listBackups(),
      resources: instanceTools.listResources(instanceId),
    };
  });
  ipcMain.handle('instances:update-settings', async (_, instanceId, patch) => instanceTools.updateSettings(instanceId, patch));
  ipcMain.handle('instances:mod-toggle', async (_, instanceId, file, enabled) => instanceTools.toggleMod(instanceId, file, enabled));
  ipcMain.handle('instances:mod-delete', async (_, instanceId, file) => instanceTools.deleteMod(instanceId, file));
  ipcMain.handle('instances:mod-updates', async (_, instanceId) => instanceTools.checkModUpdates(instanceId));
  ipcMain.handle('instances:resources', async (_, instanceId) => instanceTools.listResources(instanceId));
  ipcMain.handle('instances:resource-add', async (_, instanceId, kind) => {
    const result = await dialog.showOpenDialog(mainWindow, {
      title: kind === 'saves' ? '导入 Minecraft 存档' : kind === 'shaderpacks' ? '导入光影包' : '导入资源包',
      properties: ['openFile'],
      filters: kind === 'saves'
        ? [{ name: 'Minecraft 存档', extensions: ['zip', 'mcworld'] }, { name: '所有文件', extensions: ['*'] }]
        : [{ name: 'ZIP 包', extensions: ['zip'] }],
    });
    if (result.canceled || !result.filePaths[0]) return { ok: false, cancelled: true };
    const added = instanceTools.addResource(instanceId, kind, result.filePaths[0]);
    return { ...added, resources: instanceTools.listResources(instanceId) };
  });
  ipcMain.handle('instances:resource-enable', async (_, instanceId, name, enabled) => instanceTools.setResourceEnabled(instanceId, name, enabled));
  ipcMain.handle('instances:choose-import', async () => {
    const result = await dialog.showOpenDialog(mainWindow, {
      title: '选择实例或整合包',
      filters: [{ name: '实例 / 整合包', extensions: ['zip', 'mrpack'] }],
      properties: ['openFile'],
    });
    return result.canceled ? { cancelled: true } : { file: result.filePaths[0] };
  });
  ipcMain.handle('instances:inspect-import', async (_, filePath) => {
    if (!filePath || !fs.existsSync(filePath)) throw new Error('文件不存在');
    if (instanceTools.isModpackArchive(filePath)) return modrinth.inspectLocalModpack(filePath);
    return instanceTools.inspectExternalInstance(filePath);
  });
  ipcMain.handle('instances:import-external', async (_, filePath = '') => {
    let target = String(filePath || '').trim();
    if (!target) {
      const result = await dialog.showOpenDialog(mainWindow, {
        title: '选择外部实例或整合包',
        filters: [{ name: '实例 / 整合包', extensions: ['zip', 'mrpack'] }],
        properties: ['openFile'],
      });
      if (result.canceled || !result.filePaths[0]) return { cancelled: true };
      target = result.filePaths[0];
    }
    if (!fs.existsSync(target)) throw new Error('找不到拖入的文件');
    if (instanceTools.isModpackArchive(target)) {
      const task = await tasks.start({
        kind: 'modpack',
        title: `安装整合包 · ${path.basename(target)}`,
        worker: (taskHandle) => modrinth.installLocalModpackTask(taskHandle, { filePath: target }),
      });
      return { modpack: true, task };
    }
    return instanceTools.importExternalInstance(target);
  });
  ipcMain.handle('instances:logs', async (_, instanceId) => instanceTools.readInstanceLogs(instanceId));
  ipcMain.handle('instances:crash-report', async (_, instanceId) => instanceTools.createCrashReport(instanceId));
  ipcMain.handle('instances:resource-delete', async (_, instanceId, kind, name) => {
    const result = instanceTools.deleteResource(instanceId, kind, name);
    return { ...result, resources: instanceTools.listResources(instanceId) };
  });
  ipcMain.handle('instances:backup-world', async (_, instanceId, worldName) => instanceTools.backupWorld(instanceId, worldName));
  ipcMain.handle('instances:backup', async (_, instanceId) => instanceTools.backupInstance(instanceId));
  ipcMain.handle('backups:list', async () => instanceTools.listBackups());
  ipcMain.handle('instances:export', async (_, instanceId) => {
    const instance = getInstance(instanceId);
    if (!instance) throw new Error('实例不存在');
    const result = await dialog.showSaveDialog(mainWindow, {
      title: '导出 TYCL 实例',
      defaultPath: path.join(app.getPath('documents'), `${instance.name}.tyclinstance.zip`),
      filters: [{ name: 'TYCL 实例备份', extensions: ['zip'] }],
    });
    if (result.canceled || !result.filePath) return { ok: false, cancelled: true };
    return instanceTools.exportInstance(instanceId, result.filePath);
  });
  ipcMain.handle('instances:import', async () => {
    const result = await dialog.showOpenDialog(mainWindow, {
      title: '导入 TYCL 实例',
      properties: ['openFile'],
      filters: [{ name: 'TYCL 实例备份', extensions: ['zip'] }],
    });
    if (result.canceled || !result.filePaths[0]) return { ok: false, cancelled: true };
    return instanceTools.importArchive(result.filePaths[0]);
  });
  ipcMain.handle('instances:restore-backup', async (_, file) => instanceTools.importArchive(file));
  ipcMain.handle('instances:repair', async (_, instanceId) => {
    const instance = getInstance(instanceId);
    if (!instance) throw new Error('实例不存在');
    return tasks.start({
      kind: 'install',
      title: `修复实例 · ${instance.name}`,
      worker: async (task) => {
        repairInstanceFiles(instance);
        return installVersionCore(task, { mcVersion: instance.baseVersion, loader: instance.loader, loaderVersion: instance.loaderVersion });
      },
    });
  });
  ipcMain.handle('instances:update-modpack', async (_, instanceId, versionId) => {
    const instance = getInstance(instanceId);
    if (!instance || !instance.modpack) throw new Error('该实例不是整合包实例');
    return tasks.start({
      kind: 'modpack',
      title: `更新整合包 · ${instance.modpack.title || instance.name}`,
      worker: (task) => modrinth.updateModpackTask(task, { instance, versionId }),
    });
  });
  ipcMain.handle('instances:open-folder', async (_, instanceId) => {
    const instance = getInstance(instanceId);
    if (!instance) throw new Error('实例不存在');
    const error = await shell.openPath(instance.gameDir);
    return { ok: !error, error };
  });
  ipcMain.handle('game:active', async () => getActiveGame());
  ipcMain.handle('game:stop', async () => stopGame());
  ipcMain.handle('game:logs', async () => recentLogs());

  ipcMain.handle('task:cancel', async (_, id) => tasks.cancel(id));
  ipcMain.handle('task:pause', async (_, id) => tasks.pause(id));
  ipcMain.handle('task:resume', async (_, id) => tasks.resume(id));

  ipcMain.handle('resources:search', async (_, options) => modrinth.search(options));
  ipcMain.handle('translate:texts', async (_, texts, target) => translate.translateTexts(texts, target));
  ipcMain.handle('diagnostics:get', async (_, instanceId, options) => diagnostics.getDiagnostics(instanceId, options));
  ipcMain.handle('network:speedtest', async () => network.testSources());
  ipcMain.handle('news:list', async (_, options) => news.getMinecraftNews(options));
  ipcMain.handle('resources:project', async (_, id) => modrinth.getProject(id));
  ipcMain.handle('resources:versions', async (_, id, options) => modrinth.getVersions(id, options));
  ipcMain.handle('resources:install-mod', async (_, options) => {
    return tasks.start({
      kind: 'mod',
      title: `安装 Mod · ${options.title || options.projectId}`,
      worker: (task) => modrinth.installModTask(task, options),
    });
  });
  ipcMain.handle('curseforge:search', async (_, options) => curseforge.search(options));
  ipcMain.handle('curseforge:install', async (_, options) => tasks.start({
    kind: 'mod',
    title: `CurseForge · ${options.title || options.modId}`,
    worker: (task) => curseforge.installCurseModTask(task, options),
  }));
  ipcMain.handle('resources:install-modpack', async (_, options) => {
    return tasks.start({
      kind: 'modpack',
      title: `安装整合包 · ${options.title || options.projectId}`,
      worker: (task) => modrinth.installModpackTask(task, options),
    });
  });
  ipcMain.handle('lab:scan-conflicts', async (_, instanceId = '') => lab.scanConflicts(instanceId));
  ipcMain.handle('lab:export-server', async (_, filePath = '') => {
    let target = String(filePath || '').trim();
    if (!target) {
      const picked = await dialog.showOpenDialog(mainWindow, {
        title: '选择客户端整合包',
        filters: [{ name: 'Modrinth 整合包', extensions: ['mrpack'] }, { name: '整合包', extensions: ['zip'] }],
        properties: ['openFile'],
      });
      if (picked.canceled || !picked.filePaths[0]) return { cancelled: true };
      target = picked.filePaths[0];
    }
    if (!fs.existsSync(target)) throw new Error('找不到拖入的整合包文件');
    const defaultName = path.basename(target).replace(/\\.(mrpack|zip)$/i, '') + '-server.mrpack';
    const save = await dialog.showSaveDialog(mainWindow, {
      title: '导出服务器整合包',
      defaultPath: path.join(require('os').homedir(), 'Downloads', defaultName),
      filters: [{ name: 'Modrinth 整合包', extensions: ['mrpack'] }],
    });
    if (save.canceled || !save.filePath) return { cancelled: true };
    return lab.exportServerPack(target, save.filePath);
  });
  ipcMain.handle('resources:import-modpack', async (_, filePath = '') => {
    let target = String(filePath || '').trim();
    if (!target) {
      const result = await dialog.showOpenDialog(mainWindow, {
        title: '选择整合包文件',
        filters: [{ name: 'Modrinth 整合包', extensions: ['mrpack'] }, { name: '整合包', extensions: ['zip'] }],
        properties: ['openFile'],
      });
      if (result.canceled || !result.filePaths[0]) return { cancelled: true };
      target = result.filePaths[0];
    }
    if (!fs.existsSync(target)) throw new Error('找不到拖入的整合包文件');
    if (!/\.(mrpack|zip)$/i.test(target)) throw new Error('请拖入 .mrpack 或 .zip 文件');
    return tasks.start({
      kind: 'modpack',
      title: `导入整合包 · ${path.basename(target)}`,
      worker: (task) => modrinth.installLocalModpackTask(task, { filePath: target }),
    });
  });

  ipcMain.handle('window:minimize', async () => {
    if (mainWindow) mainWindow.minimize();
  });
  ipcMain.handle('window:toggle-maximize', async () => {
    if (!mainWindow) return false;
    if (mainWindow.isMaximized()) mainWindow.unmaximize();
    else mainWindow.maximize();
    return mainWindow.isMaximized();
  });
  ipcMain.handle('app:disclaimer-pending', async (_, value) => { disclaimerPending = Boolean(value); });
  ipcMain.handle('app:quit', async () => { app.quit(); });
  ipcMain.handle('window:close', async () => {
    if (disclaimerPending) { app.quit(); return; }
    if (mainWindow) mainWindow.close();
  });
  ipcMain.handle('window:is-maximized', async () => (mainWindow ? mainWindow.isMaximized() : false));
  ipcMain.handle('theme:native', async (_, source) => {
    nativeTheme.themeSource = source === 'dark' ? 'dark' : source === 'system' ? 'system' : 'light';
    return nativeTheme.shouldUseDarkColors;
  });
}

function consumeUpdateRestartFlag() {
  try {
    const flag = path.join(app.getPath('userData'), 'tycl-update-restart.flag');
    if (fs.existsSync(flag)) {
      fs.rmSync(flag, { force: true });
      return true;
    }
  } catch {
    // ignore
  }
  return false;
}

function consumeLegacyUpdateRestart() {
  try {
    const log = path.join(paths.data(), 'updates', 'update.log');
    if (!fs.existsSync(log)) return false;
    const stat = fs.statSync(log);
    if (Date.now() - stat.mtimeMs > 15 * 60 * 1000) return false;
    const text = fs.readFileSync(log, 'utf8');
    if (!/update applied|restarted TYCL/i.test(text)) return false;
    try {
      fs.renameSync(log, `${log}.last-${Date.now()}`);
    } catch {
      fs.rmSync(log, { force: true });
    }
    return true;
  } catch {
    return false;
  }
}

const gotLock = app.requestSingleInstanceLock();
if (!gotLock) {
  app.quit();
} else {
  app.on('second-instance', () => {
    if (mainWindow) {
      if (mainWindow.isMinimized()) mainWindow.restore();
      mainWindow.focus();
    }
  });
  app.whenReady().then(async () => {
    app.setAppUserModelId(IS_LITE ? 'com.tycl.lite' : 'com.tycl.launcher');
    nativeTheme.themeSource = store.getSettings().theme === 'dark' ? 'dark' : store.getSettings().theme === 'system' ? 'system' : 'light';
    registerIpc();
    const skipSplash = process.argv.includes('--no-splash') || consumeUpdateRestartFlag() || consumeLegacyUpdateRestart();
    if (!skipSplash) createSplashWindow();
    if (store.getSettings().accountMode === 'microsoft') {
      auth.ensureAccountSkin()
        .then(() => broadcast('bootstrap:changed'))
        .catch(() => null);
    }
    createWindow({ immediate: skipSplash });
    if (isDev && mainWindow) mainWindow.webContents.openDevTools({ mode: 'detach' });
    app.on('activate', () => {
      if (BrowserWindow.getAllWindows().length === 0) createWindow({ immediate: true });
    });
  });
}

app.on('before-quit', () => {
  if (tasks) tasks.cancelAll();
  try { roomService.stop(); } catch { /* ignore */ }
  try { tunnel.stopTunnel(); } catch { /* ignore */ }
  try { lan.stop(); } catch { /* ignore */ }
  try { serverManager.forceStopServer(); } catch { /* ignore */ }
});
app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});
