'use strict';

// The shelves synced with the account on the hosted app (issue #42, CM12; docs/adr/0014), in
// jsdom against a stand-in for the server: signed in, the proof shelf, customer words and swipe
// file go to the account with the drafts, and only they leave the settings (not the AI switch that
// once sent the shelves to a provider, which stays on this device, nor pasted notes); another
// device's entries come into the lists here and a deletion there goes from here; signed out, nothing is
// sent (opened as a file nothing is fetched at all: server.journey.test.js). The real server in
// Chromium: sync.journey.test.js.
var test = require('node:test');
var assert = require('node:assert/strict');
var appDom = require('./helpers/app-dom.js');
var fakeServer = require('./helpers/fake-drafts-server.js').fakeServer;

var WRITER = { id: 'u1', name: 'Writer', admin: false };
var SETTINGS_KEY = appDom.KEYS.settings;
var SHELVES = {
  proofShelf: [{ kind: 'result', text: 'Measured 0.4 ACH at n50.', source: 'Test report' }],
  customerWords: ['the back bedroom is always cold'],
  swipeFile: [{ text: 'Think small.', note: 'Bernbach' }]
};

function open(server, settings, url) {
  return appDom.open({
    url: url,
    settings: settings,
    beforeParse: function (win) {
      if (server) win.fetch = server.fetch;
    }
  });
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
  var book = JSON.parse(ctx.win.localStorage.getItem(appDom.KEYS.sync));
  assert.equal(book.u1.shelves.head, server.shelves.head);

  // Nothing changed: the shelves are read, not sent again.
  server.calls = [];
  await ctx.App.syncNow();
  assert.deepEqual(shelfCalls(server).map(function (c) { return c.key; }), ['GET /api/shelves']);
  await appDom.closeApp(ctx.dom);
});

test('another device\'s entries come into the lists here; one deleted there goes from here', async function () {
  var server = fakeServer(WRITER);
  server.shelves = { shelves: { proofShelf: [], customerWords: ['from the phone'], swipeFile: [] }, head: 'p1', updatedAt: 1 };
  var ctx = open(server, { customerWords: ['from the laptop'] });
  await ready(ctx);
  assert.deepEqual(settings(ctx).customerWords, ['from the phone', 'from the laptop']);
  assert.deepEqual(server.shelves.shelves.customerWords, ['from the phone', 'from the laptop']);
  assert.deepEqual(JSON.parse(ctx.win.localStorage.getItem(SETTINGS_KEY)).customerWords, ['from the phone', 'from the laptop'], 'kept on this device too');

  server.shelves.shelves.customerWords = ['from the laptop'];
  server.shelves.head = 'p2';
  await ctx.App.syncNow();
  assert.deepEqual(settings(ctx).customerWords, ['from the laptop']);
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

