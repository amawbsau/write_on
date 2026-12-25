'use strict';

// Undo and Redo take back a step and nothing the writer typed outside it (stream #188, `notes-undo`):
// scratch notes, paragraphs' notes, Overflow cards. The rule is Drafts.keptThroughUndo
// (tests/drafts.test.js); here are the fields, and the actions that change the same things themselves.
var test = require('node:test');
var assert = require('node:assert/strict');
var appDom = require('./helpers/app-dom.js');
var byId = appDom.byId;

function block(id, text) {
  return { id: id, type: 'p', ghosted: false, variants: [text], activeVariant: 0 };
}

function draft(id, meta) {
  return {
    id: id, title: id, createdAt: 1, updatedAt: 1, editedAt: 1, filePath: null,
    blocks: [block(id + '-1', 'The boats came in late.'), block(id + '-2', 'Nobody waved.')],
    overflow: [{ id: id + '-card', text: 'A gull.', createdAt: 1 }],
    meta: Object.assign({ overflowNotes: 'Ring the harbour.' }, meta)
  };
}

async function withApp(run, meta) {
  var ctx = appDom.open({ drafts: [draft('one', meta), draft('two')] });
  await appDom.settle(ctx);
  ctx.App.toggleOverflowDrawer(true);
  try {
    await run(ctx);
  } finally {
    await appDom.closeApp(ctx.dom);
  }
}

function here(value) { return JSON.parse(JSON.stringify(value)); }
function meta(ctx) { return ctx.App.getDoc().meta; }
function words(ctx) { return ctx.App.getDoc().blocks.map(function (b) { return b.variants[0]; }).join('|'); }
function cards(ctx) { return here(ctx.App.getDoc().overflow.map(function (c) { return c.text; })); }
function notes(ctx) { return here((meta(ctx).paragraphNotes || []).map(function (n) { return n.note; })); }
function sweep(ctx, i) { assert.ok(ctx.App.sweepBlockToOverflow(ctx.App.getDoc().blocks[i || 0].id)); }

function fire(ctx, node, type, value) {
  node.value = value;
  node.dispatchEvent(new ctx.win.Event(type, { bubbles: true }));
}
function scratch(ctx, text) { fire(ctx, byId(ctx, 'overflowScratchpad'), 'input', text); }
function noteOn(ctx, blockId, text) {
  fire(ctx, byId(ctx, 'outlineList').querySelector('[data-block-id="' + blockId + '"] .wo-outline-note'), 'change', text);
}
function addCard(ctx, text) {
  byId(ctx, 'overflowInput').value = text;
  byId(ctx, 'overflowAddForm').dispatchEvent(new ctx.win.Event('submit', { bubbles: true, cancelable: true }));
}
function press(ctx, scope, label) {
  Array.prototype.filter.call(byId(ctx, scope).querySelectorAll('button'), function (b) { return b.textContent === label; })[0].click();
}
function inSource(ctx, change) {
  byId(ctx, 'sourceToggleBtn').click();
  var box = byId(ctx, 'sourceTextarea');
  var text = change(box.value);
  assert.notEqual(text, box.value);
  fire(ctx, box, 'input', text);
  byId(ctx, 'sourceToggleBtn').click();
}

test('scratch notes typed after a sweep stay through its Undo, its Redo and Undo again', async function () {
  await withApp(async function (ctx) {
    sweep(ctx);
    scratch(ctx, 'Ring the harbour. T');
    scratch(ctx, 'Ring the harbour. Twice.');
    ctx.App.performUndo();
    assert.equal(words(ctx), 'The boats came in late.|Nobody waved.');
    assert.equal(meta(ctx).overflowNotes, 'Ring the harbour. Twice.');
    assert.equal(byId(ctx, 'overflowScratchpad').value, 'Ring the harbour. Twice.', 'in the field too');
    scratch(ctx, 'Ring the harbour. Twice. Now.');
    ctx.App.performRedo();
    assert.equal(words(ctx), 'Nobody waved.');
    assert.equal(meta(ctx).overflowNotes, 'Ring the harbour. Twice. Now.');
    ctx.App.performUndo();
    assert.equal(meta(ctx).overflowNotes, 'Ring the harbour. Twice. Now.');
    await appDom.settle(ctx);
    var stored = JSON.parse(ctx.win.localStorage.getItem(appDom.KEYS.docs)).docs[0];
    assert.equal(stored.meta.overflowNotes, 'Ring the harbour. Twice. Now.');
    assert.equal(JSON.stringify(stored).indexOf('"left"'), -1, 'nothing new is stored');
  });
});

test('notes typed between steps, or after an Undo, stay however far back Undo goes, and forward again', async function () {
  await withApp(async function (ctx) {
    sweep(ctx);
    scratch(ctx, 'first');
    sweep(ctx);
    scratch(ctx, 'second');
    ctx.App.performUndo();
    ctx.App.performUndo();
    assert.deepEqual([words(ctx), meta(ctx).overflowNotes], ['The boats came in late.|Nobody waved.', 'second']);
    scratch(ctx, 'third');
    ctx.App.performRedo();
    ctx.App.performRedo();
    assert.deepEqual([cards(ctx).length, meta(ctx).overflowNotes], [3, 'third']);
  });
});

test('a paragraph\'s note, typed or removed after a step, stays so through its Undo', async function () {
  await withApp(async function (ctx) {
    ctx.App.toggleOutlineDrawer(true);
    sweep(ctx);
    noteOn(ctx, 'one-2', 'Say why.');
    ctx.App.performUndo();
    assert.deepEqual(notes(ctx).sort(), ['Cut?', 'Say why.']);
    sweep(ctx);
    byId(ctx, 'outlineOrphanList').querySelector('button').click();
    ctx.App.performUndo();
    assert.deepEqual(notes(ctx), ['Say why.']);
  }, { paragraphNotes: [{ blockId: 'gone', lead: 'a paragraph gone', note: 'Cut?' }] });
});

test('Source, which changes the notes itself, is undone and redone whole; lines typed after it stay below', async function () {
  await withApp(async function (ctx) {
    function edit() { inSource(ctx, function (text) { return text.replace('Ring the harbour.', 'Write instead.').replace('Nobody waved.', 'One waved.'); }); }
    edit();
    assert.equal(meta(ctx).overflowNotes, 'Write instead.');
    ctx.App.performUndo();
    assert.deepEqual([words(ctx), meta(ctx).overflowNotes], ['The boats came in late.|Nobody waved.', 'Ring the harbour.']);
    ctx.App.performRedo();
    assert.deepEqual([words(ctx), meta(ctx).overflowNotes], ['The boats came in late.|One waved.', 'Write instead.']);
    scratch(ctx, 'Write instead.\nAsk Ada.');
    ctx.App.performUndo();
    assert.deepEqual([words(ctx), meta(ctx).overflowNotes], ['The boats came in late.|Nobody waved.', 'Ring the harbour.\n\nAsk Ada.']);
    ctx.App.performRedo();
    assert.equal(meta(ctx).overflowNotes, 'Write instead.\nAsk Ada.');
  });
});

test('notes typed, put back as they were, then changed in Source: Source is still undone whole', async function () {
  await withApp(async function (ctx) {
    var doc = ctx.App.getDoc();
    ctx.App.getState().undoStack.push({ docId: doc.id, json: JSON.stringify(doc) });
    scratch(ctx, 'typed');
    scratch(ctx, 'Ring the harbour.');
    inSource(ctx, function (text) { return text.replace('Ring the harbour.', 'Write instead.'); });
    ctx.App.performUndo();
    assert.equal(meta(ctx).overflowNotes, 'Ring the harbour.');
  });
});

test('Overflow cards written, edited, deleted or restored after a step stay so; the step\'s card goes', async function () {
  await withApp(async function (ctx) {
    sweep(ctx);
    addCard(ctx, 'A new thought.');
    ctx.doc.querySelector('#overflowList [data-overflow-id="one-card"] .wo-card-text').click();
    var editor = ctx.doc.querySelector('.wo-card-editor');
    editor.value = 'Two gulls.';
    editor.dispatchEvent(new ctx.win.FocusEvent('blur'));
    ctx.App.performUndo();
    assert.deepEqual([words(ctx), cards(ctx)], ['The boats came in late.|Nobody waved.', ['A new thought.', 'Two gulls.']]);

    sweep(ctx);
    ctx.doc.querySelector('[data-overflow-id="one-card"] .wo-card-delete').click();
    ctx.App.performUndo();
    assert.deepEqual(cards(ctx), ['A new thought.']);
    assert.equal(meta(ctx).deletedCards[0].text, 'Two gulls.', 'in Recently deleted, as before the Undo (ADR 0045)');

    sweep(ctx);
    press(ctx, 'overflowDeleted', 'Restore');
    ctx.App.performUndo();
    assert.deepEqual([cards(ctx).sort(), meta(ctx).deletedCards], [['A new thought.', 'Two gulls.'], undefined]);

    ctx.doc.querySelector('[data-overflow-id="one-card"] .wo-card-delete').click();
    sweep(ctx);
    press(ctx, 'overflowDeleted', 'Delete now');
    ctx.App.performUndo();
    assert.deepEqual([cards(ctx), meta(ctx).deletedCards], [['A new thought.'], undefined]);
  });
});

test('a card deleted after a step, and brought back by its own Undo, is there once', async function () {
  await withApp(async function (ctx) {
    sweep(ctx);
    ctx.doc.querySelector('[data-overflow-id="one-card"] .wo-card-delete').click();
    press(ctx, 'toastContainer', 'Undo');
    ctx.App.performUndo();
    assert.deepEqual([cards(ctx), meta(ctx).deletedCards], [['A gull.'], undefined]);
  });
});

test('a picture\'s width is a step of its own, and no other step\'s Undo takes it', async function () {
  await withApp(async function (ctx) {
    var made = ctx.App.insertImageDataUri('data:image/png;base64,AAAA', 'quay.png', 'A quay', 'one-1');
    function width() { return meta(ctx).images[made.id].cardWidth; }
    ctx.doc.querySelector('.wo-inline-image').click();
    ctx.doc.querySelector('.js-img-width[data-width="wide"]').click();
    sweep(ctx);
    ctx.App.performUndo();
    assert.equal(width(), 'wide');
    ctx.App.performUndo();
    assert.equal(width(), 'regular');
  });
});

test('a step of a draft not on show is undone with its notes kept, and Redo brings that step back', async function () {
  await withApp(async function (ctx) {
    sweep(ctx);
    scratch(ctx, 'typed in one');
    ctx.App.switchDraft('two');
    scratch(ctx, 'typed in two');
    ctx.App.performUndo();
    assert.deepEqual([ctx.App.getDoc().id, words(ctx), meta(ctx).overflowNotes], ['one', 'The boats came in late.|Nobody waved.', 'typed in one']);
    ctx.App.performRedo();
    assert.deepEqual([ctx.App.getDoc().id, words(ctx), meta(ctx).overflowNotes], ['one', 'Nobody waved.', 'typed in one']);
    ctx.App.switchDraft('two');
    assert.equal(meta(ctx).overflowNotes, 'typed in two');
  });
});
