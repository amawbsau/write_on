'use strict';

// The Write_On page in the Publish dialog, in jsdom (issue #158, PP1; docs/adr/0023), against the
// stand-in server: the third tab shows only on the hosted app with someone signed in; the first
// publish claims the @name and shows the page's address with a copy button; publishing again keeps
// the address; Unpublish takes it down; a taken @name and a failure say so and change nothing; and
// the Ghost and LinkedIn tabs are as they were. Chromium and the real server: publish-page.journey.test.js.
var test = require('node:test');
var assert = require('node:assert/strict');
var appDom = require('./helpers/app-dom.js');
var fakeServer = require('./helpers/fake-drafts-server.js').fakeServer;

var WRITER = { id: 'u1', name: 'Writer', admin: false };

function open(server, url) {
  var doc = {
    id: 'doc-a', title: 'On walking', updatedAt: 2, overflow: [], meta: {},
    blocks: [
      { id: 'b0', type: 'h1', variants: ['On walking'], activeVariant: 0 },
      { id: 'b1', type: 'p', variants: ['Steps^[a side note] and more.'], activeVariant: 0 }
    ]
  };
  var dom = appDom.openApp({
    url: url || 'http://localhost/',
    // A file has no storage of its own in jsdom: it opens on the starter draft.
    storage: url ? undefined : { writeon_docs_v1: JSON.stringify({ activeDocId: 'doc-a', docs: [doc] }) },
    beforeParse: function (win) {
      appDom.stubBrowserServices(win);
      if (server) win.fetch = server.fetch;
    }
  });
  var win = dom.window;
  return { dom: dom, win: win, doc: win.document, App: win.WriteOnApp };
}

function settle(ms) { return new Promise(function (resolve) { setTimeout(resolve, ms || 20); }); }

function $(ctx, id) { return ctx.doc.getElementById(id); }

function hidden(ctx, id) { return $(ctx, id).classList.contains('wo-hidden'); }

async function ready(ctx) {
  await ctx.App.getState().accountReady;
  if (ctx.App.syncNow) await ctx.App.syncNow();
  await settle();
}

async function openPublish(ctx) {
  $(ctx, 'publishModalBtn').click();
  await ctx.App.getState().pagesReady;
  await settle();
}

async function press(ctx, id) {
  $(ctx, id).click();
  await ctx.App.getState().pageSent;
  await settle();
}

function sent(server, key) {
  return server.calls.filter(function (c) { return c.key === key; });
}

test('signed in on the hosted app: claim an @name, publish, copy the address, publish again, unpublish', async function () {
  var server = fakeServer(WRITER);
  var ctx = open(server);
  try {
    await ready(ctx);
    await openPublish(ctx);
    assert.equal(hidden(ctx, 'pubTabPage'), false, 'the third tab shows');
    assert.equal($(ctx, 'pubTabPage').textContent, 'Write_On page');
    assert.equal(hidden(ctx, 'pubPanelPage'), true, 'Ghost stays the first tab');
    $(ctx, 'pubTabPage').click();
    assert.equal(hidden(ctx, 'pubPanelPage'), false);
    assert.equal(hidden(ctx, 'pubPanelGhost'), true);
    assert.equal(hidden(ctx, 'pubPanelLinkedin'), true);
    assert.equal($(ctx, 'pubPanelPage').querySelector('#publishPreflight') !== null || hidden(ctx, 'publishPreflight'), true);
    assert.equal(hidden(ctx, 'pageHandleRow'), false, 'no @name yet: asked for at the first publish');
    assert.match($(ctx, 'pageStatusLine').textContent, /Not published/);
    assert.equal(hidden(ctx, 'pageUnpublishBtn'), true);
    assert.equal($(ctx, 'pagePublishBtn').textContent, 'Publish');
    assert.equal(sent(server, 'POST /api/pages').length, 0, 'nothing sent on opening');

    $(ctx, 'pageHandleInput').value = '@Walker';
    await press(ctx, 'pagePublishBtn');
    assert.deepEqual(sent(server, 'PUT /api/pages/handle')[0].body, { handle: 'walker' });
    var post = sent(server, 'POST /api/pages')[0];
    assert.deepEqual(Object.keys(post.body).sort(), ['draftId', 'html', 'slug', 'title']);
    assert.equal(post.body.title, 'On walking');
    assert.equal(post.body.slug, 'on-walking');
    assert.equal(post.body.draftId, server.pages.list[0].draftId);
    assert.match(post.body.html, /<span class="sidenote">a side note<\/span>/);
    assert.equal(post.headers['X-Write-On'], '1');
    assert.equal(hidden(ctx, 'pageHandleRow'), true, 'the @name is claimed');
    assert.equal(hidden(ctx, 'pageAddressRow'), false);
    assert.equal($(ctx, 'pageAddressLink').textContent, 'http://localhost/@walker/on-walking');
    assert.equal($(ctx, 'pageAddressLink').getAttribute('href'), 'http://localhost/@walker/on-walking');
    assert.match($(ctx, 'pageStatusLine').textContent, /^Published .* only when you publish again/);
    assert.match($(ctx, 'pagePublishResult').textContent, /Published/);
    assert.equal($(ctx, 'pagePublishBtn').textContent, 'Publish again');
    assert.equal(hidden(ctx, 'pageUnpublishBtn'), false);

    $(ctx, 'pageCopyBtn').click();
    await settle();
    assert.equal(await ctx.win.navigator.clipboard.readText(), 'http://localhost/@walker/on-walking');

    await press(ctx, 'pagePublishBtn');
    assert.equal(sent(server, 'PUT /api/pages/handle').length, 1, 'claimed once');
    assert.equal(sent(server, 'POST /api/pages').length, 2);
    assert.match($(ctx, 'pagePublishResult').textContent, /same address/);
    assert.equal($(ctx, 'pageAddressLink').textContent, 'http://localhost/@walker/on-walking');

    await press(ctx, 'pageUnpublishBtn');
    assert.equal(sent(server, 'DELETE /api/pages/page')[0].route, '/api/pages/page?draftId=' + encodeURIComponent(post.body.draftId));
    assert.match($(ctx, 'pageStatusLine').textContent, /Unpublished/);
    assert.match($(ctx, 'pagePublishResult').textContent, /gone/);
    assert.equal(hidden(ctx, 'pageUnpublishBtn'), true);
    assert.equal($(ctx, 'pagePublishBtn').textContent, 'Publish again');
  } finally { await appDom.closeApp(ctx.dom); }
});

test('opened again, the dialog shows the draft\'s page as the server has it', async function () {
  var server = fakeServer(WRITER);
  var ctx = open(server);
  try {
    await ready(ctx);
    server.pages.handle = 'walker';
    $(ctx, 'publishModalBtn').click();
    await ctx.App.getState().pagesReady;
    $(ctx, 'pubTabPage').click();
    $(ctx, 'pagePublishBtn').click();
    await ctx.App.getState().pageSent;
    $(ctx, 'closePublishModalBtn').click();
    await openPublish(ctx);
    assert.equal(hidden(ctx, 'pageHandleRow'), true);
    assert.equal($(ctx, 'pageAddressLink').textContent, 'http://localhost/@walker/on-walking');
    assert.equal(sent(server, 'GET /api/pages').length, 2, 'asked each time it opens');
  } finally { await appDom.closeApp(ctx.dom); }
});

test('a taken @name or a server that can\'t be reached says so, publishes nothing and keeps the buttons', async function () {
  var server = fakeServer(WRITER);
  var ctx = open(server);
  try {
    await ready(ctx);
    await openPublish(ctx);
    $(ctx, 'pubTabPage').click();
    $(ctx, 'pageHandleInput').value = 'taken';
    await press(ctx, 'pagePublishBtn');
    assert.match($(ctx, 'pagePublishResult').textContent, /taken/);
    assert.equal(sent(server, 'POST /api/pages').length, 0);
    assert.equal(ctx.doc.activeElement, $(ctx, 'pageHandleInput'));
    assert.equal($(ctx, 'pagePublishBtn').disabled, false);
    $(ctx, 'pageHandleInput').value = 'a';
    await press(ctx, 'pagePublishBtn');
    assert.match($(ctx, 'pagePublishResult').textContent, /2 to 30/);
    $(ctx, 'pageHandleInput').value = 'walker';
    server.down = true;
    await press(ctx, 'pagePublishBtn');
    assert.match($(ctx, 'pagePublishResult').textContent, /Can’t reach/);
    server.down = false;
    await press(ctx, 'pagePublishBtn');
    server.user = null;
    await press(ctx, 'pagePublishBtn');
    assert.match($(ctx, 'pagePublishResult').textContent, /signed out/);
  } finally { await appDom.closeApp(ctx.dom); }
});

test('signed out, opened as a file or without the server, the tab doesn\'t show and nothing is asked', async function () {
  var signedOut = fakeServer(null);
  var ctx = open(signedOut);
  try {
    await ready(ctx);
    await openPublish(ctx);
    assert.equal(hidden(ctx, 'pubTabPage'), true);
    assert.equal(hidden(ctx, 'pubPanelPage'), true);
    assert.equal(hidden(ctx, 'pubPanelGhost'), false, 'Ghost as before');
    assert.equal(sent(signedOut, 'GET /api/pages').length, 0);
  } finally { await appDom.closeApp(ctx.dom); }
  var file = open(null, 'file:///write_on.html');
  try {
    await file.App.getState().accountReady;
    await openPublish(file);
    assert.equal(hidden(file, 'pubTabPage'), true);
    $(file, 'pubTabLinkedin').click();
    assert.equal(hidden(file, 'pubPanelLinkedin'), false, 'LinkedIn as before');
    assert.equal(hidden(file, 'pubPanelGhost'), true);
  } finally { await appDom.closeApp(file.dom); }
});
