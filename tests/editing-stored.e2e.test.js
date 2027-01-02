'use strict';

// Typing in a paragraph and what comes with it (stream #188, app-split step 6 part 33: src/editing-ui.js), on
// made-up drafts: letters typed one at a time and their steps for Undo; what a paragraph's first letters make of
// it (a heading, a quotation, an item, a rule); quotation marks, an address and typography as they are typed; an
// IME's letters; bold and italic as the browser asks for them; Tab, the arrows and the keys with several
// paragraphs chosen; a paragraph arrived at and left; clicks on what is in it, and the pointer over a take; files
// and words pasted and dropped; the takes list kept in step; and a paragraph no longer in the draft. Half the
// seeds are on a page laid out letter by letter (tests/helpers/letter-layout.js), half on one with no lines.
// Written on the code as it stood in app.js, before the move. The fixture keeps short hashes, by seed.
//
//   PIN_EDITING=1       rewrites the fixture, only ever on code whose behaviour is the reference
//   EDITING_SEEDS=200   runs that many seeds, from EDITING_FROM (1); EDITING_OUT=<file> writes their hashes, to
//                       compare two checkouts' files; EDITING_WORDS=<file> writes what the committed seeds'
//                       acts were and gave, in words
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
var ACTS = 32;
var WINDOW = 4; // seeds to a window
var FROM = Number(process.env.EDITING_FROM) || 1;
var SEEDS = Number(process.env.EDITING_SEEDS) || COMMITTED;
var OUT = process.env.EDITING_OUT;
var KEPT = path.join(__dirname, 'fixtures', 'editing-stored.json');

var PLAIN = ['The boats came in late and the gulls waited.', 'The **boats came** in *late*. And ***the gulls*** waited!', 'He said {now || >later || soon} and {~~never~~} again.',
  'word', '', '', '', 'One\\\ntwo {~~three~~}', 'A note^[of the *tide*] here, and^[another] there.', 'The [old *quay*](https://example.com/q) at `night`, $x^2$ and [new](https://example.com/n).',
  '{a [link](https://example.com/in) || none} and {~~a [gone](https://example.com/g) one~~}', 'Look: ![a boat](wo-img://here) and $$y$$.', 'See https://example.com/bare', '{~~The whole of it is ghosted.~~}',
  'The boats came in late, and all of the gulls on the quay were waiting for them there. They had waited since the harbour was built.'];
var QUOTES = ['“The gulls *sat* there.”', '“Gulls waited”.', 'No marks', '"Straight" marks', '“Open', ''];
var CODE = ['let boat = late;\nreturn boat;', 'one line', '', 'ends in one\n'];

function block(id, type, text) { return { id: id, type: type, variants: [text], activeVariant: 0 }; }

/** One or two of the seed's own paragraphs, with plain ones, an empty one, an item or two, code, a rule and a table among them. */
function draft(seed, r) {
  var made = madeUp.made(seed);
  var id = 's' + seed + '-';
  var from = r.int(made.blocks.length);
  var blocks = made.blocks.slice(from, from + 2).filter(function (b) { return b.variants[b.activeVariant].length < 300; });
  function put(b) { blocks.splice(r.int(blocks.length + 1), 0, b); }
  for (var i = 0; i < 4; i += 1) {
    var b = block(id + 'plain' + i, i ? r.pick(['p', 'p', 'p', 'h1', 'h2']) : 'p', r.pick(PLAIN));
    if (r.chance(0.2)) b.variants.push(r.pick(PLAIN));
    put(b);
  }
  put(block(id + 'quote', 'quote', r.pick(QUOTES)));
  if (r.chance(0.5)) put(block(id + 'code', 'code', r.pick(CODE)));
  if (r.chance(0.5)) put(block(id + 'rule', 'hr', '---'));
  if (r.chance(0.3)) put(block(id + 'table', 'table', '| Boat | Tide |\n|---|--:|\n| *Gull* | low **water** |'));
  var list = r.int(blocks.length + 1);
  for (var n = r.int(4); n > 0; n -= 1) {
    var item = block(id + 'item' + n, r.pick(['ul', 'ol']), r.pick(PLAIN));
    if (r.chance(0.3)) item.indent = 1 + r.int(2);
    blocks.splice(list, 0, item);
  }
  if (r.chance(0.3)) blocks.push(block(id + 'last', 'hr', '---'));
  if (r.chance(0.2)) blocks.unshift(block(id + 'top', 'hr', '---'));
  if (r.chance(0.05)) blocks = blocks.slice(0, 1);
  return { blocks: blocks, meta: made.meta };
}

/* ---- The window ---- */

/** A picture's file is read at once, without leaving the act it was given in. */
function readFilesAtOnce(win) {
  win.FileReader = function () {};
  win.FileReader.prototype.readAsDataURL = function (file) {
    var reader = this;
    reader.result = 'data:' + file.type + ';base64,' + file.name;
    Promise.resolve().then(function () { reader.onload(); });
  };
}

async function open(laidOut) {
  var ctx = await pin.open(function (win) {
    readFilesAtOnce(win);
    win.open = function (url) { win.wentTo.push(url); };
    win.wentTo = [];
  });
  if (laidOut) letters.layOut(ctx.win);
  var real = ctx.win.setTimeout;
  ctx.waits = [];
  ctx.win.setTimeout = function (fn, ms) {
    ctx.waits.push(ms);
    return real.apply(ctx.win, arguments);
  };
  return ctx;
}

/** What makes a paragraph be drawn again when it is left, mostly nothing. */
function lookedAt(ctx, r) {
  var one = r.pick(['', '', 'spine', 'lens', 'guide', 'trim']);
  var report = r.pick([null, 'offline', 'ai']);
  Object.assign(ctx.state, {
    spineView: one === 'spine',
    activeLabLenses: inPage(ctx, one === 'lens' ? ['lab'] : []),
    activeStyleGuides: inPage(ctx, one === 'guide' ? ['orwell'] : []),
    walkthroughActive: one === 'trim',
    styleReport: report && inPage(ctx, { source: report, findings: [] })
  });
}

function inPage(ctx, value) { return ctx.win.JSON.parse(JSON.stringify(value)); }

function show(ctx, made, seed, r, finished) {
  ctx.app.settleTyping();
  ctx.win.clearTimeout(ctx.state.dirtySaveTimer);
  Object.assign(ctx.state, { spineView: false, activeLabLenses: inPage(ctx, []), activeStyleGuides: inPage(ctx, []), walkthroughActive: false, styleReport: null });
  ctx.state.settings.smartTypography = r.chance(0.85);
  pin.show(ctx, made, seed, finished);
  lookedAt(ctx, r);
  Object.assign(ctx.state, { lineGoalX: null, dirtySaveTimer: null, titleTyped: false });
  ctx.state.saveShown.state = 'saved';
  ctx.on = null;
}

/* ---- The hand ---- */

function last(root) { return { node: root, offset: root.childNodes.length }; }

function ofType(ctx, types) {
  var blocks = ctx.App.getDoc().blocks;
  return editables(ctx).filter(function (n) {
    var id = n.getAttribute('data-block-id');
    return types.indexOf((blocks.find(function (b) { return b.id === id; }) || {}).type) !== -1; // one gone from the draft may show yet
  });
}

function caret(ctx, at) { pin.select(ctx, at, at); }

var SPOTS = {
  start: function (r, root) { return { node: root, offset: 0 }; },
  end: function (r, root) {
    var texts = pin.textsIn(root);
    var text = texts[texts.length - 1];
    return text && r.chance(0.5) ? { node: text, offset: text.nodeValue.length } : last(root);
  },
  word: function (r, root) { return pin.SPOTS['beside a word'](r, root)[0]; },
  anywhere: function (r, root) { return pin.changes.place(r, root); }
};

/** The caret in a paragraph of one of `types` (any, when there is none), at `spot`. */
function put(ctx, r, types, spot) {
  var all = types ? ofType(ctx, types) : [];
  var root = r.pick(all.length ? all : editables(ctx));
  if (!root) return null;
  root.focus();
  caret(ctx, SPOTS[spot || r.pick(['start', 'end', 'word', 'word', 'anywhere'])](r, root));
  ctx.on = root;
  return root;
}

/** An empty paragraph, or one with words and the caret at its start. */
function putAtStart(ctx, r) {
  var root = put(ctx, r, r.chance(0.85) ? ['p'] : ['quote', 'h1', 'h2', 'ul', 'ol', 'code'], 'start');
  if (root && r.chance(0.5)) {
    root.textContent = '';
    caret(ctx, last(root));
  }
  return root;
}

/** What each key or letter gave: whether the page took it, the paragraphs' words, the caret and Undo's steps. */
function note(ctx, what, taken) {
  ctx.keys.push([what, taken, pin.hash(pin.stored(ctx)), pin.selection(ctx), ctx.state.undoStack.length, ctx.App.getDoc().blocks.map(function (b) { return b.type; }).join()]);
}

/** Letters typed by hand: a browser puts a no-break space for one at a paragraph's end. */
function typeLetters(ctx, text, how) {
  Array.from(text).forEach(function (one) {
    var at = ctx.win.getSelection();
    var atEnd = one === ' ' && at.rangeCount && (at.anchorNode.nodeType === 1 || at.anchorOffset === at.anchorNode.nodeValue.length);
    var taken = pin.press(ctx, one);
    if (!taken) taken = !pin.browserTypes(ctx, 'insertText', one, Object.assign({ shown: atEnd ? '\u00A0' : one }, how));
    note(ctx, one, taken);
  });
}

function key(ctx, name, how) {
  var taken = pin.press(ctx, name, how);
  note(ctx, name, taken);
  return taken;
}

function sinceLastStep(ctx, r) { ctx.state.lastTypingUndoAt = pin.NOW - r.pick([0, 0, 1200, 1201, pin.NOW]); }

function types(texts, on, spot) {
  return function (ctx, r) {
    if (!put(ctx, r, on, spot)) return;
    sinceLastStep(ctx, r);
    typeLetters(ctx, r.pick(texts));
  };
}

function chooseSeveral(ctx, r) {
  var ids = pin.blocksOn(ctx).map(function (n) { return n.getAttribute('data-block-id'); });
  put(ctx, r);
  ctx.App.setMultiBlockSelection(r.pick(ids), r.pick(ids));
}

/* ---- Files and words, carried by the clipboard or a drag ---- */

function file(type, name) { return { type: type, name: name, size: 3 }; }

var FILES = [
  [file('image/png', 'the_old-quay.png')],
  [file('image/png', 'one.png'), file('image/jpeg', 'two.jpg')],
  [file('text/plain', 'words.txt')],
  [file('text/plain', 'words.txt'), file('image/webp', 'three.webp')],
  [file('', 'no kind')],
  []
];
var WORDS = ['', 'gulls', 'two *words*', 'one\n\ntwo', '# Head\n\nand *more*', 'https://example.com/p', 'a\tb\nc\td', '- one\n- two', '---'];

function carrying(r, files, words) {
  return {
    files: files,
    types: files.length ? ['Files'] : ['text/plain'],
    items: files.map(function (f) { return { kind: 'file', type: f.type, getAsFile: function () { return r.chance(0.92) ? f : null; } }; })
      .concat(words ? [{ kind: 'string', type: 'text/plain', getAsFile: function () { return null; } }, { kind: 'string', type: 'image/x-words', getAsFile: function () { return file('image/png', 'never.png'); } }] : []),
    getData: function (type) { return type === 'text/plain' ? words : ''; },
    dropEffect: 'none'
  };
}

function brings(type, member, choose) {
  return function (ctx, r) {
    var root = put(ctx, r);
    if (!root) return;
    if (r.chance(0.15)) ctx.App.setMultiBlockSelection(root.getAttribute('data-block-id'), ctx.App.getDoc().blocks[0].id);
    var ev = new ctx.win.MouseEvent(type, { bubbles: true, cancelable: true, clientX: 100 + r.int(400), clientY: 80 + r.int(1500) });
    var given = choose(r);
    if (given) Object.defineProperty(ev, member, { value: given });
    root.dispatchEvent(ev);
    note(ctx, type, ev.defaultPrevented);
  };
}

function filesOf(r) { return carrying(r, r.pick(FILES), r.pick(WORDS)); }
function wordsOf(r) { return carrying(r, [], r.pick(WORDS)); }
function oddly(r) {
  return r.pick([null, { getData: function () { return 'gulls'; }, types: [] }, { items: null, files: null, getData: function () { return 'gulls'; }, types: [] }]);
}

/* ---- The mouse on what is in a paragraph ---- */

function mouse(ctx, type, on, how) {
  var ev = new ctx.win.MouseEvent(type, Object.assign({ bubbles: true, cancelable: true }, how));
  on.dispatchEvent(ev);
  return ev;
}

function clicksOn(selector) {
  return function (ctx, r) {
    var all = Array.from(pin.page(ctx).querySelectorAll('.wo-editable ' + selector));
    var on = all.length ? r.pick(all) : r.pick(editables(ctx));
    if (!on) return;
    var heard = 0;
    function hears() { heard += 1; }
    if (r.chance(0.3)) put(ctx, r);
    ctx.on = on.closest('.wo-editable');
    pin.page(ctx).addEventListener('click', hears);
    var ev = mouse(ctx, 'click', r.pick([on, on.firstElementChild || on]), r.pick([{}, {}, {}, { altKey: true }, { ctrlKey: true }, { metaKey: true }]));
    pin.page(ctx).removeEventListener('click', hears);
    ctx.keys.push([ev.defaultPrevented, heard]);
    if (r.chance(0.3) && ctx.on.isConnected) { // and on typing, whatever it opened
      ctx.on.focus();
      caret(ctx, SPOTS.word(r, ctx.on));
      typeLetters(ctx, 'z');
    }
  };
}

var ARROWS = ['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'];
var WITH = [{}, {}, {}, { shiftKey: true }, { shiftKey: true }, { ctrlKey: true }, { altKey: true }, { metaKey: true }];

function arrows(spot) {
  return function (ctx, r) {
    if (!put(ctx, r, null, spot)) return;
    var all = editables(ctx);
    if (spot && r.chance(0.5)) { // the first or the last, which may have a rule or nothing beyond it
      ctx.on = all[spot === 'end' ? all.length - 1 : 0];
      ctx.on.focus();
      caret(ctx, SPOTS[spot](r, ctx.on));
    }
    for (var i = 0; i <= r.int(4); i += 1) key(ctx, r.chance(0.8) ? (spot === 'end' ? 'ArrowDown' : 'ArrowUp') : r.pick(ARROWS), r.pick(WITH));
  };
}

function formatAsked(inputType) {
  return function (ctx, r) {
    var root = put(ctx, r);
    if (!root) return;
    if (r.chance(0.7)) {
      var ends = pin.SPOTS[r.pick(['a word', 'part of a word', 'across pieces'])](r, root);
      pin.select(ctx, ends[0], ends[1]);
    }
    var ev = new ctx.win.InputEvent('beforeinput', { bubbles: true, cancelable: true, inputType: inputType });
    root.dispatchEvent(ev);
    note(ctx, inputType, ev.defaultPrevented);
    if (r.chance(0.5)) typeLetters(ctx, r.pick(['z', 'zy ']));
  };
}

/** The takes list, open on the paragraph's takes or on a word's. */
function openTakes(ctx, r, inline) {
  var words = Array.from(pin.page(ctx).querySelectorAll('.wo-editable .wo-alt'));
  if (inline && words.length) {
    mouse(ctx, 'click', r.pick(words));
    return ctx.state.altTarget.blockId;
  }
  var root = r.pick(editables(ctx));
  ctx.app.openBlockAltPopover(root.getAttribute('data-block-id'), root);
  return root.getAttribute('data-block-id');
}

var ACTIONS = {
  'a prefix typed': function (ctx, r) {
    if (!putAtStart(ctx, r)) return;
    sinceLastStep(ctx, r);
    typeLetters(ctx, r.pick(['# ', '## ', '### ', '#### ', '##### ', '###### ', '####### ', '#', '> ', '- ', '* ', '+ ', '1. ', '12. ', '123456789. ', '1234567890. ', '1) ', '---', '--- ', '--', ' - ', '-- ']));
    if (r.chance(0.4)) typeLetters(ctx, r.pick(['z', 'z y', '- ']));
  },
  'a rule typed': function (ctx, r) {
    if (!put(ctx, r, ['p'], 'start')) return;
    if (r.chance(0.8)) {
      ctx.on.textContent = '';
      caret(ctx, last(ctx.on));
    }
    typeLetters(ctx, r.pick(['---', '---', '----', '-- -']));
    if (r.chance(0.5)) typeLetters(ctx, 'z');
  },
  'a number typed': types(['1. ', '7. ', '010. ', '1.z', '3. z'], ['p'], 'start'),
  'a prefix left by deleting': function (ctx, r) {
    var root = put(ctx, r, ['p'], 'start');
    if (!root) return;
    root.textContent = r.pick(['x', '']) + r.pick(['# head', '> said', '- item', '4. item', '---', '#']);
    pin.select(ctx, { node: root.firstChild, offset: 0 }, { node: root.firstChild, offset: 1 });
    pin.browserTypes(ctx, r.pick(['deleteContentBackward', 'deleteContentForward', 'deleteByCut']));
    note(ctx, 'deleted', false);
  },
  'letters': types(['z', 'zy x', 'z. Now ', 'a  b']),
  'letters in the first heading': function (ctx, r) {
    var blocks = ctx.App.getDoc().blocks;
    if (r.chance(0.8)) blocks[0] = Object.assign(inPage(ctx, block('head', 'h1', r.pick(['', 'Harbour', 'A *late* {boat || ship}']))), r.chance(0.15) ? { ghosted: true } : {});
    ctx.app.renderPageBlocks();
    var root = editables(ctx)[0];
    if (!root) return;
    root.focus();
    caret(ctx, SPOTS[r.pick(['start', 'end', 'word'])](r, root));
    if (r.chance(0.3)) pin.select(ctx, { node: root, offset: 0 }, last(root));
    if (r.chance(0.3)) pin.browserTypes(ctx, 'deleteContentBackward');
    note(ctx, 'deleted', false);
    if (r.chance(0.7)) typeLetters(ctx, r.pick(['z', 'Quay ', '# ']));
  },
  'typography': types(['a--b', '--- ', '...', '(c) ', '"z" ', "it's", '->', '`"', '$"', 'a---']),
  'marks in a quotation': types(['“', '”', '"', '"z"', '.', '!? ', '”.', ' z', '«z»'], ['quote'], 'end'),
  'a mark at a quotation\'s start': types(['“', '"', '‘', 'z', '” '], ['quote'], 'start'),
  'a quotation emptied': function (ctx, r) {
    var root = put(ctx, r, ['quote'], 'start');
    if (!root) return;
    pin.select(ctx, { node: root, offset: 0 }, last(root));
    if (r.chance(0.6)) pin.browserTypes(ctx, 'deleteContentBackward');
    typeLetters(ctx, r.pick(['', 'z', '“z”']), r.chance(0.2) ? { composing: true } : {});
  },
  'an address': types(['https://example.com/z ', 'www.example.com, ', 'https://example.com/z', 'a@b.com '], null, 'end'),
  'letters in code': types(['z', '  z', '- ', '# ', '"', '--'], ['code']),
  'letters composed': function (ctx, r) {
    var root = r.chance(0.5) ? putAtStart(ctx, r) : put(ctx, r, r.pick([['p'], ['quote'], null]));
    if (!root) return;
    sinceLastStep(ctx, r);
    root.dispatchEvent(new ctx.win.CompositionEvent('compositionstart', { bubbles: true }));
    Array.from(r.pick(['か', 'é', '" ', '# ', '- ', '“', '--', '---'])).forEach(function (one) {
      note(ctx, one, !pin.browserTypes(ctx, r.pick(['insertCompositionText', 'insertCompositionText', 'insertText']), one, { composing: true }));
    });
    (ctx.doc.activeElement || root).dispatchEvent(new ctx.win.CompositionEvent('compositionend', { bubbles: true }));
    if (r.chance(0.7)) typeLetters(ctx, r.pick(['z', ' ', '. ']));
  },
  'letters where a format was begun': function (ctx, r) {
    if (!put(ctx, r, ['p', 'h2', 'ul', 'ol'], r.pick(['end', 'start']))) return;
    ctx.App.runCommand({ run: r.pick(['bold', 'italic']) });
    typeLetters(ctx, r.pick(['z', 'zy ', '"']));
    if (r.chance(0.4)) pin.browserTypes(ctx, 'deleteContentBackward');
  },
  'letters beside a hidden space': function (ctx, r) {
    var root = put(ctx, r, null, 'word');
    var at = ctx.win.getSelection();
    if (!root || !at.rangeCount || at.anchorNode.nodeType !== 3) return;
    var node = at.anchorNode;
    var hidden = r.pick(['\u200B', '\u2060', '\u200B\u200B']);
    node.nodeValue = r.chance(0.3) ? hidden : node.nodeValue.slice(0, at.anchorOffset) + hidden + node.nodeValue.slice(at.anchorOffset) + r.pick(['', '\u200B']);
    caret(ctx, { node: node, offset: r.int(node.nodeValue.length + 1) });
    if (r.chance(0.5)) typeLetters(ctx, 'z');
    else root.dispatchEvent(new ctx.win.Event('input', { bubbles: true }));
    note(ctx, 'heard', false);
  },
  'an input that says nothing': function (ctx, r) {
    var root = put(ctx, r);
    if (!root) return;
    if (r.chance(0.4)) pin.changes.change(r, root);
    if (r.chance(0.2)) ctx.win.getSelection().removeAllRanges();
    root.dispatchEvent(new ctx.win.Event('input', { bubbles: true }));
    note(ctx, 'heard', false);
  },
  'letters deleted': function (ctx, r) {
    if (!put(ctx, r, null, 'word')) return;
    sinceLastStep(ctx, r);
    var ends = pin.SPOTS['part of a word'](r, ctx.on);
    pin.select(ctx, ends[0], ends[1]);
    note(ctx, 'deleted', !pin.browserTypes(ctx, r.pick(['deleteContentBackward', 'deleteWordForward', 'deleteByCut'])));
  },
  'bold asked for': formatAsked('formatBold'),
  'italic asked for': formatAsked('formatItalic'),
  'another format asked for': formatAsked('formatUnderline'),
  'Tab': function (ctx, r) {
    if (!put(ctx, r, r.chance(0.8) ? ['ul', 'ol'] : null)) return;
    for (var i = 0; i <= r.int(2); i += 1) key(ctx, 'Tab', r.pick([{}, {}, {}, { shiftKey: true }, { shiftKey: true }, { ctrlKey: true }, { altKey: true }, { metaKey: true }]));
  },
  'Up at the start': arrows('start'),
  'Down at the end': arrows('end'),
  'arrows': arrows(null),
  'Alt+Enter': function (ctx, r) {
    if (put(ctx, r)) key(ctx, 'Enter', { altKey: true });
  },
  'Enter and Backspace': function (ctx, r) {
    if (put(ctx, r)) key(ctx, r.pick(['Enter', 'Backspace', 'Delete']), r.pick([{}, {}, { shiftKey: true }, { ctrlKey: true }]));
  },
  'several chosen, then a key': function (ctx, r) {
    chooseSeveral(ctx, r);
    if (r.chance(0.3)) key(ctx, r.pick(['Home', 'Escape', 'F2']));
    key(ctx, r.pick(['Backspace', 'Delete', 'Backspace', 'Delete', 'ArrowDown', 'ArrowUp', 'Tab', 'Enter']), r.pick([{}, {}, { shiftKey: true }]));
  },
  'several chosen by Shift and the arrows': function (ctx, r) {
    if (!put(ctx, r, null, r.pick(['start', 'end', null]))) return;
    var name = r.pick(['ArrowDown', 'ArrowUp']);
    for (var i = 0; i <= 1 + r.int(4); i += 1) key(ctx, r.chance(0.8) ? name : r.pick(['ArrowDown', 'ArrowUp']), { shiftKey: true });
    if (r.chance(0.4)) key(ctx, r.pick(['Delete', 'Backspace']));
    if (r.chance(0.3)) typeLetters(ctx, 'z');
  },
  'a paragraph left': function (ctx, r) {
    if (!put(ctx, r)) return;
    if (r.chance(0.7)) typeLetters(ctx, r.pick(['z', 'very ']));
    if (r.chance(0.5)) ctx.doc.activeElement.blur();
    else put(ctx, r);
    note(ctx, 'left', false);
  },
  'a paragraph left twice': function (ctx, r) {
    var root = put(ctx, r, ['p', 'h2']);
    if (!root) return;
    ctx.state.spineView = false;
    ctx.state.walkthroughActive = false;
    ctx.state.activeLabLenses = inPage(ctx, []);
    ctx.state.activeStyleGuides = inPage(ctx, []);
    typeLetters(ctx, 'z');
    if (r.chance(0.7)) root.blur();
    else root.dispatchEvent(new ctx.win.Event('focus'));
    ctx.state.spineView = true;
    root.focus();
    root.blur();
    ctx.keys.push([root.isConnected]);
    ctx.state.spineView = false;
  },
  'a link clicked': clicksOn('a.wo-link'),
  'a take clicked': clicksOn('.wo-alt'),
  'ghosted words clicked': clicksOn('.wo-ghost'),
  'a note clicked': clicksOn('.wo-note'),
  'an equation clicked': clicksOn('.wo-math'),
  'a picture clicked': clicksOn('.wo-inline-image'),
  'words clicked': clicksOn(':is(strong, em, code, sup)'),
  'a take under the pointer': function (ctx, r) {
    var takes = Array.from(pin.page(ctx).querySelectorAll('.wo-editable .wo-alt'));
    if (!takes.length) return;
    var take = r.pick(takes);
    var inside = take.firstElementChild || take;
    ctx.on = take.closest('.wo-editable');
    mouse(ctx, 'mouseover', r.pick([take, inside]));
    ctx.keys.push(['over', Boolean(ctx.state.hoveredAlt), ctx.state.hoveredAlt && ctx.state.hoveredAlt.blockId]);
    if (r.chance(0.6)) put(ctx, r);
    if (r.chance(0.6)) key(ctx, r.pick(['ArrowUp', 'ArrowDown']), r.pick([{}, {}, { shiftKey: true }]));
    if (r.chance(0.7)) mouse(ctx, 'mouseout', take, { relatedTarget: r.pick([null, inside, take, ctx.doc.body]) });
    mouse(ctx, r.pick(['mouseover', 'mouseout']), r.pick(editables(ctx)));
    ctx.keys.push(['out', Boolean(ctx.state.hoveredAlt)]);
    if (r.chance(0.5)) key(ctx, r.pick(['ArrowUp', 'ArrowDown']));
  },
  'files pasted': brings('paste', 'clipboardData', filesOf),
  'words pasted': brings('paste', 'clipboardData', wordsOf),
  'something odd pasted': brings('paste', 'clipboardData', oddly),
  'files dropped': brings('drop', 'dataTransfer', filesOf),
  'words dropped': brings('drop', 'dataTransfer', wordsOf),
  'something odd dropped': brings('drop', 'dataTransfer', function (r) { return r.pick([null, carrying(r, [], '')]); }),
  'the takes list open, and letters': function (ctx, r) {
    var id = openTakes(ctx, r, r.chance(0.5));
    var root = r.chance(0.8) ? ctx.app.blockEditable(id) : r.pick(editables(ctx));
    if (r.chance(0.3)) ctx.state.blindState = null;
    root.focus();
    ctx.on = root;
    caret(ctx, SPOTS[r.pick(['start', 'end', 'word'])](r, root));
    typeLetters(ctx, r.pick(['z', 'zy', '# ']));
    if (r.chance(0.2)) {
      ctx.app.modal.closePopovers();
      typeLetters(ctx, 'x');
    }
  },
  'a paragraph no longer in the draft': function (ctx, r) {
    var root = put(ctx, r);
    if (!root) return;
    var doc = ctx.App.getDoc();
    doc.blocks.splice(doc.blocks.findIndex(function (b) { return b.id === root.getAttribute('data-block-id'); }), 1);
    typeLetters(ctx, 'z');
    key(ctx, r.pick(['ArrowUp', 'ArrowDown', 'Tab', 'Enter', 'Backspace']));
    root.blur();
  }
};
var EVERY = Object.keys(ACTIONS);
var OFTEN = EVERY.concat(['a prefix typed', 'a prefix typed', 'letters', 'marks in a quotation', 'several chosen, then a key']);

/* ---- What is held of the page ---- */

/** The boxes a click opens: which are open, and what they say. */
function boxes(ctx) {
  function said(id, what) { return byId(ctx, id).closest('.wo-hidden') ? null : what(byId(ctx, id)); }
  function value(id) { return byId(ctx, id).value; }
  var state = ctx.state;
  return [
    said('altPopover', function (n) {
      return [state.altTarget && [state.altTarget.mode, state.altTarget.blockId], Array.from(n.querySelectorAll('.wo-alt-option-input'), function (t) { return [t.value, t.rows, t.style.height]; }), byId(ctx, 'altBlindSettleBtn').disabled];
    }),
    said('ghostPopover', function () { return [state.ghostTarget.blockId, ctx.doc.querySelector('.wo-ghost[data-ghost-id="' + state.ghostTarget.ghostId + '"]').textContent.replace(/\u200B/g, '')]; }),
    said('linkPopover', function () { return [state.linkTarget, value('linkUrlInput')]; }),
    said('mathPopover', function () { return state.mathTarget && [state.mathTarget.blockId, state.mathTarget.index]; }),
    said('imagePopover', function () { return state.imageTarget && [state.imageTarget.blockId, state.imageTarget.index, value('imgCaptionInput')]; }),
    said('notePopover', function () { return [state.noteTarget, value('noteInput')]; }),
    Array.from(ctx.doc.querySelectorAll('.wo-popover:not(.wo-hidden)'), function (n) { return n.id; })
  ];
}

function now(ctx) {
  var at = ctx.doc.activeElement;
  var state = ctx.state;
  var meta = ctx.App.getDoc().meta;
  return JSON.parse(JSON.stringify({
    keys: ctx.keys,
    stored: pin.stored(ctx),
    titled: [byId(ctx, 'docTitleInput').value, ctx.doc.title, Boolean(state.titleTyped)],
    pictures: Object.values(meta.images).map(function (i) { return [i.filename, i.dataUri, i.alt]; }),
    selection: pin.selection(ctx),
    focus: [at.tagName, at.id, at.getAttribute('data-block-id'), state.activeBlockId],
    marked: Array.from(ctx.doc.querySelectorAll('.is-caret'), function (n) { return n.getAttribute('data-block-id'); }),
    several: state.multiBlockSelection,
    boxes: boxes(ctx),
    hovered: state.hoveredAlt && state.hoveredAlt.blockId,
    drawnAgain: ctx.on ? !ctx.on.isConnected : null,
    report: state.styleReport && state.styleReport.source,
    went: ctx.win.wentTo,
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
  ctx.win.wentTo.length = 0;
  function heard(ev) { threw = String(ev.error && ev.error.name); }
  ctx.win.addEventListener('error', heard); // a listener's own, which dispatchEvent keeps to itself
  try { run(); } catch (err) { threw = String(err.name) + ' here'; }
  for (var i = 0; i < 6; i += 1) await pin.settled(); // as many as three pictures take
  ctx.win.removeEventListener('error', heard);
  return [threw, now(ctx)];
}

/** Two things done one after the other, then undone. */
async function act(ctx, r, seed, i, reached) {
  var name = EVERY[(seed - 1) * ACTS + i] || r.pick(OFTEN); // each once, before chance chooses
  var next = r.pick(OFTEN);
  var finished = r.chance(0.03);
  show(ctx, draft(seed, r), seed, r, finished);
  var out = [[name, next, finished]];
  out.push(await step(ctx, function () { ACTIONS[name](ctx, r); }));
  out.push(await step(ctx, function () { ACTIONS[next](ctx, r); }));
  for (var u = 0; u < 2; u += 1) out.push(await step(ctx, function () { ctx.App.runCommand({ run: 'undo' }); }));
  reached[name] = (reached[name] || 0) + 1;
  if (out[1][0]) reached['threw: ' + name] = out[1][0];
  if (out[2][0]) reached['threw: ' + next] = out[2][0];
  return out;
}

test('typing, the keys, clicks, pastes and drops in a paragraph store and show what they did', { timeout: 60 * 60 * 1000 }, async function () {
  var ctx = null;
  var got = {};
  var words = {};
  var reached = {};
  for (var seed = FROM; seed < FROM + SEEDS; seed += 1) {
    if (!ctx || (seed - 1) % WINDOW === 0) {
      if (ctx) await pin.close(ctx); // jsdom keeps every range made until then
      ctx = await open(Math.floor((seed - 1) / WINDOW) % 2 === 1);
    }
    var r = madeUp.random(seed + 41000000);
    var seen = [];
    for (var i = 0; i < ACTS; i += 1) seen.push(await act(ctx, r, seed, i, reached));
    got[seed] = seen.map(pin.hash);
    if (seed <= COMMITTED) words[seed] = seen;
  }
  await pin.close(ctx);
  if (process.env.EDITING_WORDS) fs.writeFileSync(process.env.EDITING_WORDS, JSON.stringify({ reached: reached, words: words }));
  if (OUT) return void fs.writeFileSync(OUT, JSON.stringify(got) + '\n');
  EVERY.forEach(function (one) { assert.ok(reached[one], one + ' was never done'); });

  if (process.env.PIN_EDITING) fs.writeFileSync(KEPT, JSON.stringify(got, null, 1) + '\n');
  var kept = JSON.parse(fs.readFileSync(KEPT, 'utf8'));
  Object.keys(kept).forEach(function (s) {
    kept[s].forEach(function (want, i) {
      assert.equal(got[s][i], want, 'seed ' + s + ', act ' + i + ': ' + pin.scrub(words[s][i][0]) + ' now gives ' + pin.scrub(words[s][i].slice(1)).slice(0, 4000));
    });
  });
});
