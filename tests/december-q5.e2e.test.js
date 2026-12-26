'use strict';

// Q5 of stream #259 (the owner's answers of 25 December 2026) in jsdom, against the stand-in server.
// OQ-13 B (ADR 0061 as amended): a first publish at one of the writer's own old addresses is asked about
// first; "Use it here" publishes there, saying so in one field; "Choose another address" sends nothing.
// OQ-14 B (ADR 0054 as amended): the preview before publishing is made from the pages' shell the build
// carries, the server's own file, with the chosen typeface from the app's own files: no request at all.
// The real server in Chromium: december-q5.journey.test.js.
var test = require('node:test');
var assert = require('node:assert/strict');
var appDom = require('./helpers/app-dom.js');
var fakeServer = require('./helpers/fake-drafts-server.js').fakeServer;
var pageHtml = require('../server/lib/page-html.js');
var pageShell = require('../server/lib/page-shell.js');

var WRITER = { id: 'u1', name: 'Hazel Marsh', admin: false };
var ASK = 'This address used to point at another page of yours. Use it here? Readers who follow the old link will then get this page; the other page keeps the address it has now.';

function draft(title, id) {
  return {
    id: id || 'doc-a', title: title, updatedAt: 2, overflow: [], meta: {},
    blocks: [{ id: 'b0', type: 'h1', variants: [title], activeVariant: 0 }, { id: 'b1', type: 'p', variants: ['The wall is wet at its foot.'], activeVariant: 0 }]
  };
}

function open(server) {
  return appDom.open({ drafts: [draft('What a damp wall is telling you')], beforeParse: function (win) { win.fetch = server.fetch; } });
}

function settle(ms) { return new Promise(function (resolve) { setTimeout(resolve, ms || 20); }); }
function $(ctx, id) { return ctx.doc.getElementById(id); }
function hidden(ctx, id) { return $(ctx, id).classList.contains('wo-hidden'); }
function sent(server, key) { return server.calls.filter(function (c) { return c.key === key; }); }

async function openPublish(ctx) {
  await ctx.App.getState().accountReady;
  await ctx.App.syncNow();
  $(ctx, 'publishModalBtn').click();
  await ctx.App.getState().pagesReady;
  await settle();
  $(ctx, 'pubTabPage').click();
}

async function press(ctx, id) {
  $(ctx, id).click();
  await ctx.App.getState().pageSent;
  await settle();
}

function type(ctx, id, value) {
  $(ctx, id).value = value;
  $(ctx, id).dispatchEvent(new ctx.win.Event('input', { bubbles: true }));
}

/** A writer with a page that moved from /@hazel/damp to /@hazel/damp-walls. */
function moved() {
  var server = fakeServer(WRITER);
  server.pages.handle = 'hazel';
  server.pages.list.push({ draftId: 'other', slug: 'damp-walls', path: '/@hazel/damp-walls', title: 'Damp walls', state: 'published', publishedAt: 1700000000000, updatedAt: 1700000000000, hideFromSearch: false });
  server.pages.oldSlugs = ['damp'];
  return server;
}

test('OQ-13: a first publish at one of your own old addresses asks first; "Use it here" publishes there and says so', async function () {
  var server = moved();
  var ctx = open(server);
  try {
    await openPublish(ctx);
    assert.equal(hidden(ctx, 'pageOldAddressAsk'), true);
    type(ctx, 'pageNewSlugInput', 'damp');
    assert.equal(hidden(ctx, 'pageNewSlugProblem'), true, 'an old address of your own is not a mistake');
    assert.equal(hidden(ctx, 'pageOldAddressAsk'), true, 'nothing is asked until Publish');

    await press(ctx, 'pagePublishBtn');
    assert.equal(sent(server, 'POST /api/pages').length, 0, 'nothing is sent before the answer');
    assert.equal(hidden(ctx, 'pageOldAddressAsk'), false);
    assert.equal($(ctx, 'pageOldAddressQuestion').textContent, ASK);
    assert.equal($(ctx, 'pageOldAddressAsk').getAttribute('role'), 'group');
    assert.equal($(ctx, 'pageOldAddressAsk').getAttribute('aria-labelledby'), 'pageOldAddressQuestion');
    assert.equal(ctx.doc.activeElement, $(ctx, 'pageOldAddressNoBtn'), 'focus on the answer that changes nothing');
    assert.equal($(ctx, 'pagePublishBtn').disabled, false);

    await press(ctx, 'pageOldAddressYesBtn');
    var posts = sent(server, 'POST /api/pages');
    assert.equal(posts.length, 1);
    assert.equal(posts[0].body.slug, 'damp');
    assert.equal(posts[0].body.takeOldSlug, true, 'the one field that says "I know this was mine"');
    assert.equal(hidden(ctx, 'pageOldAddressAsk'), true);
    assert.match($(ctx, 'pagePublishResult').textContent, /^Published\./);
    assert.equal($(ctx, 'pageAddressLink').textContent, 'http://localhost/@hazel/damp');
    assert.deepEqual(server.pages.oldSlugs, []);
  } finally { await appDom.closeApp(ctx.dom); }
});

test('OQ-13: "Choose another address" sends nothing and gives the field back; typing takes the question away', async function () {
  var server = moved();
  var ctx = open(server);
  try {
    await openPublish(ctx);
    type(ctx, 'pageNewSlugInput', 'Damp');
    await press(ctx, 'pagePublishBtn');
    assert.equal(hidden(ctx, 'pageOldAddressAsk'), false, 'asked of the address as the server would keep it');
    $(ctx, 'pageOldAddressNoBtn').click();
    assert.equal(hidden(ctx, 'pageOldAddressAsk'), true);
    assert.equal(ctx.doc.activeElement, $(ctx, 'pageNewSlugInput'));
    assert.equal(sent(server, 'POST /api/pages').length, 0);

    await press(ctx, 'pagePublishBtn');
    assert.equal(hidden(ctx, 'pageOldAddressAsk'), false, 'asked again: an answer is for one publish');
    type(ctx, 'pageNewSlugInput', 'damp-again');
    assert.equal(hidden(ctx, 'pageOldAddressAsk'), true);
    await press(ctx, 'pagePublishBtn');
    var posts = sent(server, 'POST /api/pages');
    assert.equal(posts.length, 1);
    assert.equal(posts[0].body.slug, 'damp-again');
    assert.equal('takeOldSlug' in posts[0].body, false, 'an address never used says nothing of old ones');
  } finally { await appDom.closeApp(ctx.dom); }
});

test('OQ-13: the tab knows a page\'s old address the moment it moves, and never offers one unasked', async function () {
  var server = fakeServer(WRITER);
  server.pages.handle = 'hazel';
  var ctx = open(server);
  try {
    await openPublish(ctx);
    await press(ctx, 'pagePublishBtn');
    $(ctx, 'pageSlugInput').value = 'moved-on';
    await press(ctx, 'pageSlugBtn');
    assert.deepEqual(server.pages.oldSlugs, ['what-a-damp-wall-is-telling-you']);
    $(ctx, 'closePublishModalBtn').click();

    ctx.App.createNewDraft();
    ctx.App.getDoc().title = 'What a damp wall is telling you';
    $(ctx, 'publishModalBtn').click();
    $(ctx, 'pubTabPage').click();
    assert.equal($(ctx, 'pageNewSlugInput').value, 'what-a-damp-wall-is-telling-you-2', 'before the list comes again: the old address is not offered');
    await ctx.App.getState().pagesReady;
    await settle();
    type(ctx, 'pageNewSlugInput', 'what-a-damp-wall-is-telling-you');
    await press(ctx, 'pagePublishBtn');
    assert.equal(hidden(ctx, 'pageOldAddressAsk'), false);
    assert.equal(sent(server, 'POST /api/pages').length, 1, 'only the first page\'s publish so far');
  } finally { await appDom.closeApp(ctx.dom); }
});

test('OQ-14: the preview is the page the server would make, in the chosen typeface from the app\'s own files, with no request at all', async function () {
  var server = fakeServer(WRITER);
  server.pages.handle = 'hazel';
  server.pages.name = 'Hazel Marsh';
  server.pages.typeface = 'alegreya-sans';
  server.pages.index = true;
  var ctx = open(server);
  try {
    assert.equal(typeof ctx.win.WriteOnPageShell.frame, 'function', 'the pages\' shell is in the page');
    await openPublish(ctx);
    var before = server.calls.length;
    server.down = true;
    var now = Date.UTC(2026, 11, 25, 9);
    ctx.win.Date.now = function () { return now; };
    await press(ctx, 'pagePreviewBtn');
    assert.equal(server.calls.length, before, 'no request, of any kind');
    assert.equal(hidden(ctx, 'pagePreview'), false);
    assert.equal(hidden(ctx, 'pagePreviewFaceNote'), true, 'the typeface is one the app holds, so there is nothing to say of it');
    var html = $(ctx, 'pagePreviewFrame').getAttribute('srcdoc');
    assert.doesNotMatch(html, /\/@\/fonts\/|<script|<link[^>]+stylesheet/i, 'and the frame has nothing to ask for either');
    assert.equal(html.split('@font-face').length - 1, 8, 'Alegreya Sans, regular and bold, upright and italic, in both subsets');
    assert.doesNotMatch(html, /url\((?!data:font\/woff2;base64,)/);

    var held = pageShell.embedded(ctx.doc.querySelector('head style').textContent);
    var asServed = Object.keys(held).reduce(function (text, name) { return text.replace('data:font/woff2;base64,' + held[name], '/@/fonts/' + name); }, html);
    var frame = pageHtml.frame({ handle: 'hazel', name: 'Hazel Marsh', index: true, typeface: 'alegreya-sans', publishedAt: now, updatedAt: now });
    assert.equal(asServed.slice(0, frame.before.length), frame.before, 'the head the server would write, but for where the typeface\'s files come from');
    assert.equal(asServed.slice(-frame.after.length), frame.after);
    assert.match(asServed.slice(frame.before.length, -frame.after.length), /^<h1>What a damp wall is telling you<\/h1>/);
  } finally { await appDom.closeApp(ctx.dom); }
});
