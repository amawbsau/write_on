'use strict';

// What the pins of editing's parts share (stream #188, app-split step 6; tests/selection-stored.e2e.test.js):
// a page whose clock, chance and layout stand still, a made-up draft shown afresh for each act, the caret or
// the selection put somewhere in it, a letter typed as a browser types it, and what is held of the page.
// tests/format-stored.e2e.test.js, the first of them, has its own copy of what was written there.

var crypto = require('node:crypto');
var appDom = require('./app-dom.js');
var changes = require('./browser-changes.js');
var madeUp = require('./made-up-paragraphs.js');
var memoryIdb = require('./memory-idb.js').memoryIdb;

var NOW = 1800000000000;
var LINE = 60; // each paragraph's height on the page as it is pretended to be laid out

/** The page's clock stands still, whatever day the test runs on. */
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

function holdChance(win, seed) {
  var n = seed * 131;
  win.Math.random = function () {
    n += 1;
    return (n % 1000) / 1000 + 0.0001234;
  };
}

/** The app context app.js hands its parts, taken as it is handed to one that is always there. */
function keepContext(win, kept) {
  var part;
  Object.defineProperty(win, 'WriteOnLinksUi', {
    configurable: true,
    get: function () { return part; },
    set: function (own) {
      part = { install: function (app) { kept.app = app; return own.install(app); } };
    }
  });
}

function rect(left, top, width, height) {
  return { left: left, top: top, width: width, height: height, right: left + width, bottom: top + height, x: left, y: top };
}

/** Which paragraph a node is in, counted down the page; -1 for none. */
function rowOf(node) {
  var on = (node.nodeType === 1 ? node : node.parentElement);
  var block = on && on.closest('.wo-block');
  return block ? Array.prototype.indexOf.call(block.parentNode.children, block) : -1;
}

/** jsdom lays nothing out: paragraphs one under the other, `LINE` apart, with a gap of 24 between them. */
function layOut(win) {
  win.Element.prototype.getBoundingClientRect = function () {
    var row = rowOf(this);
    return row === -1 ? rect(20, 10, 200, 30) : rect(100, 80 + row * LINE, 600, 36);
  };
  Object.defineProperty(win.HTMLElement.prototype, 'offsetWidth', { configurable: true, get: function () { return 340; } });
  Object.defineProperty(win.HTMLElement.prototype, 'offsetHeight', { configurable: true, get: function () { return 40; } });
}

/** A range's own place on the page, 7 to a letter; `on` false leaves jsdom as it is, which has none. */
function layOutRanges(win, on) {
  if (!on) return void delete win.Range.prototype.getBoundingClientRect;
  win.Range.prototype.getBoundingClientRect = function () {
    return rect(100 + this.startOffset * 7, 80 + rowOf(this.startContainer) * LINE, this.collapsed ? 0 : this.toString().length * 7, 20);
  };
}

/** One window with the app in it: { win, doc, App, Core, app (its context), state, menu }. `before`, if any, is given the window before the page is read. */
async function open(before) {
  var kept = { menu: [] };
  var ctx = appDom.open({
    drafts: [{ id: 'doc-a', title: 'Harbour', createdAt: 1, updatedAt: 2, editedAt: 2, overflow: [], meta: {},
      blocks: [{ id: 'first', type: 'p', variants: ['The boats came in late.'], activeVariant: 0 }] }],
    width: 1400,
    beforeParse: function (win) {
      holdClock(win);
      holdChance(win, 0);
      keepContext(win, kept);
      layOut(win);
      win.electronAPI = { onMenuAction: function (cb) { kept.menu.push(cb); } }; // the desktop app's menu bar
      // jsdom takes most of a test to work each style out.
      win.getComputedStyle = function () { return { lineHeight: '28px', getPropertyValue: function () { return ''; } }; };
      memoryIdb().install(win);
      if (before) before(win);
    }
  });
  ctx.app = kept.app;
  ctx.menu = kept.menu;
  ctx.state = ctx.App.getState();
  await ctx.state.recoveryReady;
  await ctx.state.snapshotsReady;
  await appDom.settle(ctx);
  ctx.meta = JSON.stringify(ctx.App.getDoc().meta);
  return ctx;
}

async function close(ctx) {
  await appDom.settle(ctx);
  await ctx.app.saveToStorage();
  ctx.win.close();
}

/** Arrays put into the page's state are made with the page's own JSON. */
function inPage(ctx, value) { return ctx.win.JSON.parse(JSON.stringify(value)); }

/** An id the app made: how many it has made before depends on what ran between the seeds, so their numbers aren't held. */
var MADE_ID = new RegExp('\\b([a-z]+)_' + NOW.toString(36) + '_[0-9a-z]+', 'g');

function scrub(value) { return JSON.stringify(value).replace(MADE_ID, '$1_'); }
function hash(value) { return crypto.createHash('sha256').update(scrub(value)).digest('hex').slice(0, 16); }

function byId(ctx, id) { return ctx.doc.getElementById(id); }
function page(ctx) { return byId(ctx, 'editorContainer'); }
function editables(ctx) { return Array.from(page(ctx).querySelectorAll('.wo-editable')); }
function blocksOn(ctx) { return Array.from(page(ctx).querySelectorAll('.wo-block')); }

/** The draft shown afresh, nothing left of the act before. `made` is { blocks, meta }. */
function show(ctx, made, seed, finished) {
  var state = ctx.state;
  var doc = ctx.App.getDoc();
  holdChance(ctx.win, seed);
  if (state.sourceMode) ctx.App.toggleSourceMode();
  ctx.win.getSelection().removeAllRanges();
  ctx.doc.activeElement.blur();
  ctx.app.modal.closePopovers();
  byId(ctx, 'selectionToolbar').classList.add('wo-hidden');
  byId(ctx, 'selectionToolbar').classList.remove('is-touch');
  byId(ctx, 'selSuggestBtn').classList.remove('wo-hidden');
  ['selectionToolbar', 'ghostPopover', 'blockMenu', 'altPopover'].forEach(function (id) { byId(ctx, id).removeAttribute('style'); });
  byId(ctx, 'toastContainer').innerHTML = '';
  Object.assign(state, { selectionState: null, multiBlockSelection: null, liveFormatEntered: null, contextTarget: null, activeBlockId: null, lastTypingUndoAt: 0,
    hoveredAlt: null, hoveredPara: null, pointerMouseIsDown: false, pointerDragAnchorBlockId: null, lastPointerType: null, blindState: null });
  state.sessionTouchedBlocks = inPage(ctx, {});
  state.startOfDayChecked = inPage(ctx, {}); // done once a window otherwise, by whichever act comes first
  ['ghostPreviewText', 'altOptionsList'].forEach(function (id) { byId(ctx, id).innerHTML = ''; });
  doc.title = 'Harbour';
  doc.updatedAt = NOW; // a step like the last one is not taken again, and when it was saved is in it
  doc.editedAt = NOW;
  doc.blocks = inPage(ctx, made.blocks);
  doc.overflow = inPage(ctx, []);
  doc.meta = inPage(ctx, Object.assign(JSON.parse(ctx.meta), made.meta, { finished: finished }));
  ctx.app.finishUi.arrived();
  ctx.app.finishUi.render(doc);
  ctx.app.renderPageBlocks();
  state.undoStack.length = 0;
  state.redoStack.length = 0;
}

/** What a browser says after the selection moves, said at once. */
function heard(ctx) { ctx.doc.dispatchEvent(new ctx.win.Event('selectionchange')); }

function select(ctx, a, b) {
  var sel = ctx.win.getSelection();
  sel.removeAllRanges();
  sel.setBaseAndExtent(a.node, a.offset, b.node, b.offset);
  heard(ctx);
}

function textsIn(root) {
  var walker = root.ownerDocument.createTreeWalker(root, 4);
  var out = [];
  while (walker.nextNode()) out.push(walker.currentNode);
  return out;
}

/** A word in the paragraph: { node, from, to }, or null. */
function wordIn(r, root) {
  var words = [];
  textsIn(root).forEach(function (node) {
    Array.from(node.nodeValue.matchAll(/[\p{L}\p{N}'\u2019-]+/gu)).forEach(function (m) { words.push({ node: node, from: m.index, to: m.index + m[0].length }); });
  });
  return words.length ? r.pick(words) : null;
}

/** In a word of `root`, by `ends(r, from, to)`; the start of an empty one. */
function atWord(ends) {
  return function (r, root) {
    var word = wordIn(r, root);
    if (!word) return [{ node: root, offset: 0 }, { node: root, offset: 0 }];
    return ends(r, word.from, word.to).map(function (offset) { return { node: word.node, offset: offset }; });
  };
}

/** Where in one paragraph (or cell) the caret or the selection is: its two ends. */
var SPOTS = {
  'in a word': atWord(function (r, from, to) {
    var at = from + r.int(to - from + 1);
    return [at, at];
  }),
  'beside a word': atWord(function (r, from, to) {
    var at = r.pick([from, to]);
    return [at, at];
  }),
  'anywhere': function (r, root) {
    var at = changes.place(r, root);
    return [at, at];
  },
  'part of a word': atWord(function (r, from, to) {
    var a = from + r.int(to - from);
    return [a, a + 1 + r.int(to - a)];
  }),
  'a word': atWord(function (r, from, to) { return [from, to]; }),
  'a word and its spaces': atWord(function (r, from, to) { return [Math.max(0, from - 1), to]; }),
  'across pieces': function (r, root) {
    var range = changes.range(r, root);
    return [{ node: range.startContainer, offset: range.startOffset }, { node: range.endContainer, offset: range.endOffset }];
  },
  'a whole paragraph': function (r, root) { return [{ node: root, offset: 0 }, { node: root, offset: root.childNodes.length }]; }
};

function pathTo(root, node) {
  var out = [];
  for (var at = node; at && at !== root; at = at.parentNode) {
    if (!at.parentNode) return 'elsewhere';
    out.unshift(Array.prototype.indexOf.call(at.parentNode.childNodes, at));
  }
  return at ? out.join('.') : 'elsewhere';
}

function selection(ctx) {
  var sel = ctx.win.getSelection();
  return sel.rangeCount ? [pathTo(page(ctx), sel.anchorNode), sel.anchorOffset, pathTo(page(ctx), sel.focusNode), sel.focusOffset] : [];
}

function stored(ctx) {
  var doc = ctx.App.getDoc();
  return [doc.blocks.map(function (b) { return [b.id, b.type, b.variants, b.activeVariant, b.start, b.indent, b.lang, b.ghosted]; }), doc.overflow, doc.title];
}

/** The paragraph's HTML without the ids made for its pieces. */
function htmlOf(node) { return node.outerHTML.replace(/ data-[a-z]+-id="[a-z]+_[^"]*"/g, ''); }

/**
 * What the browser does with a key or a letter over the selection, once the page has let it: the words go, and
 * `letter`, if any, is put in their place. `how`, if given, says { composing: true } while an IME composes, or
 * { shown }, what is put on the page for the letter (a no-break space for a space). Whether it did anything.
 */
function browserTypes(ctx, inputType, letter, how) {
  var said = { bubbles: true, inputType: inputType, data: letter || null, isComposing: Boolean(how && how.composing) };
  var sel = ctx.win.getSelection();
  if (ctx.state.sourceMode || !sel.rangeCount) return false;
  var range = sel.getRangeAt(0);
  var at = range.startContainer.nodeType === 1 ? range.startContainer : range.startContainer.parentElement;
  var into = at.closest('.wo-editable, .wo-cell');
  if (!into) return false;
  var before = new ctx.win.InputEvent('beforeinput', Object.assign({ cancelable: true }, said));
  into.dispatchEvent(before);
  if (before.defaultPrevented) return false;
  if (!into.contains(range.endContainer)) range.setEnd(into, into.childNodes.length); // it writes in one place at a time
  range.deleteContents();
  var node = range.startContainer;
  var offset = range.startOffset;
  if (how && how.shown) letter = how.shown;
  if (letter && node.nodeType === 3) {
    node.insertData(offset, letter);
    sel.collapse(node, offset + letter.length);
  } else if (letter) {
    var text = ctx.doc.createTextNode(letter);
    node.insertBefore(text, node.childNodes[offset] || null);
    sel.collapse(text, letter.length);
  }
  heard(ctx);
  into.dispatchEvent(new ctx.win.InputEvent('input', said));
  return true;
}

/** A key pressed where the focus is. Whether the page took it, so the browser does nothing. */
function press(ctx, key, how) {
  var ev = new ctx.win.KeyboardEvent('keydown', Object.assign({ key: key, bubbles: true, cancelable: true }, how));
  (ctx.doc.activeElement || ctx.doc.body).dispatchEvent(ev);
  return ev.defaultPrevented;
}

/** Runs what follows a change before the next task: the finished draft's guard, an offline suggestion. */
async function settled() { for (var i = 0; i < 12; i += 1) await null; }

module.exports = {
  NOW: NOW, SPOTS: SPOTS, blocksOn: blocksOn, browserTypes: browserTypes, byId: byId, changes: changes, close: close, editables: editables, hash: hash, heard: heard,
  htmlOf: htmlOf, layOutRanges: layOutRanges, madeUp: madeUp, open: open, page: page, pathTo: pathTo, press: press, scrub: scrub, select: select, selection: selection,
  settled: settled, show: show, stored: stored, textsIn: textsIn, wordIn: wordIn
};
