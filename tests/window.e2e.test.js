'use strict';

// Full screen, the page's side (slice 11 of docs/reviews/2026-12-11-ui-slices.md).
var test = require('node:test');
var assert = require('node:assert/strict');
var appDom = require('./helpers/app-dom.js');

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

test('Full screen is in Tools with F11, in the palette, and in Settings > Appearance', async function () {
  var dom = appDom.open().dom;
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
  var dom = appDom.open({ beforeParse: function (win) { stubFullscreenApi(win, calls); } }).dom;
  var doc = dom.window.document;
  doc.getElementById('menuFullScreen').click();
  doc.getElementById('settingFullScreenBtn').click();
  dom.window.WriteOnApp.runCommand(dom.window.WriteOnCommands.COMMANDS.filter(function (c) { return c.id === 'view.fullScreen'; })[0]);
  assert.deepEqual(calls, ['enter', 'exit', 'enter']);
  assert.equal(shown(doc.getElementById('framelessSettingRow')), false, 'no window frame to hide in a browser');
  await appDom.closeApp(dom);
});

// Slice 13: the Windows look, the page's side.

test('the standalone page offers the device\'s light or dark, as the hosted app does (ADR 0095)', async function () {
  var dom = appDom.open().dom;
  assert.equal(dom.window.document.querySelectorAll('#settingTheme input[value="system"]').length, 1);
  assert.equal(dom.window.document.querySelectorAll('#settingTheme input').length, 5);
  await appDom.closeApp(dom);
});
