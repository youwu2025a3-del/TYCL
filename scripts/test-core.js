'use strict';

const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const Module = require('module');
const AdmZip = require('adm-zip');

const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'tycl-test-'));
const fakeElectron = {
  app: {
    getPath: () => temp,
    getVersion: () => '2.3.10',
    isPackaged: false,
  },
  ipcMain: { handle() {} },
  dialog: {},
};
const originalLoad = Module._load;
Module._load = function load(request, parent, isMain) {
  if (request === 'electron') return fakeElectron;
  return originalLoad.call(this, request, parent, isMain);
};

const { mergeLoaderProfile, sanitizeLibraries } = require('../electron/installer');
const instanceTools = require('../electron/instance-tools');
const { compareVersions } = require('../electron/updater');
const { requiredJavaMajor } = require('../electron/java');
const lab = require('../electron/lab');

function testMerge() {
  const base = {
    id: '26.3',
    mainClass: 'a',
    arguments: { jvm: [], game: [] },
    libraries: [
      { name: 'com.mojang:jtracy:1.14.38', downloads: { artifact: { path: 'jtracy.jar' } } },
      { name: 'com.mojang:jtracy:1.14.38:natives-windows', downloads: { artifact: { path: 'n.jar' } } },
    ],
  };
  const profile = {
    id: 'fabric',
    mainClass: 'b',
    libraries: [
      { name: 'com.mojang:jtracy:1.14.38:natives-windows', downloads: { artifact: { path: 'n.jar' } } },
    ],
  };
  const merged = mergeLoaderProfile(base, profile);
  assert(merged.libraries.some((item) => item.name === 'com.mojang:jtracy:1.14.38'), '普通 jtracy jar 必须保留');
  assert(merged.libraries.some((item) => item.name === 'com.mojang:jtracy:1.14.38:natives-windows'), 'natives 必须保留');
  assert.strictEqual(sanitizeLibraries([{ name: 'bad:natives-linux' }]).length, 0, '非当前平台 natives 应过滤');
}

function testVersions() {
  assert.strictEqual(compareVersions('2.3.10', '2.3.9'), 1);
  assert.strictEqual(compareVersions('v2.3.10', '2.3.10'), 0);
  assert.strictEqual(compareVersions('2.2.9', '2.3.0'), -1);
}

function testJavaMajor() {
  assert.strictEqual(requiredJavaMajor('1.20.1'), 17);
  assert.strictEqual(requiredJavaMajor('1.20.4'), 17);
  assert.strictEqual(requiredJavaMajor('1.20.5'), 21);
  assert.strictEqual(requiredJavaMajor('1.16.5'), 8);
  assert.strictEqual(requiredJavaMajor('1.17.1'), 16);
}

function testModpackArchive() {
  const plain = path.join(temp, 'plain.zip');
  const plainZip = new AdmZip();
  plainZip.addFile('readme.txt', Buffer.from('x'));
  plainZip.writeZip(plain);
  assert.strictEqual(instanceTools.isModpackArchive(plain), false);

  const pack = path.join(temp, 'sample.mrpack');
  const zip = new AdmZip();
  zip.addFile('modrinth.index.json', Buffer.from(JSON.stringify({ name: 'Sample', dependencies: { minecraft: '1.20.1', 'fabric-loader': '0.15.0' }, files: [] })));
  zip.writeZip(pack);
  assert.strictEqual(instanceTools.isModpackArchive(pack), true);
}

function testServerPack() {
  const input = path.join(temp, 'client.mrpack');
  const zip = new AdmZip();
  zip.addFile('modrinth.index.json', Buffer.from(JSON.stringify({
    name: 'Client Pack',
    versionId: '1',
    dependencies: { minecraft: '1.20.1', 'fabric-loader': '0.15.0' },
    files: [
      { path: 'mods/server.jar', env: { server: 'required' }, downloads: [] },
      { path: 'mods/client.jar', env: { server: 'unsupported' }, downloads: [] },
    ],
  })));
  zip.addFile('overrides/config/test.txt', Buffer.from('ok'));
  zip.addFile('client-overrides/config/client.txt', Buffer.from('no'));
  zip.writeZip(input);
  const output = path.join(temp, 'server.mrpack');
  const result = lab.exportServerPack(input, output);
  assert.strictEqual(result.fileCount, 1);
  assert(fs.existsSync(output));
  const out = new AdmZip(output);
  const index = JSON.parse(out.getEntry('modrinth.index.json').getData().toString('utf8'));
  assert.strictEqual(index.files.length, 1);
  assert.strictEqual(index.files[0].path, 'mods/server.jar');
  assert(out.getEntry('overrides/config/test.txt'), 'overrides 必须保留');
  assert.strictEqual(out.getEntry('client-overrides/config/client.txt'), null, 'client-overrides 不应保留');
}

try {
  testMerge();
  testVersions();
  testJavaMajor();
  testModpackArchive();
  testServerPack();
  console.log('Core tests passed');
} finally {
  fs.rmSync(temp, { recursive: true, force: true });
}
