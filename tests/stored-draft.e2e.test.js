'use strict';

// What the page reads of the stored drafts (stream #188, slice 3, stored-draft), in jsdom on
// the built page: each draft is read once where it enters (Core.storedDraft), so drafts stored
// in older shapes open and switch like any other, and drafts stored today come back as stored.
var test = require('node:test');
var assert = require('node:assert/strict');
var appDom = require('./helpers/app-dom.js');

function block(id, variants, activeVariant) {
  return { id: id, type: 'p', ghosted: false, variants: variants, activeVariant: activeVariant };
}

function storedDocs(ctx) {
  return JSON.parse(ctx.win.localStorage.getItem(appDom.KEYS.docs)).docs;
}

test('drafts stored without meta, or with meta of the wrong kind, open, switch and are stored whole', async function () {
  var ctx = appDom.open({
    drafts: [
      { id: 'old-a', title: 'First', updatedAt: 1000, blocks: [block('b1', ['First words'], 0)] },
      { id: 'old-b', title: 'Second', updatedAt: 900, blocks: [block('b2', ['Second words'], 0)], meta: { targetWords: 'many', historySnapshots: null } },
      { id: 'old-c', title: 'Third', updatedAt: 800, blocks: [block('b3', ['Third words'], 0)], meta: null }
    ]
  });
  await appDom.settle(ctx);
  var state = ctx.App.getState();
  state.docs.forEach(function (doc) {
    assert.equal(typeof doc.meta.targetWords, 'number', doc.id);
    assert.ok(Array.isArray(doc.meta.historySnapshots), doc.id);
    assert.deepEqual(Object.keys(doc.meta.sessionStats), ['drafted', 'ghosted', 'settled'], doc.id);
  });
  assert.match(ctx.doc.getElementById('pageView').textContent, /First words/);
  ctx.App.switchDraft('old-b');
  assert.match(ctx.doc.getElementById('pageView').textContent, /Second words/);
  ctx.App.switchDraft('old-c');
  assert.match(ctx.doc.getElementById('pageView').textContent, /Third words/);
  await appDom.settle(ctx);
  storedDocs(ctx).forEach(function (doc) {
    assert.equal(doc.meta.targetWords, 0, doc.id);
    assert.ok(Array.isArray(doc.meta.historySnapshots), doc.id);
  });
  await appDom.closeApp(ctx.dom);
});

test("a draft stored today that isn't opened is stored again byte for byte", async function () {
  var first = appDom.open();
  await appDom.settle(first);
  var Core = first.Core;
  var other = Core.createDocument({ id: 'kept', title: 'Kept', updatedAt: 500, blocks: [Core.createBlock('p', ['Kept words', 'Other take'], 1)] });
  other.meta.tags = ['x'];
  other.meta.targetWords = 750;
  other.editedAt = 500;
  var welcome = storedDocs(first)[0];
  await appDom.closeApp(first.dom);
  var raw = JSON.stringify(other);
  var ctx = appDom.open({ drafts: [welcome, JSON.parse(raw)] });
  await appDom.settle(ctx);
  ctx.App.getState().docs[0].updatedAt += 1; // an edit to the open draft, so the drafts are saved
  ctx.App.switchDraft(welcome.id);
  await appDom.settle(ctx);
  var stored = storedDocs(ctx).filter(function (d) { return d.id === 'kept'; })[0];
  assert.equal(JSON.stringify(stored), raw);
  await appDom.closeApp(ctx.dom);
});
