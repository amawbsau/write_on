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
var Readwise = require('../src/readwise.js');
var Pages = require('../src/pages.js');
var Azure = require('../src/azure-openai.js');
var LatexBundle = require('../src/latex-bundle.js');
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
var accountRoutes = require('../server/lib/account-routes.js');
var serverRelay = require('../server/lib/ai-relay.js');
var latex = require('../server/lib/latex.js');

// Every route that reads a body's fields, with the fields the server reads it with.
var ROUTES = {
  'POST /api/drafts': serverDrafts.BODIES.save,
  'PUT /api/settings/history': draftsRoutes.BODIES.history,
  'PUT /api/shelves': serverShelves.BODIES.save,
  'PUT /api/settings/goals': goalsRoutes.BODIES.goals,
  'PUT /api/writing-log': logsRoutes.BODIES.log,
  'PUT /api/settings/ai': serverChoice.BODIES.choice,
  'PUT /api/ai-keys': serverKeys.BODIES.key,
  'PUT /api/readwise': require('../server/lib/readwise.js').BODIES.connect,
  'POST /api/invitations': authRoutes.BODIES.invitation,
  'POST /api/pages': serverPages.BODIES.publish,
  'PUT /api/pages/page': serverPages.BODIES.change,
  'PUT /api/pages/handle': pagesRoutes.BODIES.handle,
  'PUT /api/pages/index': pagesRoutes.BODIES.index,
  'PUT /api/pages/typeface': pagesRoutes.BODIES.typeface,
  'PUT /api/pages/name': pagesRoutes.BODIES.name,
  'POST /api/auth/register/begin': authRoutes.BODIES.registration,
  'POST /api/auth/register/finish': authRoutes.BODIES.ceremony,
  'POST /api/auth/signin/finish': authRoutes.BODIES.ceremony,
  'POST /api/auth/passkeys/finish': authRoutes.BODIES.ceremony,
  'POST /api/auth/recover': authRoutes.BODIES.recovery,
  'DELETE /api/account': accountRoutes.BODIES.deleteAccount,
  'POST /api/ai/relay': serverRelay.BODIES.relay,
  'POST /api/pdf': latex.BODIES.job
};

// The browser's passkeys, as the page is given them: a credential for each ceremony.
var KEYS = {
  create: function () { return Promise.resolve({ id: 'cred-new', type: 'public-key', response: { clientDataJSON: 'e30' } }); },
  get: function () { return Promise.resolve({ id: 'cred-one', type: 'public-key', response: { signature: 'c2ln' } }); }
};

// One call of each kind the page relays to a provider: generate and models, a model in the path, Azure's resource.
var AZURE = { endpoint: 'https://ada.openai.azure.com', apiVersion: '2024-10-21' };
var RELAYED = [
  ['https://api.anthropic.com/v1/messages', { method: 'POST', body: JSON.stringify({ model: 'claude', messages: [] }) }],
  ['https://api.openai.com/v1/models', { method: 'GET' }],
  ['https://generativelanguage.googleapis.com/v1beta/models/gemini-pro:generateContent', { method: 'POST', body: '{"contents":[]}' }],
  [Azure.chatUrl(AZURE, 'gpt'), { method: 'POST', body: '{"messages":[]}' }],
  [Azure.modelsUrl(AZURE), { method: 'GET' }]
];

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
async function everySender(api, fetchImpl) {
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
  await Readwise.connect(api, 'DUMMY-NOT-A-TOKEN-0123456789');
  await Account.invite(api, false);
  await Account.invite(api, true);
  await Pages.claim(api, 'ada');
  await Pages.setIndex(api, true);
  await Pages.setTypeface(api, Pages.TYPEFACES[0].id);
  await Pages.setName(api, 'Ada Lovelace');
  await Pages.publish(api, Pages.body(doc, { html: '<p>One.</p>' }, 'S1', { hideFromSearch: true }));
  await Pages.change(api, 'S1', { slug: 'essay-two', hideFromSearch: false });
  await Account.register(api, KEYS, 'invitation-token-0001', 'Ada');
  await Account.signIn(api, KEYS);
  await Account.recover(api, 'AAAA-BBBB-CCCC-DDDD');
  await Account.addPasskey(api, KEYS);
  var relay = AiKeys.transport(api);
  for (var i = 0; i < RELAYED.length; i += 1) await relay(RELAYED[i][0], RELAYED[i][1]);
  await LatexBundle.requestPdf(fetchImpl, LatexBundle.pdfBody({ tex: '\\documentclass{article}' }));
  await LatexBundle.requestPdf(fetchImpl, LatexBundle.pdfBody({ zip: new Uint8Array([80, 75, 3, 4]) }));
  await Account.deleteAccount(api, 'Ada');
}

test('every body the page sends fits the fields the server reads it with: nothing extra, nothing it needs missing', async function () {
  var t = signedIn();
  await everySender(t.api, t.s.fetch);
  var checked = t.s.calls.filter(function (c) { return ROUTES[c.key]; });
  checked.forEach(function (c) {
    assert.ok(http.hasFields(c.body, ROUTES[c.key]), c.key + ' sent ' + JSON.stringify(Object.keys(c.body || {})));
  });
  var sent = checked.map(function (c) { return c.key; });
  Object.keys(ROUTES).forEach(function (key) { assert.ok(sent.indexOf(key) !== -1, key + ' was not sent'); });
});

test('the page\'s drafts send both a new draft and a new version of one', async function () {
  var t = signedIn();
  await everySender(t.api, t.s.fetch);
  var saves = t.s.calls.filter(function (c) { return c.key === 'POST /api/drafts'; }).map(function (c) { return Object.keys(c.body).sort().join(); });
  assert.deepEqual(saves, ['meta,text,title', 'base,id,meta,text,title']);
});

test('the fake server refuses what the server refuses: a body with a field the server doesn\'t read', async function () {
  var t = signedIn();
  var refused = await t.api.put('/api/settings/history', { retentionDays: 30, extra: true });
  assert.deepEqual([refused.status, refused.json], [400, { error: 'bad_retention' }]);
  var relayed = await t.api.post('/api/ai/relay', { provider: 'openai', call: 'models', host: 'evil.example' });
  assert.deepEqual([relayed.status, relayed.json], [400, { error: 'bad_relay' }]);
});

test('signed out, the fake server still reads registration, sign-in and recovery, and refuses their unknown fields', async function () {
  var s = fakeServer(null);
  var api = Account.client(s.fetch);
  var refused = await api.post('/api/auth/recover', { code: 'AAAA-BBBB-CCCC-DDDD', userId: 'u1' });
  assert.deepEqual([refused.status, refused.json], [400, { error: 'bad_auth' }]);
  var made = await Account.register(api, KEYS, 'invitation-token-0001', 'Ada');
  assert.deepEqual([made.ok, made.user.name], [true, 'Ada']);
});
