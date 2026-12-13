'use strict';

const path = require('path');
const fs = require('fs');

const root = path.join(__dirname, '..');

(async () => {
  try {
    const { packager } = await import('@electron/packager');
    const appPaths = await packager({
      dir: root,
      name: 'TYCL',
      executableName: 'TYCL',
      platform: 'win32',
      arch: 'x64',
      out: path.join(root, 'dist'),
      overwrite: true,
      prune: true,
      asar: true,
      extraResource: [path.join(root, 'third_party')],
      icon: path.join(root, 'src', 'assets', 'icon.ico'),
      appVersion: require(path.join(root, 'package.json')).version,
      buildVersion: require(path.join(root, 'package.json')).version,
      appCopyright: 'Copyright © 2026 A3Y8',
      win32metadata: {
        CompanyName: 'A3Y8',
        FileDescription: 'TYCL Minecraft Launcher',
        ProductName: 'TYCL',
        InternalName: 'TYCL',
        OriginalFilename: 'TYCL.exe',
      },
      ignore: [
        /^\/dist($|\/)/,
        /^\/dist-lite($|\/)/,
        /^\/screenshots($|\/)/,
        /^\/server($|\/)/,
        /^\/third_party($|\/)/,
        /^\..+/,
        /^\/_[^/]+$/,
        /^\/启动TYCL\.bat$/,
        /^\/README\.md$/,
        /^\/LICENSE$/,
        /^\/update\.example\.json$/,
      ],
    });
    const localesDir = path.join(appPaths[0], 'locales');
    if (fs.existsSync(localesDir)) {
      for (const name of fs.readdirSync(localesDir)) {
        if (!/^(en-US|zh-CN|zh-TW)\.pak$/.test(name)) fs.rmSync(path.join(localesDir, name), { force: true });
      }
    }
    console.log('PACKAGED', appPaths.join(', '));
  } catch (error) {
    console.error(error);
    process.exitCode = 1;
  }
})();
