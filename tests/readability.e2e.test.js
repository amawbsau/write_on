'use strict';

// The readability gauge (writing help, item 5, issue #22), in jsdom. The word-count popover gives
// the draft's reading ease, grade and average sentence, headings left out, and names its three
// hardest paragraphs; choosing one closes the popover and shows that paragraph. It follows the
// draft as it changes, and says so when there is nothing to measure.
var test = require('node:test');
var assert = require('node:assert/strict');
var appDom = require('./helpers/app-dom.js');

var EASY = 'The dog ran to the shop. It got a bun. Then it went home to bed.';
var HARD = 'Notwithstanding considerable organisational complexity, the administration’s comprehensive ' +
  'reconsideration of interdepartmental responsibilities necessitated substantial institutional realignment.';
var MIDDLE = 'Our committee considered several proposals before deciding which recommendation deserved further investigation and funding.';
var HARDER = 'Epistemological indeterminacy, characteristically unacknowledged, systematically undermines ' +
  'contemporaneous interdisciplinary methodological generalisations.';

var TEXTS = [
  ['h2', 'Institutional considerations notwithstanding'],
  ['p', EASY],
  ['p', HARD],
  ['p', MIDDLE],
  ['p', HARDER],
  ['p', EASY]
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

function shown(ctx, id) {
  return !byId(ctx, id).classList.contains('wo-hidden');
}

function openStats(ctx) {
  byId(ctx, 'statsPillBtn').click();
  assert.equal(shown(ctx, 'statsPopover'), true);
}

function hardest(ctx) {
  return Array.prototype.map.call(byId(ctx, 'readabilityHardest').querySelectorAll('button'), function (b) { return b.textContent; });
}

test('the word-count popover gives reading ease, grade and the average sentence, headings left out', function () {
  var ctx = open([draft('doc-a', TEXTS)]);
  openStats(ctx);
  var R = ctx.win.WriteOnReadability;
  var report = R.measure(TEXTS.slice(1).map(function (t, i) { return { id: 'x' + i, text: t[1] }; }));
  assert.equal(shown(ctx, 'readabilityScores'), true);
  assert.equal(shown(ctx, 'readabilityEmpty'), false);
  assert.equal(byId(ctx, 'readEase').textContent, String(report.ease));
  assert.equal(byId(ctx, 'readEaseBand').textContent, 'Reading ease: ' + R.band(report.ease));
  assert.equal(byId(ctx, 'readGrade').textContent, String(report.grade));
  assert.equal(byId(ctx, 'readAverage').textContent, String(report.average));
  assert.match(byId(ctx, 'readAverage').parentNode.title, /headings left out/);
});

test('the three hardest paragraphs, hardest first, by their number on the page', function () {
  var ctx = open([draft('doc-a', TEXTS)]);
  openStats(ctx);
  var labels = hardest(ctx);
  assert.equal(labels.length, 3);
  assert.match(labels[0], /^¶ 5: grade [\d.]+, (very hard|hard)$/);
  assert.match(labels[1], /^¶ 3: grade /);
  assert.match(labels[2], /^¶ 4: grade /);
  assert.equal(shown(ctx, 'readabilityHardestTitle'), true);
});

test('choosing a hard paragraph closes the popover, shows that paragraph and puts the caret in it', function () {
  var ctx = open([draft('doc-a', TEXTS)]);
  openStats(ctx);
  byId(ctx, 'readabilityHardest').querySelector('button').click();
  assert.equal(shown(ctx, 'statsPopover'), false);
  var block = ctx.doc.querySelector('.wo-block[data-block-id="doc-a-b4"]');
  assert.ok(block.classList.contains('is-pulse'), 'the hardest paragraph is shown');
  assert.equal(ctx.doc.activeElement, block.querySelector('.wo-editable'), 'and the caret is in it');
});

test('the gauge follows the draft: a change and another draft', function () {
  var ctx = open([draft('doc-a', TEXTS), draft('doc-b', [['p', EASY]])]);
  openStats(ctx);
  var before = byId(ctx, 'readGrade').textContent;
  var doc = ctx.App.getDoc();
  doc.blocks.splice(2, 3);
  ctx.App.switchDraft(doc.id);
  assert.notEqual(byId(ctx, 'readGrade').textContent, before);
  assert.equal(hardest(ctx).length, 2);
  ctx.App.switchDraft('doc-b');
  assert.equal(byId(ctx, 'readAverage').textContent, '5.3');
  assert.deepEqual(hardest(ctx), ['¶ 1: grade 0, very easy']);
});

test('with nothing to measure, the gauge says so and names no paragraph', function () {
  var ctx = open([draft('doc-a', [['h2', 'Only a heading'], ['p', '']])]);
  openStats(ctx);
  assert.equal(shown(ctx, 'readabilityEmpty'), true);
  assert.equal(shown(ctx, 'readabilityScores'), false);
  assert.equal(shown(ctx, 'readabilityHardestTitle'), false);
  assert.deepEqual(hardest(ctx), []);
});
