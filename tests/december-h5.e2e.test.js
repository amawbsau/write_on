'use strict';

// H5 of stream #259 (the owner's choices of 24 December 2026, ADR 0061) in jsdom, against the
// stand-in server. Publish… opens on the drafti.ng page tab for a draft that has a page, or for a
// writer with an @name and no blog, and its button names the page too (HO-12). Before a draft's
// first publish the tab says where its page will be, the last part the writer's to change, and
// what is wrong with it is said under its field (HO-13). The panel's links are styled as one
// (HO-17: december-h5.journey.test.js measures them). And a draft never synced is synced before
// its first publish, so a second device finds its page and publishes no second one (where that sync
// can't be made, the page is kept as before: december-h3.e2e.test.js). The real
// server in Chromium, and what a reader gets where there is no page (HO-14):
// december-h5.journey.test.js.
var test = require('node:test');
var assert = require('node:assert/strict');
var appDom = require('./helpers/app-dom.js');
var fakeServer = require('./helpers/fake-drafts-server.js').fakeServer;

var WRITER = { id: 'u1', name: 'Hazel Marsh', admin: false };

function draft(title, id) {
  return {
    id: id || 'doc-a', title: title, updatedAt: 2, overflow: [], meta: {},
    blocks: (title ? [{ id: 'b0', type: 'h1', variants: [title], activeVariant: 0 }] : [])
      .concat([{ id: 'b1', type: 'p', variants: ['The wall is wet at its foot.'], activeVariant: 0 }])
  };
}

/** The hosted app for `server` (null: opened as a file), with these drafts and settings. */
function open(server, options) {
  var o = options || {};
  return appDom.open({
    url: server ? undefined : 'file:///tmp/write_on.html',
    drafts: server ? o.drafts || [draft('What a damp wall is telling you')] : undefined,
    settings: o.settings,
    beforeParse: function (win) { if (server) win.fetch = server.fetch; }
  });
}

function settle(ms) { return new Promise(function (resolve) { setTimeout(resolve, ms || 20); }); }
function $(ctx, id) { return ctx.doc.getElementById(id); }
function hidden(ctx, id) { return $(ctx, id).classList.contains('wo-hidden'); }
function sent(server, key) { return server.calls.filter(function (c) { return c.key === key; }); }

async function ready(ctx) {
  await ctx.App.getState().accountReady;
  await ctx.App.syncNow();
  await settle();
}

/** Publish… pressed; the dialog as it is once the list of my pages has come. */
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

async function closeDialog(ctx) {
  $(ctx, 'closePublishModalBtn').click();
  await settle();
}

function type(ctx, id, value) {
  $(ctx, id).value = value;
  $(ctx, id).dispatchEvent(new ctx.win.Event('input', { bubbles: true }));
}

/** Which of Publish's tabs shows. */
function tab(ctx) {
  return ['File', 'Blog', 'Linkedin', 'Page'].filter(function (name) { return !hidden(ctx, 'pubPanel' + name); }).join('+');
}

/** A page as the stand-in server keeps one. */
function kept(draftId, slug, state) {
  return { draftId: draftId, slug: slug, path: '/@hazel/' + slug, title: 'Kept', state: state || 'published', publishedAt: 1700000000000, updatedAt: 1700000000000, hideFromSearch: false };
}

test('HO-12: Publish opens on its first tab for a writer with no @name, and on the drafti.ng page once this draft has one', async function () {
  var server = fakeServer(WRITER);
  var ctx = open(server);
  try {
    await ready(ctx);
    assert.match($(ctx, 'publishModalBtn').getAttribute('title'), /^Publish to your blog, LinkedIn or a drafti.ng page \((Ctrl\+Shift\+B|⇧⌘B)\)$/, 'the button names the third place, its shortcut still at the end');
    await openPublish(ctx);
    assert.equal(tab(ctx), 'File', 'no @name, no page: the tab that needs no set-up (FW-13)');
    $(ctx, 'pubTabPage').click();
    type(ctx, 'pageHandleInput', 'hazel');
    await press(ctx, 'pagePublishBtn');
    await closeDialog(ctx);

    $(ctx, 'publishModalBtn').click();
    assert.equal(tab(ctx), 'Page', 'at once: this draft has a page');
    assert.equal($(ctx, 'pubTabPage').classList.contains('is-active'), true);
    assert.equal($(ctx, 'pubTabBlog').classList.contains('is-active'), false);
    await ctx.App.getState().pagesReady;
    await settle();
    assert.equal(tab(ctx), 'Page');
    await press(ctx, 'pageUnpublishBtn');
    await closeDialog(ctx);
    await openPublish(ctx);
    assert.equal(tab(ctx), 'Page', 'taken down, its page is still looked after here');
  } finally { await appDom.closeApp(ctx.dom); }
});

test('HO-12: on another device the tab follows the list once it comes: this draft\'s page, or an @name with no blog', async function () {
  var server = fakeServer(WRITER);
  server.pages.handle = 'hazel';
  var ctx = open(server);
  try {
    await ready(ctx);
    $(ctx, 'publishModalBtn').click();
    assert.equal(tab(ctx), 'File', 'nothing known yet');
    await ctx.App.getState().pagesReady;
    await settle();
    assert.equal(tab(ctx), 'Page', 'an @name and no blog connected');
    await closeDialog(ctx);

    ctx.App.getState().settings.ghost.siteUrl = 'https://blog.example';
    await openPublish(ctx);
    assert.equal(tab(ctx), 'File', 'a blog is connected, and this draft has no page: no tab used yet, so the first');
    await closeDialog(ctx);

    server.pages.list.push(kept('S1', 'what-a-damp-wall-is-telling-you'));
    await openPublish(ctx);
    assert.equal(tab(ctx), 'Page', 'this draft has a page, whatever else is connected');
  } finally { await appDom.closeApp(ctx.dom); }
});

test('HO-12: a draft that keeps the mark of its publish opens on its page before the list comes; a tab the writer chose is left alone', async function () {
  var server = fakeServer(WRITER);
  server.pages.handle = 'hazel';
  var marked = draft('What a damp wall is telling you');
  marked.meta.pageMark = 'abc123';
  var ctx = open(server, { drafts: [marked], settings: { ghost: { siteUrl: 'https://blog.example' } } });
  try {
    await ready(ctx);
    $(ctx, 'publishModalBtn').click();
    assert.equal(tab(ctx), 'Page', 'before anything is asked of the server');
    $(ctx, 'pubTabLinkedin').click();
    await ctx.App.getState().pagesReady;
    await settle();
    assert.equal(tab(ctx), 'Linkedin', 'the writer chose a tab: the list coming doesn\'t move them');
    await closeDialog(ctx);

    delete ctx.App.getDoc().meta.pageMark;
    ctx.App.getState().settings.ghost.siteUrl = '';
    $(ctx, 'publishModalBtn').click();
    assert.equal(tab(ctx), 'Page', 'the @name is known from the last time');
    await closeDialog(ctx);

    ctx.App.getState().settings.ghost.siteUrl = 'https://blog.example';
    server.pages.list.push(kept('S1', 'what-a-damp-wall-is-telling-you'));
    ctx.App.getState().settings.publishTab = 'blog';
    $(ctx, 'publishModalBtn').click();
    assert.equal(tab(ctx), 'Blog', 'no page known for this draft yet: the tab last used (FW-13)');
    $(ctx, 'blogTitleInput').focus();
    await ctx.App.getState().pagesReady;
    await settle();
    assert.equal(tab(ctx), 'Blog', 'already in Ghost\'s form: the list coming doesn\'t take it away');
  } finally { await appDom.closeApp(ctx.dom); }
});

test('HO-12: opened as a file or signed out, Publish opens on its first tab and its button says only what it can do', async function () {
  var file = open(null);
  try {
    await settle();
    assert.match($(file, 'publishModalBtn').getAttribute('title'), /^Publish to your blog or LinkedIn \(/);
    $(file, 'publishModalBtn').click();
    assert.equal(tab(file), 'File');
    assert.equal(hidden(file, 'pubTabPage'), true);
  } finally { await appDom.closeApp(file.dom); }
  var server = fakeServer(null);
  var out = open(server);
  try {
    await out.App.getState().accountReady;
    await settle();
    assert.match($(out, 'publishModalBtn').getAttribute('title'), /^Publish to your blog or LinkedIn \(/);
    $(out, 'publishModalBtn').click();
    assert.equal(tab(out), 'File');
    assert.equal(sent(server, 'GET /api/pages').length, 0, 'nothing is asked');
  } finally { await appDom.closeApp(out.dom); }
});

test('HO-13: before the first publish the tab says where the page will be, as the @name is typed; the page goes there', async function () {
  var server = fakeServer(WRITER);
  var ctx = open(server);
  try {
    await ready(ctx);
    await openPublish(ctx);
    $(ctx, 'pubTabPage').click();
    var origin = ctx.win.location.origin;
    assert.equal(hidden(ctx, 'pageNewAddressRow'), false);
    assert.equal($(ctx, 'pageNewAddressRow').querySelector('label').textContent, 'Will be published at');
    assert.equal($(ctx, 'pageNewAddressPrefix').textContent, origin + '/@yourname/');
    assert.equal($(ctx, 'pageNewSlugInput').value, 'what-a-damp-wall-is-telling-you');
    assert.match($(ctx, 'pageNewSlugNote').textContent, /^The last part is yours to change before you publish\./);
    assert.equal(hidden(ctx, 'pageNewSlugNote'), false);
    assert.equal(hidden(ctx, 'pageNewSlugProblem'), true);
    assert.equal($(ctx, 'pageNewSlugInput').getAttribute('aria-describedby'), 'pageNewAddressPrefix pageNewSlugNote pageNewSlugProblem');
    type(ctx, 'pageHandleInput', ' @Hazel');
    assert.equal($(ctx, 'pageNewAddressPrefix').textContent, origin + '/@hazel/', 'the @name as it will be kept');

    await press(ctx, 'pagePublishBtn');
    assert.equal(sent(server, 'POST /api/pages')[0].body.slug, 'what-a-damp-wall-is-telling-you');
    assert.equal($(ctx, 'pageAddressLink').textContent, origin + '/@hazel/what-a-damp-wall-is-telling-you', 'where it said it would be');
    assert.equal(hidden(ctx, 'pageNewAddressRow'), true, 'published: the address is shown as a page\'s is, and changed as a page\'s is');
    assert.equal(hidden(ctx, 'pageNewSlugNote'), true);
    assert.equal(hidden(ctx, 'pageSlugDetails'), false);

    ctx.App.getDoc().title = 'Another title altogether';
    await press(ctx, 'pagePublishBtn');
    assert.equal(sent(server, 'POST /api/pages')[1].body.slug, 'what-a-damp-wall-is-telling-you', 'published again, a page is sent with its own address');
  } finally { await appDom.closeApp(ctx.dom); }
});

test('HO-13: the last part is the writer\'s to change: what they type is sent, and kept while the tab is drawn again', async function () {
  var server = fakeServer(WRITER);
  server.pages.handle = 'hazel';
  var ctx = open(server);
  try {
    await ready(ctx);
    await openPublish(ctx);
    assert.equal($(ctx, 'pageNewAddressPrefix').textContent, ctx.win.location.origin + '/@hazel/');
    type(ctx, 'pageNewSlugInput', 'damp-walls');
    await closeDialog(ctx);
    await openPublish(ctx);
    assert.equal($(ctx, 'pageNewSlugInput').value, 'damp-walls', 'still as typed, for this draft');

    ctx.App.createNewDraft();
    ctx.App.getDoc().title = 'A second piece';
    await ctx.App.syncNow();
    await openPublish(ctx);
    assert.equal($(ctx, 'pageNewSlugInput').value, 'a-second-piece', 'another draft has its own');
    await closeDialog(ctx);
    ctx.App.switchDraft('doc-a');

    await openPublish(ctx);
    type(ctx, 'pageNewSlugInput', 'Damp-Walls ');
    assert.equal(hidden(ctx, 'pageNewSlugProblem'), true, 'capitals and a stray space are tidied as it is sent');
    await press(ctx, 'pagePublishBtn');
    assert.equal(sent(server, 'POST /api/pages')[0].body.slug, 'damp-walls');
    assert.equal($(ctx, 'pageAddressLink').textContent, ctx.win.location.origin + '/@hazel/damp-walls');
    assert.match($(ctx, 'pagePublishResult').textContent, /^Published\./);
  } finally { await appDom.closeApp(ctx.dom); }
});

test('HO-13: an untitled draft says so beside the address it would get, before anything is public', async function () {
  var server = fakeServer(WRITER);
  server.pages.handle = 'hazel';
  var ctx = open(server, { drafts: [draft('')] });
  try {
    await ready(ctx);
    await openPublish(ctx);
    assert.equal($(ctx, 'pageNewSlugInput').value, 'untitled');
    assert.match($(ctx, 'pageNewSlugNote').textContent, /^This draft has no title yet, so its page would be headed “Untitled”\. Give the draft a title, or choose the address here\. /);
    assert.equal(sent(server, 'POST /api/pages').length, 0);
    type(ctx, 'pageNewSlugInput', 'a-wet-wall');
    await press(ctx, 'pagePublishBtn');
    assert.equal(server.pages.list[0].path, '/@hazel/a-wet-wall');
  } finally { await appDom.closeApp(ctx.dom); }
});

test('HO-13: the address offered is one no page of the writer\'s has or had', async function () {
  var server = fakeServer(WRITER);
  server.pages.handle = 'hazel';
  server.pages.list.push(kept('elsewhere', 'what-a-damp-wall-is-telling-you', 'gone'));
  server.pages.oldSlugs = ['what-a-damp-wall-is-telling-you-2'];
  var ctx = open(server);
  try {
    await ready(ctx);
    await openPublish(ctx);
    assert.equal($(ctx, 'pageNewSlugInput').value, 'what-a-damp-wall-is-telling-you-3');
    await press(ctx, 'pagePublishBtn');
    assert.equal(server.pages.list[1].slug, 'what-a-damp-wall-is-telling-you-3');
  } finally { await appDom.closeApp(ctx.dom); }
});

test('HO-13: an address that can\'t be one is said under its field as it is typed, and Publish sends nothing, the @name included', async function () {
  var server = fakeServer(WRITER);
  var ctx = open(server);
  try {
    await ready(ctx);
    await openPublish(ctx);
    $(ctx, 'pubTabPage').click();
    type(ctx, 'pageHandleInput', 'hazel');
    type(ctx, 'pageNewSlugInput', 'damp walls!');
    assert.equal(hidden(ctx, 'pageNewSlugProblem'), false);
    assert.equal($(ctx, 'pageNewSlugProblem').textContent, 'An address is up to 80 letters (a to z) and digits, with single hyphens between words.');
    assert.equal($(ctx, 'pageNewSlugProblem').getAttribute('role'), 'alert');
    assert.equal($(ctx, 'pageNewSlugInput').getAttribute('aria-invalid'), 'true');
    $(ctx, 'pagePublishBtn').focus();
    await press(ctx, 'pagePublishBtn');
    assert.equal(sent(server, 'PUT /api/pages/handle').length, 0, 'the @name isn\'t claimed for a publish that can\'t go');
    assert.equal(sent(server, 'POST /api/pages').length, 0);
    assert.equal(ctx.doc.activeElement.id, 'pageNewSlugInput', 'the field to put right');
    assert.equal(hidden(ctx, 'pagePublishResult'), true);
    type(ctx, 'pageNewSlugInput', '');
    assert.equal(hidden(ctx, 'pageNewSlugProblem'), false, 'empty is no address either');
    type(ctx, 'pageNewSlugInput', 'damp-walls');
    assert.equal(hidden(ctx, 'pageNewSlugProblem'), true, 'put right, the message goes');
    assert.equal($(ctx, 'pageNewSlugInput').getAttribute('aria-invalid'), 'false');
  } finally { await appDom.closeApp(ctx.dom); }
});

test('HO-13: an address the server refuses is said under its field; any other failure where the tab says its results', async function () {
  var server = fakeServer(WRITER);
  var ctx = open(server);
  try {
    await ready(ctx);
    await openPublish(ctx);
    $(ctx, 'pubTabPage').click();
    type(ctx, 'pageHandleInput', 'hazel');
    type(ctx, 'pageNewSlugInput', 'taken');
    await press(ctx, 'pagePublishBtn');
    assert.equal(server.pages.list.length, 0, 'nothing was published');
    assert.equal($(ctx, 'pageNewSlugProblem').textContent, 'One of your pages has that address, or had it before. Try another.');
    assert.equal(hidden(ctx, 'pageNewSlugProblem'), false);
    assert.equal(ctx.doc.activeElement.id, 'pageNewSlugInput');
    assert.equal(hidden(ctx, 'pagePublishResult'), true, 'said once, where it can be put right');
    assert.equal($(ctx, 'pageNewSlugInput').value, 'taken', 'what was typed is still there to change');
    assert.equal(hidden(ctx, 'pageHandleRow'), true, 'the @name was claimed on the way, and the tab shows it');
    assert.equal($(ctx, 'pageNewAddressPrefix').textContent, ctx.win.location.origin + '/@hazel/');

    server.down = true;
    type(ctx, 'pageNewSlugInput', 'damp-walls');
    await press(ctx, 'pagePublishBtn');
    assert.match($(ctx, 'pagePublishResult').textContent, /Can’t reach drafti.ng’s server/);
    assert.equal(hidden(ctx, 'pageNewSlugProblem'), true);
    server.down = false;
    await press(ctx, 'pagePublishBtn');
    assert.equal(server.pages.list[0].path, '/@hazel/damp-walls');
  } finally { await appDom.closeApp(ctx.dom); }
});

test('a draft never synced is synced before its first publish: a second device finds its page, and publishes no second one', async function () {
  var server = fakeServer(WRITER);
  server.pages.handle = 'hazel';
  var one = open(server);
  var two = null;
  try {
    await ready(one);
    one.App.createNewDraft();
    one.App.getDoc().title = 'Written a moment ago';
    one.App.getDoc().blocks[1].variants[0] = 'Fresh words.';
    var local = one.App.getDoc().id;
    await openPublish(one);
    await press(one, 'pagePublishBtn');
    var saved = Object.keys(server.drafts).filter(function (id) { return server.drafts[id].title === 'Written a moment ago'; });
    assert.equal(saved.length, 1, 'the draft went to the account first');
    var publish = sent(server, 'POST /api/pages')[0];
    assert.equal(publish.body.draftId, saved[0], 'and its page is kept under the id the account knows it by');
    assert.notEqual(publish.body.draftId, local);
    var order = server.calls.map(function (c) { return c.key; });
    assert.ok(order.lastIndexOf('POST /api/drafts') > -1 && order.indexOf('POST /api/pages') > order.indexOf('POST /api/drafts'), 'the sync came before the publish');
    assert.equal(one.App.getDoc().id, local, 'the draft here is still the one being written');
    assert.match(one.App.getDoc().meta.pageMark, /^[0-9a-f]+$/, 'and it carries the mark of what was sent');
    assert.match($(one, 'pageStatusLine').textContent, /^Published /);

    two = open(server, { drafts: [draft('Something else', 'doc-other')] });
    await ready(two);
    var arrived = two.App.getState().docs.filter(function (d) { return d.title === 'Written a moment ago'; })[0];
    assert.ok(arrived, 'the draft came to the second device');
    two.App.switchDraft(arrived.id);
    await openPublish(two);
    assert.equal(tab(two), 'Page');
    assert.match($(two, 'pageStatusLine').textContent, /^Published /, 'its page is known here');
    assert.equal($(two, 'pagePublishBtn').textContent, 'Publish again');
    assert.equal(hidden(two, 'pageNewAddressRow'), true);
    await press(two, 'pagePublishBtn');
    assert.equal(server.pages.list.length, 1, 'one page, published again');
    assert.equal(sent(server, 'POST /api/pages')[1].body.draftId, saved[0]);
    assert.match($(two, 'pagePublishResult').textContent, /^Published again, at the same address\./);
  } finally {
    await appDom.closeApp(one.dom);
    if (two) await appDom.closeApp(two.dom);
  }
});
