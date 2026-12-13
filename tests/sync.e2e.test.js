'use strict';

// Syncing drafts on the hosted app in jsdom (docs/adr/0006, W4b), against a stand-in for the
// server's drafts API: signed in, the drafts here go to the server (an untouched Welcome stays
// here) with their meta and without this device's Time-Lapse; another device's drafts and edits
// come back into the page; a draft changed in both places is kept twice; a deletion here is sent;
// a session that ended on the server leaves everything here; signed out, nothing is synced. The
// real server in Chromium: sync.journey.test.js.
var test = require('node:test');
var assert = require('node:assert/strict');
var appDom = require('./helpers/app-dom.js');

var WRITER = { id: 'u1', name: 'Writer', admin: false };

/** The server's drafts in memory, behind a fetch; `user` null means signed out. */
function fakeServer(user) {
  var s = { user: user, drafts: {}, calls: [], next: 1 };
  function reply(status, json) {
    return Promise.resolve({ status: status, text: function () { return Promise.resolve(JSON.stringify(json)); } });
  }
  function idOf(route) { return decodeURIComponent(/id=([^&]*)/.exec(route)[1]); }
  s.save = function (body) {
    var d = s.drafts[body.id];
    if (body.id && !d) return [404, { error: 'not_found' }];
    if (d && body.base !== d.head) return [409, { error: 'conflict', draft: { id: d.id, head: d.head } }];
    var id = body.id || 'S' + s.next;
    s.drafts[id] = { id: id, head: 'v' + s.next, title: body.title, text: body.text, meta: body.meta, updatedAt: 1700000000000 + s.next };
    s.next += 1;
    return [body.id ? 200 : 201, { draft: { id: id, head: s.drafts[id].head } }];
  };
  var drafts = {
    'GET /api/drafts': function () {
      return [200, { drafts: Object.keys(s.drafts).map(function (id) { return { id: id, title: s.drafts[id].title, head: s.drafts[id].head }; }) }];
    },
    'POST /api/drafts': function (body) { return s.save(body); },
    'GET /api/drafts/draft': function (body, route) {
      var d = s.drafts[idOf(route)];
      return d ? [200, { draft: JSON.parse(JSON.stringify(d)) }] : [404, { error: 'not_found' }];
    },
    'DELETE /api/drafts/draft': function (body, route) {
      delete s.drafts[idOf(route)];
      return [200, { deleted: true }];
    }
  };
  s.fetch = function (route, init) {
    var key = init.method + ' ' + route.split('?')[0];
    var body = init.body ? JSON.parse(init.body) : undefined;
    s.calls.push({ key: key, body: body, headers: init.headers });
    if (s.down) return Promise.reject(new TypeError('Failed to fetch'));
    if (key === 'GET /api/health') return reply(200, { status: 'ok', version: '1' });
    if (key === 'GET /api/session') return reply(200, { user: s.user });
    if (key === 'POST /api/auth/signout') { s.user = null; return reply(200, { ok: true }); }
    if (!s.user) return reply(401, { error: 'not_signed_in' });
    var answer = drafts[key] ? drafts[key](body, route) : [404, { error: 'not_found' }];
    return reply(answer[0], answer[1]);
  };
  s.texts = function () {
    return Object.keys(s.drafts).map(function (id) { return s.drafts[id].text; });
  };
  s.draftCalls = function () {
    return s.calls.filter(function (c) { return /drafts/.test(c.key); });
  };
  return s;
}

function open(server, url) {
  var dom = appDom.openApp({
    url: url || 'http://localhost/',
    beforeParse: function (win) {
      appDom.stubBrowserServices(win);
      if (server) win.fetch = server.fetch;
    }
  });
  var win = dom.window;
  return { dom: dom, win: win, doc: win.document, App: win.WriteOnApp };
}

function settle() { return new Promise(function (resolve) { setTimeout(resolve, 20); }); }
async function ready(ctx) {
  await ctx.App.getState().accountReady;
  await ctx.App.syncNow();
  await settle();
}

/** A new draft here with `words` in it, as if typed. */
function write(ctx, words) {
  ctx.App.createNewDraft();
  var doc = ctx.App.getDoc();
  doc.blocks[1].variants[0] = words;
  return doc;
}

function titles(ctx) {
  return ctx.App.getState().docs.map(function (d) { return d.title; });
}

test('signed in, the drafts here go to the server with their meta, and an untouched Welcome stays here', async function () {
  var server = fakeServer(WRITER);
  var ctx = open(server);
  await ready(ctx);
  assert.deepEqual(server.texts(), [], 'the Welcome draft isn\'t sent');
  var doc = write(ctx, 'A first line, written here.');
  doc.meta.brief = { audience: 'Editors' };
  doc.meta.historySnapshots.push({ label: 'local only' });
  await ctx.App.syncNow();
  var sent = server.draftCalls().filter(function (c) { return c.key === 'POST /api/drafts'; })[0];
  assert.equal(sent.headers['X-Write-On'], '1');
  assert.match(sent.body.text, /A first line, written here\./);
  assert.deepEqual(sent.body.meta.brief, { audience: 'Editors' });
  assert.equal('historySnapshots' in sent.body.meta, false, 'this device\'s Time-Lapse stays here');
  assert.equal('sessionStats' in sent.body.meta, false);
  assert.match(ctx.doc.getElementById('accountSyncStatus').textContent, /^Drafts synced at \d\d:\d\d\.$/);
  var book = JSON.parse(ctx.win.localStorage.getItem('writeon_sync_v1'));
  assert.deepEqual(Object.keys(book), ['u1']);
  assert.equal(book.u1.map[doc.id].id, 'S1');

  // An edit is saved on its version; nothing changed, nothing is sent.
  doc.blocks[1].variants[0] = 'A first line, better.';
  await ctx.App.syncNow();
  assert.match(server.drafts.S1.text, /better/);
  var before = server.calls.length;
  await ctx.App.syncNow();
  assert.deepEqual(server.calls.slice(before).map(function (c) { return c.key; }), ['GET /api/drafts']);
  await appDom.closeApp(ctx.dom);
});

test('another device\'s drafts and edits come into the page; edited in both places, both are kept', async function () {
  var server = fakeServer(WRITER);
  server.save({ title: 'From the phone', text: '# From the phone\n\nWritten on the train.', meta: { brief: { goal: 'Sell it' } } });
  var ctx = open(server);
  await ready(ctx);
  assert.ok(titles(ctx).indexOf('From the phone') !== -1, titles(ctx).join());
  var pulled = ctx.App.getState().docs.filter(function (d) { return d.title === 'From the phone'; })[0];
  assert.equal(JSON.stringify(pulled.meta.brief), '{"goal":"Sell it"}');
  assert.equal(pulled.meta.historySnapshots.length, 0, 'Time-Lapse here starts empty');

  // Edited on the phone while the page is open here: the open draft shows it.
  ctx.App.switchDraft(pulled.id);
  server.save({ id: 'S1', base: server.drafts.S1.head, title: 'From the phone', text: '# From the phone\n\nWritten on the train, then the bus.', meta: {} });
  await ctx.App.syncNow();
  assert.match(ctx.doc.getElementById('editorContainer').textContent, /then the bus/);
  assert.equal(ctx.App.getDoc().id, pulled.id, 'the same draft, updated');

  // Edited in both places: this one stays as it is, the phone's is kept beside it.
  ctx.App.getDoc().blocks[1].variants[0] = 'Rewritten here.';
  server.save({ id: 'S1', base: server.drafts.S1.head, title: 'From the phone', text: '# From the phone\n\nRewritten on the phone.', meta: {} });
  await ctx.App.syncNow();
  var texts = ctx.App.getState().docs.map(function (d) { return d.blocks.map(function (b) { return b.variants[0]; }).join(' '); }).join(' | ');
  assert.match(texts, /Rewritten here\./);
  assert.match(texts, /Rewritten on the phone\./);
  assert.match(ctx.doc.getElementById('toastContainer').textContent, /both kept/);
  await ctx.App.syncNow();
  assert.equal(server.texts().filter(function (t) { return /Rewritten/.test(t); }).length, 2, 'and both are on the server');
  await appDom.closeApp(ctx.dom);
});

test('a draft deleted here is deleted on the server', async function () {
  var server = fakeServer(WRITER);
  var ctx = open(server);
  await ready(ctx);
  var doc = write(ctx, 'Short-lived.');
  await ctx.App.syncNow();
  assert.equal(server.texts().length, 1);
  ctx.doc.getElementById('draftsMenuBtn').click();
  ctx.doc.querySelector('[aria-label="Delete draft ' + doc.title + '"]').click();
  await ctx.App.syncNow();
  assert.deepEqual(server.texts(), []);
  assert.equal(titles(ctx).indexOf(doc.title), -1);
  await appDom.closeApp(ctx.dom);
});

test('a session that ended on the server leaves the drafts here and offers sign-in', async function () {
  var server = fakeServer(WRITER);
  var ctx = open(server);
  await ready(ctx);
  write(ctx, 'Kept here.');
  server.user = null;
  await ctx.App.syncNow();
  assert.equal(ctx.doc.getElementById('accountBtn').textContent, 'Sign in');
  assert.match(ctx.doc.getElementById('toastContainer').textContent, /signed out/);
  assert.ok(ctx.App.getState().docs.some(function (d) { return /Kept here/.test(d.blocks[1] && d.blocks[1].variants[0]); }));
  var before = server.calls.length;
  await ctx.App.syncNow();
  assert.equal(server.calls.length, before, 'signed out, nothing is synced');
  await appDom.closeApp(ctx.dom);
});

test('signing out stops syncing; signed out at boot nothing is synced', async function () {
  var server = fakeServer(WRITER);
  var ctx = open(server);
  await ready(ctx);
  ctx.doc.getElementById('accountSignOutBtn').click();
  await settle();
  assert.equal(ctx.doc.getElementById('accountSyncStatus').textContent, '');
  var before = server.draftCalls().length;
  write(ctx, 'After signing out.');
  await ctx.App.syncNow();
  assert.equal(server.draftCalls().length, before);
  await appDom.closeApp(ctx.dom);

  var out = fakeServer(null);
  var ctx2 = open(out);
  await ready(ctx2);
  assert.deepEqual(out.draftCalls(), []);
  await appDom.closeApp(ctx2.dom);
});

test('the server unreachable mid-way: the status says so and the drafts stay here', async function () {
  var server = fakeServer(WRITER);
  var ctx = open(server);
  await ready(ctx);
  server.down = true;
  write(ctx, 'Written offline.');
  await ctx.App.syncNow();
  assert.match(ctx.doc.getElementById('accountSyncStatus').textContent, /^Offline/);
  server.down = false;
  await ctx.App.syncNow();
  assert.match(server.texts().join(), /Written offline\./, 'and they go when it\'s back');
  await appDom.closeApp(ctx.dom);
});
