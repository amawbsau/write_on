'use strict';

// Where the caret goes and what goes with it (stream #188, app-split step 6 part 31: src/caret-ui.js), on made-up
// drafts laid out letter by letter (tests/helpers/letter-layout.js): Up, Down, Left and Right within a paragraph
// and across them, the column kept over a run of presses; a paragraph focused by the page; code begun, typed in
// and left; a list item in and out; typing after the draft and in a cell; focus mode's scrolling and dimming; the
// caret kept above a phone's keyboard; and a finger or a mouse as the last pointer. It holds what is stored, the
// caret, the scrolling, what the page's root says, the steps for Undo and the waits begun. Written on the code as
// it stood in app.js, before the move. The fixture keeps short hashes, by seed.
//
//   PIN_CARET=1       rewrites the fixture, only ever on code whose behaviour is the reference
//   CARET_SEEDS=200   runs that many seeds, from CARET_FROM (1); CARET_OUT=<file> writes their hashes, to compare
//                     two checkouts' files; CARET_WORDS=<file> writes what the committed seeds' acts were and gave
var test = require('node:test');
var assert = require('node:assert/strict');
var fs = require('node:fs');
var path = require('node:path');
var pin = require('./helpers/editing-pin.js');
var letters = require('./helpers/letter-layout.js');
var madeUp = pin.madeUp;
var byId = pin.byId;
var editables = pin.editables;

var COMMITTED = 16;
var ACTS = 24;
var FROM = Number(process.env.CARET_FROM) || 1;
var SEEDS = Number(process.env.CARET_SEEDS) || COMMITTED;
var OUT = process.env.CARET_OUT;
var KEPT = path.join(__dirname, 'fixtures', 'caret-stored.json');

var PLAIN = ['The boats came in late and the gulls waited.', 'The **boats came** in *late*. And ***the gulls*** waited! Did they?', 'He said {now || >later || soon} and {~~never~~} again.',
  'word', '', '', 'One\\\ntwo {~~three~~}', '{~~The whole of it is ghosted.~~}', 'A note^[of the *tide*] here.', 'Two words. “The gulls *sat* there.” Three more words here.',
  'The boats came in late, and all of the gulls on the quay were waiting for them there. They had waited since the harbour was built, and would wait again tomorrow.'];
var CODE = ['let boat = late;\nreturn boat;', 'one line', '', 'ends in one\n', 'two\n\n', '\n', 'a longer line of code than one line on the page can hold, by some way\nand another'];
var LAST = ['hr', 'table', 'code', 'figure', 'p', 'p', 'none'];

function block(id, type, text) { return { id: id, type: type, variants: [text], activeVariant: 0 }; }

/** Some of the seed's own paragraphs, with plain ones, a list, code, a rule and a table among them. */
function draft(seed, r) {
  var made = madeUp.made(seed);
  var from = r.int(made.blocks.length);
  var id = 's' + seed + '-';
  var blocks = made.blocks.slice(from, from + 2).filter(function (b) { return b.variants[b.activeVariant].length < 300; });
  function put(b) { blocks.splice(r.int(blocks.length + 1), 0, b); }
  for (var i = 0; i < 3; i += 1) put(block(id + 'plain' + i, r.pick(['p', 'p', 'p', 'quote', 'h2']), r.pick(PLAIN)));
  if (r.chance(0.7)) put(block(id + 'code', 'code', r.pick(CODE)));
  if (r.chance(0.5)) put(block(id + 'rule', 'hr', '---'));
  if (r.chance(0.5)) put(block(id + 'table', 'table', '| Boat | Tide |\n|---|--:|\n| *Gull* | low **water** |'));
  var list = r.int(blocks.length + 1);
  for (var n = r.int(4); n > 0; n -= 1) {
    var item = block(id + 'item' + n, r.pick(['ul', 'ol', 'ol']), r.pick(PLAIN));
    if (r.chance(0.5)) item.indent = 1 + r.int(3);
    if (r.chance(0.2)) item.start = 3 + r.int(5);
    blocks.splice(list, 0, item);
  }
  if (r.chance(0.2)) blocks.unshift(block(id + 'title', 'h1', 'Harbour'), block(id + 'under', 'p', r.chance(0.7) ? '' : 'Words.'));
  var last = r.pick(LAST);
  if (last === 'figure') blocks.push(block(id + 'last', 'p', 'Look: ![a boat](wo-img://here) '));
  else if (last === 'table') blocks.push(block(id + 'last', 'table', '| A | B |\n|---|---|\n| 1 | 2 |'));
  else if (last !== 'none') blocks.push(block(id + 'last', last, last === 'hr' ? '---' : r.pick(last === 'code' ? CODE : PLAIN)));
  if (r.chance(0.04)) blocks = blocks.slice(0, 1);
  return { blocks: blocks, meta: made.meta };
}

/* ---- The window: its layout, its waits, what it can mark ---- */

var WAITS_RUN = { 0: true, 350: true }; // the caret kept in view after a letter, and the page told of the pointer

/** The window's waits: those above are held till `ctx.soon()`; of the rest, only that they were asked for. */
function holdWaits(ctx) {
  var real = ctx.win.setTimeout;
  var clear = ctx.win.clearTimeout;
  var held = {};
  var next = 0;
  ctx.waits = [];
  ctx.win.setTimeout = function (fn, ms) {
    ctx.waits.push(ms);
    if (!WAITS_RUN[ms]) return real.apply(ctx.win, arguments);
    next += 1;
    held['held' + next] = fn;
    return 'held' + next;
  };
  ctx.win.clearTimeout = function (id) {
    if (held[id]) delete held[id];
    else clear.call(ctx.win, id);
  };
  ctx.soon = function () {
    var due = Object.keys(held).map(function (id) { return held[id]; });
    held = {};
    due.forEach(function (fn) { fn(); });
    return due.length;
  };
}

function viewport(win) {
  var view = new win.EventTarget();
  Object.assign(view, { width: 1400, height: 800, offsetTop: 0 });
  return view;
}

async function open() {
  var ctx = await pin.open(function (win) {
    win.visualViewport = viewport(win);
    win.Highlight = function (range) { this.range = range; };
  });
  ctx.view = ctx.win.visualViewport;
  ctx.layout = letters.layOut(ctx.win);
  holdWaits(ctx);
  return ctx;
}

/** One act's page: the draft, focus mode or not, and what the browser and the device can do. */
function show(ctx, made, seed, r, finished) {
  var settings = ctx.state.settings;
  var win = ctx.win;
  var scroller = ctx.layout.scroller;
  var motion = r.pick([undefined, undefined, 'reduce', 'touch']);
  win.matchMedia = motion && function (query) {
    return { matches: motion === 'reduce' ? /reduced-motion: reduce/.test(query) : /pointer: coarse/.test(query), addEventListener: function () {}, addListener: function () {} };
  };
  if (r.chance(0.85)) win.CSS = { highlights: new Map() };
  else if (r.chance(0.5)) win.CSS = {};
  else delete win.CSS;
  Object.assign(ctx.view, { width: 1400, height: 800, offsetTop: 0 });
  win.visualViewport = r.chance(0.9) ? ctx.view : undefined;
  if (r.chance(0.9)) scroller.scrollTo = function (to) { ctx.layout.scrolls.push([to.top, to.behavior]); scroller.scrollTop = to.top; };
  else scroller.scrollTo = undefined;
  ctx.doc.caretRangeFromPoint = r.chance(0.93) ? ctx.layout.caretRangeFromPoint : undefined;
  ctx.layout.phone = r.chance(0.2);
  Object.assign(settings, { typewriter: r.chance(0.7), focusDim: r.pick(['sentence', 'sentence', 'paragraph', 'off']), focusDimChosen: true });
  ctx.App.toggleMinimalChrome(r.chance(0.5));
  ctx.app.settleTyping();
  win.clearTimeout(ctx.state.dirtySaveTimer);
  ctx.soon();
  pin.show(ctx, made, seed, finished);
  ctx.app.applySettingsToDom();
  Object.assign(ctx.state, { lineGoalX: null, dirtySaveTimer: null, titleTyped: false });
  ctx.state.saveShown.state = 'saved';
  ctx.doc.documentElement.style.removeProperty('--wo-kb-offset');
  scroller.scrollTop = r.chance(0.6) ? 0 : r.int(900);
  ctx.layout.scrolls.length = 0;
  ctx.waits.length = 0;
}

/* ---- Where the caret is put ---- */

function last(root) { return { node: root, offset: root.childNodes.length }; }

/** The letter `at` of the paragraph's text. */
function letter(root, at) {
  var node = null;
  pin.textsIn(root).some(function (text) {
    node = text;
    if (at <= text.nodeValue.length) return true;
    at -= text.nodeValue.length;
    return false;
  });
  return node ? { node: node, offset: Math.min(at, node.nodeValue.length) } : { node: root, offset: 0 };
}

var SPOTS = {
  'the start': function (r, root) { return r.pick([{ node: root, offset: 0 }, letter(root, 0)]); },
  'the end': function (r, root) { return r.pick([last(root), letter(root, root.textContent.length)]); },
  'the edge of a line': function (r, root) { return letter(root, Math.max(0, letters.PER_LINE * (1 + r.int(3)) + r.int(3) - 1)); },
  'a letter': function (r, root) { return letter(root, r.int(root.textContent.length + 1)); },
  'a word': function (r, root) { return pin.SPOTS['in a word'](r, root)[0]; },
  'anywhere': function (r, root) { return pin.changes.place(r, root); }
};

function caret(ctx, at) { pin.select(ctx, at, at); }

/** The caret, or now and then a selection, in one of `from`, else in any paragraph. */
function put(ctx, r, from, spot) {
  var all = from && from.length ? from : editables(ctx);
  if (!all.length) return null;
  var root = r.pick(all);
  if (r.chance(0.08)) pin.changes.change(r, root);
  root.focus();
  var at = SPOTS[spot || r.pick(Object.keys(SPOTS))](r, root);
  if (r.chance(0.1)) pin.select(ctx, at, SPOTS['a letter'](r, root));
  else caret(ctx, at);
  return root;
}

function ofType(ctx, types) {
  var blocks = ctx.App.getDoc().blocks;
  return editables(ctx).filter(function (n) {
    var id = n.getAttribute('data-block-id');
    return types.indexOf(blocks.find(function (b) { return b.id === id; }).type) !== -1;
  });
}

/* ---- What is done ---- */

var ARROWS = ['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'];
var WITH = [{}, {}, {}, {}, { shiftKey: true }, { ctrlKey: true }, { altKey: true }, { metaKey: true }];

/** A key; what the browser does with Enter and Backspace when the page leaves them. */
function key(ctx, name, how) {
  var taken = pin.press(ctx, name, how);
  ctx.keys.push([name, taken, ctx.state.lineGoalX, pin.selection(ctx)]);
  return taken;
}

function run(names) {
  return function (ctx, r) {
    put(ctx, r);
    var how = r.pick(WITH);
    for (var i = 0; i <= r.int(6); i += 1) {
      key(ctx, r.pick(names), r.chance(0.8) ? how : r.pick(WITH));
      if (r.chance(0.06)) ctx.doc.activeElement.dispatchEvent(new ctx.win.MouseEvent('mousedown', { bubbles: true, cancelable: true, button: 1 }));
      if (r.chance(0.06)) key(ctx, r.pick(['Shift', 'Home', 'F2']));
    }
  };
}

function typeLetters(ctx, text) {
  text.split('').forEach(function (one) {
    if (!pin.press(ctx, one)) pin.browserTypes(ctx, 'insertText', one);
  });
}

function inCode(spot, how) {
  return function (ctx, r) {
    put(ctx, r, ofType(ctx, ['code']), spot);
    for (var i = 0; i <= r.int(3); i += 1) key(ctx, 'Enter', how || (r.chance(0.2) ? { shiftKey: true } : {}));
  };
}

function pointer(type, kind) {
  return function (ctx, r) {
    var ev = new ctx.win.Event(type, { bubbles: true, cancelable: true });
    if (kind) ev.pointerType = kind;
    r.pick([ctx.doc.body, pin.page(ctx), byId(ctx, 'toolsBtn') || ctx.doc.body]).dispatchEvent(ev);
    ctx.keys.push([type, kind, ctx.doc.documentElement.getAttribute('data-pointer')]);
  };
}

function choose(id, value) {
  return function (ctx, r) {
    if (r.chance(0.7)) put(ctx, r);
    var field = byId(ctx, id);
    if (field.type === 'checkbox') field.checked = r.chance(0.5);
    else field.value = r.pick(value);
    field.dispatchEvent(new ctx.win.Event('change', { bubbles: true }));
  };
}

var ACTIONS = {
  'Up and Down': run(['ArrowUp', 'ArrowDown']),
  'Down': run(['ArrowDown', 'ArrowDown', 'ArrowDown', 'ArrowUp']),
  'Up': run(['ArrowUp', 'ArrowUp', 'ArrowUp', 'ArrowDown']),
  'the arrows': run(ARROWS),
  'Left or Right at an edge': function (ctx, r) {
    var right = r.chance(0.5);
    put(ctx, r, null, right ? 'the end' : 'the start');
    key(ctx, right ? 'ArrowRight' : 'ArrowLeft', r.pick(WITH));
    key(ctx, r.pick(ARROWS), {});
  },
  'Enter in code': inCode(null),
  'Enter at the end of code': inCode('the end'),
  'Shift+Enter in code': inCode('the end', { shiftKey: true }),
  'code begun': function (ctx, r) {
    var root = put(ctx, r, ofType(ctx, ['p']));
    if (!root) return;
    root.textContent = r.pick(['```', '```js', '``` python', '``', '````', '```a b']);
    caret(ctx, last(root));
    key(ctx, 'Enter', r.chance(0.9) ? {} : { shiftKey: true });
    if (r.chance(0.5)) typeLetters(ctx, 'z');
  },
  'Tab': function (ctx, r) {
    put(ctx, r, r.chance(0.9) ? ofType(ctx, ['ul', 'ol']) : null);
    for (var i = 0; i <= r.int(3); i += 1) key(ctx, 'Tab', r.chance(0.5) ? { shiftKey: true } : {});
  },
  'Backspace at the start': function (ctx, r) {
    put(ctx, r, r.chance(0.5) ? ofType(ctx, ['ul', 'ol']) : null, 'the start');
    if (!key(ctx, 'Backspace')) pin.browserTypes(ctx, 'deleteContentBackward');
  },
  'Enter': function (ctx, r) {
    put(ctx, r, r.chance(0.4) ? ofType(ctx, ['h1', 'ul', 'ol']) : null, r.chance(0.6) ? 'the end' : null);
    key(ctx, 'Enter', {});
    if (r.chance(0.5)) typeLetters(ctx, 'z');
  },
  'typing': function (ctx, r) {
    if (!put(ctx, r)) return;
    ctx.state.lastTypingUndoAt = pin.NOW - r.pick([0, 1200, 1201, pin.NOW]);
    typeLetters(ctx, r.pick(['z', 'zy ', 'z. ', '- ']));
    ctx.doc.activeElement.dispatchEvent(new ctx.win.KeyboardEvent('keyup', { key: 'z', bubbles: true }));
  },
  'typing in a cell': function (ctx, r) {
    var cells = Array.from(pin.page(ctx).querySelectorAll('.wo-cell'));
    if (!cells.length) return void ACTIONS.typing(ctx, r);
    var cell = r.pick(cells);
    cell.focus();
    caret(ctx, SPOTS['a letter'](r, cell));
    ctx.state.lastTypingUndoAt = pin.NOW - r.pick([0, 1200, 1201, pin.NOW]);
    typeLetters(ctx, r.pick(['z', 'zy']));
    if (r.chance(0.6)) key(ctx, r.pick(['Tab', 'Enter', 'ArrowDown', 'ArrowUp']), r.chance(0.2) ? { shiftKey: true } : {});
  },
  'a table changed': function (ctx, r) {
    var cells = Array.from(pin.page(ctx).querySelectorAll('.wo-cell'));
    if (!cells.length) return;
    r.pick(cells).focus();
    var at = r.pick(cells).closest('.wo-block').querySelector('.wo-gutter-btn');
    if (at) at.click();
    var tool = r.pick(Array.from(byId(ctx, 'blockMenu').querySelectorAll('[data-table-op]')));
    if (tool && !tool.disabled) tool.click();
  },
  'a click under the draft': function (ctx, r) {
    byId(ctx, r.pick(['pageContainer', 'pageContainer', 'pageView'])).dispatchEvent(new ctx.win.MouseEvent('click', { bubbles: true, cancelable: true, clientY: r.pick([5000, 5000, 1]) }));
    if (r.chance(0.5)) typeLetters(ctx, 'z');
  },
  'a paragraph focused': function (ctx, r) {
    var ids = ctx.App.getDoc().blocks.map(function (b) { return b.id; }).concat('gone');
    ctx.app.focusBlock(r.pick(ids), r.chance(0.5));
    if (r.chance(0.3)) ctx.app.focusBlock(r.pick(ids));
  },
  'the caret\'s paragraph marked': function (ctx, r) {
    ctx.app.markCaretBlock(r.pick(ctx.App.getDoc().blocks.map(function (b) { return b.id; }).concat('gone')));
  },
  'asked where the caret is': function (ctx, r) {
    if (r.chance(0.9)) put(ctx, r);
    var app = ctx.app;
    var sel = app.pageSelection();
    ctx.keys.push([Boolean(sel), sel && app.caretRect(sel), app.visibleWritingArea(), app.typingOnTouch(), app.typewriterOn(), app.touchMode(),
      editables(ctx).map(app.isCaretAtEnd), ctx.App.getDoc().blocks.map(app.isWholeBlock)]);
    app.scrollPageTo(r.int(500), r.chance(0.5));
  },
  'focus mode': function (ctx, r) {
    if (r.chance(0.8)) put(ctx, r);
    ctx.App.toggleMinimalChrome();
  },
  'typewriter scrolling chosen': choose('settingTypewriter'),
  'dimming chosen': choose('settingFocusDim', ['sentence', 'paragraph', 'off']),
  'the caret moved': function (ctx, r) {
    put(ctx, r);
    if (r.chance(0.2)) ctx.win.getSelection().removeAllRanges();
    if (r.chance(0.1)) caret(ctx, { node: pin.page(ctx), offset: 0 });
    pin.heard(ctx);
    pin.page(ctx).dispatchEvent(new ctx.win.KeyboardEvent('keyup', { key: 'ArrowDown', bubbles: true }));
  },
  'the keyboard opens': function (ctx, r) {
    if (r.chance(0.9)) put(ctx, r);
    if (r.chance(0.6)) pointer('pointerdown', r.pick(['touch', 'touch', 'mouse']))(ctx, r);
    if (r.chance(0.2)) ctx.App.toggleSourceMode();
    Object.assign(ctx.view, { height: r.pick([800, 420, 420, 300]), offsetTop: r.pick([0, 0, 60]) });
    ctx.view.dispatchEvent(new ctx.win.Event(r.pick(['resize', 'resize', 'scroll'])));
    ctx.keys.push([ctx.doc.documentElement.style.getPropertyValue('--wo-kb-offset')]);
  },
  'a press': function (ctx, r) {
    pointer('pointerdown', r.pick(['touch', 'mouse', 'pen', '']))(ctx, r);
    if (r.chance(0.8)) pointer(r.pick(['pointerup', 'pointercancel']), 'touch')(ctx, r);
    if (r.chance(0.3)) pointer('pointerdown', r.pick(['touch', 'mouse']))(ctx, r);
    if (r.chance(0.5)) pointer('click')(ctx, r);
  }
};
var EVERY = Object.keys(ACTIONS);
var OFTEN = EVERY.concat(['Up and Down', 'Down', 'Up', 'the arrows', 'Left or Right at an edge', 'Enter in code', 'Enter at the end of code', 'Tab', 'Tab', 'typing', 'typing']);

/* ---- What is held of the page ---- */

function lit(ctx) {
  var one = ctx.win.CSS && ctx.win.CSS.highlights && ctx.win.CSS.highlights.get('wo-current-sentence');
  if (!one) return null;
  return [one.range.toString(), pin.pathTo(pin.page(ctx), one.range.startContainer), one.range.startOffset, pin.pathTo(pin.page(ctx), one.range.endContainer), one.range.endOffset];
}

function now(ctx) {
  var html = ctx.doc.documentElement;
  var at = ctx.doc.activeElement;
  var state = ctx.state;
  var meta = ctx.App.getDoc().meta;
  return JSON.parse(JSON.stringify({
    keys: ctx.keys,
    stored: pin.stored(ctx),
    selection: pin.selection(ctx),
    focus: [at.tagName, at.id, at.getAttribute('data-block-id'), at.getAttribute('data-r'), at.getAttribute('data-c'), state.activeBlockId],
    marked: Array.from(ctx.doc.querySelectorAll('.is-caret'), function (n) { return n.getAttribute('data-block-id'); }),
    goal: state.lineGoalX,
    several: state.multiBlockSelection,
    scroll: [ctx.layout.scroller.scrollTop, ctx.layout.scrolls],
    root: ['data-typewriter', 'data-focus-dim', 'data-pointer', 'data-chrome'].map(function (name) { return html.getAttribute(name); }).concat(html.style.getPropertyValue('--wo-kb-offset')),
    settings: [state.settings.typewriter, state.settings.focusDim, state.settings.focusDimChosen],
    lit: lit(ctx),
    page: Array.from(pin.page(ctx).querySelectorAll('.wo-block'), function (n) { return [n.className, Array.from(n.querySelectorAll('.wo-editable, .wo-cell'), pin.htmlOf)]; }),
    undo: [state.undoStack.length, state.redoStack.length, state.lastTypingUndoAt],
    kept: [meta.historySnapshots.map(function (s) { return s.label; }), meta.sessionStats, Object.keys(state.sessionTouchedBlocks), Object.keys(state.startOfDayChecked)],
    said: Array.from(ctx.doc.querySelectorAll('.wo-toast'), function (n) { return n.textContent; }),
    waits: ctx.waits,
    saving: [state.saveShown.state, Boolean(state.dirtySaveTimer)]
  }));
}

async function step(ctx, run) {
  var threw = '';
  ctx.keys = [];
  ctx.waits.length = 0;
  ctx.layout.scrolls.length = 0;
  try { run(); } catch (err) { threw = String(err.name); }
  await pin.settled();
  var before = now(ctx);
  var due = ctx.soon();
  var after = due ? now(ctx) : null;
  return [threw, before, due, after && [after.scroll, after.root]];
}

/** Two things done one after the other, then undone. */
async function act(ctx, r, seed, i, reached) {
  var name = EVERY[(seed - 1) * ACTS + i] || r.pick(OFTEN); // each once, before chance chooses
  var next = r.pick(OFTEN);
  var finished = r.chance(0.05);
  var made = draft(seed, r);
  show(ctx, made, seed, r, finished);
  var out = [[name, next, finished]];
  out.push(await step(ctx, function () { ACTIONS[name](ctx, r); }));
  if (ctx.state.sourceMode) ctx.App.toggleSourceMode();
  out.push(await step(ctx, function () { ACTIONS[next](ctx, r); }));
  if (ctx.state.sourceMode) ctx.App.toggleSourceMode();
  for (var u = 0; u < 2; u += 1) out.push(await step(ctx, function () { ctx.App.runCommand({ run: 'undo' }); }));
  reached[name] = (reached[name] || 0) + 1;
  if (out[1][0]) reached['threw: ' + name] = out[1][0];
  return out;
}

test('the caret moved, typed at and helped each way stores and shows what it did', { timeout: 60 * 60 * 1000 }, async function () {
  var ctx = await open();
  var got = {};
  var words = {};
  var reached = {};
  for (var seed = FROM; seed < FROM + SEEDS; seed += 1) {
    if ((seed - FROM) % 5 === 4) {
      await pin.close(ctx); // jsdom keeps every range made until then
      ctx = await open();
    }
    var r = madeUp.random(seed + 23000000);
    ctx.state.lastPointerType = null;
    var seen = [];
    for (var i = 0; i < ACTS; i += 1) seen.push(await act(ctx, r, seed, i, reached));
    got[seed] = seen.map(pin.hash);
    if (seed <= COMMITTED) words[seed] = seen;
  }
  ctx.soon();
  await pin.close(ctx);
  if (process.env.CARET_WORDS) fs.writeFileSync(process.env.CARET_WORDS, JSON.stringify({ reached: reached, words: words }));
  if (OUT) return void fs.writeFileSync(OUT, JSON.stringify(got) + '\n');
  EVERY.forEach(function (one) { assert.ok(reached[one], one + ' was never done'); });

  if (process.env.PIN_CARET) fs.writeFileSync(KEPT, JSON.stringify(got, null, 1) + '\n');
  var kept = JSON.parse(fs.readFileSync(KEPT, 'utf8'));
  Object.keys(kept).forEach(function (s) {
    kept[s].forEach(function (want, i) {
      assert.equal(got[s][i], want, 'seed ' + s + ', act ' + i + ': ' + pin.scrub(words[s][i][0]) + ' now gives ' + pin.scrub(words[s][i].slice(1)).slice(0, 4000));
    });
  });
});

test('a title over a ghosted paragraph or one with takes, a press of no kind, a caret with two boxes, code with no caret in it, and a paragraph below arrived at', async function () {
  var ctx = await open();
  function put(blocks) { pin.show(ctx, { blocks: blocks, meta: {} }, 1, false); }
  function types() { return ctx.App.getDoc().blocks.map(function (b) { return b.id; }).length; }
  function enterAtTheEndOf(row) {
    var on = editables(ctx)[row];
    on.focus();
    caret(ctx, last(on));
    pin.press(ctx, 'Enter');
  }

  put([block('t', 'h1', 'Harbour'), block('u', 'p', '')]);
  enterAtTheEndOf(0);
  assert.deepEqual([types(), ctx.state.activeBlockId], [2, 'u']); // into the empty paragraph waiting there
  put([block('t', 'h1', 'Harbour'), Object.assign(block('u', 'p', ''), { ghosted: true })]);
  enterAtTheEndOf(0);
  assert.equal(types(), 3);
  put([block('t', 'h1', 'Harbour'), Object.assign(block('u', 'p', ''), { variants: ['', 'Another take.'] })]);
  enterAtTheEndOf(0);
  assert.equal(types(), 3);

  ['touch', ''].forEach(function (kind) { // some browsers' made-up presses say no kind: the finger is still the last
    var ev = new ctx.win.Event('pointerdown', { bubbles: true });
    ev.pointerType = kind;
    ctx.doc.body.dispatchEvent(ev);
    assert.equal(ctx.app.touchMode(), true);
  });

  put([block('a', 'p', 'One.'), block('b', 'p', 'Two.'), block('c', 'code', 'end()')]);
  var two = [{ top: 1, bottom: 2 }, { top: 21, bottom: 22 }]; // where a line wraps: the caret is on the second
  assert.equal(ctx.app.caretRect({ getRangeAt: function () { return { cloneRange: function () { return { collapse: function () {}, getClientRects: function () { return two; } }; } }; } }), two[1]);

  ctx.win.getSelection().removeAllRanges(); // Enter comes to the code with no caret in it: the line goes at its end
  editables(ctx)[2].dispatchEvent(new ctx.win.KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true, shiftKey: true }));
  assert.equal(ctx.App.getDoc().blocks[2].variants[0], 'end()\n');

  put([block('a', 'p', 'One.'), block('b', 'p', 'Two.')]);
  ctx.doc.caretRangeFromPoint = ctx.layout.caretRangeFromPoint;
  editables(ctx)[0].focus();
  caret(ctx, letter(editables(ctx)[0], 2));
  var asked = [];
  var below = editables(ctx)[1];
  below.focus = function (how) { asked.push(how); };
  pin.press(ctx, 'ArrowDown');
  assert.equal(asked.length === 1 && asked[0].preventScroll, true); // the line is brought into view, not the whole paragraph
  ctx.soon();
  await pin.close(ctx);
});
