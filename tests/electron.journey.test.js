'use strict';

// Journeys against the real Electron app (electron/main.js and preload.js are wiring: these cover
// them, as MUAM's desktop shell e2e does). Needs a display: `npm run test:electron` provides one.
// WRITE_ON_ELECTRON_APP runs them against a packaged app instead of the checkout, e.g.
// dist/Write_On-win32-x64/resources/app.asar (`npm run test:packaged`).
var test = require('node:test');
var assert = require('node:assert/strict');
var fs = require('node:fs');
var os = require('node:os');
var path = require('node:path');
var electronDriver = require('playwright')._electron;

var APP = path.resolve(__dirname, '..', process.env.WRITE_ON_ELECTRON_APP || '.');
var needsDisplay = process.platform === 'linux' && !process.env.DISPLAY;

async function launch() {
  var userData = fs.mkdtempSync(path.join(os.tmpdir(), 'write-on-electron-'));
  var app = await electronDriver.launch({
    args: (process.getuid && process.getuid() === 0 ? ['--no-sandbox'] : []).concat([APP]),
    env: Object.assign({}, process.env, { WRITE_ON_USER_DATA: userData })
  });
  var win = await app.firstWindow();
  var errors = [];
  win.on('pageerror', function (err) { errors.push(err.message); });
  await win.waitForSelector('.wo-editable');
  return { app: app, win: win, errors: errors };
}

test('the desktop app boots the editor with its bridge and no page errors', { skip: needsDisplay && 'no display' }, async function () {
  var s = await launch();
  try {
    assert.match(await s.win.title(), /Write_On/);
    assert.equal(await s.win.evaluate(function () { return typeof window.electronAPI.saveFile; }), 'function');
    var state = await s.win.evaluate(function () { return window.electronAPI.windowAction('getWindowState'); });
    assert.equal(state.frameless, false);
    assert.deepEqual(s.errors, []);
  } finally {
    await s.app.close();
  }
});

test('after switching to a frameless window, the new window still answers the bridge', { skip: needsDisplay && 'no display' }, async function () {
  var s = await launch();
  try {
    var next = s.app.waitForEvent('window');
    // The window that asks is the one that closes, so its own call never returns.
    s.win.evaluate(function () {
      return window.electronAPI.windowAction('setFramelessWindow', { frameless: true });
    }).catch(function () {});
    var win = await next;
    await win.waitForSelector('.wo-editable');
    await win.waitForFunction(function () { return document.readyState === 'complete'; });
    var state = await win.evaluate(function () { return window.electronAPI.windowAction('getWindowState'); });
    assert.equal(state && state.frameless, true, 'the main process still knows its window');
  } finally {
    await s.app.close();
  }
});

test('the window never leaves the app page, and links open no new app window', { skip: needsDisplay && 'no display' }, async function () {
  var s = await launch();
  try {
    var appUrl = s.win.url();
    // Stub the default browser so the test opens nothing.
    await s.app.evaluate(function (electron) {
      globalThis.__opened = [];
      electron.shell.openExternal = function (url) { globalThis.__opened.push(url); return Promise.resolve(); };
    });
    await s.win.evaluate(function () {
      window.open('https://example.com/elsewhere', '_blank', 'noopener');
      window.location.href = 'file:///etc/hostname';
    });
    await s.win.waitForTimeout(500);
    assert.equal(s.win.url(), appUrl, 'navigation away was refused');
    assert.equal((await s.app.windows()).length, 1, 'no second window');
    var opened = await s.app.evaluate(function () { return globalThis.__opened; });
    assert.deepEqual(opened, ['https://example.com/elsewhere'], 'the web link went to the default browser');
  } finally {
    await s.app.close();
  }
});

test('the bridge\'s clipboard, spelling and zoom calls answer (the APIs an Electron upgrade can move)', { skip: needsDisplay && 'no display' }, async function () {
  var s = await launch();
  try {
    var result = await s.win.evaluate(async function () {
      var api = window.electronAPI;
      await api.writeClipboardText('Write_On clipboard check');
      var clip = await api.readClipboardText();
      var spellOff = await api.setSpellcheck(false);
      var spellOn = await api.setSpellcheck(true);
      var added = await api.addSpellWord('Writeonish');
      var zoomed = await api.windowAction('zoomIn');
      var reset = await api.windowAction('resetZoom');
      return { clip: clip, spellOff: spellOff, spellOn: spellOn, added: added, zoomed: zoomed, reset: reset };
    });
    assert.deepEqual(result, {
      clip: 'Write_On clipboard check',
      spellOff: false,
      spellOn: true,
      added: true,
      zoomed: true,
      reset: true
    });
    var zoom = await s.app.evaluate(function (electron) {
      return electron.BrowserWindow.getAllWindows()[0].webContents.getZoomLevel();
    });
    assert.equal(zoom, 0);
    assert.deepEqual(s.errors, []);
  } finally {
    await s.app.close();
  }
});
