'use strict';

// The drafti.ng page in the Publish dialog, in jsdom (issue #158, PP1; docs/adr/0023), against the
// stand-in server: the third tab shows only on the hosted app with someone signed in; the first
// publish claims the @name and shows the page's address with a copy button; publishing again keeps
// the address; Unpublish takes it down; a taken @name and a failure say so and change nothing; and
// the Ghost and LinkedIn tabs are as they were. PP2 (docs/adr/0024): the draft's images go with it;
// "Hide from search engines"; changing the page's address and the @name; the list of my pages. PP3
// (docs/adr/0025): the index of my pages, off until turned on, with its address and feed. PP5
// (docs/adr/0028): the typeface of every page and the index, in Publish and in the account's settings.
// Chromium and the real server: publish-page.journey.test.js.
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
  return appDom.open({
    url: url,
    // A file has no storage of its own in jsdom: it opens on the starter draft.
    drafts: url ? undefined : [doc],
    beforeParse: function (win) {
      if (server) win.fetch = server.fetch;
    }
  });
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
    assert.equal($(ctx, 'pubTabPage').textContent, 'drafti.ng page');
    assert.equal(hidden(ctx, 'pubPanelPage'), true, 'Ghost stays the first tab');
    $(ctx, 'pubTabPage').click();
    assert.equal(hidden(ctx, 'pubPanelPage'), false);
    assert.equal(hidden(ctx, 'pubPanelBlog'), true);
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
    assert.deepEqual(Object.keys(post.body).sort(), ['draftId', 'hideFromSearch', 'html', 'images', 'slug', 'title']);
    assert.equal(post.body.hideFromSearch, false, 'search engines may list it unless the writer says not');
    assert.deepEqual(post.body.images, {});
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

test('a session that ended while publishing signs the page out the one way: the account and the save status say so', async function () {
  var server = fakeServer(WRITER);
  var ctx = open(server);
  try {
    await ready(ctx);
    await openPublish(ctx);
    $(ctx, 'pubTabPage').click();
    $(ctx, 'pageHandleInput').value = 'walker';
    server.user = null;
    await press(ctx, 'pagePublishBtn');
    assert.equal($(ctx, 'pagePublishResult').textContent, 'You’ve been signed out. Sign in again to publish.');
    assert.equal($(ctx, 'settingsAccountWho').textContent, 'No one is signed in on this device.');
    assert.equal(ctx.App.getState().syncShown.status, 'signedOut');
    assert.equal(sent(server, 'POST /api/pages').length, 0);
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
    assert.equal(hidden(ctx, 'pubPanelFile'), false, 'the first tab, as anywhere');
    assert.equal(sent(signedOut, 'GET /api/pages').length, 0);
  } finally { await appDom.closeApp(ctx.dom); }
  var file = open(null, 'file:///write_on.html');
  try {
    await file.App.getState().accountReady;
    await openPublish(file);
    assert.equal(hidden(file, 'pubTabPage'), true);
    $(file, 'pubTabLinkedin').click();
    assert.equal(hidden(file, 'pubPanelLinkedin'), false, 'LinkedIn as before');
    assert.equal(hidden(file, 'pubPanelBlog'), true);
  } finally { await appDom.closeApp(file.dom); }
});

var PNG = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';

async function published(ctx) {
  await ready(ctx);
  await openPublish(ctx);
  $(ctx, 'pubTabPage').click();
  $(ctx, 'pageHandleInput').value = 'walker';
  await press(ctx, 'pagePublishBtn');
}

test('the draft\'s images go with its page, as the draft keeps them', async function () {
  var server = fakeServer(WRITER);
  var ctx = open(server);
  try {
    await ready(ctx);
    var doc = ctx.App.getDoc();
    doc.meta.images = { img_1: { id: 'img_1', dataUri: PNG }, img_2: { id: 'img_2', dataUri: PNG } };
    doc.blocks[1].variants[0] = 'A cat ![Tom](wo-img://img_1).';
    await openPublish(ctx);
    $(ctx, 'pubTabPage').click();
    $(ctx, 'pageHandleInput').value = 'walker';
    await press(ctx, 'pagePublishBtn');
    var post = sent(server, 'POST /api/pages')[0];
    assert.match(post.body.html, /<img src="wo-img:\/\/img_1" alt="Tom"/);
    assert.deepEqual(post.body.images, { img_1: PNG }, 'only the image it shows');
  } finally { await appDom.closeApp(ctx.dom); }
});

// A figure drawn in the piece (docs/adr/0048): the server keeps no SVG (ADR 0024), so the page is
// sent the figure's PNG, made from its scene by the drawing bundle; the draft keeps its SVG.
test('a drawing goes with its page as a PNG, and the draft keeps its SVG', async function () {
  var server = fakeServer(WRITER);
  var ctx = open(server);
  try {
    await ready(ctx);
    var Drawings = ctx.win.WriteOnDrawings;
    var svg = '<svg xmlns="http://www.w3.org/2000/svg" width="30" height="20"><!-- payload-type:application/vnd.excalidraw+json --></svg>';
    ctx.win.WriteOnDrawing = { toPng: function () { return Promise.resolve(new ctx.win.Blob([Buffer.from(PNG.split(',')[1], 'base64')], { type: 'image/png' })); } };
    var doc = ctx.App.getDoc();
    doc.meta.images = { img_1: { id: 'img_1', filename: 'drawing-1.svg', dataUri: Drawings.dataUri(svg) } };
    doc.blocks[1].variants[0] = 'A plan ![Figure 1](wo-img://img_1).';
    await openPublish(ctx);
    $(ctx, 'pubTabPage').click();
    $(ctx, 'pageHandleInput').value = 'walker';
    $(ctx, 'pagePublishBtn').click();
    await settle(60);
    await ctx.App.getState().pageSent;
    await settle();
    var post = sent(server, 'POST /api/pages')[0];
    assert.match(post.body.html, /<img src="wo-img:\/\/img_1" alt="Figure 1"/);
    assert.match(post.body.images.img_1, /^data:image\/png;base64,/);
    assert.equal(Drawings.svgOf(ctx.App.getDoc().meta.images.img_1.dataUri), svg);
  } finally { await appDom.closeApp(ctx.dom); }
});

test('hide from search engines: sent with the first publish, then changed at once', async function () {
  var server = fakeServer(WRITER);
  var ctx = open(server);
  try {
    await ready(ctx);
    await openPublish(ctx);
    $(ctx, 'pubTabPage').click();
    assert.equal($(ctx, 'pageHideCheck').checked, false, 'listed by default');
    assert.equal(hidden(ctx, 'pageSlugDetails'), true, 'no address to change yet');
    assert.equal(hidden(ctx, 'pageRenameDetails'), true, 'no @name to change yet');
    $(ctx, 'pageHideCheck').checked = true;
    $(ctx, 'pageHideCheck').dispatchEvent(new ctx.win.Event('change'));
    await ctx.App.getState().pageSent;
    assert.equal(sent(server, 'PUT /api/pages/page').length, 0, 'nothing sent before the first publish');
    $(ctx, 'pageHandleInput').value = 'walker';
    await press(ctx, 'pagePublishBtn');
    assert.equal(sent(server, 'POST /api/pages')[0].body.hideFromSearch, true);
    assert.match($(ctx, 'pageList').textContent, /hidden from search engines/);
    $(ctx, 'pageHideCheck').checked = false;
    $(ctx, 'pageHideCheck').dispatchEvent(new ctx.win.Event('change'));
    await ctx.App.getState().pageSent;
    await settle();
    var put = sent(server, 'PUT /api/pages/page')[0];
    assert.deepEqual(put.body, { slug: 'on-walking', hideFromSearch: false });
    assert.match($(ctx, 'pagePublishResult').textContent, /Search engines may list it/);
    assert.doesNotMatch($(ctx, 'pageList').textContent, /hidden/);
    assert.equal(sent(server, 'POST /api/pages').length, 1, 'the page itself isn\'t published again');
  } finally { await appDom.closeApp(ctx.dom); }
});

test('changing the page\'s address: the new one shows; a taken or malformed one says so and changes nothing', async function () {
  var server = fakeServer(WRITER);
  var ctx = open(server);
  try {
    await published(ctx);
    assert.equal(hidden(ctx, 'pageSlugDetails'), false);
    assert.equal($(ctx, 'pageSlugInput').value, 'on-walking');
    $(ctx, 'pageSlugInput').value = 'Walking';
    await press(ctx, 'pageSlugBtn');
    assert.deepEqual(sent(server, 'PUT /api/pages/page')[0].body, { slug: 'walking', hideFromSearch: false });
    assert.equal($(ctx, 'pageAddressLink').textContent, 'http://localhost/@walker/walking');
    assert.match($(ctx, 'pagePublishResult').textContent, /old one sends readers/);
    $(ctx, 'pageSlugInput').value = 'taken';
    await press(ctx, 'pageSlugBtn');
    assert.match($(ctx, 'pagePublishResult').textContent, /Another of your pages/);
    assert.equal($(ctx, 'pageSlugInput').value, 'walking', 'back to the address it has');
    $(ctx, 'pageSlugInput').value = 'not one';
    await press(ctx, 'pageSlugBtn');
    assert.match($(ctx, 'pagePublishResult').textContent, /letters/);
    assert.equal(sent(server, 'PUT /api/pages/page').length, 2, 'a malformed one isn\'t sent');
  } finally { await appDom.closeApp(ctx.dom); }
});

test('changing the @name moves every page; the list shows each one with its state', async function () {
  var server = fakeServer(WRITER);
  var ctx = open(server);
  try {
    server.pages.list.push({ draftId: 'other', slug: 'older', path: '/@walker/older', title: 'Older', state: 'gone', hideFromSearch: false });
    await published(ctx);
    assert.equal(hidden(ctx, 'pageListEmpty'), true);
    var items = $(ctx, 'pageList').querySelectorAll('li');
    assert.equal(items.length, 2);
    assert.match(items[0].textContent, /^On walkinghttp:\/\/localhost\/@walker\/on-walkingPublishedUnpublish$/, 'the latest changed first');
    assert.match(items[1].textContent, /Unpublished/);
    assert.equal(items[0].querySelector('a').getAttribute('href'), 'http://localhost/@walker/on-walking');
    assert.equal(hidden(ctx, 'pageRenameDetails'), false);
    assert.equal($(ctx, 'pageRenameInput').placeholder, 'walker');
    $(ctx, 'pageRenameInput').value = 'taken';
    await press(ctx, 'pageRenameBtn');
    assert.match($(ctx, 'pagePublishResult').textContent, /taken/);
    $(ctx, 'pageRenameInput').value = '@Rambler';
    await press(ctx, 'pageRenameBtn');
    assert.deepEqual(sent(server, 'PUT /api/pages/handle').pop().body, { handle: 'rambler' });
    assert.equal($(ctx, 'pageAddressLink').textContent, 'http://localhost/@rambler/on-walking');
    assert.match($(ctx, 'pageList').textContent, /@rambler\/older/);
    assert.match($(ctx, 'pagePublishResult').textContent, /now @rambler/);
    assert.equal($(ctx, 'pageRenameInput').value, '');
  } finally { await appDom.closeApp(ctx.dom); }
});

// HO-01 (stream #259): a page outlives its draft, so each row of "Your pages" takes its own page down.
function row(ctx, n) { return $(ctx, 'pageList').querySelectorAll('li')[n]; }

function takenDown(server, id) {
  return server.calls.filter(function (c) { return c.key === 'DELETE /api/pages/page' && c.route === '/api/pages/page?draftId=' + id; }).length;
}

function rowButtons(ctx, n) {
  return Array.prototype.map.call(row(ctx, n).querySelectorAll('button'), function (b) { return b.textContent; });
}

async function pressIn(ctx, n, label) {
  Array.prototype.filter.call(row(ctx, n).querySelectorAll('button'), function (b) { return b.textContent === label; })[0].click();
  await ctx.App.getState().pageSent;
  await settle();
}

test('HO-01: a row of Your pages takes its page down and publishes it again from its draft, focus staying in the row', async function () {
  var server = fakeServer(WRITER);
  var ctx = open(server);
  try {
    await published(ctx);
    var id = server.pages.list[0].draftId;
    assert.deepEqual(rowButtons(ctx, 0), ['Unpublish']);
    assert.equal(row(ctx, 0).querySelector('button').getAttribute('aria-label'), 'Unpublish: On walking');
    await pressIn(ctx, 0, 'Unpublish');
    assert.equal(takenDown(server, id), 1);
    assert.match(row(ctx, 0).textContent, /Unpublished/);
    assert.match($(ctx, 'pagePublishResult').textContent, /Unpublished: the page is gone\. Publishing again brings it back/);
    assert.deepEqual(rowButtons(ctx, 0), ['Publish again']);
    assert.equal(ctx.doc.activeElement, row(ctx, 0).querySelector('button'), 'focus moves to what the row now offers');
    assert.equal(hidden(ctx, 'pageUnpublishBtn'), true, 'the dialog\'s own buttons follow');

    await pressIn(ctx, 0, 'Publish again');
    var post = sent(server, 'POST /api/pages').pop();
    assert.equal(post.body.draftId, id);
    assert.match(post.body.html, /a side note/);
    assert.match(row(ctx, 0).textContent, /PublishedUnpublish$/);
    assert.deepEqual(rowButtons(ctx, 0), ['Unpublish']);
    assert.equal(ctx.doc.activeElement, row(ctx, 0).querySelector('button'));
    assert.match($(ctx, 'pagePublishResult').textContent, /Published again/);
  } finally { await appDom.closeApp(ctx.dom); }
});

test('HO-01: a page whose draft is gone can still be taken down from its row, after saying it can\'t come back from here', async function () {
  var server = fakeServer(WRITER);
  var ctx = open(server);
  try {
    server.pages.handle = 'walker';
    server.pages.list.push({ draftId: 'lost', slug: 'older', path: '/@walker/older', title: 'Older', state: 'published', hideFromSearch: true });
    await ready(ctx);
    await openPublish(ctx);
    $(ctx, 'pubTabPage').click();
    assert.deepEqual(rowButtons(ctx, 0), ['Unpublish…']);
    await pressIn(ctx, 0, 'Unpublish…');
    assert.equal(takenDown(server, 'lost'), 0, 'nothing is sent before the answer');
    assert.match(row(ctx, 0).querySelector('[role="group"]').textContent, /draft isn’t among the drafts on this device/);
    assert.deepEqual(rowButtons(ctx, 0), ['Keep it published', 'Take it down']);
    assert.equal(ctx.doc.activeElement.textContent, 'Keep it published', 'focus on the safe answer');

    await pressIn(ctx, 0, 'Keep it published');
    assert.deepEqual(rowButtons(ctx, 0), ['Unpublish…']);
    assert.equal(ctx.doc.activeElement, row(ctx, 0).querySelector('button'));
    assert.equal(takenDown(server, 'lost'), 0);

    server.down = true;
    await pressIn(ctx, 0, 'Unpublish…');
    await pressIn(ctx, 0, 'Take it down');
    assert.match($(ctx, 'pagePublishResult').textContent, /Can’t reach/);
    assert.deepEqual(rowButtons(ctx, 0), ['Unpublish…'], 'a failure leaves the page as it was');
    server.down = false;

    await pressIn(ctx, 0, 'Unpublish…');
    await pressIn(ctx, 0, 'Take it down');
    assert.equal(takenDown(server, 'lost'), 2, 'asked once more, and this time it went');
    assert.match(row(ctx, 0).textContent, /Unpublished/);
    assert.deepEqual(rowButtons(ctx, 0), [], 'taken down with no draft here: nothing more to press');
    assert.equal(ctx.doc.activeElement, row(ctx, 0).querySelector('a'), 'focus stays in the row, on its address');
    assert.match($(ctx, 'pagePublishResult').textContent, /Its draft isn’t on this device, so it can’t be published again from here/);
  } finally { await appDom.closeApp(ctx.dom); }
});

test('with no pages, the list says so', async function () {
  var server = fakeServer(WRITER);
  var ctx = open(server);
  try {
    await ready(ctx);
    await openPublish(ctx);
    assert.equal(hidden(ctx, 'pageListEmpty'), false);
    assert.equal($(ctx, 'pageList').children.length, 0);
  } finally { await appDom.closeApp(ctx.dom); }
});

test('the index of my pages: shown once there is an @name, off until turned on, then its address and feed', async function () {
  var server = fakeServer(WRITER);
  var ctx = open(server);
  try {
    await ready(ctx);
    await openPublish(ctx);
    $(ctx, 'pubTabPage').click();
    assert.equal(hidden(ctx, 'pageIndexRow'), true, 'no @name yet: no index to turn on');
    $(ctx, 'pageHandleInput').value = 'walker';
    await press(ctx, 'pagePublishBtn');
    assert.equal(hidden(ctx, 'pageIndexRow'), false);
    assert.equal(hidden(ctx, 'pageIndexNote'), false);
    assert.equal($(ctx, 'pageIndexCheck').checked, false, 'off until the writer turns it on');
    assert.equal(hidden(ctx, 'pageIndexLinks'), true);
    assert.equal(sent(server, 'PUT /api/pages/index').length, 0, 'nothing sent until it is used');

    $(ctx, 'pageIndexCheck').checked = true;
    $(ctx, 'pageIndexCheck').dispatchEvent(new ctx.win.Event('change'));
    await ctx.App.getState().pageSent;
    await settle();
    assert.deepEqual(sent(server, 'PUT /api/pages/index')[0].body, { on: true });
    assert.equal(hidden(ctx, 'pageIndexLinks'), false);
    assert.equal($(ctx, 'pageIndexLink').textContent, 'http://localhost/@walker');
    assert.equal($(ctx, 'pageIndexLink').getAttribute('href'), 'http://localhost/@walker');
    assert.equal($(ctx, 'pageFeedLink').getAttribute('href'), 'http://localhost/@walker/feed.xml');
    assert.match($(ctx, 'pagePublishResult').textContent, /index is on/);

    server.pages.indexFails = true;
    $(ctx, 'pageIndexCheck').checked = false;
    $(ctx, 'pageIndexCheck').dispatchEvent(new ctx.win.Event('change'));
    await ctx.App.getState().pageSent;
    await settle();
    assert.equal($(ctx, 'pageIndexCheck').checked, true, 'a failure leaves it as the server has it');
    assert.match($(ctx, 'pagePublishResult').textContent, /couldn’t be changed/);

    server.pages.indexFails = false;
    $(ctx, 'pageIndexCheck').checked = false;
    $(ctx, 'pageIndexCheck').dispatchEvent(new ctx.win.Event('change'));
    await ctx.App.getState().pageSent;
    await settle();
    assert.equal(hidden(ctx, 'pageIndexLinks'), true);
    assert.match($(ctx, 'pagePublishResult').textContent, /index is off/);
  } finally { await appDom.closeApp(ctx.dom); }
});

test('opened again, the index setting is as the server has it', async function () {
  var server = fakeServer(WRITER);
  server.pages.handle = 'walker';
  server.pages.index = true;
  var ctx = open(server);
  try {
    await ready(ctx);
    await openPublish(ctx);
    assert.equal($(ctx, 'pageIndexCheck').checked, true);
    assert.equal($(ctx, 'pageIndexLink').textContent, 'http://localhost/@walker');
  } finally { await appDom.closeApp(ctx.dom); }
});

// PP5 (the owner, 15 December 2026): "give the user a setting that they can use, which will persist".
function faces(ctx, id) {
  return Array.prototype.map.call($(ctx, id).querySelectorAll('input[type="radio"]'), function (r) { return [r.value, r.checked]; });
}

async function choose(ctx, id, value, pending) {
  var radio = $(ctx, id).querySelector('input[value="' + value + '"]');
  radio.checked = true;
  radio.dispatchEvent(new ctx.win.Event('change', { bubbles: true }));
  await ctx.App.getState()[pending];
  await settle();
}

test('the typeface of my pages: shown once there is an @name, the reader\'s own serif until changed, each face previewed in itself', async function () {
  var server = fakeServer(WRITER);
  var ctx = open(server);
  try {
    await ready(ctx);
    await openPublish(ctx);
    $(ctx, 'pubTabPage').click();
    assert.equal(hidden(ctx, 'pageTypefaceRow'), true, 'no @name yet: the setting goes with it');
    $(ctx, 'pageHandleInput').value = 'walker';
    await press(ctx, 'pagePublishBtn');
    assert.equal(hidden(ctx, 'pageTypefaceRow'), false);
    assert.equal($(ctx, 'pageTypefaceRow').querySelector('legend').textContent, 'Typeface for your published pages');
    assert.deepEqual(faces(ctx, 'pageTypefaceChoices'), [['serif', true], ['alegreya-sans', false], ['ibm-plex-mono', false]]);
    var samples = $(ctx, 'pageTypefaceChoices').querySelectorAll('.wo-typeface-sample');
    assert.equal(samples.length, 3);
    assert.match(samples[1].style.fontFamily, /Alegreya Sans/);
    assert.match(samples[2].style.fontFamily, /IBM Plex Mono/);
    assert.match($(ctx, 'pageTypefaceChoices').textContent, /Reader’s own serif/);
    assert.equal(sent(server, 'PUT /api/pages/typeface').length, 0, 'nothing sent until it is used');

    await choose(ctx, 'pageTypefaceChoices', 'alegreya-sans', 'pageSent');
    assert.deepEqual(sent(server, 'PUT /api/pages/typeface')[0].body, { typeface: 'alegreya-sans' });
    assert.equal(server.pages.typeface, 'alegreya-sans');
    assert.match($(ctx, 'pagePublishResult').textContent, /now set in Alegreya Sans/);

    server.pages.typefaceFails = true;
    await choose(ctx, 'pageTypefaceChoices', 'ibm-plex-mono', 'pageSent');
    assert.deepEqual(faces(ctx, 'pageTypefaceChoices')[1], ['alegreya-sans', true], 'a failure leaves it as the server has it');
    assert.match($(ctx, 'pagePublishResult').textContent, /couldn’t be changed/);
  } finally { await appDom.closeApp(ctx.dom); }
});

test('the typeface kept with the account shows wherever I sign in, in Publish and in the account\'s settings; changed in either', async function () {
  var server = fakeServer(WRITER);
  server.pages.handle = 'walker';
  server.pages.typeface = 'ibm-plex-mono';
  var ctx = open(server);
  try {
    await ready(ctx);
    $(ctx, 'settingsBtn').click();
    await settle();
    $(ctx, 'settingsTab-account').click();
    await ctx.App.getState().accountPagesReady;
    await settle();
    assert.equal(hidden(ctx, 'accountTypefaceRow'), false);
    assert.equal(hidden(ctx, 'accountTypefaceNone'), true);
    assert.deepEqual(faces(ctx, 'accountTypefaceChoices'), [['serif', false], ['alegreya-sans', false], ['ibm-plex-mono', true]]);
    await choose(ctx, 'accountTypefaceChoices', 'serif', 'accountTypefaceSent');
    assert.deepEqual(sent(server, 'PUT /api/pages/typeface')[0].body, { typeface: 'serif' });
    assert.match($(ctx, 'accountPagesStatus').textContent, /now set in the reader’s own serif/, 'said under the choice (HO-02)');
    assert.equal($(ctx, 'accountStatus').textContent, '');
    await openPublish(ctx);
    assert.deepEqual(faces(ctx, 'pageTypefaceChoices')[0], ['serif', true]);
  } finally { await appDom.closeApp(ctx.dom); }
});

test('in the account\'s settings, before an @name, the typeface says where it starts', async function () {
  var server = fakeServer(WRITER);
  var ctx = open(server);
  try {
    await ready(ctx);
    $(ctx, 'settingsBtn').click();
    await settle();
    $(ctx, 'settingsTab-account').click();
    await ctx.App.getState().accountPagesReady;
    await settle();
    assert.equal(hidden(ctx, 'accountTypefaceRow'), true);
    assert.equal(hidden(ctx, 'accountTypefaceNone'), false);
    assert.match($(ctx, 'accountTypefaceNone').textContent, /@name/);
  } finally { await appDom.closeApp(ctx.dom); }
});
