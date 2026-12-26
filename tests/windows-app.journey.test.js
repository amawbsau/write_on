'use strict';

// Write_On.exe on Windows itself, from the zip people download (.github/workflows/windows.yml):
// Electron checks app.asar against the hash in the .exe there, which no run on Linux can show.
// `npm run build:win` first; then `node scripts/run-tests.js windows`.
var test = require('node:test');
var assert = require('node:assert/strict');
var fs = require('node:fs');
var os = require('node:os');
var path = require('node:path');
var execFileSync = require('node:child_process').execFileSync;
var app = require('./helpers/debug-port.js');

var ROOT = path.resolve(__dirname, '..');
var ZIP = path.join(ROOT, 'dist', 'Write_On-win32-x64.zip');
var OPTIONS = { skip: process.platform !== 'win32' && 'Windows only', timeout: 240000 };
var WORD = 'Fjord' + process.pid;
var home;
var folder;

test.before(function () {
  if (OPTIONS.skip) return;
  home = fs.mkdtempSync(path.join(os.tmpdir(), 'write-on-windows-'));
  var into = path.join(home, 'Zoë\'s apps, 100% [new] #1');
  fs.mkdirSync(into);
  execFileSync(path.join(process.env.SystemRoot, 'System32', 'tar.exe'), ['-xf', ZIP, '-C', into]);
  folder = path.join(into, 'Write_On-win32-x64');
});

test.after(function () {
  if (home) fs.rmSync(home, { recursive: true, force: true, maxRetries: 20, retryDelay: 250 });
});

function start(profile) {
  return app.start(path.join(folder, 'Write_On.exe'), ['--enable-logging=stderr'], { WRITE_ON_USER_DATA: path.join(home, profile) });
}

/** Closes the window as its close button does, and waits for the app to end. */
async function close(running) {
  await app.inPage(running.address, 'void window.electronAPI.windowAction("close")').catch(function () {}); // the page may go before it answers
  assert.equal(await running.ended, 0, 'it ends as it should');
}

async function withApp(run) {
  var running = await start('profile');
  try {
    await app.until(running.address, 'document.documentElement.hasAttribute("data-booted") && document.visibilityState === "visible" && Boolean(document.querySelector(".wo-editable"))');
    await run(running.address);
    await close(running);
  } finally {
    running.child.kill();
  }
}

test('unzipped and started, Write_On opens its page; a word typed is saved and there at the next start', OPTIONS, async function () {
  await withApp(async function (address) {
    assert.match(await app.inPage(address, 'document.title'), /Write_On/);
    assert.match(await app.inPage(address, 'location.href'), /\/resources\/app\.asar\/write_on\.html$/);
    assert.equal(await app.inPage(address, 'window.electronAPI.about().then(function (a) { return a.version; })'), require('../package.json').version);
    await app.inPage(address, 'document.querySelector("#editorContainer .wo-editable").focus()');
    await app.toPage(address, 'Input.insertText', { text: WORD });
    await app.until(address, '(localStorage.getItem("writeon_docs_v1") || "").indexOf("' + WORD + '") !== -1');
  });
  await withApp(async function (address) {
    await app.until(address, 'document.getElementById("editorContainer").textContent.indexOf("' + WORD + '") !== -1');
  });
});

/** Whether the .exe checks app.asar (docs/adr/0087): the fifth switch after this mark and two more bytes. */
function checksItsArchive() {
  var exe = fs.readFileSync(path.join(folder, 'Write_On.exe'));
  var mark = Buffer.from('dL7pKGdnNz796PbbjQWNKmHXBZaB9tsX');
  return String.fromCharCode(exe[exe.indexOf(mark) + mark.length + 2 + 4]) === '1';
}

test('with one letter of a comment in app.asar changed, Write_On doesn\'t start', OPTIONS, async function (t) {
  if (!checksItsArchive()) return t.skip('this build doesn\'t check its archive: it has no fuses set');
  var archive = path.join(folder, 'resources', 'app.asar');
  var bytes = fs.readFileSync(archive);
  var main = fs.readFileSync(path.join(ROOT, 'electron', 'main.js'));
  var at = bytes.indexOf(main) + main.indexOf('//') + 3;
  assert.ok(bytes.indexOf(main) !== -1, 'electron/main.js is in the archive as it is here');
  var letter = bytes[at];
  bytes[at] = letter ^ 1;
  fs.writeFileSync(archive, bytes);
  try {
    var running = null;
    var refused = await start('changed').then(function (r) { running = r; return r.ended.then(function (code) { return { code: code, said: '' }; }); }, function (err) { return err; });
    assert.notEqual(refused.code, 0);
    if (!running) assert.match(refused.said, /integrity/i);
  } finally {
    if (running) running.child.kill();
    bytes[at] = letter;
    fs.writeFileSync(archive, bytes);
  }
});
