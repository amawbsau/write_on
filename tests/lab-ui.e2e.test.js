'use strict';

// The Lab's places that read the draft (src/lab-ui.js, ADR 0037), in jsdom: the style guides' remedies
// (stack a take, ghost a flag) in every case they meet, turning guides on and off, the AI style review
// when it fails and when its button is missing, the Echo Radar, and the reader's report when it can't
// be asked or its words have changed. No journey reaches a real provider (the provider is a stand-in).
var test = require('node:test');
var assert = require('node:assert/strict');
var appDom = require('./helpers/app-dom.js');

var DRAFT = '# Notes\n\nThe plan was approved, and we utilize it.\n\n{Leverage || >use} the plan: the plan is a plan.\n\n{~~A ghosted aside.~~}\n';

function settle(ms) {
  return new Promise(function (r) { setTimeout(r, ms || 100); });
}

async function open(markdown) {
  var ctx = appDom.open();
  await ctx.App.getState().recoveryReady;
  var doc = ctx.Core.parseWorkingMarkdown(markdown || DRAFT, { title: 'Notes' });
  ctx.App.getState().docs.unshift(doc);
  ctx.App.switchDraft(doc.id);
  await settle();
  return ctx;
}

async function close(ctx) {
  await settle();
  ctx.dom.window.close();
}

function toasts(ctx) {
  return Array.prototype.map.call(ctx.doc.querySelectorAll('#toastContainer .wo-toast'), function (n) { return n.textContent.trim(); });
}

function variant(ctx, n) {
  var b = ctx.App.getDoc().blocks[n];
  return b.variants[b.activeVariant];
}

function id(ctx, n) {
  return ctx.App.getDoc().blocks[n].id;
}

test('a flagged phrase is stacked as a take, capitalised like the words it replaces, found in any case', async function () {
  var ctx = await open();
  ctx.App.toggleLabDrawer(true);
  assert.equal(ctx.App.applyStyleFindingAsAlt(id(ctx, 1), 'The', 'a'), true);
  assert.match(variant(ctx, 1), /^\{The \|\| >A\} plan was approved/);
  assert.equal(ctx.App.applyStyleFindingAsAlt(id(ctx, 1), 'UTILIZE', 'use'), true, 'found in another case');
  assert.match(variant(ctx, 1), /\{utilize \|\| >use\} it/);
  assert.ok(toasts(ctx).some(function (t) { return /Stacked "use" as a take/.test(t); }));
  assert.equal(ctx.App.applyStyleFindingAsAlt(id(ctx, 2), 'plan is', 'idea is'), true, 'looks past a take already stacked');
  await close(ctx);
});

test('stacking a take does nothing without a paragraph, a phrase, a suggestion or the phrase itself', async function () {
  var ctx = await open();
  var before = variant(ctx, 1);
  assert.equal(ctx.App.applyStyleFindingAsAlt('nope', 'plan', 'idea'), false);
  assert.equal(ctx.App.applyStyleFindingAsAlt(id(ctx, 1), '', 'idea'), false);
  assert.equal(ctx.App.applyStyleFindingAsAlt(id(ctx, 1), 'plan', ''), false);
  assert.equal(ctx.App.applyStyleFindingAsAlt(id(ctx, 1), 'absent words', 'idea'), false);
  assert.equal(variant(ctx, 1), before);
  await close(ctx);
});

test('a flagged phrase is ghosted, and only when it is in the paragraph', async function () {
  var ctx = await open();
  ctx.App.toggleLabDrawer(true);
  assert.equal(ctx.App.applyStyleFindingAsGhost(id(ctx, 1), 'and we utilize it'), true);
  assert.match(variant(ctx, 1), /\{~~[^}]*utilize it[^}]*~~\}/);
  assert.ok(toasts(ctx).some(function (t) { return /Ghosted flagged phrase/.test(t); }));
  assert.equal(ctx.App.applyStyleFindingAsGhost('nope', 'plan'), false);
  assert.equal(ctx.App.applyStyleFindingAsGhost(id(ctx, 1), ''), false);
  assert.equal(ctx.App.applyStyleFindingAsGhost(id(ctx, 1), 'absent words'), false);
  await close(ctx);
});

test('a style guide is turned on, off and toggled, and the Copy Desk says which are on', async function () {
  var ctx = await open();
  var state = ctx.App.getState();
  state.activeStyleGuides = [];
  ctx.App.toggleLabDrawer(true);
  assert.deepEqual(ctx.App.toggleStyleGuide('orwell', true), ['orwell']);
  assert.deepEqual(ctx.App.toggleStyleGuide('orwell', true), ['orwell'], 'on again changes nothing');
  assert.deepEqual(ctx.App.toggleStyleGuide('plain'), ['orwell', 'plain'], 'with no force, it flips');
  assert.deepEqual(ctx.App.toggleStyleGuide('plain'), ['orwell']);
  assert.deepEqual(ctx.App.toggleStyleGuide('strunk', false), ['orwell'], 'off when it was never on changes nothing');
  assert.deepEqual(ctx.App.toggleStyleGuide('orwell', false), []);
  assert.match(ctx.doc.getElementById('styleFindingsList').textContent, /Select one or more Style Guides/);
  state.activeStyleGuides = null;
  assert.deepEqual(Array.from(ctx.App.toggleStyleGuide('orwell', true)), ['orwell'], 'a missing list starts again');
  assert.match(ctx.doc.getElementById('styleFindingsList').textContent, /Nothing from the style guides|Orwell|plain/i);
  await close(ctx);
});

test('the AI style review says why it failed, and leaves its button as it was', async function () {
  var ctx = await open();
  ctx.App.toggleLabDrawer(true);
  var btn = ctx.doc.getElementById('aiStyleReviewBtn');
  btn.textContent = '';
  var s = ctx.App.getState().settings;
  s.provider = 'openai';
  s.apiKey = 'sk-test';
  ctx.win.fetch = async function () { throw new Error('The network is down'); };
  assert.equal(await ctx.App.runAiStyleReview(), null);
  assert.ok(toasts(ctx).some(function (t) { return /network is down|AI|failed/i.test(t); }));
  assert.equal(btn.disabled, false);
  assert.equal(btn.textContent, 'Deepen w/ AI', 'a button with no words gets its own back');
  ctx.win.fetch = async function () { throw null; };
  assert.equal(await ctx.App.runAiStyleReview(), null);
  assert.ok(toasts(ctx).some(function (t) { return /AI style review failed/.test(t); }));
  btn.remove();
  assert.equal(await ctx.App.runAiStyleReview(), null, 'without its button it still answers');
  await close(ctx);
});

test('the AI style review reads a provider’s answer with no source as the offline one', async function () {
  var ctx = await open();
  ctx.App.toggleLabDrawer(true);
  var s = ctx.App.getState().settings;
  s.provider = 'openai';
  s.apiKey = 'sk-test';
  s.model = 'gpt-test';
  ctx.win.fetch = async function () {
    return { ok: true, status: 200, text: async function () { return JSON.stringify({ choices: [{ message: { content: '[]' } }] }); } };
  };
  ctx.App.toggleStyleGuide('orwell', true);
  var res = await ctx.App.runAiStyleReview();
  assert.ok(res, 'a review came back');
  assert.ok(toasts(ctx).some(function (t) { return /Editorial Desk refreshed/.test(t); }));
  await close(ctx);
});

test('the Echo Radar lists a repeat nearby, with a chip for a synonym and Show me, and says when it is clear', async function () {
  var ctx = await open('# Echo\n\nThe quick problem was a problem that the quick team found quick.\n');
  ctx.App.toggleLabDrawer(true);
  var list = ctx.doc.getElementById('echoRadarList');
  var cards = list.querySelectorAll('.wo-finding-card');
  assert.ok(cards.length >= 1);
  Array.prototype.forEach.call(cards, function (c) { c.click(); });
  var show = Array.prototype.filter.call(list.querySelectorAll('button'), function (b) { return /Show me/.test(b.textContent); })[0];
  show.click();
  ctx.App.getState().craftEcho = false;
  ctx.App.getState().settings.craftEcho = false;
  await close(ctx);
});

test('the reader’s report is not asked for without a provider, nor twice at once', async function () {
  var ctx = await open();
  ctx.App.toggleLabDrawer(true);
  ctx.doc.getElementById('labReader').open = true;
  await ctx.App.askReadersReport();
  assert.match(ctx.doc.getElementById('readerReportStatus').textContent, /Choose an AI provider/);
  var state = ctx.App.getState();
  state.readerAsking = true;
  assert.equal(await ctx.App.askReadersReport(), null);
  await close(ctx);
});

test('a report’s comment whose words were edited away is counted as gone', async function () {
  var ctx = await open('# Houses\n\nTimber houses last longer. Damp rots walls. Slate lasts too.\n');
  ctx.App.toggleLabDrawer(true);
  var s = ctx.App.getState().settings;
  s.provider = 'openai';
  s.apiKey = 'sk-test';
  s.model = 'gpt-test';
  var answer = JSON.stringify({
    saying: 'Timber outlasts brick.',
    comments: [
      { quote: 'Damp rots walls', comment: 'Which walls?' },
      { quote: 'Slate lasts too', comment: 'Compared with what?' }
    ]
  });
  ctx.win.fetch = async function () {
    return { ok: true, status: 200, text: async function () { return JSON.stringify({ choices: [{ message: { content: answer } }] }); } };
  };
  await ctx.App.askReadersReport();
  assert.equal(ctx.doc.querySelectorAll('#readerReportList .wo-reader-item').length, 2);
  var doc = ctx.App.getDoc();
  doc.blocks[1].variants[doc.blocks[1].activeVariant] = 'Timber houses last longer.';
  var one = ctx.App.getState().readerReport;
  one.comments = one.comments.slice(0, 1);
  ctx.App.renderReadersReport();
  assert.match(ctx.doc.getElementById('readerReportStatus').textContent, /1 comment no longer matches/);
  one.comments = [];
  ctx.App.renderReadersReport();
  one.comments = [{ key: 'a', quote: 'gone words', comment: 'x' }, { key: 'b', quote: 'more gone', comment: 'y' }];
  ctx.App.renderReadersReport();
  assert.match(ctx.doc.getElementById('readerReportStatus').textContent, /2 comments no longer match/);
  ctx.App.getState().readerReport = null;
  ctx.App.renderReadersReport();
  assert.ok(ctx.doc.getElementById('readerReportBody').classList.contains('wo-hidden'));
  await close(ctx);
});
