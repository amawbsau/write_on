'use strict';

// Azure OpenAI as a provider in jsdom (issue #23, W15; the owner's decision of 15 December 2026).
// Opened as a file, choosing Azure OpenAI in Settings, AI shows its endpoint and API version, the
// key box and the deployment; a call goes straight to the writer's resource with the key in an
// `api-key` header, and nothing is sent while the endpoint isn't Azure's. On the hosted app, signed
// in with the Azure key kept on the account, the call goes through the relay with the endpoint, the
// version and the deployment, never the key, and the choice (endpoint and version included) follows
// the account. No real Azure resource is called: every reply is a stand-in. Keys are made per run.
var test = require('node:test');
var assert = require('node:assert/strict');
var appDom = require('./helpers/app-dom.js');
var fakeServer = require('./helpers/fake-drafts-server.js').fakeServer;

var WRITER = { id: 'u1', name: 'Writer', admin: false };
var ENDPOINT = 'https://my-resource.openai.azure.com';
var CHAT_REPLY = JSON.stringify({ choices: [{ message: { content: '["bright","plain","lucid"]' } }] });

function standInKey() {
  return 'test-' + Math.random().toString(36).slice(2) + Date.now().toString(36);
}

function open(server, url, settings) {
  var dom = appDom.openApp({
    url: url || 'http://localhost/',
    beforeParse: function (win) {
      appDom.stubBrowserServices(win);
      if (settings) win.localStorage.setItem('writeon_settings_v1', JSON.stringify(settings));
      // No server: the page served on its own, not the hosted app (its account check finds none).
      win.fetch = server ? server.fetch : function () { return Promise.reject(new Error('offline')); };
    }
  });
  var win = dom.window;
  return { dom: dom, win: win, doc: win.document, App: win.WriteOnApp };
}

function settle() { return new Promise(function (resolve) { setTimeout(resolve, 20); }); }

async function ready(ctx) {
  await ctx.App.getState().accountReady;
  await ctx.App.getState().aiKeysReady;
  await settle();
}

function $(ctx, id) { return ctx.doc.getElementById(id); }

function hidden(ctx, id) { return $(ctx, id).classList.contains('wo-hidden'); }

function choose(ctx, provider) {
  $(ctx, 'settingProvider').value = provider;
  $(ctx, 'settingProvider').dispatchEvent(new ctx.win.Event('change', { bubbles: true }));
}

function type(ctx, id, value) {
  $(ctx, id).value = value;
  $(ctx, id).dispatchEvent(new ctx.win.Event('input', { bubbles: true }));
}

function recordFetch(ctx, reply) {
  var asked = [];
  ctx.win.fetch = function (url, init) {
    asked.push({ url: url, init: init });
    return Promise.resolve({ ok: true, status: 200, text: function () { return Promise.resolve(reply); } });
  };
  return asked;
}

function stored(ctx) {
  var out = [];
  for (var i = 0; i < ctx.win.localStorage.length; i += 1) out.push(ctx.win.localStorage.getItem(ctx.win.localStorage.key(i)));
  return out.join('\n');
}

test('opened as a file, Azure OpenAI is offered beside the others, with its endpoint, API version and deployment', async function () {
  var ctx = open(null, 'file:///write_on.html');
  await ready(ctx);
  var values = Array.prototype.map.call($(ctx, 'settingProvider').options, function (o) { return o.value; });
  assert.deepEqual(values, ['none', 'anthropic', 'openai', 'gemini', 'azure', 'ollama']);
  assert.equal(hidden(ctx, 'aiAzureRows'), true, 'hidden until chosen');
  choose(ctx, 'azure');
  assert.equal(hidden(ctx, 'aiAzureRows'), false);
  assert.equal(hidden(ctx, 'aiKeyRow'), false);
  assert.equal(hidden(ctx, 'aiModelRow'), false);
  assert.equal(hidden(ctx, 'aiBaseUrlRow'), true);
  assert.equal($(ctx, 'aiModelLabel').textContent, 'Deployment');
  assert.equal($(ctx, 'settingAzureApiVersion').placeholder, '2024-10-21');
  assert.match($(ctx, 'aiAzureStatus').textContent, /endpoint/, 'says what it needs');
  choose(ctx, 'openai');
  assert.equal(hidden(ctx, 'aiAzureRows'), true);
  assert.equal($(ctx, 'aiModelLabel').textContent, 'Model');
  await appDom.closeApp(ctx.dom);
});

test('without the hosted app, a call goes straight to the writer\'s Azure resource with the key in api-key', async function () {
  var ctx = open(null);
  await ready(ctx);
  var key = standInKey();
  choose(ctx, 'azure');
  type(ctx, 'settingAzureEndpoint', ENDPOINT + '/');
  type(ctx, 'settingApiKey', key);
  type(ctx, 'settingModel', 'writer');
  assert.equal($(ctx, 'aiAzureStatus').textContent, '', 'nothing missing');
  assert.equal(hidden(ctx, 'aiAzureStatus'), true);
  var asked = recordFetch(ctx, CHAT_REPLY);
  $(ctx, 'testAiBtn').click();
  await settle();
  assert.equal(asked.length, 1);
  assert.equal(asked[0].url, ENDPOINT + '/openai/deployments/writer/chat/completions?api-version=2024-10-21');
  assert.equal(asked[0].init.headers['api-key'], key);
  assert.equal(asked[0].init.headers.authorization, undefined);
  assert.match($(ctx, 'testAiStatus').textContent, /Connected via writer/);
  var kept = JSON.parse(ctx.win.localStorage.getItem('writeon_settings_v1'));
  assert.equal(kept.azureEndpoint, ENDPOINT + '/');
  assert.equal(kept.model, 'writer');
  assert.equal(stored(ctx).indexOf(key), -1, 'the key stays session-only');
  await appDom.closeApp(ctx.dom);
});

test('opened as a file, nothing is sent while the endpoint isn\'t Azure\'s, and Settings says why', async function () {
  var ctx = open(null, 'file:///write_on.html');
  await ready(ctx);
  choose(ctx, 'azure');
  type(ctx, 'settingAzureEndpoint', 'https://evil.example');
  type(ctx, 'settingApiKey', standInKey());
  type(ctx, 'settingModel', 'writer');
  assert.match($(ctx, 'aiAzureStatus').textContent, /openai\.azure\.com/);
  var asked = recordFetch(ctx, CHAT_REPLY);
  $(ctx, 'testAiBtn').click();
  $(ctx, 'loadModelsBtn').click();
  await settle();
  assert.deepEqual(asked, []);
  assert.match($(ctx, 'testAiStatus').textContent, /endpoint/);
  type(ctx, 'settingAzureEndpoint', ENDPOINT);
  type(ctx, 'settingAzureApiVersion', 'latest');
  assert.match($(ctx, 'aiAzureStatus').textContent, /API version/);
  await appDom.closeApp(ctx.dom);
});

test('Load models lists the resource\'s deployments to choose from', async function () {
  var ctx = open(null, null, { provider: 'azure', azureEndpoint: ENDPOINT, azureApiVersion: '2025-01-01-preview' });
  await ready(ctx);
  type(ctx, 'settingApiKey', standInKey());
  var asked = recordFetch(ctx, JSON.stringify({ data: [{ id: 'writer', model: 'gpt-4o' }, { id: 'editor', model: 'gpt-4o-mini' }] }));
  $(ctx, 'loadModelsBtn').click();
  await settle();
  assert.equal(asked[0].url, ENDPOINT + '/openai/deployments?api-version=2025-01-01-preview');
  assert.match($(ctx, 'testAiStatus').textContent, /Loaded 2 models/);
  var options = Array.prototype.map.call($(ctx, 'settingModelSelect').options, function (o) { return o.textContent; });
  assert.deepEqual(options.slice(0, 2), ['writer (gpt-4o)', 'editor (gpt-4o-mini)']);
  assert.equal(ctx.App.getState().settings.model, 'writer');
  await appDom.closeApp(ctx.dom);
});

test('on the hosted app, signed in with the Azure key kept, calls go through the relay and the choice follows the account', async function () {
  var server = fakeServer(WRITER);
  server.aiKeys.azure = { key: standInKey(), savedAt: 1 };
  server.relayReply = { ok: true, status: 200, text: CHAT_REPLY };
  var ctx = open(server);
  await ready(ctx);
  var direct = [];
  var serverFetch = ctx.win.fetch;
  ctx.win.fetch = function (url, init) {
    if (!/^\/api\//.test(url)) direct.push(url);
    return serverFetch(url, init);
  };
  choose(ctx, 'azure');
  type(ctx, 'settingAzureEndpoint', ENDPOINT);
  type(ctx, 'settingModel', 'writer');
  assert.match($(ctx, 'aiStoredStatus').textContent, /^Ready: your Azure OpenAI key is kept on your account/);
  $(ctx, 'testAiBtn').click();
  await settle();
  var relayed = server.calls.filter(function (c) { return c.key === 'POST /api/ai/relay'; });
  assert.equal(relayed.length, 1);
  assert.deepEqual(Object.keys(relayed[0].body).sort(), ['apiVersion', 'body', 'call', 'endpoint', 'model', 'provider']);
  assert.equal(relayed[0].body.endpoint, ENDPOINT);
  assert.equal(relayed[0].body.model, 'writer');
  assert.equal(JSON.stringify(relayed[0]).indexOf(server.aiKeys.azure.key), -1, 'never the key');
  assert.deepEqual(direct, [], 'nothing goes to Azure from the page');
  assert.match($(ctx, 'testAiStatus').textContent, /Connected/);

  await new Promise(function (resolve) { setTimeout(resolve, 1100); });
  await ctx.App.getState().aiChoiceSent;
  assert.deepEqual([server.aiChoice.provider, server.aiChoice.model, server.aiChoice.endpoint], ['azure', 'writer', ENDPOINT]);
  await appDom.closeApp(ctx.dom);

  var other = open(server);
  await ready(other);
  assert.equal(other.App.getState().settings.provider, 'azure', 'another device follows the account');
  assert.equal($(other, 'settingAzureEndpoint').value, ENDPOINT);
  assert.equal($(other, 'settingModel').value, 'writer');
  assert.equal(hidden(other, 'aiAzureRows'), false);
  await appDom.closeApp(other.dom);
});
