'use strict';

// The problem log and positioning card (issue #147, slice TS3; docs/adr/0021), in jsdom. Two more
// tabs in the idea tools, for every draft: the problem log is fed from customer words and phrases
// recurring in pasted notes when the author logs one (the notes are never kept), shown ranked by how
// often × how painful × fit, with "Heard again"; the positioning card is kept as a setting, a new
// brief starts from it (blank fields only), and a marketing draft with the checks on is asked about
// a word the card avoids, a strategy is not. Signed in on the hosted app, both sync with the
// account with the shelves; signed out, nothing is sent. With the checks off, none of it shows.
var test = require('node:test');
var assert = require('node:assert/strict');
var appDom = require('./helpers/app-dom.js');
var fakeServer = require('./helpers/fake-drafts-server.js').fakeServer;

var WRITER = { id: 'u1', name: 'Writer', admin: false };
var SETTINGS_KEY = 'writeon_settings_v1';

var ROWS = [
  ['h1', 'Warm homes'],
  ['p', 'Our eco retrofit keeps the back bedroom warm all winter, measured room by room in forty homes.'],
  ['p', 'Book a survey this month.']
];

var CARD = [
  { kind: 'who', text: 'self-builders' }, { kind: 'problem', text: 'bills they can’t predict' },
  { kind: 'different', text: 'measured, not modelled' }, { kind: 'proof', text: '40 homes tested' },
  { kind: 'use', text: 'measured' }, { kind: 'avoid', text: 'eco' }
];

function draft(meta) {
  return {
    id: 'doc-a', title: 'Warm homes', updatedAt: 2, overflow: [], meta: meta,
    blocks: ROWS.map(function (t, i) { return { id: 'b' + i, type: t[0], variants: [t[1]], activeVariant: 0 }; })
  };
}

function open(meta, settings, server) {
  var storage = { writeon_docs_v1: JSON.stringify({ activeDocId: 'doc-a', docs: [draft(meta)] }) };
  if (settings) storage[SETTINGS_KEY] = JSON.stringify(settings);
  var dom = appDom.openApp({
    url: 'http://localhost/',
    storage: storage,
    beforeParse: function (win) {
      appDom.stubBrowserServices(win);
      if (server) win.fetch = server.fetch;
    }
  });
  var ctx = { dom: dom, win: dom.window, doc: dom.window.document, App: dom.window.WriteOnApp };
  ctx.App.toggleLabDrawer(true);
  return ctx;
}

function byId(ctx, id) {
  return ctx.doc.getElementById(id);
}

function shown(node) {
  return !node.classList.contains('wo-hidden');
}

function type(ctx, id, value) {
  var field = byId(ctx, id);
  field.value = value;
  field.dispatchEvent(new ctx.win.Event(field.tagName === 'SELECT' ? 'change' : 'input', { bubbles: true }));
}

function submit(ctx, id) {
  byId(ctx, id).dispatchEvent(new ctx.win.Event('submit', { bubbles: true, cancelable: true }));
}

function tab(ctx, name) {
  byId(ctx, 'labIdeasBtn').click();
  ctx.doc.querySelector('[data-ideas-tab="' + name + '"]').click();
}

function texts(ctx, id, cls) {
  return Array.from(byId(ctx, id).querySelectorAll(cls || '.wo-shelf-text'), function (n) { return n.textContent; });
}

function button(ctx, id, label) {
  return Array.from(byId(ctx, id).querySelectorAll('button')).filter(function (b) { return b.textContent === label; });
}

function settings(ctx) {
  return JSON.parse(JSON.stringify(ctx.App.getState().settings));
}

function lensTexts(ctx, lens) {
  return Array.from(byId(ctx, 'labFindingsList').querySelectorAll('[data-lens="' + lens + '"]'), function (c) {
    return c.querySelector('.wo-card-text').textContent;
  });
}

function settle(ms) {
  return new Promise(function (r) { setTimeout(r, ms || 20); });
}

var ON = { clearWriting: true, pieceKind: 'marketing' };

test('the problem log: customer words and recurring phrases offered, logged by choice, ranked, heard again; notes never kept', async function () {
  var ctx = open(ON, { customerWords: ['overheating in the loft room'] });
  try {
    tab(ctx, 'problems');
    assert.equal(shown(byId(ctx, 'ideasProblems')), true);
    assert.equal(shown(byId(ctx, 'problemsEmpty')), true);
    assert.deepEqual(texts(ctx, 'problemsOffered', '.wo-shelf-phrase'), ['overheating in the loft room']);
    type(ctx, 'problemsNotes', 'Mould behind wardrobes again. Then mould behind wardrobes in the spring.');
    assert.deepEqual(texts(ctx, 'problemsOffered', '.wo-shelf-phrase'), ['mould behind wardrobes', 'overheating in the loft room']);

    button(ctx, 'problemsOffered', 'Log “overheating in the loft room”')[0].click();
    assert.equal(byId(ctx, 'problemsText').value, 'overheating in the loft room', 'opened in the form to say more');
    assert.equal(ctx.doc.activeElement, byId(ctx, 'problemsWho'));
    type(ctx, 'problemsWho', 'self-builders');
    type(ctx, 'problemsHeard', '7');
    type(ctx, 'problemsPain', 'severe');
    submit(ctx, 'problemsForm');
    button(ctx, 'problemsOffered', 'Log “mould behind wardrobes”')[0].click();
    type(ctx, 'problemsFit', 'partly');
    submit(ctx, 'problemsForm');

    assert.deepEqual(texts(ctx, 'problemsList'), ['overheating in the loft room', 'mould behind wardrobes'], 'ranked: 7 × severe × fits first');
    assert.deepEqual(texts(ctx, 'problemsList', '.wo-shelf-line'), ['heard 7× · severe · fits your work · self-builders', 'heard once · costly · partly fits']);
    assert.deepEqual(texts(ctx, 'problemsOffered', '.wo-shelf-phrase'), [], 'logged, no longer offered');
    ctx.doc.querySelector('[aria-label="Heard “mould behind wardrobes” again"]').click();
    assert.equal(settings(ctx).problemLog[0].heard, 2);
    var stored = JSON.parse(ctx.win.localStorage.getItem(SETTINGS_KEY));
    assert.deepEqual(stored.problemLog.map(function (p) { return p.text; }), ['mould behind wardrobes', 'overheating in the loft room']);
    assert.equal(JSON.stringify(stored).indexOf('in the spring'), -1, 'the pasted notes are not kept');
  } finally {
    await appDom.closeApp(ctx.dom);
  }
});

test('the positioning card is kept for every draft; a new brief starts from it, filling only blank fields', async function () {
  var ctx = open({ clearWriting: true, brief: { problem: 'damp' } });
  try {
    byId(ctx, 'labBriefBtn').click();
    assert.equal(shown(byId(ctx, 'briefFromCardBtn')), false, 'no card yet, no offer');
    byId(ctx, 'closeBriefBtn').click();
    tab(ctx, 'positioning');
    assert.equal(shown(byId(ctx, 'positioningEmpty')), true);
    type(ctx, 'positioningWho', 'self-builders');
    type(ctx, 'positioningProblem', 'bills they can’t predict');
    type(ctx, 'positioningDifferent', 'measured, not modelled');
    type(ctx, 'positioningProof1', '40 homes tested');
    type(ctx, 'positioningUse', 'measured, comfort');
    type(ctx, 'positioningAvoid', 'eco; cutting-edge');
    submit(ctx, 'positioningForm');
    assert.deepEqual(settings(ctx).positioning.filter(function (e) { return e.kind === 'avoid'; }), [{ kind: 'avoid', text: 'eco' }, { kind: 'avoid', text: 'cutting-edge' }]);
    assert.equal(shown(byId(ctx, 'positioningEmpty')), false);
    assert.equal(byId(ctx, 'positioningAvoid').value, 'eco, cutting-edge');
    byId(ctx, 'closeIdeasBtn').click();

    byId(ctx, 'labBriefBtn').click();
    assert.equal(shown(byId(ctx, 'briefFromCardBtn')), true);
    byId(ctx, 'briefFromCardBtn').click();
    var brief = ctx.App.getDoc().meta.brief;
    assert.equal(brief.audience, 'own');
    assert.equal(brief.audienceOwn, 'self-builders');
    assert.equal(brief.problem, 'damp', 'a field already written stays');
    assert.equal(brief.oneThing, 'measured, not modelled');
    assert.equal(brief.proof, '40 homes tested');
    assert.equal(shown(byId(ctx, 'briefAudienceOwn')), true);
  } finally {
    await appDom.closeApp(ctx.dom);
  }
});

test('a marketing draft with the checks on is asked about a word the card avoids; a strategy, or the checks off, is not', async function () {
  var ctx = open(ON, { positioning: CARD });
  try {
    assert.deepEqual(lensTexts(ctx, 'positioning'), ['Your positioning card says to avoid “eco”. What would you say instead, in words you do use?']);
    assert.ok(byId(ctx, 'labLensLegend').querySelector('[data-lens="positioning"]'), 'in the legend');
  } finally {
    await appDom.closeApp(ctx.dom);
  }
  var plan = open({ clearWriting: true, pieceKind: 'strategy' }, { positioning: CARD });
  try {
    assert.deepEqual(lensTexts(plan, 'positioning'), []);
  } finally {
    await appDom.closeApp(plan.dom);
  }
  var off = open({ pieceKind: 'marketing' }, { positioning: CARD });
  try {
    assert.deepEqual(lensTexts(off, 'positioning'), []);
    assert.equal(shown(byId(off, 'labIdeasBtn')), false, 'no idea tools on a draft with the checks off');
  } finally {
    await appDom.closeApp(off.dom);
  }
});

test('signed in, the problem log and card go to the account with the shelves, and another device\'s come in', async function () {
  var server = fakeServer(WRITER);
  var theirs = { text: 'planning officers', who: '', heard: 4, pain: 'nuisance', now: '', fit: 'fits' };
  server.shelves = { shelves: { proofShelf: [], customerWords: [], swipeFile: [], problemLog: [theirs], positioning: [{ kind: 'use', text: 'comfort' }] }, head: 'p1', updatedAt: 1 };
  var mine = { text: 'damp', who: '', heard: 2, pain: 'severe', now: '', fit: 'fits' };
  var ctx = open(ON, { problemLog: [mine], positioning: [{ kind: 'avoid', text: 'eco' }] }, server);
  try {
    await ctx.App.getState().accountReady;
    await ctx.App.syncNow();
    await settle();
    assert.deepEqual(server.shelves.shelves.problemLog, [theirs, mine]);
    assert.deepEqual(server.shelves.shelves.positioning, [{ kind: 'use', text: 'comfort' }, { kind: 'avoid', text: 'eco' }]);
    assert.deepEqual(settings(ctx).problemLog, [theirs, mine]);
    tab(ctx, 'positioning');
    assert.equal(byId(ctx, 'positioningUse').value, 'comfort', 'the card shows what came in');
  } finally {
    await appDom.closeApp(ctx.dom);
  }
});

test('signed out, the problem log and card stay on this device and nothing is sent', async function () {
  var out = fakeServer(null);
  var ctx = open(ON, { problemLog: [{ text: 'damp' }], positioning: CARD }, out);
  try {
    await ctx.App.getState().accountReady;
    await ctx.App.syncNow();
    assert.deepEqual(out.calls.filter(function (c) { return /shelves/.test(c.key); }), []);
    assert.equal(settings(ctx).problemLog[0].text, 'damp');
  } finally {
    await appDom.closeApp(ctx.dom);
  }
});
