'use strict';

var path = require('path');
var fs = require('fs');
var execFileSync = require('child_process').execFileSync;
var packager = require('@electron/packager');

async function buildWin() {
  var rootDir = path.resolve(__dirname, '..');
  var distDir = path.join(rootDir, 'dist');
  var writeOnHtml = path.join(rootDir, 'write_on.html');

  if (!fs.existsSync(writeOnHtml)) {
    throw new Error('write_on.html missing — run build:html first.');
  }

  console.log('Packaging Write_On for Windows (win32-x64)...');
  var appPaths = await packager({
    dir: rootDir,
    name: 'Write_On',
    platform: 'win32',
    arch: 'x64',
    out: distDir,
    overwrite: true,
    asar: true,
    ignore: [
      /^\/dist($|\/)/,
      /^\/tests($|\/)/,
      /^\/\.git($|\/)/,
      /^\/scripts($|\/)/,
      /^\/test-results($|\/)/,
      /^\/Start_Write_On_Browser\.bat$/
    ]
  });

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

buildWin().catch(function (err) {
  console.error(err);
  process.exit(1);
});
