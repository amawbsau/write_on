'use strict';

// What Time-Lapse and the snapshot history store (stream #188, app-split step 6 part 19:
// src/timelapse-ui.js): the stored drafts and the IndexedDB archives, byte for byte, with the clock
// held. The history is only on the writer's device, so this was written on the code as it stood in
// app.js, before the move.
var test = require('node:test');
var assert = require('node:assert/strict');
var fs = require('node:fs');
var path = require('node:path');
var appDom = require('./helpers/app-dom.js');
var byId = appDom.byId;

var NOW = 1800000000000;
var DAY = 24 * 60 * 60 * 1000;
var KEPT = path.join(__dirname, 'fixtures', 'timelapse-stored.json');
var CANT_MOVE = 'Older snapshots can’t be moved to this device’s database, so they stay with the draft. Nothing is dropped, but storage may fill: you can set a time limit for snapshots in Settings.';

/** `actual` is what was kept when this was written on the code before the move. */
function asKept(name, actual) {
  var kept = fs.existsSync(KEPT) ? JSON.parse(fs.readFileSync(KEPT, 'utf8')) : {};
  if (process.env.PIN_TIMELAPSE) {
    kept[name] = actual;
    fs.writeFileSync(KEPT, JSON.stringify(kept, null, 1) + '\n');
  }
  assert.equal(actual, kept[name], name);
}

/**
 * An IndexedDB in memory whose writes can be held back or made to fail: `hold` keeps a write
 * unfinished until release(); `failWrites` ends each write in an error. `log` is every write and delete.
 */
function memoryIdb(win) {
  var idb = { data: new Map(), log: [], hold: false, failWrites: false, held: [] };
  function later(fn) { setTimeout(fn, 0); }
  function transaction() {
    var tx = {};
    var work = null;
    function finish() {
      if (idb.failWrites) { if (tx.onerror) tx.onerror(); return; }
      if (work) work();
      if (tx.oncomplete) tx.oncomplete();
    }
    tx.objectStore = function () {
      return {
        put: function (val, key) { work = function () { idb.data.set(key, val); idb.log.push('put ' + key); }; },
        delete: function (key) { work = function () { idb.data.delete(key); idb.log.push('delete ' + key); }; },
        get: function (key) {
          var req = {};
          later(function () { req.result = idb.data.get(key); if (req.onsuccess) req.onsuccess(); });
          return req;
        }
      };
    };
    later(function () {
      if (work && idb.hold) idb.held.push(finish);
      else finish();
    });
    return tx;
  }
  var db = { objectStoreNames: { contains: function () { return true; } }, createObjectStore: function () {}, transaction: transaction, close: function () {} };
  win.indexedDB = {
    open: function () {
      var req = { result: db };
      later(function () { req.onsuccess(); });
      return req;
    }
  };
  idb.release = function () {
    idb.hold = false;
    idb.held.splice(0).forEach(function (f) { f(); });
  };
  return idb;
}

function block(id, type, text) { return { id: id, type: type, variants: [text], activeVariant: 0 }; }

function blocks(words) { return [block('b0', 'h1', 'Harbour'), block('b1', 'p', words || 'The boats came in late.')]; }

function snapshot(n, at, words) {
  return { id: 'old-' + n, label: 'Edit milestone', timestamp: at === undefined ? NOW - (100 - n) * 60000 : at, words: 5, blocksJson: JSON.stringify(blocks(words)) };
}

function many(n) {
  var list = [];
  for (var i = 0; i < n; i += 1) list.push(snapshot(i));
  return list;
}

function draft(id, meta) {
  return { id: id || 'doc-a', title: 'Harbour', createdAt: 1, updatedAt: 2, overflow: [], meta: Object.assign({}, meta), blocks: blocks('The boats came in at dawn.') };
}

/** The app booted records its own snapshot, so a test seeds the history after it. */
function seed(ctx, list) { ctx.App.getDoc().meta.historySnapshots = list; }

async function close(ctx) {
  await quiet(ctx);
  await appDom.closeApp(ctx.dom);
}

function archiveKey(id) { return 'writeon_snapshots_v1:' + id; }

async function pause(ms) { await new Promise(function (r) { setTimeout(r, ms || 40); }); }

async function open(drafts, options) {
  var opts = options || {};
  var idb = null;
  var ctx = appDom.open({
    drafts: drafts,
    settings: opts.settings,
    beforeParse: function (win) {
      win.Date.now = function () { return NOW; };
      idb = memoryIdb(win);
      if (opts.idb) opts.idb(idb);
      if (opts.beforeParse) opts.beforeParse(win);
    }
  });
  ctx.idb = idb;
  ctx.state = ctx.App.getState();
  await ctx.state.recoveryReady;
  await ctx.state.snapshotsReady;
  await appDom.settle(ctx);
  return ctx;
}

async function quiet(ctx) {
  await ctx.state.snapshotQueue;
  await appDom.settle(ctx);
}

async function saved(ctx) {
  await ctx.App.saveNow();
  return ctx.win.localStorage.getItem(appDom.KEYS.docs);
}

function storedDraft(ctx, id) {
  return JSON.parse(ctx.win.localStorage.getItem(appDom.KEYS.docs)).docs.filter(function (d) { return d.id === id; })[0];
}

function ids(list) { return list.map(function (s) { return s.id; }); }

function toasts(ctx) { return Array.from(ctx.doc.querySelectorAll('#toastContainer .wo-toast')).map(function (n) { return n.textContent; }); }

function said(ctx, pattern) { return toasts(ctx).filter(function (t) { return pattern.test(t); }).length; }

/** Every time a toast is shown, kept (the toasts themselves go after a while). */
function countCantMove(ctx) {
  var count = { n: 0 };
  new ctx.win.MutationObserver(function (records) {
    records.forEach(function (r) {
      r.addedNodes.forEach(function (node) { if (node.textContent === CANT_MOVE) count.n += 1; });
    });
  }).observe(byId(ctx, 'toastContainer'), { childList: true, subtree: true });
  return count;
}

test('a snapshot, a named revision pass and a Restore store these bytes', async function () {
  var ctx = await open([draft('doc-a', { historySnapshots: [snapshot(0)] })]);
  asKept('boot', await saved(ctx));
  ctx.App.recordHistorySnapshot('A label');
  asKept('same words, skipped', await saved(ctx));
  ctx.App.getDoc().blocks[1].variants[0] = 'The boats came in at noon.';
  ctx.App.recordHistorySnapshot('');
  asKept('a snapshot', await saved(ctx));
  ctx.App.openTimelapse();
  await ctx.state.timelapseReady;
  ctx.App.previewTimelapseAt(0);
  ctx.App.startRevisionPass('  Second pass  ');
  await quiet(ctx);
  asKept('a named revision pass', ctx.win.localStorage.getItem(appDom.KEYS.docs));
  assert.equal(ctx.App.restoreTimelapseState(), true);
  await quiet(ctx);
  asKept('a Restore', ctx.win.localStorage.getItem(appDom.KEYS.docs));
  assert.equal(said(ctx, /^Restored draft snapshot$/), 1);
  await close(ctx);
});

test('Restore makes no Undo step of its own: Undo leaves the restored words, and Time-Lapse has the words from before', async function () {
  var ctx = await open([draft('doc-a', { historySnapshots: [snapshot(0)] })]);
  var before = ctx.state.undoStack.length;
  ctx.App.openTimelapse();
  ctx.App.previewTimelapseAt(0);
  ctx.App.restoreTimelapseState();
  assert.equal(ctx.state.undoStack.length, before);
  assert.equal(ctx.App.performUndo(), false);
  assert.equal(ctx.App.getDoc().blocks[1].variants[0], 'The boats came in late.');
  assert.ok(ctx.App.getDoc().meta.historySnapshots.some(function (s) { return /at dawn/.test(s.blocksJson); }), 'the words restored over are in the history');
  await close(ctx);
});

test('past the recent ones, the oldest leave the draft only after the archive is written', async function () {
  var ctx = await open([draft('doc-a')]);
  seed(ctx, many(33));
  ctx.idb.hold = true;
  ctx.App.recordHistorySnapshot('One');
  await pause();
  assert.equal(ctx.App.getDoc().meta.historySnapshots.length, 34, 'nothing leaves while the archive is being written');
  ctx.App.saveNow(); // localStorage at once; its recovery copy is held with the archive
  assert.equal(storedDraft(ctx, 'doc-a').meta.historySnapshots.length, 34);
  ctx.App.getDoc().blocks[1].variants[0] = 'Changed while it was written.';
  ctx.App.recordHistorySnapshot('Two');
  ctx.idb.release();
  await quiet(ctx);
  var recent = storedDraft(ctx, 'doc-a').meta.historySnapshots;
  var archived = JSON.parse(ctx.idb.data.get(archiveKey('doc-a')));
  assert.equal(recent.length, 30);
  assert.equal(archived.length, 5);
  assert.deepEqual(ids(archived), ['old-0', 'old-1', 'old-2', 'old-3', 'old-4']);
  assert.equal(recent[29].label, 'Two', 'the one taken meanwhile is kept');
  asKept('the archive', ctx.idb.data.get(archiveKey('doc-a')));
  asKept('the draft past the recent ones', ctx.win.localStorage.getItem(appDom.KEYS.docs));
  await close(ctx);
});

test('a failed write loses nothing, says so once, and the next one moves them', async function () {
  var ctx = await open([draft('doc-a')]);
  seed(ctx, many(31));
  var told = countCantMove(ctx);
  ctx.idb.failWrites = true;
  ctx.App.recordHistorySnapshot('One');
  await ctx.state.snapshotQueue;
  ctx.App.recordHistorySnapshot('Two', true);
  await quiet(ctx);
  assert.equal(ctx.App.getDoc().meta.historySnapshots.length, 33);
  assert.equal(ctx.idb.data.has(archiveKey('doc-a')), false);
  assert.equal(told.n, 1);
  ctx.idb.failWrites = false;
  ctx.App.recordHistorySnapshot('Three', true);
  await quiet(ctx);
  assert.equal(ctx.App.getDoc().meta.historySnapshots.length, 30);
  assert.deepEqual(ids(JSON.parse(ctx.idb.data.get(archiveKey('doc-a')))), ['old-0', 'old-1', 'old-2', 'old-3']);
  await close(ctx);
});

test('two drafts’ archives don’t mix, even while a write is slow', async function () {
  var other = draft('doc-b', { historySnapshots: many(30).map(function (s) { s.id = 'b-' + s.id; return s; }) });
  var ctx = await open([draft('doc-a'), other]);
  seed(ctx, many(30));
  ctx.idb.hold = true;
  ctx.App.recordHistorySnapshot('A');
  ctx.App.switchDraft('doc-b');
  ctx.App.getDoc().blocks[1].variants[0] = 'Other words.';
  ctx.App.recordHistorySnapshot('B');
  await pause();
  ctx.idb.release();
  await quiet(ctx);
  var a = ids(JSON.parse(ctx.idb.data.get(archiveKey('doc-a'))));
  var b = ids(JSON.parse(ctx.idb.data.get(archiveKey('doc-b'))));
  assert.ok(a.length && a.every(function (id) { return /^old-/.test(id); }), a.join());
  assert.ok(b.length && b.every(function (id) { return /^b-old-/.test(id); }), b.join());
  [['doc-a', a], ['doc-b', b]].forEach(function (pair) {
    var all = pair[1].concat(ids(storedDraft(ctx, pair[0]).meta.historySnapshots));
    assert.ok(all.length >= 31 && new Set(all).size === all.length, 'each once');
  });
  await close(ctx);
});

function limited() {
  return [draft('doc-a', { historySnapshots: [snapshot(1, NOW - 40 * DAY), snapshot(2, NOW - DAY)] }),
    draft('doc-b', { historySnapshots: [snapshot(3, NOW - DAY)] })];
}

async function setLimit(ctx, days) {
  var select = byId(ctx, 'settingSnapshotKeep');
  select.value = days;
  select.dispatchEvent(new ctx.win.Event('change'));
  await pause();
  await quiet(ctx);
}

test('a new time limit drops older ones from each draft and its archive; an archive that doesn’t change isn’t written', async function () {
  var ctx = await open(limited());
  ctx.idb.data.set(archiveKey('doc-a'), JSON.stringify([snapshot(4, NOW - 50 * DAY), snapshot(5, NOW - 2 * DAY)]));
  ctx.idb.data.set(archiveKey('doc-b'), JSON.stringify([snapshot(6, NOW - 2 * DAY)]));
  ctx.idb.log.length = 0;
  await setLimit(ctx, '30');
  assert.deepEqual(ids(storedDraft(ctx, 'doc-a').meta.historySnapshots).slice(0, 1), ['old-2']);
  assert.deepEqual(ids(JSON.parse(ctx.idb.data.get(archiveKey('doc-a')))), ['old-5']);
  assert.equal(ctx.idb.log.indexOf('put ' + archiveKey('doc-b')), -1);
  asKept('after a time limit', ctx.win.localStorage.getItem(appDom.KEYS.docs));
  await close(ctx);
});

test('deleting a draft for good deletes its archive, after a write in flight, and no other', async function () {
  var ctx = await open([draft('doc-a'), draft('doc-b')]);
  seed(ctx, many(31));
  ctx.idb.data.set(archiveKey('doc-b'), 'kept');
  ctx.idb.hold = true;
  ctx.App.recordHistorySnapshot('One');
  await pause();
  ctx.App.deleteDraft('doc-a');
  ctx.idb.release();
  await quiet(ctx);
  await pause();
  assert.equal(ctx.idb.data.has(archiveKey('doc-a')), false);
  assert.equal(ctx.idb.data.get(archiveKey('doc-b')), 'kept');
  await close(ctx);
});

test('the warnings about full storage are each said once', async function () {
  var ctx = await open([draft('doc-a')], { beforeParse: function (win) {
    Object.defineProperty(win.navigator, 'storage', { value: { estimate: function () { return Promise.resolve({ usage: 92, quota: 100 }); } }, configurable: true });
  } });
  await ctx.App.checkStorageSpace();
  await ctx.App.checkStorageSpace();
  assert.equal(said(ctx, /This device’s storage for Write_On is 92 % full/), 1);
  ctx.App.getDoc().blocks[1].variants[0] = 'x'.repeat(4100000);
  await ctx.App.saveNow();
  await ctx.App.saveNow();
  assert.equal(said(ctx, /The drafts’ storage is \d+ % full/), 1);
  await close(ctx);
});

test('switching drafts while Time-Lapse is open closes it, and a late archive doesn’t reopen it', async function () {
  var ctx = await open([draft('doc-a', { historySnapshots: [snapshot(0)] }), draft('doc-b', {})]);
  ctx.App.openTimelapse();
  ctx.App.previewTimelapseAt(0);
  ctx.App.switchDraft('doc-b');
  assert.equal(await ctx.state.timelapseReady, false);
  assert.equal(ctx.state.timelapse, null);
  assert.ok(!appDom.shown(ctx, 'timelapseBar'));
  assert.equal(ctx.App.previewTimelapseAt(0), false);
  assert.equal(ctx.App.restoreTimelapseState(), true);
  assert.equal(ctx.App.getDoc().blocks[1].variants[0], 'The boats came in at dawn.', 'the second draft keeps its own words');
  await close(ctx);
});

test('a finished draft refuses Restore and stores nothing of the snapshot', async function () {
  var ctx = await open([draft('doc-a', { finished: true, historySnapshots: [snapshot(0)] })]);
  ctx.App.openTimelapse();
  await ctx.state.timelapseReady;
  ctx.App.previewTimelapseAt(0);
  var before = await saved(ctx);
  assert.equal(ctx.App.restoreTimelapseState(), false);
  assert.ok(appDom.shown(ctx, 'timelapseBar'));
  assert.equal(await saved(ctx), before);
  asKept('a finished draft after Time-Lapse', before);
  await close(ctx);
});
