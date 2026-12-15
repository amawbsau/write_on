'use strict';

// The shelves synced with the account on the hosted app (issue #42, CM12; docs/adr/0014), in
// jsdom against a stand-in for the server: signed in, the proof shelf, customer words and swipe
// file go to the account with the drafts, and only they leave the settings (not the AI switch that
// sends the shelves to a provider, which stays off and on this device, nor pasted notes); another
// device's entries come into the shelves here and a deletion here goes out; signed out, nothing is
// sent (opened as a file nothing is fetched at all: server.journey.test.js). The real server in
// Chromium: sync.journey.test.js.
var test = require('node:test');
var assert = require('node:assert/strict');
var appDom = require('./helpers/app-dom.js');
var fakeServer = require('./helpers/fake-drafts-server.js').fakeServer;

var WRITER = { id: 'u1', name: 'Writer', admin: false };
var SETTINGS_KEY = 'writeon_settings_v1';
var SHELVES = {
  proofShelf: [{ kind: 'result', text: 'Measured 0.4 ACH at n50.', source: 'Test report' }],
  customerWords: ['the back bedroom is always cold'],
  swipeFile: [{ text: 'Think small.', note: 'Bernbach' }]
};

function open(server, settings, url) {
  var storage = {};
  if (settings) storage[SETTINGS_KEY] = JSON.stringify(settings);
  var dom = appDom.openApp({
    url: url || 'http://localhost/',
    storage: storage,
    beforeParse: function (win) {
      appDom.stubBrowserServices(win);
      if (server) win.fetch = server.fetch;
    }
  });
  return { dom: dom, win: dom.window, doc: dom.window.document, App: dom.window.WriteOnApp };
}

function settle() { return new Promise(function (resolve) { setTimeout(resolve, 20); }); }

async function ready(ctx) {
  await ctx.App.getState().accountReady;
  await ctx.App.syncNow();
  await settle();
}

function settings(ctx) {
  return JSON.parse(JSON.stringify(ctx.App.getState().settings));
}

function shelfCalls(server) {
  return server.calls.filter(function (c) { return /shelves/.test(c.key); });
}

function items(ctx, id) {
  return Array.prototype.map.call(ctx.doc.getElementById(id).querySelectorAll('.wo-shelf-text'), function (n) { return n.textContent; });
}

test('signed in, the shelves go to the account with the drafts, and nothing else of the settings goes', async function () {
  var server = fakeServer(WRITER);
  var ctx = open(server, Object.assign({ aiSendShelves: false, jargonGlossary: [{ term: 'MVHR', gloss: 'fresh air, heat kept' }] }, SHELVES));
  await ready(ctx);
  var put = shelfCalls(server).filter(function (c) { return c.key === 'PUT /api/shelves'; });
  assert.equal(put.length, 1);
  assert.equal(put[0].headers['X-Write-On'], '1');
  var sent = Object.assign({ problemLog: [], positioning: [], lawWeek: [] }, SHELVES);
  assert.deepEqual(put[0].body, { base: null, shelves: sent }, 'with the problem log and positioning card (#147 TS3) and a law a week (#166 ML1), empty here');
  assert.deepEqual(server.shelves.shelves, sent);
  assert.equal(settings(ctx).jargonGlossary[0].term, 'MVHR', 'the glossary is kept here');
  assert.equal(JSON.stringify(server.calls).indexOf('MVHR'), -1, 'and stays on this device');
  assert.equal(settings(ctx).aiSendShelves, false, 'syncing doesn\'t turn on sending the shelves to an AI provider');
  assert.match(ctx.doc.getElementById('accountSyncedAt').textContent, /^ · synced at \d\d:\d\d$/);
  var book = JSON.parse(ctx.win.localStorage.getItem('writeon_sync_v1'));
  assert.equal(book.u1.shelves.head, server.shelves.head);

  // Nothing changed: the shelves are read, not sent again.
  server.calls = [];
  await ctx.App.syncNow();
  assert.deepEqual(shelfCalls(server).map(function (c) { return c.key; }), ['GET /api/shelves']);
  await appDom.closeApp(ctx.dom);
});

test('another device\'s entries come into the shelves here; one deleted here is deleted there; recurring phrases from pasted notes are never sent', async function () {
  var server = fakeServer(WRITER);
  server.shelves = { shelves: { proofShelf: [], customerWords: ['from the phone'], swipeFile: [] }, head: 'p1', updatedAt: 1 };
  var ctx = open(server, { customerWords: ['from the laptop'] });
  await ready(ctx);
  assert.deepEqual(settings(ctx).customerWords, ['from the phone', 'from the laptop']);
  assert.deepEqual(server.shelves.shelves.customerWords, ['from the phone', 'from the laptop']);
  assert.deepEqual(JSON.parse(ctx.win.localStorage.getItem(SETTINGS_KEY)).customerWords, ['from the phone', 'from the laptop'], 'kept on this device too');

  // The words tab shows what came in; deleting one there sends the deletion.
  ctx.App.toggleLabDrawer(true);
  ctx.doc.getElementById('labIdeasBtn').click();
  ctx.doc.querySelector('[data-ideas-tab="words"]').click();
  assert.deepEqual(items(ctx, 'wordsList'), ['from the phone', 'from the laptop']);
  var notes = ctx.doc.getElementById('wordsNotes');
  notes.value = 'cold floors upstairs. Always cold floors upstairs in winter.';
  notes.dispatchEvent(new ctx.win.Event('input', { bubbles: true }));
  Array.prototype.filter.call(ctx.doc.getElementById('wordsList').querySelectorAll('button'), function (b) { return /^Delete$/.test(b.textContent); })[0].click();
  await ctx.App.syncNow();
  assert.deepEqual(server.shelves.shelves.customerWords, ['from the laptop']);
  assert.equal(JSON.stringify(server.calls).indexOf('cold floors'), -1, 'pasted notes are never sent');
  await appDom.closeApp(ctx.dom);
});

test('signed out, the shelves stay on this device and nothing is sent', async function () {
  var out = fakeServer(null);
  var ctx = open(out, SHELVES);
  await ready(ctx);
  assert.deepEqual(shelfCalls(out), []);
  assert.deepEqual(settings(ctx).customerWords, SHELVES.customerWords);
  await appDom.closeApp(ctx.dom);
});

test('a shelf changed while signed in is sent a few seconds later, without waiting for a draft to change', async function () {
  var server = fakeServer(WRITER);
  var ctx = open(server, {});
  await ready(ctx);
  ctx.App.toggleLabDrawer(true);
  ctx.doc.getElementById('labIdeasBtn').click();
  ctx.doc.querySelector('[data-ideas-tab="swipe"]').click();
  ctx.doc.getElementById('swipeText').value = 'Lemon.';
  ctx.doc.getElementById('swipeForm').dispatchEvent(new ctx.win.Event('submit', { bubbles: true, cancelable: true }));
  // The pass after a save comes three seconds later (src/app.js, SYNC_AFTER_SAVE_MS).
  assert.equal(server.shelves.head, null, 'not at once');
  await new Promise(function (resolve) { setTimeout(resolve, 3300); });
  await settle();
  assert.deepEqual(server.shelves.shelves.swipeFile, [{ text: 'Lemon.', note: '' }]);
  await appDom.closeApp(ctx.dom);
});
