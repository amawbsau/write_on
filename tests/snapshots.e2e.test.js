'use strict';

// Compare with an earlier snapshot (writing help item 8, issue #22), in jsdom: Time-Lapse compares
// the snapshot shown with the draft now (a then-and-now table and the changed paragraphs word by
// word), a revision pass starts with a named snapshot, each writing session starts with one, and
// every snapshot is kept (ADR 0009): past the recent ones they move to an archive in IndexedDB
// (a small in-memory stand-in here; the real one in Chromium, tests/snapshots.journey.test.js),
// none is dropped when the archive can't be written, a time limit in Settings is optional, and the
// writer is warned before storage is full.
var test = require('node:test');
var assert = require('node:assert/strict');
var appDom = require('./helpers/app-dom.js');
var memoryIdb = require('./helpers/memory-idb.js').memoryIdb;

var DAY = 24 * 60 * 60 * 1000;
var HARBOUR = '# Harbour\n\nThe boats came in late.\n\nNobody waited on the quay.\n\nGulls followed them.\n';

function settle(ms) {
  return new Promise(function (r) { setTimeout(r, ms || 300); });
}

async function open(options) {
  var opts = options || {};
  var idb = null;
  var ctx = appDom.open({
    storage: opts.storage,
    settings: opts.settings,
    beforeParse: function (win) {
      if (opts.idb) {
        var store = Object.assign(memoryIdb(), opts.idb);
        store.install(win);
        idb = store.data;
      }
      if (opts.estimate) win.navigator.storage = { estimate: function () { return Promise.resolve(opts.estimate); } };
    }
  });
  ctx.idb = idb;
  await ctx.App.getState().recoveryReady;
  await ctx.App.getState().snapshotsReady;
  return ctx;
}

async function openHarbour(options, snapshots) {
  var ctx = await open(options);
  var harbour = ctx.Core.parseWorkingMarkdown(HARBOUR, { title: 'Harbour' });
  harbour.meta.historySnapshots = snapshots ? snapshots(harbour.blocks) : [];
  ctx.App.getState().docs.unshift(harbour);
  ctx.App.switchDraft(harbour.id);
  await settle();
  ctx.harbour = harbour;
  return ctx;
}

async function close(ctx) {
  await settle();
  await appDom.closeApp(ctx.dom);
}

function list(ctx) { return ctx.doc.getElementById('timelapseList'); }

/** The caption of the snapshot the list holds. */
function chosen(ctx) {
  var at = list(ctx).selectedIndex;
  return at === -1 ? '' : list(ctx).options[at].textContent;
}

/** Choose the snapshot at `index`, oldest first, as a writer does from the list. */
function choose(ctx, index) {
  list(ctx).value = String(index);
  list(ctx).dispatchEvent(new ctx.win.Event('change', { bubbles: true }));
}

function captions(ctx) { return Array.prototype.map.call(list(ctx).options, function (o) { return o.textContent; }); }

function snapshot(id, label, timestamp, blocks) {
  return { id: id, label: label, timestamp: timestamp, words: 0, blocksJson: JSON.stringify(blocks) };
}

function toasts(ctx) {
  return Array.prototype.map.call(ctx.doc.querySelectorAll('#toastContainer .wo-toast'), function (n) { return n.textContent; });
}

function labels(ctx) {
  return ctx.App.getDoc().meta.historySnapshots.map(function (s) { return s.label; });
}

function many(n, blocks) {
  var list = [];
  for (var i = 0; i < n; i += 1) list.push(snapshot('old-' + i, 'Edit milestone', Date.now() - (n - i) * 60000, blocks));
  return list;
}

test('Compare with now: the then-and-now table and the changed paragraph word by word', async function () {
  var ctx = await openHarbour({}, function (blocks) { return [snapshot('h1', 'Start of day', Date.now() - 1000, blocks)]; });
  var doc = ctx.App.getDoc();
  doc.blocks[1].variants[0] = 'The fishing boats came in early.';
  doc.blocks.splice(3, 1);
  ctx.App.openTimelapse();
  await ctx.App.getState().timelapseReady;
  ctx.App.previewTimelapseAt(0);
  assert.match(chosen(ctx), /^Snapshot 1\/2: Start of day \(\d+w\), today at \d\d:\d\d$/);
  assert.ok(ctx.doc.getElementById('timelapseCompare').classList.contains('wo-hidden'));
  ctx.doc.getElementById('timelapseCompareBtn').click();
  assert.equal(ctx.doc.getElementById('timelapseCompareBtn').getAttribute('aria-pressed'), 'true');
  assert.ok(!ctx.doc.getElementById('timelapseCompare').classList.contains('wo-hidden'));
  assert.equal(ctx.doc.getElementById('timelapseCompareSummary').textContent, '1 paragraph changed, 1 taken out');
  var rows = Array.prototype.map.call(ctx.doc.querySelectorAll('#timelapseCompareTable tr'), function (tr) {
    return Array.prototype.map.call(tr.children, function (c) { return c.textContent; });
  });
  assert.deepEqual(rows.map(function (r) { return r[0]; }), ['Words', 'Sentences', 'Average sentence (words)', 'Reading ease', 'Lab findings']);
  assert.deepEqual(rows[0].slice(1), ['14', '12', '−2']);
  assert.deepEqual(rows[1].slice(1), ['3', '2', '−1']);
  var text = ctx.doc.getElementById('timelapseCompareText');
  assert.deepEqual(Array.prototype.map.call(text.querySelectorAll('ins'), function (n) { return n.textContent; }), ['fishing', 'early.']);
  assert.deepEqual(Array.prototype.map.call(text.querySelectorAll('del'), function (n) { return n.textContent; }), ['late.', 'Gulls followed them.']);
  // Choosing the one just taken, which is as the draft is now: nothing changed
  ctx.App.previewTimelapseAt(1);
  assert.equal(ctx.doc.getElementById('timelapseCompareSummary').textContent, 'No change since this snapshot');
  ctx.App.setTimelapseCompare(false);
  assert.ok(ctx.doc.getElementById('timelapseCompare').classList.contains('wo-hidden'));
  ctx.doc.getElementById('timelapseCloseBtn').click();
  assert.equal(ctx.App.getDoc().blocks[1].variants[0], 'The fishing boats came in early.', 'Return Live keeps the draft as it is now');
  await close(ctx);
});

test('a revision pass starts with a named snapshot of the draft as it is now, not the one previewed', async function () {
  var ctx = await openHarbour({}, function (blocks) { return [snapshot('h1', 'Start of day', Date.now() - 1000, blocks)]; });
  ctx.App.getDoc().blocks[1].variants[0] = 'The boats came in at dawn.';
  var cmd = ctx.win.WriteOnCommands.COMMANDS.filter(function (c) { return c.id === 'tools.revisionPass'; })[0];
  ctx.App.runCommand(cmd);
  assert.ok(!ctx.doc.getElementById('timelapseBar').classList.contains('wo-hidden'));
  assert.ok(!ctx.doc.getElementById('timelapseNameForm').classList.contains('wo-hidden'));
  assert.equal(ctx.doc.activeElement, ctx.doc.getElementById('timelapseNameInput'));
  ctx.App.previewTimelapseAt(0);
  ctx.doc.getElementById('timelapseNameInput').value = 'Second pass: cut';
  ctx.doc.getElementById('timelapseNameForm').dispatchEvent(new ctx.win.Event('submit', { bubbles: true, cancelable: true }));
  var named = ctx.App.getDoc().meta.historySnapshots.slice(-1)[0];
  assert.equal(named.label, 'Revision pass: Second pass: cut');
  assert.match(named.blocksJson, /at dawn/);
  assert.ok(ctx.doc.getElementById('timelapseNameForm').classList.contains('wo-hidden'));
  assert.match(chosen(ctx), /^Snapshot 1\/3: Start of day/, 'the list stays on the snapshot shown');
  assert.equal(list(ctx).options.length, 3);
  assert.ok(toasts(ctx).indexOf('Snapshot kept: Revision pass: Second pass: cut') !== -1);
  // The button opens the form again; Cancel closes it
  ctx.doc.getElementById('timelapseNameBtn').click();
  ctx.doc.getElementById('timelapseNameCancel').click();
  assert.ok(ctx.doc.getElementById('timelapseNameForm').classList.contains('wo-hidden'));
  ctx.doc.getElementById('timelapseCloseBtn').click();
  assert.match(ctx.App.getDoc().blocks[1].variants[0], /at dawn/);
  // Outside Time-Lapse, the pass is named from the live draft too
  ctx.App.startRevisionPass('');
  assert.equal(labels(ctx).slice(-1)[0], 'Revision pass');
  await close(ctx);
});

test('each writing session starts with a snapshot, once, beside the start of the day', async function () {
  var ctx = await openHarbour({}, function (blocks) { return [snapshot('h1', 'Start of day', Date.now() - 1000, blocks)]; });
  ctx.App.formatDocumentTypography();
  ctx.App.formatDocumentTypography();
  assert.deepEqual(labels(ctx).filter(function (l) { return l === 'Start of session'; }).length, 1);
  await close(ctx);
});

test('with no database to archive to, no snapshot is dropped, and the writer is told once', async function () {
  var ctx = await openHarbour({}, function (blocks) { return many(40, blocks); });
  ctx.App.getDoc().blocks[1].variants[0] = 'Changed once.';
  ctx.App.recordHistorySnapshot('One');
  ctx.App.getDoc().blocks[1].variants[0] = 'Changed twice.';
  ctx.App.recordHistorySnapshot('Two');
  await settle();
  assert.equal(ctx.App.getDoc().meta.historySnapshots.length, 42);
  var warned = toasts(ctx).filter(function (t) { return /can’t be moved/.test(t); });
  assert.equal(warned.length, 1);
  ctx.App.openTimelapse();
  await ctx.App.getState().timelapseReady;
  assert.equal(list(ctx).options.length, 42);
  ctx.App.closeTimelapse();
  await close(ctx);
});

test('past the recent snapshots the oldest move to the archive; Time-Lapse shows them all', async function () {
  var ctx = await openHarbour({ idb: {} }, function (blocks) { return many(34, blocks); });
  var harbour = ctx.App.getDoc();
  harbour.blocks[1].variants[0] = 'A new line.';
  ctx.App.recordHistorySnapshot('Edit');
  await ctx.App.getState().snapshotQueue;
  await settle();
  assert.equal(harbour.meta.historySnapshots.length, 30);
  var archived = JSON.parse(ctx.idb.get('writeon_snapshots_v1:' + harbour.id));
  assert.deepEqual(archived.map(function (s) { return s.id; }), ['old-0', 'old-1', 'old-2', 'old-3', 'old-4']);
  ctx.App.openTimelapse();
  assert.equal(list(ctx).options.length, 30, 'the recent ones show at once');
  await ctx.App.getState().timelapseReady;
  assert.equal(list(ctx).options.length, 35, 'then the archived ones join them');
  assert.match(chosen(ctx), /^Snapshot 35\/35: /);
  choose(ctx, 0);
  assert.match(chosen(ctx), /^Snapshot 1\/35: Edit milestone/);
  ctx.App.closeTimelapse();
  // Deleting the draft deletes its archive
  ctx.App.deleteDraft(harbour.id);
  await ctx.App.getState().snapshotQueue;
  await settle();
  assert.equal(ctx.idb.has('writeon_snapshots_v1:' + harbour.id), false);
  await close(ctx);
});

test('an archive that can’t be written keeps the snapshots with the draft', async function () {
  var ctx = await openHarbour({ idb: { failWrites: true } }, function (blocks) { return many(31, blocks); });
  ctx.App.getDoc().blocks[1].variants[0] = 'A new line.';
  ctx.App.recordHistorySnapshot('Edit');
  await ctx.App.getState().snapshotQueue;
  await settle();
  assert.equal(ctx.App.getDoc().meta.historySnapshots.length, 32);
  assert.equal(toasts(ctx).filter(function (t) { return /can’t be moved/.test(t); }).length, 1);
  await close(ctx);
});

test('a time limit in Settings drops older snapshots, from the draft and its archive, keeping the newest', async function () {
  var ctx = await openHarbour({ idb: {} }, function (blocks) {
    return [snapshot('a', 'Old', Date.now() - 40 * DAY, blocks), snapshot('b', 'Recent', Date.now() - DAY, blocks)];
  });
  var harbour = ctx.App.getDoc();
  ctx.idb.set('writeon_snapshots_v1:' + harbour.id, JSON.stringify([snapshot('z', 'Archived', Date.now() - 50 * DAY, harbour.blocks)]));
  var select = ctx.doc.getElementById('settingSnapshotKeep');
  assert.equal(JSON.stringify(Array.prototype.map.call(select.options, function (o) { return o.value + ' ' + o.textContent; })),
    JSON.stringify(ctx.win.WriteOnSnapshots.KEEP_CHOICES.map(function (c) { return c.days + ' ' + c.label; })));
  assert.equal(select.value, '0', 'every snapshot is kept by default');
  select.value = '30';
  select.dispatchEvent(new ctx.win.Event('change'));
  await ctx.App.getState().snapshotQueue;
  await settle();
  assert.equal(ctx.App.getState().settings.snapshotKeepDays, 30);
  assert.deepEqual(labels(ctx), ['Recent']);
  assert.deepEqual(JSON.parse(ctx.idb.get('writeon_snapshots_v1:' + harbour.id)), []);
  assert.equal(await ctx.App.applySnapshotLimit(), false, 'nothing more to drop');
  await close(ctx);
});

test('a time limit kept in Settings applies at boot; a stored value that is not a choice keeps everything', async function () {
  var ctx = await open({ settings: { snapshotKeepDays: 7 } });
  assert.equal(ctx.App.getState().settings.snapshotKeepDays, 7);
  await close(ctx);
  ctx = await open({ settings: { snapshotKeepDays: 11 } });
  assert.equal(ctx.App.getState().settings.snapshotKeepDays, 0);
  assert.equal(await ctx.App.applySnapshotLimit(), false);
  await close(ctx);
});

test('the writer is warned before storage is full: the device’s, and the drafts’ own', async function () {
  var ctx = await open({ idb: {}, estimate: { usage: 92, quota: 100 } });
  assert.equal(await ctx.App.checkStorageSpace(), 92);
  assert.match(toasts(ctx).join('\n'), /This device’s storage for drafti.ng is 92 % full\. Nothing has been dropped/);
  ctx.App.getDoc().blocks[0].variants[0] = 'x'.repeat(4100000);
  ctx.App.recordHistorySnapshot('Big');
  ctx.App.getDoc().meta.historySnapshots = [];
  ctx.App.formatDocumentTypography();
  await settle();
  assert.match(toasts(ctx).join('\n'), /The drafts’ storage is \d+ % full/);
  await ctx.App.saveNow(); // 4 MB takes longer to save than close() waits, and must not land in a closed window
  await close(ctx);
});

test('without a storage estimate, nothing is said', async function () {
  var ctx = await open();
  ctx.win.navigator.storage = { estimate: function () { return Promise.reject(new Error('no')); } };
  assert.equal(await ctx.App.checkStorageSpace(), 0);
  await close(ctx);
});

function pageText(ctx) {
  return ctx.doc.getElementById('editorContainer').textContent;
}

function storedBlocksOf(ctx, docId) {
  var saved = JSON.parse(ctx.win.localStorage.getItem('writeon_docs_v1'));
  return JSON.stringify(saved.docs.filter(function (d) { return d.id === docId; })[0].blocks);
}

test('Time-Lapse: a save while a snapshot is shown stores the live draft, never the snapshot', async function () {
  var ctx = await openHarbour({}, function (blocks) { return [snapshot('h1', 'Start of day', Date.now() - 1000, blocks)]; });
  ctx.App.getDoc().blocks[1].variants[0] = 'The boats came in at dawn.';
  ctx.App.openTimelapse();
  ctx.App.previewTimelapseAt(0);
  assert.match(pageText(ctx), /came in late/, 'the snapshot is on the page');
  assert.match(JSON.stringify(ctx.App.getDoc().blocks), /at dawn/, 'the draft itself is untouched');
  ctx.App.startRevisionPass('during'); // saves while previewing
  await settle();
  assert.match(storedBlocksOf(ctx, ctx.harbour.id), /at dawn/);
  assert.doesNotMatch(storedBlocksOf(ctx, ctx.harbour.id), /came in late/);
  await close(ctx);
});

test('Time-Lapse: switching drafts with the bar open keeps each draft\'s own live text', async function () {
  var ctx = await openHarbour({}, function (blocks) { return [snapshot('h1', 'Start of day', Date.now() - 1000, blocks)]; });
  var other = ctx.Core.parseWorkingMarkdown('# Other\n\nSomething else entirely.\n', { title: 'Other' });
  ctx.App.getState().docs.push(other);
  ctx.App.getDoc().blocks[1].variants[0] = 'The boats came in at dawn.';
  ctx.App.openTimelapse();
  ctx.App.previewTimelapseAt(0);
  ctx.App.switchDraft(other.id);
  await settle();
  assert.match(storedBlocksOf(ctx, ctx.harbour.id), /at dawn/, 'the first draft is saved as written');
  ctx.App.closeTimelapse();
  assert.equal(ctx.App.getDoc().id, other.id);
  assert.match(JSON.stringify(ctx.App.getDoc().blocks), /Something else/, 'the second draft does not take the first one\'s text');
  assert.match(JSON.stringify(ctx.harbour.blocks), /at dawn/, 'the first draft is back to its live text');
  await close(ctx);
});

test('Time-Lapse: a snapshot is shown without touching the draft, read-only, and closing shows the draft again', async function () {
  var ctx = await openHarbour({}, function (blocks) { return [snapshot('h1', 'Start of day', Date.now() - 1000, blocks)]; });
  var draft = ctx.App.getDoc();
  draft.blocks[1].variants[0] = 'The boats came in at dawn.';
  var live = draft.blocks;
  var before = JSON.stringify(live);
  ctx.App.openTimelapse();
  ctx.App.previewTimelapseAt(0);
  assert.equal(ctx.App.getDoc().blocks, live, 'the draft keeps its own blocks');
  assert.equal(JSON.stringify(live), before);
  assert.equal(ctx.App.getState().timelapse.index, 0);
  assert.match(pageText(ctx), /came in late/, 'the page shows the snapshot');
  assert.ok(ctx.doc.getElementById('editorContainer').hasAttribute('inert'), 'a snapshot on show can\'t be typed into');
  ctx.App.closeTimelapse();
  assert.equal(ctx.App.getState().timelapse, null);
  assert.match(pageText(ctx), /at dawn/, 'closing shows the draft');
  assert.ok(!ctx.doc.getElementById('editorContainer').hasAttribute('inert'));
  await close(ctx);
});

test('Time-Lapse: restoring a snapshot makes it the draft, as a copy of it', async function () {
  var ctx = await openHarbour({}, function (blocks) { return [snapshot('h1', 'Start of day', Date.now() - 1000, blocks)]; });
  ctx.App.getDoc().blocks[1].variants[0] = 'The boats came in at dawn.';
  ctx.App.openTimelapse();
  ctx.App.previewTimelapseAt(0);
  ctx.App.restoreTimelapseState();
  await settle();
  assert.match(JSON.stringify(ctx.App.getDoc().blocks), /came in late/);
  assert.match(storedBlocksOf(ctx, ctx.harbour.id), /came in late/);
  ctx.App.getDoc().blocks[1].variants[0] = 'Changed after.';
  assert.match(ctx.App.getDoc().meta.historySnapshots[0].blocksJson, /came in late/, 'the snapshot itself is untouched');
  await close(ctx);
});

test('the history is one list, newest first, and choosing from it puts that snapshot on the page', async function () {
  var ctx = await openHarbour({}, function (blocks) {
    var earlier = JSON.parse(JSON.stringify(blocks));
    earlier[1].variants = ['The boats came in at noon.'];
    return [snapshot('h1', 'Start of day', Date.now() - 2000, earlier), snapshot('h2', 'Edit milestone', Date.now() - 1000, blocks)];
  });
  ctx.App.openTimelapse();
  await ctx.App.getState().timelapseReady;
  assert.equal(list(ctx).tagName, 'SELECT');
  assert.equal(list(ctx).getAttribute('aria-label'), 'Snapshot to show');
  assert.deepEqual(captions(ctx).map(function (c) { return c.split(':')[0]; }), ['Snapshot 2/2', 'Snapshot 1/2']);
  assert.equal(list(ctx).selectedIndex, 0, 'it opens on the newest');
  var bar = ctx.doc.getElementById('timelapseBar');
  assert.equal(bar.querySelectorAll('input[type="range"]').length, 0);
  Array.prototype.forEach.call(bar.querySelectorAll('strong, p, span'), function (n) {
    assert.doesNotMatch(n.textContent, /Snapshot \d/, 'the caption is said in the list alone');
  });
  choose(ctx, 0);
  assert.match(ctx.doc.getElementById('editorContainer').textContent, /came in at noon/);
  assert.match(chosen(ctx), /^Snapshot 1\/2: Start of day/);
  ctx.App.closeTimelapse();
  await close(ctx);
});

test('when older snapshots arrive from the archive, the one chosen stays chosen and on the page', async function () {
  var noon;
  var ctx = await openHarbour({ idb: {} }, function (blocks) {
    var earlier = JSON.parse(JSON.stringify(blocks));
    earlier[1].variants = ['The boats came in at noon.'];
    noon = snapshot('noon', 'Start of day', Date.now() - 2000, earlier);
    return [noon, snapshot('h2', 'Edit milestone', Date.now() - 1000, blocks)];
  });
  // The archive holds an older one, and a copy of the one to be chosen: it has moved there since (another window).
  ctx.idb.set('writeon_snapshots_v1:' + ctx.harbour.id, JSON.stringify([snapshot('first', 'Edit milestone', Date.now() - 9000, ctx.harbour.blocks), noon]));
  ctx.App.openTimelapse();
  choose(ctx, 0);
  await ctx.App.getState().timelapseReady;
  assert.match(chosen(ctx), /^Snapshot 2\/3: Start of day/);
  assert.equal(ctx.App.getState().timelapse.shown[1].variants[0], 'The boats came in at noon.');
  assert.match(ctx.doc.getElementById('editorContainer').textContent, /came in at noon/);
  ctx.App.closeTimelapse();
  await close(ctx);
});

test('a snapshot that can’t be read leaves the list on the one still shown', async function () {
  var ctx = await openHarbour({}, function (blocks) {
    var bad = snapshot('bad', 'Edit milestone', Date.now() - 2000, blocks);
    bad.blocksJson = 'not blocks';
    return [bad, snapshot('h2', 'Start of day', Date.now() - 1000, blocks)];
  });
  ctx.App.openTimelapse();
  await ctx.App.getState().timelapseReady;
  var before = chosen(ctx);
  choose(ctx, 0);
  assert.equal(chosen(ctx), before);
  ctx.App.closeTimelapse();
  await close(ctx);
});
