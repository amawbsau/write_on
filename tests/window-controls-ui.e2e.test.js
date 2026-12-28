'use strict';

// The desktop window's own controls (src/window-controls-ui.js; stream #259, slice K2), in jsdom
// with the bridge stood in for: minimise, maximise and close named for a screen reader, maximise as
// what a press would do now (EL-17); the File menu's Open Recent, which main draws (fq-43); and
// Settings' Shortcuts list with the desktop window's keys. The real app: tests/electron.journey.test.js.
var test = require('node:test');
var assert = require('node:assert/strict');
var appDom = require('./helpers/app-dom.js');

function wait(ms) { return new Promise(function (resolve) { setTimeout(resolve, ms || 20); }); }

/** The app over a bridge: `desk.window` answers getWindowState, `desk.calls` has the rest. */
async function open(desk) {
  desk.calls = [];
  var ctx = appDom.open({
    width: 1400,
    beforeParse: function (win) {
      if (!desk.window) return;
      win.electronAPI = {
        onMenuAction: function () {},
        windowAction: function (action, payload) {
          if (action === 'getWindowState') {
            desk.asked = (desk.asked || 0) + 1;
            return Promise.resolve(desk.silent ? null : desk.window);
          }
          desk.calls.push(payload === undefined ? action : [action, JSON.parse(JSON.stringify(payload))]);
          return Promise.resolve(true);
        }
      };
    }
  });
  await appDom.settle(ctx);
  await wait();
  return ctx;
}

function $(ctx, id) { return ctx.doc.getElementById(id); }
function named(ctx, id) { return [$(ctx, id).getAttribute('aria-label'), $(ctx, id).title]; }
function hidden(ctx, id) { return $(ctx, id).classList.contains('wo-hidden'); }

function noteShown(ctx) { return ctx.win.getComputedStyle($(ctx, 'framelessSettingNote')).display; }

async function resized(ctx) {
  ctx.win.dispatchEvent(new ctx.win.Event('resize'));
  await wait();
}

test('without the frame, minimise, maximise and close are named, and maximise says Restore while the window is maximised (EL-17)', async function () {
  var desk = { window: { frameless: true, isMaximized: true } };
  var ctx = await open(desk);
  assert.equal(hidden(ctx, 'minWinControls'), false);
  assert.equal($(ctx, 'minWinControls').getAttribute('role'), 'group');
  assert.deepEqual(named(ctx, 'minWinMinBtn'), ['Minimise', 'Minimise']);
  assert.deepEqual(named(ctx, 'minWinCloseBtn'), ['Close window', 'Close']);
  assert.deepEqual(named(ctx, 'minWinMaxBtn'), ['Restore', 'Restore'], 'made maximised');
  desk.window.isMaximized = false;
  await resized(ctx);
  assert.deepEqual(named(ctx, 'minWinMaxBtn'), ['Maximise', 'Maximise']);
  assert.equal($(ctx, 'minWinMaxBtn').classList.contains('is-maximised'), false);
  desk.window.isMaximized = true;
  await resized(ctx);
  assert.equal($(ctx, 'minWinMaxBtn').classList.contains('is-maximised'), true, 'and its picture');
  ['minWinMinBtn', 'minWinMaxBtn', 'minWinCloseBtn'].forEach(function (id) {
    assert.equal($(ctx, id).textContent.trim(), '', 'no glyph to be read out');
    $(ctx, id).click();
  });
  assert.deepEqual(desk.calls.filter(function (c) { return typeof c === 'string'; }), ['minimize', 'maximize', 'close']);
  desk.silent = true; // a window on its way out answers nothing
  await resized(ctx);
  assert.equal(named(ctx, 'minWinMaxBtn')[0], 'Maximise');
  await appDom.closeApp(ctx.dom);
});

test('with the frame, the window draws its own buttons and is not asked its state at each resize', async function () {
  var desk = { window: { frameless: false, isMaximized: true } };
  var ctx = await open(desk);
  assert.equal(hidden(ctx, 'minWinControls'), true);
  var asked = desk.asked;
  await resized(ctx);
  assert.equal(desk.asked, asked);
  assert.notEqual(noteShown(ctx), 'none', 'Settings says how the menu is reached without the frame');
  assert.match($(ctx, 'framelessSettingNote').textContent, /Alt brings the menu/);
  await appDom.closeApp(ctx.dom);
});

test('File › Open recent asks the desktop app for its list where the row is, and closes the File menu (fq-43)', async function () {
  var desk = { window: { frameless: false } };
  var ctx = await open(desk);
  assert.equal(hidden(ctx, 'menuOpenRecent'), false);
  assert.equal($(ctx, 'menuOpenRecent').previousElementSibling.id, 'menuOpenMd');
  $(ctx, 'menuOpenRecent').getBoundingClientRect = function () { return { left: 900, top: 96 }; };
  $(ctx, 'fileMenuBtn').getClientRects = function () { return [{}]; };
  $(ctx, 'fileMenuBtn').click();
  $(ctx, 'menuOpenRecent').click();
  assert.deepEqual(desk.calls.filter(Array.isArray).filter(function (c) { return c[0] === 'openRecent'; }), [['openRecent', { x: 900, y: 96 }]]);
  assert.equal(hidden(ctx, 'fileMenu'), true);
  assert.equal(ctx.doc.activeElement.id, 'fileMenuBtn');
  $(ctx, 'fileMenuBtn').getClientRects = function () { return []; }; // a narrow window: File is in More
  $(ctx, 'menuOpenRecent').click();
  assert.equal(ctx.doc.activeElement.id, 'mobileMoreBtn');
  await appDom.closeApp(ctx.dom);
});

function shortcutRows(ctx) {
  $(ctx, 'settingsBtn').click();
  var rows = {};
  ctx.doc.querySelectorAll('#shortcutsList li').forEach(function (li) {
    rows[li.querySelector('span').textContent] = Array.from(li.querySelectorAll('kbd'), function (k) { return k.textContent; }).join(' ');
  });
  return rows;
}

test('Settings\' Shortcuts has Ctrl+N, Ctrl+P, Ctrl+comma, F11 and zoom in the desktop app (fq-43)', async function () {
  var ctx = await open({ window: { frameless: false } });
  var rows = shortcutRows(ctx);
  assert.deepEqual([rows['New draft'], rows['Print…'], rows['Open settings'], rows['Full screen']], ['Ctrl+N', 'Ctrl+P', 'Ctrl+,', 'F11']);
  assert.deepEqual([rows['Zoom in'], rows['Zoom out'], rows['Actual size']], ['Ctrl+=', 'Ctrl+-', 'Ctrl+0']);
  assert.equal(rows.Save, 'Ctrl+S');
  await appDom.closeApp(ctx.dom);
});

test('in a browser there is no Open recent, no window button and no desktop key', async function () {
  var ctx = await open({});
  assert.equal(hidden(ctx, 'menuOpenRecent'), true);
  assert.equal(hidden(ctx, 'minWinControls'), true);
  assert.equal(noteShown(ctx), 'none');
  var rows = shortcutRows(ctx);
  assert.equal(rows['New draft'], undefined);
  assert.equal(rows['Zoom in'], undefined);
  await appDom.closeApp(ctx.dom);
});
