'use strict';

// The December review's fifth slice (stream #259, D5; ADR 0058), the page's side in jsdom: a save
// that is waiting is written at once as the page goes (EL-07). Opening a file twice (EL-05) is in
// tests/browser-save.e2e.test.js.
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
