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
