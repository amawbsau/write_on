'use strict';

// Stream #259, slice K1, in jsdom against the stand-in server: "Copy link" in the File menu and on a
// row by mouse (ADR 0072, amended); a link to a draft this browser does not have yet says so, or opens
// it once the account's sync brings it; and a sign-in that brings drafts ends the offer of the tour on
// that device (ADR 0067, ADR 0072, amended).
var test = require('node:test');
var assert = require('node:assert/strict');
var appDom = require('./helpers/app-dom.js');
var core = require('../src/core.js');
var fakeServer = require('./helpers/fake-drafts-server.js').fakeServer;

var WRITER = { id: 'u1', name: 'Hazel Marsh', admin: false };
var HERE = 'That link names a draft that isn’t in this browser.';

function $(ctx, id) { return ctx.doc.getElementById(id); }
function state(ctx) { return ctx.App.getState(); }
function settle(ms) { return new Promise(function (r) { setTimeout(r, ms || 60); }); }
function stored(ctx) { return JSON.parse(ctx.win.localStorage.getItem(appDom.KEYS.settings)); }
function toasts(ctx) {
  return Array.prototype.map.call(ctx.doc.querySelectorAll('#toastContainer .wo-toast'), function (n) {
    return n.firstChild.textContent;
  });
}
function title(ctx) { return $(ctx, 'docTitleInput').value; }

function drafts() {
  return [
    core.parseWorkingMarkdown('# Harbour\n\nThe boats came in late.\n', { title: 'Harbour' }),
    core.parseWorkingMarkdown('# Towpath\n\nMost mornings I walk the long way.\n', { title: 'Towpath' })
  ];
}

/** The app at `url`: signed in to `server` when one is given, else with no server at all. */
async function opened(options) {
  var opts = options || {};
  var ctx = appDom.open(Object.assign({ firstRun: true }, opts, {
    url: opts.url || 'http://localhost/',
    beforeParse: function (win) {
      win.fetch = opts.server ? opts.server.fetch : function () { return Promise.reject(new Error('offline')); };
      win.PublicKeyCredential = { parseCreationOptionsFromJSON: function (j) { return j; }, parseRequestOptionsFromJSON: function (j) { return j; } };
      if (opts.desktop) win.electronAPI = { windowAction: function () {} };
    }
  }));
  await state(ctx).recoveryReady;
  await state(ctx).accountReady;
  await settle(200);
  return ctx;
}

function returning(extra) {
  return Object.assign({ drafts: drafts(), settings: { writeFirstTold: true } }, extra);
}

test('File › Copy link copies the open draft’s address; the desktop app has no such entry', async function () {
  var ctx = await opened(returning());
  try {
    assert.equal($(ctx, 'menuCopyLink').classList.contains('wo-hidden'), false);
    assert.equal($(ctx, 'menuCopyLink').textContent.trim(), 'Copy link');
    $(ctx, 'menuCopyLink').click();
    await settle();
    assert.equal(await ctx.win.navigator.clipboard.readText(), 'http://localhost/#draft=' + state(ctx).activeDocId);
    assert.deepEqual(toasts(ctx), ['Link copied: it opens this draft in this browser only.']);
  } finally { await appDom.closeApp(ctx.dom); }

  var desk = await opened(returning({ desktop: true }));
  try {
    assert.equal($(desk, 'menuCopyLink').classList.contains('wo-hidden'), true);
  } finally { await appDom.closeApp(desk.dom); }
});

test('a right-click on a row in the Library opens its menu, "Copy link" among it', async function () {
  var ctx = await opened(returning());
  try {
    $(ctx, 'draftsMenuBtn').click();
    var row = Array.prototype.filter.call(ctx.doc.querySelectorAll('#draftsList .wo-draft-row'), function (n) { return /Towpath/.test(n.textContent); })[0];
    var ev = new ctx.win.MouseEvent('contextmenu', { bubbles: true, cancelable: true });
    row.querySelector('.wo-draft-select').dispatchEvent(ev);
    assert.equal(ev.defaultPrevented, true, 'the browser’s own menu does not open');
    var menu = ctx.doc.querySelector('.wo-popup-menu');
    assert.equal(menu.getAttribute('aria-label'), 'Actions for Towpath');
    var copy = Array.prototype.filter.call(menu.querySelectorAll('.wo-menu-item'), function (b) { return b.textContent === 'Copy link'; })[0];
    copy.click();
    await settle();
    assert.match(await ctx.win.navigator.clipboard.readText(), /#draft=/);
    assert.equal(ctx.doc.querySelector('.wo-popup-menu'), null);
  } finally { await appDom.closeApp(ctx.dom); }
});

test('a link to a draft that is not in this browser says so, and one in Recently deleted says where it is', async function () {
  var ctx = await opened(returning({ url: 'http://localhost/#draft=doc_nowhere_1' }));
  try {
    assert.equal(title(ctx), 'Harbour', 'the usual draft opens');
    assert.deepEqual(toasts(ctx), [HERE]);
  } finally { await appDom.closeApp(ctx.dom); }

  var docs = drafts();
  docs[1].meta = Object.assign({}, docs[1].meta, { deletedAt: Date.now() });
  var gone = await opened(returning({ drafts: docs, url: 'http://localhost/#draft=' + docs[1].id }));
  try {
    assert.equal(title(gone), 'Harbour');
    assert.deepEqual(toasts(gone), ['That link’s draft is in Recently deleted. Restore it there to open it.']);
  } finally { await appDom.closeApp(gone.dom); }
});

test('signed in: the draft a link names is opened when the sync brings it, and one the account has not is said so', async function () {
  var server = fakeServer(WRITER);
  server.save({ title: 'From the phone', text: '# From the phone\n\nWritten on the train.', meta: {} });
  var ctx = await opened(returning({ server: server, url: 'http://localhost/#draft=S1' }));
  try {
    assert.equal(title(ctx), 'From the phone');
    assert.deepEqual(toasts(ctx), []);
  } finally { await appDom.closeApp(ctx.dom); }

  var none = await opened(returning({ server: fakeServer(WRITER), url: 'http://localhost/#draft=S9' }));
  try {
    assert.equal(title(none), 'Harbour');
    assert.deepEqual(toasts(none), [HERE + ' Your account has no draft by that link either.']);
  } finally { await appDom.closeApp(none.dom); }
});

test('signed out on the hosted app, the note says that signing in may find it', async function () {
  var server = fakeServer(null);
  var ctx = await opened(returning({ server: server, url: 'http://localhost/#draft=S9' }));
  try {
    assert.deepEqual(toasts(ctx), [HERE + ' Sign in to look for it in your account.']);
  } finally { await appDom.closeApp(ctx.dom); }
});

test('a sign-in that brings drafts ends the offer of the tour on this device; an empty account keeps it', async function () {
  var server = fakeServer(WRITER);
  server.save({ title: 'From the phone', text: '# From the phone\n\nWritten on the train.', meta: {} });
  var ctx = await opened({ server: server });
  try {
    assert.equal(stored(ctx).startOwed.left, 0, 'not owed at a later opening');
    assert.equal(appDom.shown(ctx, 'startOffer'), false);
  } finally { await appDom.closeApp(ctx.dom); }

  var empty = await opened({ server: fakeServer(WRITER) });
  try {
    assert.ok(stored(empty).startOwed.left > 0);
    assert.equal(appDom.shown(empty, 'startOffer'), true);
  } finally { await appDom.closeApp(empty.dom); }
});

test('a draft the sync brings after the writer has started is offered, not opened over them', async function () {
  var server = fakeServer(WRITER);
  server.save({ title: 'From the phone', text: '# From the phone\n\nWritten on the train.', meta: {} });
  var release;
  var held = new Promise(function (r) { release = r; });
  var slow = Object.assign({}, server, {
    fetch: function (url, init) {
      return /api\/drafts/.test(String(url)) ? held.then(function () { return server.fetch(url, init); }) : server.fetch(url, init);
    }
  });
  var ctx = appDom.open(Object.assign(returning(), {
    url: 'http://localhost/#draft=S1',
    beforeParse: function (win) { win.fetch = slow.fetch; }
  }));
  try {
    await state(ctx).recoveryReady;
    await settle(200);
    var para = ctx.doc.querySelectorAll('#editorContainer .wo-block .wo-editable')[1];
    para.textContent = 'The boats came in late, again.';
    para.dispatchEvent(new ctx.win.InputEvent('input', { bubbles: true, inputType: 'insertText' }));
    release();
    await settle(400);
    assert.equal(title(ctx), 'Harbour', 'the writer’s draft stays');
    assert.deepEqual(toasts(ctx), ['The draft your link names has arrived from your account.']);
    ctx.doc.querySelector('.wo-toast-act').click();
    assert.equal(title(ctx), 'From the phone');
  } finally { await appDom.closeApp(ctx.dom); }
});
