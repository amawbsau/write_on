'use strict';

// What a paragraph is read back as (stream #188, app-split step 6 part 27: src/inline-read-ui.js): the
// Markdown of made-up paragraphs (tests/helpers/made-up-paragraphs.js) as drawn, and after the page is
// changed the way browsers change it (tests/helpers/browser-changes.js); a paragraph cut at a selection;
// what keys and typing store; and where a selection is put back. Written on the code as it stood in
// app.js, before the move. The fixture keeps a short hash of each block, by seed.
//
//   PIN_READ=1      rewrites the fixtures, only ever on code whose behaviour is the reference
//   READ_SEEDS=3000 reads that many seeds, from READ_FROM (1); READ_OUT=<file> writes their hashes, to
//                   compare two checkouts' files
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
var COMMITTED = 50;
var FROM = Number(process.env.READ_FROM) || 1;
var SEEDS = Number(process.env.READ_SEEDS) || COMMITTED;

function holdClock(win) {
  var Real = win.Date;
  win.Date = class extends Real {
    constructor(...args) {
      if (args.length) super(...args);
      else super(NOW);
    }

    static now() { return NOW; }
  };
  holdChance(win);
}

/** Made ids are the same again, from the first. */
function holdChance(win) {
  var n = 0;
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
  var kept = {};
  var ctx = appDom.open({
    drafts: [{ id: 'doc-a', title: 'Harbour', createdAt: 1, updatedAt: 2, editedAt: 2, overflow: [], meta: {},
      blocks: [{ id: 'first', type: 'p', variants: ['The boats came in late.'], activeVariant: 0 }] }],
    width: 1400,
    beforeParse: function (win) {
      holdClock(win);
      keepContext(win, kept);
      // Nothing is laid out here, and jsdom takes most of a test to work each style out.
      win.getComputedStyle = function () { return { lineHeight: '28px', getPropertyValue: function () { return ''; } }; };
      memoryIdb().install(win);
    }
  });
  ctx.app = kept.app;
  ctx.state = ctx.App.getState();
  await ctx.state.recoveryReady;
  await ctx.state.snapshotsReady;
  await appDom.settle(ctx);
  return ctx;
}

/** The page closed once nothing it set going is still to be stored. */
async function close(ctx) {
  do await appDom.settle(ctx); while (ctx.state.dirtySaveTimer);
  await appDom.settle(ctx);
  ctx.win.close();
}

/** A copy of `value` made of the page's own arrays and objects. */
function inPage(ctx, value) { return ctx.win.JSON.parse(JSON.stringify(value)); }

/** The draft made of these blocks, drawn, with nothing left over from the last one. */
function show(ctx, blocks, meta, spine) {
  var doc = ctx.App.getDoc();
  holdChance(ctx.win);
  ctx.win.getSelection().removeAllRanges();
  ctx.state.selectionState = null;
  ctx.state.liveFormatEntered = null;
  ctx.state.undoStack.length = 0;
  ctx.state.redoStack.length = 0;
  doc.blocks = inPage(ctx, blocks);
  doc.meta = inPage(ctx, Object.assign({}, doc.meta, meta));
  ctx.App.toggleSpineView(Boolean(spine));
}

function editables(ctx) { return Array.from(ctx.doc.querySelectorAll('#editorContainer .wo-editable')); }

function said(run) {
  try {
    return run();
  } catch (err) {
    return 'throws ' + err.name;
  }
}

/** The path to a node from `root`, by position, as a selection is written down. */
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
  var page = ctx.doc.getElementById('editorContainer');
  return sel.rangeCount ? [pathTo(page, sel.anchorNode), sel.anchorOffset, pathTo(page, sel.focusNode), sel.focusOffset] : [];
}

/** The paragraph read whole, as typing stores it, and read as a piece. */
function read(ctx, editable) {
  return [said(function () { return ctx.app.serializeEditable(editable); }), said(function () { return ctx.app.serializeDomNodes(editable); })];
}

/** The paragraph cut at a range: before, in it, after, and where the cut was moved to. */
function cut(ctx, editable, range) {
  return said(function () {
    var parts = ctx.app.splitEditable(editable, range);
    var piece = ctx.app.findAtomicTokenInEditable(range.startContainer, editable);
    return [parts.beforeMd, parts.selectedMd, parts.afterMd, pathTo(editable, parts.range.startContainer), parts.range.startOffset,
      pathTo(editable, parts.range.endContainer), parts.range.endOffset, piece ? pathTo(editable, piece) : ''];
  });
}

/** What is stored of the draft: each block's kind and words (its id is made when it is). */
function blocksNow(ctx) {
  return ctx.App.getDoc().blocks.map(function (b) { return [b.type, b.variants, b.activeVariant, b.start, b.indent, b.lang]; });
}

function select(ctx, range) {
  var sel = ctx.win.getSelection();
  sel.removeAllRanges();
  sel.addRange(range);
}

function press(key, more) {
  return function (ctx, editable) {
    editable.dispatchEvent(new ctx.win.KeyboardEvent('keydown', Object.assign({ key: key, bubbles: true, cancelable: true }, more)));
  };
}

function input(type, data) {
  return function (ctx, editable) {
    editable.dispatchEvent(new ctx.win.InputEvent('input', { bubbles: true, inputType: type, data: data }));
  };
}

function command(name) {
  return function (ctx) {
    ctx.state.selectionState = null;
    ctx.App.runCommand({ run: name });
  };
}

/** Struck, bold or italic over the selection itself, as the toolbar and the menus pass it. */
function over(ctx, editable) {
  var range = ctx.win.getSelection().getRangeAt(0);
  return { blockId: editable.getAttribute('data-block-id'), text: range.toString(), range: range.cloneRange(), editable: editable };
}

function overSelection(name) {
  return function (ctx, editable) {
    if (name === 'strike') return void ctx.app.toggleStrike(over(ctx, editable));
    ctx.state.selectionState = over(ctx, editable);
    ctx.App.runCommand({ run: name });
  };
}

var DOES = [press('Enter'), press('Enter', { shiftKey: true }), press('Enter', { shiftKey: true }), press('Backspace'), input('insertText', 'a'), input('insertText', '.'),
  input('deleteContentBackward', null), input('insertFromPaste', null), command('bold'), overSelection('bold'), overSelection('italic'), overSelection('strike'),
  overSelection('ghost'), overSelection('inlineAlt')];

function hash(value) { return crypto.createHash('sha256').update(JSON.stringify(value)).digest('hex').slice(0, 16); }

/** Compare with the fixture, or keep it (PIN_READ). `got` and the fixture are { name: [hash] }. */
function hold(file, got, words) {
  var at = path.join(__dirname, 'fixtures', file);
  if (process.env.PIN_READ) fs.writeFileSync(at, JSON.stringify(got, null, 1) + '\n');
  var kept = JSON.parse(fs.readFileSync(at, 'utf8'));
  Object.keys(kept).forEach(function (name) {
    kept[name].forEach(function (want, i) {
      assert.equal(got[name][i], want, name + ', ' + i + ' is read as ' + JSON.stringify(words[name][i]));
    });
    assert.equal(got[name].length, kept[name].length, name);
  });
}

/** The paragraph's HTML without the ids made for its pieces, which count up over the whole test. */
function htmlOf(editable) { return editable.outerHTML.replace(/ data-[a-z]+-id="[a-z]+_[^"]*"/g, ''); }

/** One seed's paragraphs read as drawn, then changed and read again, cut, and typed in. */
function readSeed(ctx, seed) {
  var made = madeUp.made(seed);
  var r = madeUp.random(seed + 7000000);
  function draw() { show(ctx, made.blocks, made.meta, made.marks.spine); }
  draw();
  var out = editables(ctx).map(function (editable) {
    editable.remove(); // jsdom compares two places by walking the whole document between them
    var seen = [read(ctx, editable), cut(ctx, editable, changes.range(r, editable))];
    var rounds = 1 + r.int(3);
    for (var i = 0; i < rounds; i += 1) {
      var n = 1 + r.int(5);
      for (var c = 0; c < n; c += 1) changes.change(r, editable);
      seen.push(htmlOf(editable), read(ctx, editable), cut(ctx, editable, changes.range(r, editable)));
    }
    return seen;
  });
  // A key, typing or a format on paragraphs left as changed: what is stored, and where the caret goes.
  for (var t = 0; t < 4; t += 1) {
    if (t % 2 === 0) draw();
    var on = editables(ctx);
    if (!on.length) break;
    var editable = r.pick(on);
    if (r.chance(0.6)) changes.change(r, editable);
    select(ctx, changes.range(r, editable));
    var act = r.int(DOES.length);
    var threw = said(function () { DOES[act](ctx, editable); return ''; });
    out.push([act, threw, blocksNow(ctx), selection(ctx)]);
  }
  ctx.win.getSelection().removeAllRanges(); // else jsdom reads a long paragraph's selection over and over
  return out;
}

test('made-up paragraphs are read back, cut and stored as they were, however the browser changed them', async function () {
  var ctx = await open();
  var got = {};
  var words = {};
  var all = '';
  for (var seed = FROM; seed < FROM + SEEDS; seed += 1) {
    if ((seed - FROM) % 10 === 9) ctx = await afresh(ctx);
    var seen = readSeed(ctx, seed);
    got[seed] = seen.map(hash);
    if (seed <= COMMITTED) {
      words[seed] = seen;
      all += JSON.stringify(seen);
    }
  }
  await close(ctx);
  if (process.env.READ_OUT) return void fs.writeFileSync(process.env.READ_OUT, JSON.stringify(got) + '\n');

  // The changes reach what they set out to: each of these was read back from somewhere.
  ['wo-alt', 'wo-ghost', 'wo-note', 'wo-cite', 'wo-math', 'wo-inline-image', 'wo-esc', 'wo-newthought', 'wo-br', 'wo-code', 'data-quote-close', '<div>', '<p>',
    '<br>', '<strike>', 'MsoNormal', '<b></b>', '<strong></strong>', '\u200B', '&nbsp;', 'https://example.com/pasted'].forEach(function (mark) {
    assert.ok(all.indexOf(mark) !== -1, 'nothing read had ' + mark);
  });
  hold('inline-read-stored.json', got, words);
});

var SAMPLES = {
  prose: ['p', 'A **boat *in* it**,\\\nand {now || >late} {~~*far*~~}~~ off~~.'],
  pieces: ['p', '{~~No~~} `x*` $x^2$ [a *b*](https://example.com/x)^[Aside.] \\*![Cap](a.png)[@smith2000]'],
  quote: ['quote', '“[New]{.newthought} ***gulls*** sat”.']
};

/** Every place in the paragraph a selection's end can be; of an equation's hundred spans, its own and the first's. */
function places(editable) {
  var out = [];
  (function walk(node) {
    var most = node.nodeType === 3 ? node.nodeValue.length : node.childNodes.length;
    for (var i = 0; i <= most; i += 1) out.push([node, i]);
    Array.from(node.childNodes).slice(0, /katex/.test(node.className) ? 0 : undefined).forEach(walk);
  })(editable);
  return out;
}

/** The sample drawn afresh with the selection from its place `a` to its place `b`; null when `b` comes first. */
function placed(ctx, name, a, b) {
  show(ctx, [{ id: 'sample', type: SAMPLES[name][0], variants: [SAMPLES[name][1]], activeVariant: 0 }], madeUp.made(1).meta);
  var editable = editables(ctx)[0];
  var at = places(editable);
  var range = ctx.doc.createRange();
  range.setStart(at[a][0], at[a][1]);
  if (range.comparePoint(at[b][0], at[b][1]) < 0) return null;
  range.setEnd(at[b][0], at[b][1]);
  select(ctx, range);
  return { editable: editable, range: range };
}

/**
 * Bold or strikethrough over the letters after place `i`, and at every sixth bold on the word at it and
 * Shift+Enter: the selection is measured before the paragraph is drawn again, and put back after.
 */
function actAt(ctx, name, i, last, kept) {
  var acts = [i % 2 ? [overSelection('bold'), Math.min(i + 4, last)] : [overSelection('strike'), Math.min(i + 7, last)]];
  if (i % 6 === 0) acts.push([command('bold'), i], [press('Enter', { shiftKey: true }), i]);
  acts.forEach(function (one, k) {
    var there = placed(ctx, name, i, one[1]);
    if (!there) return;
    one[0](ctx, there.editable);
    kept.push([i, k, blocksNow(ctx), selection(ctx)]);
  });
}

/** The page let go and opened again: jsdom keeps every range made until then. */
async function afresh(ctx) {
  await close(ctx);
  return open();
}

test('a paragraph is cut at every place, and a selection put back where it was', async function () {
  var ctx = await open();
  var got = {};
  var words = {};
  for (var name of Object.keys(SAMPLES)) {
    if (name !== 'prose') ctx = await afresh(ctx);
    placed(ctx, name, 0, 0);
    var editable = editables(ctx)[0];
    editable.remove(); // as above
    var at = places(editable);
    var cuts = [];
    var kept = [];
    at.forEach(function (start, i) {
      at.forEach(function (end, j) {
        var range = ctx.doc.createRange();
        range.setStart(start[0], start[1]);
        if (range.comparePoint(end[0], end[1]) < 0) return;
        range.setEnd(end[0], end[1]);
        if (i === j || (i + j) % 9 === 0) cuts.push([i, j, cut(ctx, editable, range)]);
      });
    });
    for (var i = 0; i < at.length; i += 1) {
      if (i % 40 === 39) ctx = await afresh(ctx);
      actAt(ctx, name, i, at.length - 1, kept);
    }
    [['cut', cuts], ['kept', kept]].forEach(function (pair) {
      words[name + ' ' + pair[0]] = pair[1];
      got[name + ' ' + pair[0]] = pair[1].map(hash);
    });
  }
  await close(ctx);
  if (!process.env.READ_OUT) hold('inline-read-places.json', got, words);
});

test('a take whose options are damaged on the page is read as one with none, and other damage is said', async function () {
  var ctx = await open();
  show(ctx, [{ id: 'a', type: 'p', variants: ['Late {a || b} and {~~gone~~}.'], activeVariant: 0 }], {});
  var editable = editables(ctx)[0];
  var take = editable.querySelector('.wo-alt');
  var seen = [];
  [['data-options', '%'], ['data-options', 'x'], ['data-options', ''], ['data-active', 'x']].forEach(function (pair) {
    take.setAttribute(pair[0], pair[1]);
    seen.push(read(ctx, editable)[0]);
  });
  ['.wo-ghost', '.wo-alt'].forEach(function (name) {
    var node = editable.querySelector(name);
    Array.from(node.attributes).forEach(function (a) { if (/^data-/.test(a.name)) node.removeAttribute(a.name); });
    seen.push(read(ctx, editable)[0]);
  });
  await close(ctx);
  var file = path.join(__dirname, 'fixtures', 'inline-read-damaged.json');
  if (process.env.PIN_READ) fs.writeFileSync(file, JSON.stringify(seen, null, 1) + '\n');
  assert.deepEqual(seen, JSON.parse(fs.readFileSync(file, 'utf8')));
});
