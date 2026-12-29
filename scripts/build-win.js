'use strict';

var path = require('path');
var fs = require('fs');
var execFileSync = require('child_process').execFileSync;
var packager = require('@electron/packager').packager; // a named export since packager 19
var fuses = require('./fuses.js');
var pagePolicy = require('./page-policy.js');

// What app.asar holds. Exported so tests/package.test.js checks the same list.
var SHIPPED = /^\/(electron(\/(main|preload|navigation|window-options|ipc-guard|bridge-calls|net-request|oauth-callback|launch|spelling|about|recent-files|disk-check|app-menu)\.js|\/icon\.(png|ico))?|write_on\.html|drawing(\/(write-on-drawing\.js|THIRD-PARTY-LICENSES\.txt|manifest\.json))?|dictionaries(\/([a-z]{2,3}(-[A-Za-z]+)*-\d+-\d+\.bdic|LICENSES\.txt|manifest\.json))?|package\.json)$/;

async function buildWin() {
  var rootDir = path.resolve(__dirname, '..');
  var distDir = path.join(rootDir, 'dist');
  var writeOnHtml = path.join(rootDir, 'write_on.html');

  if (!fs.existsSync(writeOnHtml)) {
    throw new Error('write_on.html missing — run build:html first.');
  }
  if (!fs.existsSync(path.join(rootDir, 'drawing', 'write-on-drawing.js'))) {
    throw new Error('drawing/write-on-drawing.js missing — run build:drawing first.');
  }

  console.log('Packaging drafti.ng for Windows (win32-x64)...');
  var appPaths = await packager({
    dir: rootDir,
    name: 'Write_On',
    platform: 'win32',
    arch: 'x64',
    out: distDir,
    overwrite: true,
    asar: true,
    // Ship only the app: its Electron files, the built page, the drawing bundle beside it
    // (docs/adr/0044), the spelling dictionaries (docs/adr/0051) and package.json (no node_modules: the app has no runtime dependencies). tests/package.test.js checks app.asar's contents.
    ignore: function (file) {
      return file !== '' && !SHIPPED.test(file);
    },
    // The page as it ships, its script allowed by hash (docs/adr/0084), before app.asar is made.
    afterCopy: [async function (copied) {
      pagePolicy.writeShipped(writeOnHtml, path.join(copied.buildPath, 'write_on.html'));
    }]
  });

  await fuses.setFuses(path.join(appPaths[0], 'Write_On.exe'));
  console.log('Packaged app folder:', appPaths[0]);

  var zipPath = path.join(distDir, 'Write_On-win32-x64.zip');
  if (fs.existsSync(zipPath)) {
    fs.unlinkSync(zipPath);
  }

  execFileSync('python3', ['-m', 'zipfile', '-c', 'Write_On-win32-x64.zip', 'Write_On-win32-x64'], {
    cwd: distDir,
    stdio: 'inherit'
  });

  console.log('Created portable Windows archive:', zipPath);
}

if (require.main === module) {
  buildWin().catch(function (err) {
    console.error(err);
    process.exit(1);
  });
}

module.exports = { SHIPPED: SHIPPED };
