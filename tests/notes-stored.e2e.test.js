'use strict';

// What side and margin notes store (stream #188, app-split step 6 part 24: src/notes-ui.js): the
// stored drafts, byte for byte, with the clock held. Written on the code as it stood in app.js,
// before the move.
var test = require('node:test');
var assert = require('node:assert/strict');
var fs = require('node:fs');
var path = require('node:path');
var appDom = require('./helpers/app-dom.js');
var byId = appDom.byId;
var memoryIdb = require('./helpers/memory-idb.js').memoryIdb;

var NOW = 1800000000000;
var KEPT = path.join(__dirname, 'fixtures', 'notes-stored.json');

/** `actual` is what was kept when this was written on the code before the move. */
function asKept(name, actual) {
  var kept = fs.existsSync(KEPT) ? JSON.parse(fs.readFileSync(KEPT, 'utf8')) : {};
  if (process.env.PIN_NOTES) {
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

function block(id, type, variants, active) { return { id: id, type: type, variants: variants, activeVariant: active || 0 }; }

function draft(words, more) {
  return {
    id: 'doc-a', title: 'Margins', createdAt: 1, updatedAt: 2, overflow: [], meta: {},
    blocks: [block('h', 'h1', ['Margins']), Object.assign(block('p', 'p', [words]), more)]
  };
}

async function open(doc) {
  var ctx = appDom.open({
    drafts: [doc],
    width: 1400,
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

function editable(ctx) { return ctx.doc.querySelectorAll('.wo-block .wo-editable')[1]; }

/** The words selected in the paragraph, or the caret after them. */
function select(ctx, words, collapseAfter) {
  var walker = ctx.doc.createTreeWalker(editable(ctx), ctx.win.NodeFilter.SHOW_TEXT);
  var node = walker.nextNode();
  while (node && node.nodeValue.indexOf(words) === -1) node = walker.nextNode();
  var at = node.nodeValue.indexOf(words);
  var range = ctx.doc.createRange();
  range.setStart(node, collapseAfter ? at + words.length : at);
  range.setEnd(node, at + words.length);
  var sel = ctx.win.getSelection();
  sel.removeAllRanges();
  sel.addRange(range);
  ctx.doc.dispatchEvent(new ctx.win.Event('selectionchange'));
}

function command(ctx, id) {
  ctx.App.runCommand(ctx.win.WriteOnCommands.COMMANDS.filter(function (c) { return c.id === id; })[0]);
}

function rightClick(ctx) {
  editable(ctx).dispatchEvent(new ctx.win.MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: 0, clientY: 0 }));
}

function fill(ctx, text, margin) {
  byId(ctx, 'noteInput').value = text;
  byId(ctx, 'noteMarginCheck').checked = margin;
  byId(ctx, 'noteApplyBtn').click();
}

test('a side note added at the caret by the command, then its words, stores these bytes', async function () {
  var ctx = await open(draft('The margin held the notes.'));
  ctx.state.activeBlockId = 'p';
  select(ctx, 'held', true);
  command(ctx, 'notes.side');
  asKept('side note added, empty', await stored(ctx));
  fill(ctx, '  Kept in\nthe [margin].  ', false);
  asKept('side note written', await stored(ctx));
  assert.equal(ctx.state.undoStack.length, 2);
  await close(ctx);
});

test('a margin note around the selection, from the right-click menu, stores these bytes', async function () {
  var ctx = await open(draft('The margin held *the notes*.'));
  select(ctx, 'the notes');
  rightClick(ctx);
  byId(ctx, 'ctxMarginNoteBtn').click();
  asKept('margin note around a selection', await stored(ctx));
  await close(ctx);
});

test('a side note from the right-click menu at the caret stores these bytes', async function () {
  var ctx = await open(draft('The margin held the notes.'));
  select(ctx, 'held ', true);
  rightClick(ctx);
  byId(ctx, 'ctxSideNoteBtn').click();
  byId(ctx, 'noteCloseBtn').click();
  asKept('side note from the menu', await stored(ctx));
  await close(ctx);
});

test('with the caret elsewhere the note goes at the paragraph’s end', async function () {
  var ctx = await open(draft('The margin held the notes.  '));
  ctx.state.activeBlockId = 'p';
  ctx.win.getSelection().removeAllRanges();
  command(ctx, 'notes.margin');
  asKept('note at the end', await stored(ctx));
  await close(ctx);
});

test('a line break before the note stays, and a space keeps the words apart', async function () {
  var ctx = await open(draft('The margin held  \nthe notes.'));
  ctx.state.activeBlockId = 'p';
  var last = editable(ctx).lastChild;
  while (last.nodeType !== 3 || last.nodeValue.indexOf('the notes') === -1) last = last.previousSibling;
  var range = ctx.doc.createRange();
  range.setStart(last, last.nodeValue.indexOf('the notes'));
  range.collapse(true);
  ctx.win.getSelection().removeAllRanges();
  ctx.win.getSelection().addRange(range);
  command(ctx, 'notes.side');
  asKept('note after a line break', await stored(ctx));
  await close(ctx);
});

test('a note goes into the take that is showing, and its edit and removal change only that take', async function () {
  var doc = draft('');
  doc.blocks[1] = block('p', 'p', ['The first take^[old].', 'The second^[one] take^[two].'], 1);
  var ctx = await open(doc);
  editable(ctx).querySelectorAll('.wo-note')[1].querySelector('.wo-note-body').click();
  assert.equal(byId(ctx, 'noteInput').value, 'two');
  fill(ctx, 'two, *again*', true);
  asKept('second note edited', await stored(ctx));
  editable(ctx).querySelectorAll('.wo-note')[0].click();
  byId(ctx, 'noteDeleteBtn').click();
  asKept('first note removed', await stored(ctx));
  command(ctx, 'edit.undo');
  asKept('removal undone', await stored(ctx));
  await close(ctx);
});

test('a note’s own words and kind, applied unchanged, still store these bytes', async function () {
  var ctx = await open(draft('Words^[first] and[second]{.marginnote}.'));
  editable(ctx).querySelectorAll('.wo-note')[0].click();
  byId(ctx, 'noteApplyBtn').click();
  asKept('applied unchanged', await stored(ctx));
  await close(ctx);
});

test('a block that takes no note, and an editor with no note, store nothing', async function () {
  var doc = draft('A paragraph.');
  doc.blocks.push(block('rule', 'hr', ['']));
  var ctx = await open(doc);
  var before = await stored(ctx);
  ctx.state.activeBlockId = 'rule';
  command(ctx, 'notes.side');
  byId(ctx, 'noteApplyBtn').click();
  byId(ctx, 'noteDeleteBtn').click();
  assert.equal(await stored(ctx), before);
  await close(ctx);
});

test('a note in an empty paragraph stores these bytes', async function () {
  var ctx = await open(draft(''));
  ctx.state.activeBlockId = 'p';
  ctx.win.getSelection().removeAllRanges();
  command(ctx, 'notes.side');
  asKept('note in an empty paragraph', await stored(ctx));
  await close(ctx);
});

test('a note or a paragraph that has gone, and no paragraph chosen, store nothing', async function () {
  var ctx = await open(draft('Words^[first].'));
  var before = await stored(ctx);
  var span = editable(ctx).querySelector('.wo-note');
  var blocks = ctx.App.getDoc().blocks;
  blocks[1].variants[0] = '';
  span.click();
  assert.equal(appDom.shown(ctx, 'notePopover'), false, 'the note has gone from the take');
  var paragraph = blocks.splice(1, 1)[0];
  span.click();
  assert.equal(appDom.shown(ctx, 'notePopover'), false, 'the paragraph has gone');
  paragraph.variants[0] = 'Words^[first].';
  blocks.push(paragraph);
  ctx.state.activeBlockId = null;
  command(ctx, 'notes.side');
  ctx.state.contextTarget = null;
  byId(ctx, 'ctxSideNoteBtn').click();
  assert.equal(await stored(ctx), before);
  assert.equal(ctx.state.undoStack.length, 0);
  await close(ctx);
});
