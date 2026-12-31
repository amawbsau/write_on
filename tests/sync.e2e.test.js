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
var Sync = require('../src/sync.js');

var WRITER = { id: 'u1', name: 'Writer', admin: false };

var fakeServer = require('./helpers/fake-drafts-server.js').fakeServer;

function open(server, url, storage, options) {
  return appDom.open({
    appSample: options && options.appSample,
    url: url,
    storage: storage,
    beforeParse: function (win) { if (server) win.fetch = server.fetch; }
  });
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
  var ctx = open(server, undefined, undefined, { appSample: true }); // about the app's own sample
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
  assert.match(ctx.doc.getElementById('accountSyncedAt').textContent, /^ · synced at \d\d:\d\d$/);
  var book = JSON.parse(ctx.win.localStorage.getItem(appDom.KEYS.sync));
  assert.deepEqual(Object.keys(book), ['u1']);
  assert.equal(book.u1.map[doc.id].id, 'S1');

  // An edit is saved on its version; nothing changed, nothing is sent.
  doc.blocks[1].variants[0] = 'A first line, better.';
  await ctx.App.syncNow();
  assert.match(server.drafts.S1.text, /better/);
  var before = server.calls.length;
  await ctx.App.syncNow();
  assert.deepEqual(server.calls.slice(before).map(function (c) { return c.key; }), ['GET /api/drafts', 'GET /api/shelves', 'GET /api/writing-log'], 'the shelves (CM12) and the other devices\' writing logs (W12b) are read, not sent');
  await appDom.closeApp(ctx.dom);
});

test('an untouched sample stays here, the one before the cut too; either one edited is sent, by its words or by its figure (removal 20)', async function () {
  var core = require('../src/core.js');
  var before = require('./helpers/sample-first.js').MARKDOWN;
  var server = fakeServer(WRITER);
  var old = core.parseWorkingMarkdown(before, { title: 'Settling Into the Right Words' });
  var sample = require('../src/welcome.js').createWelcomeDocument();
  var ctx = appDom.open({ firstRun: true, drafts: [old, sample], beforeParse: function (win) { win.fetch = server.fetch; } });
  await ready(ctx);
  assert.deepEqual(server.texts(), [], 'neither is sent');
  var docs = ctx.App.getState().docs;
  docs[0].blocks[1].variants[0] += ' A word of mine.';
  await ctx.App.syncNow();
  assert.equal(server.texts().length, 1);
  assert.match(server.texts()[0], /A word of mine\./);
  docs[1].meta.images['two-doughs'].dataUri = 'data:image/svg+xml;base64,PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciLz4=';
  await ctx.App.syncNow();
  assert.equal(server.texts().length, 2, 'the figure drawn again and no word changed: sent');
  assert.match(server.texts()[1], /Leave the Bread Alone/);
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

test('a draft deleted here goes to Recently deleted on the server too; Delete now deletes it there (WH17)', async function () {
  var server = fakeServer(WRITER);
  var ctx = open(server);
  await ready(ctx);
  var doc = write(ctx, 'Short-lived.');
  await ctx.App.syncNow();
  assert.equal(server.texts().length, 1);
  ctx.doc.getElementById('draftsMenuBtn').click();
  ctx.doc.querySelector('[aria-label="Delete draft Untitled draft"]').click();
  await ctx.App.syncNow();
  assert.equal(typeof server.drafts.S1.meta.deletedAt, 'number', 'the deleted-at date travels');
  ctx.doc.querySelector('#draftsLists [data-list="deleted"]').click();
  ctx.doc.querySelector('[aria-label="Delete now Untitled draft"]').click();
  await ctx.App.syncNow();
  assert.deepEqual(server.texts(), []);
  assert.equal(ctx.App.getState().docs.indexOf(doc), -1);
  await appDom.closeApp(ctx.dom);
});

test('finished and deleted travel with the account: marked on one device, they show so on another (WH17)', async function () {
  var server = fakeServer(WRITER);
  var ctx = open(server);
  await ready(ctx);
  var done = write(ctx, 'Finished piece.');
  var binned = write(ctx, 'Binned piece.');
  ctx.doc.getElementById('draftsMenuBtn').click();
  ctx.App.markDraftFinished(done.id);
  ctx.App.removeDraft(binned.id);
  await ctx.App.syncNow();
  function metaOf(words) {
    return Object.keys(server.drafts).map(function (id) { return server.drafts[id]; }).filter(function (d) { return d.text.indexOf(words) !== -1; })[0].meta;
  }
  assert.equal(metaOf('Finished piece.').finished, true);
  assert.equal(typeof metaOf('Binned piece.').deletedAt, 'number');
  assert.equal(server.drafts.S1.title, '', 'an untitled draft is sent with an empty title');
  await appDom.closeApp(ctx.dom);

  var other = open(server);
  await ready(other);
  other.doc.getElementById('draftsMenuBtn').click();
  function shelfOfText(words) {
    var d = other.App.getState().docs.filter(function (x) { return x.blocks.some(function (b) { return b.variants[0] === words; }); })[0];
    return other.win.WriteOnDraftLists.listOf(d);
  }
  assert.equal(shelfOfText('Finished piece.'), 'finished');
  assert.equal(shelfOfText('Binned piece.'), 'deleted');
  assert.equal(other.doc.querySelector('#draftsLists [data-list="finished"]').textContent, 'Finished (1)');
  assert.equal(other.doc.querySelector('#draftsLists [data-list="deleted"]').textContent, 'Recently deleted (1)');

  // Moved back on this device, it is a draft again on the server.
  var back = other.App.getState().docs.filter(function (x) { return other.win.WriteOnDraftLists.listOf(x) === 'finished'; })[0];
  other.App.moveDraftBack(back.id);
  await other.App.syncNow();
  assert.equal('finished' in metaOf('Finished piece.'), false);
  await appDom.closeApp(other.dom);
});

test('deleted Overflow cards travel with the account as meta, out of the text: deleted on one device, waiting on another (ADR 0045)', async function () {
  var server = fakeServer(WRITER);
  var ctx = open(server);
  await ready(ctx);
  var doc = write(ctx, 'Harbour piece.');
  doc.overflow = [{ id: 'ov_sync_1', text: 'Gulls on the wall.', createdAt: 1 }, { id: 'ov_sync_2', text: 'Nets drying.', createdAt: 2 }];
  ctx.App.toggleOverflowDrawer(true);
  ctx.doc.querySelector('#overflowList .wo-card .wo-card-delete').click();
  // A source card goes the same way (ADR 0069): in the meta, out of the text.
  ctx.win.WriteOnSourceCards.add(doc, { excerpt: 'Herring were the town.', source: { title: 'The Silver Darlings', author: 'Gunn, Neil M.', year: '1941' } }, 3, ctx.Core.nextId);
  await ctx.App.syncNow();
  var sent = server.drafts.S1;
  assert.equal(sent.meta.sourceCards.cards[0].excerpt, 'Herring were the town.');
  assert.equal(sent.text.indexOf('Herring'), -1, 'the working text sent leaves the source cards out');
  assert.equal(sent.meta.deletedCards.length, 1);
  assert.equal(sent.meta.deletedCards[0].text, 'Gulls on the wall.');
  assert.equal(sent.text.indexOf('Gulls'), -1, 'the working text sent leaves the deleted card out');
  assert.match(sent.text, /Nets drying\./);
  await appDom.closeApp(ctx.dom);

  var other = open(server);
  await ready(other);
  var pulled = other.App.getState().docs.filter(function (d) { return d.overflow.length === 1; })[0];
  other.App.switchDraft(pulled.id);
  other.App.toggleOverflowDrawer(true);
  assert.equal(other.doc.getElementById('sourcesBadge').textContent, '1', 'the source card is on the other device');
  assert.equal(other.win.WriteOnSourceCards.groups(pulled)[0].heading, 'Gunn, The Silver Darlings');
  assert.equal(other.doc.querySelector('#overflowDeleted .wo-deleted-card-text').textContent, 'Gulls on the wall.');
  other.doc.querySelector('#overflowDeleted [aria-label="Restore card: Gulls on the wall."]').click();
  await other.App.syncNow();
  assert.equal('deletedCards' in server.drafts.S1.meta, false, 'restored there, it is a card again on the server');
  assert.match(server.drafts.S1.text, /Gulls on the wall\./);
  await appDom.closeApp(other.dom);
});

/**
 * A signed-in page and its server as an app before ADR 0074 left them: a draft whose one Overflow
 * card holds a blank line, sent, and its sum kept, without the card's marker. Gives { server, storage }.
 */
async function leftByAnOlderApp() {
  var server = fakeServer(WRITER);
  var ctx = open(server);
  await ready(ctx);
  var doc = write(ctx, 'Kept words.');
  doc.overflow = [{ id: 'ov-one', text: 'Cut.\n\nStill the same card.', createdAt: 1 }];
  await ctx.App.syncNow();
  ctx.doc.getElementById('docTitleInput').dispatchEvent(new ctx.win.Event('input', { bubbles: true })); // saves the draft as it is
  await new Promise(function (resolve) { setTimeout(resolve, 260); });
  var sent = server.draftCalls().filter(function (c) { return c.key === 'POST /api/drafts'; })[0].body;
  var unmarked = sent.text.replace('<!-- card -->\n\n', '');
  assert.match(unmarked, /<!-- overflow -->\n\nCut\.\n\nStill the same card\.\n$/);
  server.drafts.S1.text = unmarked;
  var book = JSON.parse(ctx.win.localStorage.getItem(appDom.KEYS.sync));
  book.u1.map[doc.id].sum = Sync.sum({ title: sent.title, text: unmarked, meta: sent.meta });
  var storage = {};
  storage[appDom.KEYS.docs] = ctx.win.localStorage.getItem(appDom.KEYS.docs);
  storage[appDom.KEYS.sync] = JSON.stringify(book);
  await appDom.closeApp(ctx.dom);
  return { server: server, storage: storage, id: doc.id };
}

function cardTexts(doc) {
  return Array.from(doc.overflow, function (c) { return c.text; });
}

test('a draft with one card, synced by an app before the card had its marker, is not sent again until it is edited (ADR 0074)', async function () {
  var left = await leftByAnOlderApp();
  var ctx = open(left.server, undefined, left.storage);
  var before = left.server.calls.length;
  await ready(ctx);
  var posts = function () { return left.server.calls.slice(before).filter(function (c) { return c.key === 'POST /api/drafts'; }); };
  assert.deepEqual(posts(), [], 'no new version of words nobody changed');

  var doc = ctx.App.getState().docs.filter(function (d) { return d.id === left.id; })[0];
  doc.blocks[1].variants[0] = 'Kept words, and more.';
  await ctx.App.syncNow();
  assert.equal(posts().length, 1);
  assert.match(left.server.drafts.S1.text, /<!-- overflow -->\n\n<!-- card -->\n\nCut\.\n\nStill the same card\./);
  await appDom.closeApp(ctx.dom);
});

test('a draft synced by 1.0.0 with ## alone, or a line break in a quotation\'s take, is not sent again until it is edited (ADR 0074)', async function () {
  var server = fakeServer(WRITER);
  var ctx = open(server);
  await ready(ctx);
  var doc = write(ctx, 'Kept words.');
  doc.blocks.push(ctx.Core.createBlock('p', ['##']), ctx.Core.createBlock('quote', ['one\\\ntwo', 'three']), ctx.Core.createBlock('ul', ['', 'two']), ctx.Core.createBlock('h2', ['']));
  await ctx.App.syncNow();
  ctx.doc.getElementById('docTitleInput').dispatchEvent(new ctx.win.Event('input', { bubbles: true }));
  await new Promise(function (resolve) { setTimeout(resolve, 260); });
  var sent = server.draftCalls().filter(function (c) { return c.key === 'POST /api/drafts'; })[0].body;
  var older = sent.text.replace('\\##', '##'); // as 1.0.0 wrote it
  assert.match(older, /\n\n##\n\n:::alt\n> one\\\n> two\n---\n> three\n:::\n\n:::alt\n- \n---\n- two\n:::\n\n## \n$/);
  server.drafts.S1.text = older;
  var book = JSON.parse(ctx.win.localStorage.getItem(appDom.KEYS.sync));
  book.u1.map[doc.id].sum = Sync.sum({ title: sent.title, text: older, meta: sent.meta });
  var storage = {};
  storage[appDom.KEYS.docs] = ctx.win.localStorage.getItem(appDom.KEYS.docs);
  storage[appDom.KEYS.sync] = JSON.stringify(book);
  await appDom.closeApp(ctx.dom);

  var again = open(server, undefined, storage);
  var before = server.calls.length;
  await ready(again);
  assert.deepEqual(server.calls.slice(before).filter(function (c) { return c.key === 'POST /api/drafts'; }), [], 'no new version of words nobody changed');
  assert.equal(again.App.getState().docs.length, JSON.parse(storage[appDom.KEYS.docs]).docs.length, 'nor is it kept twice');
  await appDom.closeApp(again.dom);
});

test('that draft, edited meanwhile on another device, takes the edit and is not kept twice (ADR 0074)', async function () {
  var left = await leftByAnOlderApp();
  left.server.save({ id: 'S1', base: left.server.drafts.S1.head, title: '', text: 'Edited on the phone.\n\n<!-- overflow -->\n\n<!-- card -->\n\nCut.\n\nStill the same card.\n', meta: {} });
  var ctx = open(left.server, undefined, left.storage);
  await ready(ctx);
  var drafts = ctx.App.getState().docs.filter(function (d) { return d.overflow.length && cardTexts(d)[0].indexOf('Cut.') === 0; });
  assert.equal(drafts.length, 1, 'one draft, not two');
  assert.equal(drafts[0].blocks[0].variants[0], 'Edited on the phone.');
  assert.deepEqual(cardTexts(drafts[0]), ['Cut.\n\nStill the same card.']);
  assert.doesNotMatch(ctx.doc.getElementById('toastContainer').textContent, /both kept/);
  await appDom.closeApp(ctx.dom);
});

test('a session that ended on the server leaves the drafts here and offers sign-in', async function () {
  var server = fakeServer(WRITER);
  var ctx = open(server);
  await ready(ctx);
  write(ctx, 'Kept here.');
  server.user = null;
  await ctx.App.syncNow();
  assert.equal(ctx.doc.getElementById('settingsAccountWho').textContent, 'No one is signed in on this device.');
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

// Slice U1 (issue #21): the save status beside the title comes forward only when the sync needs
// the writer: signed out by the server, a draft kept twice, offline with changes waiting.
function status(ctx) {
  var node = ctx.doc.getElementById('saveStatus');
  return { text: node.textContent, needs: node.classList.contains('is-needs'), act: node.getAttribute('data-act') };
}

// Slice U12: the pen nib carries the same status: its look, calm or needs (the exclamation mark).
function nibLook(ctx) {
  return ctx.doc.getElementById('saveNib').getAttribute('data-look');
}

test('synced, the save status is calm; offline with changes waiting it comes forward, and calms once they are sent', async function () {
  var server = fakeServer(WRITER);
  var ctx = open(server);
  await ready(ctx);
  write(ctx, 'Synced line.');
  await ctx.App.syncNow();
  assert.equal(status(ctx).needs, false);
  server.down = true;
  await ctx.App.syncNow();
  assert.equal(status(ctx).needs, false, 'offline with nothing waiting asks nothing');
  ctx.App.getDoc().blocks[1].variants[0] = 'Written on the train, offline.';
  await ctx.App.syncNow();
  assert.deepEqual(status(ctx), { text: 'Offline: changes waiting', needs: true, act: 'account' });
  assert.equal(nibLook(ctx), 'needs', 'the nib lights its tile');
  ctx.doc.getElementById('saveNib').click();
  assert.equal(ctx.doc.getElementById('settingsPanel-account').classList.contains('wo-hidden'), false, 'the nib opens Settings at the Account tab');
  ctx.doc.getElementById('settingsModal').classList.add('wo-hidden');
  ctx.doc.getElementById('saveStatus').click();
  assert.equal(ctx.doc.getElementById('settingsPanel-account').classList.contains('wo-hidden'), false, 'it opens Settings at the Account tab, which says more');
  assert.match(ctx.doc.getElementById('accountSyncStatus').textContent, /^Offline/);
  server.down = false;
  await ctx.App.syncNow();
  assert.equal(status(ctx).needs, false);
  assert.equal(nibLook(ctx), 'calm', 'and the nib is the logo again');
  await appDom.closeApp(ctx.dom);
});

test('saved here but not yet synced, the nib looks exactly as when synced', async function () {
  var server = fakeServer(WRITER);
  var ctx = open(server);
  await ready(ctx);
  write(ctx, 'Synced line.');
  await ctx.App.syncNow();
  var nib = ctx.doc.getElementById('saveNib');
  var synced = nib.className + ' ' + nibLook(ctx);
  var title = ctx.doc.getElementById('docTitleInput');
  title.value = 'A later title';
  title.dispatchEvent(new ctx.win.Event('input', { bubbles: true }));
  await new Promise(function (resolve) { setTimeout(resolve, 300); });
  assert.equal(status(ctx).text, 'Saved on this device, not yet synced');
  assert.equal(nib.className + ' ' + nibLook(ctx), synced, 'no change between saved and not yet synced');
  await appDom.closeApp(ctx.dom);
});

test('a full account says why on the save status and the Account tab; clearing history there sends the draft again', async function () {
  var server = fakeServer(WRITER);
  var ctx = open(server);
  await ready(ctx);
  var older = write(ctx, 'First words.');
  await ctx.App.syncNow();
  older.blocks[1].variants[0] = 'Second words.';
  await ctx.App.syncNow();
  server.saveRefused = [507, 'storage_full'];
  write(ctx, 'No room for this.');
  await ctx.App.syncNow();
  assert.deepEqual(status(ctx), { text: 'Account full: not all synced', needs: true, act: 'account' });
  assert.match(ctx.doc.getElementById('accountSyncStatus').textContent, /is full.*1 draft.*Nothing is lost.*old history/);
  server.saveRefused = null;
  await ctx.App.syncNow();
  assert.equal(server.texts().length, 1, 'held, not resent every pass');

  // Making room: the older versions of another draft, deleted from its history.
  ctx.App.switchDraft(older.id);
  ctx.doc.getElementById('openTimelapseBtn').click();
  ctx.doc.getElementById('timelapseServerBtn').click();
  await ctx.App.getState().serverHistoryReady;
  await settle();
  ctx.doc.getElementById('historyDeleteOlderBtn').click();
  ctx.doc.getElementById('historyConfirmYesBtn').click();
  await ctx.App.getState().serverHistoryReady;
  await settle();
  await ctx.App.syncNow();
  assert.match(server.texts().join(), /No room for this/);
  assert.equal(ctx.doc.getElementById('accountSyncStatus').textContent, '');
  assert.equal(status(ctx).needs, false);
  await appDom.closeApp(ctx.dom);
});

test('saving too fast: the status says it will go again, and it does after Retry-After', async function () {
  var server = fakeServer(WRITER);
  var ctx = open(server);
  await ready(ctx);
  server.saveRefused = [429, 'too_many_requests', 1];
  write(ctx, 'Sent in a moment.');
  await ctx.App.syncNow();
  assert.match(ctx.doc.getElementById('accountSyncStatus').textContent, /sent again by itself shortly/);
  server.saveRefused = null;
  await new Promise(function (resolve) { setTimeout(resolve, 1300); });
  assert.match(server.texts().join(), /Sent in a moment/);
  assert.equal(ctx.doc.getElementById('accountSyncStatus').textContent, '');
  await appDom.closeApp(ctx.dom);
});

test('a draft kept twice comes forward until the writer looks at the drafts; signed out by the server comes forward until signed in', async function () {
  var server = fakeServer(WRITER);
  var ctx = open(server);
  await ready(ctx);
  var doc = write(ctx, 'Here first.');
  await ctx.App.syncNow();
  ctx.App.getDoc().blocks[1].variants[0] = 'Rewritten here.';
  var id = Object.keys(server.drafts)[0];
  server.save({ id: id, base: server.drafts[id].head, title: doc.title, text: '# ' + doc.title + '\n\nRewritten on the phone.', meta: {} });
  await ctx.App.syncNow();
  assert.deepEqual(status(ctx), { text: 'Kept twice: ' + doc.title, needs: true, act: 'drafts' });
  await ctx.App.syncNow();
  assert.equal(status(ctx).needs, true, 'the next pass doesn\'t hide it');
  assert.equal(nibLook(ctx), 'needs');
  ctx.doc.getElementById('saveNib').click();
  assert.equal(ctx.doc.getElementById('draftsSidebar').classList.contains('wo-hidden'), false, 'it opens the drafts');
  assert.equal(status(ctx).needs, false, 'and is calm once seen');

  server.user = null;
  await ctx.App.syncNow();
  assert.deepEqual(status(ctx), { text: 'Signed out: not syncing', needs: true, act: 'account' });
  assert.equal(nibLook(ctx), 'needs');
  ctx.doc.getElementById('saveNib').click();
  assert.equal(ctx.doc.querySelector('[data-account-view="signedOut"]').classList.contains('wo-hidden'), false, 'it opens sign-in');
  await appDom.closeApp(ctx.dom);
});

test('signing out by hand is not a signed-out warning', async function () {
  var server = fakeServer(WRITER);
  var ctx = open(server);
  await ready(ctx);
  ctx.doc.getElementById('settingsBtn').click();
  ctx.doc.getElementById('settingsTab-account').click();
  ctx.doc.getElementById('accountSignOutBtn').click();
  await settle();
  assert.equal(status(ctx).needs, false);
  await appDom.closeApp(ctx.dom);
});

// Slice DR12 (issue #21, design review 2, finding 9): offline and signed in, the Account tab says
// one thing, the sync line's; the account's own status stays empty while the page knows it is offline.
function accountTabText(ctx) {
  var panel = ctx.doc.getElementById('settingsPanel-account');
  var parts = [];
  var walker = ctx.doc.createTreeWalker(panel, 4);
  for (var t = walker.nextNode(); t; t = walker.nextNode()) {
    if (!t.parentElement.closest('.wo-hidden')) parts.push(t.nodeValue);
  }
  return parts.join(' ');
}

[WRITER, { id: 'u1', name: 'Admin', admin: true }].forEach(function (who) {
test('offline and signed in' + (who.admin ? ' as an admin' : '') + ', the Account tab has one offline sentence, the sync line\'s', async function () {
  var server = fakeServer(who);
  var ctx = open(server);
  await ready(ctx);
  server.down = true;
  write(ctx, 'Written on the train.');
  await ctx.App.syncNow();
  ctx.App.openAccount ? ctx.App.openAccount() : ctx.doc.getElementById('mobileAccountBtn').click();
  await settle();
  await settle();
  var text = accountTabText(ctx);
  var offline = text.match(/Offline\.|Can’t reach|Check the connection/g) || [];
  assert.deepEqual(offline, ['Offline.'], text);
  assert.equal(ctx.doc.getElementById('accountStatus').textContent, '');
  server.down = false;
  await ctx.App.syncNow();
  await appDom.closeApp(ctx.dom);
});
});

test('online, a refused account request still says so in the account\'s status', async function () {
  var server = fakeServer(WRITER);
  var ctx = open(server);
  await ready(ctx);
  ctx.doc.getElementById('mobileAccountBtn').click();
  await settle();
  server.down = true;
  ctx.doc.getElementById('accountSignOutBtn').click();
  await settle();
  assert.match(ctx.doc.getElementById('accountStatus').textContent, /Can’t reach drafti.ng’s server/,
    'a request that failed while the page thought it was online keeps its words');
  server.down = false;
  await appDom.closeApp(ctx.dom);
});

/* What only this device holds stays through a sync (stream #188, `sync-keeps`) */

function here(value) { return JSON.parse(JSON.stringify(value)); }
function draftOf(ctx, id) { return ctx.App.getState().docs.filter(function (d) { return d.id === id; })[0]; }
function wordsOf(doc) { return doc.blocks.map(function (b) { return b.variants[0]; }).join('|'); }
function posts(server) { return server.calls.filter(function (c) { return c.key === 'POST /api/drafts'; }).length; }

/** The other device saves the draft: its text through `edit`, its meta with `meta` over it. */
function editThere(server, edit, meta) {
  var d = server.drafts.S1;
  server.save({ id: 'S1', base: d.head, title: d.title, text: edit ? edit(d.text) : d.text, meta: Object.assign({}, d.meta, meta) });
}
function swap(from, to) {
  return function (text) {
    assert.ok(text.indexOf(from) !== -1, 'the server\'s text has ' + from);
    return text.replace(from, to);
  };
}

/** A page signed in with a synced draft: `run(ctx, server, doc)`. */
async function synced(run, meta) {
  var server = fakeServer(WRITER);
  var para = function (id, text) { return { id: id, type: 'p', ghosted: false, variants: [text], activeVariant: 0 }; };
  var walk = {
    id: 'walk', title: 'Walk', createdAt: 1000, updatedAt: 2000, editedAt: 2000, filePath: '/work/walk.md',
    blocks: [para('p1', 'One.'), para('p2', 'Two.'), para('p3', 'Three.')],
    overflow: [{ id: 'k1', text: 'A gull.', createdAt: 1 }, { id: 'k2', text: 'A rope.', createdAt: 1 }],
    meta: Object.assign({ fileMark: 'mark', overflowNotes: 'Ring.', paragraphNotes: [{ blockId: 'p2', lead: 'Two.', note: 'Why?' }] }, meta)
  };
  var ctx = appDom.open({ drafts: [walk], beforeParse: function (win) { win.fetch = server.fetch; } });
  try {
    await ready(ctx);
    assert.equal(server.texts().length, 1);
    await run(ctx, server, ctx.App.getDoc());
  } finally {
    await appDom.closeApp(ctx.dom);
  }
}

/** An edit made here in Source, which is one Undo step. */
function editHere(ctx, from, to) {
  var box = ctx.doc.getElementById('sourceTextarea');
  ctx.doc.getElementById('sourceToggleBtn').click();
  box.value = swap(from, to)(box.value);
  ctx.doc.getElementById('sourceToggleBtn').click();
}

test('a draft changed on another device takes its words and meta, and keeps its creation date, ids and file mark', async function () {
  await synced(async function (ctx, server) {
    editThere(server, function (t) { return swap('Two.', 'Two, there.')(swap('A gull.', 'A tern.')(t)); }, { tags: ['harbour'], overflowNotes: 'Rung.' });
    var before = posts(server);
    await ctx.App.syncNow();
    var doc = draftOf(ctx, 'walk');
    assert.equal(wordsOf(doc), 'One.|Two, there.|Three.');
    assert.deepEqual(here(doc.blocks.map(function (b) { return b.id; })), ['p1', 'p2', 'p3']);
    assert.deepEqual(here(doc.overflow.map(function (c) { return [c.id, c.text]; })), [['k1', 'A tern.'], ['k2', 'A rope.']]);
    assert.deepEqual([doc.createdAt, doc.filePath, doc.meta.fileMark, doc.meta.overflowNotes], [1000, '/work/walk.md', 'mark', 'Rung.']);
    assert.deepEqual(here(doc.meta.tags), ['harbour']);
    assert.equal(doc.meta.paragraphNotes[0].blockId, 'p2', 'the note is on its paragraph');
    await ctx.App.syncNow();
    await ctx.App.syncNow();
    assert.equal(posts(server), before, 'a draft just taken is not sent back');
    assert.equal('fileMark' in server.drafts.S1.meta, false);
  });
});

test('Undo and Redo after words came from another device never put this device\'s older words over them', async function () {
  await synced(async function (ctx, server) {
    editHere(ctx, 'One.', 'One, here.');
    editHere(ctx, 'One, here.', 'One, here again.');
    ctx.App.performUndo();
    await ctx.App.syncNow();
    editThere(server, swap('Three.', 'Three, there.'));
    await ctx.App.syncNow();
    ctx.App.performUndo();
    ctx.App.performRedo();
    assert.equal(wordsOf(ctx.App.getDoc()), 'One, here.|Two.|Three, there.');
    await ctx.App.syncNow();
    assert.match(server.drafts.S1.text, /One, here\.[^]*Three, there\./);

    // An edit made since is undone as ever, and goes no further back.
    editHere(ctx, 'Two.', 'Two, here.');
    ctx.App.performUndo();
    assert.equal(ctx.App.performUndo(), false);
    assert.equal(wordsOf(ctx.App.getDoc()), 'One, here.|Two.|Three, there.');
  });
});

test('Undo after only tags, notes or cards came keeps them, and takes back the edit made here', async function () {
  await synced(async function (ctx, server) {
    editHere(ctx, 'One.', 'One, here.');
    await ctx.App.syncNow();
    editThere(server, swap('A gull.', 'A gull.\n\n<!-- card -->\n\nA card from there.'), { tags: ['harbour'], overflowNotes: 'Ring. And from there.' });
    await ctx.App.syncNow();
    var cards = function () { return cardTexts(ctx.App.getDoc()).sort(); };
    var came = cards();
    assert.ok(came.indexOf('A card from there.') !== -1, came.join('|'));
    assert.equal(ctx.App.performUndo(), true);
    var doc = ctx.App.getDoc();
    assert.equal(wordsOf(doc), 'One.|Two.|Three.');
    assert.deepEqual(cards(), came);
    assert.equal(doc.meta.overflowNotes, 'Ring. And from there.');
    assert.deepEqual(here(doc.meta.tags), ['harbour']);
    ctx.App.performRedo();
    assert.equal(wordsOf(ctx.App.getDoc()), 'One, here.|Two.|Three.');
    assert.deepEqual(cards(), came);
    await ctx.App.syncNow();
    assert.match(server.drafts.S1.text, /One, here\.[^]*A card from there\./);
  });
});

test('Undo steps of another draft stay when words come for this one', async function () {
  await synced(async function (ctx, server) {
    var mine = write(ctx, 'Mine.');
    editHere(ctx, 'Mine.', 'Mine, edited.');
    editThere(server, swap('One.', 'One, there.'));
    await ctx.App.syncNow();
    assert.equal(ctx.App.performUndo(), true);
    assert.equal(ctx.App.getDoc().id, mine.id);
    assert.equal(ctx.App.getDoc().blocks[1].variants[0], 'Mine.');
    assert.match(wordsOf(draftOf(ctx, 'walk')), /One, there\./);
  });
});

test('a finished draft takes another device\'s words whole; moved back, Undo does not reach the words from before them', async function () {
  await synced(async function (ctx, server) {
    editHere(ctx, 'One.', 'One, here.');
    ctx.App.markDraftFinished('walk');
    ctx.App.switchDraft('walk');
    await ctx.App.syncNow();
    editThere(server, swap('Two.', 'Two, there.'));
    await ctx.App.syncNow();
    await settle();
    assert.equal(wordsOf(ctx.App.getDoc()), 'One, here.|Two, there.|Three.');
    assert.equal(ctx.App.getDoc().blocks[1].id, 'p2');
    assert.equal(ctx.App.performUndo(), false, 'read-only');
    ctx.App.moveDraftBack('walk');
    ctx.App.performUndo();
    assert.equal(wordsOf(ctx.App.getDoc()), 'One, here.|Two, there.|Three.');
    await ctx.App.syncNow();
    assert.match(server.drafts.S1.text, /Two, there\./);
  });
});

test('Source opened while a pass runs: what came waits, and Source\'s old text never goes over it', async function () {
  await synced(async function (ctx, server) {
    editThere(server, swap('Two.', 'Two, there.'));
    var pass = ctx.App.syncNow();
    ctx.doc.getElementById('sourceToggleBtn').click();
    var box = ctx.doc.getElementById('sourceTextarea');
    await pass;
    assert.match(box.value, /Two\./);
    box.value = box.value.replace('One.', 'One, in Source.');
    ctx.doc.getElementById('sourceToggleBtn').click();
    await ctx.App.syncNow();
    var texts = ctx.App.getState().docs.map(wordsOf);
    assert.ok(texts.some(function (t) { return /One, in Source\./.test(t); }), texts.join(' / '));
    assert.ok(texts.some(function (t) { return /Two, there\./.test(t); }), texts.join(' / '));
    assert.match(ctx.doc.getElementById('toastContainer').textContent, /both kept/);
  });
});
