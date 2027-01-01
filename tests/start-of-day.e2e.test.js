'use strict';

// The "Start of day" snapshot (slice U3 of the UI slices, issue #21), in jsdom: before the first
// change of a new day the draft as it stands is kept, once, for history and Compare.
var test = require('node:test');
var assert = require('node:assert/strict');
var appDom = require('./helpers/app-dom.js');

var DAY = 24 * 60 * 60 * 1000;
var HARBOUR = '# Harbour\n\nThe boats came in late.\n\nNobody waited on the quay.\n\nGulls followed them.\n';

function settle() {
  return new Promise(function (r) { setTimeout(r, 300); });
}

async function open() {
  var ctx = appDom.open();
  await ctx.App.getState().recoveryReady;
  return ctx;
}

/** Harbour, an older draft, open; `snapshots(blocks)` gives its Time-Lapse snapshots. */
async function openHarbour(snapshots) {
  var ctx = await open();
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
  ctx.dom.window.close();
}

function snapshot(label, timestamp, blocks) {
  return { id: 'hist-' + timestamp, label: label, timestamp: timestamp, words: 0, blocksJson: JSON.stringify(blocks) };
}

function blockNodes(ctx) {
  return Array.prototype.slice.call(ctx.doc.querySelectorAll('#editorContainer .wo-block'));
}

async function typeAtEnd(ctx, n, text) {
  var editable = blockNodes(ctx)[n].querySelector('.wo-editable');
  editable.textContent = editable.textContent + text;
  var range = ctx.doc.createRange();
  range.setStart(editable.firstChild, editable.firstChild.nodeValue.length);
  range.collapse(true);
  var sel = ctx.win.getSelection();
  sel.removeAllRanges();
  sel.addRange(range);
  editable.dispatchEvent(new ctx.win.InputEvent('input', { bubbles: true, inputType: 'insertText' }));
  await settle();
}

test('typing today on an older draft keeps a Start of day snapshot first, once, holding the text before the change', async function () {
  var ctx = await openHarbour();
  await typeAtEnd(ctx, 1, ' Late again.');
  await typeAtEnd(ctx, 1, ' And again.');
  var snaps = ctx.App.getDoc().meta.historySnapshots;
  var starts = snaps.filter(function (s) { return s.label === 'Start of day'; });
  assert.equal(starts.length, 1, 'one Start of day snapshot');
  assert.ok(starts[0].timestamp <= Date.now() && starts[0].timestamp > Date.now() - DAY);
  assert.equal(JSON.parse(starts[0].blocksJson)[1].variants[0], 'The boats came in late.');
  await close(ctx);
});

test('a Start of day snapshot is kept even when the draft matches the last snapshot', async function () {
  var ctx = await openHarbour(function (blocks) { return [snapshot('Current milestone', Date.now() - 2 * DAY, blocks)]; });
  await typeAtEnd(ctx, 3, ' And terns.');
  var labels = ctx.App.getDoc().meta.historySnapshots.map(function (s) { return s.label; });
  assert.deepEqual(labels.slice(0, 2), ['Current milestone', 'Start of day']);
  await close(ctx);
});

test('during a Time-Lapse preview no Start of day snapshot is taken', async function () {
  var ctx = await openHarbour();
  ctx.App.openTimelapse();
  ctx.App.getState().undoStack = [];
  ctx.App.formatDocumentTypography();
  var labels = ctx.App.getDoc().meta.historySnapshots.map(function (s) { return s.label; });
  assert.equal(labels.indexOf('Start of day'), -1);
  await close(ctx);
});
