'use strict';

// Journeys against the real Electron app (electron/main.js and preload.js are wiring: these cover
// them, as MUAM's desktop shell e2e does). Needs a display: `npm run test:electron` provides one.
// WRITE_ON_ELECTRON_APP runs them against a packaged app instead of the checkout, e.g.
// dist/Write_On-win32-x64/resources/app.asar (`npm run test:packaged`).
var test = require('node:test');
var lookSettled = require('./helpers/look-settled.js').lookSettled;
var assert = require('node:assert/strict');
var fs = require('node:fs');
var os = require('node:os');
var path = require('node:path');
var spawn = require('node:child_process').spawn;
var startApp = require('./helpers/start-app.js').startApp;
var sample = require('./helpers/sample-first.js');

var APP = path.resolve(__dirname, '..', process.env.WRITE_ON_ELECTRON_APP || '.');
var needsDisplay = process.platform === 'linux' && !process.env.DISPLAY;

var BASE_ARGS = (process.getuid && process.getuid() === 0 ? ['--no-sandbox'] : []).concat([APP]);

async function launch(existingUserData, extraEnv, extraArgs) {
  var userData = existingUserData || fs.mkdtempSync(path.join(os.tmpdir(), 'write-on-electron-'));
  return startApp({
    args: BASE_ARGS.concat(extraArgs || []),
    env: Object.assign({}, process.env, { WRITE_ON_USER_DATA: userData }, extraEnv || {})
  }, async function (app) {
    var win = await app.firstWindow();
    var errors = [];
    win.on('pageerror', function (err) { errors.push(err.message); });
    await win.waitForSelector('.wo-editable');
    await windowShown(app);
    await pageMenuDrawn(app);
    return { app: app, win: win, errors: errors, userData: userData };
  });
}

/**
 * A fresh profile is a first launch: an empty draft in Write, the sample in the Library (ADR 0067).
 * The journeys written on the sample put the tests' own words in it (helpers/sample-first.js), open
 * it and choose Review, as a writer would.
 */
async function onTheSample(win) {
  var id = await win.evaluate(sample.fillSample, sample.FIXTURE);
  await win.evaluate(function (sampleId) {
    var app = window.WriteOnApp;
    app.switchDraft(sampleId);
    app.setViewMode('review', true);
    if (app.getState().labOpen) app.toggleLabDrawer(false); // entering Review opens the Lab (OQ-03 B): these journeys start with it closed
  }, id);
  await win.waitForFunction(function (title) { return window.WriteOnApp.getDoc().title === title; }, sample.FIXTURE.title);
}

/** The menu bar is the page's once the page has sent it (ADR 0060), a moment after it loads: wait for its Help. */
function pageMenuDrawn(app) {
  return app.evaluate(function (electron) {
    return new Promise(function (resolve) {
      (function look() {
        var menu = electron.Menu.getApplicationMenu();
        if (menu && menu.items.some(function (i) { return i.label === '&Help'; })) resolve();
        else setTimeout(look, 20);
      })();
    });
  });
}

/**
 * The menu bar as a person reads it: each top menu's rows without their access keys' ampersands,
 * `{ label, accelerator, type, checked, role }`, a separator as '-'.
 */
function menuBar(app) {
  return app.evaluate(function (electron) {
    function plain(label) { return String(label || '').replace(/&(.)/g, '$1'); }
    function rows(menu) {
      return menu.items.map(function (i) {
        if (i.type === 'separator') return '-';
        return { label: plain(i.label), raw: i.label, accelerator: i.accelerator || '', type: i.type, checked: i.checked, role: i.role || '', rows: i.submenu && i.type === 'submenu' ? rows(i.submenu) : undefined };
      });
    }
    var bar = {};
    electron.Menu.getApplicationMenu().items.forEach(function (top) { bar[plain(top.label)] = rows(top.submenu); });
    return { bar: bar, tops: electron.Menu.getApplicationMenu().items.map(function (t) { return t.label; }), packaged: electron.app.isPackaged };
  });
}

/** Choose a row of the menu bar by its path of plain labels, as a click on it does. */
function chooseMenu(app, path) {
  return app.evaluate(function (electron, labels) {
    function plain(label) { return String(label || '').replace(/&(.)/g, '$1'); }
    var item = { submenu: electron.Menu.getApplicationMenu() };
    labels.forEach(function (label) {
      item = item.submenu.items.filter(function (i) { return plain(i.label) === label; })[0];
    });
    item.click();
  }, path);
}

/** The window is made hidden and shown once its page has drawn (EL-19): wait for that, as a person does. */
function windowShown(app) {
  return app.evaluate(function (electron) {
    return new Promise(function (resolve) {
      var w = electron.BrowserWindow.getAllWindows()[0];
      if (w.isVisible()) resolve();
      else w.once('show', resolve);
    });
  });
}

/** Start Write_On again on the same profile, as a second double-click would; resolves with its exit code. */
function launchAgain(userData, extraArgs, cwd) {
  return new Promise(function (resolve, reject) {
    var child = spawn(require('electron'), BASE_ARGS.concat(extraArgs || []), {
      env: Object.assign({}, process.env, { WRITE_ON_USER_DATA: userData }),
      cwd: cwd || process.cwd(),
      stdio: 'ignore'
    });
    var timer = setTimeout(function () {
      child.kill();
      reject(new Error('the second copy kept running'));
    }, 20000);
    child.on('error', reject);
    child.on('exit', function (code) {
      clearTimeout(timer);
      resolve(code);
    });
  });
}

function windowBounds(app) {
  return app.evaluate(function (electron) { return electron.BrowserWindow.getAllWindows()[0].getBounds(); });
}

function workArea(app) {
  return app.evaluate(function (electron) { return electron.screen.getPrimaryDisplay().workArea; });
}

function writeMarkdown(dir, name, text) {
  var file = path.join(dir, name);
  fs.writeFileSync(file, text, 'utf8');
  return file;
}

function waitForDraftFrom(win, file) {
  return win.waitForFunction(function (wanted) {
    return window.WriteOnApp.getDoc().filePath === wanted;
  }, file);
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
    assert.match(await s.win.title(), /drafti.ng/);
    // The window takes the page's title: the draft's name, then the app's (DR10, finding 10).
    var draft = await s.win.evaluate(function () { return window.WriteOnApp.getDoc().title; });
    var windowTitle = await s.app.evaluate(function (electron) { return electron.BrowserWindow.getAllWindows()[0].getTitle(); });
    assert.equal(windowTitle, (draft || 'Untitled draft') + ' — drafti.ng');
    assert.equal(await s.win.evaluate(function () { return typeof window.electronAPI.saveFile; }), 'function');
    var state = await s.win.evaluate(function () { return window.electronAPI.windowAction('getWindowState'); });
    assert.equal(state.frameless, false);
    assert.deepEqual(state.look, require('../electron/window-options.js').windowLook(process.platform, os.release()), 'away from Windows, the window is as before');
    assert.equal(await s.win.evaluate(function () { return document.documentElement.classList.contains('wo-look-windows'); }), process.platform === 'win32');
    assert.deepEqual(s.errors, []);
  } finally {
    await s.app.close();
  }
});

// F3 of stream #259 (FW-01, FW-02, FW-04; ADR 0067): the desktop app's first launch and its return.
test('a fresh profile opens an empty page with the caret in its title, in Write, the tour and the sample offered; typing needs no click, and the next launch is where the writer left off', { skip: needsDisplay && 'no display' }, async function () {
  var s = await launch();
  var userData = s.userData;
  var titleHasCaret = function (win) {
    return win.evaluate(function () {
      var at = document.activeElement;
      return Boolean(at && at.closest('#editorContainer .wo-block[data-type="h1"]')) && document.hasFocus();
    });
  };
  try {
    await s.win.waitForSelector('#startOffer:not(.wo-hidden)');
    assert.equal(await titleHasCaret(s.win), true, 'the caret is in the empty draft\'s title');
    assert.equal(await s.win.isVisible('#tourCard'), false, 'no tour opens by itself');
    assert.equal(await s.win.evaluate(function () { return window.WriteOnApp.getViewMode(); }), 'write');
    assert.deepEqual(await s.win.evaluate(function () { return window.WriteOnApp.getState().docs.map(function (d) { return d.title; }); }), ['', 'Settling Into the Right Words']);
    assert.match(await s.win.textContent('#startOffer'), /New here\?\s*Take the tour\s*·\s*Open the sample draft/);
    assert.deepEqual([await s.win.isVisible('#labBadge'), await s.win.isVisible('#overflowBadge')], [false, false], 'no counts in Write');

    await s.win.keyboard.type('Notes from the towpath');
    assert.equal(await s.win.isVisible('#startOffer'), false, 'the line goes at the first key');
    await s.win.keyboard.press('Enter');
    await s.win.keyboard.type('Most mornings I walk to work the long way.');
    assert.equal(await s.win.evaluate(function () { return window.WriteOnApp.getDoc().title; }), 'Notes from the towpath');
    assert.equal(await windowTitle(s.app), 'Notes from the towpath — drafti.ng');
    await s.win.waitForFunction(function () { return /the long way\./.test(localStorage.getItem('writeon_docs_v1') || ''); });
    assert.deepEqual(s.errors, []);
  } finally {
    await s.app.close();
  }

  var again = await launch(userData);
  try {
    await again.win.waitForSelector('#leftOffNote:not(.wo-hidden)');
    // Typed past and never answered, the line is owed (T6): offered again at this launch, from the profile's own storage.
    await again.win.waitForSelector('#startOffer:not(.wo-hidden)');
    assert.match(await again.win.textContent('#startOffer'), /New here\?\s*Take the tour\s*·\s*Open the sample draft/);
    assert.equal(await again.win.evaluate(function () { return JSON.parse(localStorage.getItem('writeon_settings_v1')).startOwed.left; }), 1, 'the second of three openings');
    var caret = await again.win.evaluate(function () {
      var at = document.activeElement;
      var sel = window.getSelection();
      return { text: at.textContent, offset: sel.focusOffset, inPage: Boolean(at.closest('#editorContainer .wo-editable')) };
    });
    assert.deepEqual(caret, { text: 'Most mornings I walk to work the long way.', offset: 42, inPage: true }, 'the caret is at the last word written');
    await again.win.keyboard.type(' It costs me eleven minutes.');
    assert.match(await again.win.evaluate(function () { return document.activeElement.textContent; }), /the long way\. It costs me eleven minutes\.$/);
    assert.equal(await again.win.isVisible('#startOffer'), false, 'and goes at the first word, as at the first launch');
    assert.deepEqual(again.errors, []);
  } finally {
    await again.app.close();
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
      await api.writeClipboardText('drafti.ng clipboard check');
      var clip = await api.readClipboardText();
      var spellOff = await api.setSpellcheck(false);
      var spellOn = await api.setSpellcheck(true);
      var added = await api.addSpellWord('Writeonish');
      var zoomed = await api.windowAction('zoomIn');
      var reset = await api.windowAction('resetZoom');
      return { clip: clip, spellOff: spellOff, spellOn: spellOn, added: added, zoomed: zoomed, reset: reset };
    });
    assert.deepEqual(result, {
      clip: 'drafti.ng clipboard check',
      spellOff: false,
      spellOn: true,
      added: true,
      zoomed: { zoom: 110 },
      reset: { zoom: 100 }
    });
    var zoom = await s.app.evaluate(function (electron) {
      return electron.BrowserWindow.getAllWindows()[0].webContents.getZoomFactor();
    });
    assert.equal(zoom, 1);
    assert.deepEqual(s.errors, []);
  } finally {
    await s.app.close();
  }
});

test('F11 and View > Full Screen enter full screen as a browser does; F11 leaves it, and Esc only when nothing was open (EL-09)', { skip: needsDisplay && 'no display' }, async function () {
  var s = await launch();
  try {
    var item = (await menuBar(s.app)).bar.View.filter(function (i) { return i.label === 'Full screen'; })[0];
    assert.equal(item && item.accelerator, 'F11', 'View › Full screen, under the page\'s name for it');

    // Keys sent as the window receives them, so the menu's accelerators see them (CDP input does not).
    await pressKey(s.app, 'F11');
    assert.ok(await waitForFullScreen(s.app, true), 'F11 enters full screen');
    await pressKey(s.app, 'F11');
    assert.ok(await waitForFullScreen(s.app, false), 'F11 leaves full screen');

    await s.win.evaluate(function () { return window.electronAPI.windowAction('toggleFullScreen'); });
    assert.ok(await waitForFullScreen(s.app, true), 'the page\'s command enters full screen');

    // Esc closes what is open and the window stays in full screen: the first run's tour, the
    // palette, a menu, Settings, a word's takes.
    var stays = async function (what, shut) {
      await pressKey(s.app, 'Escape');
      await s.win.waitForSelector(shut, { state: 'attached' });
      await pause(300);
      assert.equal((await windowFacts(s.app)).fullScreen, true, 'Esc closed ' + what + ': still in full screen');
    };
    await s.win.click('#startOfferTourBtn'); // the first launch offers the tour (FW-01)
    await s.win.waitForSelector('#tourCard:not(.wo-hidden)');
    await stays('the tour', '#tourCard.wo-hidden');
    await s.win.keyboard.press('Control+k');
    await s.win.waitForSelector('#commandPalette:not(.wo-hidden)');
    await stays('the palette', '#commandPalette.wo-hidden');
    await s.win.click('#toolsMenuBtn');
    await s.win.waitForSelector('#toolsMenu:not(.wo-hidden)');
    await stays('a menu', '#toolsMenu.wo-hidden');
    await s.win.click('#settingsBtn');
    await s.win.waitForSelector('#settingsModal:not(.wo-hidden)');
    await stays('Settings', '#settingsModal.wo-hidden');
    await onTheSample(s.win);
    await s.win.click('.wo-alt-chip, .wo-alt');
    await s.win.waitForSelector('#altPopover:not(.wo-hidden)');
    await stays('a word\'s takes', '#altPopover.wo-hidden');

    // With nothing open, Esc leaves full screen, from the page and from its title box alike.
    await pressKey(s.app, 'Escape');
    assert.ok(await waitForFullScreen(s.app, false), 'Esc with nothing open leaves full screen');
    await pressKey(s.app, 'Escape');
    await pause(300);
    assert.equal((await windowFacts(s.app)).fullScreen, false, 'and never enters it');
    assert.deepEqual(s.errors, []);
  } finally {
    await s.app.close();
  }
});

// EL-19: the window is made hidden and shown when its page has drawn, so a light theme does not
// open with a flash of the window's own navy. Seen on a window made while the journey watches:
// the one the frameless setting builds, by the same createWindow.
test('a window is made hidden and shown only once its page is ready to show (EL-19)', { skip: needsDisplay && 'no display' }, async function () {
  var s = await launch();
  try {
    assert.equal(await s.app.evaluate(function (electron) { return electron.BrowserWindow.getAllWindows()[0].isVisible(); }), true, 'the first window is shown');
    await s.app.evaluate(function (electron) {
      globalThis.woMade = [];
      electron.app.on('browser-window-created', function (_ev, w) {
        var made = { visibleWhenMade: w.isVisible(), order: [] };
        globalThis.woMade.push(made);
        w.once('ready-to-show', function () { made.order.push('ready-to-show'); });
        w.once('show', function () { made.order.push('show'); });
      });
    });
    await s.win.evaluate(function () { return window.electronAPI.windowAction('setFramelessWindow', { frameless: true }); });
    for (var i = 0; i < 50; i += 1) {
      var made = await s.app.evaluate(function () { return globalThis.woMade; });
      if (made.length && made[0].order.length === 2) break;
      await pause(100);
    }
    assert.deepEqual(made, [{ visibleWhenMade: false, order: ['ready-to-show', 'show'] }]);
  } finally {
    await s.app.close();
  }
});

test('hiding the window frame and menu bar leaves only the page, every menu action still works, and it survives a restart', { skip: needsDisplay && 'no display' }, async function () {
  var s = await launch();
  var userData = s.userData;
  try {
    assert.equal((await windowFacts(s.app)).menuBarVisible, process.platform !== 'win32', 'a standard window shows its menu bar, but on Windows, where the toolbar is the title bar');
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
    await chooseMenu(s.app, ['File', 'New draft']);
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

// Slice 13: the Windows look. Mica and the caption buttons are Windows' own; on Linux the platform
// is injected (WRITE_ON_PLATFORM, WRITE_ON_OS_RELEASE) so the options and the page's side are checked.
var AS_WINDOWS_11 = { WRITE_ON_PLATFORM: 'win32', WRITE_ON_OS_RELEASE: '10.0.22631' };

function pageFacts(win) {
  return win.evaluate(function () {
    var html = document.documentElement;
    var top = document.querySelector('.wo-topbar');
    var btn = top.querySelector('button');
    var style = function (node) { return getComputedStyle(node); };
    return {
      classes: ['wo-look-windows', 'wo-titlebar-overlay', 'wo-mica'].filter(function (c) { return html.classList.contains(c); }),
      topRegion: style(top).getPropertyValue('-webkit-app-region') || style(top).webkitAppRegion,
      buttonRegion: style(btn).getPropertyValue('-webkit-app-region') || style(btn).webkitAppRegion,
      topFont: style(top).fontFamily,
      editorFont: style(document.querySelector('.wo-editable')).fontFamily,
      topBackground: style(top).backgroundColor,
      bodyBackground: style(document.body).backgroundColor
    };
  });
}

test('as Windows 11, the toolbar is the title bar: caption buttons over it, the drag region, the system font, Mica behind', { skip: needsDisplay && 'no display' }, async function () {
  var plain = await launch();
  var plainFacts;
  try {
    plainFacts = await pageFacts(plain.win);
  } finally {
    await plain.app.close();
  }

  var s = await launch(null, AS_WINDOWS_11);
  try {
    var state = await s.win.evaluate(function () { return window.electronAPI.windowAction('getWindowState'); });
    assert.deepEqual(state.look, { windows: true, titleBarOverlay: true, mica: true });
    await s.win.waitForFunction(function () { return document.documentElement.classList.contains('wo-mica'); });
    var facts = await pageFacts(s.win);
    assert.deepEqual(facts.classes, ['wo-look-windows', 'wo-titlebar-overlay', 'wo-mica']);
    assert.equal(facts.topRegion, 'drag', 'the toolbar drags the window');
    assert.equal(facts.buttonRegion, 'no-drag', 'its buttons still click');
    assert.match(facts.topFont, /^system-ui/, 'the chrome is in the system font');
    assert.equal(facts.editorFont, plainFacts.editorFont, 'the writing keeps its font');
    assert.match(facts.topBackground, /[,/] 0\.\d+\)$/, 'the toolbar lets the Mica through');
    assert.equal(facts.bodyBackground, 'rgba(0, 0, 0, 0)');

    var win = await s.app.evaluate(function (electron) {
      var w = electron.BrowserWindow.getAllWindows()[0];
      return { menuBarVisible: w.isMenuBarVisible(), menuBarAutoHide: w.isMenuBarAutoHide() };
    });
    assert.deepEqual(win, { menuBarVisible: false, menuBarAutoHide: true }, 'no menu bar under the hidden title bar');
    await s.app.evaluate(function (electron) {
      globalThis.__menuPopups = 0;
      electron.Menu.getApplicationMenu().popup = function () { globalThis.__menuPopups += 1; };
    });
    await pressKey(s.app, 'Alt');
    assert.equal(await s.app.evaluate(function () { return globalThis.__menuPopups; }), 1, 'Alt shows the menu');

    // The caption buttons follow the theme.
    await s.app.evaluate(function (electron) {
      var w = electron.BrowserWindow.getAllWindows()[0];
      globalThis.__overlays = [];
      w.setTitleBarOverlay = function (o) { globalThis.__overlays.push(o); };
    });
    await s.win.evaluate(function () {
      document.getElementById('settingsBtn').click();
      document.querySelector('#settingTheme input[value="dark"]').click();
    });
    await s.win.waitForTimeout(300);
    var overlays = await s.app.evaluate(function () { return globalThis.__overlays; });
    assert.deepEqual(overlays, [{ color: '#00000000', symbolColor: '#ece8e1', height: 52 }]);

    // "System" follows Windows' light and dark (nativeTheme, as prefers-color-scheme).
    await s.win.evaluate(function () { document.querySelector('#settingTheme input[value="system"]').click(); });
    await s.app.evaluate(function (electron) { electron.nativeTheme.themeSource = 'dark'; });
    await s.win.waitForFunction(function () { return document.documentElement.getAttribute('data-theme') === 'dark'; });
    await s.app.evaluate(function (electron) { electron.nativeTheme.themeSource = 'light'; });
    await s.win.waitForFunction(function () { return document.documentElement.getAttribute('data-theme') === 'light'; });
    assert.equal(await s.win.evaluate(function () { return window.WriteOnApp.getState().settings.theme; }), 'system');
    assert.deepEqual(s.errors, []);
  } finally {
    await s.app.close();
  }
});

test('as Windows 11 with the frame hidden, the frameless setting wins: no caption buttons, no Mica, its own controls', { skip: needsDisplay && 'no display' }, async function () {
  var userData = fs.mkdtempSync(path.join(os.tmpdir(), 'write-on-electron-'));
  fs.writeFileSync(path.join(userData, 'window-prefs.json'), JSON.stringify({ frameless: true }));
  var s = await launch(userData, AS_WINDOWS_11);
  try {
    var state = await s.win.evaluate(function () { return window.electronAPI.windowAction('getWindowState'); });
    assert.equal(state.frameless, true);
    assert.deepEqual(state.look, { windows: true, titleBarOverlay: false, mica: false });
    await s.win.waitForFunction(function () {
      var c = document.getElementById('minWinControls');
      return document.documentElement.classList.contains('wo-look-windows') && c && !c.closest('.wo-hidden');
    });
    var facts = await pageFacts(s.win);
    assert.deepEqual(facts.classes, ['wo-look-windows']);
    assert.equal(facts.topRegion, 'drag', 'the frameless toolbar still drags the window');
    assert.deepEqual(s.errors, []);
  } finally {
    await s.app.close();
  }
});

// Slice T3 of issue #21's tutorial: the tour of the controls and the tutorial draft on the desktop.
// The journeys here set no kit flag (it would need electron/preload.js), so a fresh profile is a
// real first launch: an empty draft in Write, the tour offered in the line at the foot (ADR 0067).
var tourLook = require('./helpers/tour-look.js');

/** The caption buttons' area: right of what Window Controls Overlay leaves the page, as tall as it. */
function captionArea(win) {
  return win.evaluate(function () {
    var wco = navigator.windowControlsOverlay;
    if (!wco || !wco.visible) return null;
    var r = wco.getTitlebarAreaRect();
    return { left: r.right, top: 0, right: window.innerWidth, bottom: r.bottom };
  });
}

/** Walk the open tour to its last step, checking each card and its ring; the steps' controls. */
async function walkTour(win, where, caption) {
  var controls = [];
  for (var i = 0; i < 9; i += 1) {
    var look = await tourLook.lookAtStep(win);
    var at = where + ', ' + look.title;
    assert.ok(look.card.left >= 0 && look.card.top >= 0 && look.card.right <= look.viewport.width && look.card.bottom <= look.viewport.height,
      at + ': the card is inside the window ' + JSON.stringify(look.card));
    if (look.ring) assert.ok(!tourLook.overlaps(look.card, look.ring), at + ': the card is off its control');
    if (caption) {
      assert.ok(!tourLook.overlaps(look.card, caption), at + ': the card is clear of the caption buttons ' + JSON.stringify(look.card));
      if (look.ring) assert.ok(!tourLook.overlaps(look.ring, caption), at + ': its control is clear of the caption buttons');
    }
    look.contrasts.forEach(function (c) { assert.ok(c.ratio >= 4.5, at + ': ' + c.id + ' at ' + c.ratio.toFixed(2)); });
    assert.equal(look.focused, 'tourTitle', at + ': focus on the heading');
    controls.push(look.control);
    if (look.last) return controls;
    await win.click('#tourNextBtn');
  }
  throw new Error(where + ': no last step');
}

test('as Windows 11, a fresh profile\'s tour, taken from the line it offers, is in the title-bar toolbar, clear of the caption buttons; Tools › Help takes it again and its last step opens the tutorial draft', { skip: needsDisplay && 'no display' }, async function () {
  var s = await launch(null, AS_WINDOWS_11);
  try {
    await tourLook.takeTour(s.win);
    await s.win.waitForFunction(function () { return document.documentElement.classList.contains('wo-titlebar-overlay'); });
    var caption = await captionArea(s.win);
    assert.ok(caption && caption.right - caption.left > 0, 'the caption buttons take the top right ' + JSON.stringify(caption));
    var first = await tourLook.lookAtStep(s.win);
    assert.equal(first.count, '1 of 8');
    assert.equal(first.control, 'docTitleInput', 'the first step points at the title, in the title bar');
    assert.ok(first.ring.top < caption.bottom, 'its control is in the title bar');

    await s.win.click('#tourSkipBtn');
    assert.equal(await s.win.isVisible('#tourCard'), false, 'Skip tour ends it');
    await s.win.click('#toolsMenuBtn');
    await s.win.click('#menuTour');
    await s.win.waitForSelector('#tourCard:not(.wo-hidden)');
    var controls = await walkTour(s.win, 'as Windows 11', caption);
    assert.deepEqual(controls.slice(0, 1), ['docTitleInput']);
    assert.ok(controls.indexOf('settingsBtn') === -1 && controls.indexOf('publishModalBtn') !== -1, 'Publish… and Settings, at the caption buttons\' side: ' + controls.join(', '));
    assert.match((await tourLook.lookAtStep(s.win)).words, /Ctrl\+K/, 'by keyboard on Windows, Ctrl+K');

    await s.win.click('#tourTutorialBtn');
    await s.win.waitForFunction(function () { return window.WriteOnApp.getDoc().title === 'Learn drafti.ng by doing'; });
    assert.equal(await s.win.isVisible('#tourCard'), false);
    var draft = await s.win.evaluate(function () {
      var docs = window.WriteOnApp.getState().docs;
      return { titles: docs.map(function (d) { return d.title; }), text: document.getElementById('editorContainer').textContent };
    });
    assert.deepEqual(draft.titles, ['Learn drafti.ng by doing', '', 'Settling Into the Right Words'], 'the first launch\'s empty draft and the sample stay');
    assert.doesNotMatch(draft.text, /Ghost refuses this page/, 'no CORS help in the desktop app');
    assert.deepEqual(s.errors, []);
  } finally {
    await s.app.close();
  }
});

test('with Match the system in dark, the tour\'s card is drawn in the dark theme and every word on it is at 4.5:1', { skip: needsDisplay && 'no display' }, async function () {
  var s = await launch();
  try {
    await s.app.evaluate(function (electron) { electron.nativeTheme.themeSource = 'dark'; });
    await s.win.evaluate(function () {
      document.getElementById('settingsBtn').click();
      document.querySelector('#settingTheme input[value="system"]').click();
      document.getElementById('settingsTourBtn').click();
    });
    await s.win.waitForSelector('#tourCard:not(.wo-hidden)');
    await lookSettled(s.win); // the theme is set a frame late, and no press lands while it fades
    assert.equal(await s.win.evaluate(function () { return document.documentElement.getAttribute('data-theme'); }), 'dark');
    assert.equal(await s.win.isVisible('#settingsModal'), false, 'Settings closed before the tour');
    var controls = await walkTour(s.win, 'Match the system, dark', null);
    assert.ok(controls.length >= 4, controls.join(', '));
    assert.match((await tourLook.lookAtStep(s.win)).words, /\(or Match the system\)|Ctrl\+K/);
    assert.deepEqual(s.errors, []);
  } finally {
    await s.app.close();
  }
});

test('starting Write_On a second time starts no second copy: the first window comes forward with its drafts (EL-01)', { skip: needsDisplay && 'no display' }, async function () {
  var s = await launch();
  try {
    assert.equal(await s.app.evaluate(function (electron) { return electron.app.hasSingleInstanceLock(); }), true);
    await s.app.evaluate(function (electron) {
      var w = electron.BrowserWindow.getAllWindows()[0];
      global.woFocused = 0;
      w.on('focus', function () { global.woFocused += 1; });
      w.blur();
      w.hide();
    });
    var draft = await s.win.evaluate(function () { return window.WriteOnApp.getDoc().id; });

    assert.equal(await launchAgain(s.userData), 0, 'the second copy quits by itself');

    await s.win.waitForFunction(function () { return document.visibilityState === 'visible'; });
    var facts = await s.app.evaluate(function (electron) {
      var all = electron.BrowserWindow.getAllWindows();
      return { windows: all.length, visible: all[0].isVisible(), minimized: all[0].isMinimized() };
    });
    assert.deepEqual(facts, { windows: 1, visible: true, minimized: false }, 'one window, brought back');
    assert.equal(await s.win.evaluate(function () { return window.WriteOnApp.getDoc().id; }), draft, 'the same draft, untouched');
    assert.deepEqual(s.errors, []);
  } finally {
    await s.app.close();
  }
});

test('a .md handed over at the start opens as File › Open would, and Save writes it without asking (EL-06)', { skip: needsDisplay && 'no display' }, async function () {
  var dir = fs.mkdtempSync(path.join(os.tmpdir(), 'write-on-handed-'));
  var file = writeMarkdown(dir, 'chapter.md', '# Chapter nine\n\nThe harbour was empty by noon.\n');
  var s = await launch(null, null, [file]);
  try {
    await waitForDraftFrom(s.win, file);
    assert.match(await s.win.evaluate(function () { return document.getElementById('pageView').textContent; }), /The harbour was empty by noon\./);
    assert.equal(await s.win.evaluate(function () { return window.WriteOnApp.getDoc().title; }), 'Chapter nine');
    // The path came from the launch, so Save goes to it without a dialog (ADR 0043); a dialog here would never answer.
    var saved = await s.win.evaluate(function (target) {
      return window.electronAPI.saveFile({ filePath: target, content: '# Chapter nine\n\nSaved from the app.\n' });
    }, file);
    assert.equal(saved.filePath, file);
    assert.match(fs.readFileSync(file, 'utf8'), /Saved from the app\./);
    // Handing over is used once: File › Open afterwards is the dialog again, not the same file.
    assert.equal(await s.app.evaluate(function (electron) {
      var shown = 0;
      electron.dialog.showOpenDialog = function () { shown += 1; return Promise.resolve({ canceled: true, filePaths: [] }); };
      global.woOpenDialogs = function () { return shown; };
      return shown;
    }), 0);
    assert.deepEqual(await s.win.evaluate(function () { return window.electronAPI.openFile(); }), { canceled: true });
    assert.equal(await s.app.evaluate(function () { return global.woOpenDialogs(); }), 1);
    assert.deepEqual(s.errors, []);
  } finally {
    await s.app.close();
  }
});

test('a file handed to a second launch opens in the first window, by a relative path too; other kinds are passed over (EL-06)', { skip: needsDisplay && 'no display' }, async function () {
  var dir = fs.mkdtempSync(path.join(os.tmpdir(), 'write-on-handed-'));
  var notes = writeMarkdown(dir, 'notes.txt', 'Plain notes from the field.\n');
  var later = writeMarkdown(dir, 'later.markdown', '# Later\n\nA second file.\n');
  writeMarkdown(dir, 'config.json', '{"not":"a draft"}');
  var s = await launch();
  try {
    var count = await s.win.evaluate(function () { return window.WriteOnApp.getState().docs.length; });

    assert.equal(await launchAgain(s.userData, [notes]), 0);
    await waitForDraftFrom(s.win, notes);
    assert.match(await s.win.evaluate(function () { return document.getElementById('pageView').textContent; }), /Plain notes from the field\./);

    assert.equal(await launchAgain(s.userData, ['later.markdown'], dir), 0);
    await waitForDraftFrom(s.win, later);

    assert.equal(await launchAgain(s.userData, [path.join(dir, 'config.json')]), 0);
    assert.equal(await launchAgain(s.userData, [path.join(dir, 'missing.md')]), 0);
    await new Promise(function (r) { setTimeout(r, 500); });
    assert.equal(await s.win.evaluate(function () { return window.WriteOnApp.getState().docs.length; }), count + 2, 'two drafts opened, no more');
    assert.equal(await s.win.evaluate(function () { return window.WriteOnApp.getDoc().filePath; }), later);
    assert.deepEqual(s.errors, []);
  } finally {
    await s.app.close();
  }
});

test('the window comes back where and as large as it was left (EL-15)', { skip: needsDisplay && 'no display' }, async function () {
  var s = await launch();
  var userData = s.userData;
  var left = { x: 40, y: 30, width: 900, height: 640 };
  try {
    await s.app.evaluate(function (electron, b) { electron.BrowserWindow.getAllWindows()[0].setBounds(b); }, left);
    left = await windowBounds(s.app);
    assert.equal(left.width, 900);
    assert.equal(left.height, 640);
  } finally {
    await s.app.close();
  }
  var stored = JSON.parse(fs.readFileSync(path.join(userData, 'window-prefs.json'), 'utf8'));
  assert.deepEqual(stored.bounds, left);
  assert.equal(stored.maximized, false);
  assert.deepEqual(Object.keys(stored.bounds).sort(), ['height', 'width', 'x', 'y'], 'four numbers, nothing else');

  var again = await launch(userData);
  try {
    assert.deepEqual(await windowBounds(again.app), left);
  } finally {
    await again.app.close();
  }
});

test('a window never opens larger than the screen or out of reach (EL-15)', { skip: needsDisplay && 'no display' }, async function () {
  var userData = fs.mkdtempSync(path.join(os.tmpdir(), 'write-on-electron-'));
  fs.writeFileSync(path.join(userData, 'window-prefs.json'), JSON.stringify({ bounds: { x: 10, y: 10, width: 6000, height: 4000 } }));
  var big = await launch(userData);
  try {
    var area = await workArea(big.app);
    var b = await windowBounds(big.app);
    assert.ok(b.width <= area.width && b.height <= area.height, 'cut to the work area: ' + JSON.stringify(b));
  } finally {
    await big.app.close();
  }

  fs.writeFileSync(path.join(userData, 'window-prefs.json'), JSON.stringify({ bounds: { x: 90000, y: 90000, width: 800, height: 600 } }));
  var lost = await launch(userData);
  try {
    var screenArea = await workArea(lost.app);
    var at = await windowBounds(lost.app);
    assert.equal(at.width, 800);
    assert.equal(at.height, 600);
    assert.ok(at.x >= screenArea.x && at.x + at.width <= screenArea.x + screenArea.width, 'on the screen across: ' + JSON.stringify(at));
    assert.ok(at.y >= screenArea.y && at.y + at.height <= screenArea.y + screenArea.height, 'on the screen down: ' + JSON.stringify(at));
  } finally {
    await lost.app.close();
  }
});

// Slice D2 (stream #259): the truth about the file. The dialogs are stood in for in main, as above;
// the files are real.
function menuAction(app, action) {
  return app.evaluate(function (electron, name) {
    electron.BrowserWindow.getAllWindows()[0].webContents.send('writeon:menu-action', name);
  }, action);
}

/** File › Open answers with `file`; File › Save's dialog answers with `saveTo`, or with the path it was opened on. */
function standInDialogs(app, file, saveTo) {
  return app.evaluate(function (electron, given) {
    global.woSaveDialogs = [];
    electron.dialog.showOpenDialog = function () { return Promise.resolve({ canceled: false, filePaths: [given.file] }); };
    electron.dialog.showSaveDialog = function (_win, options) {
      global.woSaveDialogs.push(options.defaultPath);
      return Promise.resolve({ canceled: false, filePath: given.saveTo || options.defaultPath });
    };
  }, { file: file, saveTo: saveTo || null });
}

function waitForStatus(win, pattern) {
  return win.waitForFunction(function (source) {
    return new RegExp(source).test(document.getElementById('saveStatus').textContent);
  }, pattern.source);
}

function windowTitle(app) {
  return app.evaluate(function (electron) { return electron.BrowserWindow.getAllWindows()[0].getTitle(); });
}

/** The alert as a writer meets it: its role, its words, its buttons, and whether it is on screen. */
function fileAlert(win) {
  return win.evaluate(function () {
    var box = document.getElementById('fileAlert');
    var r = box.getBoundingClientRect();
    var words = box.querySelector('.wo-file-alert-words');
    return {
      role: box.getAttribute('role'),
      words: words ? words.textContent : '',
      buttons: Array.prototype.map.call(box.querySelectorAll('button'), function (b) { return b.textContent; }),
      onScreen: r.width > 0 && r.height > 0 && r.left >= 0 && r.right <= window.innerWidth && r.top >= 0 && r.bottom <= window.innerHeight,
      buttonHeights: Array.prototype.map.call(box.querySelectorAll('button'), function (b) { return Math.round(b.getBoundingClientRect().height); })
    };
  });
}

async function typeAtEndOfDraft(win, text) {
  await win.click('.wo-block[data-type="p"] .wo-editable');
  await win.keyboard.press('Control+End');
  await win.keyboard.type(text);
}

test('the status says "Saved to report.md" only while the file holds the words; edited, it and the window title say the file is behind; Save writes it (EL-02)', { skip: needsDisplay && 'no display' }, async function () {
  var dir = fs.mkdtempSync(path.join(os.tmpdir(), 'write-on-truth-'));
  var onDisk = '# Quarterly report\n\nAs it is on disk.\n';
  var file = writeMarkdown(dir, 'report.md', onDisk);
  var s = await launch();
  try {
    await standInDialogs(s.app, file);
    await menuAction(s.app, 'open-md');
    await waitForDraftFrom(s.win, file);
    await waitForStatus(s.win, /^Saved to report\.md/);
    assert.equal(await windowTitle(s.app), 'Quarterly report — drafti.ng');

    await typeAtEndOfDraft(s.win, ' Twelve more words, typed after it was opened.');
    await waitForStatus(s.win, /^Saved on this device · report\.md not updated$/);
    assert.equal(await windowTitle(s.app), '● Quarterly report — drafti.ng');
    assert.equal(fs.readFileSync(file, 'utf8'), onDisk, 'the file is as it was, as the status says');

    await menuAction(s.app, 'save-md');
    await waitForStatus(s.win, /^Saved to report\.md/);
    assert.match(fs.readFileSync(file, 'utf8'), /Twelve more words, typed after it was opened\./);
    assert.equal(await windowTitle(s.app), 'Quarterly report — drafti.ng');
    assert.deepEqual(await s.app.evaluate(function () { return global.woSaveDialogs; }), [], 'the open dialog gave the path: no dialog');
    assert.deepEqual(s.errors, []);
  } finally {
    await s.app.close();
  }
});

test('a file that can\'t be saved, exported or opened is said in an alert on screen, and the status says it was not written (EL-03)', { skip: needsDisplay && 'no display' }, async function () {
  var dir = fs.mkdtempSync(path.join(os.tmpdir(), 'write-on-truth-'));
  var file = writeMarkdown(dir, 'report.md', '# Quarterly report\n\nAs it is on disk.\n');
  var s = await launch();
  try {
    // Save as… into a folder that has gone.
    await standInDialogs(s.app, file, path.join(dir, 'gone', 'report.md'));
    await menuAction(s.app, 'open-md');
    await waitForDraftFrom(s.win, file);
    await menuAction(s.app, 'save-md-as');
    await s.win.waitForSelector('#fileAlert:not(.wo-hidden)');
    var said = await fileAlert(s.win);
    assert.equal(said.role, 'alert');
    assert.equal(said.words, 'Couldn\'t save report.md: its folder is no longer there. Your draft is still safe in drafti.ng.');
    assert.deepEqual(said.buttons, ['Save as…', 'Dismiss']);
    assert.equal(said.onScreen, true);
    said.buttonHeights.forEach(function (h) { assert.ok(h >= 24, 'a button of ' + h + ' px'); });
    await waitForStatus(s.win, /^Saved on this device · report\.md not written$/);
    assert.equal(await windowTitle(s.app), '● Quarterly report — drafti.ng');
    assert.doesNotMatch(await s.win.evaluate(function () { return document.getElementById('toastContainer').textContent; }), /Saved report\.md/);

    // Dismiss by the keyboard: the alert goes and the caret is back in the page.
    await s.win.focus('#fileAlert button:last-of-type');
    await s.win.keyboard.press('Enter');
    await s.win.waitForSelector('#fileAlert.wo-hidden', { state: 'attached' });
    assert.equal(await s.win.evaluate(function () { return Boolean(document.activeElement && document.activeElement.closest('.wo-editable')); }), true);

    // Export onto a folder's name.
    await standInDialogs(s.app, file, dir);
    await menuAction(s.app, 'export-clean-md');
    await s.win.waitForSelector('#fileAlert:not(.wo-hidden)');
    assert.equal((await fileAlert(s.win)).words, 'Couldn\'t export ' + path.basename(dir) + ': a folder has that name. Your draft is still safe in drafti.ng.');
    assert.doesNotMatch(await s.win.evaluate(function () { return document.getElementById('toastContainer').textContent; }), /Exported|Saved/);

    // Open a file deleted since it was listed.
    var count = await s.win.evaluate(function () { return window.WriteOnApp.getState().docs.length; });
    await standInDialogs(s.app, path.join(dir, 'deleted.md'));
    await menuAction(s.app, 'open-md');
    await s.win.waitForFunction(function () { return /Couldn't open/.test(document.getElementById('fileAlert').textContent); });
    assert.equal((await fileAlert(s.win)).words, 'Couldn\'t open deleted.md: it is no longer there.');
    assert.equal(await s.win.evaluate(function () { return window.WriteOnApp.getState().docs.length; }), count);
    assert.deepEqual(s.errors, [], 'nothing is thrown into the page');
  } finally {
    await s.app.close();
  }
});

test('a file handed over at the start that can\'t be read is said, not passed over in silence (EL-03, EL-06)', { skip: needsDisplay && 'no display' }, async function () {
  var dir = fs.mkdtempSync(path.join(os.tmpdir(), 'write-on-truth-'));
  var s = await launch(null, null, [path.join(dir, 'missing.md')]);
  try {
    await s.win.waitForSelector('#fileAlert:not(.wo-hidden)');
    assert.equal((await fileAlert(s.win)).words, 'Couldn\'t open missing.md: it is no longer there.');
    assert.deepEqual(s.errors, []);
  } finally {
    await s.app.close();
  }
});

test('after a restart, Save opens its dialog on the draft\'s own file, so one file is kept (EL-04)', { skip: needsDisplay && 'no display' }, async function () {
  var dir = fs.mkdtempSync(path.join(os.tmpdir(), 'write-on-truth-'));
  var file = writeMarkdown(dir, 'report.md', '# Quarterly report\n\nAs it is on disk.\n');
  var first = await launch();
  try {
    await standInDialogs(first.app, file);
    await menuAction(first.app, 'open-md');
    await waitForDraftFrom(first.win, file);
    await waitForStatus(first.win, /^Saved to report\.md/);
    await first.win.waitForFunction(function () { return /fileMark/.test(localStorage.getItem('writeon_docs_v1') || ''); });
  } finally {
    await first.app.close();
  }
  var s = await launch(first.userData);
  try {
    await waitForDraftFrom(s.win, file);
    await standInDialogs(s.app, file);
    await typeAtEndOfDraft(s.win, ' Written the next day.');
    await waitForStatus(s.win, /report\.md not updated$/);
    await menuAction(s.app, 'save-md');
    await waitForStatus(s.win, /^Saved to report\.md/);
    assert.deepEqual(await s.app.evaluate(function () { return global.woSaveDialogs; }), [file], 'asked once, on the file it came from, not a name made from the title');
    assert.match(fs.readFileSync(file, 'utf8'), /Written the next day\./);
    assert.deepEqual(fs.readdirSync(dir), ['report.md'], 'no second file');
    // Approved now: the next Save asks nothing.
    await typeAtEndOfDraft(s.win, ' And again.');
    await waitForStatus(s.win, /not updated$/);
    await menuAction(s.app, 'save-md');
    await waitForStatus(s.win, /^Saved to report\.md/);
    assert.equal(await s.app.evaluate(function () { return global.woSaveDialogs.length; }), 1);
    assert.deepEqual(s.errors, []);
  } finally {
    await s.app.close();
  }
});

// The drawing bundle beside the page (docs/adr/0044): from the checkout and from inside app.asar,
// the window loads it as one classic script from its own files, a drawing made in it carries its
// scene, and the window asks for nothing that is not one of the app's files.
test('the desktop app loads the drawing bundle from its own files and a drawing round-trips, with nothing asked of the network', { skip: needsDisplay && 'no display' }, async function () {
  var s = await launch();
  try {
    var asked = [];
    s.win.on('request', function (req) { if (!/^(data|blob|about):/.test(req.url())) asked.push(req.url()); });
    await s.win.evaluate(function () {
      return new Promise(function (resolve, reject) {
        var script = document.createElement('script');
        script.src = new URL('drawing/write-on-drawing.js', document.baseURI).href;
        script.onload = function () { resolve(); };
        script.onerror = function () { reject(new Error('the drawing bundle did not load')); };
        document.head.appendChild(script);
      });
    });
    await s.win.evaluate(function () { window.woDrawn = window.WriteOnDrawing.open({}); });
    await s.win.waitForSelector('.wo-drawing canvas.interactive');
    var box = await s.win.locator('.wo-drawing canvas.interactive').boundingBox();
    var cx = box.x + box.width / 2;
    var cy = box.y + box.height / 2;
    await s.win.keyboard.press('r');
    await s.win.mouse.move(cx - 80, cy - 40);
    await s.win.mouse.down();
    await s.win.mouse.move(cx + 80, cy + 60, { steps: 5 });
    await s.win.mouse.up();
    await s.win.keyboard.press('t');
    await s.win.mouse.click(cx + 160, cy);
    await s.win.keyboard.type('On the desktop');
    await s.win.keyboard.press('Escape');
    await s.win.click('[data-wo-drawing="done"]');
    var shapes = await s.win.evaluate(function () {
      return window.woDrawn.then(function (result) {
        return window.WriteOnDrawing.sceneOf(result.svg).then(function (scene) {
          return { fonts: /@font-face/.test(result.svg), shapes: scene.elements.map(function (el) { return [el.type, el.text || '']; }) };
        });
      });
    });
    assert.deepEqual(shapes, { fonts: true, shapes: [['rectangle', ''], ['text', 'On the desktop']] });
    assert.equal(asked.length, 1, asked.join(', '));
    assert.match(asked[0], /^file:\/\/.*\/drawing\/write-on-drawing\.js$/);
    assert.deepEqual(s.errors, []);
  } finally {
    await s.app.close();
  }
});

// Figures drawn in a piece (docs/adr/0048, stream #259 slice G2): the desktop app ships the drawing
// bundle beside its page and loads it as a file, with no Content-Security-Policy behind it.
test('Tools › Insert › Drawing… draws a figure into the draft, and "Edit drawing" opens it again (DR-02)', { skip: needsDisplay && 'no display' }, async function () {
  var s = await launch();
  try {
    var win = s.win;
    var elsewhere = [];
    win.on('request', function (req) { if (!/^(file|data|blob|about):/.test(req.url())) elsewhere.push(req.url()); });
    await win.evaluate(function () { document.getElementById('insertDrawingBtn').click(); });
    await win.waitForSelector('#drawingHost canvas.interactive');
    var box = await win.evaluate(function () { var r = document.querySelector('#drawingHost canvas.interactive').getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; });
    await win.keyboard.press('r');
    await win.mouse.move(box.x - 80, box.y - 50);
    await win.mouse.down();
    await win.mouse.move(box.x + 80, box.y + 50, { steps: 5 });
    await win.mouse.up();
    await win.click('#drawingHost [data-wo-drawing="done"]');
    await win.waitForSelector('#drawingView', { state: 'hidden' });

    var kept = await win.evaluate(function () {
      var images = window.WriteOnApp.getDoc().meta.images;
      var id = Object.keys(images)[0];
      return window.WriteOnDrawing.sceneOf(window.WriteOnDrawings.svgOf(images[id].dataUri)).then(function (scene) {
        return { name: images[id].filename, shapes: scene.elements.map(function (el) { return el.type; }), shown: document.querySelector('#editorContainer .wo-inline-image img').naturalWidth > 100 };
      });
    });
    assert.deepEqual(kept, { name: 'drawing-1.svg', shapes: ['rectangle'], shown: true });
    assert.equal(await win.evaluate(function () { return document.activeElement.id; }), 'imgCaptionInput');

    await win.click('#imgEditDrawingBtn');
    await win.waitForSelector('#drawingHost canvas.interactive');
    await win.click('#drawingHost [data-wo-drawing="cancel"]');
    await win.waitForSelector('#drawingView', { state: 'hidden' });
    assert.equal(await win.evaluate(function () { return document.activeElement.id; }), 'imgEditDrawingBtn');
    assert.equal(await win.evaluate(function () { return Object.keys(window.WriteOnApp.getDoc().meta.images).length; }), 1);
    assert.deepEqual(elsewhere, [], 'the canvas asks for nothing off the device');
    assert.deepEqual(s.errors, []);
  } finally {
    await s.app.close();
  }
});

// The Board (docs/adr/0052, stream #259 slice G3): in the desktop app the canvas is the same bundle,
// loaded as a file; a card moved on it reorders the draft, and the page's own undo puts it back.
test('Tools › Board… shows the draft as cards; a moved card is applied to the draft and undone (DR-03)', { skip: needsDisplay && 'no display' }, async function () {
  var moves = require('./helpers/board-moves.js');
  var s = await launch();
  try {
    var win = s.win;
    var elsewhere = [];
    win.on('request', function (req) { if (!/^(file|data|blob|about):/.test(req.url())) elsewhere.push(req.url()); });
    await moves.seedPiece(win);
    var written = await moves.lines(win);
    await moves.openBoard(win);
    var size = await win.evaluate(function () { return { w: window.innerWidth, h: window.innerHeight }; });
    await win.mouse.click(40, size.h - 120);
    await moves.draw(win, 'r', [80, size.h - 110], [180, size.h - 60]);
    await moves.settle(win);

    var at = await moves.spots(win);
    var boats = at['Two boats were in.'];
    var gulls = at['Gulls sat along the wall.'];
    await moves.drag(win, [boats.x, boats.y], [gulls.x, gulls.y - gulls.height / 2 - 4]);
    assert.equal(await win.textContent('#boardChangeTitle'), '1 paragraph moved');
    await win.click('#boardApplyBtn');
    assert.deepEqual(await moves.lines(win), ['Tides', 'The tide was out when we came.', 'The wall', 'Two boats were in.', 'Gulls sat along the wall.', 'Nets were drying on it.', 'The boats']);
    await win.click('#boardCloseBtn');
    await win.waitForSelector('#boardView', { state: 'hidden' });
    var kept = await moves.storedScene(win);
    assert.equal(kept.filter(function (e) { return e.customData && e.customData.woBoard; }).length, 7);
    assert.equal(kept.filter(function (e) { return e.type === 'rectangle' && !e.customData; }).length, 1, 'the note is stored with the draft');

    await win.evaluate(function () { window.WriteOnApp.performUndo(); });
    assert.deepEqual(await moves.lines(win), written);
    assert.deepEqual(elsewhere, [], 'the Board asks for nothing off the device');
    assert.deepEqual(s.errors, []);
  } finally {
    await s.app.close();
  }
});

/** A proxy that refuses everything and notes what was asked of it: all the app asks of the network. */
function refusingProxy() {
  var asked = [];
  var server = require('node:net').createServer(function (socket) {
    socket.on('error', function () {});
    socket.once('data', function (data) {
      asked.push(String(data).split('\r\n')[0]);
      socket.end('HTTP/1.1 403 Forbidden\r\n\r\n');
    });
  });
  server.unref(); // a journey that fails before it closes this still lets the run end
  return new Promise(function (resolve) {
    server.listen(0, '127.0.0.1', function () {
      resolve({ asked: asked, arg: '--proxy-server=http://127.0.0.1:' + server.address().port, close: function () { server.close(); } });
    });
  });
}

function pause(ms) { return new Promise(function (r) { setTimeout(r, ms); }); }

/**
 * A plain box of text for the spellchecker, over the page. The page view draws its own menu on a
 * right-click, so Chromium's (which says what is misspelt) is asked for here.
 */
async function writeForSpelling(s, text) {
  await s.win.evaluate(function () {
    var old = document.getElementById('woSpellingProbe');
    if (old) old.remove();
    var box = document.createElement('div');
    box.id = 'woSpellingProbe';
    box.contentEditable = 'true';
    box.spellcheck = true;
    box.style.cssText = 'position:fixed;left:8px;top:8px;width:520px;padding:8px;z-index:99999;background:#fff;color:#000;font:20px serif';
    document.body.appendChild(box);
    box.focus();
  });
  await s.win.keyboard.type(text);
}

/** What the spellchecker says of `word` in that box, asked as a right-click asks: { word, suggestions }. */
async function spellingOf(s, word) {
  var at = await s.win.evaluate(function (wanted) {
    var node = document.getElementById('woSpellingProbe').firstChild;
    var i = node.nodeValue.indexOf(wanted);
    var range = document.createRange();
    range.setStart(node, i);
    range.setEnd(node, i + wanted.length);
    var box = range.getBoundingClientRect();
    return { x: box.left + box.width / 2, y: box.top + box.height / 2 };
  }, word);
  await s.app.evaluate(function (electron) {
    globalThis.woSpelling = new Promise(function (resolve) {
      setTimeout(function () { resolve({ word: '(no menu was asked for)', suggestions: [] }); }, 3000);
      electron.BrowserWindow.getAllWindows()[0].webContents.once('context-menu', function (_ev, params) {
        resolve({ word: params.misspelledWord, suggestions: params.dictionarySuggestions });
      });
    });
  });
  await s.win.mouse.click(at.x, at.y, { button: 'right' });
  return s.app.evaluate(function () { return globalThis.woSpelling; });
}

/**
 * The spellchecker reads its dictionary a moment after the first words: ask until it has an answer.
 * On Windows, where American English is checked by Windows' own speller, the first words after a start
 * can miss their check, and are marked a moment after the next word (measured over 48 starts on
 * windows-latest, 26 December 2026): so there, type on and give it a second, as a writer does.
 */
async function waitForMisspelt(s, word) {
  var said = { word: '' };
  for (var i = 0; i < 40 && said.word !== word; i += 1) {
    await pause(250);
    if (process.platform === 'win32') {
      await s.win.evaluate(function () {
        window.getSelection().selectAllChildren(document.getElementById('woSpellingProbe'));
        window.getSelection().collapseToEnd();
      });
      await s.win.keyboard.type('a ');
      await pause(1000);
    }
    said = await spellingOf(s, word);
  }
  return said;
}

function sessionLanguages(app) {
  return app.evaluate(function (electron) { return electron.session.defaultSession.getSpellCheckerLanguages(); });
}

// EL-18, ADR 0051: Chromium's spellchecker used to ask redirector.gvt1.com for a dictionary at
// every start. The dictionaries are shipped and put in the profile before it looks, so with
// spellcheck on nothing is asked of the network, and the red underlines have words to go by.
test('with spellcheck on nothing is asked of the network, and the shipped dictionary checks the words (EL-18)', { skip: needsDisplay && 'no display' }, async function () {
  var proxy = await refusingProxy();
  var s = await launch(null, null, [proxy.arg]);
  try {
    assert.equal(await s.win.evaluate(function () { return document.documentElement.classList.contains('wo-mode-write'); }), true, 'a first launch is in Write, where spelling is checked too (F6)');
    var manifest = require('../dictionaries/manifest.json');
    assert.equal(await s.app.evaluate(function (electron) { return electron.session.defaultSession.isSpellCheckerEnabled(); }), true);
    assert.deepEqual(await sessionLanguages(s.app), ['en-US']);
    assert.deepEqual(fs.readdirSync(path.join(s.userData, 'Dictionaries')).sort(), manifest.languages.map(function (l) { return l.file; }).sort());
    await writeForSpelling(s, 'A speling mistake in colour. ');
    var said = await waitForMisspelt(s, 'speling');
    assert.equal(said.word, 'speling');
    assert.ok(said.suggestions.indexOf('spelling') !== -1, said.suggestions.join(', '));
    assert.equal((await spellingOf(s, 'colour')).word, 'colour', 'American English is checked on an American system');
    assert.equal((await spellingOf(s, 'mistake')).word, '');
    assert.deepEqual(proxy.asked, [], 'nothing was asked of the network');
    assert.deepEqual(s.errors, []);
  } finally {
    await s.app.close();
    proxy.close();
  }
});

test('on a system in a language that is not shipped, an offered one is checked and still nothing is fetched (EL-18)', { skip: needsDisplay && 'no display' }, async function () {
  var proxy = await refusingProxy();
  var s = await launch(null, { LANG: 'fr_FR.UTF-8', LANGUAGE: 'fr', LC_ALL: 'fr_FR.UTF-8' }, [proxy.arg, '--lang=fr']);
  try {
    assert.equal(await s.app.evaluate(function (electron) { return electron.app.getLocale(); }), 'fr');
    assert.deepEqual(await sessionLanguages(s.app), ['en-US']);
    await writeForSpelling(s, 'Some wordz. ');
    await pause(3000);
    assert.deepEqual(proxy.asked, []);
  } finally {
    await s.app.close();
    proxy.close();
  }
});

// EE-04: the languages beside the Spellcheck switch are the shipped dictionaries'; the choice is
// kept in window-prefs.json and checked again after a restart, with nothing fetched for it.
test('the spelling languages are chosen in Settings, kept for the next start, and change what is underlined (EE-04)', { skip: needsDisplay && 'no display' }, async function () {
  var proxy = await refusingProxy();
  var s = await launch(null, null, [proxy.arg]);
  var userData = s.userData;
  try {
    await s.win.click('#settingsBtn');
    await s.win.click('#settingsTab-writing');
    var rows = s.win.locator('#spellLanguageList label');
    assert.deepEqual(await rows.allTextContents(), ['English (United States)', 'English (United Kingdom)', 'English (Australia)', 'English (Canada)']);
    assert.deepEqual(await s.win.locator('#spellLanguageList input:checked').evaluateAll(function (boxes) { return boxes.map(function (b) { return b.value; }); }), ['en-US']);
    await s.win.getByLabel('English (United Kingdom)').check();
    await s.win.getByLabel('English (United States)').uncheck();
    await s.win.waitForFunction(function () { return window.electronAPI.spelling().then(function (sp) { return sp.chosen.join() === 'en-GB'; }); });
    assert.deepEqual(await sessionLanguages(s.app), ['en-GB']);
    assert.deepEqual(JSON.parse(fs.readFileSync(path.join(userData, 'window-prefs.json'), 'utf8')).spellLanguages, ['en-GB']);
    // The last language stays ticked: spelling is turned off by its switch, not by an empty list.
    await s.win.getByLabel('English (United Kingdom)').click();
    assert.equal(await s.win.getByLabel('English (United Kingdom)').isChecked(), true);
    assert.match(await s.win.textContent('#spellLanguagesNote'), /at least one language/);
    // A language that is not shipped is never asked for, whatever the page sends.
    assert.deepEqual(await s.win.evaluate(function () { return window.electronAPI.setSpellLanguages(['fr-FR', 'de-DE']); }), ['en-GB']);
    await s.win.click('#saveSettingsBtn');
    await writeForSpelling(s, 'The color of a speling mistake. ');
    assert.equal((await waitForMisspelt(s, 'color')).word, 'color', 'British English now checks the words');
  } finally {
    await s.app.close();
  }
  s = await launch(userData, null, [proxy.arg]);
  try {
    assert.deepEqual(await sessionLanguages(s.app), ['en-GB'], 'the choice is kept for the next start');
    await s.win.keyboard.press('Escape');
    await s.win.click('#settingsBtn');
    await s.win.click('#settingsTab-writing');
    assert.equal(await s.win.getByLabel('English (United Kingdom)').isChecked(), true);
    assert.equal(await s.win.getByLabel('English (United States)').isChecked(), false);
    assert.deepEqual(proxy.asked, [], 'nothing was fetched for either language');
    assert.deepEqual(s.errors, []);
  } finally {
    await s.app.close();
    proxy.close();
  }
});

// EL-12: Help › About Write_On says which version this is and the licences of what is shipped; the
// version is at the foot of Settings too. It names where new versions are published (the Releases
// page): the link goes to the default browser when clicked, and nothing is fetched before or after.
test('Help › About Write_On shows the version, the licences and where new versions are published; the version is at the foot of Settings (EL-12)', { skip: needsDisplay && 'no display' }, async function () {
  var proxy = await refusingProxy();
  var s = await launch(null, null, [proxy.arg]);
  try {
    var version = require('../package.json').version;
    var releases = 'https://github.com/amawbsau/write_on/releases';
    var appUrl = s.win.url();
    await s.app.evaluate(function (electron) {
      globalThis.__opened = [];
      electron.shell.openExternal = function (url) { globalThis.__opened.push(url); return Promise.resolve(); };
    });
    var help = (await menuBar(s.app)).bar.Help.map(function (item) { return item.label || item; });
    assert.deepEqual(help, ['Tour of the controls', 'Tutorial draft', 'Shortcuts', '-', 'About drafti.ng']);
    await chooseMenu(s.app, ['Help', 'About drafti.ng']);
    await s.win.waitForSelector('#aboutModal:not(.wo-hidden)');
    assert.equal(await s.win.textContent('#aboutVersion'), 'Version ' + version);
    assert.equal(await s.win.innerText('#aboutReleases'), 'New versions are published at github.com/amawbsau/write_on/releases. drafti.ng never looks for them itself.');
    assert.equal(await s.win.getAttribute('#aboutReleasesLink', 'href'), releases);
    assert.deepEqual(await s.app.evaluate(function () { return globalThis.__opened; }), [], 'opening About opens nothing');
    await s.win.click('#aboutReleasesLink');
    await pause(500);
    assert.deepEqual(await s.app.evaluate(function () { return globalThis.__opened; }), [releases], 'the link went to the default browser');
    assert.equal(s.win.url(), appUrl);
    assert.match(await s.win.textContent('#aboutFonts'), /Alegreya Sans[\s\S]*Inter: Copyright 2020 The Inter Project Authors[\s\S]*SIL OPEN FONT LICENSE/);
    var folds = await s.win.locator('#aboutShipped details').evaluateAll(function (all) {
      return all.map(function (d) { return [d.querySelector('summary').textContent, d.querySelector('pre').textContent.length > 500]; });
    });
    assert.deepEqual(folds, [['The drawing bundle (Excalidraw, React and their fonts)', true], ['The spelling dictionaries', true]]);
    assert.match(await s.win.locator('#aboutShipped details pre').nth(1).textContent(), /en-GB-\d+-\d+\.bdic/);
    assert.equal((await s.app.windows()).length, 1);
    await s.win.keyboard.press('Escape');
    assert.equal(await s.win.locator('#aboutModal').evaluate(function (m) { return m.classList.contains('wo-hidden'); }), true);
    await s.win.click('#settingsBtn');
    assert.equal(await s.win.textContent('#settingsVersion'), 'drafti.ng ' + version);
    await s.win.click('#aboutBtn');
    await s.win.waitForSelector('#aboutModal:not(.wo-hidden)');
    assert.deepEqual(proxy.asked, [], 'nothing was asked of the network');
    assert.deepEqual(s.errors, []);
  } finally {
    await s.app.close();
    proxy.close();
  }
});

// EL-14: the desktop app has no tab and no browser; a chosen provider's empty key box says the
// key was forgotten on purpose, at every start.
test('the desktop app says "Closing Write_On forgets…", and after a restart the empty key box says keys are never kept (EL-14)', { skip: needsDisplay && 'no display' }, async function () {
  var s = await launch();
  var userData = s.userData;
  try {
    await s.win.click('#settingsBtn');
    await s.win.click('#settingsTab-ai');
    assert.equal(await s.win.textContent('#aiCredentialsNote'), 'Credentials are session-only. Closing drafti.ng forgets API, Ghost and LinkedIn secrets.');
    assert.doesNotMatch(await s.win.textContent('#settingsPanel-ai'), /this tab|browser storage/);
    await s.win.selectOption('#settingProvider', 'anthropic');
    await s.win.waitForSelector('#aiKeyForgotNote:not(.wo-hidden)');
    await s.win.fill('#settingApiKey', 'sk-ant-journey');
    assert.equal(await s.win.isVisible('#aiKeyForgotNote'), false);
    await s.win.click('#saveSettingsBtn');
    await pause(400);
  } finally {
    await s.app.close();
  }
  s = await launch(userData);
  try {
    await s.win.keyboard.press('Escape');
    await s.win.click('#settingsBtn');
    await s.win.click('#settingsTab-ai');
    assert.equal(await s.win.inputValue('#settingProvider'), 'anthropic');
    assert.equal(await s.win.inputValue('#settingApiKey'), '');
    assert.equal(await s.win.isVisible('#aiKeyForgotNote'), true);
    assert.equal(await s.win.textContent('#aiKeyForgotNote'), 'drafti.ng never keeps keys: type it again each time you start.');
    assert.deepEqual(s.errors, []);
  } finally {
    await s.app.close();
  }
});

// Slice D4 (stream #259, ADR 0057): File › Open Recent (EE-01), where the file is and Show in
// folder (EE-02), and a file that changed outside Write_On (EE-03). The files are real; dialogs
// and the file manager are stood in for in main. Xvfb has no window manager, so the window
// "regains focus" by main emitting its window's own focus event.
function recentRows(app) {
  return app.evaluate(function (electron) {
    var file = electron.Menu.getApplicationMenu().items[0];
    var recent = file.submenu.items.filter(function (i) { return i.label === 'Open &Recent'; })[0];
    return recent.submenu.items.filter(function (i) { return i.type !== 'separator'; }).map(function (i) {
      return i.label + (i.enabled ? '' : ' (off)');
    });
  });
}

function chooseRecent(app, label) {
  return app.evaluate(function (electron, wanted) {
    var file = electron.Menu.getApplicationMenu().items[0];
    var recent = file.submenu.items.filter(function (i) { return i.label === 'Open &Recent'; })[0];
    recent.submenu.items.filter(function (i) { return i.label === wanted; })[0].click();
  }, label);
}

function storedRecent(userData) {
  return JSON.parse(fs.readFileSync(path.join(userData, 'window-prefs.json'), 'utf8')).recentFiles;
}

function regainFocus(app) {
  return app.evaluate(function (electron) { electron.BrowserWindow.getAllWindows()[0].emit('focus'); });
}


/** Write `text` to `file` as another program would, a little later than it was last written. */
function changeOutside(file, text) {
  fs.writeFileSync(file, text, 'utf8');
  var later = new Date(Date.now() + 5000 + Math.round(Math.random() * 100000));
  fs.utimesSync(file, later, later);
}

async function pressAlertButton(win, label) {
  await win.click('#fileAlert button:has-text("' + label + '")');
}

test('File › Open Recent lists the files opened and saved, opens one without a dialog and saves it without asking, drops one that has gone, and Clear empties it (EE-01)', { skip: needsDisplay && 'no display' }, async function () {
  var dir = fs.mkdtempSync(path.join(os.tmpdir(), 'write-on-recent-'));
  var a = writeMarkdown(dir, 'a.md', '# Chapter A\n\nThe first file.\n');
  var b = writeMarkdown(dir, 'b.md', '# Chapter B\n\nThe second file.\n');
  var c = path.join(dir, 'c.md');
  var first = await launch();
  try {
    assert.deepEqual(await recentRows(first.app), ['No Recent Files (off)', 'Clear Recent (off)']);
    await standInDialogs(first.app, a);
    await menuAction(first.app, 'open-md');
    await waitForDraftFrom(first.win, a);
    await standInDialogs(first.app, b, c);
    await menuAction(first.app, 'open-md');
    await waitForDraftFrom(first.win, b);
    await menuAction(first.app, 'save-md-as');
    await waitForDraftFrom(first.win, c);
    assert.deepEqual(await recentRows(first.app), ['c.md — ' + dir, 'b.md — ' + dir, 'a.md — ' + dir, 'Clear Recent'], 'newest first; the menu was drawn again');
    assert.deepEqual(storedRecent(first.userData), [c, b, a]);
    // The page has no way to the list: nothing on its bridge reads it or adds to it.
    var bridge = await first.win.evaluate(function () { return Object.keys(window.electronAPI); });
    assert.deepEqual(bridge.filter(function (name) { return /recent/i.test(name); }), []);
    await first.win.waitForFunction(function () { return /c\.md/.test(localStorage.getItem('writeon_docs_v1') || ''); });
  } finally {
    await first.app.close();
  }

  var s = await launch(first.userData);
  try {
    assert.deepEqual(await recentRows(s.app), ['c.md — ' + dir, 'b.md — ' + dir, 'a.md — ' + dir, 'Clear Recent'], 'kept for the next day');
    await s.app.evaluate(function (electron) {
      global.woDialogs = 0;
      electron.dialog.showOpenDialog = function () { global.woDialogs += 1; return Promise.resolve({ canceled: true }); };
      electron.dialog.showSaveDialog = function () { global.woDialogs += 1; return Promise.resolve({ canceled: true }); };
    });
    // a.md is a draft from yesterday: Open Recent goes to it, and adds no second draft of it (EL-05).
    var before = await s.win.evaluate(function () { return window.WriteOnApp.getState().docs.length; });
    await chooseRecent(s.app, 'a.md — ' + dir);
    await waitForDraftFrom(s.win, a);
    assert.equal(await s.win.evaluate(function () { return window.WriteOnApp.getState().docs.length; }), before);
    await waitForStatus(s.win, /^Saved to a\.md/);
    assert.deepEqual((await recentRows(s.app)).slice(0, 3), ['a.md — ' + dir, 'c.md — ' + dir, 'b.md — ' + dir], 'and it moves to the top');

    // Chosen in the app's own menu, it is saved as a file from File › Open is: no dialog.
    await typeAtEndOfDraft(s.win, ' Written after Open Recent.');
    await waitForStatus(s.win, /a\.md not updated$/);
    await menuAction(s.app, 'save-md');
    await waitForStatus(s.win, /^Saved to a\.md/);
    assert.match(fs.readFileSync(a, 'utf8'), /Written after Open Recent\./);
    assert.equal(await s.app.evaluate(function () { return global.woDialogs; }), 0, 'no dialog was shown');

    // A file that has gone is said, and leaves the list.
    fs.unlinkSync(b);
    await chooseRecent(s.app, 'b.md — ' + dir);
    await s.win.waitForSelector('#fileAlert:not(.wo-hidden)');
    assert.equal((await fileAlert(s.win)).words, 'Couldn\'t open b.md: it is no longer there.');
    assert.deepEqual(await recentRows(s.app), ['a.md — ' + dir, 'c.md — ' + dir, 'Clear Recent']);
    assert.deepEqual(storedRecent(s.userData), [a, c]);

    await chooseRecent(s.app, 'Clear Recent');
    assert.deepEqual(await recentRows(s.app), ['No Recent Files (off)', 'Clear Recent (off)']);
    assert.deepEqual(storedRecent(s.userData), []);
    assert.deepEqual(s.errors, []);
  } finally {
    await s.app.close();
  }
});

test('the save status\'s popout says where the file is; Show in folder shows that file and no other, by mouse and by keyboard (EE-02)', { skip: needsDisplay && 'no display' }, async function () {
  var dir = fs.mkdtempSync(path.join(os.tmpdir(), 'write-on-folder-'));
  var file = writeMarkdown(dir, 'report.md', '# Quarterly report\n\nAs it is on disk.\n');
  var s = await launch();
  try {
    await s.app.evaluate(function (electron) {
      global.woShown = [];
      electron.shell.showItemInFolder = function (p) { global.woShown.push(p); };
    });
    await standInDialogs(s.app, file);
    await menuAction(s.app, 'open-md');
    await waitForDraftFrom(s.win, file);
    await s.win.waitForSelector('#saveStatusTip button', { state: 'attached' });

    await s.win.hover('#saveNib');
    await s.win.waitForSelector('#saveStatusTip:visible');
    assert.equal(await s.win.textContent('#saveStatusTip .wo-save-tip-path'), file);
    var button = s.win.locator('#saveStatusTip button');
    assert.equal(await button.textContent(), 'Show in folder');
    // Measured in one step: the popout is drawn again at every save, a new button in place of the old.
    var box = await s.win.evaluate(function () {
      var tip = document.getElementById('saveStatusTip');
      var all = tip.getBoundingClientRect();
      return { button: tip.querySelector('button').getBoundingClientRect().height, left: all.left, right: all.right, page: window.innerWidth };
    });
    assert.ok(box.button >= 24, 'a target of ' + box.button + ' px');
    assert.ok(box.left >= 0 && box.right > box.left && box.right <= box.page, 'the popout, a long path in it, is on screen');
    await button.click();
    await s.win.waitForFunction(function () { return true; });
    assert.deepEqual(await s.app.evaluate(function () { return global.woShown; }), [file]);

    // By the keyboard: Tab from the nib reaches it, and it keeps the focus through a save.
    await s.win.mouse.move(600, 500);
    await s.win.focus('#saveNib');
    await s.win.keyboard.press('Tab');
    assert.equal(await s.win.evaluate(function () { return document.activeElement.textContent; }), 'Show in folder');
    await s.win.evaluate(function () { window.woTipButton = document.querySelector('#saveStatusTip button'); });
    await s.win.evaluate(function () { document.getElementById('docTitleInput').dispatchEvent(new Event('input', { bubbles: true })); });
    await s.win.waitForFunction(function () { return document.querySelector('#saveStatusTip button') !== window.woTipButton; });
    assert.equal(await s.win.evaluate(function () { return document.activeElement.textContent; }), 'Show in folder', 'still there after the popout was drawn again');
    await s.win.keyboard.press('Enter');
    await s.win.waitForFunction(function () { return true; });
    assert.deepEqual(await s.app.evaluate(function () { return global.woShown; }), [file, file]);

    // A page that asks for another file gets nothing: main takes no path, and knows only what it read or wrote.
    var asked = await s.win.evaluate(async function (other) {
      var shownWithAPath = await window.electronAPI.showInFolder(other);
      var known = await window.electronAPI.activeFile(other);
      var shownAfter = await window.electronAPI.showInFolder();
      return { shownWithAPath: shownWithAPath, known: known, shownAfter: shownAfter };
    }, path.join(dir, 'never-opened.md'));
    assert.deepEqual(asked, { shownWithAPath: true, known: { known: false }, shownAfter: false });
    assert.deepEqual(await s.app.evaluate(function () { return global.woShown; }), [file, file, file], 'the path handed over was not looked at: the draft\'s own file was shown');
    assert.deepEqual(s.errors, []);
  } finally {
    await s.app.close();
  }
});

test('back at the window, a file changed outside Write_On is said once, with Load and Keep mine; Write_On\'s own save and a touched file are not changes (EE-03)', { skip: needsDisplay && 'no display' }, async function () {
  var dir = fs.mkdtempSync(path.join(os.tmpdir(), 'write-on-changed-'));
  var file = writeMarkdown(dir, 'report.md', '# Quarterly report\n\nAs it is on disk.\n');
  var s = await launch();
  try {
    await standInDialogs(s.app, file);
    await menuAction(s.app, 'open-md');
    await waitForDraftFrom(s.win, file);
    await s.win.waitForSelector('#saveStatusTip button', { state: 'attached' }); // main knows which file is shown
    var hidden = function () { return s.win.evaluate(function () { return document.getElementById('fileAlert').classList.contains('wo-hidden'); }); };

    // Nothing changed: nothing is said.
    await regainFocus(s.app);
    await pause(300);
    assert.equal(await hidden(), true);

    // Touched, the same words: nothing is said.
    var later = new Date(Date.now() + 3000);
    fs.utimesSync(file, later, later);
    await regainFocus(s.app);
    await pause(300);
    assert.equal(await hidden(), true);

    // The page can't have the file read again by asking: only after main noticed a change.
    assert.deepEqual(await s.win.evaluate(function () { return window.electronAPI.loadChangedFile(); }), { canceled: true });

    changeOutside(file, '# Quarterly report\n\nRewritten in another editor.\n');
    await regainFocus(s.app);
    await s.win.waitForSelector('#fileAlert:not(.wo-hidden)');
    var said = await fileAlert(s.win);
    assert.equal(said.role, 'alert');
    assert.equal(said.words, 'report.md changed outside drafti.ng. Load brings this draft up to date with it; Keep mine leaves the draft as it is.');
    assert.deepEqual(said.buttons, ['Load', 'Keep mine']);
    assert.equal(said.onScreen, true);
    said.buttonHeights.forEach(function (h) { assert.ok(h >= 24, 'a button of ' + h + ' px'); });
    await waitForStatus(s.win, /^Saved on this device · report\.md not updated$/);
    assert.equal(await windowTitle(s.app), '● Quarterly report — drafti.ng');

    // Keep mine, by the keyboard: the alert goes, the draft is as it was, and focus coming back says nothing more.
    await s.win.focus('#fileAlert button:last-of-type');
    await s.win.keyboard.press('Enter');
    await s.win.waitForSelector('#fileAlert.wo-hidden', { state: 'attached' });
    assert.equal(await s.win.evaluate(function () { return Boolean(document.activeElement && document.activeElement.closest('.wo-editable')); }), true);
    assert.match(await s.win.textContent('.wo-block[data-type="p"] .wo-editable'), /As it is on disk\./);
    await regainFocus(s.app);
    await pause(300);
    assert.equal(await hidden(), true, 'said once');

    // Mine goes over it with Save; Write_On's own write is not a change.
    await menuAction(s.app, 'save-md');
    await waitForStatus(s.win, /^Saved to report\.md/);
    assert.match(fs.readFileSync(file, 'utf8'), /As it is on disk\./);
    await regainFocus(s.app);
    await pause(300);
    assert.equal(await hidden(), true, 'no loop');

    // Changed again, with words of mine not yet in the file: Load brings the file in beside my draft.
    await typeAtEndOfDraft(s.win, ' Mine, not yet in the file.');
    await waitForStatus(s.win, /report\.md not updated$/);
    var mine = await s.win.evaluate(function () { return window.WriteOnApp.getDoc().id; });
    var count = await s.win.evaluate(function () { return window.WriteOnApp.getState().docs.length; });
    changeOutside(file, '# Quarterly report\n\nPulled from the repository.\n');
    await regainFocus(s.app);
    await s.win.waitForSelector('#fileAlert:not(.wo-hidden)');
    assert.match((await fileAlert(s.win)).words, /^report\.md changed outside drafti.ng, and this draft has changes it doesn't hold\./);
    await pressAlertButton(s.win, 'Load');
    await s.win.waitForFunction(function (n) { return window.WriteOnApp.getState().docs.length === n + 1; }, count);
    assert.match(await s.win.textContent('.wo-block[data-type="p"] .wo-editable'), /Pulled from the repository\./);
    await waitForStatus(s.win, /^Saved to report\.md/);
    var kept = await s.win.evaluate(function (id) {
      return JSON.stringify(window.WriteOnApp.getState().docs.filter(function (d) { return d.id === id; })[0].blocks);
    }, mine);
    assert.match(kept, /Mine, not yet in the file\./, 'my draft is still in the library');
    assert.match(fs.readFileSync(file, 'utf8'), /Pulled from the repository\./, 'the file was not written');
    await regainFocus(s.app);
    await pause(300);
    assert.equal(await hidden(), true);
    assert.deepEqual(s.errors, []);
  } finally {
    await s.app.close();
  }
});

// A UTF-8 byte-order mark, as Windows Notepad's "UTF-8 with BOM" writes one, is dropped as the file
// is read, by what opens it and by what looks for a change alike.
test('a .md that begins with a byte-order mark opens without it: a first list is a list; nothing is asked back at the window, and Save writes no mark', { skip: needsDisplay && 'no display' }, async function () {
  var dir = fs.mkdtempSync(path.join(os.tmpdir(), 'write-on-mark-'));
  var file = writeMarkdown(dir, 'list.md', '\ufeff- item\n- two\n\nAfter the list.\n');
  var s = await launch();
  try {
    await standInDialogs(s.app, file);
    await menuAction(s.app, 'open-md');
    await waitForDraftFrom(s.win, file);
    assert.deepEqual(await s.win.evaluate(function () {
      return window.WriteOnApp.getDoc().blocks.map(function (b) { return [b.type, b.variants[0]]; });
    }), [['ul', 'item'], ['ul', 'two'], ['p', 'After the list.']]);
    await s.win.waitForSelector('#saveStatusTip button', { state: 'attached' }); // main knows which file is shown
    var asked = async function () {
      await regainFocus(s.app);
      await pause(300);
      return s.win.evaluate(function () { return !document.getElementById('fileAlert').classList.contains('wo-hidden'); });
    };
    assert.equal(await asked(), false, 'just opened');
    var later = new Date(Date.now() + 3000);
    fs.utimesSync(file, later, later);
    assert.equal(await asked(), false, 'touched, so read again: the same words');

    await typeAtEndOfDraft(s.win, ' more');
    await waitForStatus(s.win, /list\.md not updated$/);
    await menuAction(s.app, 'save-md');
    await waitForStatus(s.win, /^Saved to list\.md/);
    var written = fs.readFileSync(file, 'utf8');
    assert.match(written, /^- item\n/, 'written without the mark, as every file drafti.ng writes');
    assert.equal(await asked(), false, 'its own save');
    assert.deepEqual(s.errors, []);
  } finally {
    await s.app.close();
  }
});

// Q7 (stream #259, OQ-30 B; ADR 0057's amendment of 25 December 2026): after a restart nothing was
// given to main, and a file in Open Recent's stored list is trusted for reading: shown in its
// folder, looked at again for a change, loaded. It is not written without the Save dialog, a path
// that is not in the list is refused, and Clear Recent ends the trust.
test('after a restart, a draft whose file is in Open Recent has Show in folder and is told when the file changes; nothing is written without Save\'s dialog, and no other path is shown or read (OQ-30)', { skip: needsDisplay && 'no display' }, async function () {
  var dir = fs.mkdtempSync(path.join(os.tmpdir(), 'write-on-trusted-'));
  var file = writeMarkdown(dir, 'report.md', '# Quarterly report\n\nAs it is on disk.\n');
  var secret = writeMarkdown(dir, 'never-opened.md', '# Not drafti.ng\'s\n\nNobody opened this.\n');
  var first = await launch();
  try {
    await standInDialogs(first.app, file);
    await menuAction(first.app, 'open-md');
    await waitForDraftFrom(first.win, file);
    await waitForStatus(first.win, /^Saved to report\.md/);
    await first.win.waitForFunction(function () { return /fileMark/.test(localStorage.getItem('writeon_docs_v1') || ''); });
  } finally {
    await first.app.close();
  }
  assert.deepEqual(storedRecent(first.userData), [file]);

  var s = await launch(first.userData);
  try {
    await s.app.evaluate(function (electron) {
      global.woShown = [];
      global.woDialogs = [];
      electron.shell.showItemInFolder = function (p) { global.woShown.push(p); };
      electron.dialog.showOpenDialog = function () { global.woDialogs.push('open'); return Promise.resolve({ canceled: true }); };
      electron.dialog.showSaveDialog = function (_win, options) { global.woDialogs.push(options.defaultPath); return Promise.resolve({ canceled: true }); };
    });
    var shown = function () { return s.app.evaluate(function () { return global.woShown; }); };
    var hidden = function () { return s.win.evaluate(function () { return document.getElementById('fileAlert').classList.contains('wo-hidden'); }); };
    await waitForDraftFrom(s.win, file);

    // Show in folder is offered for yesterday's file, and shows it.
    await s.win.waitForSelector('#saveStatusTip button', { state: 'attached' });
    await s.win.hover('#saveNib');
    await s.win.waitForSelector('#saveStatusTip:visible');
    await s.win.click('#saveStatusTip button');
    await s.win.waitForFunction(function () { return true; });
    assert.deepEqual(await shown(), [file]);
    await s.win.mouse.move(600, 500);

    // A page that names a file the list does not hold gets nothing shown and nothing read, by any spelling.
    var asked = await s.win.evaluate(async function (given) {
      var api = window.electronAPI;
      var out = [];
      for (var i = 0; i < given.others.length; i += 1) {
        out.push([(await api.activeFile(given.others[i])).known, await api.showInFolder(given.others[i]), (await api.loadChangedFile(given.others[i])).canceled]);
      }
      out.push((await api.activeFile(given.file)).known); // and the draft's own file again
      return out;
    }, { file: file, others: [secret, file + '.bak', dir, file + '/../never-opened.md', 'report.md', '/etc/passwd'] });
    assert.deepEqual(asked, [[false, false, true], [false, false, true], [false, false, true], [false, false, true], [false, false, true], [false, false, true], true]);
    assert.deepEqual(await shown(), [file], 'nothing else was shown');

    // Not changed: nothing is said. Changed outside: said, as for a file opened today.
    await regainFocus(s.app);
    await pause(300);
    assert.equal(await hidden(), true);
    assert.deepEqual(await s.win.evaluate(function () { return window.electronAPI.loadChangedFile(); }), { canceled: true });
    changeOutside(file, '# Quarterly report\n\nRewritten in another editor.\n');
    await regainFocus(s.app);
    await s.win.waitForSelector('#fileAlert:not(.wo-hidden)');
    assert.equal((await fileAlert(s.win)).words, 'report.md changed outside drafti.ng. Load brings this draft up to date with it; Keep mine leaves the draft as it is.');
    await pressAlertButton(s.win, 'Load');
    await s.win.waitForFunction(function () { return /Rewritten in another editor\./.test(document.querySelector('.wo-block[data-type="p"] .wo-editable').textContent); });
    await waitForStatus(s.win, /^Saved to report\.md/);
    assert.deepEqual(storedRecent(s.userData), [file], 'reading it did not touch the list');

    // Reading approved nothing: Save still asks, on the draft's own file, and, refused, writes nothing.
    await typeAtEndOfDraft(s.win, ' Mine, the next day.');
    await waitForStatus(s.win, /report\.md not updated$/);
    await menuAction(s.app, 'save-md');
    await s.win.waitForFunction(function () { return true; });
    await pause(300);
    assert.deepEqual(await s.app.evaluate(function () { return global.woDialogs; }), [file], 'the Save dialog, once');
    assert.equal(fs.readFileSync(file, 'utf8'), '# Quarterly report\n\nRewritten in another editor.\n', 'the file was not written');
    assert.equal(fs.readFileSync(secret, 'utf8'), '# Not drafti.ng\'s\n\nNobody opened this.\n');
    assert.deepEqual(fs.readdirSync(dir).sort(), ['never-opened.md', 'report.md']);

    // Clear Recent ends it: the file is no longer shown, nor looked at.
    await chooseRecent(s.app, 'Clear Recent');
    assert.equal(await s.win.evaluate(function () { return window.electronAPI.showInFolder(); }), false);
    changeOutside(file, '# Quarterly report\n\nChanged once more.\n');
    await regainFocus(s.app);
    await pause(300);
    assert.equal(await hidden(), true, 'a file that left the list is not read');
    assert.deepEqual(await s.win.evaluate(function (p) { return window.electronAPI.activeFile(p); }, file), { known: false });
    assert.deepEqual(await shown(), [file]);
    assert.deepEqual(s.errors, []);
  } finally {
    await s.app.close();
  }
});

// D5 (stream #259; ADR 0058).

function draftsIn(win, file) {
  return win.evaluate(function (wanted) {
    return window.WriteOnApp.getState().docs.filter(function (d) { return d.filePath === wanted; }).map(function (d) { return d.id; });
  }, file);
}

// EL-05: a file that is already a draft is not opened a second time. The draft that has it is
// shown; if the file's words are not the draft's, the writer is asked, and Load brings a draft with
// no changes of its own up to date where it is (D4's open question, the same answer on focus).
test('opening a file that is already a draft goes to that draft; changed on disk, it asks, and Load brings the draft up to date in place (EL-05)', { skip: needsDisplay && 'no display' }, async function () {
  var dir = fs.mkdtempSync(path.join(os.tmpdir(), 'write-on-twice-'));
  var file = writeMarkdown(dir, 'report.md', '# Quarterly report\n\nAs it is on disk.\n');
  var s = await launch();
  try {
    await standInDialogs(s.app, file);
    await menuAction(s.app, 'open-md');
    await waitForDraftFrom(s.win, file);
    await waitForStatus(s.win, /^Saved to report\.md/);
    var mine = (await draftsIn(s.win, file))[0];

    // From another draft, File › Open on the same file: the draft that has it is shown, and there is one.
    await menuAction(s.app, 'new-draft');
    await s.win.waitForFunction(function (id) { return window.WriteOnApp.getDoc().id !== id; }, mine);
    await menuAction(s.app, 'open-md');
    await s.win.waitForFunction(function (id) { return window.WriteOnApp.getDoc().id === id; }, mine);
    await s.win.waitForSelector('.wo-toast:has-text("report.md is already open")');
    assert.deepEqual(await draftsIn(s.win, file), [mine], 'no second draft of the file');
    assert.equal(await s.win.evaluate(function () { return document.getElementById('fileAlert').classList.contains('wo-hidden'); }), true);

    // The file changes while Write_On has the focus, and is opened again: the draft, and a question.
    changeOutside(file, '# Quarterly report\n\nRewritten in another editor.\n');
    await menuAction(s.app, 'open-md');
    await s.win.waitForSelector('#fileAlert:not(.wo-hidden)');
    var said = await fileAlert(s.win);
    assert.equal(said.words, 'report.md is already this draft, and it has changed on disk since. Load brings this draft up to date with it; Keep mine leaves the draft as it is.');
    assert.deepEqual(said.buttons, ['Load', 'Keep mine']);
    assert.equal(said.onScreen, true);
    assert.match(await s.win.textContent('.wo-block[data-type="p"] .wo-editable'), /As it is on disk\./);
    await pressAlertButton(s.win, 'Load');
    await s.win.waitForFunction(function () { return /Rewritten in another editor\./.test(document.querySelector('.wo-block[data-type="p"] .wo-editable').textContent); });
    assert.deepEqual(await draftsIn(s.win, file), [mine], 'the same draft, brought up to date');
    await waitForStatus(s.win, /^Saved to report\.md/);
    // Main read it for the open: coming back to the window says nothing more about that change.
    await regainFocus(s.app);
    await pause(300);
    assert.equal(await s.win.evaluate(function () { return document.getElementById('fileAlert').classList.contains('wo-hidden'); }), true);

    // Noticed on coming back to the window, with no changes of mine: Load is in place there too.
    changeOutside(file, '# Quarterly report\n\nPulled from the repository.\n');
    await regainFocus(s.app);
    await s.win.waitForSelector('#fileAlert:not(.wo-hidden)');
    await pressAlertButton(s.win, 'Load');
    await s.win.waitForFunction(function () { return /Pulled from the repository\./.test(document.querySelector('.wo-block[data-type="p"] .wo-editable').textContent); });
    assert.deepEqual(await draftsIn(s.win, file), [mine]);

    // With words of mine the file doesn't hold, opening it again asks, and Keep mine leaves one draft.
    await typeAtEndOfDraft(s.win, ' Mine, not yet in the file.');
    await waitForStatus(s.win, /report\.md not updated$/);
    await menuAction(s.app, 'open-md');
    await s.win.waitForSelector('#fileAlert:not(.wo-hidden)');
    assert.match((await fileAlert(s.win)).words, /^report\.md is already this draft, and the draft has changes the file doesn't hold\. Load opens the file as a new draft/);
    await pressAlertButton(s.win, 'Keep mine');
    assert.deepEqual(await draftsIn(s.win, file), [mine]);
    assert.match(await s.win.textContent('.wo-block[data-type="p"] .wo-editable'), /Mine, not yet in the file\./);
    assert.deepEqual(s.errors, []);
  } finally {
    await s.app.close();
  }
});

// EL-07: the page saves 180 ms after the last key. Closed sooner than that, the words used to be
// gone at the next start; now the page writes them as it goes.
test('words typed and the window closed at once are there at the next start (EL-07)', { skip: needsDisplay && 'no display' }, async function () {
  var s = await launch();
  var userData = s.userData;
  var closed = new Promise(function (resolve) { s.app.on('close', resolve); });
  try {
    await pause(400); // whatever the start had to save is saved
    await s.win.click('.wo-block[data-type="p"] .wo-editable');
    await s.win.keyboard.press('Control+End');
    // The last keys and the close go to the app together, as Alt+F4 straight after typing does.
    await s.app.evaluate(function (electron) {
      var w = electron.BrowserWindow.getAllWindows()[0];
      ' Lastwords'.split('').forEach(function (ch) { w.webContents.sendInputEvent({ type: 'char', keyCode: ch }); });
      setTimeout(function () { w.close(); }, 60);
    }).catch(function () { /* the app went as it answered */ });
    await closed;
  } finally {
    await s.app.close().catch(function () {});
  }
  s = await launch(userData);
  try {
    assert.match(await s.win.textContent('#editorContainer'), /Lastwords/, 'the last words were saved on the way out');
    assert.deepEqual(s.errors, []);
  } finally {
    await s.app.close();
  }
});

/** The title box against its words, and how much bare bar there is beside it to drag the window by. */
function titleBarFacts(win) {
  return win.evaluate(function () {
    var input = document.getElementById('docTitleInput');
    var box = input.getBoundingClientRect();
    var style = getComputedStyle(input);
    var pen = document.createElement('canvas').getContext('2d');
    pen.font = style.fontWeight + ' ' + style.fontSize + ' ' + style.fontFamily;
    var words = pen.measureText(input.value || input.placeholder).width;
    var right = document.querySelector('.wo-topbar-right').getBoundingClientRect();
    var bare = 0; // px along the bar's middle, from the title to the controls on the right, that are the bar itself
    for (var x = Math.ceil(box.right); x < right.left; x += 1) {
      var hit = document.elementFromPoint(x, box.top + box.height / 2);
      if (hit && !hit.closest('button, input, .wo-menu, .wo-save-wrap')) bare += 1;
    }
    var bar = getComputedStyle(document.querySelector('.wo-topbar'));
    return {
      width: box.width,
      words: words,
      bare: bare,
      beside: Math.floor(right.left) - Math.ceil(box.right), // the whole stretch from the title to the controls on the right
      region: style.getPropertyValue('-webkit-app-region') || style.webkitAppRegion,
      barRegion: bar.getPropertyValue('-webkit-app-region') || bar.webkitAppRegion
    };
  });
}

/** A window with room to spare in its toolbar: at 1280 px the controls fill it whatever the title's width. */
async function widenWindow(s) {
  await s.app.evaluate(function (electron) { electron.BrowserWindow.getAllWindows()[0].setBounds({ x: 0, y: 0, width: 1600, height: 800 }); });
  // The bar has taken the new width too: under Windows' caption buttons its end follows a moment later.
  // It ends before the window's buttons and the 120 px beside them that are always bare (fq-06).
  await s.win.waitForFunction(function () { return document.querySelector('.wo-topbar-right').getBoundingClientRect().right >= 1300; });
}

/**
 * EL-08's two claims, in the machine's own measures (its fonts and screen decide the pixels): the
 * title box is no wider than its words and its padding, and what the title does not need of the bar
 * beside it is the bar itself, which drags: nine-tenths of that stretch or more (the rest is the
 * gaps beside the save status).
 */
function assertTitleAsWideAsItsWords(facts) {
  assert.equal(facts.region, 'no-drag', 'the title is still a box to type in');
  assert.equal(facts.barRegion, 'drag', 'the bar drags the window');
  assert.ok(facts.width <= facts.words + 32, 'the title box is ' + Math.round(facts.width) + ' px for ' + Math.round(facts.words) + ' px of words');
  assert.ok(facts.beside > 0, 'there is bar beside the title: ' + facts.beside + ' px');
  assert.ok(facts.bare >= 0.9 * facts.beside, facts.bare + ' px of the ' + facts.beside + ' px beside the title are bare bar');
}

// EL-08: where the toolbar is the title bar (Windows' look, and the hidden frame), the title box
// was as wide as the free space and, being a text box, did not drag: 70 to 119 px of the bar did.
test('where the toolbar is the title bar, the title is only as wide as its words and the bar beside it is bare to drag by (EL-08)', { skip: needsDisplay && 'no display' }, async function () {
  var s = await launch(null, AS_WINDOWS_11);
  var userData = s.userData;
  try {
    await s.win.waitForFunction(function () { return document.documentElement.classList.contains('wo-titlebar-overlay'); });
    await widenWindow(s);
    await s.win.fill('#docTitleInput', 'Quarterly report');
    var facts = await titleBarFacts(s.win);
    assertTitleAsWideAsItsWords(facts);

    // It grows as the title is typed, to its limit, and shrinks again.
    await s.win.fill('#docTitleInput', 'A much longer title than the one the welcome draft came with, to be typed in full');
    var longer = await titleBarFacts(s.win);
    assert.ok(longer.width > facts.width, 'the box grew with its words');
    assert.ok(longer.width <= 560, 'never past its limit: ' + longer.width);
    await s.win.fill('#docTitleInput', 'Short');
    var shorter = await titleBarFacts(s.win);
    assert.ok(shorter.width < facts.width && shorter.width >= 72, 'short, and still a box to click: ' + shorter.width);
    await s.win.fill('#docTitleInput', '');
    var empty = await titleBarFacts(s.win);
    assert.ok(empty.width >= empty.words, '"Untitled draft" shows whole: ' + empty.width);
    await s.win.fill('#docTitleInput', 'Quarterly report');
    await waitForStatus(s.win, /^Saved/);

    // The hidden frame is the same bar.
    await s.win.evaluate(function () { return window.electronAPI.windowAction('setFramelessWindow', { frameless: true }); });
    await pause(300);
  } finally {
    await s.app.close();
  }
  s = await launch(userData, AS_WINDOWS_11);
  try {
    await s.win.waitForFunction(function () { return document.documentElement.classList.contains('wo-frameless'); });
    await widenWindow(s);
    assert.equal(await s.win.inputValue('#docTitleInput'), 'Quarterly report');
    assertTitleAsWideAsItsWords(await titleBarFacts(s.win));
    assert.deepEqual(s.errors, []);
  } finally {
    await s.app.close();
  }
});

// Slice F4 (stream #259, ADR 0068; FW-06, FW-07): the bar rests while the text is typed in. Where
// the bar is also the window's (the frame hidden), it is still what the window is dragged by, and
// the window's own minimise, maximise and close stay lit and take a press, in focus mode too.
function restingBarFacts(win) {
  return win.evaluate(function () {
    function seen(node) {
      var o = 1;
      for (var n = node; n && n.nodeType === 1; n = n.parentNode) o *= Number(getComputedStyle(n).opacity);
      return Math.round(o * 100) / 100;
    }
    function region(node) {
      var style = getComputedStyle(node);
      return style.getPropertyValue('-webkit-app-region') || style.webkitAppRegion;
    }
    var close = document.getElementById('minWinCloseBtn');
    var box = close.getBoundingClientRect();
    var focus = document.documentElement.getAttribute('data-chrome') === 'minimal';
    return {
      resting: document.documentElement.classList.contains('wo-bar-resting'),
      dragBy: region(focus ? document.querySelector('.wo-frameless-drag') : document.querySelector('.wo-topbar')),
      controls: ['minWinMinBtn', 'minWinMaxBtn', 'minWinCloseBtn'].map(function (id) {
        var b = document.getElementById(id);
        return [seen(b), region(b) === 'drag' ? 'drags' : 'presses', b.checkVisibility()].join(' ');
      }),
      closeTakesAPress: document.elementFromPoint(box.left + box.width / 2, box.top + box.height / 2) === close,
      others: focus ? seen(document.getElementById('minExpandChromeBtn')) : seen(document.getElementById('publishModalBtn'))
    };
  });
}

var WINDOW_CONTROL = '1 presses true'; // at full strength, not part of what drags, on screen

test('with the frame hidden, the resting bar still drags the window and its own controls stay lit and close it, in focus mode too (FW-06, FW-07)', { skip: needsDisplay && 'no display' }, async function () {
  var userData = fs.mkdtempSync(path.join(os.tmpdir(), 'write-on-electron-'));
  fs.writeFileSync(path.join(userData, 'window-prefs.json'), JSON.stringify({ frameless: true }));
  var s = await launch(userData);
  var open = true;
  try {
    await s.win.waitForFunction(function () {
      var c = document.getElementById('minWinControls');
      return document.documentElement.classList.contains('wo-frameless') && c && !c.closest('.wo-hidden');
    });
    // A first launch: the caret is in the page's title line. Two seconds and more of typing, as a writer types.
    await s.win.keyboard.type('The case for the slow walk', { delay: 100 });
    await s.win.waitForFunction(function () {
      return document.documentElement.classList.contains('wo-bar-resting') && getComputedStyle(document.querySelector('.wo-topbar-right > .wo-dropdown-wrap')).opacity === '0';
    });
    var bar = await restingBarFacts(s.win);
    assert.equal(bar.resting, true);
    assert.equal(bar.others, 0, 'the bar\'s own controls have faded');
    assert.equal(bar.dragBy, 'drag', 'the resting bar is still what the window is dragged by');
    assert.deepEqual(bar.controls, [WINDOW_CONTROL, WINDOW_CONTROL, WINDOW_CONTROL], 'the window\'s controls stay lit, and are not drag');
    assert.equal(bar.closeTakesAPress, true);

    // Focus mode: the first key leaves the page alone, the window's controls and its drag strip beside them.
    await s.win.keyboard.press('Control+Shift+M');
    await s.win.waitForSelector('#minimalHud:not(.wo-hidden)');
    assert.equal(await s.win.locator('#toastContainer .wo-toast').count(), 0, 'no notice over the text');
    await s.win.keyboard.type('s');
    await s.win.waitForFunction(function () {
      return document.documentElement.classList.contains('wo-bar-resting') && getComputedStyle(document.getElementById('minExpandChromeBtn')).opacity === '0';
    });
    var focus = await restingBarFacts(s.win);
    assert.equal(focus.others, 0, '"Leave focus" has faded');
    assert.equal(focus.dragBy, 'drag');
    assert.deepEqual(focus.controls, [WINDOW_CONTROL, WINDOW_CONTROL, WINDOW_CONTROL]);
    assert.equal(focus.closeTakesAPress, true);
    assert.deepEqual(s.errors, []);

    // And the control is used while everything else rests: Close closes the window.
    var closed = s.app.waitForEvent('close');
    await s.win.evaluate(function () {
      if (!document.documentElement.classList.contains('wo-bar-resting')) throw new Error('the bar woke before the press');
      document.getElementById('minWinCloseBtn').click();
    }).catch(function (err) { if (/woke before/.test(err.message)) throw err; }); // the window may go before the call answers
    await closed;
    open = false;
  } finally {
    if (open) await s.app.close();
  }
});

// Slice D6 (stream #259, ADR 0060): one set of menus, from the command registry (EL-11), with the
// app's own Undo (EL-10) and no Reload or Developer Tools in the packaged app (EL-13); zoom that
// answers Ctrl+= and says its level (EL-16); the day's goal on the taskbar icon (EE-05).
function ghosted(win) {
  return win.evaluate(function () {
    return window.WriteOnApp.getDoc().blocks.filter(function (b) { return b.ghosted; }).length;
  });
}

test('the menu bar is the command registry\'s: File, Edit, View, Tools, Help, with the page\'s names, keys and ticks; no Reload in the packaged app (EL-11, EL-13)', { skip: needsDisplay && 'no display' }, async function () {
  var s = await launch();
  try {
    await onTheSample(s.win);
    var menus = await menuBar(s.app);
    assert.deepEqual(menus.tops, ['&File', '&Edit', '&View', '&Tools', '&Help'], 'each with an access key');
    var bar = menus.bar;
    function row(top, label) {
      var found = bar[top].filter(function (i) { return i.label === label; })[0];
      assert.ok(found, top + ' › ' + label);
      return found;
    }
    // The names and keys the page's own File menu shows, not a second set.
    var pageFile = await s.win.evaluate(function () {
      return ['menuOpenMd', 'menuSaveMd', 'menuSaveMdAs'].map(function (id) {
        var b = document.getElementById(id);
        return [b.querySelector('span').textContent, b.querySelector('kbd').textContent];
      });
    });
    assert.deepEqual(pageFile, [['Open .md…', 'Ctrl+O'], ['Save', 'Ctrl+S'], ['Save as…', 'Ctrl+Shift+S']]);
    assert.equal(row('File', 'Open .md…').accelerator, 'CmdOrCtrl+O');
    assert.equal(row('File', 'Save').accelerator, 'CmdOrCtrl+S');
    assert.equal(row('File', 'Save as…').accelerator, 'CmdOrCtrl+Shift+S');
    assert.equal(row('File', 'New draft').accelerator, 'CmdOrCtrl+N');
    assert.equal(row('File', 'Settings…').accelerator, 'CmdOrCtrl+,');
    assert.equal(row('File', 'Print…').accelerator, 'CmdOrCtrl+P');
    assert.deepEqual(row('File', 'Export').rows.map(function (i) { return i.label || i; }), [
      'Markdown (.md)', 'Copy as Markdown', 'Word (.docx)', 'LaTeX (.tex)', 'LaTeX, Tufte book (.tex)', 'LaTeX, Tufte handout (.tex)', 'HTML with margin notes (.html)', '-', 'CriticMarkup for review (.md)'
    ]);
    assert.ok(row('File', 'Open Recent').rows, 'Open Recent is still main\'s own');
    assert.equal(row('Edit', 'Redo').accelerator, 'CmdOrCtrl+Y', 'Redo is Ctrl+Y, as the page says');
    assert.equal(row('Edit', 'Undo').role, '', 'Undo is the app\'s, not the browser\'s role');
    assert.equal(row('Edit', 'Find…').accelerator, 'CmdOrCtrl+F');
    assert.equal(row('Edit', 'Replace…').accelerator, 'CmdOrCtrl+H');
    assert.equal(row('Edit', 'Cut').role, 'cut');
    ['Focus mode', 'Outline & reorder', 'Overflow', 'Source', 'Lab', 'Library'].forEach(function (label) { row('View', label); });
    assert.equal(row('View', 'Outline & reorder').raw.indexOf('&&') !== -1, true, 'an ampersand in a name is shown');
    assert.equal(row('Tools', 'Command palette…').accelerator, 'CmdOrCtrl+K');
    assert.deepEqual(bar.Help.map(function (i) { return i.label || i; }), ['Tour of the controls', 'Tutorial draft', 'Shortcuts', '-', 'About drafti.ng']);
    Object.keys(bar).forEach(function (top) {
      bar[top].forEach(function (i) {
        if (i !== '-' && i.label) assert.match(i.raw.replace(/&&/g, ''), /&\S/, top + ' › ' + i.label + ' has an access key');
      });
    });

    // Reload and Developer Tools: there when run from the checkout, never in the packaged app.
    var dev = bar.View.filter(function (i) { return /^(reload|toggledevtools)$/i.test(i.role || ''); }).length;
    assert.equal(dev, menus.packaged ? 0 : 2);
    var state = await s.win.evaluate(function () { return window.electronAPI.windowAction('getWindowState'); });
    assert.equal(state.developer, !menus.packaged);
    assert.equal(await s.win.locator('#ctxReloadBtn, #ctxInspectBtn').count(), 0, 'neither is in the page\'s right-click menu (ED-16)');

    // Ticks: a toggle that is on is ticked, by the toolbar or by the menu.
    assert.deepEqual([row('View', 'Lab').type, row('View', 'Lab').checked], ['checkbox', false]);
    assert.deepEqual([row('View', 'Review').type, row('View', 'Review').checked], ['radio', true]);
    // Overflow and Sources share one panel: each is ticked on its own tab only (stream #293, C1b).
    await chooseMenu(s.app, ['View', 'Sources']);
    await s.win.waitForSelector('#sourcesPanel:not(.wo-hidden)');
    await pause(200);
    bar = (await menuBar(s.app)).bar;
    assert.deepEqual([row('View', 'Sources').checked, row('View', 'Overflow').checked], [true, false]);
    await chooseMenu(s.app, ['View', 'Overflow']);
    await s.win.waitForSelector('#overflowTab[aria-selected="true"]');
    await pause(200);
    bar = (await menuBar(s.app)).bar;
    assert.deepEqual([row('View', 'Sources').checked, row('View', 'Overflow').checked], [false, true]);
    await chooseMenu(s.app, ['View', 'Overflow']);
    await s.win.waitForSelector('#overflowDrawer.wo-hidden', { state: 'attached' });

    await s.win.click('#labToggleBtn');
    await s.win.waitForSelector('#labDrawer:not(.wo-hidden)');
    await pause(200);
    bar = (await menuBar(s.app)).bar;
    assert.equal(row('View', 'Lab').checked, true, 'the Lab open is ticked');
    await chooseMenu(s.app, ['View', 'Lab']);
    await s.win.waitForSelector('#labDrawer.wo-hidden', { state: 'attached' });
    await chooseMenu(s.app, ['View', 'Write']);
    await s.win.waitForFunction(function () { return window.WriteOnApp.getViewMode() === 'write'; });
    await pause(200);
    bar = (await menuBar(s.app)).bar;
    assert.equal(row('View', 'Lab').checked, false);
    assert.equal(row('View', 'Write').checked, true);
    assert.equal(row('View', 'Review').checked, false);

    // What was missing: Find, Settings, Shortcuts.
    await chooseMenu(s.app, ['Edit', 'Find…']);
    await s.win.waitForSelector('#findBar:not(.wo-hidden)');
    await s.win.keyboard.press('Escape');
    await chooseMenu(s.app, ['Help', 'Shortcuts']);
    await s.win.waitForSelector('#settingsPanel-shortcuts:not(.wo-hidden)');
    await s.win.keyboard.press('Escape');
    await s.win.keyboard.press('Control+,');
    await s.win.waitForSelector('#settingsModal:not(.wo-hidden)');
    await s.win.keyboard.press('Escape');

    // The page cannot put anything but its commands in the bar: what is not data of that kind is dropped.
    var kept = await s.win.evaluate(function () {
      return window.electronAPI.setMenu([{ label: 'Evil', role: 'help', items: [{ role: 'toggleDevTools' }, { main: 'shell' }, { id: 'file.open', label: 'Open', click: 'x', keys: 'Mod+O' }] }]);
    });
    assert.equal(kept, true);
    var evil = (await menuBar(s.app)).bar.Evil;
    assert.deepEqual(evil.map(function (i) { return [i.label, i.role, i.accelerator]; }), [['Open', '', 'CmdOrCtrl+O']]);
    assert.equal(await s.win.evaluate(function () { return window.electronAPI.setMenu('nothing'); }), false);
    assert.deepEqual(s.errors, []);
  } finally {
    await s.app.close();
  }
});

test('Edit › Undo and Redo in the menu bar, and in the native right-click menu, run the app\'s own undo (EL-10)', { skip: needsDisplay && 'no display' }, async function () {
  var s = await launch();
  try {
    await onTheSample(s.win);
    await s.win.locator('.wo-block .wo-editable').nth(2).click();
    await s.win.keyboard.press('Control+Shift+G');
    await s.win.waitForFunction(function () { return window.WriteOnApp.getDoc().blocks.some(function (b) { return b.ghosted; }); });

    await chooseMenu(s.app, ['Edit', 'Undo']);
    await s.win.waitForFunction(function () { return !window.WriteOnApp.getDoc().blocks.some(function (b) { return b.ghosted; }); });
    await chooseMenu(s.app, ['Edit', 'Redo']);
    await s.win.waitForFunction(function () { return window.WriteOnApp.getDoc().blocks.some(function (b) { return b.ghosted; }); });
    assert.equal(await ghosted(s.win), 1, 'Redo ghosts it again');

    // The native right-click menu: its template is caught as it is built, and its Undo chosen.
    var native = await s.app.evaluate(async function (electron) {
      var built = null;
      var real = electron.Menu.buildFromTemplate;
      electron.Menu.buildFromTemplate = function (template) {
        built = template;
        return { popup: function () {} };
      };
      await electron.BrowserWindow.getAllWindows()[0].webContents.executeJavaScript('window.electronAPI.showNativeContextMenu({ x: 200, y: 200 })');
      electron.Menu.buildFromTemplate = real;
      built.filter(function (i) { return i.label === 'Undo'; })[0].click();
      return { rows: built.map(function (i) { return i.label || i.role || '-'; }), packaged: electron.app.isPackaged };
    });
    await s.win.waitForFunction(function () { return !window.WriteOnApp.getDoc().blocks.some(function (b) { return b.ghosted; }); });
    assert.deepEqual(native.rows.slice(0, 2), ['Undo', 'Redo']);
    assert.equal(native.rows.indexOf('undo'), -1, 'no browser undo role');
    assert.equal(native.rows.indexOf('reload') !== -1, !native.packaged, 'Reload only outside the packaged app');
    assert.equal(native.rows.indexOf('Inspect Element') !== -1, !native.packaged);
    assert.deepEqual(s.errors, []);
  } finally {
    await s.app.close();
  }
});

test('Ctrl+= zooms in, each change says its level, and the palette has zoom (EL-16); the goal\'s fraction reaches the window\'s progress bar (EE-05)', { skip: needsDisplay && 'no display' }, async function () {
  var s = await launch();
  try {
    function factor() {
      return s.app.evaluate(function (electron) {
        return Math.round(electron.BrowserWindow.getAllWindows()[0].webContents.getZoomFactor() * 100);
      });
    }
    await s.win.locator('.wo-block .wo-editable').nth(1).click();
    await s.win.keyboard.press('Control+=');
    await s.win.waitForFunction(function () { return /Zoom 110 %/.test(document.getElementById('toastContainer').textContent); });
    assert.equal(await factor(), 110, 'Ctrl+= zooms in');
    await s.win.keyboard.press('Control+Shift+=');
    await s.win.waitForFunction(function () { return /Zoom 125 %/.test(document.getElementById('toastContainer').textContent); });
    assert.equal(await factor(), 125, 'and Ctrl+Shift+= as before');
    await s.win.keyboard.press('Control+-');
    await s.win.waitForFunction(function () { return (document.getElementById('toastContainer').textContent.match(/Zoom 110 %/g) || []).length === 2; });
    assert.equal(await factor(), 110);
    await chooseMenu(s.app, ['View', 'Actual size']);
    await s.win.waitForFunction(function () { return /Zoom 100 %/.test(document.getElementById('toastContainer').textContent); });
    assert.equal(await factor(), 100);
    var zoomRows = (await menuBar(s.app)).bar.View.filter(function (i) { return /^(Zoom|Actual)/.test(i.label || ''); });
    assert.deepEqual(zoomRows.map(function (i) { return [i.label, i.accelerator]; }), [['Zoom in', 'CmdOrCtrl+='], ['Zoom out', 'CmdOrCtrl+-'], ['Actual size', 'CmdOrCtrl+0']]);

    await s.win.keyboard.press('Control+k');
    await s.win.fill('#paletteInput', 'zoom');
    var listed = await s.win.locator('#paletteList [role="option"]').allTextContents();
    ['Zoom in', 'Zoom out', 'Actual size'].forEach(function (label) {
      assert.ok(listed.some(function (t) { return t.indexOf(label) !== -1; }), label + ' is in the palette');
    });
    await s.win.keyboard.press('Escape');

    // The goal: what the window's progress bar is set to is recorded in main (Electron has no way to read it back).
    await s.app.evaluate(function (electron) {
      globalThis.woProgress = [];
      electron.BrowserWindow.getAllWindows()[0].setProgressBar = function (value) { globalThis.woProgress.push(value); };
    });
    function progress() { return s.app.evaluate(function () { return globalThis.woProgress.slice(); }); }
    async function progressEnds(value) {
      for (var n = 0; n < 60; n += 1) {
        var all = await progress();
        if (all.length && all[all.length - 1] === value) return all;
        await pause(50);
      }
      assert.fail('the progress bar never reached ' + value + ': ' + JSON.stringify(await progress()));
    }
    await s.win.click('#settingsBtn');
    await s.win.click('#settingsTab-goals');
    await s.win.fill('#settingDailyGoal', '8');
    await s.win.locator('#settingDailyGoal').blur();
    await s.win.locator('#settingGoalBar').check({ force: true });
    await progressEnds(0);
    await s.win.keyboard.press('Escape');
    await typeAtEndOfDraft(s.win, ' Two more');
    await progressEnds(0.25);
    await typeAtEndOfDraft(s.win, ' and then six further words came after');
    var all = await progressEnds(-1);
    all.forEach(function (v) { assert.equal(typeof v, 'number'); });
    assert.equal(await s.win.evaluate(function () { return window.electronAPI.windowAction('goalProgress', { fraction: 'half' }); }), true);
    assert.equal((await progress()).slice(-1)[0], -1, 'what is not a fraction clears the bar');
    assert.deepEqual(s.errors, []);
  } finally {
    await s.app.close();
  }
});

// F5 (stream #259): what Print… sends to paper from the desktop app is the print stylesheet's
// page (src/styles/print.css), here as the PDF Chromium makes of it: every page of the piece, in
// Midnight blue as in a light theme, with nothing of the window around it.
// T1 of stream #309 (ADR 0072). The window loads the page with loadFile and no parameters, and an argument
// on the command line is a file to open (electron/launch.js), so nothing outside can hand the desktop app a
// link's parameters. They are in the fragment (T4): given to its own page, which then loads itself again as any
// page already open does, is the one way they arrive, and they are read as anywhere.
test('with a link\'s parameters in its own address the desktop app offers the sprint, sends the way back to the default browser and stays on the app page; no row has a link to copy (T1)', { skip: needsDisplay && 'no display' }, async function () {
  var s = await launch();
  try {
    var appUrl = s.win.url();
    await s.app.evaluate(function (electron) {
      globalThis.woWentTo = [];
      electron.shell.openExternal = function (url) { globalThis.woWentTo.push(url); return Promise.resolve(); };
    });
    await s.win.evaluate(function () {
      window.location.hash = '#session=90&back=' + encodeURIComponent('https://checkin.example/week');
    });
    await s.win.waitForSelector('#arrivalOffer:not(.wo-hidden)');
    assert.equal(s.win.url(), appUrl, 'the parameters are out of the address');
    assert.equal(await s.win.textContent('#arrivalBackLink'), 'Back to checkin.example');
    assert.equal(await s.win.evaluate(function () { return window.WriteOnApp.getState().sprint; }), null, 'nothing started');
    var copied = await s.win.evaluate(function () { return window.WriteOnApp.copyDraftLink(window.WriteOnApp.getState().activeDocId); });
    assert.equal(copied, false, 'the desktop app has no address to copy');
    await s.win.keyboard.press('Control+K');
    await s.win.keyboard.type('copy link to this');
    assert.equal(await s.win.locator('#paletteList :text("Copy link to this draft")').count(), 0, 'and its palette offers no such command');
    await s.win.keyboard.press('Escape');
    // Last: main refuses the navigation, and the driver then waits on it for good before any later press.
    await s.win.click('#arrivalBackLink', { noWaitAfter: true });
    await s.win.waitForTimeout(500);
    assert.equal(s.win.url(), appUrl, 'the window did not go there');
    assert.equal((await s.app.windows()).length, 1, 'no second window');
    assert.deepEqual(await s.app.evaluate(function () { return globalThis.woWentTo; }), ['https://checkin.example/week'], 'the default browser did');
    assert.deepEqual(s.errors, []);
  } finally {
    await s.app.close();
  }
});

test('the desktop app prints every page of the piece, black on white, whatever theme and view (F5)', { skip: needsDisplay && 'no display' }, async function () {
  var printDraft = require('./helpers/print-draft.js');
  var s = await launch();
  try {
    await printDraft.seed(s.win);
    var pdfText = require('./helpers/pdf-text.js');
    function pdf(size) {
      return s.app.evaluate(function (electron, pageSize) {
        return electron.BrowserWindow.getAllWindows()[0].webContents.printToPDF({ pageSize: pageSize, preferCSSPageSize: false }).then(function (made) {
          return made.toString('base64');
        });
      }, size).then(function (made) { return Buffer.from(made, 'base64'); });
    }
    function pages(size) {
      return pdf(size).then(pdfText.pageCount);
    }
    var a4 = await pdf('A4');
    var light = pdfText.pageCount(a4);
    assert.ok(light >= 4 && light <= 7, 'A4: ' + light + ' pages (1 means the page was cut at the window)');
    // Q3 (OQ-17, OQ-18): printing drew the reference list the piece ends with, and each page has
    // its number: one piece of text more than the same page printed without the number's element.
    assert.deepEqual(await s.win.evaluate(function () {
      return Array.prototype.map.call(document.getElementById('printReferences').children, function (node) { return node.textContent; });
    }), ['References', 'Doe, J. (2019). A Book of Paths. Press.', 'Smith, J., & Jones, B. (2020). Walking and the wandering mind. Journal of Things.']);
    await s.win.evaluate(function () { document.getElementById('pageNumberStyle').media = 'not all'; });
    var unnumbered = pdfText.textsPerPage(await pdf('A4'));
    await s.win.evaluate(function () { document.getElementById('pageNumberStyle').media = 'print'; });
    assert.deepEqual(pdfText.textsPerPage(a4).map(function (count, i) { return count - unnumbered[i]; }), unnumbered.map(function () { return 1; }), 'a number on every page');
    // fq-02: a piece of one page has no number.
    await s.win.evaluate(function () {
      var app = window.WriteOnApp;
      var one = window.WriteOnCore.parseWorkingMarkdown('# One page\n\nA short piece.', { title: 'One page' });
      window.printedBefore = app.getDoc().id;
      app.getState().docs.unshift(one);
      app.switchDraft(one.id);
    });
    var alone = pdfText.textsPerPage(await pdf('A4'));
    await s.win.evaluate(function () { document.getElementById('pageNumberStyle').media = 'not all'; });
    assert.deepEqual(alone, pdfText.textsPerPage(await pdf('A4')), 'one page: nothing at its foot');
    assert.equal(alone.length, 1);
    await s.win.evaluate(function () {
      document.getElementById('pageNumberStyle').media = 'print';
      window.WriteOnApp.switchDraft(window.printedBefore);
    });
    var letter = await pages('Letter');
    assert.ok(letter >= 4 && letter <= 7, 'US Letter: ' + letter + ' pages');
    await s.win.evaluate(function () {
      var select = document.getElementById('settingTheme');
      select.value = 'jason-midnight';
      select.dispatchEvent(new Event('change', { bubbles: true }));
      window.WriteOnApp.setViewMode('review');
      window.WriteOnApp.toggleLabDrawer();
    });
    var midnight = await pages('A4');
    assert.ok(midnight >= 4 && midnight <= 7, 'Midnight blue, Review, the Lab open: ' + midnight + ' pages');
    // What the window's print media draws: the piece in black, on white, and nothing beside it.
    await s.win.emulateMedia({ media: 'print' });
    var paper = await s.win.evaluate(function () {
      var editor = document.getElementById('editorContainer');
      var around = Array.prototype.filter.call(document.body.querySelectorAll('*'), function (node) {
        return node.getClientRects().length > 0 && !editor.contains(node) && !node.contains(editor) && !node.closest('#printReferences');
      }).map(function (node) { return node.id || String(node.className); });
      var text = getComputedStyle(editor.querySelector('.wo-block[data-type="p"] .wo-editable'));
      return { around: around, ink: text.color, size: text.fontSize, paper: getComputedStyle(document.body).backgroundColor };
    });
    assert.deepEqual(paper, { around: [], ink: 'rgb(0, 0, 0)', size: '14.6667px', paper: 'rgb(255, 255, 255)' });
    assert.deepEqual(s.errors, []);
  } finally {
    await s.app.close();
  }
});

test('a draft loads nothing in the desktop app: pictures and pages kept elsewhere are said in words, and the page\'s policy refuses the rest (ADR 0084)', async function (t) {
  if (needsDisplay) return t.skip('needs a display (xvfb-run)');
  var elsewhere = require('./helpers/elsewhere-draft.js');
  var ear = await elsewhere.listener();
  var s = await launch();
  try {
    var said = [];
    var asked = [];
    s.win.on('console', function (msg) { if (msg.type() === 'error') said.push(msg.text()); });
    s.win.on('request', function (req) { if (!/^(data|blob|about):/.test(req.url())) asked.push(req.url().replace(/^.*\/(?=drawing\/)/, '')); });
    await elsewhere.seed(s.win, ear.origin);
    for (var view of ['write', 'edits', 'review', 'skim']) await s.win.evaluate(function (mode) { window.WriteOnApp.setViewMode(mode); }, view);
    await s.win.evaluate(function () { window.WriteOnApp.setViewMode('review'); });
    assert.ok(await s.win.locator('.wo-inline-image-missing').count() > 25);
    await s.app.evaluate(function (electron) { return electron.BrowserWindow.getAllWindows()[0].webContents.printToPDF({}).then(function (made) { return made.length; }); });
    await s.win.evaluate(function () { document.querySelector('.wo-inline-image[data-img-id="drawn"]').click(); document.getElementById('imgEditDrawingBtn').click(); });
    await s.win.waitForSelector('#drawingHost canvas.interactive');
    await s.win.locator('.wo-toast', { hasText: /left out/ }).waitFor({ state: 'visible' });
    await s.win.click('#drawingHost [data-wo-drawing="cancel"]');
    assert.deepEqual(asked, ['drawing/write-on-drawing.js'], 'one file of the app\'s own');
    assert.deepEqual(ear.asked, []);
    assert.deepEqual(said, [], 'nothing was refused, because nothing was asked for');
    await s.win.evaluate(function (origin) {
      document.body.insertAdjacentHTML('beforeend', '<img src="' + origin + '/a.png"><iframe src="' + origin + '/b"></iframe>');
      return new Promise(function (resolve) { setTimeout(resolve, 500); });
    }, ear.origin);
    assert.deepEqual(ear.asked, []);
    assert.equal(said.filter(function (words) { return /Content Security Policy/.test(words); }).length, 2);
    // The page asks for no file, its own included, by either of the ways a page has.
    assert.deepEqual(await s.win.evaluate(async function () {
      var fetched = await fetch(location.href).then(function () { return 'read'; }, function () { return 'refused'; });
      var requested = await new Promise(function (resolve) {
        var req = new XMLHttpRequest();
        req.onload = function () { resolve('read'); };
        req.onerror = function () { resolve('refused'); };
        try { req.open('GET', location.href); req.send(); } catch (_) { resolve('refused'); }
      });
      return [fetched, requested];
    }), ['refused', 'refused']);
    assert.deepEqual(s.errors, []);
  } finally {
    await s.app.close();
    ear.close();
  }
});

// Slice K2 of stream #259 (27 December 2026): the owner's last answers for the desktop app.

/** The middle of `word` in the draft's paragraph. */
function placeOfWord(win, word) {
  return win.evaluate(function (wanted) {
    var walker = document.createTreeWalker(document.querySelector('.wo-block[data-type="p"] .wo-editable'), NodeFilter.SHOW_TEXT);
    var node = walker.nextNode();
    while (node.nodeValue.indexOf(wanted) === -1) node = walker.nextNode();
    var range = document.createRange();
    range.setStart(node, node.nodeValue.indexOf(wanted));
    range.setEnd(node, node.nodeValue.indexOf(wanted) + wanted.length);
    var box = range.getBoundingClientRect();
    return { x: box.left + box.width / 2, y: box.top + box.height / 2 };
  }, word);
}

function spellingRows(win) {
  return win.locator('#ctxSpellSection:not(.wo-hidden) .wo-ctx-spell-suggestion').allTextContents();
}

/**
 * Right-click `word` until the shipped dictionary offers `wanted`. Words typed before it is read, a
 * moment after the start, are checked when the paragraph is next typed in: so type on, as a writer does.
 */
async function suggestionsFor(win, word, wanted) {
  var rows = [];
  for (var i = 0; i < 40 && rows.indexOf(wanted) === -1; i += 1) {
    await win.keyboard.press('Escape');
    if (i) {
      await win.keyboard.press('Control+End');
      await win.keyboard.type('a ');
      await pause(process.platform === 'win32' ? 1000 : 200); // Windows' own speller takes longer (waitForMisspelt)
    }
    var at = await placeOfWord(win, word);
    await win.mouse.click(at.x, at.y, { button: 'right' });
    await win.waitForSelector('#contextMenu:not(.wo-hidden)');
    await pause(250);
    rows = await spellingRows(win);
  }
  return rows;
}

test('a right-click on a misspelt word in the draft offers the shipped dictionary\'s suggestions in the page\'s own menu; one replaces the word, in one Undo, and nothing is fetched (fq-08)', { skip: needsDisplay && 'no display' }, async function () {
  var proxy = await refusingProxy();
  var s = await launch(null, null, [proxy.arg]);
  try {
    await s.win.keyboard.type('Walks');
    await s.win.keyboard.press('Enter');
    await s.win.keyboard.type('Along the towpathh in the light. ');
    // A word the page's own short list of slips doesn't know: only Chromium's dictionary does.
    var rows = await suggestionsFor(s.win, 'towpathh', 'towpath');
    assert.equal(rows[0], 'towpath', rows.join(', '));
    assert.match(await s.win.textContent('#ctxSpellAddDictLabel'), /^Add "towpathh"/);
    // Chromium selects the word it looks up: Esc and a key must not type over it.
    assert.equal(await s.win.evaluate(function () { return String(window.getSelection()); }), '');

    // Shift asks for the native menu: it is about the word pointed at now, not the one before.
    await s.win.keyboard.press('Escape');
    await s.app.evaluate(function (electron) {
      globalThis.__native = [];
      var real = electron.Menu.buildFromTemplate;
      electron.Menu.buildFromTemplate = function (template) {
        globalThis.__native.push(template.map(function (i) { return i.label || i.role || '-'; }));
        electron.Menu.buildFromTemplate = real;
        return { popup: function () {} };
      };
    });
    var right = await placeOfWord(s.win, 'light');
    await s.win.keyboard.down('Shift');
    await s.win.mouse.click(right.x, right.y, { button: 'right' });
    await s.win.keyboard.up('Shift');
    await pause(400);
    var native = await s.app.evaluate(function () { return globalThis.__native; });
    assert.equal(native.length, 1, 'the native menu, once');
    assert.equal(native[0].indexOf('towpath'), -1, native[0].join(', '));

    await s.win.mouse.click(right.x, right.y); // Shift had stretched the selection over both words
    assert.equal((await suggestionsFor(s.win, 'towpathh', 'towpath'))[0], 'towpath');
    await s.win.locator('.wo-ctx-spell-suggestion', { hasText: /^towpath$/ }).click();
    assert.match(await s.win.textContent('.wo-block[data-type="p"] .wo-editable'), /^Along the towpath in the light\./);
    await s.win.keyboard.press('Control+z');
    await s.win.waitForFunction(function () { return /towpathh/.test(document.querySelector('.wo-block[data-type="p"] .wo-editable').textContent); });
    assert.deepEqual(proxy.asked, [], 'nothing was asked of the network');
    assert.deepEqual(s.errors, []);
  } finally {
    await s.app.close();
    proxy.close();
  }
});

var STRIP = 120;

/**
 * The strip beside the window's buttons: what is found at points all along it, and whether each
 * drags; where the buttons start; and any two of the bar's own controls that overlap.
 */
function stripFacts(win) {
  return win.evaluate(function (strip) {
    function region(node) {
      var style = getComputedStyle(node);
      return style.getPropertyValue('-webkit-app-region') || style.webkitAppRegion;
    }
    var overlay = document.documentElement.classList.contains('wo-titlebar-overlay');
    var buttons = overlay ? navigator.windowControlsOverlay.getTitlebarAreaRect().right : document.getElementById('minWinMinBtn').getBoundingClientRect().left;
    var focus = document.documentElement.getAttribute('data-chrome') === 'minimal';
    var row = (focus ? document.querySelector('.wo-frameless-drag') : document.querySelector('.wo-topbar')).getBoundingClientRect();
    var middle = row.top + row.height / 2;
    var bad = [];
    for (var x = buttons - strip + 1; x < buttons; x += 7) {
      [middle - 8, middle, middle + 8].forEach(function (y) {
        var hit = document.elementFromPoint(x, y);
        if (!hit || hit.closest('button, input, a') || region(hit) !== 'drag') bad.push(Math.round(x) + ',' + Math.round(y) + ' ' + (hit && (hit.id || hit.className)));
      });
    }
    var shown = Array.prototype.filter.call(document.querySelectorAll('.wo-topbar button, .wo-topbar input'), function (n) {
      return n.checkVisibility() && !n.closest('.wo-menu, .wo-win-controls') && n.getBoundingClientRect().width > 0;
    }).map(function (n) { return { id: n.id || n.textContent.trim(), box: n.getBoundingClientRect() }; }).sort(function (a, b) { return a.box.left - b.box.left; });
    var crowded = shown.filter(function (c, i) { return i && c.box.left < shown[i - 1].box.right - 0.5; }).map(function (c) { return c.id; });
    var modes = Array.prototype.filter.call(document.querySelectorAll('#viewModeSwitch [role="radio"]'), function (n) {
      var box = n.getBoundingClientRect();
      var hit = box.width && document.elementFromPoint(box.left + box.width / 2, box.top + box.height / 2);
      return Boolean(hit && hit.closest('[role="radio"]') === n);
    }).map(function (n) { return n.getAttribute('data-mode'); });
    return { modes: modes, bad: bad, crowded: crowded, buttons: Math.round(buttons), width: window.innerWidth, title: Math.round(document.getElementById('docTitleInput').getBoundingClientRect().width) };
  }, STRIP);
}

async function setWidth(s, width) {
  await s.app.evaluate(function (electron, w) { electron.BrowserWindow.getAllWindows()[0].setBounds({ x: 0, y: 0, width: w, height: 640 }); }, width);
  await s.win.waitForFunction(function (w) {
    var end = document.querySelector('.wo-topbar-right').getBoundingClientRect().right;
    return Math.abs(window.innerWidth - w) <= 20 && end <= w - 200 && end >= w - 340;
  }, width);
}

function chooseTheme(win, theme) {
  return win.evaluate(function (id) {
    document.getElementById('settingsBtn').click();
    document.querySelector('#settingTheme input[value="' + id + '"]').click();
    document.getElementById('saveSettingsBtn').click();
  }, theme).then(function () { return lookSettled(win); }); // the theme is set a frame late
}

/** Between 1260 and 1459 px what left the bar is in More: the words and their target, and Source. */
async function assertMoreHasTheRest(s) {
  await setWidth(s, 1280);
  await s.win.click('#mobileMoreBtn');
  var rows = await s.win.evaluate(function () {
    return Array.prototype.filter.call(document.querySelectorAll('#mobileActions button'), function (b) { return b.checkVisibility(); }).map(function (b) { return b.textContent.trim(); });
  });
  assert.deepEqual(rows, ['Words & target', 'Source']);
  await s.win.click('#mobileStatsBtn');
  await s.win.waitForSelector('#targetWordsInput', { state: 'visible' });
  var box = await s.win.locator('#statsPopover').boundingBox();
  assert.ok(box.x >= 0 && box.x + box.width <= 1280, 'the count opens in the window ' + JSON.stringify(box));
  await s.win.keyboard.press('Escape');
  await s.win.locator('.wo-editable').first().click();
  await s.win.waitForSelector('#targetWordsInput', { state: 'hidden' });
}

var LARGEST_TEXT = 23;

/** Settings › Appearance › Text size, which the bar's words follow a step at a time. */
function setTextSize(win, size) {
  return win.evaluate(function (px) {
    var range = document.getElementById('settingFontSize');
    range.value = String(px);
    range.dispatchEvent(new Event('input', { bubbles: true }));
    range.dispatchEvent(new Event('change', { bubbles: true }));
    if (Number(range.value) !== px) throw new Error('the text size is ' + range.value);
  }, size);
}

async function assertStripAtEveryWidth(s, how) {
  await onTheSample(s.win); // its counts beside Lab, Overflow and Sources: the fullest bar
  for (var theme of ['light', 'jason-midnight', 'gwilym-light']) {
    await chooseTheme(s.win, theme);
    for (var textSize of [19, LARGEST_TEXT]) {
      await setTextSize(s.win, textSize);
      for (var width of [1700, 1620, 1619, 1536, 1460, 1459, 1440, 1366, 1280, 1260, 1259, 1000, 961, 960, 720]) {
        await setWidth(s, width);
        var facts = await stripFacts(s.win);
        var at = how + ', ' + theme + ', text at ' + textSize + ', ' + width + ' px: ';
        assert.deepEqual(facts.bad, [], at + 'the strip beside the window\'s buttons is bare and drags');
        assert.deepEqual(facts.crowded, [], at + 'no control over another');
        assert.ok(facts.title >= 72, at + 'the title has ' + facts.title + ' px');
        // The way into Review is the last thing the strip may cost: here down to a 1280 px window's page on Windows.
        if (width >= 1260) assert.deepEqual(facts.modes, ['write', 'edits', 'review'], at + 'the view switch is in the bar and takes a press');
      }
    }
    await setTextSize(s.win, 19);
    // Under 961 px the bar scrolls sideways when it must: nothing goes under the strip.
    await s.win.evaluate(function () { document.querySelector('.wo-topbar').scrollLeft = 1000; });
    assert.deepEqual((await stripFacts(s.win)).bad, [], how + ', ' + theme + ', scrolled');
  }
  await chooseTheme(s.win, 'light');
  await assertMoreHasTheRest(s);
}

async function assertStripInFocusMode(s, how) {
  await s.win.keyboard.press('Control+Shift+M');
  await s.win.waitForSelector('#minimalHud:not(.wo-hidden)');
  for (var theme of ['light', 'jason-midnight']) {
    await chooseTheme(s.win, theme);
    for (var width of [1280, 720]) {
      await s.app.evaluate(function (electron, w) { electron.BrowserWindow.getAllWindows()[0].setBounds({ x: 0, y: 0, width: w, height: 640 }); }, width);
      await s.win.waitForFunction(function (w) { return Math.abs(window.innerWidth - w) <= 20; }, width);
      await pause(200);
      assert.deepEqual((await stripFacts(s.win)).bad, [], how + ', focus mode, ' + theme + ' at ' + width + ' px');
      assert.equal(await s.win.evaluate(function () {
        var box = document.getElementById('minExpandChromeBtn').getBoundingClientRect();
        var hit = document.elementFromPoint(box.left + box.width / 2, box.top + box.height / 2);
        return Boolean(hit && hit.closest('#minExpandChromeBtn'));
      }), true, how + ', ' + theme + ' at ' + width + ' px: "Leave focus" takes a press');
    }
  }
}

test('with the frame hidden, 120 px beside the window\'s own buttons are bare to drag by at every width, in focus mode too; the buttons are large and named (fq-06, EL-17)', { skip: needsDisplay && 'no display' }, async function () {
  var userData = fs.mkdtempSync(path.join(os.tmpdir(), 'write-on-electron-'));
  fs.writeFileSync(path.join(userData, 'window-prefs.json'), JSON.stringify({ frameless: true }));
  var s = await launch(userData);
  try {
    await s.win.waitForFunction(function () { return document.documentElement.classList.contains('wo-frameless'); });
    await assertStripAtEveryWidth(s, 'frame hidden');
    var group = s.win.getByRole('group', { name: 'Window controls' });
    for (var name of ['Minimise', 'Maximise', 'Close window']) {
      var box = await group.getByRole('button', { name: name, exact: true }).boundingBox();
      assert.ok(box.width >= 46 && box.height >= 32, name + ' is ' + box.width + ' by ' + box.height);
    }
    // Maximised, by whatever means, the same button is Restore.
    await s.app.evaluate(function (electron) {
      var w = electron.BrowserWindow.getAllWindows()[0];
      w.isMaximized = function () { return Boolean(globalThis.__maximised); }; // the test's display has no window manager to maximise with
      globalThis.__maximised = true;
      w.setBounds({ x: 0, y: 0, width: 1200, height: 700 });
    });
    await group.getByRole('button', { name: 'Restore', exact: true }).waitFor();
    await s.app.evaluate(function (electron) {
      globalThis.__maximised = false;
      electron.BrowserWindow.getAllWindows()[0].setBounds({ x: 0, y: 0, width: 1100, height: 700 });
    });
    await group.getByRole('button', { name: 'Maximise', exact: true }).waitFor();
    await assertStripInFocusMode(s, 'frame hidden');
    // Beside an open panel in a narrow window, the buttons are not under it.
    await s.win.evaluate(function () { window.WriteOnApp.toggleLabDrawer(true); });
    await pause(200);
    for (var theme of ['light', 'jason-midnight']) {
      await chooseTheme(s.win, theme);
      assert.equal(await s.win.evaluate(function () {
        return ['minWinMinBtn', 'minWinMaxBtn', 'minWinCloseBtn'].every(function (id) {
          var b = document.getElementById(id).getBoundingClientRect();
          var hit = document.elementFromPoint(b.left + b.width / 2, b.top + b.height / 2);
          return Boolean(hit && hit.closest('#' + id));
        });
      }), true, theme + ': each takes a press beside the Lab');
    }
    assert.deepEqual(s.errors, []);
  } finally {
    await s.app.close();
  }
});

test('as Windows 11, 120 px beside Windows\' own buttons are bare to drag by at every width, in focus mode too, and an open panel\'s Close is clear of them (fq-06)', { skip: needsDisplay && 'no display' }, async function () {
  var s = await launch(null, AS_WINDOWS_11);
  try {
    await s.win.waitForFunction(function () { return document.documentElement.classList.contains('wo-titlebar-overlay'); });
    await assertStripAtEveryWidth(s, 'as Windows 11');
    await assertStripInFocusMode(s, 'as Windows 11');
    for (var theme of ['light', 'jason-midnight']) {
      await chooseTheme(s.win, theme);
      await s.win.evaluate(function () { window.WriteOnApp.toggleLabDrawer(true); });
      await pause(200);
      var panel = await s.win.evaluate(function () {
        var drawer = document.getElementById('labDrawer').getBoundingClientRect();
        return { close: document.getElementById('closeLabBtn').getBoundingClientRect().top, foot: drawer.bottom, caption: navigator.windowControlsOverlay.getTitlebarAreaRect().bottom, height: window.innerHeight };
      });
      assert.ok(panel.close >= panel.caption, theme + ': the Lab\'s Close is under Windows\' buttons ' + JSON.stringify(panel));
      assert.ok(panel.foot <= panel.height + 1, theme + ': the Lab ends in the window ' + JSON.stringify(panel));
    }
    assert.deepEqual(s.errors, []);
  } finally {
    await s.app.close();
  }
});

test('when the frame is hidden or shown the old window stays until the new one shows, and words typed in it meanwhile are kept (fq-07)', { skip: needsDisplay && 'no display' }, async function () {
  var s = await launch();
  try {
    await s.win.keyboard.type('Slow walks');
    await s.win.keyboard.press('Enter');
    await s.win.keyboard.type('First words.');
    await s.app.evaluate(function (electron) {
      var old = electron.BrowserWindow.getAllWindows()[0];
      globalThis.__swap = [];
      function seen() { return electron.BrowserWindow.getAllWindows().filter(function (w) { return w.isVisible(); }).length; }
      old.on('close', function () { globalThis.__swap.push('old closes, ' + seen() + ' on screen'); });
      electron.app.on('browser-window-created', function (_ev, w) {
        globalThis.__swap.push('new made, ' + seen() + ' on screen');
        // Held back a moment, so there is time to type in the old one: the page asks for its last words while it loads.
        w.once('ready-to-show', function () { globalThis.__swap.push('new ready, ' + seen() + ' on screen'); });
        w.once('show', function () { globalThis.__swap.push('new shown'); });
      });
    });
    var next = s.app.waitForEvent('window');
    await s.win.evaluate(function () { return window.electronAPI.windowAction('setFramelessWindow', { frameless: true }); });
    await s.win.evaluate(function () {
      var p = document.activeElement;
      p.textContent += ' Typed as it changed.';
      p.dispatchEvent(new InputEvent('input', { bubbles: true, inputType: 'insertText' }));
    }).catch(function () { /* the new one was quicker: there was no gap to type in */ });
    var win = await next;
    await win.waitForSelector('.wo-editable');
    for (var i = 0; i < 100; i += 1) {
      var order = await s.app.evaluate(function () { return globalThis.__swap; });
      if (order.length === 5) break;
      await pause(50);
    }
    // (The ready-to-show listener here is added after main's own, which has shown the window by then.)
    assert.deepEqual(order.filter(function (o) { return !/ready/.test(o); }), ['new made, 1 on screen', 'new shown', 'old closes, 2 on screen']);
    await win.waitForFunction(function () { return /First words\./.test(document.getElementById('editorContainer').textContent); });
    await win.waitForFunction(function () { return /Typed as it changed\./.test(document.getElementById('editorContainer').textContent); }, null, { timeout: 5000 });
    assert.equal(await win.evaluate(function () { return window.WriteOnApp.getState().docs.filter(function (d) { return d.title === 'Slow walks'; }).length; }), 1, 'one draft of it');

    // Set back and forth faster than a window is drawn: the last choice stands, in one window.
    await s.app.evaluate(function (electron) {
      var w = electron.BrowserWindow.getAllWindows()[0];
      w.webContents.executeJavaScript('window.electronAPI.windowAction("setFramelessWindow", { frameless: false }); window.electronAPI.windowAction("setFramelessWindow", { frameless: true }); 0');
    });
    await pause(2500);
    var left = await s.app.evaluate(async function (electron) {
      var all = electron.BrowserWindow.getAllWindows();
      return { count: all.length, visible: all[0].isVisible(), state: await all[0].webContents.executeJavaScript('window.electronAPI.windowAction("getWindowState")') };
    });
    assert.deepEqual([left.count, left.visible, left.state.frameless], [1, true, true]);
  } finally {
    await s.app.close();
  }
});

test('the old window closed before the new one shows takes it with it: Write_On ends (fq-07)', { skip: needsDisplay && 'no display' }, async function () {
  var s = await launch();
  var closed = new Promise(function (resolve) { s.app.on('close', function () { resolve(true); }); });
  await s.app.evaluate(function (electron) {
    var old = electron.BrowserWindow.getAllWindows()[0];
    electron.app.on('browser-window-created', function () { setTimeout(function () { old.close(); }, 0); });
    old.webContents.executeJavaScript('window.electronAPI.windowAction("setFramelessWindow", { frameless: true }); 0');
  }).catch(function () { /* it went as it answered */ });
  var ended = await Promise.race([closed, pause(8000)]);
  if (!ended) await s.app.close();
  assert.equal(ended, true, 'no window comes back after the writer closed drafti.ng');
});

test('the page\'s File menu has Open Recent: main\'s own list, opened where the row is; a file chosen there opens and is saved without asking; Settings lists the desktop\'s keys (fq-43)', { skip: needsDisplay && 'no display' }, async function () {
  var dir = fs.mkdtempSync(path.join(os.tmpdir(), 'write-on-recent-'));
  var file = writeMarkdown(dir, 'report.md', '# Quarterly report\n\nAs it is on disk.\n');
  var userData = fs.mkdtempSync(path.join(os.tmpdir(), 'write-on-electron-'));
  fs.writeFileSync(path.join(userData, 'window-prefs.json'), JSON.stringify({ recentFiles: [file] }));
  var s = await launch(userData);
  try {
    await s.app.evaluate(function (electron) {
      electron.BrowserWindow.getAllWindows()[0].webContents.setZoomFactor(1.25);
      var real = electron.Menu.buildFromTemplate;
      electron.Menu.buildFromTemplate = function (template) {
        electron.Menu.buildFromTemplate = real;
        globalThis.__recent = { template: template };
        return { popup: function (at) { globalThis.__recent.at = { x: at.x, y: at.y }; } };
      };
    });
    await pause(200);
    await s.win.click(await s.win.isVisible('#fileMenuBtn') ? '#fileMenuBtn' : '#mobileMoreBtn');
    if (await s.win.isVisible('#mobileFileBtn')) await s.win.click('#mobileFileBtn');
    var row = await s.win.evaluate(function () {
      var box = document.getElementById('menuOpenRecent').getBoundingClientRect();
      return { x: Math.round(box.left * 1.25), y: Math.round(box.top * 1.25) };
    });
    await s.win.click('#menuOpenRecent');
    assert.equal(await s.win.isVisible('#fileMenu'), false, 'the File menu gives way to the list');
    var asked;
    for (var i = 0; i < 50 && !(asked && asked.at); i += 1) {
      await pause(20);
      asked = await s.app.evaluate(function () {
        return globalThis.__recent && { rows: globalThis.__recent.template.map(function (r) { return r.label || '-'; }), at: globalThis.__recent.at };
      });
    }
    assert.deepEqual(asked.rows, ['report.md — ' + dir, '-', 'Clear Recent']);
    assert.deepEqual(asked.at, row, 'where the row was, at this zoom');
    await s.app.evaluate(function () { globalThis.__recent.template[0].click(); });
    await waitForDraftFrom(s.win, file);
    await typeAtEndOfDraft(s.win, ' And more.');
    await s.win.keyboard.press('Control+s');
    await waitForStatus(s.win, /^Saved to report\.md/);
    assert.match(fs.readFileSync(file, 'utf8'), /And more\./, 'written with no dialog');

    await s.win.keyboard.press('Control+,');
    await s.win.click('#settingsTab-shortcuts');
    var keys = await s.win.locator('#shortcutsList li').allTextContents();
    ['New draftCtrl+N', 'Print…Ctrl+P', 'Open settingsCtrl+,', 'Zoom inCtrl+=', 'Zoom outCtrl+-', 'Actual sizeCtrl+0', 'Full screenF11'].forEach(function (wanted) {
      assert.ok(keys.indexOf(wanted) !== -1, wanted + ' is listed');
    });
    assert.deepEqual(s.errors, []);
  } finally {
    await s.app.close();
  }
});
