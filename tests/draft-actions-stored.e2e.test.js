'use strict';

// What Source view and the draft actions store (stream #188, app-split step 6 part 23:
// src/draft-actions-ui.js): the stored drafts, byte for byte, with the clock held. Written on the
// code as it stood in app.js, before the move.
var test = require('node:test');
var assert = require('node:assert/strict');
var fs = require('node:fs');
var path = require('node:path');
var appDom = require('./helpers/app-dom.js');
var byId = appDom.byId;
var memoryIdb = require('./helpers/memory-idb.js').memoryIdb;

var NOW = 1800000000000;
var DAY = 24 * 60 * 60 * 1000;
var KEPT = path.join(__dirname, 'fixtures', 'draft-actions-stored.json');

/** `actual` is what was kept when this was written on the code before the move. */
function asKept(name, actual) {
  var kept = fs.existsSync(KEPT) ? JSON.parse(fs.readFileSync(KEPT, 'utf8')) : {};
  if (process.env.PIN_DRAFT_ACTIONS) {
    kept[name] = actual;
    fs.writeFileSync(KEPT, JSON.stringify(kept, null, 1) + '\n');
  }
  assert.equal(actual, kept[name], name);
}

/** Every `new Date()` and `Date.now()` in the page is NOW. */
function holdClock(win) {
  var Real = win.Date;
  win.Date = class extends Real {
    constructor(...args) {
      if (args.length) super(...args);
      else super(NOW);
    }

    static now() { return NOW; }
  };
}

function block(id, type, text) { return { id: id, type: type, variants: [text], activeVariant: 0 }; }

function draft(id, title, words, more) {
  return Object.assign({
    id: id, title: title, createdAt: 1, updatedAt: 2, overflow: [], meta: {},
    blocks: [block(id + '-h', 'h1', title), block(id + '-p', 'p', words)]
  }, more);
}

function two() {
  return [draft('doc-a', 'Harbour', 'The boats came in late.'), draft('doc-b', 'Morning', 'Nobody waited for them.')];
}

async function open(drafts) {
  var ctx = appDom.open({
    drafts: drafts,
    beforeParse: function (win) {
      holdClock(win);
      memoryIdb().install(win);
    }
  });
  ctx.state = ctx.App.getState();
  await ctx.state.recoveryReady;
  await ctx.state.snapshotsReady;
  await appDom.settle(ctx);
  return ctx;
}

async function stored(ctx) {
  await ctx.state.snapshotQueue;
  await appDom.settle(ctx);
  return ctx.win.localStorage.getItem(appDom.KEYS.docs);
}

async function close(ctx) {
  await stored(ctx);
  await appDom.closeApp(ctx.dom);
}

function source(ctx) { return byId(ctx, 'sourceTextarea'); }
function toast(ctx) { return byId(ctx, 'toastContainer').textContent; }
function inSource(ctx) { return appDom.shown(ctx, 'sourceView'); }
function titles(ctx) { return Array.from(ctx.state.docs, function (d) { return d.title; }); }

function type(ctx, from, to) {
  source(ctx).value = source(ctx).value.replace(from, to);
}

test('Source opened and closed with nothing typed stores nothing', async function () {
  var ctx = await open(two());
  var before = await stored(ctx);
  ctx.App.toggleSourceMode();
  assert.equal(inSource(ctx), true);
  assert.equal(appDom.shown(ctx, 'pageView'), false);
  assert.equal(byId(ctx, 'sourceToggleBtn').classList.contains('is-active'), true);
  assert.equal(ctx.doc.activeElement, source(ctx));
  byId(ctx, 'applySourceBtn').click();
  assert.equal(inSource(ctx), false);
  assert.equal(await stored(ctx), before);
  assert.equal(ctx.state.undoStack.length, 0);
  await close(ctx);
});

test('words typed in Source are stored, with one Undo step and the words from before in Time-Lapse', async function () {
  var ctx = await open(two());
  byId(ctx, 'sourceToggleBtn').click();
  type(ctx, 'came in late', 'came in early');
  byId(ctx, 'sourceToggleBtn').click();
  asKept('typed in Source', await stored(ctx));
  assert.equal(ctx.state.undoStack.length, 1);
  await close(ctx);
});

test('words typed in Source whose draft has gone go into a new draft', async function () {
  var ctx = await open(two());
  ctx.App.toggleSourceMode();
  type(ctx, 'came in late', 'were lost');
  ctx.state.docs.splice(0, 1);
  ctx.App.toggleSourceMode();
  asKept('typed for a draft that went', await stored(ctx));
  await close(ctx);
});

test('closing the page stores what is in Source, which stays open', async function () {
  var ctx = await open(two());
  ctx.App.toggleSourceMode();
  type(ctx, 'came in late', 'came in at dusk');
  ctx.win.dispatchEvent(new ctx.win.Event('pagehide'));
  assert.equal(inSource(ctx), true);
  asKept('typed, page hidden', ctx.win.localStorage.getItem(appDom.KEYS.docs));
  await close(ctx);
});

test('a new draft stores these bytes, from Source and the open Library too', async function () {
  var ctx = await open(two());
  ctx.App.toggleSourceMode();
  type(ctx, 'came in late', 'came in first');
  byId(ctx, 'draftsMenuBtn').click();
  ctx.App.createNewDraft();
  assert.equal(inSource(ctx), false);
  assert.equal(ctx.state.draftsOpen, false);
  assert.equal(ctx.state.draftsList, 'drafts');
  assert.equal(ctx.state.activeBlockId, ctx.App.getDoc().blocks[0].id);
  asKept('a new draft', await stored(ctx));
  await close(ctx);
});

test('switching and choosing a draft store these bytes', async function () {
  var ctx = await open(two());
  ctx.App.toggleSourceMode();
  type(ctx, 'came in late', 'came in second');
  ctx.App.switchDraft('doc-b');
  assert.equal(inSource(ctx), false);
  asKept('switched', await stored(ctx));
  ctx.doc.getElementById('draftsMenuBtn').click();
  assert.equal(ctx.state.draftsOpen, true);
  Array.from(ctx.doc.querySelectorAll('.wo-draft-row')).filter(function (row) { return /Harbour/.test(row.textContent); })[0].querySelector('.wo-draft-select').click();
  assert.equal(ctx.state.draftsOpen, false, 'the Library closes');
  assert.equal(ctx.state.activeDocId, 'doc-a');
  asKept('chosen in the Library', await stored(ctx));
  await close(ctx);
});

test('finished with Source open takes what was typed; moved back', async function () {
  var ctx = await open(two());
  ctx.App.toggleSourceMode();
  type(ctx, 'came in late', 'came in finished');
  ctx.App.markDraftFinished('doc-a');
  asKept('finished from Source', await stored(ctx));
  ctx.App.toggleSourceMode();
  ctx.App.moveDraftBack('doc-a');
  asKept('moved back', await stored(ctx));
  await close(ctx);
});

test('a draft that isn’t there is left alone', async function () {
  var ctx = await open(two());
  var before = await stored(ctx);
  ctx.App.markDraftFinished('none');
  ctx.App.moveDraftBack('none');
  ctx.App.removeDraft('none');
  ctx.App.restoreDraft('none');
  ctx.App.deleteDraft('none');
  assert.equal(await stored(ctx), before);
  await close(ctx);
});

test('Delete, its Undo, Restore and Delete now store these bytes', async function () {
  var ctx = await open(two());
  ctx.App.toggleSourceMode();
  ctx.App.removeDraft('doc-a');
  assert.equal(inSource(ctx), false, 'another draft shown');
  assert.equal(ctx.state.activeDocId, 'doc-b');
  assert.match(toast(ctx), /Draft deleted/);
  asKept('deleted', await stored(ctx));
  ctx.doc.querySelector('#toastContainer .wo-toast-act').click();
  assert.equal(ctx.state.activeDocId, 'doc-a');
  asKept('undone', await stored(ctx));
  ctx.App.removeDraft('doc-b');
  ctx.App.restoreDraft('doc-b', false);
  assert.equal(ctx.state.activeDocId, 'doc-a');
  asKept('restored, not shown', await stored(ctx));
  ctx.App.deleteDraft('doc-b');
  asKept('deleted for good', await stored(ctx));
  ctx.App.deleteDraft('doc-a');
  ctx.App.removeDraft('doc-a');
  assert.deepEqual(titles(ctx), ['Harbour'], 'the last draft stays');
  await close(ctx);
});

test('boot removes drafts and Overflow cards deleted 30 days ago, and always shows a draft', async function () {
  var old = NOW - 31 * DAY;
  var ctx = await open([
    draft('doc-a', 'Untitled Draft', 'Deleted long ago.', { meta: { deletedAt: old } }),
    draft('doc-b', 'Morning', 'Deleted lately.', { meta: { deletedAt: NOW - DAY, deletedCards: [{ id: 'card-1', text: 'Old card', deletedAt: old }] } })
  ]);
  ctx.App.saveNow();
  asKept('boot, everything deleted', await stored(ctx));
  assert.equal(ctx.App.getDoc().title, '');
  await close(ctx);
});
