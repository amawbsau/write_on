'use strict';

// The server's versions of a draft in jsdom (docs/adr/0006, decision 6; slice W5), against the
// stand-in drafts API: opened as a file or signed out, Time-Lapse is as it was and offers nothing
// more; signed in, it offers the server's versions of the open draft, newest first; any version can
// be read, compared with the text now, copied, and restored as a new version on top, so nothing is
// lost; a version, or all but the current one, is deleted after a confirmation; the retention
// setting is read and saved; a draft not yet on the server is synced first; a session that ended
// signs the page out. The real server in Chromium: history.journey.test.js.
var test = require('node:test');
var assert = require('node:assert/strict');
var appDom = require('./helpers/app-dom.js');
var fakeServer = require('./helpers/fake-drafts-server.js').fakeServer;

var WRITER = { id: 'u1', name: 'Writer', admin: false };

function open(server, url) {
  return appDom.open({
    url: url,
    beforeParse: function (win) { if (server) win.fetch = server.fetch; }
  });
}

function settle() { return new Promise(function (resolve) { setTimeout(resolve, 20); }); }

async function ready(ctx) {
  await ctx.App.getState().accountReady;
  await ctx.App.syncNow();
  await settle();
}

function $(ctx, id) { return ctx.doc.getElementById(id); }

function hidden(ctx, id) { return $(ctx, id).classList.contains('wo-hidden'); }

/** A new draft synced as two versions: "First words." then "Second words." */
async function twoVersions(ctx) {
  ctx.App.createNewDraft();
  var doc = ctx.App.getDoc();
  doc.blocks[1].variants[0] = 'First words.';
  await ctx.App.syncNow();
  doc.blocks[1].variants[0] = 'Second words.';
  await ctx.App.syncNow();
  return doc;
}

async function openHistory(ctx) {
  $(ctx, 'openTimelapseBtn').click();
  $(ctx, 'timelapseServerBtn').click();
  await ctx.App.getState().serverHistoryReady;
  await settle();
}

function rows(ctx) {
  return Array.prototype.map.call(ctx.doc.querySelectorAll('#historyList button[data-version]'), function (b) { return b.textContent; });
}

async function choose(ctx, index) {
  ctx.doc.querySelectorAll('#historyList button[data-version]')[index].click();
  await settle();
}

function openText(ctx) {
  var doc = ctx.App.getDoc();
  return doc.blocks.map(function (b) { return b.variants[b.activeVariant || 0]; }).join('\n');
}

test('opened as a file, Time-Lapse is as it was and offers no server versions', async function () {
  var ctx = open(null, 'file:///write_on.html');
  await ctx.App.getState().accountReady;
  $(ctx, 'openTimelapseBtn').click();
  assert.equal(hidden(ctx, 'timelapseBar'), false);
  assert.equal(hidden(ctx, 'timelapseServerBtn'), true);
  assert.equal(hidden(ctx, 'timelapseRestoreBtn'), false, 'the device\'s own restore stays');
  await appDom.closeApp(ctx.dom);
});

test('signed out on the hosted app, no server versions are offered; signed in, they are', async function () {
  var server = fakeServer(null);
  var ctx = open(server);
  await ready(ctx);
  assert.equal(hidden(ctx, 'timelapseServerBtn'), true);
  await appDom.closeApp(ctx.dom);

  var inCtx = open(fakeServer(WRITER));
  await ready(inCtx);
  assert.equal(hidden(inCtx, 'timelapseServerBtn'), false);
  await appDom.closeApp(inCtx.dom);
});

test('the versions are listed newest first; one is read, compared with now and copied', async function () {
  var server = fakeServer(WRITER);
  var ctx = open(server);
  await ready(ctx);
  await twoVersions(ctx);
  await openHistory(ctx);
  assert.equal(hidden(ctx, 'historyModal'), false);
  assert.equal(hidden(ctx, 'timelapseBar'), true, 'Time-Lapse went back to the live draft');
  var list = rows(ctx);
  assert.equal(list.length, 2, list.join(' | '));
  assert.match(list[0], /characters \(current\)$/);
  assert.doesNotMatch(list[1], /current/);

  // The current one can't be deleted or restored.
  await choose(ctx, 0);
  assert.equal($(ctx, 'historyDeleteBtn').disabled, true);
  assert.equal($(ctx, 'historyRestoreBtn').disabled, true);

  await choose(ctx, 1);
  assert.equal(hidden(ctx, 'historyVersion'), false);
  assert.match($(ctx, 'historyPreview').textContent, /First words\./);
  assert.equal($(ctx, 'historyDeleteBtn').disabled, false);
  assert.equal(ctx.doc.querySelector('#historyList button[aria-current="true"]').textContent, list[1]);

  $(ctx, 'historyCompareBtn').click();
  assert.equal(hidden(ctx, 'historyCompare'), false);
  assert.equal(hidden(ctx, 'historyPreview'), true);
  assert.equal($(ctx, 'historyCompareBtn').getAttribute('aria-pressed'), 'true');
  assert.match($(ctx, 'historyCompare').querySelector('del').textContent, /First words\./);
  assert.match($(ctx, 'historyCompare').querySelector('ins').textContent, /Second words\./);
  $(ctx, 'historyTextBtn').click();
  assert.equal(hidden(ctx, 'historyPreview'), false);

  $(ctx, 'historyCopyBtn').click();
  await settle();
  assert.match(await ctx.win.navigator.clipboard.readText(), /First words\./);
  $(ctx, 'closeHistoryBtn').click();
  assert.equal(hidden(ctx, 'historyModal'), true);
  await appDom.closeApp(ctx.dom);
});

test('restoring a version saves it as a new version on top: nothing is lost, here or there', async function () {
  var server = fakeServer(WRITER);
  var ctx = open(server);
  await ready(ctx);
  var doc = await twoVersions(ctx);
  doc.meta.brief = { audience: 'Now' };
  doc.blocks[1].variants[0] = 'Third words, not yet synced.';
  await openHistory(ctx);
  assert.equal(rows(ctx).length, 3, 'opening it synced the draft first');
  await choose(ctx, 2);
  $(ctx, 'historyRestoreBtn').click();
  await ctx.App.getState().serverHistoryReady;
  await settle();

  assert.match(openText(ctx), /First words\./);
  assert.equal(ctx.App.getDoc().id, doc.id, 'the same draft here');
  assert.equal(ctx.App.getDoc().meta.brief, undefined, 'the version\'s meta came back with it');
  var snaps = ctx.App.getDoc().meta.historySnapshots;
  assert.ok(snaps.some(function (s) { return /Third words/.test(s.blocksJson); }), 'this device\'s Time-Lapse still has the text from before');
  var versions = server.versions.S1;
  assert.equal(versions.length, 4);
  assert.match(versions[0].text, /First words\./);
  assert.match(versions[1].text, /Third words/);
  assert.equal(rows(ctx).length, 4);
  assert.match($(ctx, 'historyStatus').textContent, /Restored as a new version/);
  await appDom.closeApp(ctx.dom);
});

test('a version, then all but the current one, is deleted only once confirmed', async function () {
  var server = fakeServer(WRITER);
  var ctx = open(server);
  await ready(ctx);
  var doc = await twoVersions(ctx);
  doc.blocks[1].variants[0] = 'Third words.';
  await ctx.App.syncNow();
  await openHistory(ctx);
  await choose(ctx, 2);

  $(ctx, 'historyDeleteBtn').click();
  assert.equal(hidden(ctx, 'historyConfirm'), false);
  assert.match($(ctx, 'historyConfirmText').textContent, /can’t be brought back/);
  $(ctx, 'historyConfirmNoBtn').click();
  assert.equal(hidden(ctx, 'historyConfirm'), true);
  assert.equal(server.versions.S1.length, 3, 'cancelled: nothing deleted');

  $(ctx, 'historyDeleteBtn').click();
  $(ctx, 'historyConfirmYesBtn').click();
  await ctx.App.getState().serverHistoryReady;
  await settle();
  assert.equal(server.versions.S1.length, 2);
  assert.equal(rows(ctx).length, 2);
  assert.equal(hidden(ctx, 'historyVersion'), true);

  $(ctx, 'historyDeleteOlderBtn').click();
  assert.match($(ctx, 'historyConfirmText').textContent, /every version of this draft but the current one/);
  $(ctx, 'historyConfirmYesBtn').click();
  await ctx.App.getState().serverHistoryReady;
  await settle();
  assert.equal(server.versions.S1.length, 1);
  assert.equal(rows(ctx).length, 1);
  assert.match($(ctx, 'historyStatus').textContent, /Deleted 1 older version/);
  await appDom.closeApp(ctx.dom);
});

test('the retention setting is shown and saved; a shorter one is confirmed first', async function () {
  var server = fakeServer(WRITER);
  var ctx = open(server);
  await ready(ctx);
  await twoVersions(ctx);
  await openHistory(ctx);
  assert.equal($(ctx, 'historyRetentionText').textContent, 'Every version is kept.');
  assert.equal($(ctx, 'historyRetentionDays').value, '');

  $(ctx, 'historyRetentionDays').value = 'ten';
  $(ctx, 'historyRetentionSaveBtn').click();
  assert.match($(ctx, 'historyStatus').textContent, /1 to 36500/);
  assert.equal(server.calls.filter(function (c) { return c.key === 'PUT /api/settings/history'; }).length, 0);

  $(ctx, 'historyRetentionDays').value = '30';
  $(ctx, 'historyRetentionSaveBtn').click();
  assert.match($(ctx, 'historyConfirmText').textContent, /older than 30 days/);
  $(ctx, 'historyConfirmYesBtn').click();
  await ctx.App.getState().serverHistoryReady;
  await settle();
  assert.equal(server.retentionDays, 30);
  assert.match($(ctx, 'historyRetentionText').textContent, /older than 30 days are deleted/);

  // Keeping everything again needs no confirmation.
  $(ctx, 'historyRetentionDays').value = '';
  $(ctx, 'historyRetentionSaveBtn').click();
  await ctx.App.getState().serverHistoryReady;
  await settle();
  assert.equal(server.retentionDays, null);
  assert.equal(hidden(ctx, 'historyConfirm'), true);
  assert.equal($(ctx, 'historyRetentionText').textContent, 'Every version is kept.');
  await appDom.closeApp(ctx.dom);
});

test('a draft the server doesn\'t have yet says so; a session that ended signs the page out', async function () {
  var server = fakeServer(WRITER);
  var ctx = open(server);
  await ready(ctx);
  // The untouched Welcome draft isn't sent, so it has no versions there.
  await openHistory(ctx);
  assert.match($(ctx, 'historyStatus').textContent, /isn’t on the server yet/);
  assert.equal(rows(ctx).length, 0);
  $(ctx, 'closeHistoryBtn').click();

  await twoVersions(ctx);
  await openHistory(ctx);
  server.user = null;
  await choose(ctx, 1);
  assert.match($(ctx, 'historyStatus').textContent, /signed out/);
  assert.equal(hidden(ctx, 'timelapseServerBtn'), true);
  assert.match($(ctx, 'settingsAccountWho').textContent, /No one is signed in/);
  await appDom.closeApp(ctx.dom);
});

test('a restored version keeps the draft\'s ids, creation date and file mark, and one Undo gives back the words from before it (stream #188, sync-keeps)', async function () {
  var server = fakeServer(WRITER);
  var ctx = open(server);
  await ready(ctx);
  var doc = await twoVersions(ctx);
  doc.createdAt = 1234;
  doc.meta.fileMark = 'mark';
  var ids = doc.blocks.map(function (b) { return b.id; }).join();
  await openHistory(ctx);
  await choose(ctx, 1);
  $(ctx, 'historyRestoreBtn').click();
  await ctx.App.getState().serverHistoryReady;
  await settle();
  var now = ctx.App.getDoc();
  assert.match(openText(ctx), /First words\./);
  assert.deepEqual([now.blocks.map(function (b) { return b.id; }).join(), now.createdAt, now.meta.fileMark], [ids, 1234, 'mark']);
  assert.equal(ctx.App.performUndo(), true);
  assert.match(openText(ctx), /Second words\./);
  ctx.App.performRedo();
  assert.match(openText(ctx), /First words\./);
  await appDom.closeApp(ctx.dom);
});

test('Source left open when the server\'s versions open is taken first, so a restore isn\'t written over by it (stream #188, sync-keeps)', async function () {
  var server = fakeServer(WRITER);
  var ctx = open(server);
  await ready(ctx);
  await twoVersions(ctx);
  $(ctx, 'sourceToggleBtn').click();
  $(ctx, 'sourceTextarea').value = $(ctx, 'sourceTextarea').value.replace('Second', 'Third');
  await openHistory(ctx);
  assert.equal(ctx.App.getState().sourceMode, false);
  assert.equal(rows(ctx).length, 3, 'what was typed there is a version too');
  await appDom.closeApp(ctx.dom);
});
