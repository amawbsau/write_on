'use strict';

var fs = require('fs');
var path = require('path');
var execFileSync = require('child_process').execFileSync;
var pagePolicy = require('./page-policy.js');

function buildBrowserBundle() {
  var rootDir = path.resolve(__dirname, '..');
  var srcHtml = path.join(rootDir, 'write_on.html');
  var srcBat = path.join(rootDir, 'Start_Write_On_Browser.bat');
  var outDir = path.join(rootDir, 'dist', 'Write_On-browser');
  var outZip = path.join(rootDir, 'dist', 'Write_On-browser.zip');

  if (!fs.existsSync(srcHtml)) {
    throw new Error('Missing write_on.html — run `npm run build:html` first.');
  }
  if (!fs.existsSync(srcBat)) {
    throw new Error('Missing Start_Write_On_Browser.bat in repo root.');
  }

  // Ensure Start_Write_On_Browser.bat keeps Windows CRLF line endings for cmd.exe
  var batRaw = fs.readFileSync(srcBat, 'utf8').replace(/\r?\n/g, '\r\n');
  fs.writeFileSync(srcBat, batRaw, 'utf8');

  fs.mkdirSync(outDir, { recursive: true });
  pagePolicy.writeShipped(srcHtml, path.join(outDir, 'write_on.html'));
  fs.writeFileSync(path.join(outDir, 'Start_Write_On_Browser.bat'), batRaw, 'utf8');

  var readme = [
    'drafti.ng — Standalone Browser Edition (Windows)',
    '==============================================',
    '',
    'Why use Start_Write_On_Browser.bat?',
    '  Double-clicking write_on.html directly opens a file:// page, which sends',
    '  "Origin: null" to your Ghost blog and gets blocked by Ghost CORS security.',
    '',
    'Quick Start:',
    '  1. Extract this folder anywhere on your Windows PC.',
    '  2. Double-click Start_Write_On_Browser.bat.',
    '     (Opens drafti.ng in Microsoft Edge at http://localhost:8765/)',
    '  3. Open Publish -> Your blog (Ghost), enter your Blog URL, then Test Connection & Send.',
    '',
    'Notes:',
    '  - Zero installation and zero admin rights required (uses built-in Windows PowerShell).',
    '  - Fixed port 8765 keeps your browser drafts persisted at http://localhost:8765/.',
    '  - Includes a local same-origin relay for LinkedIn / non-CORS APIs as well.',
    '    It answers only drafti.ng\'s own page at http://localhost:8765/. The page and the',
    '    launcher come together: when you update, replace both files.'
  ].join('\r\n');
  fs.writeFileSync(path.join(outDir, 'README-Browser.txt'), readme, 'utf8');

  if (fs.existsSync(outZip)) {
    fs.unlinkSync(outZip);
  }
  execFileSync('python3', ['-m', 'zipfile', '-c', 'Write_On-browser.zip', 'Write_On-browser'], {
    cwd: path.join(rootDir, 'dist'),
    stdio: 'inherit'
  });

  console.log('Built standalone Windows browser bundle:', outDir);
  console.log('Created Windows browser archive:', outZip);
}

if (require.main === module) {
  buildBrowserBundle();
}

module.exports = {
  buildBrowserBundle: buildBrowserBundle
};
