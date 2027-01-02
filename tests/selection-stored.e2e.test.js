'use strict';

// What choosing words and paragraphs does, and what is done with them (stream #188, app-split step 6 part 30:
// src/selection-ui.js), on made-up drafts: chosen with the mouse, the keys and by touch, in and across
// paragraphs, forwards and backwards, in cells, code and Source; what the toolbar shows and where it stands;
// what a take, a suggestion, a ghost, a sweep, a delete, a cut and typing over them store; the ghosted words'
// popover and the paragraph's menu; where the selection goes, and Undo. Written on the code as it stood in
// app.js, before the move. The fixture keeps short hashes, by seed.
//
//   PIN_SELECTION=1       rewrites the fixture, only ever on code whose behaviour is the reference
//   SELECTION_SEEDS=2000  runs that many seeds, from SELECTION_FROM (1); SELECTION_OUT=<file> writes their
//                         hashes, to compare two checkouts' files; SELECTION_WORDS=<file> writes what the
//                         committed seeds' acts were and gave, in words
var test = require('node:test');
var assert = require('node:assert/strict');
var fs = require('node:fs');
var path = require('node:path');
var pin = require('./helpers/editing-pin.js');
var madeUp = pin.madeUp;
var byId = pin.byId;
var editables = pin.editables;

var COMMITTED = 24;
var ACTS = 16;
var FROM = Number(process.env.SELECTION_FROM) || 1;
var SEEDS = Number(process.env.SELECTION_SEEDS) || COMMITTED;
var OUT = process.env.SELECTION_OUT;
var KEPT = path.join(__dirname, 'fixtures', 'selection-stored.json');

var PLAIN = ['The boats came in late and the gulls waited.', 'The **boats came** in *late* and ***the gulls*** waited.', 'He said {now || >later || soon} and {~~never~~} again.',
  '~~Struck~~ and {~~gone *quite* away~~}, then {~~more~~}.', 'The [old *quay*](https://example.com/q) at `night`, $x^2$.', 'Very important words are utilized here in order to begin.',
  'word', '', '“The gulls *sat* there.”', 'One\\\ntwo {~~three~~}', '{~~The whole of it is ghosted.~~}', '{one || two}', 'A {~~b~~} c', 'A note^[of the *tide*] here.',
  'The boats came in late, and all of the gulls on the quay were waiting for them there.'];

/** A few of the seed's paragraphs for one act, with plain ones and a table among them. */
function draft(seed, r) {
  var made = madeUp.made(seed);
  var from = r.int(made.blocks.length);
  var blocks = made.blocks.slice(from, from + 3).filter(function (b) { return b.variants[b.activeVariant].length < 400; });
  for (var i = 0; i < 3; i += 1) {
    var type = r.pick(['p', 'p', 'p', 'p', 'quote', 'h2', 'ul', 'ol', 'code']);
    var takes = r.chance(0.25) ? [r.pick(PLAIN), r.pick(PLAIN), 'Another.'] : [r.pick(PLAIN)];
    blocks.splice(r.int(blocks.length + 1), 0, { id: 's' + seed + '-plain' + i, type: type, variants: takes, activeVariant: r.int(takes.length) });
  }
  blocks.forEach(function (b) {
    if ((b.type === 'ul' || b.type === 'ol') && r.chance(0.4)) b.indent = 1 + r.int(2);
    if (b.type === 'ol' && r.chance(0.3)) b.start = 3 + r.int(5);
    if (r.chance(0.06)) b.ghosted = true;
  });
  if (r.chance(0.6)) blocks.splice(r.int(blocks.length + 1), 0, { id: 's' + seed + '-table', type: 'table', activeVariant: 0, variants: ['| Boat | Tide |\n|---|--:|\n| *Gull* | low **water** |'] });
  if (r.chance(0.05)) blocks = blocks.slice(0, 1);
  return { blocks: blocks, meta: made.meta };
}

/* ---- The hand: the mouse, a finger, the keys ---- */

function mouse(ctx, type, on, how) {
  var ev = new ctx.win.MouseEvent(type, Object.assign({ bubbles: true, cancelable: true, button: 0 }, how));
  on.dispatchEvent(ev);
  return ev;
}

function pointer(ctx, type, on, kind) {
  var ev = new ctx.win.Event(type, { bubbles: true, cancelable: true });
  ev.pointerType = kind;
  on.dispatchEvent(ev);
}

/** Runs `act`, and what it put off for a moment (the toolbar shown again as the mouse or a finger is lifted) after it. How long those waits were. */
function andSoon(ctx, act) {
  var real = ctx.win.setTimeout;
  var soon = [];
  ctx.win.setTimeout = function (fn, ms) {
    if (ms !== 10 && ms !== 35) return real.apply(ctx.win, arguments);
    soon.push([fn, ms]);
    return 0;
  };
  try { act(); } finally { ctx.win.setTimeout = real; }
  soon.forEach(function (one) { one[0](); });
  return soon.map(function (one) { return one[1]; });
}

function lift(ctx, on) { return andSoon(ctx, function () { mouse(ctx, 'mouseup', on); }); }

function liftFinger(ctx, on) {
  return andSoon(ctx, function () { on.dispatchEvent(new ctx.win.Event('touchend', { bubbles: true, cancelable: true })); });
}

/* ---- Where the words or the paragraphs are chosen, and how ---- */

function wordsAt(spot) {
  return function (ctx, r) {
    var on = editables(ctx).filter(function (n) { return !n.classList.contains('wo-code'); });
    if (!on.length) return;
    var plain = on.filter(function (n) { return /-plain/.test(n.getAttribute('data-block-id')); });
    var root = r.pick(plain.length && r.chance(0.6) ? plain : on);
    if (r.chance(0.12)) pin.changes.change(r, root);
    root.focus();
    var ends = pin.SPOTS[spot](r, root);
    if (r.chance(0.3)) ends.reverse(); // chosen backwards
    mouse(ctx, 'mousedown', root);
    pin.select(ctx, ends[0], ends[1]);
    lift(ctx, root);
  };
}

function caretAtEnd(ctx, on, start) {
  on.focus();
  pin.select(ctx, { node: on, offset: start ? 0 : on.childNodes.length }, { node: on, offset: start ? 0 : on.childNodes.length });
}

var WAYS = {};
Object.keys(pin.SPOTS).forEach(function (spot) { WAYS[spot] = wordsAt(spot); });

WAYS['a drag down or up the paragraphs'] = function (ctx, r) {
  var blocks = pin.blocksOn(ctx);
  var from = r.pick(blocks);
  mouse(ctx, 'mousedown', r.pick([from, from.querySelector('.wo-editable') || from]));
  for (var i = 0; i <= r.int(4); i += 1) {
    var over = r.chance(0.25) ? from : r.pick(blocks);
    var place = over.getBoundingClientRect();
    // Over it, or beside it where only the height tells which it is; or nowhere near one.
    if (r.chance(0.5)) mouse(ctx, 'mousemove', over.querySelector('.wo-editable') || over, { clientY: place.top + 5 });
    else mouse(ctx, 'mousemove', ctx.doc.body, { clientY: r.pick([place.top + 5, place.top - 9, place.bottom + 9, place.top - 11, 0, 5000]) });
  }
  if (r.chance(0.8)) lift(ctx, ctx.doc.body);
  else ctx.win.dispatchEvent(new ctx.win.Event('blur'));
  mouse(ctx, 'mousemove', r.pick(blocks), { clientY: 90 }); // the button is up: nothing more is chosen
};

WAYS['a click, then one with Shift'] = function (ctx, r) {
  var blocks = pin.blocksOn(ctx);
  var first = r.pick(blocks);
  mouse(ctx, 'mousedown', first);
  lift(ctx, first);
  mouse(ctx, 'mousedown', r.pick(blocks), { shiftKey: true });
  if (r.chance(0.3)) mouse(ctx, 'mousedown', r.pick(blocks), { shiftKey: true });
};

WAYS['Shift and the arrows'] = function (ctx, r) {
  var on = r.pick(editables(ctx));
  var up = r.chance(0.4);
  caretAtEnd(ctx, on, up);
  for (var i = 0; i <= r.int(4); i += 1) pin.press(ctx, up === r.chance(0.8) ? 'ArrowUp' : 'ArrowDown', { shiftKey: true });
};

WAYS['a selection over paragraphs'] = function (ctx, r) {
  var on = editables(ctx);
  var from = r.int(on.length);
  var to = Math.min(on.length - 1, from + 1 + r.int(2));
  on[from].focus();
  var ends = [pin.SPOTS['in a word'](r, on[from])[0], r.chance(0.35) ? { node: on[to], offset: 0 } : pin.SPOTS['in a word'](r, on[to])[0]];
  if (r.chance(0.3)) ends.reverse();
  pin.select(ctx, ends[0], ends[1]);
  lift(ctx, on[to]);
};

WAYS['a selection past the paragraphs'] = function (ctx, r) {
  var on = r.pick(editables(ctx));
  var root = pin.page(ctx);
  var inside = pin.SPOTS['in a word'](r, on)[0];
  var row = pin.blocksOn(ctx).indexOf(on.closest('.wo-block'));
  // The page's own places between paragraphs, which are in none of them. Near ones: jsdom reads a long range slowly.
  var after = { node: root, offset: Math.min(root.childNodes.length, row + 1 + r.int(2)) };
  var before = { node: root, offset: Math.max(0, row - r.int(2)) };
  var ends = r.chance(0.6) ? [inside, after] : [before, inside];
  if (r.chance(0.3)) ends.reverse();
  pin.select(ctx, ends[0], ends[1]);
};

WAYS['several, then words of one'] = function (ctx, r) {
  WAYS['Shift and the arrows'](ctx, r);
  WAYS['a word'](ctx, r);
};

WAYS['several, then a click'] = function (ctx, r) {
  WAYS[r.pick(['Shift and the arrows', 'a click, then one with Shift'])](ctx, r);
  var page = pin.page(ctx);
  var on = r.pick([page, page.querySelector('.wo-gutter-btn'), page.querySelector('.wo-alt, .wo-ghost') || page, r.pick(pin.blocksOn(ctx))]);
  mouse(ctx, 'mousedown', on, { button: r.pick([0, 0, 0, 2]) });
};

WAYS['words by touch'] = function (ctx, r) {
  var on = r.pick(editables(ctx));
  pointer(ctx, 'pointerdown', on, r.pick(['touch', 'touch', 'touch', 'pen']));
  if (r.chance(0.6)) Object.defineProperty(ctx.win, 'visualViewport', { configurable: true, value: { width: 390, height: r.pick([200, 500]), offsetTop: r.pick([0, 120]) } });
  on.focus();
  var ends = pin.SPOTS[r.pick(['a word', 'across pieces', 'a whole paragraph'])](r, on);
  pin.select(ctx, ends[0], ends[1]);
  liftFinger(ctx, on);
};

WAYS['Format, on a phone'] = function (ctx, r) {
  if (r.chance(0.85)) {
    var on = r.pick(editables(ctx));
    on.focus();
    var at = pin.SPOTS[r.pick(['in a word', 'beside a word', 'anywhere'])](r, on);
    pin.select(ctx, at[0], at[1]);
  }
  byId(ctx, 'mobileFormatBtn').click();
};

WAYS['in a cell'] = function (ctx, r) {
  var cells = Array.from(pin.page(ctx).querySelectorAll('.wo-cell'));
  if (!cells.length) return WAYS['a word'](ctx, r);
  var on = r.pick(cells);
  on.focus();
  var ends = pin.SPOTS[r.pick(['in a word', 'a word', 'a whole paragraph'])](r, on);
  pin.select(ctx, ends[0], ends[1]);
};

WAYS['in code'] = function (ctx, r) {
  var code = editables(ctx).filter(function (n) { return n.classList.contains('wo-code'); });
  if (!code.length) return WAYS['a word'](ctx, r);
  var on = r.pick(code);
  on.focus();
  var ends = pin.SPOTS[r.pick(['in a word', 'a word', 'a whole paragraph'])](r, on);
  pin.select(ctx, ends[0], ends[1]);
};

WAYS['in Source'] = function (ctx, r) {
  if (r.chance(0.5)) WAYS[r.pick(['a word', 'Shift and the arrows'])](ctx, r);
  ctx.App.toggleSourceMode();
  var field = byId(ctx, 'sourceTextarea');
  var at = r.int(field.value.length);
  field.focus();
  field.setSelectionRange(at, Math.min(field.value.length, at + r.int(12)));
  pin.heard(ctx);
};

WAYS['nowhere'] = function (ctx, r) {
  if (r.chance(0.5)) ctx.state.activeBlockId = r.pick(ctx.App.getDoc().blocks).id;
  if (r.chance(0.3)) byId(ctx, 'docTitleInput').focus();
};

/* ---- What is done with them ---- */

function click(id) { return function (ctx) { byId(ctx, id).click(); }; }
function key(k, how) { return function (ctx) { pin.press(ctx, k, how); }; }

/** A finger on one of the toolbar's buttons: lifted on it, or beside it. */
function tap(id) {
  return function (ctx, r) {
    var button = byId(ctx, id);
    var under = r.chance(0.8) ? button.firstChild.nodeType === 1 ? button.firstChild : button : ctx.doc.body;
    var real = ctx.doc.elementFromPoint;
    ctx.doc.elementFromPoint = function () { return under; };
    var start = new ctx.win.Event('touchstart', { bubbles: true, cancelable: true });
    button.dispatchEvent(start);
    var end = new ctx.win.Event('touchend', { bubbles: true, cancelable: true });
    if (r.chance(0.8)) end.changedTouches = [{ clientX: 1, clientY: 1 }];
    andSoon(ctx, function () { button.dispatchEvent(end); });
    ctx.doc.elementFromPoint = real;
    assert.ok(start.defaultPrevented && end.defaultPrevented && mouse(ctx, 'mousedown', button).defaultPrevented, 'a press on ' + id + ' leaves the selection as it is');
  };
}

function rightClick(id) {
  return function (ctx, r) {
    var sel = ctx.win.getSelection();
    var at = sel.rangeCount ? sel.getRangeAt(0).startContainer : pin.blocksOn(ctx)[0] || pin.page(ctx);
    mouse(ctx, 'contextmenu', at.nodeType === 1 ? at : at.parentElement, { clientX: 5 + r.int(9), clientY: 5 });
    byId(ctx, id).click();
  };
}

/** Backspace, Delete: the page's, or the browser's when the page leaves it. */
function remove(k) {
  return function (ctx) {
    if (!pin.press(ctx, k)) pin.browserTypes(ctx, k === 'Delete' ? 'deleteContentForward' : 'deleteContentBackward');
  };
}

function cut(ctx) {
  var held = {};
  var ev = new ctx.win.Event('cut', { bubbles: true, cancelable: true });
  ev.clipboardData = { items: [], files: [], getData: function (t) { return held[t] || ''; }, setData: function (t, v) { held[t] = v; } };
  (ctx.doc.activeElement || ctx.doc.body).dispatchEvent(ev);
  if (!ev.defaultPrevented) pin.browserTypes(ctx, 'deleteByCut');
  ctx.held = held['text/plain'];
}

/** Ghosted words clicked, and one of their popover's buttons. */
function ghosted(id) {
  return function (ctx, r) {
    var ghosts = Array.from(pin.page(ctx).querySelectorAll('.wo-ghost'));
    if (!ghosts.length) return;
    r.pick(ghosts).click();
    ctx.between = popovers(ctx);
    if (id === 'Escape') pin.press(ctx, id);
    else if (id) byId(ctx, id).click();
  };
}

/** The paragraph's own menu, opened by its handle, and one of its items. */
function blockMenu(id) {
  return function (ctx, r) {
    var handle = r.pick(Array.from(pin.page(ctx).querySelectorAll('.wo-gutter-btn')));
    if (r.chance(0.2)) ctx.app.openBlockMenu(handle.closest('.wo-block').getAttribute('data-block-id'), null);
    else handle.click();
    ctx.between = popovers(ctx);
    if (id && !byId(ctx, id).disabled) byId(ctx, id).click();
  };
}

var ACTIONS = {
  take: { toolbar: click('selAltBtn'), tap: tap('selAltBtn'), key: key('/', { ctrlKey: true }), 'right-click': rightClick('ctxAddAltBtn') },
  suggest: { toolbar: click('selSuggestBtn'), tap: tap('selSuggestBtn'), 'right-click': rightClick('ctxSuggestBtn') },
  ghost: { toolbar: click('selGhostBtn'), tap: tap('selGhostBtn'), key: key('G', { ctrlKey: true, shiftKey: true }), 'right-click': rightClick('ctxGhostBtn') },
  sweep: { toolbar: click('selOverflowBtn'), tap: tap('selOverflowBtn'), key: key('O', { ctrlKey: true, shiftKey: true }), 'right-click': rightClick('ctxOverflowBtn') },
  remove: { Backspace: remove('Backspace'), Delete: remove('Delete') },
  cut: { key: cut, 'right-click': rightClick('ctxCutBtn') },
  type: { letter: function (ctx) { if (!pin.press(ctx, 'z')) pin.browserTypes(ctx, 'insertText', 'z'); } },
  link: { toolbar: click('selLinkBtn') },
  equation: { toolbar: click('selMathBtn') },
  more: { toolbar: click('selMoreBtn') },
  list: { toolbar: click('selBulletBtn') },
  escape: { key: key('Escape') },
  'ghosted words': { open: ghosted(''), restore: ghosted('ghostRestoreBtn'), sweep: ghosted('ghostToOverflowBtn'), remove: ghosted('ghostDeleteBtn'), close: ghosted('Escape') },
  'paragraph menu': { open: blockMenu(''), take: blockMenu('blkAddAltBtn'), flip: blockMenu('blkFlipAltBtn'), settle: blockMenu('blkSettleAltBtn'), blind: blockMenu('blkBlindAltBtn'),
    stash: blockMenu('blkStashUnusedBtn'), ghost: blockMenu('blkGhostToggleBtn'), sweep: blockMenu('blkSweepOverflowBtn'), remove: blockMenu('blkDeleteBtn') },
  nothing: { more: function () {} }
};
var EVERY = Object.keys(ACTIONS).reduce(function (all, name) {
  return all.concat(Object.keys(ACTIONS[name]).map(function (way) { return [name, way]; }));
}, []);
// What stores something comes up most.
var OFTEN = ['take', 'take', 'take', 'ghost', 'ghost', 'ghost', 'sweep', 'remove', 'remove', 'cut', 'type', 'ghosted words', 'ghosted words', 'paragraph menu', 'paragraph menu'].concat(Object.keys(ACTIONS));

/* ---- What is held of the page ---- */

function placeOf(node) { return [node.classList.contains('wo-hidden'), node.style.left, node.style.top]; }

/** The popovers a selection or a paragraph opens: which show, where, and what they say. */
function popovers(ctx) {
  var words = ctx.state.ghostTarget && ctx.doc.querySelector('.wo-ghost[data-ghost-id="' + ctx.state.ghostTarget.ghostId + '"]');
  var ghost = (words ? words.innerHTML : '').replace(/ data-[a-z]+-id="[a-z]+_[^"]*"/g, '');
  var menu = Array.from(byId(ctx, 'blockMenu').querySelectorAll('button'), function (b) { return [b.id, b.disabled, b.textContent, b.classList.contains('is-current')]; });
  var open = ['altPopover', 'linkPopover', 'mathPopover', 'contextMenu', 'blindSettleModal'].filter(function (id) { return !byId(ctx, id).closest('.wo-hidden'); });
  var target = ctx.state.altTarget;
  function said(id, what) { return byId(ctx, id).classList.contains('wo-hidden') ? null : what; } // hidden, it says what an act before left
  return [placeOf(byId(ctx, 'ghostPopover')), said('ghostPopover', ghost), Boolean(ctx.state.ghostTarget), placeOf(byId(ctx, 'blockMenu')), said('blockMenu', menu), ctx.state.blockMenuId, open,
    target && [target.mode, target.blockId], Array.from(byId(ctx, 'altOptionsList').querySelectorAll('textarea'), function (t) { return t.value; })];
}

function toolbar(ctx) {
  var bar = byId(ctx, 'selectionToolbar');
  var s = ctx.state.selectionState;
  return [placeOf(bar), bar.classList.contains('is-touch'), byId(ctx, 'selSuggestBtn').classList.contains('wo-hidden'),
    s && [s.multiBlock, s.blockId, s.startBlockId, s.endBlockId, s.text, s.editable ? pin.pathTo(pin.page(ctx), s.editable) : null,
      s.range ? [pin.pathTo(pin.page(ctx), s.range.startContainer), s.range.startOffset, pin.pathTo(pin.page(ctx), s.range.endContainer), s.range.endOffset] : null]];
}

/** Everything held of the page now, copied: the next step changes the draft's own arrays. */
function now(ctx) {
  var field = byId(ctx, 'sourceTextarea');
  var at = ctx.doc.activeElement;
  var before = toolbar(ctx);
  pin.heard(ctx);
  var meta = ctx.App.getDoc().meta;
  var out = JSON.parse(JSON.stringify({
    stored: pin.stored(ctx),
    selection: pin.selection(ctx),
    toolbar: [before, toolbar(ctx)],
    several: [ctx.state.multiBlockSelection, pin.page(ctx).querySelectorAll('.is-multi-selected').length, ctx.App.getMultiSelectedText(true), ctx.App.getMultiSelectedText(false)],
    chosen: Array.from(pin.page(ctx).querySelectorAll('.is-multi-selected'), function (n) { return n.getAttribute('data-block-id'); }),
    popovers: [ctx.between || null, popovers(ctx)],
    focus: at ? [at.tagName, at.id, at.getAttribute('data-block-id'), ctx.state.activeBlockId, ctx.state.pointerMouseIsDown, ctx.state.pointerDragAnchorBlockId] : null,
    page: Array.from(pin.page(ctx).querySelectorAll('.wo-block'), function (n) { return [n.className, Array.from(n.querySelectorAll('.wo-editable, .wo-cell'), pin.htmlOf)]; }),
    source: ctx.state.sourceMode ? [field.value, field.selectionStart, field.selectionEnd] : null,
    undo: [ctx.state.undoStack.length, ctx.state.redoStack.length],
    said: Array.from(ctx.doc.querySelectorAll('.wo-toast'), function (n) { return n.textContent; }),
    kept: [meta.historySnapshots.map(function (s) { return s.label; }), meta.sessionStats, Object.keys(ctx.state.sessionTouchedBlocks), ctx.swept, ctx.held],
    saving: ctx.state.saveShown.state
  }));
  ctx.between = null;
  return out;
}

async function step(ctx, run) {
  var threw = '';
  try { run(); } catch (err) {
    if (err.code === 'ERR_ASSERTION') throw err;
    threw = err.name;
  }
  await pin.settled();
  return [threw, now(ctx)];
}

/** Words or paragraphs chosen one way, one thing done with them, another, then undone and done again. */
async function act(ctx, r, seed, i, reached) {
  var name = r.pick(OFTEN);
  var way = r.pick(Object.keys(ACTIONS[name]));
  var first = EVERY[(seed - 1) * ACTS + i]; // each once, before chance chooses
  if (first) {
    name = first[0];
    way = first[1];
  }
  // Words of one paragraph are what a take and a ghost are made of.
  var how = r.pick(Object.keys(/^(take|suggest|ghost)$/.test(name) && r.chance(0.5) ? pin.SPOTS : WAYS));
  var finished = r.chance(0.08);
  pin.show(ctx, draft(seed, r), seed, finished);
  pin.layOutRanges(ctx.win, r.chance(0.8));
  delete ctx.win.visualViewport;
  ctx.swept = 0;
  ctx.held = '';
  var out = [[name, way, how, finished]];
  out.push(await step(ctx, function () { WAYS[how](ctx, r); }));
  out.push(await step(ctx, function () { ACTIONS[name][way](ctx, r); }));
  var next = r.pick([['type', 'letter'], ['type', 'letter'], ['escape', 'key'], [name, way], ['ghost', 'key'], ['take', 'key']]);
  out.push(next.concat(await step(ctx, function () { ACTIONS[next[0]][next[1]](ctx, r); })));
  if (byId(ctx, 'blindSettleModal').classList.contains('wo-hidden') === false) out.push(await step(ctx, function () { pin.press(ctx, 'Escape'); }));
  if (ctx.state.sourceMode) out.push(await step(ctx, function () { ctx.App.toggleSourceMode(); }));
  for (var u = 0; u < 3; u += 1) out.push(await step(ctx, function () { ctx.App.runCommand({ run: 'undo' }); }));
  out.push(await step(ctx, function () { ctx.App.runCommand({ run: 'redo' }); }));
  var did = JSON.stringify(out[2][1].stored) !== JSON.stringify(out[1][1].stored);
  [name + ' by ' + way, how].concat(finished ? ['finished'] : []).forEach(function (what) {
    reached[what] = reached[what] || [0, 0];
    reached[what][0] += 1;
    if (did) reached[what][1] += 1;
  });
  return out;
}

async function open() {
  var ctx = await pin.open();
  ctx.win.WriteOnAudio.playSweep = function () { ctx.swept += 1; };
  return ctx;
}

test('words and paragraphs chosen each way, and what is done with them, store and show what they did', { timeout: 60 * 60 * 1000 }, async function () {
  var ctx = await open();
  var got = {};
  var words = {};
  var reached = {};
  for (var seed = FROM; seed < FROM + SEEDS; seed += 1) {
    if ((seed - FROM) % 5 === 4) {
      await pin.close(ctx); // jsdom keeps every range made until then
      ctx = await open();
    }
    var r = madeUp.random(seed + 17000000);
    var seen = [];
    for (var i = 0; i < ACTS; i += 1) seen.push(await act(ctx, r, seed, i, reached));
    got[seed] = seen.map(pin.hash);
    if (seed <= COMMITTED) words[seed] = seen;
    pin.show(ctx, draft(seed, r), seed, false);
    await ctx.app.saveToStorage();
  }
  await pin.close(ctx);
  if (process.env.SELECTION_WORDS) fs.writeFileSync(process.env.SELECTION_WORDS, JSON.stringify({ reached: reached, words: words }));
  if (OUT) return void fs.writeFileSync(OUT, JSON.stringify(got) + '\n');

  EVERY.forEach(function (one) { assert.ok(reached[one.join(' by ')], one.join(' by ') + ' was never done'); });
  Object.keys(WAYS).concat('finished').forEach(function (how) { assert.ok(reached[how], 'nothing was chosen by ' + how); });

  if (process.env.PIN_SELECTION) fs.writeFileSync(KEPT, JSON.stringify(got, null, 1) + '\n');
  var kept = JSON.parse(fs.readFileSync(KEPT, 'utf8'));
  Object.keys(kept).forEach(function (s) {
    kept[s].forEach(function (want, i) {
      assert.equal(got[s][i], want, 'seed ' + s + ', act ' + i + ': ' + pin.scrub(words[s][i][0]) + ' now gives ' + pin.scrub(words[s][i].slice(1)).slice(0, 4000));
    });
  });
});

test('a word\'s edges, a space chosen, ten words, a right press, the top of the window and a phone zoomed in, two paragraphs and •••', async function () {
  var ctx = await open();
  function put(texts) {
    pin.show(ctx, { blocks: texts.map(function (t, i) { return { id: 'b' + i, type: 'p', variants: [t], activeVariant: 0 }; }), meta: {} }, 1, false);
  }
  function choose(row, from, to) {
    var on = editables(ctx)[row];
    on.focus();
    pin.select(ctx, { node: on.firstChild, offset: from }, { node: on.firstChild, offset: to });
  }
  function words(row) { return ctx.App.getDoc().blocks[row].variants[0]; }
  function chosen() { return Array.from(pin.page(ctx).querySelectorAll('.is-multi-selected'), function (n) { return n.getAttribute('data-block-id'); }); }

  put(['The \'boats\' and the -tide- came.']); // marks at a word's ends stay out of its take
  choose(0, 7, 7);
  pin.press(ctx, '/', { ctrlKey: true });
  assert.equal(words(0), 'The \'{boats || boats}\' and the -tide- came.');
  put(['The boats came.']); // only a space chosen: the word it follows
  choose(0, 9, 10);
  pin.press(ctx, '/', { ctrlKey: true });
  assert.equal(words(0), 'The {boats || boats} came.');

  var ten = 'One two three four five six seven eight nine ten.';
  put([ten, ten.replace('ten', 'ten eleven'), ten.replace(' ten', '')]); // ten words are a paragraph's own takes, nine a take of words
  choose(0, 0, ten.length);
  byId(ctx, 'selAltBtn').click();
  assert.equal(ctx.state.altTarget.mode, 'block');
  assert.equal(words(0), ten);
  choose(2, 0, ten.length - 4);
  byId(ctx, 'selAltBtn').click();
  assert.equal(ctx.state.altTarget.mode, 'inline');

  put(['One.', 'Two.', 'Three.']);
  ctx.App.setMultiBlockSelection('b0', 'b1');
  mouse(ctx, 'mousedown', pin.blocksOn(ctx)[2], { button: 2 }); // the right button leaves them chosen, for its menu
  assert.deepEqual(chosen(), ['b0', 'b1']);
  mouse(ctx, 'mousedown', pin.blocksOn(ctx)[2]);
  assert.deepEqual(chosen(), []);
  ctx.App.setMultiBlockSelection('b0', 'b1');
  choose(2, 0, 3); // words chosen with no press, as a finger's handles do: the paragraphs are let go
  assert.deepEqual([chosen(), ctx.state.multiBlockSelection], [[], null]);
  mouse(ctx, 'mousedown', pin.blocksOn(ctx)[2]);
  pin.blocksOn(ctx)[0].getBoundingClientRect = function () { return { left: 0, top: -20, right: 9, bottom: 9, width: 9, height: 29 }; };
  mouse(ctx, 'mousemove', ctx.doc.body, { clientY: 0 }); // no height at all: some browsers' last word of a drag
  assert.deepEqual(chosen(), []);
  mouse(ctx, 'mousemove', ctx.doc.body, { clientY: 1 });
  assert.deepEqual(chosen(), ['b0', 'b1', 'b2']);

  put(['One two.', 'Three four.']); // + Take takes no words from two paragraphs
  pin.select(ctx, { node: editables(ctx)[0].firstChild, offset: 4 }, { node: editables(ctx)[1].firstChild, offset: 5 });
  assert.equal(ctx.state.selectionState.multiBlock, true);
  byId(ctx, 'selAltBtn').click();
  assert.deepEqual([words(0), words(1)], ['One two.', 'Three four.']);
  byId(ctx, 'selMoreBtn').click(); // its menu opens a little under it
  assert.equal(byId(ctx, 'contextMenu').style.top, '46px');

  put(['One.', 'Two words here.']);
  pin.layOutRanges(ctx.win, true);
  Object.defineProperty(ctx.win, 'visualViewport', { configurable: true, value: { width: 390, height: 300, offsetTop: 120 } });
  pointer(ctx, 'pointerdown', editables(ctx)[1], 'touch');
  choose(1, 0, 3);
  assert.equal(byId(ctx, 'selectionToolbar').style.top, '192px'); // above it would be over the top of what is seen
  delete ctx.win.visualViewport;
  await pin.close(ctx);
});
