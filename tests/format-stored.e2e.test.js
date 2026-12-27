'use strict';

// What a format stores (stream #188, app-split step 6 part 29: src/format-ui.js): bold, italic,
// strikethrough, quote and each kind of block, by the keys, the toolbar and the menus, wherever the
// caret or the selection is, on made-up paragraphs (tests/helpers/made-up-paragraphs.js), some of them
// changed as browsers change them (tests/helpers/browser-changes.js). For each: what is stored, where
// the selection goes, what the toolbar shows, a letter typed next, the same command again, and Undo.
// Written on the code as it stood in app.js, before the move. The fixture keeps short hashes, by seed.
//
//   PIN_FORMAT=1       rewrites the fixture, only ever on code whose behaviour is the reference
//   FORMAT_SEEDS=2000  runs that many seeds, from FORMAT_FROM (1); FORMAT_OUT=<file> writes their hashes,
//                      the known bugs (leftOut) included, to compare two checkouts' files; FORMAT_WORDS=<file>
//                      writes what the committed seeds' acts were and gave, in words
var test = require('node:test');
var assert = require('node:assert/strict');
var crypto = require('node:crypto');
var fs = require('node:fs');
var path = require('node:path');
var appDom = require('./helpers/app-dom.js');
var changes = require('./helpers/browser-changes.js');
var madeUp = require('./helpers/made-up-paragraphs.js');
var memoryIdb = require('./helpers/memory-idb.js').memoryIdb;

var NOW = 1800000000000;
var COMMITTED = 30;
var ACTS = 14;
var FROM = Number(process.env.FORMAT_FROM) || 1;
var SEEDS = Number(process.env.FORMAT_SEEDS) || COMMITTED;
var OUT = process.env.FORMAT_OUT;
var KEPT = path.join(__dirname, 'fixtures', 'format-stored.json');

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

async function open() {
  var kept = { menu: [] };
  var ctx = appDom.open({
    drafts: [{ id: 'doc-a', title: 'Harbour', createdAt: 1, updatedAt: 2, editedAt: 2, overflow: [], meta: {},
      blocks: [{ id: 'first', type: 'p', variants: ['The boats came in late.'], activeVariant: 0 }] }],
    width: 1400,
    beforeParse: function (win) {
      holdClock(win);
      holdChance(win, 0);
      keepContext(win, kept);
      win.electronAPI = { onMenuAction: function (cb) { kept.menu.push(cb); } }; // the desktop app's menu bar
      // Nothing is laid out here, and jsdom takes most of a test to work each style out.
      win.getComputedStyle = function () { return { lineHeight: '28px', getPropertyValue: function () { return ''; } }; };
      memoryIdb().install(win);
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

function inPage(ctx, value) { return ctx.win.JSON.parse(JSON.stringify(value)); }

/** An id the app made: how many it has made before depends on what ran between the seeds, so their numbers aren't held. */
var MADE_ID = new RegExp('\\b([a-z]+)_' + NOW.toString(36) + '_[0-9a-z]+', 'g');

function scrub(value) { return JSON.stringify(value).replace(MADE_ID, '$1_'); }
function hash(value) { return crypto.createHash('sha256').update(scrub(value)).digest('hex').slice(0, 16); }

function byId(ctx, id) { return ctx.doc.getElementById(id); }
function page(ctx) { return byId(ctx, 'editorContainer'); }
function editables(ctx) { return Array.from(page(ctx).querySelectorAll('.wo-editable')); }

var PLAIN = ['The boats came in late and the gulls waited.', 'The **boats came** in *late* and ***the gulls*** waited.', '**The whole of it is bold.**',
  '*The whole of it slants.*', '***Both at once.***', '~~All of it struck.~~', '**[The harbour](https://example.com/h)**', '[The *old* quay](https://example.com/q) at **[night](https://example.com/n)**.',
  'It’s a well-known `code **span**` and $x^2$.', '**`all code`**', 'A ~~struck *and slanted*~~ line, ~~**then bold**~~.', 'One *two **three** four* five.', '', 'word',
  '2 \\* 3 and **a\\*b**.', '**The boats\\\ncame in.**', '“The gulls *sat* there.”', '**Bold.** *Slanted.*', ' **The tide** '];

/** A few of the seed's paragraphs, for one act: made-up ones, and plain ones where most writing is done. */
function draft(seed, r) {
  var made = madeUp.made(seed);
  var from = r.int(made.blocks.length);
  var blocks = made.blocks.slice(from, from + 3).filter(function (b) { return b.variants[b.activeVariant].length < 400; });
  for (var i = 0; i < 3; i += 1) {
    var type = r.pick(['p', 'p', 'p', 'quote', 'h1', 'h2', 'h3', 'ul', 'ol', 'code']);
    blocks.splice(r.int(blocks.length + 1), 0, { id: 's' + seed + '-plain' + i, type: type, variants: [r.pick(PLAIN)], activeVariant: 0 });
  }
  blocks.forEach(function (b) {
    if ((b.type === 'ul' || b.type === 'ol') && r.chance(0.4)) b.indent = 1 + r.int(2);
    if (b.type === 'ol' && r.chance(0.3)) b.start = 3 + r.int(5);
  });
  blocks.splice(r.int(blocks.length + 1), 0, { id: 's' + seed + '-table', type: 'table', activeVariant: 0,
    variants: ['| Boat | Tide |\n|---|--:|\n| *Gull* | low **water** |'] });
  return { blocks: blocks, meta: made.meta };
}

/** The draft shown afresh, nothing left of the act before. */
function show(ctx, made, seed, finished) {
  var state = ctx.state;
  var doc = ctx.App.getDoc();
  holdChance(ctx.win, seed);
  if (state.sourceMode) ctx.App.toggleSourceMode();
  ctx.win.getSelection().removeAllRanges();
  ctx.doc.activeElement.blur();
  ctx.app.modal.closePopovers();
  byId(ctx, 'selectionToolbar').classList.add('wo-hidden');
  byId(ctx, 'selSuggestBtn').classList.remove('wo-hidden');
  byId(ctx, 'toastContainer').innerHTML = '';
  state.selectionState = null;
  state.multiBlockSelection = null;
  state.liveFormatEntered = null;
  state.contextTarget = null;
  state.activeBlockId = null;
  state.lastTypingUndoAt = 0;
  state.sessionTouchedBlocks = inPage(ctx, {});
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
    var re = /[\p{L}\p{N}'\u2019-]+/gu;
    for (var m = re.exec(node.nodeValue); m; m = re.exec(node.nodeValue)) words.push({ node: node, from: m.index, to: m.index + m[0].length });
  });
  return words.length ? r.pick(words) : null;
}

function wholeOf(root) { return [{ node: root, offset: 0 }, { node: root, offset: root.childNodes.length }]; }

/** In a word of `root`, by `ends(from, to)`; the start of an empty one. */
function atWord(ends) {
  return function (r, root) {
    var word = wordIn(r, root);
    if (!word) return [{ node: root, offset: 0 }, { node: root, offset: 0 }];
    return ends(r, word.from, word.to).map(function (offset) { return { node: word.node, offset: offset }; });
  };
}

/** Where in one paragraph (or cell) the caret or the selection is. */
var SPOTS = {
  'in a word': atWord(function (r, from, to) {
    var at = from + r.int(to - from + 1);
    return [at, at];
  }),
  'beside a word': atWord(function (r, from, to) {
    var at = r.pick([from, to]);
    return [at, at];
  }),
  'after a space': function (r, root) {
    var spaces = [];
    textsIn(root).forEach(function (node) {
      for (var i = 1; i < node.nodeValue.length; i += 1) if (/\s/.test(node.nodeValue[i]) && /[\s.,]/.test(node.nodeValue[i - 1])) spaces.push({ node: node, offset: i });
      if (/\s$/.test(node.nodeValue)) spaces.push({ node: node, offset: node.nodeValue.length });
    });
    var at = spaces.length ? r.pick(spaces) : { node: root, offset: root.childNodes.length };
    return [at, at];
  },
  'anywhere': function (r, root) {
    var at = changes.place(r, root);
    return [at, at];
  },
  'part of a word': atWord(function (r, from, to) {
    var a = from + r.int(to - from);
    return [a, a + 1 + r.int(to - a)];
  }),
  'a word': atWord(function (r, from, to) { return [from, to]; }),
  'across formats': function (r, root) {
    var range = changes.range(r, root);
    return [{ node: range.startContainer, offset: range.startOffset }, { node: range.endContainer, offset: range.endOffset }];
  },
  'a whole paragraph': function (r, root) { return wholeOf(root); }
};

/** The spot in `root`, focused as a click there leaves it; backwards sometimes, as a drag to the left. */
function putIn(ctx, r, root, spot) {
  root.focus();
  var ends = SPOTS[spot](r, root);
  if (r.chance(0.2)) ends.reverse();
  select(ctx, ends[0], ends[1]);
  return root;
}

function inParagraph(spot) {
  return function (ctx, r) {
    var on = editables(ctx).filter(function (n) { return !n.classList.contains('wo-code'); });
    var plain = on.filter(function (n) { return /-plain/.test(n.getAttribute('data-block-id')); });
    var root = r.pick(plain.length && r.chance(0.5) ? plain : on);
    if (r.chance(0.25)) changes.change(r, root);
    return putIn(ctx, r, root, spot);
  };
}

/** Every place a command is given from. Each returns what has the focus. */
var PLACES = {};
Object.keys(SPOTS).forEach(function (spot) { PLACES[spot] = inParagraph(spot); });
PLACES['several paragraphs'] = function (ctx, r) {
  var ids = ctx.App.getDoc().blocks.map(function (b) { return b.id; });
  var from = r.int(ids.length);
  var to = r.chance(0.7) ? Math.min(ids.length - 1, from + 1 + r.int(2)) : r.int(ids.length);
  if (r.chance(0.3)) ctx.App.getDoc().blocks.slice(Math.min(from, to), Math.max(from, to) + 1).forEach(function (b) {
    if (b.type !== 'hr' && b.type !== 'table') b.variants[b.activeVariant] = r.pick(['**All bold.**', '***Both.***', '*All slanted.*', '**One** **two**', '']);
  });
  ctx.app.setMultiBlockSelection(ids[from], ids[to]);
  return ctx.doc.body;
};
PLACES['dragged over paragraphs'] = function (ctx, r) {
  var on = editables(ctx);
  var from = r.int(on.length - 1);
  var to = Math.min(on.length - 1, from + 1 + r.int(2));
  on[from].focus();
  select(ctx, SPOTS['in a word'](r, on[from])[0], r.chance(0.2) ? { node: on[to], offset: 0 } : SPOTS['in a word'](r, on[to])[0]);
  return on[from];
};
PLACES['in a cell'] = function (ctx, r) {
  return putIn(ctx, r, r.pick(Array.from(page(ctx).querySelectorAll('.wo-cell'))), r.pick(Object.keys(SPOTS)));
};
PLACES['in code'] = function (ctx, r) {
  var code = editables(ctx).filter(function (n) { return n.classList.contains('wo-code'); });
  return code.length ? putIn(ctx, r, r.pick(code), r.pick(Object.keys(SPOTS))) : PLACES['in a word'](ctx, r);
};
PLACES['in Source'] = function (ctx, r) {
  ctx.App.toggleSourceMode();
  var ta = byId(ctx, 'sourceTextarea');
  var text = ta.value;
  // Half of them at the marks themselves, where what is taken off is decided.
  var marks = Array.from(text.matchAll(/\*+/g), function (m) { return m.index + r.int(m[0].length + 1); });
  function place() { return marks.length && r.chance(0.6) ? r.pick(marks) : r.int(text.length + 1); }
  var a = place();
  var b = r.chance(0.3) ? a : r.chance(0.5) ? a + r.int(12) : place();
  if (r.chance(0.3)) {
    var held = r.pick(Array.from(text.matchAll(/(\*{1,3})[^*\n]+\1/g)).concat([{ index: a, 0: 'x' }]));
    a = held.index;
    b = held.index + held[0].length;
  }
  ta.focus();
  ta.setSelectionRange(Math.min(a, b, text.length), Math.min(Math.max(a, b), text.length));
  heard(ctx);
  return ta;
};
PLACES['nowhere'] = function (ctx, r) {
  if (r.chance(0.6)) ctx.state.activeBlockId = r.pick(ctx.App.getDoc().blocks).id;
  if (r.chance(0.5)) byId(ctx, 'docTitleInput').focus();
  return ctx.doc.activeElement;
};

function press(ctx, key) {
  var on = ctx.doc.activeElement || ctx.doc.body;
  on.dispatchEvent(new ctx.win.KeyboardEvent('keydown', { key: key, ctrlKey: true, bubbles: true, cancelable: true }));
}
function key(k) { return function (ctx) { press(ctx, k); }; }
function click(id) { return function (ctx) { byId(ctx, id).click(); }; }
function menuBar(action) { return function (ctx) { ctx.menu.forEach(function (cb) { cb(action); }); }; }
function registered(name) { return function (ctx) { ctx.App.runCommand({ id: 'format.' + name, run: name }); }; }

/** The browser's own Bold, from its menu or a phone's: the page is asked before anything is typed. */
function fromBrowser(type) {
  return function (ctx) {
    (ctx.doc.activeElement || ctx.doc.body).dispatchEvent(new ctx.win.InputEvent('beforeinput', { inputType: type, bubbles: true, cancelable: true }));
  };
}

function rightClick(id) {
  return function (ctx, on) {
    var sel = ctx.win.getSelection();
    var at = sel.rangeCount ? sel.getRangeAt(0).startContainer : on;
    (at.nodeType === 1 ? at : at.parentElement).dispatchEvent(new ctx.win.MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: 5, clientY: 5 }));
    byId(ctx, id).click();
  };
}

/** The paragraph's own menu: the kinds of block on it. */
function blockMenu(type) {
  return function (ctx, on) {
    var block = (on.closest && on.closest('.wo-block')) || page(ctx).querySelector('.wo-block');
    ctx.app.openBlockMenu(block.getAttribute('data-block-id'), block.querySelector('.wo-gutter-btn'));
    ctx.doc.querySelector('.js-blk-type[data-type="' + type + '"]').click();
  };
}

/** Every command, by every way it is given. */
var COMMANDS = {
  bold: { key: key('b'), toolbar: click('selBoldBtn'), 'menu bar': menuBar('format-bold'), command: registered('bold'), browser: fromBrowser('formatBold') },
  italic: { key: key('i'), toolbar: click('selItalicBtn'), 'menu bar': menuBar('format-italic'), command: registered('italic'), browser: fromBrowser('formatItalic') },
  strike: { toolbar: click('selStrikeBtn'), 'right-click': rightClick('ctxStrikeBtn') },
  quote: { key: key('\''), toolbar: click('selQuoteBtn'), command: registered('quote'), 'block menu': blockMenu('quote') },
  h1: { toolbar: click('selH1Btn'), 'block menu': blockMenu('h1') },
  h2: { toolbar: click('selH2Btn'), 'block menu': blockMenu('h2') },
  h3: { toolbar: click('selH3Btn'), 'block menu': blockMenu('h3') },
  ul: { toolbar: click('selBulletBtn'), 'block menu': blockMenu('ul') },
  ol: { toolbar: click('selNumberBtn'), 'block menu': blockMenu('ol') },
  other: { p: blockMenu('p'), h4: blockMenu('h4'), h5: blockMenu('h5'), h6: blockMenu('h6'), code: blockMenu('code') }
};
// The inline formats are where the rules are, so they come up most.
var EVERY = Object.keys(COMMANDS).reduce(function (all, name) {
  return all.concat(Object.keys(COMMANDS[name]).map(function (way) { return [name, way]; }));
}, []);
var OFTEN = ['bold', 'bold', 'bold', 'bold', 'italic', 'italic', 'italic', 'italic', 'strike', 'strike'].concat(Object.keys(COMMANDS));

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

/** What the toolbar shows, and the selection it acts on. */
function toolbar(ctx) {
  var s = ctx.state.selectionState;
  var live = ctx.state.liveFormatEntered;
  return [byId(ctx, 'selectionToolbar').classList.contains('wo-hidden'), byId(ctx, 'selSuggestBtn').classList.contains('wo-hidden'),
    s && [s.multiBlock, s.blockId, s.startBlockId, s.endBlockId, s.text, s.range ? pathTo(page(ctx), s.range.startContainer) : ''],
    live && [live.marker, pathTo(page(ctx), live.el)]];
}

function stored(ctx) {
  return ctx.App.getDoc().blocks.map(function (b) { return [b.id, b.type, b.variants, b.activeVariant, b.start, b.indent, b.lang, b.ghosted]; });
}

/** The paragraph's HTML without the ids made for its pieces. */
function htmlOf(node) { return node.outerHTML.replace(/ data-[a-z]+-id="[a-z]+_[^"]*"/g, ''); }

/** Everything held of the page now, copied: the next step changes the draft's own arrays. */
function now(ctx) {
  var ta = byId(ctx, 'sourceTextarea');
  var at = ctx.doc.activeElement;
  var before = toolbar(ctx);
  heard(ctx);
  return JSON.parse(JSON.stringify({
    stored: stored(ctx),
    selection: selection(ctx),
    toolbar: [before, toolbar(ctx)],
    chosen: ctx.state.multiBlockSelection,
    focus: at ? [at.tagName, at.id, at.getAttribute('data-block-id'), ctx.state.activeBlockId] : null,
    page: Array.from(page(ctx).querySelectorAll('.wo-editable, .wo-cell'), htmlOf),
    source: ctx.state.sourceMode ? [ta.value, ta.selectionStart, ta.selectionEnd] : null,
    undo: [ctx.state.undoStack.length, ctx.state.redoStack.length],
    said: Array.from(ctx.doc.querySelectorAll('.wo-toast'), function (n) { return n.textContent; }),
    saving: ctx.state.saveShown.state
  }));
}

/** A letter typed at the caret or over the selection, as a browser types it. */
function type(ctx) {
  var sel = ctx.win.getSelection();
  if (ctx.state.sourceMode || !sel.rangeCount) return;
  var range = sel.getRangeAt(0);
  var element = range.startContainer.nodeType === 1 ? range.startContainer : range.startContainer.parentElement;
  var into = element.closest('.wo-editable, .wo-cell');
  if (!into) return;
  var before = new ctx.win.InputEvent('beforeinput', { bubbles: true, cancelable: true, inputType: 'insertText', data: 'z' });
  into.dispatchEvent(before);
  if (before.defaultPrevented) return;
  range.deleteContents();
  var node = range.startContainer;
  var offset = range.startOffset;
  if (node.nodeType === 3) {
    node.insertData(offset, 'z');
    sel.collapse(node, offset + 1);
  } else {
    var text = ctx.doc.createTextNode('z');
    node.insertBefore(text, node.childNodes[offset] || null);
    sel.collapse(text, 1);
  }
  heard(ctx);
  into.dispatchEvent(new ctx.win.InputEvent('input', { bubbles: true, inputType: 'insertText', data: 'z' }));
}

/** Runs what follows a change before the next task: the finished draft's guard. */
async function settled() { for (var i = 0; i < 5; i += 1) await null; }

async function step(ctx, run) {
  var threw = '';
  try { run(); } catch (err) { threw = err.name; }
  await settled();
  return [threw, now(ctx)];
}

/**
 * Bugs of main's found by this pin, to be fixed in slices of their own, so not held by its fixture: over
 * several paragraphs, bold and italic lose the address of a paragraph that is only a link, take the strike
 * off one that is only struck words, and put their marks inside code and round a table's own Markdown.
 */
function leftOut(ctx, command) {
  if (command !== 'bold' && command !== 'italic') return false;
  var chosen = ctx.state.multiBlockSelection;
  if (!chosen || ctx.state.sourceMode) return false;
  var blocks = ctx.App.getDoc().blocks;
  var ends = [chosen.anchorBlockId, chosen.focusBlockId].map(function (id) { return blocks.findIndex(function (b) { return b.id === id; }); });
  return blocks.slice(Math.min(ends[0], ends[1]), Math.max(ends[0], ends[1]) + 1).some(function (b) {
    var runs = ctx.Core.parseInlineRuns(b.variants[b.activeVariant] || '');
    return b.type === 'code' || b.type === 'table' || (runs.length === 1 && Boolean(runs[0].link || runs[0].strike));
  });
}

/** One command given twice from one place, with a letter typed between or after, then undone and done again. */
async function act(ctx, r, seed, i, reached) {
  var name = r.pick(OFTEN);
  var way = r.pick(Object.keys(COMMANDS[name]));
  var first = EVERY[(seed - 1) * ACTS + i]; // each once, before chance chooses
  if (first) {
    name = first[0];
    way = first[1];
  }
  var where = r.pick(Object.keys(PLACES));
  var finished = r.chance(0.08);
  show(ctx, draft(seed, r), seed, finished);
  var on = PLACES[where](ctx, r);
  var out = [[name, way, where, finished], now(ctx)];
  var left = leftOut(ctx, name);
  var typedFirst = r.chance(0.35);
  function run() { COMMANDS[name][way](ctx, on.isConnected ? on : ctx.doc.activeElement); }
  out.push(await step(ctx, run));
  if (typedFirst) out.push(await step(ctx, function () { type(ctx); }));
  out.push(await step(ctx, run));
  if (!typedFirst) out.push(await step(ctx, function () { type(ctx); }));
  if (ctx.state.sourceMode) out.push(await step(ctx, function () { ctx.App.toggleSourceMode(); }));
  for (var u = 0; u < 3; u += 1) out.push(await step(ctx, function () { ctx.App.runCommand({ run: 'undo' }); }));
  out.push(await step(ctx, function () { ctx.App.runCommand({ run: 'redo' }); }));
  [name, name + ' by ' + way, where].concat(finished ? ['finished'] : []).forEach(function (what) { reached[what] = (reached[what] || 0) + 1; });
  return left && !OUT ? ['left out'] : out;
}

test('each format, by each way it is given and from each place, stores and shows what it did', { timeout: 30 * 60 * 1000 }, async function () {
  var ctx = await open();
  var got = {};
  var words = {};
  var reached = {};
  for (var seed = FROM; seed < FROM + SEEDS; seed += 1) {
    if ((seed - FROM) % 7 === 6) {
      await close(ctx); // jsdom keeps every range made until then
      ctx = await open();
    }
    var r = madeUp.random(seed + 11000000);
    var seen = [];
    for (var i = 0; i < ACTS; i += 1) seen.push(await act(ctx, r, seed, i, reached));
    got[seed] = seen.map(hash);
    if (seed <= COMMITTED) words[seed] = seen;
    show(ctx, draft(seed, r), seed, false);
    await ctx.app.saveToStorage();
  }
  await close(ctx);
  if (process.env.FORMAT_WORDS) fs.writeFileSync(process.env.FORMAT_WORDS, JSON.stringify(words));
  if (OUT) return void fs.writeFileSync(OUT, JSON.stringify(got) + '\n');

  // Every command by every way, and every place, comes up.
  Object.keys(COMMANDS).forEach(function (name) {
    Object.keys(COMMANDS[name]).forEach(function (way) { assert.ok(reached[name + ' by ' + way], name + ' by ' + way + ' was never given'); });
  });
  Object.keys(PLACES).concat('finished').forEach(function (where) { assert.ok(reached[where], 'nothing was done ' + where); });

  if (process.env.PIN_FORMAT) fs.writeFileSync(KEPT, JSON.stringify(got, null, 1) + '\n');
  var kept = JSON.parse(fs.readFileSync(KEPT, 'utf8'));
  Object.keys(kept).forEach(function (s) {
    kept[s].forEach(function (want, i) {
      assert.equal(got[s][i], want, 'seed ' + s + ', act ' + i + ': ' + scrub(words[s][i][0]) + ' now gives ' + scrub(words[s][i].slice(1)).slice(0, 4000));
    });
  });
});

test('a caret in a comment a browser left takes no format, and nothing is stored', async function () {
  var ctx = await open();
  show(ctx, { blocks: [{ id: 'a', type: 'p', variants: ['The boats came.'], activeVariant: 0 }], meta: {} }, 1, false);
  var on = editables(ctx)[0];
  var comment = ctx.doc.createComment('StartFragment');
  on.appendChild(comment);
  on.focus();
  ctx.win.getSelection().collapse(comment, 0);
  var before = JSON.stringify(stored(ctx));
  ctx.menu[0]('format-italic');
  assert.equal(on.querySelector('em'), null);
  assert.equal(ctx.state.liveFormatEntered, null);
  assert.equal(ctx.state.undoStack.length, 0);
  assert.equal(JSON.stringify(stored(ctx)), before);
  ctx.win.getSelection().removeAllRanges(); // before the browser says so: src/citation-ui.js throws at a caret in a comment
  await close(ctx);
});

test('a browser\'s own <b>, paragraphs already bold, words named by a menu, the menu closed and Source focused', async function () {
  var ctx = await open();
  function put(texts) {
    show(ctx, { blocks: texts.map(function (t, i) { return { id: 'b' + i, type: 'p', variants: [t], activeVariant: 0 }; }), meta: {} }, 1, false);
  }
  function words() { return Array.from(ctx.App.getDoc().blocks, function (b) { return b.variants[0]; }); }

  put(['The boats came.']); // an empty <b> a browser made goes when Bold is given in it
  var on = editables(ctx)[0];
  var made = ctx.doc.createElement('b');
  made.appendChild(ctx.doc.createTextNode('\u200B'));
  on.appendChild(made);
  on.focus();
  select(ctx, { node: made.firstChild, offset: 1 }, { node: made.firstChild, offset: 1 });
  press(ctx, 'b');
  assert.equal(on.querySelector('b, strong'), null);

  put(['**All bold.**', 'Not yet.']); // only what isn't bold is made bold, then both are taken out of it
  ctx.app.setMultiBlockSelection('b0', 'b1');
  press(ctx, 'b');
  assert.deepEqual(words(), ['**All bold.**', '**Not yet.**']);
  press(ctx, 'b');
  assert.deepEqual(words(), ['All bold.', 'Not yet.']);

  put(['The boats came.', 'The gulls waited.']); // the words the right-click menu names, not the caret's
  var other = textsIn(editables(ctx)[1])[0];
  putIn(ctx, madeUp.random(1), editables(ctx)[0], 'in a word');
  var range = ctx.doc.createRange();
  range.setStart(other, 4);
  range.setEnd(other, 9);
  ctx.app.toggleStrike({ blockId: 'b1', text: 'gulls', range: range, editable: editables(ctx)[1] });
  assert.deepEqual(words(), ['The boats came.', 'The ~~gulls~~ waited.']);

  blockMenu('h2')(ctx, editables(ctx)[0]);
  assert.equal(ctx.App.getDoc().blocks[0].type, 'h2');
  assert.ok(byId(ctx, 'blockMenu').classList.contains('wo-hidden'));

  ctx.App.toggleSourceMode();
  byId(ctx, 'sourceTextarea').blur();
  ctx.menu[0]('format-bold');
  assert.equal(ctx.doc.activeElement.id, 'sourceTextarea');
  await close(ctx);
});
