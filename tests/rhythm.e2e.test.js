'use strict';

// The rhythm view (writing help, item 3, issue #22), in jsdom. Off by default. Turned on under the
// Lab's craft lenses, each paragraph's rail has a bar per sentence by its length, marked for runs
// of short sentences, repeated openers and the longest; the Lab says how many sentences, their
// average and the longest, and asks about each paragraph's repeated openers on one card. It
// follows the draft as it changes, and works whether the draft's clear writing checks are on or off.
var test = require('node:test');
var assert = require('node:assert/strict');
var appDom = require('./helpers/app-dom.js');

var TEXTS = [
  ['h2', 'A walk'],
  ['p', 'I woke early. I made tea. I read the paper. Then the long post came through the door at last, with a parcel.'],
  ['p', '“Stop it now.” She said that. “Stop it now.” She meant it.'],
  ['p', 'Short. Shorter. Shortest.']
];

function draft(id, texts) {
  return {
    id: id, title: id, updatedAt: id === 'doc-a' ? 2 : 1, overflow: [], meta: {},
    blocks: texts.map(function (t, i) { return { id: id + '-b' + i, type: t[0], variants: [t[1]], activeVariant: 0 }; })
  };
}

function open(docs) {
  var storage = { writeon_docs_v1: JSON.stringify({ activeDocId: docs[0].id, docs: docs }) };
  var dom = appDom.openApp({ beforeParse: appDom.stubBrowserServices, storage: storage });
  return { win: dom.window, doc: dom.window.document, App: dom.window.WriteOnApp };
}

function byId(ctx, id) {
  return ctx.doc.getElementById(id);
}

function tick(ctx, id, checked) {
  var box = byId(ctx, id);
  box.checked = checked;
  box.dispatchEvent(new ctx.win.Event('change', { bubbles: true }));
}

function openLab(ctx) {
  if (byId(ctx, 'labDrawer').classList.contains('wo-hidden')) byId(ctx, 'labToggleBtn').click();
}

function rail(ctx, blockId) {
  return ctx.doc.querySelector('.wo-block[data-block-id="' + blockId + '"] .wo-cadence-rail');
}

function bars(ctx, blockId) {
  var r = rail(ctx, blockId);
  return r ? Array.prototype.map.call(r.querySelectorAll('.wo-cadence-bar-row'), function (row) {
    return { len: row.querySelector('.wo-cadence-len').textContent, className: row.querySelector('.wo-cadence-bar').className, title: row.title };
  }) : null;
}

function rhythmCards(ctx) {
  return Array.prototype.slice.call(byId(ctx, 'labFindingsList').querySelectorAll('[data-lens="rhythm"]'));
}

function shown(ctx, id) {
  return !byId(ctx, id).classList.contains('wo-hidden');
}

test('off by default: no rails, no rhythm cards and no rhythm line', function () {
  var ctx = open([draft('doc-a', TEXTS)]);
  openLab(ctx);
  assert.equal(byId(ctx, 'craftCadenceToggle').checked, false);
  assert.equal(ctx.doc.querySelectorAll('.wo-cadence-rail').length, 0);
  assert.deepEqual(rhythmCards(ctx), []);
  assert.equal(shown(ctx, 'rhythmView'), false);
});

test('on: a bar per sentence beside each paragraph, marked for short runs, repeated openers and the longest', function () {
  var ctx = open([draft('doc-a', TEXTS)]);
  openLab(ctx);
  tick(ctx, 'craftCadenceToggle', true);
  assert.match(byId(ctx, 'craftCadenceToggle').parentNode.textContent, /Rhythm/);
  var first = bars(ctx, 'doc-a-b1');
  assert.deepEqual(first.map(function (b) { return b.len; }), ['3w', '3w', '4w', '13w']);
  assert.match(first[0].className, /\bis-short-run\b/);
  assert.match(first[0].className, /\bis-opener\b/);
  assert.match(first[3].className, /\bis-longest\b/);
  assert.doesNotMatch(first[3].className, /is-short-run|is-opener/);
  assert.equal(first[0].title, 'Sentence 1: 3 words, one of a run of short sentences, opens like the sentence next to it');
  assert.equal(rail(ctx, 'doc-a-b1').querySelector('.wo-cadence-bar').style.width, '3px');
  assert.equal(rail(ctx, 'doc-a-b1').querySelectorAll('.wo-cadence-bar')[3].style.width, '13px');
  assert.deepEqual(bars(ctx, 'doc-a-b0'), [], 'a heading has an empty rail, so the text lines up');
  assert.equal(bars(ctx, 'doc-a-b3')[0].title, 'Sentence 1: 1 word, one of a run of short sentences');
});

test('the Lab gives the sentences, their average and the longest, and Show the longest goes to it', function () {
  var ctx = open([draft('doc-a', TEXTS)]);
  openLab(ctx);
  tick(ctx, 'craftCadenceToggle', true);
  assert.equal(shown(ctx, 'rhythmView'), true);
  assert.equal(byId(ctx, 'rhythmSummary').textContent, '11 sentences, 3.5 words on average; the longest is 13 words, in ¶ 1.');
  assert.equal(byId(ctx, 'rhythmView').querySelectorAll('.wo-rhythm-key li').length, 4);
  byId(ctx, 'rhythmLongestBtn').click();
  assert.ok(ctx.doc.querySelector('.wo-block[data-block-id="doc-a-b1"]').classList.contains('is-pulse'), 'the longest sentence’s paragraph is shown');
});

test('repeated openers are one rhythm card a paragraph with Show me; a quoted opener is not asked', function () {
  var ctx = open([draft('doc-a', TEXTS)]);
  openLab(ctx);
  tick(ctx, 'craftCadenceToggle', true);
  var cards = rhythmCards(ctx);
  assert.equal(cards.length, 1);
  assert.match(cards[0].querySelector('.wo-card-text').textContent, /^“I” opens 3 sentences in a row: is the repeat meant\?$/);
  assert.match(cards[0].textContent, /¶ 1/);
  var buttons = Array.prototype.map.call(cards[0].querySelectorAll('button'), function (b) { return b.textContent; });
  assert.deepEqual(buttons, ['Show me', 'Ignore']);
  assert.ok(byId(ctx, 'labLensLegend').querySelector('[data-lens="rhythm"]'), 'the legend names the rhythm lens');
  cards[0].querySelectorAll('button')[1].click();
  assert.deepEqual(rhythmCards(ctx), [], 'Ignore sets it aside');
});

test('the view follows the draft: a change, another draft, and off again', function () {
  var ctx = open([draft('doc-a', TEXTS), draft('doc-b', [['p', 'We went. We came. We saw.']])]);
  openLab(ctx);
  tick(ctx, 'craftCadenceToggle', true);
  var doc = ctx.App.getDoc();
  doc.blocks[1].variants[0] = 'One sentence alone, and long enough to be the longest of all of them here today.';
  ctx.App.switchDraft(doc.id);
  assert.deepEqual(bars(ctx, 'doc-a-b1').map(function (b) { return b.len; }), ['16w']);
  assert.match(byId(ctx, 'rhythmSummary').textContent, /the longest is 16 words, in ¶ 1\.$/);
  assert.deepEqual(rhythmCards(ctx), []);
  ctx.App.switchDraft('doc-b');
  assert.equal(byId(ctx, 'rhythmSummary').textContent, '3 sentences, 2 words on average; the longest is 2 words, in ¶ 1.');
  assert.match(rhythmCards(ctx)[0].textContent, /“We” opens 3 sentences in a row/);
  tick(ctx, 'craftCadenceToggle', false);
  assert.equal(ctx.doc.querySelectorAll('.wo-cadence-rail').length, 0);
  assert.deepEqual(rhythmCards(ctx), []);
  assert.equal(shown(ctx, 'rhythmView'), false);
});

test('with the draft’s clear writing checks on, the rhythm view still works beside their lenses', function () {
  var ctx = open([draft('doc-a', TEXTS)]);
  openLab(ctx);
  tick(ctx, 'labClearWritingToggle', true);
  tick(ctx, 'craftCadenceToggle', true);
  assert.equal(rhythmCards(ctx).length, 1);
  assert.deepEqual(bars(ctx, 'doc-a-b1').map(function (b) { return b.len; }), ['3w', '3w', '4w', '13w']);
  assert.match(byId(ctx, 'rhythmSummary').textContent, /^11 sentences/);
  tick(ctx, 'labClearWritingToggle', false);
  assert.equal(rhythmCards(ctx).length, 1);
});

test('with the Abstraction Thermometer on and the rhythm view off, the rail holds only its pill', function () {
  var ctx = open([draft('doc-a', TEXTS)]);
  tick(ctx, 'craftAbstractToggle', true);
  var r = rail(ctx, 'doc-a-b1');
  assert.ok(r && r.querySelector('.wo-abstract-pill'));
  assert.equal(r.querySelectorAll('.wo-cadence-bar').length, 0);
});
