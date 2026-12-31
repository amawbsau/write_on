'use strict';

// What the page draws for a paragraph (stream #188, app-split step 6 part 26:
// src/inline-render-ui.js): the page's HTML for many made-up drafts (tests/helpers/made-up-paragraphs.js),
// every kind of mark over them, and that drawing stores nothing. Written on the code as it stood in
// app.js, before the move. The fixture keeps a short hash of each block, by seed.
//
//   PIN_DRAWN=1      rewrites the fixture, only ever on code whose behaviour is the reference
//   DRAWN_SEEDS=3000 draws that many seeds; past the committed ones, DRAWN_OUT=<file> writes their
//                    hashes, to compare two checkouts' files
var test = require('node:test');
var assert = require('node:assert/strict');
var crypto = require('node:crypto');
var fs = require('node:fs');
var path = require('node:path');
var appDom = require('./helpers/app-dom.js');
var madeUp = require('./helpers/made-up-paragraphs.js');
var memoryIdb = require('./helpers/memory-idb.js').memoryIdb;

var NOW = 1800000000000;
var COMMITTED = 60;
var SEEDS = Number(process.env.DRAWN_SEEDS) || COMMITTED;
var KEPT = path.join(__dirname, 'fixtures', 'inline-render-stored.json');

function holdClock(win) {
  var Real = win.Date;
  win.Date = class extends Real {
    constructor(...args) {
      if (args.length) super(...args);
      else super(NOW);
    }

    static now() { return NOW; }
  };
  var n = 0;
  win.Math.random = function () {
    n += 1;
    return (n % 1000) / 1000 + 0.0001234;
  };
}

async function open() {
  var ctx = appDom.open({
    drafts: [{ id: 'doc-a', title: 'Harbour', createdAt: 1, updatedAt: 2, editedAt: 2, overflow: [], meta: {},
      blocks: [{ id: 'first', type: 'p', variants: ['The boats came in late.'], activeVariant: 0 }] }],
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
  // The reports the page marks are the made-up findings, whatever the draft says.
  ctx.findings = { lens: [], style: [] };
  var guides = ctx.win.WriteOnGuides;
  ['analyzeLabGuideLenses', 'analyzeStyleGuides'].forEach(function (name) {
    var real = guides[name];
    guides[name] = function (doc, ids) {
      var report = real(doc, ids);
      report.findings = ctx.findings[name === 'analyzeStyleGuides' ? 'style' : 'lens'];
      return report;
    };
  });
  return ctx;
}

/** A copy of `value` made of the page's own arrays and objects. */
function inPage(ctx, value) { return ctx.win.JSON.parse(JSON.stringify(value)); }

function put(ctx, seed) {
  var made = madeUp.made(seed);
  var state = ctx.state;
  var marks = made.marks;
  var doc = ctx.App.getDoc();
  doc.blocks = inPage(ctx, made.blocks);
  doc.meta = inPage(ctx, Object.assign({}, doc.meta, made.meta, { finished: made.finished }));
  state.settings.spellcheck = made.spellcheck;
  ctx.findings.lens = inPage(ctx, marks.lens || []);
  ctx.findings.style = inPage(ctx, marks.style || []);
  state.activeLabLenses = inPage(ctx, marks.lens ? ['lab'] : []);
  state.activeStyleGuides = inPage(ctx, marks.style ? ['orwell'] : []);
  state.styleReport = null;
  state.walkthroughActive = Boolean(marks.trim);
  state.walkthroughIndex = marks.walk;
  state.trimProposals = inPage(ctx, marks.trim || []);
  state.earState.active = Boolean(marks.cue);
  state.earState.docId = doc.id;
  state.earState.cues = inPage(ctx, marks.cue ? [marks.cue] : []);
  state.earState.currentIndex = 0;
  return made;
}

function stored(ctx) {
  return JSON.stringify([Object.assign({}, ctx.win.localStorage), ctx.state.docs, ctx.state.undoStack, ctx.state.redoStack]);
}

/** Each block's HTML as drawn, the whole block: gutter, marker and editable. */
function draw(ctx, spine) {
  ctx.App.toggleSpineView(spine);
  return Array.from(ctx.doc.querySelectorAll('#editorContainer > .wo-block'), function (node) { return node.outerHTML; });
}

function hash(html) { return crypto.createHash('sha256').update(html).digest('hex').slice(0, 16); }

test('the page draws each made-up paragraph as it did, and drawing stores nothing', async function () {
  var ctx = await open();
  var drawn = {};
  var html = {};
  var all = '';
  for (var seed = 1; seed <= SEEDS; seed += 1) {
    var made = put(ctx, seed);
    var before = stored(ctx);
    var blocks = draw(ctx, made.marks.spine);
    assert.equal(blocks.length, made.blocks.length, 'seed ' + seed);
    assert.equal(stored(ctx), before, 'seed ' + seed + ' stored something');
    assert.equal(ctx.state.dirtySaveTimer || null, null, 'seed ' + seed + ' set a save going');
    drawn[seed] = blocks.map(hash);
    if (seed <= COMMITTED) html[seed] = blocks;
    all += blocks.join('');
  }
  await appDom.settle(ctx);
  await appDom.closeApp(ctx.dom);

  // The drafts reach what they set out to: every kind of thing and of mark is somewhere on the page.
  ['wo-alt-dots', 'wo-alt-chord-tag', 'wo-ghost-gap', 'wo-newthought', 'wo-note-side', 'wo-note-margin', 'wo-math is-display',
    'wo-inline-image-caption', 'wo-inline-image-missing', 'class="wo-link"', 'wo-cite-item is-missing', '<code>', '<s>', 'class="wo-br"',
    'class="wo-esc"', '<strong><em>', 'data-quote-open', 'data-quote-tail', 'wo-code', 'wo-spine-lead', 'wo-lens-mark wo-lens-',
    'wo-style-mark', 'wo-trim-dim', 'wo-walk-spotlight', 'wo-ear-active', '\u200B'].forEach(function (mark) {
    assert.ok(all.indexOf(mark) !== -1, 'nothing drew ' + mark);
  });

  if (process.env.DRAWN_OUT) fs.writeFileSync(process.env.DRAWN_OUT, JSON.stringify(drawn) + '\n');
  if (process.env.PIN_DRAWN) {
    var keep = {};
    for (var s = 1; s <= COMMITTED; s += 1) keep[s] = drawn[s];
    fs.writeFileSync(KEPT, JSON.stringify(keep, null, 1) + '\n');
  }
  var kept = JSON.parse(fs.readFileSync(KEPT, 'utf8'));
  for (var c = 1; c <= COMMITTED; c += 1) {
    kept[c].forEach(function (want, i) {
      assert.equal(drawn[c][i], want, 'seed ' + c + ', block ' + i + ' is drawn as ' + html[c][i]);
    });
  }
});

/** The editable of the block with this id, with `text` put where its words end, as typing does. */
function type(ctx, id, text) {
  var editable = ctx.doc.querySelector('.wo-editable[data-block-id="' + id + '"]');
  var node = editable.lastChild;
  while (node && node.nodeType !== 3) node = node.lastChild;
  if (!node) node = editable.appendChild(ctx.doc.createTextNode(''));
  node.nodeValue += text;
  ctx.win.getSelection().collapse(node, node.nodeValue.length);
  editable.dispatchEvent(new ctx.win.InputEvent('input', { bubbles: true, inputType: 'insertText', data: text }));
  return editable;
}

test('typing in a quote and in code keeps the marks, the words and the HTML', async function () {
  var ctx = await open();
  var doc = ctx.App.getDoc();
  function block(id, type_, text) { return { id: id, type: type_, variants: [text], activeVariant: 0 }; }
  doc.blocks = inPage(ctx, [
    block('q1', 'quote', '“Gulls waited”'),
    block('q2', 'quote', '“Gulls waited”.'),
    block('q3', 'quote', 'Gulls waited'),
    block('c1', 'code', 'a = 1')
  ]);
  ctx.App.toggleSpineView(false);
  var seen = [];
  function note(id, editable) {
    var at = doc.blocks.filter(function (b) { return b.id === id; })[0];
    seen.push([id, at.variants[0], editable.outerHTML]);
  }
  note('q1', type(ctx, 'q1', '.'));
  note('q1', type(ctx, 'q1', ' '));
  note('q1', type(ctx, 'q1', 'More'));
  note('q2', type(ctx, 'q2', '!'));
  note('q3', type(ctx, 'q3', '”'));
  var quote = ctx.doc.querySelector('.wo-editable[data-block-id="q3"]');
  quote.firstChild.nodeValue = '“Gulls waited';
  note('q3', type(ctx, 'q3', '”'));
  note('c1', type(ctx, 'c1', '*b*'));
  await appDom.settle(ctx);
  await appDom.closeApp(ctx.dom);
  var got = seen.map(function (row) { return [row[0], row[1], hash(row[2])]; });
  var file = path.join(__dirname, 'fixtures', 'inline-render-typed.json');
  if (process.env.PIN_DRAWN) fs.writeFileSync(file, JSON.stringify(got, null, 1) + '\n');
  assert.deepEqual(got, JSON.parse(fs.readFileSync(file, 'utf8')), JSON.stringify(seen, null, 1));
});
