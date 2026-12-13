'use strict';

// Today's Ink, slice U3 of the UI slices (issue #21), in jsdom: with it on, every paragraph changed
// today is marked, whichever session changed it, measured against the draft at the start of the day
// (Time-Lapse's snapshots); before the first change of a new day a "Start of day" snapshot is kept;
// a draft created today is all today's ink. Neighbouring paragraphs are joined into one bar. The
// bar's look (no ticks, contrast in every theme) is checked in Chromium (tests/todays-ink.journey.test.js).
var test = require('node:test');
var assert = require('node:assert/strict');
var appDom = require('./helpers/app-dom.js');

var DAY = 24 * 60 * 60 * 1000;
var HARBOUR = '# Harbour\n\nThe boats came in late.\n\nNobody waited on the quay.\n\nGulls followed them.\n';

function settle() {
  return new Promise(function (r) { setTimeout(r, 300); });
}

async function open() {
  var dom = appDom.openApp({ storage: {}, beforeParse: function (win) { appDom.stubBrowserServices(win); } });
  var win = dom.window;
  var ctx = { dom: dom, win: win, doc: win.document, App: win.WriteOnApp, Core: win.WriteOnCore };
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

function inked(ctx) {
  return blockNodes(ctx).map(function (n) { return n.classList.contains('is-todays-ink'); });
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

test('a paragraph changed earlier today, in another session, is today’s ink; one left alone is not', async function () {
  var ctx = await openHarbour(function (blocks) { return [snapshot('Edit milestone', Date.now() - 2 * DAY, blocks)]; });
  // Changed earlier today (before this session): the draft no longer matches the start of the day.
  ctx.harbour.blocks[2].variants[0] = 'Nobody waited on the quay but the cat.';
  ctx.App.switchDraft(ctx.harbour.id);
  ctx.App.toggleTodaysInk(true);
  assert.equal(ctx.doc.documentElement.getAttribute('data-todays-ink'), 'on');
  assert.deepEqual(inked(ctx), [false, false, true, false]);
  assert.deepEqual(Object.keys(ctx.App.getState().sessionTouchedBlocks), [], 'not touched in this session');
  await close(ctx);
});

test('typing today on an older draft keeps a Start of day snapshot first, once, holding the text before the change', async function () {
  var ctx = await openHarbour();
  ctx.App.toggleTodaysInk(true);
  await typeAtEnd(ctx, 1, ' Late again.');
  await typeAtEnd(ctx, 1, ' And again.');
  var snaps = ctx.App.getDoc().meta.historySnapshots;
  var starts = snaps.filter(function (s) { return s.label === 'Start of day'; });
  assert.equal(starts.length, 1, 'one Start of day snapshot');
  assert.ok(starts[0].timestamp <= Date.now() && starts[0].timestamp > Date.now() - DAY);
  assert.equal(JSON.parse(starts[0].blocksJson)[1].variants[0], 'The boats came in late.');
  assert.deepEqual(inked(ctx), [false, true, false, false]);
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

test('a draft created today is all today’s ink', async function () {
  var ctx = await open();
  ctx.App.createNewDraft();
  var doc = ctx.App.getDoc();
  assert.equal(typeof doc.createdAt, 'number');
  doc.blocks.push(ctx.Core.createBlock('p', ['Written just now.']));
  ctx.App.switchDraft(doc.id);
  ctx.App.toggleTodaysInk(true);
  assert.deepEqual(inked(ctx), [true, true, true]);
  await close(ctx);
});

test('an older draft with no snapshot before today falls back to this session’s paragraphs, joined into one bar', async function () {
  var ctx = await openHarbour();
  var st = ctx.App.getState();
  st.sessionTouchedBlocks[ctx.harbour.blocks[1].id] = true;
  st.sessionTouchedBlocks[ctx.harbour.blocks[2].id] = true;
  st.sessionTouchedBlocks[ctx.harbour.blocks[3].id] = true;
  ctx.App.toggleTodaysInk(true);
  var nodes = blockNodes(ctx);
  assert.deepEqual(inked(ctx), [false, true, true, true]);
  assert.ok(nodes[1].classList.contains('is-ink-start') && !nodes[1].classList.contains('is-ink-end'));
  assert.ok(nodes[2].classList.contains('is-ink-mid'));
  assert.ok(nodes[3].classList.contains('is-ink-end') && !nodes[3].classList.contains('is-ink-start'));
  assert.ok(!nodes[0].classList.contains('is-ink-start'));
  await close(ctx);
});

test('the ink follows typing: a paragraph typed in is marked at once', async function () {
  var ctx = await openHarbour(function (blocks) { return [snapshot('Edit milestone', Date.now() - 2 * DAY, blocks)]; });
  ctx.App.toggleTodaysInk(true);
  assert.deepEqual(inked(ctx), [false, false, false, false]);
  await typeAtEnd(ctx, 3, ' And terns.');
  assert.deepEqual(inked(ctx), [false, false, false, true]);
  ctx.App.toggleTodaysInk(false);
  assert.equal(ctx.doc.documentElement.getAttribute('data-todays-ink'), 'off');
  await close(ctx);
});
