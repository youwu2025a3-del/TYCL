'use strict';

const path = require('path');
const fs = require('fs');

const root = path.join(__dirname, '..');
const version = '1.0.0';

(async () => {
  try {
    const { packager } = await import('@electron/packager');
    const appPaths = await packager({
      dir: root,
      name: 'TYCL Lite',
      executableName: 'TYCL Lite',
      platform: 'win32',
      arch: 'x64',
      out: path.join(root, 'dist-lite'),
      overwrite: true,
      prune: true,
      asar: true,
      extraResource: [path.join(root, 'third_party')],
      icon: path.join(root, 'src', 'assets', 'icon.ico'),
      appVersion: version,
      buildVersion: version,
      appCopyright: 'Copyright © 2026 A3Y8',
      win32metadata: {
        CompanyName: 'A3Y8',
        FileDescription: 'TYCL Lite Minecraft Launcher',
        ProductName: 'TYCL Lite',
        InternalName: 'TYCL Lite',
        OriginalFilename: 'TYCL Lite.exe',
      },
      ignore: [
        /^\/dist($|\/)/,
        /^\/dist-lite($|\/)/,
        /^\/screenshots($|\/)/,
        /^\/server($|\/)/,
        /^\/third_party($|\/)/,
        /^\..+/,
        /^\/_[^/]+$/,
        /^\/鍚姩TYCL\.bat$/,
        /^\/README\.md$/,
        /^\/LICENSE$/,
        /^\/update\.example\.json$/,
        /^\/release-notes.*\.md$/,
      ],
    });
    const localesDir = path.join(appPaths[0], 'locales');
    if (fs.existsSync(localesDir)) {
      for (const name of fs.readdirSync(localesDir)) {
        if (!/^(en-US|zh-CN|zh-TW)\.pak$/.test(name)) fs.rmSync(path.join(localesDir, name), { force: true });
      }
    }
    console.log('PACKAGED LITE', appPaths.join(', '));
  } catch (error) {
    console.error(error);
    process.exitCode = 1;
  }
})();
