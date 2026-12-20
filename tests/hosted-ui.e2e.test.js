'use strict';

// The hosted app's server places when the server says no (src/hosted-ui.js; ADR 0037, slice 7e): the
// history dialog with nothing chosen, with the server gone, and with several older versions; each
// answer's words are the history module's, so these journeys pin only that the page shows them and
// keeps the draft. The happy paths: history.e2e.test.js, ai-keys.e2e.test.js, goals-sync.e2e.test.js.
var test = require('node:test');
var assert = require('node:assert/strict');
var appDom = require('./helpers/app-dom.js');
var fakeServer = require('./helpers/fake-drafts-server.js').fakeServer;

var WRITER = { id: 'u1', name: 'Writer', admin: false };

function settle() { return new Promise(function (resolve) { setTimeout(resolve, 20); }); }

function $(ctx, id) { return ctx.doc.getElementById(id); }

async function openWithVersions(server, count) {
  var ctx = appDom.open({ beforeParse: function (win) { win.fetch = server.fetch; } });
  await ctx.App.getState().accountReady;
  await ctx.App.syncNow();
  ctx.App.createNewDraft();
  var doc = ctx.App.getDoc();
  for (var i = 0; i < count; i++) {
    doc.blocks[1].variants[0] = 'Words ' + i + '.';
    await ctx.App.syncNow();
  }
  $(ctx, 'openTimelapseBtn').click();
  $(ctx, 'timelapseServerBtn').click();
  await ctx.App.getState().serverHistoryReady;
  await settle();
  return ctx;
}

test('with no version chosen, Delete, Restore and Copy do nothing, and a draft not on the server has no older versions to delete', async function () {
  var server = fakeServer(WRITER);
  var ctx = appDom.open({ beforeParse: function (win) { win.fetch = server.fetch; } });
  await ctx.App.getState().accountReady;
  await ctx.App.syncNow();
  $(ctx, 'openTimelapseBtn').click();
  $(ctx, 'timelapseServerBtn').click();
  await ctx.App.getState().serverHistoryReady;
  await settle();
  ['historyDeleteBtn', 'historyRestoreBtn', 'historyCopyBtn', 'historyDeleteOlderBtn'].forEach(function (id) { $(ctx, id).click(); });
  await settle();
  assert.equal($(ctx, 'historyConfirm').classList.contains('wo-hidden'), true);
  assert.match($(ctx, 'historyStatus').textContent, /isn’t on the server yet/);
  await appDom.closeApp(ctx.dom);
});

test('several older versions are deleted together and counted in the plural', async function () {
  var server = fakeServer(WRITER);
  var ctx = await openWithVersions(server, 3);
  $(ctx, 'historyDeleteOlderBtn').click();
  $(ctx, 'historyConfirmYesBtn').click();
  await ctx.App.getState().serverHistoryReady;
  await settle();
  assert.match($(ctx, 'historyStatus').textContent, /Deleted 2 older versions/);
  await appDom.closeApp(ctx.dom);
});

test('with the server gone, choosing, deleting and the retention each say so quietly and keep the draft', async function () {
  var server = fakeServer(WRITER);
  var ctx = await openWithVersions(server, 3);
  var before = ctx.App.getDoc().blocks[1].variants[0];
  server.down = true;
  var seen = [];
  function status() { seen.push($(ctx, 'historyStatus').textContent); }

  ctx.doc.querySelectorAll('#historyList button[data-version]')[1].click();
  await settle();
  status();

  $(ctx, 'historyDeleteOlderBtn').click();
  $(ctx, 'historyConfirmYesBtn').click();
  await ctx.App.getState().serverHistoryReady;
  await settle();
  status();

  $(ctx, 'historyRetentionDays').value = '30';
  $(ctx, 'historyRetentionSaveBtn').click();
  $(ctx, 'historyConfirmYesBtn').click();
  await ctx.App.getState().serverHistoryReady;
  await settle();
  status();

  seen.forEach(function (line) { assert.notEqual(line, '', 'a failure says so'); });
  assert.equal(ctx.App.getDoc().blocks[1].variants[0], before, 'the draft is untouched');
  await appDom.closeApp(ctx.dom);
});
