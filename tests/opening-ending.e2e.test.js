'use strict';

// Point first and a strong end (issue #42, slices CM5 and CM6), in jsdom: with a draft's clear writing
// checks on, a slow start is asked for the point, a vague word for the number or the telling detail and
// a weak last paragraph for the next step, in the Lab. Off, nothing shows.
var test = require('node:test');
var assert = require('node:assert/strict');
var appDom = require('./helpers/app-dom.js');
var byId = appDom.byId;

var ON = { clearWriting: true };

function draft(texts, meta) {
  return {
    id: 'doc-a', title: 'Case study', updatedAt: 2, overflow: [], meta: meta || {},
    blocks: texts.map(function (t, i) { return { id: 'doc-a-b' + i, type: 'p', variants: [t], activeVariant: 0 }; })
  };
}

var SLOW = ['We are delighted to share our latest project. It is warm for a fraction of the bills.', 'Call us to see it.'];
var VAGUE_END = [
  'A Passivhaus retrofit keeps the house warm, and the bills fall significantly.',
  'If you have any questions, don’t hesitate to contact us.'
];

function open(doc) {
  return appDom.open({ drafts: { activeDocId: doc.id, docs: [doc] } });
}

function cards(ctx, lens) {
  if (byId(ctx, 'labDrawer').classList.contains('wo-hidden')) byId(ctx, 'labToggleBtn').click();
  return Array.prototype.slice.call(byId(ctx, 'labFindingsList').querySelectorAll('[data-lens="' + lens + '"]'));
}

test('with the checks on, a slow start is asked for the point, in the Lab', async function () {
  var ctx = open(draft(SLOW, ON));
  var found = cards(ctx, 'point');
  assert.equal(found.length, 1);
  assert.match(found[0].textContent, /“We are delighted”: a slow start\. Could you open with the point instead\?/);
  assert.ok(byId(ctx, 'labLensLegend').querySelector('[data-lens="point"]'), 'the legend names the lens');
  await appDom.closeApp(ctx.dom);
});

test('with the checks off, a slow start, vague words and a weak ending show nothing', async function () {
  var ctx = open(draft([SLOW[0], VAGUE_END[0], VAGUE_END[1]]));
  ['point', 'vague', 'end'].forEach(function (lens) { assert.deepEqual(cards(ctx, lens), [], lens); });
  assert.doesNotMatch(byId(ctx, 'labFindingsList').textContent, /slow start|telling detail|weak ending/);
  await appDom.closeApp(ctx.dom);
});

test('turned on, a vague word and a weak ending are asked', async function () {
  var ctx = open(draft(VAGUE_END, ON));
  var vague = cards(ctx, 'vague');
  assert.equal(vague.length, 1);
  assert.match(vague[0].textContent, /“significantly”: how much, how many, or what exactly\? Give the number or the telling detail\./);
  var end = cards(ctx, 'end');
  assert.equal(end.length, 1);
  assert.match(end[0].textContent, /“any questions”, “don’t hesitate”: a weak ending\. What is the next step for the reader, and when\?/);
  assert.ok(byId(ctx, 'labLensLegend').querySelector('[data-lens="vague"]'));
  assert.ok(byId(ctx, 'labLensLegend').querySelector('[data-lens="end"]'));
  assert.deepEqual(cards(ctx, 'point'), [], 'the opening doesn’t start slowly');
  await appDom.closeApp(ctx.dom);
});
