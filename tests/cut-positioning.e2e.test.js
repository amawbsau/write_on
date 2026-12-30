'use strict';

// The positioning card, the problem log and the reader's ladders are cut (stream #420, removal 9;
// docs/CUT.md), in jsdom: the idea tools have no tab for them, the brief doesn't start from a card
// and the Lab asks nothing from one. What is stored stays: the `problemLog` and `positioning` lists
// are carried as they are (src/synced-lists.js, ADR 0094), on the device and through sync, every
// entry and field, though no screen reads them. The shrink ladder is another thing, and stays.
var test = require('node:test');
var assert = require('node:assert/strict');
var appDom = require('./helpers/app-dom.js');
var fakeServer = require('./helpers/fake-drafts-server.js').fakeServer;
var byId = appDom.byId;

var WRITER = { id: 'u1', name: 'Writer', admin: false };

// As a screen stored them, with what none of them would have kept: a field the app never knew, a
// kind it doesn't have, the same problem twice.
var PROBLEMS = [
  { text: 'Overheating in the loft', who: 'self-builders', heard: 7, pain: 'costly', now: '', fit: 'fits', later: 1 },
  { text: 'overheating in the loft', heard: 0 },
  { text: 'Damp', pain: 'unheard of' }
];
var CARD = [
  { kind: 'avoid', text: 'eco' },
  { kind: 'ladder', text: 'Retrofit', rungs: 'Acme\nBodgit', you: 9, later: 'x' },
  { kind: 'motto', text: 'Measured' }
];

function draft() {
  return {
    id: 'doc-a', title: 'Warm homes', updatedAt: 2, overflow: [], meta: { clearWriting: true, pieceKind: 'marketing' },
    blocks: [{ id: 'b0', type: 'p', variants: ['Our eco retrofit keeps the back bedroom warm all winter.'], activeVariant: 0 }]
  };
}

function lists() {
  return JSON.parse(JSON.stringify({ problemLog: PROBLEMS, positioning: CARD }));
}

function open(settings, server) {
  var ctx = appDom.open({
    drafts: [draft()],
    settings: settings,
    beforeParse: function (win) {
      if (server) win.fetch = server.fetch;
    }
  });
  ctx.App.toggleLabDrawer(true);
  return ctx;
}

/** Keep a line in the swipe file: a change to the settings and to what syncs, made from a screen that stays. */
function keepLine(ctx, text) {
  byId(ctx, 'labIdeasBtn').click();
  ctx.doc.querySelector('[data-ideas-tab="swipe"]').click();
  byId(ctx, 'swipeText').value = text;
  byId(ctx, 'swipeForm').dispatchEvent(new ctx.win.Event('submit', { bubbles: true, cancelable: true }));
}

function storedSettings(ctx) {
  return JSON.parse(ctx.win.localStorage.getItem(appDom.KEYS.settings));
}

test('nothing of the positioning card, the problem log or the ladders is in the app, and a stored card asks nothing', async function () {
  var ctx = open(lists());
  try {
    byId(ctx, 'labIdeasBtn').click();
    var tabs = Array.from(ctx.doc.querySelectorAll('[data-ideas-tab]'), function (b) { return b.textContent; });
    assert.deepEqual(tabs, ['Prompt cards', 'Scaffolds', 'Headlines', 'Shrink ladder', 'Proof shelf', 'Customer words', 'Swipe file']);
    assert.equal(ctx.doc.querySelector('[id^="positioning"], [id^="problems"], #ladderList, #briefFromCardBtn'), null);
    ['WriteOnPositioning', 'WriteOnPositioningLaws', 'WriteOnProblemLog', 'WriteOnLadder'].forEach(function (name) {
      assert.equal(ctx.win[name], undefined, name);
    });
    var page = ctx.doc.body.cloneNode(true);
    Array.from(page.querySelectorAll('script, style')).forEach(function (n) { n.remove(); });
    assert.doesNotMatch(page.textContent, /positioning|problem log|reader’s ladder/i);
    assert.equal(ctx.doc.querySelector('.wo-lens-positioning'), null);
  } finally {
    await appDom.closeApp(ctx.dom);
  }
});

test('the two lists are carried on the device: a change to the settings leaves every entry and field as it was', async function () {
  var ctx = open(lists());
  try {
    keepLine(ctx, 'Think small.');
    await appDom.settle(ctx);
    var stored = storedSettings(ctx);
    assert.equal(stored.swipeFile.length, 1, 'the settings were written');
    assert.deepEqual(stored.problemLog, PROBLEMS);
    assert.deepEqual(stored.positioning, CARD);
  } finally {
    await appDom.closeApp(ctx.dom);
  }
});

test('the two lists are carried through sync: what the account and the device hold goes back as it was', async function () {
  var theirs = { text: 'Cold floors', who: 'tenants', heard: 2, pain: 'severe', now: '', fit: 'partly', unheard: [1] };
  var server = fakeServer(WRITER);
  server.shelves = { shelves: { proofShelf: [], customerWords: [], swipeFile: [], problemLog: [theirs], positioning: CARD, lawWeek: [] }, head: 'p1', updatedAt: 1 };
  var ctx = open({ problemLog: PROBLEMS.slice(0, 1) }, server);
  try {
    await ctx.App.getState().accountReady;
    await ctx.App.syncNow();
    keepLine(ctx, 'Think small.');
    await ctx.App.syncNow();
    await appDom.settle(ctx);
    assert.equal(server.shelves.shelves.swipeFile.length, 1, 'the record was saved from this page');
    assert.deepEqual(server.shelves.shelves.problemLog, [theirs, PROBLEMS[0]]);
    assert.deepEqual(server.shelves.shelves.positioning, CARD);
    assert.deepEqual(storedSettings(ctx).problemLog, [theirs, PROBLEMS[0]]);
    assert.deepEqual(storedSettings(ctx).positioning, CARD);
  } finally {
    await appDom.closeApp(ctx.dom);
  }
});
