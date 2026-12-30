'use strict';

// Published pages are cut from the page (stream #420, removal 5; docs/CUT.md), in jsdom: nothing
// offers, previews, lists or sets up a page, signed in or not; the server is asked nothing of pages;
// deleting an account still says they go; and what a publish stored is carried untouched.
var test = require('node:test');
var assert = require('node:assert/strict');
var appDom = require('./helpers/app-dom.js');
var fakeServer = require('./helpers/fake-drafts-server.js').fakeServer;
var byId = appDom.byId;
var shown = appDom.shown;

var WRITER = { id: 'u1', name: 'Writer', admin: false };

function draft(meta) {
  return {
    id: 'doc-a', title: 'Boats', updatedAt: 2, overflow: [],
    meta: Object.assign({ pageMark: 'abc123', wayOut: 'page' }, meta),
    blocks: [{ id: 'b0', type: 'p', variants: ['A boat is a plan.'], activeVariant: 0 }]
  };
}

function tick() {
  return new Promise(function (resolve) { setTimeout(resolve, 20); });
}

/** Signed in on the hosted app, the one place a page could be published from. */
async function signedIn(options) {
  var server = fakeServer(WRITER);
  var ctx = appDom.open(Object.assign({ drafts: [draft()], beforeParse: function (win) { win.fetch = server.fetch; } }, options));
  ctx.server = server;
  await ctx.App.getState().accountReady;
  return ctx;
}

test('signed in, no button, dialog, command or shortcut offers a page', async function () {
  var ctx = await signedIn();
  try {
    ['publishModalBtn', 'mobilePublishBtn', 'publishModal', 'pagePublishBtn', 'accountPagesHeading', 'accountTypefaceRow'].forEach(function (id) {
      assert.equal(ctx.doc.getElementById(id), null, id);
    });
    var commands = ctx.win.WriteOnCommands.COMMANDS;
    var offering = commands.filter(function (c) { return c.id === 'publish.page' || c.group === 'Publish' || /Publish/.test(c.label); });
    assert.equal(offering.map(function (c) { return c.id; }).join(), '');
    var key = new ctx.win.KeyboardEvent('keydown', { key: 'B', ctrlKey: true, shiftKey: true, bubbles: true, cancelable: true });
    ctx.doc.dispatchEvent(key);
    assert.equal(key.defaultPrevented, false, 'the shortcut is the browser\'s again');
    ['WriteOnPages', 'WriteOnPagesUi', 'WriteOnPublishUi', 'WriteOnPageShell'].forEach(function (name) {
      assert.equal(ctx.win[name], undefined, name);
    });
  } finally {
    await appDom.closeApp(ctx.dom);
  }
});

test('the account lists no pages and the server is asked nothing of them', async function () {
  var ctx = await signedIn();
  try {
    byId(ctx, 'settingsBtn').click();
    byId(ctx, 'settingsTab-account').click();
    await tick();
    var held = Array.prototype.map.call(byId(ctx, 'accountHolds').querySelectorAll('dt'), function (dt) { return dt.textContent; });
    assert.deepEqual(held, ['Drafts', 'Keys']);
    await ctx.App.syncNow();
    assert.deepEqual(ctx.server.calls.map(function (c) { return c.key; }).filter(function (k) { return /\/api\/pages/.test(k); }), []);
  } finally {
    await appDom.closeApp(ctx.dom);
  }
});

test('deleting the account still says that published pages go with it, without asking for them', async function () {
  var ctx = await signedIn();
  try {
    byId(ctx, 'settingsBtn').click();
    byId(ctx, 'settingsTab-account').click();
    await tick();
    byId(ctx, 'accountDeleteBtn').click();
    await tick();
    assert.match(byId(ctx, 'accountConfirmText').textContent, /any published pages with their index, feed and @name: their addresses stop working at once/);
    assert.deepEqual(ctx.server.calls.map(function (c) { return c.key; }).filter(function (k) { return /\/api\/pages/.test(k); }), []);
  } finally {
    await appDom.closeApp(ctx.dom);
  }
});

test('a finished draft that was published still says so', async function () {
  var ctx = appDom.open({ drafts: [draft({ finished: true, finishedAt: 3 })] });
  try {
    assert.equal(shown(ctx, 'finishedNote'), true);
    assert.match(byId(ctx, 'finishedNote').textContent, /published as a drafti\.ng page/);
  } finally {
    await appDom.closeApp(ctx.dom);
  }
});

test('what a publish stored is carried: on the device and to the account, and a backup is as it was', async function () {
  var ctx = await signedIn({ settings: { publishTab: 'file' } });
  try {
    var words = ctx.doc.querySelector('#editorContainer .wo-editable');
    words.textContent = 'Edited.';
    words.dispatchEvent(new ctx.win.Event('input', { bubbles: true }));
    await new Promise(function (resolve) { setTimeout(resolve, 500); });
    byId(ctx, 'settingHighContrast').click(); // any setting saves them all
    assert.equal(JSON.parse(ctx.win.localStorage.getItem(appDom.KEYS.settings)).publishTab, 'file');
    assert.equal(JSON.parse(ctx.win.localStorage.getItem(appDom.KEYS.docs)).docs[0].meta.pageMark, 'abc123');
    await ctx.App.syncNow();
    var saved = ctx.server.draftCalls().filter(function (c) { return c.key === 'POST /api/drafts'; });
    assert.equal(saved[saved.length - 1].body.meta.pageMark, 'abc123');
    byId(ctx, 'backupDraftsBtn').click();
    await tick();
    var zip = Buffer.from(ctx.App.getState().lastExport.data).toString('utf8');
    assert.match(zip, /boats\.md/, 'a backup holds each draft\'s working .md');
    assert.doesNotMatch(zip, /pageMark/, 'which never carried what a publish stored');
    assert.ok(JSON.parse(ctx.win.localStorage.getItem(appDom.KEYS.docs)).docs[0].meta.wayOut, 'the way out is still kept');
  } finally {
    await appDom.closeApp(ctx.dom);
  }
});
