'use strict';

// Settings' Connections in jsdom (src/readwise-ui.js, docs/adr/0070), against the stand-in server:
// opened as a file or signed out the section is not there and nothing is asked; signed in on the
// hosted app a writer pastes their token, connects, sees the counts, and disconnects; a refused
// token and a failing server are said under the row; the token stays in no field, no storage and
// no request but the one to this app's own server. The real server with a stand-in Readwise, in
// Chromium: readwise.journey.test.js. Tokens here are dummies made per run.
var test = require('node:test');
var assert = require('node:assert/strict');
var appDom = require('./helpers/app-dom.js');
var fakeServer = require('./helpers/fake-drafts-server.js').fakeServer;

var WRITER = { id: 'u1', name: 'Writer', admin: false };

function dummy() {
  return 'DUMMY-NOT-A-TOKEN-' + Math.random().toString(36).slice(2) + Date.now().toString(36);
}

function open(server, url) {
  return appDom.open({ url: url, beforeParse: function (win) { if (server) win.fetch = server.fetch; } });
}

function settle() { return new Promise(function (resolve) { setTimeout(resolve, 20); }); }

async function ready(ctx) {
  await ctx.App.getState().accountReady;
  await ctx.App.getState().aiKeysReady;
  await ctx.App.getState().readwiseReady;
  await settle();
}

function $(ctx, id) { return ctx.doc.getElementById(id); }

function hidden(ctx, id) { return $(ctx, id).classList.contains('wo-hidden'); }

async function click(ctx, id) {
  $(ctx, id).click();
  await ctx.App.getState().readwiseReady;
  await settle();
}

function openConnections(ctx) {
  $(ctx, 'settingsBtn').click();
  $(ctx, 'settingsTab-connections').click();
}

function readwiseCalls(server) {
  return server.calls.filter(function (c) { return /readwise/.test(c.key); }).map(function (c) { return c.key; });
}

function stored(ctx) {
  var out = [];
  for (var i = 0; i < ctx.win.localStorage.length; i += 1) out.push(ctx.win.localStorage.getItem(ctx.win.localStorage.key(i)));
  return out.join('\n');
}

test('opened as a file, Settings has no Connections and nothing is fetched', async function () {
  var ctx = open(null, 'file:///write_on.html');
  var asked = [];
  ctx.win.fetch = function (url) { asked.push(url); return Promise.reject(new Error('offline')); };
  await ready(ctx);
  assert.equal(hidden(ctx, 'settingsTab-connections'), true);
  assert.equal(hidden(ctx, 'settingsPanel-connections'), true);
  assert.equal(hidden(ctx, 'fromReadwiseBtn'), true, 'nor "From Readwise…" in the Sources tab');
  assert.deepEqual(asked, []);
  await appDom.closeApp(ctx.dom);
});

test('on the hosted app signed out, there is no Connections and Readwise\'s status is not asked', async function () {
  var server = fakeServer(null);
  var ctx = open(server);
  await ready(ctx);
  assert.equal(hidden(ctx, 'settingsTab-connections'), true);
  assert.equal(hidden(ctx, 'fromReadwiseBtn'), true);
  assert.deepEqual(readwiseCalls(server), []);
  await appDom.closeApp(ctx.dom);
});

test('signed in, a writer connects Readwise with their token, sees the counts, and disconnects', async function () {
  var server = fakeServer(WRITER);
  var token = dummy();
  server.readwiseTokens = [token];
  var ctx = open(server);
  await ready(ctx);
  assert.equal(hidden(ctx, 'settingsTab-connections'), false);
  assert.deepEqual(readwiseCalls(server), ['GET /api/readwise']);
  openConnections(ctx);
  assert.equal(hidden(ctx, 'settingsPanel-connections'), false);
  assert.equal($(ctx, 'settingsTab-connections').textContent, 'Connections');
  assert.equal(hidden(ctx, 'readwiseConnect'), false);
  assert.equal(hidden(ctx, 'readwiseConnected'), true);
  assert.equal($(ctx, 'readwiseToken').type, 'password');
  assert.equal(ctx.doc.querySelector('label[for="readwiseToken"]').textContent, 'Access token');
  var link = $(ctx, 'readwiseTokenLink');
  assert.deepEqual([link.textContent, link.getAttribute('href'), link.target, link.rel], ['Where to find your token', 'https://readwise.io/access_token', '_blank', 'noopener noreferrer']);
  assert.equal($(ctx, 'readwiseKept').textContent, 'Kept on the server, encrypted. Never sent back to this page. Disconnect removes it.');

  $(ctx, 'readwiseToken').value = token;
  await click(ctx, 'readwiseConnectBtn');
  assert.equal(hidden(ctx, 'readwiseConnect'), true);
  assert.equal(hidden(ctx, 'readwiseConnected'), false);
  assert.equal($(ctx, 'readwiseLine').textContent, 'Connected · 1,284 highlights in 212 sources');
  assert.match($(ctx, 'readwiseKept').textContent, /Disconnect removes it; the cards in your essays stay\.$/);
  assert.equal($(ctx, 'readwiseToken').value, '', 'the token is cleared from its box');
  assert.equal(ctx.doc.activeElement.id, 'readwiseDisconnectBtn');
  assert.equal($(ctx, 'readwiseStatus').textContent, '');
  var sent = server.calls.filter(function (c) { return c.body && JSON.stringify(c.body).indexOf(token) !== -1; });
  assert.deepEqual(sent.map(function (c) { return c.route; }), ['/api/readwise'], 'the token went to this app\'s own server, once');
  assert.equal(stored(ctx).indexOf(token), -1, 'and into no storage');
  assert.equal(ctx.doc.documentElement.outerHTML.indexOf(token), -1, 'and is nowhere in the page');

  await click(ctx, 'readwiseDisconnectBtn');
  assert.equal(server.readwise.connected, false);
  assert.equal(hidden(ctx, 'readwiseConnect'), false);
  assert.equal(hidden(ctx, 'readwiseConnected'), true);
  assert.match($(ctx, 'readwiseStatus').textContent, /^Disconnected\./);
  assert.equal(ctx.doc.activeElement.id, 'readwiseToken');
  await appDom.closeApp(ctx.dom);
});

test('an account already connected says so when the page opens; Enter in the token\'s box connects', async function () {
  var server = fakeServer(WRITER);
  server.readwise = { connected: true, connectedAt: 1, sources: null, highlights: null };
  var ctx = open(server);
  await ready(ctx);
  openConnections(ctx);
  assert.equal(hidden(ctx, 'readwiseConnected'), false);
  assert.equal($(ctx, 'readwiseLine').textContent, 'Connected', 'no counts until the library has been read');
  await click(ctx, 'readwiseDisconnectBtn');
  var token = dummy();
  server.readwiseTokens = [token];
  $(ctx, 'readwiseToken').value = token;
  var enter = new ctx.win.KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true });
  $(ctx, 'readwiseToken').dispatchEvent(enter);
  assert.equal(enter.defaultPrevented, true);
  $(ctx, 'readwiseToken').dispatchEvent(new ctx.win.KeyboardEvent('keydown', { key: 'a', bubbles: true }));
  await ctx.App.getState().readwiseReady;
  await settle();
  assert.equal(server.readwise.connected, true);
  assert.equal(readwiseCalls(server).filter(function (k) { return k === 'PUT /api/readwise'; }).length, 1, 'another key sends nothing');
  await appDom.closeApp(ctx.dom);
});

test('a refused token, an empty box and a failing server are said under the row, and the box keeps the focus', async function () {
  var server = fakeServer(WRITER);
  var ctx = open(server);
  await ready(ctx);
  openConnections(ctx);
  await click(ctx, 'readwiseConnectBtn');
  assert.equal($(ctx, 'readwiseStatus').textContent, 'Paste your Readwise access token first.');
  assert.equal($(ctx, 'readwiseStatus').getAttribute('role'), 'status');
  $(ctx, 'readwiseToken').value = dummy();
  await click(ctx, 'readwiseConnectBtn');
  assert.match($(ctx, 'readwiseStatus').textContent, /^Readwise refused this token\./);
  assert.equal(hidden(ctx, 'readwiseConnect'), false);
  assert.equal(ctx.doc.activeElement.id, 'readwiseToken');
  assert.equal($(ctx, 'readwiseConnectBtn').disabled, false);
  server.readwiseFails = [503, 'readwise_busy'];
  await click(ctx, 'readwiseConnectBtn');
  assert.match($(ctx, 'readwiseStatus').textContent, /asking for a pause/);
  await appDom.closeApp(ctx.dom);
});

test('a Disconnect the server could not do leaves the connection shown and says why', async function () {
  var server = fakeServer(WRITER);
  server.readwise = { connected: true, connectedAt: 1, sources: 3, highlights: 7 };
  var ctx = open(server);
  await ready(ctx);
  openConnections(ctx);
  server.readwiseFails = [500, 'server_error'];
  await click(ctx, 'readwiseDisconnectBtn');
  assert.equal(hidden(ctx, 'readwiseConnected'), false);
  assert.equal($(ctx, 'readwiseStatus').textContent, 'Something went wrong (500). Try again.');
  await appDom.closeApp(ctx.dom);
});

test('a session the server ended: Connections goes, Settings shows Account, and the next writer starts clean', async function () {
  var server = fakeServer(WRITER);
  server.readwise = { connected: true, connectedAt: 1, sources: 3, highlights: 7 };
  var ctx = open(server);
  await ready(ctx);
  openConnections(ctx);
  assert.equal($(ctx, 'readwiseLine').textContent, 'Connected · 7 highlights in 3 sources');
  server.user = null;
  await click(ctx, 'readwiseDisconnectBtn');
  assert.equal(hidden(ctx, 'settingsTab-connections'), true);
  assert.equal(hidden(ctx, 'settingsPanel-connections'), true);
  assert.equal($(ctx, 'settingsTab-account').getAttribute('aria-selected'), 'true');
  assert.equal($(ctx, 'readwiseLine').textContent, '', 'nothing of the connection stays on the page');
  await appDom.closeApp(ctx.dom);
});
