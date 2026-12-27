'use strict';

// What Undo and Redo keep and put back (stream #188, app-split step 6 part 25: src/undo-ui.js): each
// kind of step, and the stored drafts, byte for byte, with the clock held. Written on the code as it
// stood in app.js, before the move.
var test = require('node:test');
var assert = require('node:assert/strict');
var fs = require('node:fs');
var path = require('node:path');
var appDom = require('./helpers/app-dom.js');
var byId = appDom.byId;
var memoryIdb = require('./helpers/memory-idb.js').memoryIdb;
var sharedStorage = require('./helpers/shared-storage.js').sharedStorage;

var NOW = 1800000000000;
var KEPT = path.join(__dirname, 'fixtures', 'undo-stored.json');

/** `actual` is what was kept when this was written on the code before the move. */
function asKept(name, actual) {
  var kept = fs.existsSync(KEPT) ? JSON.parse(fs.readFileSync(KEPT, 'utf8')) : {};
  if (process.env.PIN_UNDO) {
    kept[name] = actual;
    fs.writeFileSync(KEPT, JSON.stringify(kept, null, 1) + '\n');
  }
  assert.deepEqual(actual, kept[name], name);
}

/** Every `new Date()` and `Date.now()` in the page is `clock.now`, which only the test moves. */
function holdClock(win, clock) {
  var Real = win.Date;
  win.Date = class extends Real {
    constructor(...args) {
      if (args.length) super(...args);
      else super(clock.now);
    }

    static now() { return clock.now; }
  };
}

/** The page's ids, counted rather than made up. */
function holdIds(win, from) {
  var n = from || 0;
  win.Math.random = function () {
    n += 1;
    return (n % 1000) / 1000 + 0.0001234;
  };
}

function block(id, type, text) { return { id: id, type: type, variants: [text], activeVariant: 0 }; }

function draft(id, title, words, more) {
  return Object.assign({
    id: id, title: title, createdAt: 1, updatedAt: 2, editedAt: 2, overflow: [], meta: {},
    blocks: [block(id + '-h', 'h1', title), block(id + '-p', 'p', words)]
  }, more);
}

function harbour() { return draft('doc-a', 'Harbour', 'The boats came in late.'); }
function morning() { return draft('doc-b', 'Morning', 'Nobody waited for them.'); }

async function ready(ctx, clock) {
  ctx.state = ctx.App.getState();
  ctx.clock = clock;
  await ctx.state.recoveryReady;
  await ctx.state.snapshotsReady;
  await appDom.settle(ctx);
  return ctx;
}

async function open(drafts) {
  var clock = { now: NOW };
  var ctx = appDom.open({
    drafts: drafts || [harbour(), morning()],
    width: 1400,
    beforeParse: function (win) {
      holdClock(win, clock);
      holdIds(win);
      memoryIdb().install(win);
    }
  });
  return ready(ctx, clock);
}

async function settled(ctx) {
  await ctx.state.snapshotQueue;
  await appDom.settle(ctx);
}

async function close(ctx) {
  await settled(ctx);
  await appDom.closeApp(ctx.dom);
}

function parsed(steps) {
  return Array.from(steps, function (step) {
    var out = { docId: step.docId, json: step.json };
    if (step.left) out.left = step.left;
    return out;
  });
}

/** The steps as they stand, and what is stored. */
async function kept(ctx) {
  await settled(ctx);
  return {
    undo: parsed(ctx.state.undoStack),
    redo: parsed(ctx.state.redoStack),
    shown: ctx.state.activeDocId,
    stored: ctx.win.localStorage.getItem(appDom.KEYS.docs)
  };
}

function editable(ctx) { return ctx.doc.querySelectorAll('#editorContainer .wo-editable')[1]; }
function words(ctx) { return Array.from(ctx.state.docs, function (d) { return d.blocks.map(function (b) { return b.variants[b.activeVariant]; }).join(' | '); }); }
function toast(ctx) { return byId(ctx, 'toastContainer').textContent; }
function counts(ctx) { return [ctx.state.undoStack.length, ctx.state.redoStack.length]; }

/** Typed on the page's first paragraph as a browser does it: beforeinput, the words, then input. */
function type(ctx, text) {
  var node = editable(ctx);
  node.focus();
  node.dispatchEvent(new ctx.win.InputEvent('beforeinput', { bubbles: true, cancelable: true, inputType: 'insertText' }));
  node.textContent = text;
  ctx.win.getSelection().collapse(node.firstChild, text.length);
  node.dispatchEvent(new ctx.win.InputEvent('input', { bubbles: true, inputType: 'insertText' }));
}

async function typed(ctx, text, later) {
  ctx.clock.now += later === undefined ? 2000 : later;
  type(ctx, text);
  await ctx.App.saveNow();
}

function caretAtStart(ctx) {
  var node = editable(ctx);
  node.focus();
  ctx.win.getSelection().collapse(node.firstChild, 0);
}

function key(ctx, node, name, more) {
  var ev = new ctx.win.KeyboardEvent('keydown', Object.assign({ key: name, bubbles: true, cancelable: true }, more));
  node.dispatchEvent(ev);
  return ev;
}

/** Esc: what takes an untouched copy away as it closes the list. */
function esc(ctx) { key(ctx, ctx.doc.body, 'Escape'); }

function takeField(ctx, i) {
  return ctx.doc.querySelectorAll('#altOptionsList .wo-alt-option-input')[i];
}

function typeTake(ctx, field, text) {
  field.focus();
  field.value = text;
  field.dispatchEvent(new ctx.win.Event('input', { bubbles: true }));
}

/* Each kind of step ---------------------------------------------------------------------------- */

test('typing makes one step a burst, holding the draft from before it; Undo and Redo put each back', async function () {
  var ctx = await open();
  await typed(ctx, 'The boats came in early.');
  await typed(ctx, 'The boats came in early, again.', 1200);
  asKept('a burst', await kept(ctx));
  await typed(ctx, 'The boats came in at dawn.', 1201);
  asKept('a second burst', await kept(ctx));
  ctx.clock.now += 5000;
  assert.equal(ctx.App.performUndo(), true);
  assert.match(toast(ctx), /Undid change/);
  asKept('typing undone', await kept(ctx));
  assert.equal(ctx.App.performRedo(), true);
  assert.match(toast(ctx), /Redid change/);
  asKept('typing redone', await kept(ctx));
  ctx.App.performUndo();
  await typed(ctx, 'Something else.');
  asKept('typed after Undo', await kept(ctx));
  await close(ctx);
});

test('with nothing to undo or redo, neither does anything', async function () {
  var ctx = await open();
  var before = await kept(ctx);
  assert.equal(ctx.App.performUndo(), false);
  assert.equal(ctx.App.performRedo(), false);
  assert.deepEqual(await kept(ctx), before);
  await close(ctx);
});

test('a take edited is one step until it is left; Undo and Redo in the field are the page’s', async function () {
  var ctx = await open();
  ctx.App.openBlockAltPopover('doc-a-p');
  byId(ctx, 'altAnotherBtn').click();
  ctx.clock.now += 1000;
  var field = takeField(ctx, 1);
  typeTake(ctx, field, 'The boats came');
  typeTake(ctx, field, 'The boats came in early.');
  asKept('a take being edited', await kept(ctx));
  field.dispatchEvent(new ctx.win.Event('blur'));
  field.focus();
  key(ctx, field, 'z', { ctrlKey: true });
  asKept('take edit undone', await kept(ctx));
  ctx.App.performRedo();
  asKept('take edit redone', await kept(ctx));
  await close(ctx);
});

test('a take edited and put back as it was leaves no step, and Redo is given back', async function () {
  var ctx = await open();
  await typed(ctx, 'The boats came in early.');
  ctx.App.openBlockAltPopover('doc-a-p');
  byId(ctx, 'altAnotherBtn').click();
  typeTake(ctx, takeField(ctx, 1), 'A second take.');
  takeField(ctx, 1).dispatchEvent(new ctx.win.Event('blur'));
  ctx.App.performUndo();
  var redo = counts(ctx);
  ctx.App.openBlockAltPopover('doc-a-p');
  var field = takeField(ctx, 1);
  var was = field.value;
  typeTake(ctx, field, was + ' More.');
  assert.equal(counts(ctx)[1], 0);
  typeTake(ctx, field, was);
  field.dispatchEvent(new ctx.win.Event('blur'));
  assert.deepEqual(counts(ctx), redo);
  asKept('take put back', await kept(ctx));
  await close(ctx);
});

test('a copy just made and taken away leaves no step; one that was there comes back with one Undo', async function () {
  var ctx = await open([draft('doc-a', 'Harbour', 'The boats came in late.'), morning()]);
  ctx.App.openBlockAltPopover('doc-a-p');
  byId(ctx, 'altAnotherBtn').click();
  esc(ctx);
  assert.deepEqual(counts(ctx), [0, 0]);
  asKept('a copy made and dropped', await kept(ctx));
  await close(ctx);

  var doc = harbour();
  doc.blocks[1].variants = ['A boat.', 'A boat.'];
  ctx = await open([doc]);
  ctx.App.openBlockAltPopover('doc-a-p');
  esc(ctx);
  assert.deepEqual(counts(ctx), [1, 0]);
  asKept('an old copy taken away', await kept(ctx));
  ctx.App.performUndo();
  asKept('the old copy back', await kept(ctx));
  await close(ctx);
});

test('a paragraph joined to the one before is one step', async function () {
  var doc = harbour();
  doc.blocks.push(block('doc-a-q', 'p', 'And the gulls.'));
  var ctx = await open([doc]);
  var second = ctx.doc.querySelectorAll('#editorContainer .wo-editable')[2];
  second.focus();
  ctx.win.getSelection().collapse(second.firstChild, 0);
  key(ctx, second, 'Backspace');
  asKept('paragraphs joined', await kept(ctx));
  ctx.App.performUndo();
  asKept('join undone', await kept(ctx));
  ctx.App.performRedo();
  asKept('join redone', await kept(ctx));
  await close(ctx);
});

test('a paragraph swept to Overflow comes back with one Undo, and goes again with Redo', async function () {
  var ctx = await open();
  ctx.state.activeBlockId = 'doc-a-p';
  caretAtStart(ctx);
  editable(ctx).dispatchEvent(new ctx.win.MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: 0, clientY: 0 }));
  byId(ctx, 'ctxOverflowBtn').click();
  asKept('paragraph to Overflow', await kept(ctx));
  ctx.App.performUndo();
  asKept('sweep undone', await kept(ctx));
  ctx.App.performRedo();
  asKept('sweep redone', await kept(ctx));
  await close(ctx);
});

test('notes typed after a step are noted on it and stay through Undo and Redo', async function () {
  var ctx = await open();
  await typed(ctx, 'The boats came in early.');
  var notes = byId(ctx, 'overflowScratchpad');
  notes.value = 'Ask the harbour master.';
  notes.dispatchEvent(new ctx.win.Event('input', { bubbles: true }));
  asKept('notes after a step', await kept(ctx));
  ctx.App.performUndo();
  asKept('undone, notes stay', await kept(ctx));
  ctx.App.performRedo();
  asKept('redone, notes stay', await kept(ctx));
  await close(ctx);
});

test('Undo of a step of a draft not on show goes to it, and of one deleted for good brings it back', async function () {
  var ctx = await open();
  await typed(ctx, 'The boats came in early.');
  ctx.App.switchDraft('doc-b');
  ctx.App.performUndo();
  asKept('undone from another draft', await kept(ctx));
  ctx.App.performRedo();
  ctx.state.docs = ctx.state.docs.filter(function (d) { return d.id !== 'doc-a'; });
  ctx.App.performUndo();
  asKept('a draft that had gone', await kept(ctx));
  await close(ctx);
});

test('the last forty steps are kept, the oldest going first', async function () {
  var ctx = await open([harbour()]);
  for (var i = 1; i <= 42; i += 1) await typed(ctx, 'Take ' + i + '.');
  assert.deepEqual(counts(ctx), [40, 0]);
  var first = JSON.parse(ctx.state.undoStack[0].json); // parsed here, so this realm's arrays
  asKept('the oldest step kept', first.blocks[1].variants);
  while (ctx.App.performUndo()) { /* to the end */ }
  assert.deepEqual(counts(ctx), [0, 40]);
  asKept('all undone', words(ctx));
  await close(ctx);
});

test('a finished draft takes no step and neither Undo nor Redo', async function () {
  var ctx = await open();
  await typed(ctx, 'The boats came in early.');
  ctx.win.WriteOnFinish.mark(ctx.App.getDoc(), NOW);
  ctx.App.formatDocumentTypography();
  assert.equal(ctx.App.performUndo(), false);
  assert.equal(ctx.App.performRedo(), false);
  assert.deepEqual(counts(ctx), [1, 0]);
  await close(ctx);
});

/* Another window ------------------------------------------------------------------------------- */

function pause(ms) { return new Promise(function (r) { setTimeout(r, ms); }); }
var FOLLOWED = 700; // an idle window follows 0.4 s after the other's last save

async function twoWindows() {
  var raw = JSON.stringify({ activeDocId: 'doc-a', docs: [harbour(), morning()] });
  var data = {};
  data[appDom.KEYS.docs] = raw;
  var shared = sharedStorage({ data: data });
  var idb = memoryIdb();
  idb.data.set(appDom.KEYS.docs, raw);
  var windows = [];
  for (var i = 0; i < 2; i += 1) {
    var clock = { now: NOW + i };
    var ctx = appDom.open({
      width: 1400,
      beforeParse: function (win) {
        holdClock(win, clock);
        holdIds(win, i * 500);
        shared.install(win);
        idb.install(win);
      }
    });
    windows.push(await ready(ctx, clock));
  }
  return {
    a: windows[0],
    b: windows[1],
    close: async function () {
      for (var ctx of windows) {
        await close(ctx);
        shared.leave(ctx.win);
      }
    }
  };
}

/** As another window does it: the stored copy of the Harbour now holds other words, written first. */
function writtenElsewhere(ctx, text) {
  var stored = JSON.parse(ctx.win.localStorage.getItem(appDom.KEYS.docs));
  var doc = stored.docs.filter(function (d) { return d.id === 'doc-a'; })[0];
  doc.blocks[1].variants = [text];
  doc.updatedAt = doc.editedAt = ctx.clock.now - 1; // the earlier of the two keeps the id: this window's goes to a copy
  ctx.win.localStorage.setItem(appDom.KEYS.docs, JSON.stringify(stored));
}

test('a draft moved under open steps takes them with it, Undo and Redo both', async function () {
  var ctx = await open();
  await typed(ctx, 'First here.');
  await typed(ctx, 'Second here.');
  await typed(ctx, 'Third here.');
  ctx.App.performUndo();
  await ctx.App.saveNow();
  assert.deepEqual(counts(ctx), [2, 1]);
  ctx.App.getDoc().blocks[1].variants[0] = 'Unsaved here.';
  ctx.clock.now += 1000;
  writtenElsewhere(ctx, 'Written elsewhere.');
  await ctx.App.saveNow();
  var moved = ctx.App.getDoc().id;
  assert.notEqual(moved, 'doc-a');
  asKept('steps after the move', { undo: parsed(ctx.state.undoStack), redo: parsed(ctx.state.redoStack), shown: moved });
  ctx.App.performUndo();
  asKept('undone after the move', { words: words(ctx), shown: ctx.state.activeDocId });
  await close(ctx);
});

test('words that came from another window take this draft’s steps with them; others’ steps stay', async function () {
  var w = await twoWindows();
  w.b.App.switchDraft('doc-b');
  await typed(w.b, 'B’s own morning.');
  w.b.App.switchDraft('doc-a');
  await typed(w.b, 'B writes first.');
  await pause(FOLLOWED);
  w.a.clock.now += 9000;
  await typed(w.a, 'A writes after.');
  await pause(FOLLOWED);
  asKept('steps after words came', { undo: parsed(w.b.state.undoStack), redo: parsed(w.b.state.redoStack), words: words(w.b) });
  await w.close();
});

test('notes that came from another window leave the steps, which keep the notes', async function () {
  var w = await twoWindows();
  await typed(w.b, 'B writes first.');
  await pause(FOLLOWED);
  w.a.clock.now += 9000;
  var notes = byId(w.a, 'overflowScratchpad');
  notes.value = 'From the other window.';
  notes.dispatchEvent(new w.a.win.Event('input', { bubbles: true }));
  await w.a.App.saveNow();
  await pause(FOLLOWED);
  assert.deepEqual(counts(w.b), [1, 0]);
  asKept('steps after notes came', { undo: parsed(w.b.state.undoStack) });
  w.b.App.performUndo();
  asKept('undone, the notes that came stay', { docs: w.b.win.localStorage.getItem(appDom.KEYS.docs) });
  await w.close();
});
