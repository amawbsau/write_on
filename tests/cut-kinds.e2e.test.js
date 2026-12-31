'use strict';

// Kinds of piece are cut (stream #420, removal 12; docs/CUT.md), in jsdom: no picker,
// no bad-strategy lens, no strategy kernel and no pre-mortem cards. A draft that stored a kind
// behaves as a draft with none, and its meta.pieceKind (ADR 0019) is carried untouched.
var test = require('node:test');
var assert = require('node:assert/strict');
var appDom = require('./helpers/app-dom.js');
var fakeServer = require('./helpers/fake-drafts-server.js').fakeServer;
var byId = appDom.byId;

var WRITER = { id: 'u1', name: 'Writer', admin: false };
var BRIEF = { audience: 'own', audienceOwn: 'The partners', awareness: 'problem', problem: 'Bids lost on price', oneThing: 'Measure every house', proof: 'Two surveys', callToAction: 'Book a call', tone: 'plain' };
var TEXT = [
  ['h1', 'Strategy for 2027'],
  ['p', 'Our strategy is to be the leading Passivhaus consultancy in Wales, with a world-class service for every client we meet and every practice that asks us to help them along the way next year.'],
  ['ul', 'Grow turnover by a fifth'],
  ['ul', 'Improve margins on every job'],
  ['ul', 'Expand into Bristol and Bath'],
  ['p', 'Triple-glazed timber windows.']
];

function draft(meta) {
  return {
    id: 'doc-a', title: 'Strategy for 2027', updatedAt: 2, overflow: [],
    meta: Object.assign({ clearWriting: true, brief: Object.assign({}, BRIEF) }, meta),
    blocks: TEXT.map(function (t, i) { return { id: 'b' + i, type: t[0], variants: [t[1]], activeVariant: 0 }; })
  };
}

function open(meta, extra) {
  var ctx = appDom.open(Object.assign({ drafts: [draft(meta)] }, extra));
  ctx.App.toggleLabDrawer(true);
  return ctx;
}

async function storedDoc(ctx) {
  await appDom.settle(ctx);
  return JSON.parse(ctx.win.localStorage.getItem(appDom.KEYS.docs)).docs[0];
}

/** What the Lab shows of the draft: each finding's lens and words. */
function lab(ctx) {
  return Array.from(byId(ctx, 'labFindingsList').querySelectorAll('[data-lens]'), function (c) { return c.getAttribute('data-lens') + ': ' + c.textContent; });
}

function ideas(ctx) {
  byId(ctx, 'labIdeasBtn').click();
  var line = byId(ctx, 'ideasCardLine').textContent;
  ctx.doc.querySelector('[data-ideas-tab="scaffolds"]').click();
  var offered = Array.from(byId(ctx, 'ideasFrameworks').children).filter(function (b) { return !b.classList.contains('wo-hidden'); })
    .map(function (b) { return b.getAttribute('data-framework'); });
  return { line: line, offered: offered };
}

test('nothing of the kinds is in the app', async function () {
  var ctx = open({ pieceKind: 'strategy' });
  try {
    assert.equal(ctx.doc.querySelector('#briefKind, #briefKindNote, .wo-brief-kind'), null);
    assert.equal(ctx.win.WriteOnPieceKinds, undefined);
    assert.equal(ctx.win.WriteOnStrategy, undefined);
    assert.equal(ctx.doc.querySelector('[data-lens="badStrategy"]'), null);
    var cards = ctx.win.WriteOnPromptCards;
    var plans = cards.deck('plans');
    assert.equal(plans.label, 'Plans');
    assert.deepEqual(Array.from(plans.cards, function (c) { return c.source; }), ['Red team', 'Red team', 'Rumelt', 'Rumelt', 'Rumelt']);
    assert.deepEqual(Array.from(cards.FRAMEWORKS, function (f) { return f.id; }), ['pas', 'aida', 'bab']);
  } finally {
    await appDom.closeApp(ctx.dom);
  }
});

['marketing', 'proposal', 'problem', 'strategy', 'decision'].forEach(function (kind) {
  test('a draft stored as "' + kind + '" behaves as one with no kind', async function () {
    var none = open({});
    var stored = open({ pieceKind: kind });
    try {
      assert.deepEqual(lab(stored), lab(none));
      assert.ok(lab(stored).some(function (f) { return /^opening: /.test(f); }), 'the checks run');
      assert.deepEqual(ideas(stored), ideas(none));
      assert.match(ideas(stored).line, /^Clarity · 1 of /);
      assert.deepEqual(ideas(stored).offered, ['pas', 'aida', 'bab']);
    } finally {
      await appDom.closeApp(none.dom);
      await appDom.closeApp(stored.dom);
    }
  });
});

['strategy', 'a-kind-of-a-later-version'].forEach(function (kind) {
  test('a stored kind "' + kind + '" is carried through Source view, the checks turned off and on, a backup and the device', async function () {
    var ctx = open({ pieceKind: kind });
    try {
      byId(ctx, 'sourceToggleBtn').click();
      var source = byId(ctx, 'sourceTextarea');
      source.value = source.value.replace('turnover', 'income');
      source.dispatchEvent(new ctx.win.Event('input', { bubbles: true }));
      byId(ctx, 'sourceToggleBtn').click();
      byId(ctx, 'labClearWritingToggle').click();
      byId(ctx, 'labClearWritingToggle').click();
      byId(ctx, 'backupDraftsBtn').click();
      var doc = await storedDoc(ctx);
      assert.match(JSON.stringify(doc.blocks), /Grow income/);
      assert.deepEqual(doc.meta.brief, BRIEF);
      assert.equal(doc.meta.pieceKind, kind);
    } finally {
      await appDom.closeApp(ctx.dom);
    }
  });
});

test('a stored kind goes to the account with its draft', async function () {
  var server = fakeServer(WRITER);
  var ctx = open({ pieceKind: 'decision' }, { beforeParse: function (win) { win.fetch = server.fetch; } });
  try {
    await ctx.App.getState().accountReady;
    await ctx.App.syncNow();
    await appDom.settle(ctx);
    var sent = Object.values(server.drafts);
    assert.equal(sent.length, 1, 'the draft was sent');
    assert.equal(sent[0].meta.pieceKind, 'decision');
  } finally {
    await appDom.closeApp(ctx.dom);
  }
});
