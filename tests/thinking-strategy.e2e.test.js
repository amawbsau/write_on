'use strict';

// Thinking and strategy (issue #147, slice TS1), in jsdom. A draft picks its kind of piece in the
// brief (X1); the kind is kept in the draft's meta beside the brief and survives a reload and a
// Source edit; the brief's fields, the Lab's lenses, the scaffolds and the cards' first group follow
// it. A strategy gets the bad-strategy lens (S1, after Rumelt) and the kernel scaffold; the Plans
// cards hold a pre-mortem and a red team (H2); and with a key and on request the sceptic reads a
// plan as a plan. With the checks off, none of it shows. No real provider or key is used.
var test = require('node:test');
var assert = require('node:assert/strict');
var appDom = require('./helpers/app-dom.js');

var DOCS_KEY = 'writeon_docs_v1';

var PLAN = [
  ['h1', 'Strategy for 2027'],
  ['p', 'Our strategy is to be the leading Passivhaus consultancy in Wales, with a world-class service for every client we meet and every practice that asks us to help them along the way next year.'],
  ['ul', 'Grow turnover by a fifth'],
  ['ul', 'Improve margins on every job'],
  ['ul', 'Expand into Bristol and Bath'],
  ['p', 'We have the people, the experience and the track record to do all of it, and our clients like working with us a great deal.']
];

var BRIEF = { audience: 'own', audienceOwn: 'The partners', awareness: 'problem', oneThing: 'Measure every house', callToAction: 'Book a call', problem: 'Bids lost on price' };

function draft(meta, rows) {
  return {
    id: 'doc-a', title: 'Strategy for 2027', updatedAt: 2, overflow: [], meta: meta,
    blocks: (rows || PLAN).map(function (t, i) { return { id: 'b' + i, type: t[0], variants: [t[1]], activeVariant: 0 }; })
  };
}

function open(meta, rows, storage) {
  var store = storage || { writeon_docs_v1: JSON.stringify({ activeDocId: 'doc-a', docs: [draft(meta, rows)] }) };
  var dom = appDom.openApp({ storage: store, beforeParse: appDom.stubBrowserServices });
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

function setField(ctx, id, value) {
  var field = byId(ctx, id);
  field.value = value;
  field.dispatchEvent(new ctx.win.Event(field.tagName === 'SELECT' ? 'change' : 'input', { bubbles: true }));
}

function cards(ctx, lens) {
  return Array.from(byId(ctx, 'labFindingsList').querySelectorAll('[data-lens="' + lens + '"]'));
}

function cardTexts(ctx, lens) {
  return cards(ctx, lens).map(function (c) { return c.querySelector('.wo-card-text').textContent; });
}

function stack(ctx, id) {
  return byId(ctx, id).closest('.wo-setting-stack');
}

function label(ctx, id) {
  return stack(ctx, id).querySelector('label').textContent;
}

function settle(ms) {
  return new Promise(function (r) { setTimeout(r, ms || 260); });
}

var STRATEGY = { clearWriting: true, brief: BRIEF, pieceKind: 'strategy' };

test('the brief offers the kinds of piece; none is chosen at first and every field shows', async function () {
  var ctx = open({ clearWriting: true, brief: BRIEF });
  try {
    byId(ctx, 'labBriefBtn').click();
    var options = Array.from(byId(ctx, 'briefKind').options, function (o) { return o.textContent; });
    assert.deepEqual(options, ['Not set', 'Marketing piece', 'Proposal or bid', 'Problem statement', 'Strategy', 'Decision memo']);
    assert.equal(byId(ctx, 'briefKind').value, '');
    assert.equal(byId(ctx, 'briefKindNote').textContent, '');
    ['briefAwareness', 'briefCallToAction', 'briefProof'].forEach(function (id) { assert.equal(shown(stack(ctx, id)), true, id); });
    assert.equal(label(ctx, 'briefOneThing'), 'The one thing to say');
  } finally {
    await appDom.closeApp(ctx.dom);
  }
});

test('choosing Strategy hides the call to action and awareness, renames fields for a plan, and is kept beside the brief', async function () {
  var ctx = open({ clearWriting: true, brief: BRIEF });
  try {
    byId(ctx, 'labBriefBtn').click();
    setField(ctx, 'briefKind', 'strategy');
    assert.match(byId(ctx, 'briefKindNote').textContent, /diagnosis, a guiding policy and coherent actions \(after Rumelt\)\. No call to action\./);
    assert.equal(shown(stack(ctx, 'briefCallToAction')), false);
    assert.equal(shown(stack(ctx, 'briefAwareness')), false);
    assert.equal(label(ctx, 'briefOneThing'), 'The guiding policy, in a sentence');
    assert.equal(label(ctx, 'briefProof'), 'Evidence');
    var meta = ctx.App.getDoc().meta;
    assert.equal(meta.pieceKind, 'strategy');
    assert.equal(meta.brief.callToAction, 'Book a call', 'the hidden field is kept');
    var rows = Array.from(byId(ctx, 'labBriefSummary').querySelectorAll('dt'), function (n) { return n.textContent; });
    assert.equal(rows[0], 'Kind');
    assert.equal(rows.indexOf('Call to action'), -1, 'the summary leaves out what the kind doesn’t ask');
    var stored = JSON.parse(ctx.win.localStorage.getItem(DOCS_KEY) || '{"docs":[]}');
    await settle();
    stored = JSON.parse(ctx.win.localStorage.getItem(DOCS_KEY)).docs[0];
    assert.equal(stored.meta.pieceKind, 'strategy');
    setField(ctx, 'briefKind', 'marketing');
    assert.equal(shown(stack(ctx, 'briefCallToAction')), true);
    assert.equal(label(ctx, 'briefOneThing'), 'The one thing to say', 'the brief’s own label comes back');
    setField(ctx, 'briefKind', '');
    assert.equal('pieceKind' in ctx.App.getDoc().meta, false, 'Not set stores nothing');
  } finally {
    await appDom.closeApp(ctx.dom);
  }
});

test('a strategy draft’s Lab asks the bad-strategy questions, credits Rumelt, and asks for no “so what” or call to action', async function () {
  var ctx = open(STRATEGY);
  try {
    var bad = cardTexts(ctx, 'badStrategy');
    assert.equal(bad[0], 'That’s a goal, not a strategy. What’s the obstacle in the way, and what will you do about it? “world-class”: fluff. What does it mean you’ll actually do? No diagnosis: what’s the challenge, the obstacle in the way? A strategy starts by saying what’s wrong.');
    assert.equal(bad[1], 'A list of aims with no choice between them. Which comes first, and what will you stop or say no to?');
    assert.ok(byId(ctx, 'labLensLegend').querySelector('[data-lens="badStrategy"]'), 'in the legend');
    assert.deepEqual(cards(ctx, 'benefits'), [], 'a strategy has no “so what?”');
    assert.doesNotMatch(cardTexts(ctx, 'end').join(' '), /call to action/);
    var Notes = ctx.win.WriteOnMarginNotes;
    assert.equal(Notes.source({ kind: 'badStrategy' }), 'Rumelt');
  } finally {
    await appDom.closeApp(ctx.dom);
  }
});

test('with the checks off, a strategy shows nothing of the lens; a marketing piece never gets it', async function () {
  var off = open({ brief: BRIEF, pieceKind: 'strategy' });
  try {
    assert.deepEqual(cards(off, 'badStrategy'), []);
    assert.equal(shown(byId(off, 'labBriefSummary')), false);
  } finally {
    await appDom.closeApp(off.dom);
  }
  var copy = open({ clearWriting: true, brief: BRIEF, pieceKind: 'marketing' });
  try {
    assert.deepEqual(cards(copy, 'badStrategy'), []);
    assert.match(cardTexts(copy, 'end').join(' '), /call to action/, 'a marketing piece is still asked for its call to action');
  } finally {
    await appDom.closeApp(copy.dom);
  }
});

test('a Source edit keeps the kind', async function () {
  var ctx = open(STRATEGY);
  try {
    ctx.App.toggleSourceMode();
    ctx.App.toggleSourceMode();
    assert.equal(ctx.App.getDoc().meta.pieceKind, 'strategy');
  } finally {
    await appDom.closeApp(ctx.dom);
  }
});

test('the idea tools follow the kind: Laws cards first (#166 ML1), then Plans, the strategy kernel the only scaffold', async function () {
  var ctx = open(STRATEGY);
  try {
    byId(ctx, 'labIdeasBtn').click();
    assert.match(byId(ctx, 'ideasCardLine').textContent, /^Laws · 1 of 22 · after Ries & Trout, Leadership$/);
    ctx.doc.querySelector('[data-deck="plans"]').click();
    assert.match(byId(ctx, 'ideasCardText').textContent, /^It’s a year from now and this plan has failed\. Write three reasons why\./);
    assert.match(byId(ctx, 'ideasCardLine').textContent, /^Plans · 1 of 8 · after Klein, pre-mortem$/);
    ctx.doc.querySelector('[data-ideas-tab="scaffolds"]').click();
    var offered = Array.from(byId(ctx, 'ideasFrameworks').children).filter(shown).map(function (b) { return b.getAttribute('data-framework'); });
    assert.deepEqual(offered, ['kernel']);
    byId(ctx, 'ideasFrameworks').querySelector('[data-framework="kernel"] button').click();
    var headings = Array.from(ctx.App.getDoc().blocks).filter(function (b) { return b.type === 'h2'; }).map(function (b) { return b.variants[0].split(':')[0]; });
    assert.deepEqual(headings, ['Diagnosis', 'Guiding policy', 'Coherent actions']);
  } finally {
    await appDom.closeApp(ctx.dom);
  }
});

test('with no kind, every scaffold is offered and the cards open at Clarity, as before', async function () {
  var ctx = open({ clearWriting: true });
  try {
    byId(ctx, 'labIdeasBtn').click();
    assert.match(byId(ctx, 'ideasCardLine').textContent, /^Clarity · 1 of /);
    ctx.doc.querySelector('[data-ideas-tab="scaffolds"]').click();
    var offered = Array.from(byId(ctx, 'ideasFrameworks').children).filter(shown).map(function (b) { return b.getAttribute('data-framework'); });
    assert.deepEqual(offered, ['pas', 'aida', 'bab', 'kernel']);
    assert.ok(Array.from(byId(ctx, 'ideasDecks').children).some(function (b) { return b.textContent === 'Plans'; }), 'Plans is a group for every kind');
  } finally {
    await appDom.closeApp(ctx.dom);
  }
});

var REPORT = JSON.stringify({ saying: 'It names no obstacle.', comments: [{ quote: 'be the leading Passivhaus consultancy', comment: 'Leading by what measure?' }] });

test('with a key and on request, the sceptic reads a strategy as a plan; nothing is sent by itself', async function () {
  var ctx = open(STRATEGY);
  try {
    var asked = [];
    var s = ctx.App.getState().settings;
    s.provider = 'openai';
    s.apiKey = 'stand-in-not-a-key';
    s.model = 'gpt-test';
    ctx.win.fetch = async function (url, init) {
      asked.push(JSON.parse(init.body).messages.map(function (m) { return m.content; }).join('\n'));
      return { ok: true, status: 200, text: async function () { return JSON.stringify({ choices: [{ message: { content: REPORT } }] }); } };
    };
    await settle(50);
    assert.equal(asked.length, 0);
    byId(ctx, 'aiScepticBtn').click();
    await settle(150);
    assert.equal(asked.length, 1);
    assert.match(asked[0], /This draft is a strategy: read it as a plan, not as copy/);
    assert.doesNotMatch(asked[0], /Call to action: Book a call/, 'what the kind hides isn’t sent');
    assert.equal(byId(ctx, 'aiReadersSaying').textContent, 'It names no obstacle.');
  } finally {
    await appDom.closeApp(ctx.dom);
  }
});
