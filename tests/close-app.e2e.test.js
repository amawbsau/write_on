'use strict';

// Closing a page under test (tests/helpers/app-dom.js, stream #420). The in-memory database runs on
// Node's timers, which closing the window doesn't stop: a window closed while a save was still at the
// database left the save to go on with no document, and the run failed after its tests had passed
// ("Cannot read properties of undefined (reading 'title')", src/file-ui.js).
var test = require('node:test');
var assert = require('node:assert/strict');
var appDom = require('./helpers/app-dom.js');
var memoryIdb = require('./helpers/memory-idb.js').memoryIdb;

async function open() {
  var idb = memoryIdb();
  var ctx = appDom.open({ beforeParse: function (win) { idb.install(win); } });
  var state = ctx.App.getState();
  await state.recoveryReady;
  await state.snapshotsReady;
  await appDom.settle(ctx);
  return { ctx: ctx, idb: idb, state: state };
}

function type(ctx, words) {
  var editable = ctx.doc.querySelector('#pageView .wo-editable');
  editable.textContent = words;
  editable.dispatchEvent(new ctx.win.InputEvent('input', { bubbles: true, inputType: 'insertText', data: words }));
}

test('a page is closed only once its save has ended, however slow the database', async function () {
  var page = await open();
  page.idb.slow = 200;
  type(page.ctx, 'Written slowly.');
  await appDom.closeApp(page.ctx.dom);
  assert.match(String(page.idb.data.get(appDom.KEYS.docs)), /Written slowly\./);
  assert.equal(page.idb.factory.pending(), 0);
});

test('a database the test is holding back does not keep the page from closing', async function () {
  var page = await open();
  page.idb.hold = true;
  type(page.ctx, 'Held.');
  await appDom.closeApp(page.ctx.dom);
  assert.equal(page.ctx.win.document, undefined);
});
