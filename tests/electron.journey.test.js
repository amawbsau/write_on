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

async function launch(existingUserData) {
  var userData = existingUserData || fs.mkdtempSync(path.join(os.tmpdir(), 'write-on-electron-'));
  var app = await electronDriver.launch({
    args: (process.getuid && process.getuid() === 0 ? ['--no-sandbox'] : []).concat([APP]),
    env: Object.assign({}, process.env, { WRITE_ON_USER_DATA: userData })
  });
  var win = await app.firstWindow();
  var errors = [];
  win.on('pageerror', function (err) { errors.push(err.message); });
  await win.waitForSelector('.wo-editable');
  return { app: app, win: win, errors: errors, userData: userData };
}

/** The main process's view of its one window: full screen, menu bar, frame. */
function windowFacts(app) {
  return app.evaluate(function (electron) {
    var w = electron.BrowserWindow.getAllWindows()[0];
    return { fullScreen: w.isFullScreen(), menuBarVisible: w.isMenuBarVisible(), menuBarAutoHide: w.isMenuBarAutoHide() };
  });
}

function pressKey(app, keyCode) {
  return app.evaluate(function (electron, key) {
    var wc = electron.BrowserWindow.getAllWindows()[0].webContents;
    wc.sendInputEvent({ type: 'keyDown', keyCode: key });
    wc.sendInputEvent({ type: 'keyUp', keyCode: key });
  }, keyCode);
}

async function waitForFullScreen(app, wanted) {
  for (var i = 0; i < 50; i += 1) {
    if ((await windowFacts(app)).fullScreen === wanted) return true;
    await new Promise(function (r) { setTimeout(r, 100); });
  }
  return false;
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

test('F11 and View > Full Screen enter full screen as a browser does; F11 or Esc leaves it', { skip: needsDisplay && 'no display' }, async function () {
  var s = await launch();
  try {
    var item = await s.app.evaluate(function (electron) {
      var view = electron.Menu.getApplicationMenu().items.filter(function (i) { return i.label === 'View'; })[0];
      var fs = view.submenu.items.filter(function (i) { return i.role === 'togglefullscreen'; })[0];
      return fs ? { label: fs.label } : null;
    });
    assert.deepEqual(item, { label: 'Full Screen' });

    // Keys sent as the window receives them, so the menu's accelerators see them (CDP input does not).
    await pressKey(s.app, 'F11');
    assert.ok(await waitForFullScreen(s.app, true), 'F11 enters full screen');
    await pressKey(s.app, 'F11');
    assert.ok(await waitForFullScreen(s.app, false), 'F11 leaves full screen');

    await s.win.evaluate(function () { return window.electronAPI.windowAction('toggleFullScreen'); });
    assert.ok(await waitForFullScreen(s.app, true), 'the page\'s command enters full screen');
    await pressKey(s.app, 'Escape');
    assert.ok(await waitForFullScreen(s.app, false), 'Esc leaves full screen');
    assert.deepEqual(s.errors, []);
  } finally {
    await s.app.close();
  }
});

test('hiding the window frame and menu bar leaves only the page, every menu action still works, and it survives a restart', { skip: needsDisplay && 'no display' }, async function () {
  var s = await launch();
  var userData = s.userData;
  try {
    assert.equal((await windowFacts(s.app)).menuBarVisible, true, 'a standard window shows its menu bar');
    var next = s.app.waitForEvent('window');
    // The window that asks is the one that closes, so its own click may never return.
    s.win.evaluate(function () {
      document.getElementById('settingsBtn').click();
      document.getElementById('settingFramelessWindow').click();
    }).catch(function () {});
    var win = await next;
    await win.waitForSelector('.wo-editable');
    await win.waitForFunction(function () { return document.readyState === 'complete'; });

    var facts = await windowFacts(s.app);
    assert.equal(facts.menuBarVisible, false, 'no menu bar');
    assert.equal(facts.menuBarAutoHide, true, 'Alt can still bring the menu');
    var state = await win.evaluate(function () { return window.electronAPI.windowAction('getWindowState'); });
    assert.equal(state.frameless, true, 'no frame');
    await win.waitForFunction(function () {
      var c = document.getElementById('minWinControls');
      return c && !c.closest('.wo-hidden') && c.getBoundingClientRect().width > 0;
    });

    // Every app menu action reaches the new window (rev_04: they reached the closed one).
    var sent = await s.app.evaluate(function (electron) {
      var w = electron.BrowserWindow.getAllWindows()[0];
      var got = [];
      var realSend = w.webContents.send;
      w.webContents.send = function (channel, action) { got.push(channel + ':' + action); };
      var clicked = 0;
      electron.Menu.getApplicationMenu().items.forEach(function (top) {
        top.submenu.items.forEach(function (i) {
          if (i.role || i.type !== 'normal') return;
          clicked += 1;
          i.click();
        });
      });
      w.webContents.send = realSend;
      return { clicked: clicked, got: got };
    });
    assert.ok(sent.clicked > 10, 'the app menu has its actions');
    assert.equal(sent.got.length, sent.clicked, 'every action was sent to the window showing');
    sent.got.forEach(function (g) { assert.match(g, /^writeon:menu-action:/); });

    // Alt on its own shows the app menu where the menu bar would be.
    await s.app.evaluate(function (electron) {
      globalThis.__menuPopups = 0;
      electron.Menu.getApplicationMenu().popup = function () { globalThis.__menuPopups += 1; };
    });
    await pressKey(s.app, 'Alt');
    assert.equal(await s.app.evaluate(function () { return globalThis.__menuPopups; }), 1, 'Alt shows the menu');

    var before = await win.evaluate(function () { return window.WriteOnApp.getState().docs.length; });
    await s.app.evaluate(function (electron) {
      var file = electron.Menu.getApplicationMenu().items.filter(function (i) { return i.label === 'File'; })[0];
      file.submenu.items.filter(function (i) { return i.label === 'New Draft'; })[0].click();
    });
    await win.waitForFunction(function (n) { return window.WriteOnApp.getState().docs.length === n + 1; }, before);
  } finally {
    await s.app.close();
  }

  var again = await launch(userData);
  try {
    var after = await windowFacts(again.app);
    assert.equal(after.menuBarVisible, false, 'still no menu bar after a restart');
    var restored = await again.win.evaluate(function () { return window.electronAPI.windowAction('getWindowState'); });
    assert.equal(restored.frameless, true, 'still no frame after a restart');
    assert.equal(await again.win.evaluate(function () { return document.getElementById('settingFramelessWindow').checked; }), true);
    assert.deepEqual(again.errors, []);
  } finally {
    await again.app.close();
  }
});
