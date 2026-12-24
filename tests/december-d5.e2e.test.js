'use strict';

// The December review's fifth desktop slice (stream #259, D5; ADR 0058), the page's side in jsdom:
// a save that is waiting is written at once as the page goes (EL-07), and in the desktop app Esc
// leaves full screen only when the page had no use for it (EL-09). Opening a file twice (EL-05) is
// in tests/file-ui.e2e.test.js; the window itself is in tests/electron.journey.test.js.
var test = require('node:test');
var assert = require('node:assert/strict');
var appDom = require('./helpers/app-dom.js');

var DOCS_KEY = 'writeon_docs_v1';

function wait(ms) { return new Promise(function (resolve) { setTimeout(resolve, ms); }); }

function typeMore(ctx, text) {
  var p = ctx.doc.querySelector('.wo-block[data-type="p"] .wo-editable');
  p.textContent = p.textContent + text;
  p.dispatchEvent(new ctx.win.InputEvent('input', { bubbles: true, inputType: 'insertText' }));
}

function stored(ctx) { return ctx.win.localStorage.getItem(DOCS_KEY) || ''; }

['pagehide', 'beforeunload'].forEach(function (leaving) {
  test('words typed just before the page goes are written at once on ' + leaving + ', not 180 ms later (EL-07)', async function () {
    var ctx = appDom.open();
    await appDom.settle(ctx);
    typeMore(ctx, ' The last words before closing.');
    assert.doesNotMatch(stored(ctx), /The last words before closing\./, 'the save is still waiting');
    ctx.win.dispatchEvent(new ctx.win.Event(leaving));
    assert.match(stored(ctx), /The last words before closing\./, 'written in the same turn: localStorage is synchronous');
    await appDom.closeApp(ctx.dom);
  });
});

test('with no save waiting, leaving writes nothing again; a save that has run is not waiting (EL-07)', async function () {
  var ctx = appDom.open();
  await appDom.settle(ctx);
  var writes = 0;
  var setItem = ctx.win.Storage.prototype.setItem;
  ctx.win.Storage.prototype.setItem = function (key) {
    if (key === DOCS_KEY) writes += 1;
    return setItem.apply(this, arguments);
  };
  ctx.win.dispatchEvent(new ctx.win.Event('pagehide'));
  assert.equal(writes, 0);

  typeMore(ctx, ' Saved in its own time.');
  await wait(260);
  assert.equal(writes, 1);
  ctx.win.dispatchEvent(new ctx.win.Event('beforeunload'));
  ctx.win.dispatchEvent(new ctx.win.Event('pagehide'));
  assert.equal(writes, 1, 'nothing was waiting');

  // Both events of one leaving write once.
  typeMore(ctx, ' And again.');
  ctx.win.dispatchEvent(new ctx.win.Event('beforeunload'));
  ctx.win.dispatchEvent(new ctx.win.Event('pagehide'));
  assert.equal(writes, 2);
  await appDom.closeApp(ctx.dom);
});

/* ---- Esc in full screen (EL-09) ---- */

function openDesktop(calls) {
  return appDom.open({
    beforeParse: function (win) {
      appDom.stubBrowserServices(win);
      win.electronAPI = {
        windowAction: function (action) {
          calls.push(action);
          return Promise.resolve(action === 'getWindowState' ? { frameless: false, isFullScreen: true } : true);
        },
        onMenuAction: function () {},
        onSpellcheckContext: function () {},
        setSpellcheck: function () {}
      };
    }
  });
}

async function pressEscape(ctx, target) {
  (target || ctx.doc.activeElement || ctx.doc.body).dispatchEvent(new ctx.win.KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
  await wait(20);
}

function leaves(calls) { return calls.filter(function (a) { return a === 'leaveFullScreen'; }).length; }

test('Esc with nothing open asks the window to leave full screen (EL-09)', async function () {
  var calls = [];
  var ctx = openDesktop(calls);
  await appDom.settle(ctx);
  ctx.doc.querySelector('.wo-block[data-type="p"] .wo-editable').focus();
  await pressEscape(ctx);
  assert.equal(leaves(calls), 1);
  assert.equal(calls.indexOf('toggleFullScreen'), -1, 'never a toggle: a window not in full screen is left as it is');
  await appDom.closeApp(ctx.dom);
});

test('Esc that closes something stays in full screen; the next Esc, with nothing open, leaves (EL-09)', async function () {
  var calls = [];
  var ctx = openDesktop(calls);
  await appDom.settle(ctx);
  var doc = ctx.doc;
  var open = {
    'the palette': function () { doc.dispatchEvent(new ctx.win.KeyboardEvent('keydown', { key: 'k', ctrlKey: true, bubbles: true, cancelable: true })); return doc.getElementById('commandPalette'); },
    'a menu': function () { doc.getElementById('toolsMenuBtn').click(); return doc.getElementById('toolsMenu'); },
    'Settings': function () { doc.getElementById('settingsBtn').click(); return doc.getElementById('settingsModal'); },
    'Find': function () { doc.getElementById('menuFind').click(); return doc.getElementById('findBar'); }
  };
  for (var name of Object.keys(open)) {
    var thing = open[name]();
    await wait(20);
    assert.equal(thing.classList.contains('wo-hidden'), false, name + ' is open');
    await pressEscape(ctx);
    assert.equal(thing.classList.contains('wo-hidden'), true, name + ' closed');
    assert.equal(leaves(calls), 0, 'Esc closed ' + name + ': the window stays in full screen');
  }
  await pressEscape(ctx);
  assert.equal(leaves(calls), 1, 'nothing was open');
  await appDom.closeApp(ctx.dom);
});

test('Esc that leaves focus mode was used: the window stays in full screen, and the next Esc leaves it (EL-09)', async function () {
  var calls = [];
  var ctx = openDesktop(calls);
  await appDom.settle(ctx);
  ctx.doc.getElementById('chromeToggleBtn').click();
  await wait(20);
  assert.equal(ctx.App.getState().settings.chrome, 'minimal');
  await pressEscape(ctx);
  assert.notEqual(ctx.App.getState().settings.chrome, 'minimal', 'Esc left focus mode');
  assert.equal(leaves(calls), 0);
  await pressEscape(ctx);
  assert.equal(leaves(calls), 1);
  await appDom.closeApp(ctx.dom);
});

test('Esc while a dialog stays open is the dialog\'s, and Esc that only moves the focus was used (EL-09)', async function () {
  var calls = [];
  var ctx = openDesktop(calls);
  await appDom.settle(ctx);
  var doc = ctx.doc;
  // A dialog that does nothing with Esc is still open: the key was not for the window.
  var dialog = doc.createElement('div');
  dialog.setAttribute('role', 'dialog');
  doc.body.appendChild(dialog);
  await wait(20);
  await pressEscape(ctx);
  assert.equal(leaves(calls), 0);
  dialog.remove();
  await wait(20);

  // A handler that moves the focus on Esc used it.
  var a = doc.getElementById('docTitleInput');
  var mover = function (ev) { if (ev.key === 'Escape') doc.querySelector('.wo-editable').focus(); };
  a.addEventListener('keydown', mover);
  a.focus();
  await pressEscape(ctx, a);
  assert.equal(leaves(calls), 0);
  a.removeEventListener('keydown', mover);

  // Any other key is not Esc.
  doc.body.dispatchEvent(new ctx.win.KeyboardEvent('keydown', { key: 'a', bubbles: true }));
  await wait(20);
  assert.equal(leaves(calls), 0);
  await pressEscape(ctx);
  assert.equal(leaves(calls), 1);
  await appDom.closeApp(ctx.dom);
});

test('in a browser Esc asks nothing of a window: there is none to ask (EL-09)', async function () {
  var ctx = appDom.open();
  await appDom.settle(ctx);
  await pressEscape(ctx);
  assert.equal(ctx.win.electronAPI, undefined);
  await appDom.closeApp(ctx.dom);
});
