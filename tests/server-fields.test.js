'use strict';

// The hosted server refuses a body with a field it doesn't know (stream #186, owner decision Q2), so
// the page must send nothing extra. Each of the page's senders runs here against the jsdom fake
// server, and every body it sends must fit the field list the server itself reads that route with
// (http.hasFields over the server modules' BODIES). A page that starts sending a new field fails
// here, before a hosted save answers 400.
var test = require('node:test');
var assert = require('node:assert/strict');
var fakeServer = require('./helpers/fake-drafts-server.js').fakeServer;
var Account = require('../src/account.js');
var Sync = require('../src/sync.js');
var History = require('../src/history.js');
var ShelfSync = require('../src/shelf-sync.js');
var GoalsSync = require('../src/goals-sync.js');
var LogSync = require('../src/log-sync.js');
var AiChoice = require('../src/ai-choice.js');
var AiKeys = require('../src/ai-keys.js');
var Pages = require('../src/pages.js');
var http = require('../server/lib/http.js');
var serverDrafts = require('../server/lib/drafts.js');
var draftsRoutes = require('../server/lib/drafts-routes.js');
var serverShelves = require('../server/lib/shelves.js');
var goalsRoutes = require('../server/lib/goals-routes.js');
var logsRoutes = require('../server/lib/writing-logs-routes.js');
var serverChoice = require('../server/lib/ai-choice.js');
var serverKeys = require('../server/lib/ai-keys.js');
var authRoutes = require('../server/lib/auth-routes.js');
var serverPages = require('../server/lib/pages.js');
var pagesRoutes = require('../server/lib/pages-routes.js');

// Every route that reads a body's fields, with the fields the server reads it with.
var ROUTES = {
  'POST /api/drafts': serverDrafts.BODIES.save,
  'PUT /api/settings/history': draftsRoutes.BODIES.history,
  'PUT /api/shelves': serverShelves.BODIES.save,
  'PUT /api/settings/goals': goalsRoutes.BODIES.goals,
  'PUT /api/writing-log': logsRoutes.BODIES.log,
  'PUT /api/settings/ai': serverChoice.BODIES.choice,
  'PUT /api/ai-keys': serverKeys.BODIES.key,
  'POST /api/invitations': authRoutes.BODIES.invitation,
  'POST /api/pages': serverPages.BODIES.publish,
  'PUT /api/pages/page': serverPages.BODIES.change,
  'PUT /api/pages/handle': pagesRoutes.BODIES.handle,
  'PUT /api/pages/index': pagesRoutes.BODIES.index,
  'PUT /api/pages/typeface': pagesRoutes.BODIES.typeface
};

function signedIn() {
  var s = fakeServer({ id: 'u1', name: 'Ada', admin: true });
  return { s: s, api: Account.client(s.fetch) };
}

function items(docs) {
  return docs.map(function (d) {
    var b = Sync.body(d, d.text);
    return { id: d.id, body: b, sum: Sync.sum(b), skip: false };
  });
}

/** Runs each of the page's senders once, as the page does when signed in on the hosted app. */
async function everySender(api) {
  var book = Sync.book({}, 'u1');
  var doc = { id: 'd1', title: 'Essay', text: 'One.', meta: { brief: { reader: 'Bo' }, historySnapshots: [1], sessionStats: {} } };
  await Sync.pass(api, book, items([doc]));
  await Sync.pass(api, book, items([Object.assign({}, doc, { text: 'One. Two.' })]));
  await History.setRetention(api, 30);
  await History.setRetention(api, null);
  await ShelfSync.pass(api, {}, { proofShelf: ['a line'], customerWords: [{ text: 'words', source: 'call' }] });
  await GoalsSync.save(api, { dailyGoal: 500, goalBar: true, chainRestDays: [0, 6] });
  await LogSync.save(api, 'device-0001', { days: {}, celebrated: '' });
  await AiChoice.save(api, { provider: 'anthropic', model: '' });
  await AiChoice.save(api, { provider: 'azure', model: 'gpt', endpoint: 'https://ada.openai.azure.com', apiVersion: '2024-10-21' });
  await AiKeys.save(api, 'anthropic', 'sk-ant-0123456789');
  await Account.invite(api, false);
  await Account.invite(api, true);
  await Pages.claim(api, 'ada');
  await Pages.setIndex(api, true);
  await Pages.setTypeface(api, Pages.TYPEFACES[0].id);
  await Pages.publish(api, Pages.body(doc, { html: '<p>One.</p>' }, 'S1', { hideFromSearch: true }));
  await Pages.change(api, 'S1', { slug: 'essay-two', hideFromSearch: false });
}

test('every body the page sends fits the fields the server reads it with: nothing extra, nothing it needs missing', async function () {
  var t = signedIn();
  await everySender(t.api);
  var checked = t.s.calls.filter(function (c) { return ROUTES[c.key]; });
  checked.forEach(function (c) {
    assert.ok(http.hasFields(c.body, ROUTES[c.key]), c.key + ' sent ' + JSON.stringify(Object.keys(c.body || {})));
  });
  var sent = checked.map(function (c) { return c.key; });
  Object.keys(ROUTES).forEach(function (key) { assert.ok(sent.indexOf(key) !== -1, key + ' was not sent'); });
});

test('the page\'s drafts send both a new draft and a new version of one', async function () {
  var t = signedIn();
  await everySender(t.api);
  var saves = t.s.calls.filter(function (c) { return c.key === 'POST /api/drafts'; }).map(function (c) { return Object.keys(c.body).sort().join(); });
  assert.deepEqual(saves, ['meta,text,title', 'base,id,meta,text,title']);
});

test('the fake server refuses what the server refuses: a body with a field the server doesn\'t read', async function () {
  var t = signedIn();
  var refused = await t.api.put('/api/settings/history', { retentionDays: 30, extra: true });
  assert.deepEqual([refused.status, refused.json], [400, { error: 'bad_retention' }]);
});
