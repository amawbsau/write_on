'use strict';

// Nothing stored is written over by an app that couldn't read it (stream #188, failed-reads; ADR 0080),
// in jsdom with an IndexedDB in memory whose reads can be made to fail: a draft's archive of older
// snapshots, the recovery copy of the drafts at boot, and two windows on one database. The real
// IndexedDB is in tests/failed-reads.journey.test.js.
var test = require('node:test');
var assert = require('node:assert/strict');
var appDom = require('./helpers/app-dom.js');
var memoryIdb = require('./helpers/memory-idb.js').memoryIdb;
var core = require('../src/core.js');

var DOCS = appDom.KEYS.docs;
var ARCHIVE = appDom.KEYS.snapshots + ':';
var RETRY = 1300; // the first try again comes a second after the failure

function pause(ms) { return new Promise(function (r) { setTimeout(r, ms || 60); }); }

function draft(id, words, at, more) {
  var doc = core.createDocument({ id: id, title: id, updatedAt: at, blocks: [
    { id: id + '-0', type: 'h1', variants: [id], activeVariant: 0 }, { id: id + '-1', type: 'p', variants: [words], activeVariant: 0 }] });
  return Object.assign(doc, { createdAt: 1, editedAt: at }, more);
}

function stored(drafts, active) { return JSON.stringify({ activeDocId: active || drafts[0].id, docs: drafts }); }

function snapshot(id, at) {
  return { id: id, label: 'Edit milestone', timestamp: at, words: 1, blocksJson: JSON.stringify(draft('Harbour', id, 1).blocks) };
}

function many(n) {
  return Array.from({ length: n }, function (_, i) { return snapshot('recent-' + i, 1000 + i); });
}

async function open(idb, options) {
  var opts = options || {};
  var ctx = appDom.open(Object.assign({}, opts, { beforeParse: function (win) {
    if (idb) idb.install(win);
    if (opts.beforeParse) opts.beforeParse(win);
  } }));
  ctx.idb = idb;
  ctx.state = ctx.App.getState();
  ctx.source = await ctx.state.recoveryReady;
  await ctx.state.snapshotsReady;
  await appDom.settle(ctx);
  return ctx;
}

async function close(ctx) {
  await ctx.state.snapshotQueue;
  await appDom.closeApp(ctx.dom);
}

// Copied, since the page's arrays are of the window's own Array.
function ids(list) { return Array.from(list, function (s) { return s.id; }); }
function toasts(ctx) { return Array.from(ctx.doc.querySelectorAll('#toastContainer .wo-toast')).map(function (n) { return n.textContent; }).join('\n'); }
function text(doc) { return doc.blocks.map(function (b) { return b.variants[b.activeVariant]; }).join(' | '); }
function texts(raw) { return JSON.parse(raw).docs.map(text); }
function here(ctx) { return Array.from(ctx.state.docs, text); }
function local(ctx) { return ctx.win.localStorage.getItem(DOCS); }

/** Words typed as the writer types them: an Undo step, the words, a save. */
async function write(ctx, words) {
  ctx.App.formatDocumentTypography(); // an Undo step, as an edit makes
  ctx.App.getDoc().blocks[1].variants[0] = words;
  await ctx.App.saveNow();
}

/* A draft's archive of older snapshots --------------------------------------------------------- */

async function withArchive(value) {
  var idb = memoryIdb();
  var ctx = await open(idb, { drafts: [draft('Harbour', 'The boats came in.', 5)] });
  ctx.key = ARCHIVE + 'Harbour';
  ctx.App.getDoc().meta.historySnapshots = many(30);
  if (value !== undefined) idb.data.set(ctx.key, value);
  return ctx;
}

function older() { return ['old-1', 'old-2', 'old-3'].map(function (id, i) { return snapshot(id, 10 + i); }); }

test('an archive that can’t be read isn’t written over; the snapshots stay with the draft until it can', async function () {
  var ctx = await withArchive(JSON.stringify(older()));
  var before = ctx.idb.data.get(ctx.key);
  ctx.idb.failReads = true;
  ctx.App.recordHistorySnapshot('While it fails', true);
  await ctx.state.snapshotQueue;
  assert.equal(ctx.idb.data.get(ctx.key), before, 'the archive is as it was');
  assert.equal(ctx.App.getDoc().meta.historySnapshots.length, 31, 'and nothing left the draft');
  assert.match(toasts(ctx), /they stay with the draft\. Nothing is dropped/);
  ctx.idb.failReads = false;
  ctx.App.recordHistorySnapshot('Once it is read', true);
  await ctx.state.snapshotQueue;
  assert.deepEqual(ids(JSON.parse(ctx.idb.data.get(ctx.key))), ['old-1', 'old-2', 'old-3', 'recent-0', 'recent-1']);
  assert.equal(ctx.App.getDoc().meta.historySnapshots.length, 30);
  await close(ctx);
});

test('a database that can’t be opened costs no snapshot either', async function () {
  var idb = memoryIdb();
  idb.data.set(ARCHIVE + 'Harbour', JSON.stringify(older()));
  idb.failOpen = true;
  var ctx = await open(idb, { drafts: [draft('Harbour', 'The boats came in.', 5, { meta: { historySnapshots: many(30) } })] });
  assert.equal(ctx.App.getDoc().meta.historySnapshots.length, 31);
  idb.failOpen = false;
  ctx.App.recordHistorySnapshot('Once it opens', true);
  await ctx.state.snapshotQueue;
  assert.deepEqual(ids(JSON.parse(idb.data.get(ARCHIVE + 'Harbour'))), ['old-1', 'old-2', 'old-3', 'recent-0', 'recent-1']);
  await close(ctx);
});

test('Time-Lapse with an archive that can’t be read shows the recent snapshots and says so; opened again it shows them all', async function () {
  var ctx = await withArchive(JSON.stringify(older()));
  ctx.idb.failReads = true;
  ctx.App.openTimelapse();
  assert.equal(await ctx.state.timelapseReady, false);
  assert.equal(ctx.state.timelapseSnapshots.length, 31, 'the recent ones and now');
  assert.ok(appDom.shown(ctx, 'timelapseUnread'));
  assert.match(appDom.byId(ctx, 'timelapseUnread').textContent, /^The older snapshots couldn’t be read just now\. They are still stored/);
  ctx.App.closeTimelapse();
  ctx.idb.failReads = false;
  await ctx.state.snapshotQueue;
  ctx.App.openTimelapse();
  assert.ok(!appDom.shown(ctx, 'timelapseUnread'));
  assert.equal(await ctx.state.timelapseReady, true);
  assert.deepEqual(ids(ctx.state.timelapseSnapshots).slice(0, 4), ['old-1', 'old-2', 'old-3', 'recent-0']);
  assert.ok(!appDom.shown(ctx, 'timelapseUnread'));
  await close(ctx);
});

test('an archive that is damaged is kept whole inside the new one, and the history goes on', async function () {
  var ctx = await withArchive('[{"id":"old-1","blocksJ');
  ctx.App.recordHistorySnapshot('One', true);
  await ctx.state.snapshotQueue;
  ctx.App.recordHistorySnapshot('Two', true);
  await ctx.state.snapshotQueue;
  var list = JSON.parse(ctx.idb.data.get(ctx.key));
  assert.equal(list.length, 3, 'kept once');
  assert.equal(list[0].blocksJson, '[{"id":"old-1","blocksJ');
  assert.deepEqual(ids(list).slice(1), ['recent-0', 'recent-1']);
  ctx.App.openTimelapse();
  await ctx.state.timelapseReady;
  assert.equal(ctx.state.timelapseSnapshots[0].id, 'recent-0', 'it is no snapshot to show');
  assert.match(appDom.byId(ctx, 'timelapseUnread').textContent, /^Some older snapshots are damaged/);
  ctx.App.closeTimelapse();
  await close(ctx);
});

test('a time limit leaves an archive it can’t read, and the draft’s snapshots, for another day', async function () {
  var ctx = await withArchive(JSON.stringify(older()));
  ctx.idb.failReads = true;
  ctx.state.settings.snapshotKeepDays = 7;
  assert.equal(await ctx.App.applySnapshotLimit(), false);
  assert.deepEqual(ids(JSON.parse(ctx.idb.data.get(ctx.key))), ['old-1', 'old-2', 'old-3']);
  assert.equal(ctx.App.getDoc().meta.historySnapshots.length, 30);
  ctx.idb.failReads = false;
  assert.equal(await ctx.App.applySnapshotLimit(), true);
  await close(ctx);
});

test('two windows on one database: what each archives is kept', async function () {
  var idb = memoryIdb();
  var harbour = draft('Harbour', 'The boats came in.', 5);
  var a = await open(idb, { drafts: [harbour] });
  var b = await open(idb, { drafts: [harbour] });
  var key = ARCHIVE + 'Harbour';
  function own(name) { return many(30).map(function (s) { s.id = name + s.id; return s; }); }
  a.App.getDoc().meta.historySnapshots = own('a-');
  b.App.getDoc().meta.historySnapshots = own('b-');
  // Each window has read the archive before the other writes to it.
  for (var turn = 0; turn < 2; turn += 1) {
    a.App.recordHistorySnapshot('A', true);
    await a.state.snapshotQueue;
    b.App.recordHistorySnapshot('B', true);
    await b.state.snapshotQueue;
  }
  // And both at once.
  a.App.recordHistorySnapshot('A', true);
  b.App.recordHistorySnapshot('B', true);
  await Promise.all([a.state.snapshotQueue, b.state.snapshotQueue]);
  assert.deepEqual(ids(JSON.parse(idb.data.get(key))).sort(), ['a-recent-0', 'a-recent-1', 'a-recent-2', 'b-recent-0', 'b-recent-1', 'b-recent-2']);
  await close(a);
  await close(b);
});

/* The recovery copy at boot -------------------------------------------------------------------- */

function recovery(raw) {
  var idb = memoryIdb();
  idb.data.set(DOCS, raw);
  idb.failReads = function (key) { return key === DOCS; };
  return idb;
}

test('localStorage empty and the recovery copy unread: nothing is written over it, the writer is told, and both are kept', async function () {
  var raw = stored([draft('Harbour', 'Years of work.', 50), draft('Quay', 'More of it.', 40)]);
  var idb = recovery(raw);
  var ctx = await open(idb, { firstRun: true });
  assert.equal(ctx.source, 'unread');
  assert.match(toasts(ctx), /drafts stored on this device couldn’t be read just now\. Nothing will be written over them/);
  assert.ok(!appDom.shown(ctx, 'startOffer'), 'and is not taken for a new writer');
  assert.equal(ctx.state.settings.startOwed && ctx.state.settings.startOwed.left || 0, 0);
  await write(ctx, 'Words typed meanwhile.');
  assert.equal(idb.data.get(DOCS), raw, 'the unread copy is untouched');
  assert.ok(texts(local(ctx)).some(function (t) { return /typed meanwhile/.test(t); }), 'the new words are stored');
  assert.match(appDom.byId(ctx, 'saveStatusTip').textContent, /couldn’t be read/, 'the save status says it for as long as it is so');
  var typing = ctx.App.getDoc();
  idb.failReads = false;
  await pause(RETRY);
  assert.deepEqual(here(ctx).sort(), ['Harbour | Years of work.', 'Quay | More of it.', ' | Words typed meanwhile.'].sort(), 'no empty draft or sample beside them');
  assert.equal(ctx.App.getDoc(), typing, 'the writer stays where they were');
  assert.match(toasts(ctx), /Your stored drafts are back, beside what you wrote/);
  assert.deepEqual(texts(idb.data.get(DOCS)).sort(), here(ctx).sort(), 'both copies hold it all');
  assert.deepEqual(texts(local(ctx)).sort(), here(ctx).sort());
  assert.doesNotMatch(appDom.byId(ctx, 'saveStatusTip').textContent, /couldn’t be read/);
  await close(ctx);
});

test('an older draft edited while the newer recovery copy was unread: both versions are kept', async function () {
  var idb = recovery(stored([draft('Harbour', 'The newer words.', 50, { filePath: '/w/harbour.md' }), draft('Quay', 'Newer too.', 40)]));
  var ctx = await open(idb, { drafts: [draft('Harbour', 'The older words.', 5), draft('Quay', 'Old.', 4)] });
  await write(ctx, 'The older words, and new ones.');
  idb.failReads = false;
  await pause(RETRY);
  assert.deepEqual(here(ctx), ['Harbour | The older words, and new ones.', 'Harbour | The newer words.', 'Quay | Newer too.']);
  assert.equal(ctx.App.getDoc().id, 'Harbour', 'the draft being written keeps its place');
  assert.notEqual(ctx.state.docs[1].id, 'Harbour');
  assert.equal(ctx.state.docs[1].filePath, null, 'one draft to a file');
  assert.match(toasts(ctx), /both versions are in the Library: Harbour/);
  await close(ctx);
});

test('the page closed before the recovery copy could be read: the next launch finds both', async function () {
  var idb = recovery(stored([draft('Harbour', 'The newer words.', 50), draft('Quay', 'Newer too.', 40)]));
  var ctx = await open(idb, { drafts: [draft('Harbour', 'The older words.', 5)] });
  await write(ctx, 'The older words, and new ones.');
  ctx.App.createNewDraft();
  await write(ctx, 'A new draft.');
  var left = local(ctx);
  await close(ctx);
  // A second launch that can't read it either, and nothing written: nothing lost.
  var storage = {};
  storage[DOCS] = left;
  var again = await open(idb, { storage: storage });
  assert.equal(again.source, 'unread');
  await again.App.saveNow();
  storage[DOCS] = local(again);
  await close(again);
  idb.failReads = false;
  var third = await open(idb, { storage: storage });
  assert.equal(third.source, 'recovery');
  assert.deepEqual(here(third).sort(), ['Harbour | The older words, and new ones.', 'Harbour | The newer words.', 'Quay | Newer too.', ' | A new draft.'].sort());
  assert.deepEqual(texts(idb.data.get(DOCS)).sort(), here(third).sort());
  storage[DOCS] = local(third);
  await close(third);
  // And once settled, it stays settled.
  var fourth = await open(idb, { storage: storage });
  assert.equal(fourth.source, 'local');
  assert.equal(fourth.state.docs.length, 4);
  await close(fourth);
});

test('a recovery copy that turns out no newer changes nothing but the wait', async function () {
  var idb = recovery(stored([draft('Harbour', 'The same words.', 5)]));
  var ctx = await open(idb, { drafts: [draft('Harbour', 'The same words.', 5)] });
  await write(ctx, 'The same words, and more.');
  assert.deepEqual(texts(idb.data.get(DOCS)), ['Harbour | The same words.']);
  idb.failReads = false;
  await pause(RETRY);
  assert.deepEqual(here(ctx), ['Harbour | The same words, and more.']);
  assert.deepEqual(texts(idb.data.get(DOCS)), here(ctx));
  assert.ok(ctx.App.getDoc().updatedAt > 5, 'saved as ever again');
  await close(ctx);
});

test('words typed before a slow read answers keep the newer recovery copy too', async function () {
  var idb = memoryIdb();
  idb.data.set(DOCS, stored([draft('Harbour', 'The newer words.', 50)]));
  var ctx = appDom.open({ drafts: [draft('Harbour', 'The older words.', 5)], beforeParse: function (win) { idb.install(win); } });
  ctx.state = ctx.App.getState();
  write(ctx, 'Typed at once.');
  await ctx.state.recoveryReady;
  await appDom.settle(ctx);
  assert.deepEqual(here(ctx), ['Harbour | Typed at once.', 'Harbour | The newer words.']);
  assert.deepEqual(texts(idb.data.get(DOCS)), here(ctx));
  await close(ctx);
});

test('the recovery copy waits while Source or Time-Lapse shows the draft', async function () {
  var idb = recovery(stored([draft('Harbour', 'The newer words.', 50)]));
  var ctx = await open(idb, { drafts: [draft('Harbour', 'The older words.', 5)] });
  ctx.App.openTimelapse();
  idb.failReads = false;
  await pause(RETRY);
  assert.deepEqual(here(ctx), ['Harbour | The older words.']);
  ctx.App.closeTimelapse();
  await pause(2300);
  assert.deepEqual(here(ctx), ['Harbour | The newer words.']);
  await close(ctx);
});

test('a damaged recovery copy is left alone until the writer says to use these drafts', async function () {
  var idb = memoryIdb();
  idb.data.set(DOCS, '{"docs":[{"id":"Harb');
  var ctx = await open(idb, { drafts: [draft('Harbour', 'Whole.', 5)] });
  assert.equal(ctx.source, 'unread');
  assert.match(toasts(ctx), /second copy of your drafts on this device is damaged/);
  await write(ctx, 'Whole, and more.');
  assert.equal(idb.data.get(DOCS), '{"docs":[{"id":"Harb');
  ctx.doc.querySelector('#toastContainer .wo-toast-act').click();
  await appDom.settle(ctx);
  assert.deepEqual(texts(idb.data.get(DOCS)), ['Harbour | Whole, and more.']);
  await close(ctx);
});

test('localStorage full while the recovery copy is unread: the save says it failed, and lands once it is read', async function () {
  var idb = recovery(stored([draft('Harbour', 'The newer words.', 50)]));
  var ctx = await open(idb, { drafts: [draft('Harbour', 'The older words.', 5)] });
  var setItem = ctx.win.Storage.prototype.setItem;
  ctx.win.Storage.prototype.setItem = function (key, value) {
    if (key === DOCS) throw new Error('full');
    return setItem.call(this, key, value);
  };
  await write(ctx, 'New words.');
  assert.match(appDom.byId(ctx, 'saveStatus').textContent, /Save failed/);
  assert.deepEqual(texts(idb.data.get(DOCS)), ['Harbour | The newer words.']);
  idb.failReads = false;
  await pause(RETRY);
  assert.deepEqual(texts(idb.data.get(DOCS)), ['Harbour | New words.', 'Harbour | The newer words.']);
  await close(ctx);
});

test('drafts deleted 30 days ago don’t go for good while a copy that may have them restored is unread', async function () {
  var day = 24 * 60 * 60 * 1000;
  var gone = draft('Quay', 'Deleted, then restored.', 4);
  gone.meta.deletedAt = Date.now() - 40 * day;
  var idb = recovery(stored([draft('Harbour', 'Newer.', 50), draft('Quay', 'Deleted, then restored.', 45)]));
  idb.data.set(ARCHIVE + 'Quay', JSON.stringify(older()));
  var ctx = await open(idb, { drafts: [draft('Harbour', 'Older.', 5), gone] });
  assert.ok(idb.data.has(ARCHIVE + 'Quay'), 'its history is kept');
  idb.failReads = false;
  await pause(RETRY);
  assert.deepEqual(here(ctx), ['Harbour | Newer.', 'Quay | Deleted, then restored.']);
  assert.ok(idb.data.has(ARCHIVE + 'Quay'));
  await close(ctx);
});

/* Two windows and the drafts themselves: what happens today, pinned, not wished for ------------- */

test('today, two windows on the same drafts: the last to save writes over the other’s words (stream #188, to be decided)', async function () {
  var idb = memoryIdb();
  var drafts = [draft('Harbour', 'The boats.', 5), draft('Quay', 'The quay.', 4)];
  var a = await open(idb, { drafts: drafts });
  var b = await open(idb, { drafts: drafts });
  function shareLocal(from, to) { to.win.localStorage.setItem(DOCS, local(from)); } // one localStorage between them
  await write(a, 'Written in A.');
  shareLocal(a, b);
  b.App.switchDraft('Quay');
  await write(b, 'Written in B.');
  assert.deepEqual(texts(local(b)), ['Harbour | The boats.', 'Quay | Written in B.'], 'A’s words, in another draft than B’s, are gone from localStorage');
  assert.deepEqual(texts(idb.data.get(DOCS)), texts(local(b)), 'and from the recovery copy');
  assert.equal(a.App.getDoc().blocks[1].variants[0], 'Written in A.', 'they are only in A, until it saves over B');
  await close(a);
  await close(b);
});
