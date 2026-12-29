'use strict';

// Stored AI keys and the relay in jsdom (docs/adr/0006, decision 7; slice W6), against the stand-in
// server: opened as a file, Settings, AI is exactly as it was (Ollama offered, no server row, calls
// go straight to the provider with the session's key); on the hosted app Ollama isn't offered (the
// owner's decision of 13 December 2026); signed in, the provider's row says whether its key is kept
// on the server, keeps the typed key there and deletes it; while one is kept, Test Connection, Load
// Models and the suggestions go through POST /api/ai/relay and the key is never in the request or
// in storage; without one, the session's key is used as before; a session that ended signs the page
// out. The real server in Chromium: ai-keys.journey.test.js. Keys here are stand-ins made per run.
var test = require('node:test');
var assert = require('node:assert/strict');
var appDom = require('./helpers/app-dom.js');
var fakeServer = require('./helpers/fake-drafts-server.js').fakeServer;

var WRITER = { id: 'u1', name: 'Writer', admin: false };
var ANTHROPIC_REPLY = JSON.stringify({ content: [{ text: '["bright","plain","lucid"]' }] });

function standInKey() {
  return 'test-' + Math.random().toString(36).slice(2) + Date.now().toString(36);
}

function open(server, url, settings) {
  return appDom.open({
    url: url,
    settings: settings,
    beforeParse: function (win) { if (server) win.fetch = server.fetch; }
  });
}

function settle() { return new Promise(function (resolve) { setTimeout(resolve, 20); }); }

async function ready(ctx) {
  await ctx.App.getState().accountReady;
  await ctx.App.getState().aiKeysReady;
  await settle();
}

function $(ctx, id) { return ctx.doc.getElementById(id); }

function hidden(ctx, id) { return $(ctx, id).classList.contains('wo-hidden'); }

function providers(ctx) {
  return Array.prototype.map.call($(ctx, 'settingProvider').options, function (o) { return o.value; });
}

function choose(ctx, provider) {
  $(ctx, 'settingProvider').value = provider;
  $(ctx, 'settingProvider').dispatchEvent(new ctx.win.Event('change', { bubbles: true }));
}

function typeKey(ctx, key) {
  $(ctx, 'settingApiKey').value = key;
  $(ctx, 'settingApiKey').dispatchEvent(new ctx.win.Event('input', { bubbles: true }));
}

async function click(ctx, id) {
  $(ctx, id).click();
  await ctx.App.getState().aiKeysReady;
  await settle();
}

function relayCalls(server) {
  return server.calls.filter(function (c) { return c.key === 'POST /api/ai/relay'; });
}

function stored(ctx) {
  var out = [];
  for (var i = 0; i < ctx.win.localStorage.length; i += 1) out.push(ctx.win.localStorage.getItem(ctx.win.localStorage.key(i)));
  return out.join('\n');
}

test('opened as a file, Settings, AI is as it was: Ollama offered, no server row, nothing fetched', async function () {
  var ctx = open(null, 'file:///write_on.html');
  var asked = [];
  ctx.win.fetch = function (url) { asked.push(url); return Promise.reject(new Error('offline')); };
  await ready(ctx);
  assert.deepEqual(providers(ctx), ['none', 'anthropic', 'openai', 'gemini', 'azure', 'ollama']);
  choose(ctx, 'anthropic');
  assert.equal(hidden(ctx, 'aiKeyRow'), false);
  assert.equal(hidden(ctx, 'aiStoredRow'), true);
  assert.deepEqual(asked, []);
  await appDom.closeApp(ctx.dom);
});

test('opened as a file, a typed key goes straight to the provider as before', async function () {
  var ctx = open(null, 'file:///write_on.html');
  await ready(ctx);
  var key = standInKey();
  var asked = [];
  ctx.win.fetch = function (url, init) {
    asked.push({ url: url, init: init });
    return Promise.resolve({ ok: true, status: 200, text: function () { return Promise.resolve(ANTHROPIC_REPLY); } });
  };
  choose(ctx, 'anthropic');
  typeKey(ctx, key);
  $(ctx, 'testAiBtn').click();
  await settle();
  assert.equal(asked.length, 1);
  assert.equal(asked[0].url, 'https://api.anthropic.com/v1/messages');
  assert.equal(asked[0].init.headers['x-api-key'], key);
  assert.match($(ctx, 'testAiStatus').textContent, /Connected/);
  await appDom.closeApp(ctx.dom);
});

test('on the hosted app, Ollama isn’t offered, signed in or out; a chosen Ollama becomes Offline', async function () {
  var server = fakeServer(null);
  var ctx = open(server, null, { provider: 'ollama', baseUrl: 'http://localhost:11434' });
  await ready(ctx);
  assert.deepEqual(providers(ctx), ['none', 'anthropic', 'openai', 'gemini', 'azure']);
  assert.equal(ctx.App.getState().settings.provider, 'none');
  assert.equal(hidden(ctx, 'aiBaseUrlRow'), true);
  assert.equal(hidden(ctx, 'aiStoredRow'), true, 'signed out, no server row');
  await appDom.closeApp(ctx.dom);
});

test('signed in, the row says whether the provider’s key is kept, saves the typed key to the account and removes it', async function () {
  var server = fakeServer(WRITER);
  var ctx = open(server);
  await ready(ctx);
  choose(ctx, 'anthropic');
  assert.equal(hidden(ctx, 'aiStoredRow'), false);
  assert.match($(ctx, 'aiStoredStatus').textContent, /^Paste a key to use AI\./);
  assert.equal(hidden(ctx, 'aiDeleteStoredKeyBtn'), true);

  await click(ctx, 'aiStoreKeyBtn');
  assert.match($(ctx, 'aiStoredStatus').textContent, /Paste a key in the API key box first/, 'no key typed, nothing sent');
  assert.equal(server.calls.filter(function (c) { return c.key === 'PUT /api/ai-keys'; }).length, 0);

  var key = standInKey();
  typeKey(ctx, key);
  await click(ctx, 'aiStoreKeyBtn');
  assert.equal(server.aiKeys.anthropic.key, key);
  assert.match($(ctx, 'aiStoredStatus').textContent, /^Ready: your Anthropic key is kept on your account/);
  assert.equal(hidden(ctx, 'aiDeleteStoredKeyBtn'), false);
  assert.equal(stored(ctx).indexOf(key), -1, 'the key is never in the page’s storage');

  choose(ctx, 'openai');
  assert.match($(ctx, 'aiStoredStatus').textContent, /^Paste a key to use AI\./);
  choose(ctx, 'anthropic');

  await click(ctx, 'aiDeleteStoredKeyBtn');
  await click(ctx, 'aiRemoveYesBtn');
  assert.equal(server.aiKeys.anthropic, undefined);
  assert.match($(ctx, 'aiStoredStatus').textContent, /^Paste a key to use AI\./);
  await appDom.closeApp(ctx.dom);
});

test('a session that ended while keeping a key signs the page out the one way and hides the row', async function () {
  var server = fakeServer(WRITER);
  var ctx = open(server);
  await ready(ctx);
  choose(ctx, 'anthropic');
  typeKey(ctx, standInKey());
  server.user = null;
  await click(ctx, 'aiStoreKeyBtn');
  assert.equal(server.aiKeys.anthropic, undefined);
  assert.equal(hidden(ctx, 'aiStoredRow'), true, 'signed out: no server row');
  assert.equal($(ctx, 'settingsAccountWho').textContent, 'No one is signed in on this device.');
  assert.equal(ctx.App.getState().syncShown.status, 'signedOut');
  await appDom.closeApp(ctx.dom);
});

test('signed in with a kept key, Test Connection and Load Models go through the relay, with no key in the page', async function () {
  var server = fakeServer(WRITER);
  server.aiKeys.anthropic = { key: standInKey(), savedAt: 1 };
  server.relayReply = function (body) {
    if (body.call === 'models') return { ok: true, status: 200, text: JSON.stringify({ data: [{ id: 'claude-opus-4-8', display_name: 'Opus' }] }) };
    return { ok: true, status: 200, text: ANTHROPIC_REPLY };
  };
  var ctx = open(server);
  await ready(ctx);
  var direct = [];
  var serverFetch = ctx.win.fetch;
  ctx.win.fetch = function (url, init) {
    if (!/^\/api\//.test(url)) direct.push(url);
    return serverFetch(url, init);
  };
  choose(ctx, 'anthropic');
  assert.match($(ctx, 'aiStoredStatus').textContent, /^Ready: your Anthropic key is kept on your account/);
  assert.equal(hidden(ctx, 'aiTestRow'), false);

  $(ctx, 'testAiBtn').click();
  await settle();
  assert.match($(ctx, 'testAiStatus').textContent, /Connected.*bright/);
  var calls = relayCalls(server);
  assert.equal(calls.length, 1);
  assert.equal(calls[0].body.provider, 'anthropic');
  assert.equal(calls[0].body.call, 'generate');
  assert.equal(calls[0].body.body.messages[0].role, 'user');
  assert.equal(calls[0].headers['X-Write-On'], '1');
  assert.equal(JSON.stringify(calls[0]).indexOf(server.aiKeys.anthropic.key), -1);

  $(ctx, 'loadModelsBtn').click();
  await settle();
  assert.equal(relayCalls(server)[1].body.call, 'models');
  assert.match($(ctx, 'testAiStatus').textContent, /Loaded 1 model/);
  assert.deepEqual(direct, [], 'nothing goes to a provider from the page');
  await appDom.closeApp(ctx.dom);
});

test('signed in with no kept key, a typed key is used as before, straight to the provider', async function () {
  var server = fakeServer(WRITER);
  var ctx = open(server);
  await ready(ctx);
  var key = standInKey();
  var direct = [];
  var serverFetch = ctx.win.fetch;
  ctx.win.fetch = function (url, init) {
    if (/^\/api\//.test(url)) return serverFetch(url, init);
    direct.push({ url: url, init: init });
    return Promise.resolve({ ok: true, status: 200, text: function () { return Promise.resolve(ANTHROPIC_REPLY); } });
  };
  choose(ctx, 'anthropic');
  typeKey(ctx, key);
  $(ctx, 'testAiBtn').click();
  await settle();
  assert.equal(relayCalls(server).length, 0);
  assert.equal(direct.length, 1);
  assert.equal(direct[0].init.headers['x-api-key'], key);
  await appDom.closeApp(ctx.dom);
});

test('the relay’s own error is shown; a session that ended signs the page out and hides the row', async function () {
  var server = fakeServer(WRITER);
  server.aiKeys.openai = { key: standInKey(), savedAt: 1 };
  server.relayReply = { ok: false, status: 401, text: 'Incorrect API key provided' };
  var ctx = open(server);
  await ready(ctx);
  choose(ctx, 'openai');
  $(ctx, 'testAiBtn').click();
  await settle();
  assert.match($(ctx, 'testAiStatus').textContent, /AI provider error \(401\).*Incorrect API key/);
  assert.equal(ctx.App.getState().settings.provider, 'openai');

  server.user = null;
  $(ctx, 'testAiBtn').click();
  await settle();
  assert.match($(ctx, 'testAiStatus').textContent, /signed out/);
  assert.equal(hidden(ctx, 'aiStoredRow'), true);
  assert.equal($(ctx, 'settingsAccountWho').textContent, 'No one is signed in on this device.');
  await appDom.closeApp(ctx.dom);
});

test('the Lab’s trims go through the relay while a key is kept, and the Lab names the provider', async function () {
  var server = fakeServer(WRITER);
  server.aiKeys.anthropic = { key: standInKey(), savedAt: 1 };
  server.relayReply = { ok: true, status: 200, text: JSON.stringify({ content: [{ text: '[]' }] }) };
  var ctx = open(server, null, { provider: 'anthropic' });
  await ready(ctx);
  await ctx.App.runLabTrim(20);
  var calls = relayCalls(server);
  assert.equal(calls.length, 1);
  assert.match(calls[0].body.body.system, /drafti.ng Lab/);
  ctx.App.toggleLabDrawer(true);
  assert.equal($(ctx, 'labTrimSourceTag').textContent, 'ANTHROPIC');
  await appDom.closeApp(ctx.dom);
});

test('with a key kept and none typed, the starter offers to ask AI, and asks through the relay', async function () {
  var server = fakeServer(WRITER);
  server.aiKeys.openai = { key: standInKey(), savedAt: 1 };
  var ideas = [1, 2, 3].map(function (n) {
    return { title: 'Idea ' + n, topic: 'Topic ' + n + '.', why: 'Why.', angle: 'Angle.', first: 'First line ' + n + '.', shape: 'A → B', kind: 'work' };
  });
  server.relayReply = { ok: true, status: 200, text: JSON.stringify({ choices: [{ message: { content: JSON.stringify(ideas) } }] }) };
  var ctx = open(server, null, { provider: 'openai', starter: true });
  await ready(ctx);
  ctx.App.createNewDraft();
  await settle();
  $(ctx, 'starterBtn').click();
  var ask = $(ctx, 'starterAskAi');
  assert.ok(ask, 'a kept key counts as ready');
  ask.click();
  await new Promise(function (r) { setTimeout(r, 200); });
  var calls = relayCalls(server);
  assert.equal(calls.length, 1);
  assert.equal(calls[0].body.provider, 'openai');
  assert.equal(JSON.stringify(calls[0]).indexOf(server.aiKeys.openai.key), -1);
  await appDom.closeApp(ctx.dom);
});
