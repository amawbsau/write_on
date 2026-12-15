'use strict';

// The Lab's Plan section (issue #147, slice TS2), in jsdom: experiment cards (H3) with an
// "untested" count, kept in the draft's own record; an estimate pad (N6) inserted into the draft
// as a fenced block, multiplied through in the Lab; who else reads this (N7), kept in the draft's
// own record, with the readers the draft says nothing to, and the persona reader reading as one
// of them when the author asks and a provider is set up. Nothing shows, and nothing is stored,
// while the draft has the checks off. No journey reaches a real provider or uses a real key.
var test = require('node:test');
var assert = require('node:assert/strict');
var appDom = require('./helpers/app-dom.js');

var DOCS_KEY = 'writeon_docs_v1';
var BRIEF = { audience: 'housing-association', oneThing: 'Retrofit the terraces now' };
var PAD = '```estimate\nHousing associations in Wales: 30 to 40 · NHF list\n× stock surveys a year: 1 to 3 · reports\n' +
  '× share we could win: 5% to 15%\n× fee: £8k to £20k · our fees\n```';

function draft(meta, extra) {
  var texts = [['h1', 'Retrofit proposal'], ['p', 'The programme carries less risk: we survey before we design.'],
    ['p', 'Tenants stay comfortable and their bills drop.']];
  var blocks = texts.map(function (t, i) { return { id: 'b' + i, type: t[0], variants: [t[1]], activeVariant: 0 }; });
  return { id: 'doc-a', title: 'Retrofit proposal', updatedAt: 2, overflow: [], meta: meta, blocks: blocks.concat(extra || []) };
}

function open(meta, extra) {
  var storage = { writeon_docs_v1: JSON.stringify({ activeDocId: 'doc-a', docs: [draft(meta, extra)] }) };
  var dom = appDom.openApp({ storage: storage, beforeParse: appDom.stubBrowserServices });
  var ctx = { dom: dom, win: dom.window, doc: dom.window.document, App: dom.window.WriteOnApp };
  ctx.App.toggleLabDrawer(true);
  return ctx;
}

function byId(ctx, id) {
  return ctx.doc.getElementById(id);
}

function shown(ctx, id) {
  return !byId(ctx, id).classList.contains('wo-hidden');
}

function settle(ms) {
  return new Promise(function (r) { setTimeout(r, ms || 260); });
}

function texts(nodes) {
  return Array.from(nodes, function (n) { return n.textContent.replace(/\s+/g, ' ').trim(); });
}

function type(ctx, field, value) {
  field.focus();
  field.value = value;
  field.dispatchEvent(new ctx.win.Event('input', { bubbles: true }));
}

async function storedMeta(ctx) {
  await settle();
  return JSON.parse(ctx.win.localStorage.getItem(DOCS_KEY)).docs[0].meta;
}

var ON = { clearWriting: true, brief: BRIEF };

test('with the checks off, the Plan section is hidden and nothing of it is stored', async function () {
  var ctx = open({ experiments: [{ id: 'x1', belief: 'Kept from before' }] });
  try {
    assert.equal(shown(ctx, 'labPlan'), false);
    byId(ctx, 'labClearWritingToggle').click();
    assert.equal(shown(ctx, 'labPlan'), true, 'turning the checks on shows it');
    byId(ctx, 'labClearWritingToggle').click();
    assert.equal(shown(ctx, 'labPlan'), false, 'and off hides it again');
  } finally {
    await appDom.closeApp(ctx.dom);
  }
});

test('experiment cards: added, written, counted as untested until they have a result, kept with the draft', async function () {
  var ctx = open(ON);
  try {
    byId(ctx, 'labPlan').open = true;
    assert.equal(shown(ctx, 'labPlanCount'), false, 'no count without cards');
    byId(ctx, 'planAddExperimentBtn').click();
    var card = ctx.doc.querySelector('#planExperimentsList .wo-plan-card');
    assert.ok(card, 'a card is added');
    assert.equal(ctx.doc.activeElement, card.querySelector('[data-field="belief"]'), 'focus goes to its belief');
    type(ctx, card.querySelector('[data-field="belief"]'), 'Architects will pay for an overheating check');
    assert.equal(byId(ctx, 'labPlanCount').textContent, '1 untested');
    assert.deepEqual(texts(card.querySelectorAll('.wo-plan-questions li')), [
      'What’s the smallest test that would tell you?', 'What result would change your mind? Set it before you look.'
    ]);
    assert.equal(ctx.doc.activeElement, card.querySelector('[data-field="belief"]'), 'typing keeps the focus');
    type(ctx, card.querySelector('[data-field="test"]'), 'Offer it to 5 practices');
    type(ctx, card.querySelector('[data-field="decide"]'), 'Fewer than 2 yes: drop it');
    assert.equal(card.querySelectorAll('.wo-plan-questions li').length, 0);
    type(ctx, card.querySelector('[data-field="result"]'), 'Three said yes');
    assert.equal(byId(ctx, 'labPlanCount').textContent, 'All tested');
    var meta = await storedMeta(ctx);
    assert.deepEqual(meta.experiments, [{ id: 'x1', belief: 'Architects will pay for an overheating check', test: 'Offer it to 5 practices',
      measure: '', decide: 'Fewer than 2 yes: drop it', result: 'Three said yes' }]);
    card.querySelector('.wo-plan-remove').click();
    assert.equal(ctx.doc.querySelectorAll('#planExperimentsList .wo-plan-card').length, 0);
    meta = await storedMeta(ctx);
    assert.equal('experiments' in meta, false, 'no cards, no key');
  } finally {
    await appDom.closeApp(ctx.dom);
  }
});

test('stored cards are drawn when the draft opens', async function () {
  var ctx = open(Object.assign({ experiments: [{ id: 'x1', belief: 'B1' }, { id: 'x2', belief: 'B2', result: 'done' }] }, ON));
  try {
    assert.equal(ctx.doc.querySelectorAll('#planExperimentsList .wo-plan-card').length, 2);
    assert.equal(byId(ctx, 'labPlanCount').textContent, '1 untested');
    assert.equal(ctx.doc.querySelector('#planExperimentsList [data-field="belief"]').value, 'B1');
  } finally {
    await appDom.closeApp(ctx.dom);
  }
});

test('an estimate pad is inserted into the draft as text and multiplied through in the Lab', async function () {
  var ctx = open(ON);
  try {
    assert.equal(ctx.doc.querySelectorAll('#planEstimatesList > li').length, 0);
    byId(ctx, 'planAddEstimateBtn').click();
    var code = ctx.App.getDoc().blocks.filter(function (b) { return b.type === 'code'; })[0];
    assert.ok(code, 'a code block is in the draft');
    assert.equal(code.lang, 'estimate');
    assert.match(ctx.win.WriteOnCore.serializeWorkingMarkdown(ctx.App.getDoc()), /```estimate\nPeople who might buy: 30 to 40/);
    assert.equal(ctx.doc.querySelectorAll('#planEstimatesList > li').length, 1);
    assert.match(byId(ctx, 'planEstimatesList').textContent, /= £12k to £360k/);
  } finally {
    await appDom.closeApp(ctx.dom);
  }
});

test('a pad already in the draft shows its range, its widest part and its unsourced parts', async function () {
  var parsed = appDomParse(PAD);
  var ctx = open(ON, parsed);
  try {
    var item = ctx.doc.querySelector('#planEstimatesList > li');
    assert.match(item.textContent, /= £12k to £360k/);
    assert.deepEqual(texts(item.querySelectorAll('.wo-plan-questions li')), [
      'Widest part: share we could win. What would narrow it?', 'Where did this come from: share we could win?'
    ]);
    item.querySelector('button').click();
    var pad = ctx.doc.querySelector('.wo-block[data-block-id="' + parsed[0].id + '"]');
    assert.ok(pad.classList.contains('is-pulse'), 'Show me goes to the pad');
  } finally {
    await appDom.closeApp(ctx.dom);
  }
});

function appDomParse(md) {
  var Core = require('../src/core.js');
  return Core.parseWorkingMarkdown('# T\n\n' + md, { id: 'tmp' }).blocks.filter(function (b) { return b.type === 'code'; });
}

test('who else reads this: rows in the brief kept with the draft, and the Lab lists the readers the draft says nothing to', async function () {
  var ctx = open(ON);
  try {
    assert.match(byId(ctx, 'planReadersNote').textContent, /Name who signs/);
    byId(ctx, 'planReadersBriefBtn').click();
    assert.equal(shown(ctx, 'briefModal'), true, 'the Plan’s button opens the brief');
    var stack = byId(ctx, 'briefReadersRows').closest('.wo-setting-stack');
    assert.equal(stack.classList.contains('wo-hidden'), false, 'shown in the brief');
    var rows = ctx.doc.querySelectorAll('#briefReadersRows .wo-plan-reader');
    assert.deepEqual(texts(ctx.doc.querySelectorAll('#briefReadersRows .wo-plan-role')), ['Signs', 'Pays', 'Uses', 'Can block']);
    assert.equal(ctx.doc.querySelector('label[for="briefReader-signs-who"]').textContent, 'Who else reads this');
    type(ctx, rows[2].querySelector('[data-field="who"]'), 'Tenants');
    type(ctx, rows[2].querySelector('[data-field="cares"]'), 'comfort, bills');
    type(ctx, rows[3].querySelector('[data-field="who"]'), 'Planning officer');
    type(ctx, rows[3].querySelector('[data-field="cares"]'), 'street elevation');
    assert.deepEqual(texts(ctx.doc.querySelectorAll('#planReadersMissed li .wo-plan-missed')),
      ['Nothing in this draft for Can block: Planning officer (street elevation)']);
    assert.match(byId(ctx, 'planReadersNote').textContent, /from the brief/);
    var meta = await storedMeta(ctx);
    assert.deepEqual(meta.readers, [
      { role: 'uses', who: 'Tenants', cares: 'comfort, bills' },
      { role: 'blocks', who: 'Planning officer', cares: 'street elevation' }
    ]);
    assert.equal('readers' in meta.brief, false, 'kept beside the brief, not in it');
  } finally {
    await appDom.closeApp(ctx.dom);
  }
});

test('the Plan’s parts follow the kind of piece (TS1): a marketing piece shows only its readers', async function () {
  var ctx = open(Object.assign({ pieceKind: 'marketing', experiments: [{ id: 'x1', belief: 'B' }] }, ON));
  try {
    assert.equal(shown(ctx, 'labPlan'), true);
    assert.equal(shown(ctx, 'planReaders'), true);
    assert.equal(shown(ctx, 'planExperiments'), false);
    assert.equal(shown(ctx, 'planEstimates'), false);
    assert.equal(shown(ctx, 'labPlanCount'), false, 'no untested count where the cards aren’t shown');
    byId(ctx, 'labBriefBtn').click();
    var kind = byId(ctx, 'briefKind');
    kind.value = 'strategy';
    kind.dispatchEvent(new ctx.win.Event('change', { bubbles: true }));
    assert.equal(shown(ctx, 'planExperiments'), true, 'a strategy shows its experiment cards');
    assert.equal(shown(ctx, 'planEstimates'), true);
    assert.equal(byId(ctx, 'labPlanCount').textContent, '1 untested');
    assert.equal(byId(ctx, 'briefReadersRows').closest('.wo-setting-stack').classList.contains('wo-hidden'), false);
  } finally {
    await appDom.closeApp(ctx.dom);
  }
});

test('the persona reader reads as one of them, only when asked and with a provider', async function () {
  var readers = [{ role: 'blocks', who: 'Planning officer', cares: 'street elevation' }];
  var ctx = open(Object.assign({ readers: readers }, ON));
  try {
    var sent = 0;
    ctx.win.fetch = async function () { sent += 1; return { ok: false, status: 500, text: async function () { return ''; } }; };
    var ask = ctx.doc.querySelector('#planReadersMissed .wo-plan-read-as');
    assert.equal(ask.textContent, 'Read as them');
    await ctx.App.askAiReaderAs(readers[0]);
    assert.equal(sent, 0, 'nothing is sent without a provider');
    assert.match(byId(ctx, 'aiReadersStatus').textContent, /Choose an AI provider/);
    var asked = [];
    var s = ctx.App.getState().settings;
    s.provider = 'openai';
    s.apiKey = 'stand-in-not-a-key';
    s.model = 'gpt-test';
    ctx.win.fetch = async function (url, init) {
      asked.push(JSON.parse(init.body).messages.map(function (m) { return m.content; }).join('\n'));
      var content = JSON.stringify({ saying: 'Nothing here about the street.', comments: [] });
      return { ok: true, status: 200, text: async function () { return JSON.stringify({ choices: [{ message: { content: content } }] }); } };
    };
    await ctx.App.askAiReaderAs(readers[0]);
    assert.equal(asked.length, 1);
    assert.match(asked[0], /reading a draft in Write_On as this reader: Planning officer \(can block; cares about street elevation\)/);
    assert.match(byId(ctx, 'aiReadersTitle').textContent, /Planning officer/);
    assert.match(byId(ctx, 'planReadersStatus').textContent, /Marketing/);
  } finally {
    await appDom.closeApp(ctx.dom);
  }
});

test('the source view keeps the cards and the readers', async function () {
  var meta = Object.assign({ experiments: [{ id: 'x1', belief: 'B1' }], readers: [{ role: 'pays', who: 'Finance', cares: '' }] }, ON);
  var ctx = open(meta);
  try {
    byId(ctx, 'sourceToggleBtn').click();
    byId(ctx, 'sourceToggleBtn').click();
    var m = JSON.parse(JSON.stringify(ctx.App.getDoc().meta)); // out of the page's realm
    assert.deepEqual(m.experiments, [{ id: 'x1', belief: 'B1', test: '', measure: '', decide: '', result: '' }]);
    assert.deepEqual(m.readers, [{ role: 'pays', who: 'Finance', cares: '' }]);
  } finally {
    await appDom.closeApp(ctx.dom);
  }
});
