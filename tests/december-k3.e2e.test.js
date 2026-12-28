'use strict';

// K3 of stream #259 (the owner's answers of 27 December 2026) in jsdom, against the stand-in server: the Publish
// tab's address on a writer's subdomain before an @name is claimed, and in the preview (fq-42); a drawing that went
// as the plain PNG is said after publishing (docs/adr/0077); an invitation link pasted into the open app is read
// (fq-41); what the account holds, and Sync now (HE-06, fq-26); and what is typed in Source is in the draft as
// it is printed (fq-35). The real server and Chromium: december-k3.journey.test.js; paper: print.journey.test.js.
var test = require('node:test');
var assert = require('node:assert/strict');
var appDom = require('./helpers/app-dom.js');
var fakeServer = require('./helpers/fake-drafts-server.js').fakeServer;

var WRITER = { id: 'u1', name: 'Hazel Marsh', admin: false };
var SITE_FOR = { before: 'https://', after: '.pages.example' };
var TOKEN = 'A'.repeat(43);

function draft(id, words) {
  return { id: id, title: 'Damp walls', updatedAt: 2, overflow: [], meta: {},
    blocks: [{ id: id + '0', type: 'h1', variants: ['Damp walls'], activeVariant: 0 }, { id: id + '1', type: 'p', variants: [words || 'The wall is wet.'], activeVariant: 0 }] };
}

function open(server, options) {
  return appDom.open(Object.assign({ drafts: [draft('a')], beforeParse: function (win) { win.fetch = server.fetch; } }, options));
}

function settle(ms) { return new Promise(function (resolve) { setTimeout(resolve, ms || 20); }); }
function $(ctx, id) { return ctx.doc.getElementById(id); }
function hidden(ctx, id) { return $(ctx, id).classList.contains('wo-hidden'); }

async function ready(ctx) {
  await ctx.App.getState().accountReady;
  await ctx.App.syncNow();
  await settle();
}

async function openPageTab(ctx) {
  $(ctx, 'publishModalBtn').click();
  await ctx.App.getState().pagesReady;
  $(ctx, 'pubTabPage').click();
  await settle();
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

/** The list under "What your account holds", as { Drafts: '…', … }. */
function holds(ctx) {
  var out = {};
  Array.prototype.forEach.call($(ctx, 'accountHolds').querySelectorAll('dt'), function (dt) { out[dt.textContent] = dt.nextElementSibling.textContent; });
  return out;
}

async function openAccount(ctx) {
  $(ctx, 'settingsBtn').click();
  $(ctx, 'settingsTab-account').click();
  await settle();
}

test('fq-42: with subdomains on, the address before the @name is claimed is the subdomain; the preview says it, and then where the page is', async function () {
  var server = fakeServer(WRITER);
  server.pages.siteFor = SITE_FOR;
  var ctx = open(server);
  try {
    await ready(ctx);
    await openPageTab(ctx);
    assert.equal($(ctx, 'pageNewAddressPrefix').textContent, 'https://yourname.pages.example/');
    type(ctx, 'pageHandleInput', 'Hazel');
    assert.equal($(ctx, 'pageNewAddressPrefix').textContent, 'https://hazel.pages.example/');
    type(ctx, 'pageNewSlugInput', 'damp');
    await press(ctx, 'pagePreviewBtn');
    assert.equal($(ctx, 'pagePreviewAddress').textContent, 'Will be published at https://hazel.pages.example/damp');
    $(ctx, 'pagePreviewCloseBtn').click();

    type(ctx, 'pageNewSlugInput', 'not an address');
    await press(ctx, 'pagePreviewBtn');
    assert.equal(hidden(ctx, 'pagePreviewAddress'), true, 'no address is promised that can\'t be one');
    $(ctx, 'pagePreviewCloseBtn').click();

    type(ctx, 'pageNewSlugInput', 'damp');
    await press(ctx, 'pagePublishBtn');
    assert.equal($(ctx, 'pagePublishResult').textContent, 'Published. Anyone with the address can read it.');
    await press(ctx, 'pagePreviewBtn');
    assert.equal(hidden(ctx, 'pagePreviewAddress'), false);
    assert.match($(ctx, 'pagePreviewAddress').textContent, /^Published at http.*\/damp$/);
  } finally { await appDom.closeApp(ctx.dom); }
});

test('a drawing that went out as the plain PNG is said with the publish, as a line and no error', async function () {
  var server = fakeServer(WRITER);
  server.pages.handle = 'hazel';
  server.pages.plainDrawings = 1;
  var ctx = open(server);
  try {
    await ready(ctx);
    await openPageTab(ctx);
    await press(ctx, 'pagePublishBtn');
    assert.equal($(ctx, 'pagePublishResult').textContent, 'Published. Anyone with the address can read it. One drawing went as a plain picture, so it won’t follow a reader’s dark mode.');
    assert.equal($(ctx, 'pageAddressRow').classList.contains('wo-hidden'), false, 'the page is public');
    server.pages.plainDrawings = 0;
    await press(ctx, 'pagePublishBtn');
    assert.equal($(ctx, 'pagePublishResult').textContent, 'Published again, at the same address.');
  } finally { await appDom.closeApp(ctx.dom); }
});

test('fq-41: an invitation link pasted into the tab that shows the app opens the join form, with no reload', async function () {
  var server = fakeServer(null);
  var ctx = open(server);
  try {
    await ctx.App.getState().accountReady;
    assert.equal(hidden(ctx, 'settingsModal'), true);
    ctx.win.location.hash = '#invite=' + TOKEN;
    await settle(60);
    assert.equal(hidden(ctx, 'settingsModal'), false);
    assert.equal(ctx.doc.querySelector('[data-account-view="register"]').classList.contains('wo-hidden'), false);
    assert.equal(ctx.win.location.hash, '', 'the token leaves the address bar');

    ctx.win.location.hash = '#invite=cut-off';
    await settle(60);
    assert.match($(ctx, 'accountStatus').textContent, /incomplete|damaged|whole/i, 'a damaged one says so');
    $(ctx, 'saveSettingsBtn').click();
    ctx.win.location.hash = '#something-else';
    await settle(60);
    assert.equal(hidden(ctx, 'settingsModal'), true, 'no other address opens it');
    assert.equal(ctx.win.location.hash, '#something-else');
  } finally { await appDom.closeApp(ctx.dom); }
});

test('HE-06: the Account tab lists the drafts, pages and keys the account holds, the keys by name only; reading it asks nothing new', async function () {
  var server = fakeServer(WRITER);
  Object.assign(server.pages, { handle: 'hazel', index: true, list: [{ draftId: 'S1', slug: 'damp', path: '/@hazel/damp', title: 'Damp', state: 'published', publishedAt: 1, updatedAt: 1, hideFromSearch: false }] });
  server.aiKeys.openai = { key: 'sk-FAKE-SECRET', savedAt: 1 };
  server.readwise = { connected: true, connectedAt: 1, sources: 2, highlights: 3 };
  var gone = draft('b', 'Set aside.');
  gone.meta.deletedAt = Date.now();
  var ctx = open(server, { drafts: [draft('a'), gone] });
  try {
    await ready(ctx);
    await ctx.App.getState().aiKeysReady;
    var before = server.calls.length;
    await openAccount(ctx);
    await ctx.App.getState().accountPagesReady;
    await settle();
    var asked = server.calls.slice(before).map(function (c) { return c.key; }).sort();
    assert.deepEqual(asked, ['GET /api/account', 'GET /api/pages'], 'what the tab asked before, and no more');
    assert.deepEqual(holds(ctx), {
      Drafts: '2 drafts; 1 of them in Recently deleted.',
      'Published pages': '1 page at @hazel, listed on your index.',
      Keys: 'Your OpenAI key and Readwise token. Encrypted, and never shown again.'
    });
    assert.doesNotMatch($(ctx, 'settingsPanel-account').textContent, /SECRET/);
  } finally { await appDom.closeApp(ctx.dom); }
});

test('HE-06: Sync now sends what is waiting and says so; offline or with Source open it says that instead', async function () {
  var server = fakeServer(WRITER);
  var ctx = open(server);
  function saves() { return server.calls.filter(function (c) { return /^(PUT|POST) \/api\/drafts/.test(c.key); }).length; }
  async function sync() {
    $(ctx, 'accountSyncBtn').focus();
    $(ctx, 'accountSyncBtn').click();
    assert.equal($(ctx, 'accountSyncBtn').disabled, true, 'one press at a time');
    await ctx.App.getState().syncAsked;
    assert.equal($(ctx, 'accountSyncBtn').disabled, false);
    return $(ctx, 'accountSyncStatus').textContent;
  }
  try {
    await ready(ctx);
    await openAccount(ctx);
    ctx.App.getDoc().blocks[1].variants[0] = 'The wall is wet at its foot.';
    var sent = saves();
    assert.equal(await sync(), 'Synced: everything here is in your account.');
    assert.equal(saves(), sent + 1);
    assert.match($(ctx, 'accountSyncedAt').textContent, /^ · synced at \d\d:\d\d$/);
    assert.equal(holds(ctx).Drafts, '1 draft.');

    server.down = true;
    ctx.App.getDoc().blocks[1].variants[0] = 'And at its head.';
    assert.match(await sync(), /^Offline/);
    assert.equal(holds(ctx).Drafts, '1 draft. 1 draft here has words still to send.');
    server.down = false;

    ctx.App.toggleSourceMode();
    assert.match(await sync(), /^Source is open: leave it/);
    ctx.App.toggleSourceMode();
  } finally { await appDom.closeApp(ctx.dom); }
});

test('HE-06: Sync now when the server has ended the session signs the page out and says so; the button gets back a focus it lost', async function () {
  var server = fakeServer(WRITER);
  var ctx = open(server);
  try {
    await ready(ctx);
    await openAccount(ctx);
    var btn = $(ctx, 'accountSyncBtn');
    btn.focus();
    btn.click();
    btn.blur(); // as Chromium does to a button that is disabled
    await ctx.App.getState().syncAsked;
    assert.equal(ctx.doc.activeElement, btn);
    btn.blur();
    btn.click();
    await ctx.App.getState().syncAsked;
    assert.notEqual(ctx.doc.activeElement, btn, 'one it did not have, it does not take');

    server.user = null;
    btn.click();
    await ctx.App.getState().syncAsked;
    assert.equal(ctx.App.getState().syncShown.status, 'signedOut');
    assert.equal(ctx.doc.querySelector('[data-account-view="signedOut"]').classList.contains('wo-hidden'), false);
    assert.doesNotMatch($(ctx, 'accountSyncStatus').textContent, /Synced/);
  } finally { await appDom.closeApp(ctx.dom); }
});

test('HE-06: on a new device that can\'t reach the drafts, the account\'s drafts are not read yet, not none; once a pass is through they are counted', async function () {
  var server = fakeServer(WRITER);
  var first = open(server);
  await ready(first);
  await appDom.closeApp(first.dom);
  var reached = server.fetch;
  var out = true;
  server.fetch = function (route, init) {
    return out && /^\/api\/drafts/.test(route) ? Promise.reject(new TypeError('Failed to fetch')) : reached(route, init);
  };
  var second = open(server, { drafts: [draft('z', 'Written on the train.')] });
  try {
    await ready(second);
    await openAccount(second);
    assert.equal(holds(second).Drafts, 'Not read from the server yet. 1 draft here has words still to send.');
    $(second, 'accountSyncBtn').click();
    await second.App.getState().syncAsked;
    assert.match($(second, 'accountSyncStatus').textContent, /^Offline/);
    assert.match(holds(second).Drafts, /^Not read from the server yet\./);

    out = false;
    $(second, 'accountSyncBtn').click();
    await second.App.getState().syncAsked;
    assert.equal(holds(second).Drafts, '2 drafts.');

    out = true;
    $(second, 'accountSyncBtn').click();
    await second.App.getState().syncAsked;
    assert.equal(holds(second).Drafts, '2 drafts.', 'read once, a later failure does not unread them');
  } finally { await appDom.closeApp(second.dom); }
});

test('HE-06: a draft that couldn\'t be fetched leaves the count unread', async function () {
  var server = fakeServer(WRITER);
  var first = open(server);
  await ready(first);
  await appDom.closeApp(first.dom);
  var reached = server.fetch;
  server.fetch = function (route, init) {
    if (init.method === 'GET' && /^\/api\/drafts\/./.test(route)) return Promise.resolve({ status: 500, headers: { get: function () { return null; } }, text: function () { return Promise.resolve('{"error":"server_error"}'); } });
    return reached(route, init);
  };
  var second = open(server, { drafts: [draft('z', 'Written on the train.')] });
  try {
    await ready(second);
    await openAccount(second);
    assert.match(holds(second).Drafts, /^Not read from the server yet\./);
  } finally { await appDom.closeApp(second.dom); }

  // One that couldn't be saved is only waiting: what the account holds is known all the same.
  server.fetch = reached;
  server.saveRefused = [500, 'server_error'];
  var third = open(server, { drafts: [draft('y', 'Another.')] });
  try {
    await ready(third);
    await openAccount(third);
    assert.match(holds(third).Drafts, /^\d drafts?\. 1 draft here has words still to send\.$/);
  } finally { await appDom.closeApp(third.dom); }
});

test('fq-35: as the page is about to print, what was typed in Source is in the draft and on the page, one step to undo; nothing typed changes nothing', async function () {
  var ctx = appDom.open({ drafts: [draft('a')] });
  try {
    await appDom.settle(ctx);
    ctx.App.toggleSourceMode();
    var steps = ctx.App.getState().undoStack.length;
    ctx.win.dispatchEvent(new ctx.win.Event('beforeprint'));
    assert.equal(ctx.App.getState().undoStack.length, steps, 'nothing typed');
    var box = $(ctx, 'sourceTextarea');
    box.value = box.value.replace('The wall is wet.', 'The wall is wet, and so is the floor.');
    ctx.win.dispatchEvent(new ctx.win.Event('beforeprint'));
    assert.match($(ctx, 'editorContainer').textContent, /and so is the floor/);
    assert.equal(ctx.App.getState().sourceMode, true, 'Source stays open');
    assert.equal(ctx.App.getState().undoStack.length, steps + 1);
    ctx.win.dispatchEvent(new ctx.win.Event('beforeprint'));
    assert.equal(ctx.App.getState().undoStack.length, steps + 1, 'printed twice, taken once');
    ctx.App.toggleSourceMode();
    assert.equal(ctx.App.getDoc().blocks[1].variants[0], 'The wall is wet, and so is the floor.');
  } finally { await appDom.closeApp(ctx.dom); }
});
