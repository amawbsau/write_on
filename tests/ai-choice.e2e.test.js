'use strict';

// The AI choice follows the account, in jsdom (issue #23, W11; docs/adr/0016), against the
// stand-in server: signed in, a provider chosen here is sent to the account (never a key); a fresh
// page signed in to an account whose choice is Anthropic, with an Anthropic key kept, uses Anthropic
// and the relay without being chosen again; an account with no choice takes this device's; a device
// with no kept key for its provider says which providers have one; a failure keeps the choice here
// and says so; signed out or opened as a file, nothing is asked. Chromium: ai-keys.journey.test.js.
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
  var dom = appDom.openApp({
    url: url || 'http://localhost/',
    beforeParse: function (win) {
      appDom.stubBrowserServices(win);
      if (settings) win.localStorage.setItem('writeon_settings_v1', JSON.stringify(settings));
      if (server) win.fetch = server.fetch;
    }
  });
  var win = dom.window;
  return { dom: dom, win: win, doc: win.document, App: win.WriteOnApp };
}

function settle(ms) { return new Promise(function (resolve) { setTimeout(resolve, ms || 20); }); }

async function ready(ctx) {
  await ctx.App.getState().accountReady;
  await ctx.App.getState().aiKeysReady;
  await settle();
}

/** Waits past the page's pause before it sends a changed choice, then for the send. */
async function sent(ctx) {
  await settle(1100);
  await ctx.App.getState().aiChoiceSent;
  await settle();
}

function $(ctx, id) { return ctx.doc.getElementById(id); }

function hidden(ctx, id) { return $(ctx, id).classList.contains('wo-hidden'); }

function choose(ctx, provider) {
  $(ctx, 'settingProvider').value = provider;
  $(ctx, 'settingProvider').dispatchEvent(new ctx.win.Event('change', { bubbles: true }));
}

function puts(server) {
  return server.calls.filter(function (c) { return c.key === 'PUT /api/settings/ai'; });
}

test('signed in, a provider and model chosen here are sent to the account, once, after a pause, never with the key', async function () {
  var server = fakeServer(WRITER);
  server.aiChoice = { provider: 'none', model: '', updatedAt: 1 };
  var ctx = open(server);
  await ready(ctx);
  assert.equal(puts(server).length, 0, 'the account\'s choice is this device\'s: nothing sent');
  var key = standInKey();
  choose(ctx, 'anthropic');
  $(ctx, 'settingApiKey').value = key;
  $(ctx, 'settingApiKey').dispatchEvent(new ctx.win.Event('input', { bubbles: true }));
  $(ctx, 'settingModel').value = 'claude-sonnet-5-5';
  $(ctx, 'settingModel').dispatchEvent(new ctx.win.Event('input', { bubbles: true }));
  assert.equal(puts(server).length, 0, 'not at once');
  await sent(ctx);
  assert.equal(puts(server).length, 1);
  assert.deepEqual(puts(server)[0].body, { provider: 'anthropic', model: 'claude-sonnet-5-5' });
  assert.equal(puts(server)[0].headers['X-Write-On'], '1');
  assert.equal(JSON.stringify(server.calls).indexOf(key), -1, 'the typed key is never sent to be kept');
  assert.deepEqual([server.aiChoice.provider, server.aiChoice.model], ['anthropic', 'claude-sonnet-5-5']);
  await appDom.closeApp(ctx.dom);
});

test('a fresh device signed in to an account choosing Anthropic, with its key kept, uses Anthropic through the relay', async function () {
  var server = fakeServer(WRITER);
  server.aiChoice = { provider: 'anthropic', model: 'claude-opus-5-5', updatedAt: 1 };
  server.aiKeys.anthropic = { key: standInKey(), savedAt: 1 };
  server.relayReply = { ok: true, status: 200, text: ANTHROPIC_REPLY };
  var ctx = open(server);
  await ready(ctx);
  var settings = ctx.App.getState().settings;
  assert.equal(settings.provider, 'anthropic');
  assert.equal(settings.model, 'claude-opus-5-5');
  assert.equal($(ctx, 'settingProvider').value, 'anthropic');
  assert.equal(hidden(ctx, 'aiStoredRow'), false);
  assert.match($(ctx, 'aiStoredStatus').textContent, /^Ready: your Anthropic key is kept on your account/);
  assert.equal(JSON.parse(ctx.win.localStorage.getItem('writeon_settings_v1')).provider, 'anthropic', 'kept on this device too');
  var direct = [];
  var serverFetch = ctx.win.fetch;
  ctx.win.fetch = function (url, init) {
    if (!/^\/api\//.test(url)) direct.push(url);
    return serverFetch(url, init);
  };
  $(ctx, 'testAiBtn').click();
  await settle();
  var relayed = server.calls.filter(function (c) { return c.key === 'POST /api/ai/relay'; });
  assert.equal(relayed.length, 1);
  assert.equal(relayed[0].body.provider, 'anthropic');
  assert.deepEqual(direct, []);
  assert.equal(puts(server).length, 0, 'following the account sends nothing back');
  await appDom.closeApp(ctx.dom);
});

test('an account with no choice yet takes this device\'s', async function () {
  var server = fakeServer(WRITER);
  var ctx = open(server, null, { provider: 'openai', model: 'gpt-5' });
  await ready(ctx);
  await ctx.App.getState().aiChoiceSent;
  assert.deepEqual(puts(server).map(function (c) { return c.body; }), [{ provider: 'openai', model: 'gpt-5' }]);
  assert.equal(ctx.App.getState().settings.provider, 'openai');
  await appDom.closeApp(ctx.dom);
});

test('while this device uses no provider with a kept key, Settings says which providers have one', async function () {
  var server = fakeServer(WRITER);
  server.aiChoice = { provider: 'none', model: '', updatedAt: 1 };
  server.aiKeys.anthropic = { key: standInKey(), savedAt: 1 };
  var ctx = open(server);
  await ready(ctx);
  assert.equal(hidden(ctx, 'aiStoredRow'), true);
  assert.equal(hidden(ctx, 'aiAccountNote'), false);
  assert.match($(ctx, 'aiAccountNote').textContent, /Kept on your account: an Anthropic key/);
  choose(ctx, 'anthropic');
  assert.equal(hidden(ctx, 'aiAccountNote'), true, 'the provider\'s own row says it now');
  await appDom.closeApp(ctx.dom);
});

test('a choice the account couldn\'t keep stays on this device and says so; a 401 signs out', async function () {
  var server = fakeServer(WRITER);
  server.aiChoice = { provider: 'none', model: '', updatedAt: 1 };
  var ctx = open(server);
  await ready(ctx);
  server.down = true;
  choose(ctx, 'gemini');
  await sent(ctx);
  assert.equal(ctx.App.getState().settings.provider, 'gemini');
  assert.match($(ctx, 'aiAccountNote').textContent, /kept on this device/);
  server.down = false;
  server.user = null;
  choose(ctx, 'openai');
  await sent(ctx);
  await settle(50);
  assert.equal(ctx.App.getState().settings.provider, 'openai');
  assert.equal(server.aiChoice.provider, 'none');
  assert.equal(hidden(ctx, 'aiAccountNote'), true, 'signed out: nothing about the account');
  assert.equal($(ctx, 'settingsAccountWho').textContent, 'No one is signed in on this device.');
  await appDom.closeApp(ctx.dom);
});

test('signed out, or opened as a file, the AI choice is never asked for or sent', async function () {
  var server = fakeServer(null);
  var ctx = open(server);
  await ready(ctx);
  choose(ctx, 'anthropic');
  await settle(1100);
  assert.equal(server.calls.filter(function (c) { return /settings\/ai/.test(c.key); }).length, 0);
  await appDom.closeApp(ctx.dom);

  var file = open(null, 'file:///write_on.html');
  var asked = [];
  file.win.fetch = function (url) { asked.push(url); return Promise.reject(new Error('offline')); };
  await ready(file);
  choose(file, 'anthropic');
  await settle(1100);
  assert.deepEqual(asked, []);
  await appDom.closeApp(file.dom);
});
