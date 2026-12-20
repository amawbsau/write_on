'use strict';

// Full screen and the hidden window frame, the page's side (slice 11 of
// docs/reviews/2026-12-11-ui-slices.md). The desktop window itself is checked in Electron
// (tests/electron.journey.test.js).
var test = require('node:test');
var assert = require('node:assert/strict');
var appDom = require('./helpers/app-dom.js');

function stubElectron(calls, windowState) {
  return function (win) {
    appDom.stubBrowserServices(win);
    win.electronAPI = {
      windowAction: function (action, payload) {
        calls.push([action, payload]);
        if (action === 'getWindowState') return Promise.resolve(windowState || { frameless: false });
        return Promise.resolve(true);
      },
      onMenuAction: function () {},
      onSpellcheckContext: function () {},
      setSpellcheck: function () {}
    };
  };
}

function stubFullscreenApi(win, calls) {
  win.Element.prototype.requestFullscreen = function () {
    calls.push('enter');
    this.ownerDocument.fullscreenElement = this;
    return Promise.resolve();
  };
  win.Document.prototype.exitFullscreen = function () {
    calls.push('exit');
    this.fullscreenElement = null;
    return Promise.resolve();
  };
}

function shown(node) {
  return Boolean(node) && !node.classList.contains('wo-hidden') && !node.closest('.wo-hidden');
}

function tick() {
  return new Promise(function (r) { setTimeout(r, 0); });
}

test('Full screen is in Tools with F11, in the palette, and in Settings > Appearance', async function () {
  var dom = appDom.openApp({ beforeParse: appDom.stubBrowserServices });
  var doc = dom.window.document;
  var item = doc.getElementById('menuFullScreen');
  assert.equal(item.closest('#toolsMenu').id, 'toolsMenu');
  assert.match(item.textContent, /Full screen/);
  assert.match(item.querySelector('kbd').textContent, /F11/);
  var cmd = dom.window.WriteOnCommands.COMMANDS.filter(function (c) { return c.id === 'view.fullScreen'; })[0];
  assert.equal(cmd.label, 'Full screen');
  var btn = doc.getElementById('settingFullScreenBtn');
  assert.equal(btn.closest('[role="tabpanel"]').id, 'settingsPanel-appearance');
  assert.match(btn.textContent, /Full screen/);
  await appDom.closeApp(dom);
});

test('in the standalone page, Full screen uses the Fullscreen API, in and out', async function () {
  var calls = [];
  var dom = appDom.openApp({ beforeParse: function (win) { appDom.stubBrowserServices(win); stubFullscreenApi(win, calls); } });
  var doc = dom.window.document;
  doc.getElementById('menuFullScreen').click();
  doc.getElementById('settingFullScreenBtn').click();
  dom.window.WriteOnApp.runCommand(dom.window.WriteOnCommands.COMMANDS.filter(function (c) { return c.id === 'view.fullScreen'; })[0]);
  assert.deepEqual(calls, ['enter', 'exit', 'enter']);
  assert.equal(shown(doc.getElementById('framelessSettingRow')), false, 'no window frame to hide in a browser');
  await appDom.closeApp(dom);
});

test('in the desktop app, Full screen asks the window, and focus mode leaves the window alone', async function () {
  var calls = [];
  var dom = appDom.openApp({ beforeParse: stubElectron(calls) });
  var doc = dom.window.document;
  await tick();
  doc.getElementById('menuFullScreen').click();
  doc.getElementById('ctxFullScreenBtn').click();
  dom.window.WriteOnApp.toggleMinimalChrome(true);
  dom.window.WriteOnApp.toggleMinimalChrome(false);
  var actions = calls.map(function (c) { return c[0]; }).filter(function (a) { return a !== 'getWindowState'; });
  assert.deepEqual(actions, ['toggleFullScreen', 'toggleFullScreen']);
  await appDom.closeApp(dom);
});

test('one setting hides the window frame and menu bar, and the window controls stay reachable', async function () {
  var calls = [];
  var dom = appDom.openApp({ beforeParse: stubElectron(calls, { frameless: true }) });
  var doc = dom.window.document;
  await tick();
  var input = doc.getElementById('settingFramelessWindow');
  assert.equal(doc.querySelector('label[for="settingFramelessWindow"]').textContent, 'Hide window frame and menu bar');
  assert.equal(input.closest('[role="tabpanel"]').id, 'settingsPanel-appearance');
  assert.equal(input.checked, true);
  assert.ok(doc.documentElement.classList.contains('wo-frameless'));

  var controls = doc.getElementById('minWinControls');
  assert.ok(shown(controls), 'shown with the toolbar');
  assert.ok(controls.closest('.wo-topbar'), 'at the end of the toolbar');
  dom.window.WriteOnApp.toggleMinimalChrome(true);
  assert.ok(shown(controls), 'shown in focus mode');
  assert.ok(controls.closest('#minimalHud'), 'in focus mode\'s top line');
  dom.window.WriteOnApp.toggleMinimalChrome(false);
  assert.ok(controls.closest('.wo-topbar'));

  calls.length = 0;
  doc.getElementById('minWinMinBtn').click();
  doc.getElementById('minWinMaxBtn').click();
  input.click();
  await tick();
  assert.deepEqual(calls.map(function (c) { return c[0]; }), ['minimize', 'maximize', 'setFramelessWindow']);
  assert.equal(JSON.stringify(calls[2][1]), '{"frameless":false}');
  assert.equal(shown(controls), false, 'gone with the frame back');
  assert.equal(doc.documentElement.classList.contains('wo-frameless'), false);
  await appDom.closeApp(dom);
});

// Slice 13: the Windows look, the page's side.
var WIN11_STATE = { frameless: false, look: { windows: true, titleBarOverlay: true, mica: true }, accent: '#0078d4' };

test('on Windows the toolbar becomes the title bar: the drag region, the system font, translucent over Mica', async function () {
  var calls = [];
  var dom = appDom.openApp({ beforeParse: stubElectron(calls, WIN11_STATE) });
  var html = dom.window.document.documentElement;
  await tick();
  assert.ok(html.classList.contains('wo-look-windows'));
  assert.ok(html.classList.contains('wo-titlebar-overlay'));
  assert.ok(html.classList.contains('wo-mica'));
  assert.equal(html.style.getPropertyValue('--wo-system-accent'), '#0078d4');
  assert.equal(shown(dom.window.document.getElementById('minWinControls')), false, 'Windows draws the caption buttons');
  await appDom.closeApp(dom);
});

test('the caption buttons follow the theme', async function () {
  var calls = [];
  var dom = appDom.openApp({ beforeParse: stubElectron(calls, WIN11_STATE) });
  var doc = dom.window.document;
  await tick();
  var colours = calls.filter(function (c) { return c[0] === 'setTitleBarColors'; }).map(function (c) { return JSON.stringify(c[1]); });
  assert.deepEqual(colours, [JSON.stringify({ color: '#00000000', symbolColor: '#1c1b18' })], 'Warm paper\'s ink, once');
  doc.querySelector('#settingTheme input[value="dark"]').click();
  doc.querySelector('#settingTheme input[value="dark"]').click();
  colours = calls.filter(function (c) { return c[0] === 'setTitleBarColors'; }).map(function (c) { return JSON.stringify(c[1]); });
  assert.equal(colours[colours.length - 1], JSON.stringify({ color: '#00000000', symbolColor: '#ece8e1' }), 'Dark paper\'s ink');
  assert.equal(colours.length, 2, 'sent only when it changes');
  await appDom.closeApp(dom);
});

test('without the overlay (another system, or the frame hidden) the page keeps its own look and asks nothing', async function () {
  var calls = [];
  var dom = appDom.openApp({ beforeParse: stubElectron(calls, { frameless: true, look: { windows: true, titleBarOverlay: false, mica: false }, accent: null }) });
  var html = dom.window.document.documentElement;
  await tick();
  assert.ok(html.classList.contains('wo-look-windows'), 'still the system font');
  assert.equal(html.classList.contains('wo-titlebar-overlay'), false);
  assert.equal(html.classList.contains('wo-mica'), false);
  assert.equal(html.style.getPropertyValue('--wo-system-accent'), '');
  assert.ok(shown(dom.window.document.getElementById('minWinControls')), 'the frameless window\'s own controls');
  assert.equal(calls.filter(function (c) { return c[0] === 'setTitleBarColors'; }).length, 0);
  await appDom.closeApp(dom);
});

/** A system colour scheme the test can change, as prefers-color-scheme would. */
function stubColourScheme(win, scheme) {
  var listeners = [];
  win.matchMedia = function (query) {
    var isDark = /prefers-color-scheme: dark/.test(query);
    return {
      get matches() { return isDark && scheme.dark; },
      media: query,
      addEventListener: function (_t, fn) { if (isDark) listeners.push(fn); },
      removeEventListener: function () {}
    };
  };
  scheme.flip = function (dark) {
    scheme.dark = dark;
    listeners.forEach(function (fn) { fn({ matches: dark }); });
  };
}

test('in the desktop app, the "System" theme follows the system\'s light and dark', async function () {
  var calls = [];
  var scheme = { dark: false };
  var dom = appDom.openApp({ beforeParse: function (win) { stubElectron(calls, WIN11_STATE)(win); stubColourScheme(win, scheme); } });
  var doc = dom.window.document;
  var html = doc.documentElement;
  await tick();
  var system = doc.querySelector('#settingTheme input[value="system"]');
  assert.ok(system, 'offered in the desktop app');
  assert.equal(doc.querySelector('#settingTheme input').value, 'system', 'first');
  system.click();
  assert.equal(dom.window.WriteOnApp.getState().settings.theme, 'system', 'stored as chosen');
  assert.equal(html.getAttribute('data-theme'), 'light');
  assert.equal(system.checked, true);
  scheme.flip(true);
  assert.equal(html.getAttribute('data-theme'), 'dark', 'the system went dark');
  assert.equal(system.checked, true, 'still "System"');
  var last = calls.filter(function (c) { return c[0] === 'setTitleBarColors'; }).pop();
  assert.equal(last[1].symbolColor, '#ece8e1', 'the caption buttons followed');
  scheme.flip(false);
  assert.equal(html.getAttribute('data-theme'), 'light');

  doc.querySelector('#settingTheme input[value="jason-midnight"]').click();
  scheme.flip(true);
  assert.equal(html.getAttribute('data-theme'), 'jason-midnight', 'a chosen theme stays put');
  await appDom.closeApp(dom);
});

test('the standalone page does not offer "System": the web build is unchanged', async function () {
  var dom = appDom.openApp({ beforeParse: appDom.stubBrowserServices });
  assert.equal(dom.window.document.querySelector('#settingTheme input[value="system"]'), null);
  assert.equal(dom.window.document.querySelectorAll('#settingTheme input').length, 5);
  await appDom.closeApp(dom);
});

test('the desktop app\'s own word on the system\'s dark wins over the page\'s media query', async function () {
  var calls = [];
  var told = null;
  var state = Object.assign({}, WIN11_STATE, { systemDark: true });
  var dom = appDom.openApp({
    beforeParse: function (win) {
      stubElectron(calls, state)(win);
      win.electronAPI.onSystemScheme = function (fn) { told = fn; };
    },
    storage: { [appDom.KEYS.settings]: JSON.stringify({ theme: 'system' }) }
  });
  var html = dom.window.document.documentElement;
  await tick();
  assert.equal(html.getAttribute('data-theme'), 'dark', 'dark from the start');
  told({ dark: false });
  assert.equal(html.getAttribute('data-theme'), 'light', 'light when the system says so');
  await appDom.closeApp(dom);
});
