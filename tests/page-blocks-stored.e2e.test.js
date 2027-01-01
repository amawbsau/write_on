'use strict';

// The page's blocks (stream #188, app-split step 6 part 28: src/page-blocks-ui.js): what a full
// draw and a redraw of one block leave on the page for many made-up drafts, the rail beside each
// paragraph, moving a block, the gutter's clicks, and what keeps its place through a redraw.
// tests/inline-render-stored.e2e.test.js holds each block's words as drawn; this holds the rest.
// Written on the code as it stood in app.js, before the move. The fixture keeps short hashes.
//
//   PIN_BLOCKS=1       rewrites the fixture, only ever on code whose behaviour is the reference
//   BLOCK_SEEDS=2000   runs that many seeds, from BLOCK_FROM when given; past the committed ones,
//                      BLOCK_OUT=<file> writes their hashes, to compare two checkouts' files
var test = require('node:test');
var assert = require('node:assert/strict');
var crypto = require('node:crypto');
var fs = require('node:fs');
var path = require('node:path');
var appDom = require('./helpers/app-dom.js');
var madeUp = require('./helpers/made-up-paragraphs.js');
var memoryIdb = require('./helpers/memory-idb.js').memoryIdb;

var NOW = 1800000000000;
var COMMITTED = 30;
var SEEDS = Number(process.env.BLOCK_SEEDS) || COMMITTED;
var FROM = Number(process.env.BLOCK_FROM) || 1;
var KEPT = path.join(__dirname, 'fixtures', 'page-blocks-stored.json');

/** The page's clock stands still and its chance starts again, so no seed depends on the ones before. */
function holdClock(win, seed) {
  if (!win.heldDate) {
    var Real = win.Date;
    win.heldDate = Real;
    win.Date = class extends Real {
      constructor(...args) {
        if (args.length) super(...args);
        else super(NOW);
      }

      static now() { return NOW; }
    };
  }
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
  var kept = {};
  var ctx = appDom.open({
    drafts: [{ id: 'doc-a', title: 'Harbour', createdAt: 1, updatedAt: 2, editedAt: 2, overflow: [], meta: {},
      blocks: [{ id: 'first', type: 'p', variants: ['The boats came in late.'], activeVariant: 0 }] }],
    width: 1400,
    beforeParse: function (win) {
      holdClock(win, 0);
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

async function close(ctx) {
  await appDom.settle(ctx); // the pause's save starts
  await ctx.app.saveToStorage(); // and with it every save before this one is done
  await appDom.closeApp(ctx.dom);
}

function inPage(ctx, value) { return ctx.win.JSON.parse(JSON.stringify(value)); }

/** An id the app made: how many it has made before depends on what ran between the seeds, so their numbers aren't held. */
var MADE_ID = new RegExp('\\b([a-z]+)_' + NOW.toString(36) + '_[0-9a-z]+', 'g');

function hash(value) { return crypto.createHash('sha256').update(JSON.stringify(value).replace(MADE_ID, '$1_')).digest('hex').slice(0, 16); }

var WORDY = 'The idea of freedom and the concept of justice shape our understanding of society, value and meaning in every approach to the problem.';

/** The seed's draft with what only a whole block shows: lists, a table, long abstract prose. */
function draft(seed) {
  var made = madeUp.made(seed);
  var r = madeUp.random(seed + 3000000);
  var blocks = made.blocks;
  blocks.forEach(function (b) {
    if ((b.type === 'ul' || b.type === 'ol') && r.chance(0.5)) b.indent = 1 + r.int(2);
    if (b.type === 'ol' && r.chance(0.2)) b.start = 3 + r.int(5);
    if (b.type === 'p' && r.chance(0.3)) b.variants[b.activeVariant] = WORDY + ' ' + b.variants[b.activeVariant];
    if (b.type === 'p' && r.chance(0.15)) b.type = r.pick(['ul', 'ol']);
  });
  if (r.chance(0.3)) {
    blocks.splice(r.int(blocks.length + 1), 0, { id: 's' + seed + '-table', type: 'table', activeVariant: 0,
      variants: ['| Boat | Tide |\n|---|--:|\n| *Gull* | low |'] });
  }
  return { blocks: blocks, meta: made.meta, finished: made.finished, spine: made.marks.spine, spellcheck: made.spellcheck };
}

/** Puts the seed's draft in place with the views it chose. */
function put(ctx, seed) {
  var made = draft(seed);
  var r = madeUp.random(seed + 5000000);
  var state = ctx.state;
  holdClock(ctx.win, seed);
  ctx.win.getSelection().removeAllRanges();
  ctx.app.modal.closePopovers();
  state.altTarget = null;
  state.multiBlockSelection = null;
  state.timelapse = null;
  var doc = ctx.App.getDoc();
  doc.title = r.pick(['Harbour', 'Untitled Draft', '', 'Gulls and tides']);
  doc.blocks = inPage(ctx, made.blocks);
  doc.meta = inPage(ctx, Object.assign({}, doc.meta, made.meta, { finished: made.finished, tags: r.chance(0.3) ? ['sea'] : [] }));
  state.settings.spellcheck = made.spellcheck;
  state.craftCadence = r.chance(0.6);
  state.craftAbstract = r.chance(0.6);
  state.activeLabLenses = inPage(ctx, r.chance(0.2) ? ['lab'] : []);
  state.activeStyleGuides = inPage(ctx, r.chance(0.2) ? ['orwell'] : []);
  state.styleReport = null;
  state.sessionTouchedBlocks = inPage(ctx, {});
  state.earState.active = r.chance(0.3);
  state.earState.docId = r.chance(0.85) ? doc.id : 'another';
  state.earState.stumbles = inPage(ctx, []);
  doc.blocks.forEach(function (b) {
    if (r.chance(0.2)) state.sessionTouchedBlocks[b.id] = true;
    if (r.chance(0.1)) state.earState.stumbles.push(inPage(ctx, { blockId: b.id, sentenceIndex: 0, text: 'x' }));
  });
  state.activeBlockId = r.chance(0.7) ? r.pick(doc.blocks).id : null;
  if (r.chance(0.2) && doc.blocks.length > 2) {
    state.multiBlockSelection = inPage(ctx, { anchorBlockId: doc.blocks[r.int(doc.blocks.length)].id, focusBlockId: doc.blocks[r.int(doc.blocks.length)].id });
  }
  if (r.chance(0.08)) state.timelapse = inPage(ctx, { docId: doc.id, shown: made.blocks.slice(0, 2 + r.int(2)), index: 0 });
  return { made: made, r: r, doc: doc };
}

function page(ctx) { return ctx.doc.getElementById('editorContainer'); }

function blockNodes(ctx) { return Array.from(ctx.doc.querySelectorAll('#editorContainer > .wo-block')); }

function blockNode(ctx, id) { return blockNodes(ctx).filter(function (n) { return n.getAttribute('data-block-id') === id; })[0]; }

/** A block's HTML without the ids made for its pieces, which count up over the whole test. */
function htmlOf(node) { return node.outerHTML.replace(/ data-[a-z]+-id="[a-z]+_[^"]*"/g, ''); }

/** The page as drawn: each block, and what a full draw sets round them. */
function drawn(ctx) {
  return [blockNodes(ctx).map(htmlOf), page(ctx).hasAttribute('inert'), ctx.doc.getElementById('docTitleInput').value, ctx.doc.title,
    ctx.state.abstractReport, ctx.state.labLensReport ? ctx.state.labLensReport.findings.length : null,
    ctx.state.styleReport ? ctx.state.styleReport.findings.length : null];
}

function pathTo(root, node) {
  var out = [];
  for (var at = node; at && at !== root; at = at.parentNode) {
    if (!at.parentNode) return 'gone';
    out.unshift(Array.prototype.indexOf.call(at.parentNode.childNodes, at));
  }
  return at ? out.join('.') : 'elsewhere';
}

/** What a person would see keep its place, or lose it: focus, caret, open popovers, selections. */
function placeNow(ctx) {
  var at = ctx.doc.activeElement;
  var sel = ctx.win.getSelection();
  var open = Array.from(ctx.doc.querySelectorAll('[id$="Popover"], [id$="Menu"]')).filter(function (n) {
    return !n.classList.contains('wo-hidden');
  }).map(function (n) { return n.id; });
  var target = ctx.state.altTarget;
  return [
    at ? [at.tagName, at.getAttribute('data-block-id'), at.className] : null,
    sel.rangeCount ? [pathTo(page(ctx), sel.anchorNode), sel.anchorOffset, pathTo(page(ctx), sel.focusNode), sel.focusOffset] : [],
    open,
    target ? [target.mode, target.blockId, target.domOrder, Boolean(target.altId && ctx.doc.querySelector('[data-alt-id="' + target.altId + '"]'))] : null,
    ctx.state.multiBlockSelection,
    blockNodes(ctx).map(function (n) { return [n.classList.contains('is-multi-selected'), n.classList.contains('is-caret')].join(); }),
    ctx.state.activeBlockId
  ];
}

function said(run) {
  try {
    return run();
  } catch (e) {
    return 'threw ' + e.name;
  }
}

function fire(ctx, node, type, more, Kind) {
  var ev = new ctx.win[Kind || 'MouseEvent'](type, Object.assign({ bubbles: true, cancelable: true }, more));
  node.dispatchEvent(ev);
  return ev;
}

/** What is stored of the draft: order, kinds, words, and what Undo holds. */
function storedNow(ctx) {
  return [ctx.App.getDoc().blocks.map(function (b) { return [b.id, b.type, b.activeVariant, b.variants]; }), ctx.state.undoStack.length,
    ctx.state.redoStack.length, ctx.win.localStorage.getItem(appDom.KEYS.docs) ? 'kept' : 'none'];
}

function lastToast(ctx) {
  var all = ctx.doc.querySelectorAll('.wo-toast');
  return all.length ? all[all.length - 1].textContent : '';
}

/** Change a block as the app does before it draws it again. */
function change(ctx, seeded, block) {
  var r = seeded.r;
  var what = r.int(8);
  if (what === 0) block.type = r.pick(['p', 'quote', 'h2', 'code']);
  if (what === 1) block.ghosted = !block.ghosted;
  if (what === 2) block.fullwidth = !block.fullwidth;
  if (what === 3) block.variants.push('Another take of the line.');
  if (what === 4) {
    block.variants.length = 1;
    block.activeVariant = 0;
  }
  if (what === 5) block.activeVariant = r.int(block.variants.length);
  if (what === 6) ctx.state.sessionTouchedBlocks[block.id] = !ctx.state.sessionTouchedBlocks[block.id];
  if (what === 7) block.variants[block.activeVariant] = block.type === 'table' ? '| A | B |\n|---|---|\n| c | d |' : WORDY + ' Gulls waited.';
}

/** One seed: drawn, a block at a time drawn again, moved, clicked, and its place watched. */
function run(ctx, seed, reached) {
  var seeded = put(ctx, seed);
  var r = seeded.r;
  var doc = seeded.doc;
  var out = [];
  ctx.App.toggleSpineView(seeded.made.spine);
  ctx.app.renderPageBlocks();
  out.push(drawn(ctx));
  out.push(ctx.state.earState.active); // another draft's reading is stopped, and one over a snapshot
  reached.push(JSON.stringify(out[0]));

  // One block drawn again: only it changes, and the others are the very same nodes.
  for (var i = 0; i < 5; i += 1) {
    var block = r.pick(doc.blocks);
    var before = blockNodes(ctx);
    change(ctx, seeded, block);
    ctx.app.renderSingleBlock(block.id);
    var after = blockNodes(ctx);
    out.push([said(function () { return htmlOf(blockNode(ctx, block.id)); }), after.length === before.length && after.every(function (n, at) { return n === before[at]; })]);
  }
  // A block the page doesn't hold yet draws the whole page; one the draft doesn't hold draws nothing.
  var added = inPage(ctx, { id: 's' + seed + '-new', type: 'p', variants: ['A new line.'], activeVariant: 0 });
  doc.blocks.push(added);
  var held = blockNodes(ctx)[0];
  ctx.app.renderSingleBlock(added.id);
  out.push([drawn(ctx), held.isConnected]);
  held = blockNodes(ctx)[0];
  ctx.app.renderSingleBlock('nobody');
  out.push(held.isConnected);

  // What keeps its place through a redraw of one block and of all of them.
  ctx.app.renderPageBlocks();
  var editables = Array.from(page(ctx).querySelectorAll('.wo-editable'));
  if (editables.length) {
    var on = r.pick(editables);
    var id = on.getAttribute('data-block-id');
    on.focus();
    var walker = ctx.doc.createTreeWalker(on, 4);
    var text = walker.nextNode();
    if (text) ctx.win.getSelection().collapse(text, r.int(text.nodeValue.length + 1));
    if (r.chance(0.5)) {
      var kind = r.int(2);
      if (kind === 0) ctx.App.openBlockAltPopover(id, blockNode(ctx, id).querySelector('.wo-gutter-btn'));
      if (kind === 1) fire(ctx, blockNode(ctx, id).querySelector('.wo-gutter-btn'), 'click', { shiftKey: true });
    }
    // The popover over a word, aimed by an id from an earlier draw.
    var choices = blockNodes(ctx).filter(function (n) { return n.querySelector('.wo-editable [data-alt-id]'); });
    if (choices.length && r.chance(0.6)) {
      var chosen = r.pick(choices);
      id = chosen.getAttribute('data-block-id');
      ctx.state.altTarget = inPage(ctx, { mode: 'inline', blockId: id, altId: 'old', domOrder: 0 });
    }
    var other = r.pick(doc.blocks);
    ctx.app.renderSingleBlock(other.id);
    out.push([other.id === id, placeNow(ctx)]);
    ctx.app.renderSingleBlock(id);
    out.push(placeNow(ctx));
    ctx.app.renderPageBlocks();
    out.push(placeNow(ctx));
    ctx.app.modal.closePopovers();
    ctx.state.altTarget = null;
  }

  // Moving a block: by the call, by its arrows, past either end, and one the draft doesn't hold.
  ctx.state.timelapse = null;
  ctx.app.renderPageBlocks();
  for (var m = 0; m < 6; m += 1) {
    var pick = r.chance(0.1) ? 'nobody' : r.pick(doc.blocks).id;
    var delta = r.pick([-1, 1, -2, 2, 0]);
    var moved;
    var node = blockNode(ctx, pick);
    if (node && Math.abs(delta) === 1 && r.chance(0.5)) {
      fire(ctx, node.querySelectorAll('.wo-spine-move')[delta < 0 ? 0 : 1], 'click');
      moved = 'clicked';
    } else {
      moved = ctx.App.moveBlock(pick, delta);
    }
    out.push([moved, storedNow(ctx), blockNodes(ctx).map(function (n) { return n.getAttribute('data-block-id'); }), lastToast(ctx)]);
  }
  out.push(drawn(ctx));

  // The gutter: a take's dot, the handle with and without Shift, the pointer over a paragraph.
  var heard = [];
  var travelled = 0;
  function travel() { travelled += 1; }
  ctx.win.WriteOnAudio.playTick = function (at) { heard.push(at); };
  page(ctx).addEventListener('click', travel);
  for (var c = 0; c < 6; c += 1) {
    var dots = Array.from(page(ctx).querySelectorAll('.wo-para-rail-dot'));
    var handles = Array.from(page(ctx).querySelectorAll('.wo-gutter-btn'));
    if (!handles.length) break;
    if (dots.length && r.chance(0.6)) {
      var dot = r.pick(dots);
      if (r.chance(0.4)) {
        var of = dot.closest('.wo-block').getAttribute('data-block-id');
        ctx.App.openBlockAltPopover(of, dot);
        if (r.chance(0.4)) ctx.state.altTarget.mode = 'inline';
        dot = page(ctx).querySelector('.wo-block[data-block-id="' + of + '"] .wo-para-rail-dot:last-child') || dot;
      }
      fire(ctx, dot, 'click');
    } else {
      fire(ctx, r.pick(handles), 'click', { shiftKey: r.chance(0.4) });
    }
    out.push([placeNow(ctx), blockNodes(ctx).map(htmlOf), storedNow(ctx), heard.slice(), travelled]);
    ctx.app.modal.closePopovers();
    ctx.state.altTarget = null;
  }
  page(ctx).removeEventListener('click', travel);
  var over = r.pick(blockNodes(ctx));
  fire(ctx, over, 'mouseover');
  var hovered = ctx.state.hoveredPara;
  fire(ctx, over, 'mouseout', { relatedTarget: over.firstChild });
  var still = ctx.state.hoveredPara;
  fire(ctx, over, 'mouseout', { relatedTarget: null });
  out.push([hovered, still, ctx.state.hoveredPara]);

  // An Overflow card dragged onto a paragraph, named by the drag or only by what it carries.
  doc.overflow = inPage(ctx, [{ id: 'o1', text: 'Kept line.', createdAt: 1 }, { id: 'o2', text: 'Second kept.', createdAt: 2 }]);
  [['o1', ''], [null, 'o2'], [null, '']].forEach(function (card) {
    ctx.state.draggedOverflowId = card[0];
    var carried = { getData: function () { return card[1]; }, dropEffect: 'none', types: [] };
    var target = r.pick(blockNodes(ctx));
    var seen = ['dragover', 'drop'].map(function (type) {
      var ev = new ctx.win.Event(type, { bubbles: true, cancelable: true });
      Object.defineProperty(ev, 'dataTransfer', { value: carried });
      target.dispatchEvent(ev);
      return ev.defaultPrevented;
    });
    out.push([seen, carried.dropEffect, ctx.state.draggedOverflowId, storedNow(ctx), doc.overflow.map(function (o) { return o.id; })]);
  });
  reached.push(JSON.stringify(out.slice(1)));
  return out.map(hash);
}

test('the page draws, redraws and moves the made-up drafts\' blocks as it did', async function () {
  var ctx = await open();
  var got = {};
  var reached = [];
  for (var seed = FROM; seed < FROM + SEEDS; seed += 1) {
    if (seed % 40 === 0) {
      await close(ctx);
      ctx = await open();
    }
    got[seed] = run(ctx, seed, reached);
    await ctx.app.saveToStorage(); // the saves the moves set going
  }
  await close(ctx);
  // The drafts reach what they set out to.
  var all = reached.join('');
  ['wo-para-rail-dot is-active', 'wo-cadence-rail', 'wo-abstract-pill', 'is-cool', 'wo-ear-stumble-badge', 'wo-list-marker',
    'wo-table', 'is-session-touched', 'is-ghosted', 'is-fullwidth', 'data-indent', 'has-badge has-alts', 'wo-hr-line', 'wo-code',
    'Moved paragraph up', 'Moved paragraph down', 'blockMenu', 'altPopover', 'Kept line.', 'is-multi-selected', '"DIV"'].forEach(function (mark) {
    assert.ok(all.indexOf(mark) !== -1, 'nothing reached ' + mark);
  });
  if (process.env.BLOCK_OUT) fs.writeFileSync(process.env.BLOCK_OUT, JSON.stringify(got) + '\n');
  if (FROM > 1) return; // another run of seeds, compared by their files
  if (process.env.PIN_BLOCKS) {
    var keep = {};
    for (var s = 1; s <= COMMITTED; s += 1) keep[s] = got[s];
    fs.writeFileSync(KEPT, JSON.stringify(keep, null, 1) + '\n');
  }
  var kept = JSON.parse(fs.readFileSync(KEPT, 'utf8'));
  for (var c = 1; c <= COMMITTED; c += 1) {
    assert.deepEqual(got[c], kept[c], 'seed ' + c);
  }
});

test('the rhythm rail and the abstraction pill say what they did', async function () {
  var ctx = await open();
  var doc = ctx.App.getDoc();
  function block(id, type, text) { return { id: id, type: type, variants: [text], activeVariant: 0 }; }
  var long = 'Then the long one, which goes on and on past the harbour wall and the old quay and the sheds and out to where the gulls sit all afternoon waiting.';
  doc.blocks = inPage(ctx, [
    block('h', 'h1', 'Harbour notes'),
    block('a', 'p', 'It rained. It blew. It poured. We sat.'),
    block('b', 'p', 'The boats came in late today. The nets came up torn today. The men came home cold today.'),
    block('c', 'p', long),
    block('r', 'hr', ''),
    block('l', 'ol', 'A single line.'),
    block('w', 'p', WORDY)
  ]);
  ctx.state.craftCadence = true;
  ctx.state.craftAbstract = true;
  ctx.app.renderPageBlocks();
  var rails = blockNodes(ctx).map(function (node) {
    var rail = node.querySelector('.wo-cadence-rail');
    if (!rail) return null;
    return [rail.getAttribute('aria-label'), rail.nextElementSibling && rail.nextElementSibling.className,
      Array.from(rail.children).map(function (row) {
        var bar = row.querySelector('.wo-cadence-bar');
        return bar ? [row.title, bar.className, bar.style.width, row.textContent] : [row.className, row.textContent];
      })];
  });
  ctx.state.craftCadence = false;
  ctx.app.renderPageBlocks();
  var pills = blockNodes(ctx).map(function (node) {
    var rail = node.querySelector('.wo-cadence-rail');
    return rail && [rail.getAttribute('aria-label'), rail.innerHTML];
  });
  ctx.state.craftAbstract = false;
  ctx.app.renderPageBlocks();
  assert.equal(page(ctx).querySelectorAll('.wo-cadence-rail').length, 0);
  await close(ctx);
  var got = { rails: rails, pills: pills };
  var file = path.join(__dirname, 'fixtures', 'page-blocks-rail.json');
  if (process.env.PIN_BLOCKS) fs.writeFileSync(file, JSON.stringify(got, null, 1) + '\n');
  assert.deepEqual(got, JSON.parse(fs.readFileSync(file, 'utf8')));
});
