'use strict';

// A key kept on the server reads as ready (issue #23, W13; the owner's decision of 15 December 2026),
// in jsdom against the stand-in server. Signed in with a key kept for the chosen provider, Settings,
// AI shows no empty key box but a ready line with Replace key… (the box again, with Save to your
// account and Cancel) and Remove key from your account (which asks first); signed in without one, the
// box with a plain line and Save to your account; signed out and opened as a file, as before.
// Keys here are stand-ins made per run.
var test = require('node:test');
var assert = require('node:assert/strict');
var appDom = require('./helpers/app-dom.js');
var fakeServer = require('./helpers/fake-drafts-server.js').fakeServer;

var WRITER = { id: 'u1', name: 'Writer', admin: false };
var READY = 'Ready: your Anthropic key is kept on your account, so AI works on every device you sign in on. Nothing else to do.';
var ADD = 'Paste a key to use AI. Keep it on your account to use it on every device.';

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

function settle() { return new Promise(function (resolve) { setTimeout(resolve, 20); }); }

async function ready(ctx) {
  await ctx.App.getState().accountReady;
  await ctx.App.getState().aiKeysReady;
  await settle();
}

function $(ctx, id) { return ctx.doc.getElementById(id); }

function hidden(ctx, id) { return $(ctx, id).classList.contains('wo-hidden'); }

function shown(ctx, ids) { return ids.filter(function (id) { return !hidden(ctx, id); }); }

var ACTIONS = ['aiStoreKeyBtn', 'aiCancelReplaceBtn', 'aiReplaceKeyBtn', 'aiDeleteStoredKeyBtn', 'aiRemoveConfirm'];

function typeKey(ctx, key) {
  $(ctx, 'settingApiKey').value = key;
  $(ctx, 'settingApiKey').dispatchEvent(new ctx.win.Event('input', { bubbles: true }));
}

async function click(ctx, id) {
  $(ctx, id).click();
  await ctx.App.getState().aiKeysReady;
  await settle();
}

function deletes(server) {
  return server.calls.filter(function (c) { return /^DELETE \/api\/ai-keys/.test(c.key); });
}

test('a key kept for the chosen provider reads as ready: no empty key box, a tick, Replace and Remove', async function () {
  var server = fakeServer(WRITER);
  server.aiKeys.anthropic = { key: standInKey(), savedAt: 1 };
  var ctx = open(server, null, { provider: 'anthropic' });
  await ready(ctx);
  assert.equal(hidden(ctx, 'aiKeyRow'), true, 'no empty key box');
  assert.equal(hidden(ctx, 'aiStoredRow'), false);
  assert.equal(hidden(ctx, 'aiStoredTick'), false);
  assert.equal($(ctx, 'aiStoredStatus').textContent, READY);
  assert.deepEqual(shown(ctx, ACTIONS), ['aiReplaceKeyBtn', 'aiDeleteStoredKeyBtn']);
  assert.equal($(ctx, 'aiReplaceKeyBtn').textContent, 'Replace key…');
  assert.equal($(ctx, 'aiDeleteStoredKeyBtn').textContent, 'Remove key from your account');
  await click(ctx, 'settingsBtn');
  await click(ctx, 'settingsTab-ai');
  assert.equal(hidden(ctx, 'aiModelRow'), false, 'the model row stays');
  assert.equal(hidden(ctx, 'aiKeyRow'), true, 'opening Settings keeps it ready');
  assert.match($(ctx, 'aiKeysNote').textContent, /Keys kept on your account are encrypted on Write_On’s server and never sent back to this page/);
  assert.doesNotMatch($(ctx, 'aiKeysNote').textContent, /kept for this tab only/);
  await appDom.closeApp(ctx.dom);
});

test('Replace key… shows the key box with Save to your account and Cancel; saving replaces the kept key', async function () {
  var server = fakeServer(WRITER);
  server.aiKeys.anthropic = { key: standInKey(), savedAt: 1 };
  var ctx = open(server, null, { provider: 'anthropic' });
  await ready(ctx);
  await click(ctx, 'aiReplaceKeyBtn');
  assert.equal(hidden(ctx, 'aiKeyRow'), false);
  assert.equal(ctx.doc.activeElement, $(ctx, 'settingApiKey'));
  assert.equal(hidden(ctx, 'aiStoredTick'), true);
  assert.match($(ctx, 'aiStoredStatus').textContent, /^Paste the new key above, then save it to your account\./);
  assert.deepEqual(shown(ctx, ACTIONS), ['aiStoreKeyBtn', 'aiCancelReplaceBtn']);
  assert.equal($(ctx, 'aiStoreKeyBtn').textContent, 'Save to your account');

  await click(ctx, 'aiCancelReplaceBtn');
  assert.equal(hidden(ctx, 'aiKeyRow'), true, 'Cancel goes back to ready');
  assert.equal($(ctx, 'aiStoredStatus').textContent, READY);
  assert.equal(ctx.doc.activeElement, $(ctx, 'aiReplaceKeyBtn'));

  await click(ctx, 'aiReplaceKeyBtn');
  var key = standInKey();
  typeKey(ctx, key);
  await click(ctx, 'aiStoreKeyBtn');
  assert.equal(server.aiKeys.anthropic.key, key);
  assert.equal(hidden(ctx, 'aiKeyRow'), true);
  assert.equal($(ctx, 'aiStoredStatus').textContent, READY);
  await appDom.closeApp(ctx.dom);
});

test('Remove key from your account asks first; Cancel keeps it, yes removes it and the key box comes back', async function () {
  var server = fakeServer(WRITER);
  server.aiKeys.anthropic = { key: standInKey(), savedAt: 1 };
  var ctx = open(server, null, { provider: 'anthropic' });
  await ready(ctx);
  await click(ctx, 'aiDeleteStoredKeyBtn');
  assert.equal(hidden(ctx, 'aiRemoveConfirm'), false);
  assert.match($(ctx, 'aiRemoveConfirmText').textContent, /^Remove your Anthropic key from your account\?/);
  assert.equal(ctx.doc.activeElement, $(ctx, 'aiRemoveNoBtn'));
  assert.equal(deletes(server).length, 0, 'nothing removed before the yes');

  await click(ctx, 'aiRemoveNoBtn');
  assert.equal(hidden(ctx, 'aiRemoveConfirm'), true);
  assert.ok(server.aiKeys.anthropic, 'still kept');
  assert.equal(ctx.doc.activeElement, $(ctx, 'aiDeleteStoredKeyBtn'));

  await click(ctx, 'aiDeleteStoredKeyBtn');
  await click(ctx, 'aiRemoveYesBtn');
  assert.equal(server.aiKeys.anthropic, undefined);
  assert.equal(deletes(server).length, 1);
  assert.equal(hidden(ctx, 'aiRemoveConfirm'), true);
  assert.equal(hidden(ctx, 'aiKeyRow'), false, 'the key box is back');
  assert.equal($(ctx, 'aiStoredStatus').textContent, ADD);
  await appDom.closeApp(ctx.dom);
});

test('choosing another provider drops a half-made Replace or Remove', async function () {
  var server = fakeServer(WRITER);
  server.aiKeys.anthropic = { key: standInKey(), savedAt: 1 };
  server.aiKeys.openai = { key: standInKey(), savedAt: 2 };
  var ctx = open(server, null, { provider: 'anthropic' });
  await ready(ctx);
  await click(ctx, 'aiDeleteStoredKeyBtn');
  $(ctx, 'settingProvider').value = 'openai';
  $(ctx, 'settingProvider').dispatchEvent(new ctx.win.Event('change', { bubbles: true }));
  assert.equal(hidden(ctx, 'aiRemoveConfirm'), true);
  assert.match($(ctx, 'aiStoredStatus').textContent, /^Ready: your OpenAI key/);
  await appDom.closeApp(ctx.dom);
});

test('signed in with no key kept for the provider: the key box, a plain line and Save to your account', async function () {
  var server = fakeServer(WRITER);
  var ctx = open(server, null, { provider: 'anthropic' });
  await ready(ctx);
  assert.equal(hidden(ctx, 'aiKeyRow'), false);
  assert.equal(hidden(ctx, 'aiStoredTick'), true);
  assert.equal($(ctx, 'aiStoredStatus').textContent, ADD);
  assert.deepEqual(shown(ctx, ACTIONS), ['aiStoreKeyBtn']);
  assert.equal($(ctx, 'aiStoreKeyBtn').textContent, 'Save to your account');
  assert.match($(ctx, 'aiKeysNote').textContent, /unless you choose Save to your account/);

  var key = standInKey();
  typeKey(ctx, key);
  await click(ctx, 'aiStoreKeyBtn');
  assert.equal(server.aiKeys.anthropic.key, key);
  assert.equal(hidden(ctx, 'aiKeyRow'), true, 'saved, it reads as ready');
  assert.equal($(ctx, 'aiStoredStatus').textContent, READY);
  await appDom.closeApp(ctx.dom);
});

test('signed out on the hosted app, and opened as a file: the session-only key box and its note, unchanged', async function () {
  var out = open(fakeServer(null), null, { provider: 'anthropic' });
  await ready(out);
  assert.equal(hidden(out, 'aiKeyRow'), false);
  assert.equal(hidden(out, 'aiStoredRow'), true);
  assert.match($(out, 'aiKeysNote').textContent, /credentials are kept in memory for this tab only and are not written to browser storage\.$/);
  await appDom.closeApp(out.dom);

  var file = open(null, 'file:///write_on.html');
  await ready(file);
  $(file, 'settingProvider').value = 'anthropic';
  $(file, 'settingProvider').dispatchEvent(new file.win.Event('change', { bubbles: true }));
  assert.equal(hidden(file, 'aiKeyRow'), false);
  assert.equal(hidden(file, 'aiStoredRow'), true);
  assert.equal($(file, 'aiKeysNote').textContent, 'The built-in rules work offline. With a provider chosen below, what you ask the AI about is sent to it. Optional API and publishing credentials are kept in memory for this tab only and are not written to browser storage.');
  await appDom.closeApp(file.dom);
});
