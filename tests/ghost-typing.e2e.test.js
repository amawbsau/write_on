'use strict';

// Typing in ghosted words (ADR 0098, stream #420) in jsdom: each case is a paragraph, a place in it counted in what
// shows, what is done there, and the paragraph after it with `¦` typed where the caret is left: so it says which
// side of an edge the caret is on too. tests/ghost-typing.journey.test.js holds the same with real keys, and
// tests/ghost-edits.journey.test.js whatever else may be done, at random.
var test = require('node:test');
var assert = require('node:assert/strict');
var pin = require('./helpers/editing-pin.js');

var M = 'front {~~ghost~~} and';

function box(ctx, n) { return pin.editables(ctx)[n || 0]; }

function show(ctx, texts, mode) {
  ctx.App.setViewMode(mode || 'edits');
  pin.show(ctx, { meta: {}, blocks: [].concat(texts).map(function (text, i) {
    return typeof text === 'string' ? { id: 'b' + i, type: 'p', variants: [text], activeVariant: 0 } : Object.assign({ id: 'b' + i, activeVariant: 0 }, text);
  }) }, 1, false);
}

function caretAt(ctx, at, inside, n) { ctx.app.caretUi.returnTo({ blockId: 'b' + (n || 0), at: at, inside: inside }); }

/** From one place to another, each [letters, inside]. */
function choose(ctx, from, to, n) {
  var ends = [from, to].map(function (end) {
    var place = ctx.win.WriteOnGhostPlaces.found(box(ctx, n), { at: end[0], inside: end[1] });
    return { node: place[0], offset: place[1] };
  });
  box(ctx, n).focus();
  pin.select(ctx, ends[0], ends[1]);
}

/** What the browser says ahead of a change, over what is chosen. Whether the page took it. */
function ahead(ctx, inputType, data, how) {
  var ev = new ctx.win.InputEvent('beforeinput', Object.assign({ bubbles: true, cancelable: true, inputType: inputType, data: data || null }, how));
  var range = ctx.win.getSelection().getRangeAt(0);
  ev.getTargetRanges = function () { return [range]; };
  ctx.doc.activeElement.dispatchEvent(ev);
  return ev.defaultPrevented;
}

var DELETES = { Backspace: 'deleteContentBackward', Delete: 'deleteContentForward' };

/** A key as a keyboard sends it: by name, then as a change; letters go in as a browser puts them, when the page leaves them to it. */
function key(ctx, name, how) {
  if (pin.press(ctx, name, how)) return;
  if (DELETES[name]) ahead(ctx, DELETES[name]);
  else if (name.length === 1 && !ahead(ctx, 'insertText', name)) pin.browserTypes(ctx, 'insertText', name);
}

function keys(ctx, names) { names.forEach(function (name) { key(ctx, name); }); }

function texts(ctx) { return JSON.parse(JSON.stringify(ctx.App.getDoc().blocks.map(function (b) { return b.variants[b.activeVariant]; }))); }

/** The draft with ¦ typed at the caret. */
function marked(ctx) {
  key(ctx, '¦');
  return texts(ctx).join(' ¶ ');
}

function isIn(ctx) { return pin.page(ctx).querySelectorAll('.wo-ghost.is-in').length === 1; }

var R = 'ArrowRight';
var L = 'ArrowLeft';
// [what, the paragraphs, the place: letters before it, in ghosted words or not; the keys; the draft after]
var CASES = [
  ['before them, outside', M, [6, false], [], 'front ¦{~~ghost~~} and'],
  ['at their start, inside', M, [6, true], [], 'front {~~¦ghost~~} and'],
  ['at their end, inside', M, [11, true], [], 'front {~~ghost¦~~} and'],
  ['after them, outside', M, [11, false], [], 'front {~~ghost~~}¦ and'],
  ['Right goes in', M, [6, false], [R], 'front {~~¦ghost~~} and'],
  ['Right up to the end stays in', M, [10, true], [R], 'front {~~ghost¦~~} and'],
  ['then out', M, [10, true], [R, R], 'front {~~ghost~~}¦ and'],
  ['Left up to them stays out', M, [12, false], [L], 'front {~~ghost~~}¦ and'],
  ['then in', M, [12, false], [L, L], 'front {~~ghost¦~~} and'],
  ['Left to the start stays in', M, [7, true], [L], 'front {~~¦ghost~~} and'],
  ['then out', M, [7, true], [L, L], 'front ¦{~~ghost~~} and'],
  ['past a take beside them', 'a {~~b~~}{c || >d}', [4, false], [L], 'a {~~b~~}¦{c || >d}'],
  ['between two that touch', '{~~ab~~}{~~cd~~}', [2, true], [R], '{~~ab~~}¦{~~cd~~}'],
  ['and into the second', '{~~ab~~}{~~cd~~}', [2, true], [R, R], '{~~ab~~}{~~¦cd~~}'],
  ['all there is', '{~~ab~~}', [2, true], [R], '{~~ab~~}¦'],
  ['all there is, before it', '{~~ab~~}', [0, true], [L], '¦{~~ab~~}'],
  ['bold at their edges goes on', '{~~**ab**~~} c', [2, true], [], '{~~**ab¦**~~} c'],
  ['a take at their edge', '{~~{a || >b}~~} c', [1, true], [], '{~~{a || >b}¦~~} c'],
  ['a take at their start', '{~~{a || >b}~~} c', [0, true], [], '{~~¦{a || >b}~~} c'],
  ['beside a term', '{~~a~~}[= b] c', [1, false], [], '{~~a~~}¦[= b] c'],

  ['Backspace after them takes their last letter', M, [11, false], ['Backspace'], 'front {~~ghos¦~~} and'],
  ['Backspace at their start takes the letter before', M, [6, true], ['Backspace'], 'front¦{~~ghost~~} and'],
  ['Delete at their end takes the letter after', M, [11, true], ['Delete'], 'front {~~ghost~~}¦and'],
  ['Delete before them takes their first letter', M, [6, false], ['Delete'], 'front {~~¦host~~} and'],
  ['a letter of more than one part goes whole', 'a {~~b👩‍🚒~~} c', [8, false], ['Backspace'], 'a {~~b¦~~} c'],
  ['a take in them goes whole', 'a {~~b {c || d}~~} e', [5, true], ['Backspace'], 'a {~~b ¦~~} e'],
  ['emptied, they go, and a word can be typed there', 'front {~~g~~} and', [7, true], ['Backspace'], 'front ¦ and'],
  ['emptied from the front', 'front {~~g~~} and', [6, true], ['Delete'], 'front ¦ and'],
  ['spaces alone are no words', 'a {~~b ~~}c', [3, true], ['Backspace'], 'a ¦c'],
  ['two that come to touch are one', '{~~ab~~} {~~cd~~}', [3, false], ['Backspace'], '{~~ab¦cd~~}'],
  ['nothing before the first', '{~~ab~~}', [0, false], ['Backspace'], '¦{~~ab~~}'],
  ['nothing after the last', '{~~ab~~}', [2, false], ['Delete'], '{~~ab~~}¦'],

  ['Enter in them: both halves are ghosted', M, [8, true], ['Enter'], 'front {~~gh~~} ¶ {~~¦ost~~} and'],
  ['and Backspace makes them one again', M, [8, true], ['Enter', 'Backspace'], 'front {~~gh¦ost~~} and'],
  ['Enter at their start', M, [6, true], ['Enter'], 'front  ¶ {~~¦ghost~~} and'],
  ['Enter at their end is in ordinary words', M, [11, true], ['Enter'], 'front {~~ghost~~} ¶ ¦ and'],
  ['Backspace joining ordinary words to them', ['a {~~b~~}', 'c'], [0, false, 1], ['Backspace'], 'a {~~b~~}¦c'],
  ['Backspace joining them to ordinary words', ['a', '{~~b~~} c'], [0, true, 1], ['Backspace'], 'a{~~¦b~~} c'],

  ['what can’t be typed in a mark', M, [8, true], ['~', '~', '}', '{', 'a', '|', '|', 'b', '}'], 'front {~~gh\\~\\~}{a\\|\\|b}¦ost~~} and'],
  ['typography, as in any words', M, [11, true], [' ', '"', 'a', '"'], 'front {~~ghost “a”¦~~} and'],
  ['a } typed in them closes nothing outside', '{ a || {~~b~~}', [8, true], ['}'], '\\{ a \\|\\| {~~b}¦~~}']
];

test('the caret at each edge, the arrows, letters, Backspace, Delete and Enter, in and beside ghosted words', async function (t) {
  var ctx = await pin.open();
  for (var one of CASES) {
    await t.test(one[0], async function () {
      show(ctx, one[1]);
      caretAt(ctx, one[2][0], one[2][1], one[2][2]);
      var was = texts(ctx).join(' ¶ ');
      keys(ctx, one[3]);
      var side = isIn(ctx);
      assert.equal(marked(ctx), one[4]);
      assert.equal(side, /\{~~(?:(?!~~\}).)*¦/.test(one[4]), 'and the look said so');
      for (var i = 0; i < 9 && ctx.state.undoStack.length; i += 1) ctx.App.performUndo();
      assert.equal(texts(ctx).join(' ¶ '), was, 'Undo puts it back');
    });
  }
  await pin.close(ctx);
});

test('letters typed over words chosen across an edge go where the first of them was', async function () {
  var ctx = await pin.open();
  [[[3, false], [8, true], 'fro¦{~~ost~~} and'], [[8, true], [13, false], 'front {~~gh¦~~}nd'], [[6, true], [11, true], 'front {~~¦~~} and'], [[6, false], [11, false], 'front {~~¦~~} and'],
    [[0, false], [15, false], '¦'], [[7, true], [9, true], 'front {~~g¦st~~} and']].forEach(function (one) {
    show(ctx, M);
    choose(ctx, one[0], one[1]);
    assert.equal(marked(ctx), one[2]);
  });
  // Deleted, what is left of them stays ghosted, and with none left they go.
  [[[3, false], [8, true], 'fro{~~¦ost~~} and'], [[8, true], [13, false], 'front {~~gh¦~~}nd'], [[6, true], [11, true], 'front ¦ and']].forEach(function (one) {
    show(ctx, M);
    choose(ctx, one[0], one[1]);
    key(ctx, 'Backspace');
    if (one[2].indexOf('{~~¦') === -1) assert.equal(marked(ctx), one[2]);
    else assert.equal(texts(ctx)[0], one[2].replace('¦', ''));
  });
  show(ctx, '{~~ghost~~} and more');
  choose(ctx, [0, true], [9, false]);
  assert.equal(marked(ctx), '¦ more', 'all of them and more: it is no longer within them');
  show(ctx, 'a {b || >c} {~~de~~}');
  choose(ctx, [2, false], [5, true]);
  assert.equal(marked(ctx), 'a ¦{~~e~~}', 'a take first');
  await pin.close(ctx);
});

test('the space left over where ghosted words were emptied goes once the caret leaves, unless a word was typed there', async function () {
  var ctx = await pin.open();
  function emptied(text, at) {
    show(ctx, text);
    caretAt(ctx, at, true);
    key(ctx, 'Backspace');
  }
  emptied('front {~~g~~} and', 7);
  assert.equal(texts(ctx)[0], 'front  and');
  pin.heard(ctx);
  assert.equal(texts(ctx)[0], 'front  and', 'not while the caret is there');
  caretAt(ctx, 2, false);
  pin.heard(ctx);
  assert.equal(texts(ctx)[0], 'front and');
  emptied('front {~~g~~}. And', 7);
  caretAt(ctx, 2, false);
  pin.heard(ctx);
  assert.equal(texts(ctx)[0], 'front. And');
  emptied('{~~g~~} and', 1);
  caretAt(ctx, 3, false);
  pin.heard(ctx);
  assert.equal(texts(ctx)[0], 'and');
  emptied('front {~~g~~} and', 7);
  keys(ctx, ['n', 'e', 'w']);
  caretAt(ctx, 0, false);
  pin.heard(ctx);
  assert.equal(texts(ctx)[0], 'front new and');
  emptied('front {~~g~~} and', 7);
  ctx.app.renderSingleBlock('b0');
  caretAt(ctx, 0, false);
  pin.heard(ctx);
  assert.equal(texts(ctx)[0], 'front  and', 'drawn again meanwhile, the place is gone: nothing is guessed');
  await pin.close(ctx);
});

test('a letter typed in the space that Write hides beside ghosted words is not hidden with it', async function () {
  var ctx = await pin.open();
  show(ctx, 'front, {~~ghost~~} and');
  var gap = box(ctx).querySelector('.wo-ghost-gap');
  box(ctx).focus();
  pin.select(ctx, { node: gap.firstChild, offset: 1 }, { node: gap.firstChild, offset: 1 });
  pin.browserTypes(ctx, 'insertText', 'Z');
  assert.equal(marked(ctx), 'front, Z¦{~~ghost~~} and');
  var hidden = Array.from(box(ctx).querySelectorAll('.wo-ghost-gap'), function (node) { return node.textContent; });
  assert.deepEqual(hidden, [], 'the space between “Z” and “and” shows');
  // A ghost gone by the browser’s own hand leaves no space hidden.
  show(ctx, 'front, {~~ghost~~} and');
  box(ctx).focus();
  box(ctx).querySelector('.wo-ghost').remove();
  box(ctx).dispatchEvent(new ctx.win.InputEvent('input', { bubbles: true, inputType: 'deleteContentBackward' }));
  assert.equal(box(ctx).querySelector('.wo-ghost-gap'), null);
  await pin.close(ctx);
});

test('what a ghost holds is kept when the words round it are edited, and an unedited one to the letter', async function () {
  var ctx = await pin.open();
  var HELD = '**b** *i* [a \\[link\\]](https://example.com/a) {now || >later} x^[a *note*] [n]{.marginnote} $a^2$ m^2^ [? find] [= sill] \\* `c` ~~s~~';
  show(ctx, 'a {~~x ' + HELD + ' y~~} z');
  caretAt(ctx, 3, true);
  key(ctx, 'q');
  assert.equal(texts(ctx)[0], 'a {~~xq ' + HELD + ' y~~} z');
  // Written as nothing here would write it: kept while it isn't touched, whatever is typed beside it.
  var ODD = '{~~__b__ { a~~} {~~ ~~} {~~two *x*~~}';
  show(ctx, ODD + ' z');
  caretAt(ctx, 14, false);
  key(ctx, 'q');
  assert.match(texts(ctx)[0], /^\{~~__b__ \{ a~~\} \{~~ ~~\} \{~~two \*x\*~~\}/);
  var pieces = box(ctx);
  show(ctx, 'a {~~x^[aside] {b || >c}~~}');
  assert.deepEqual(Array.from(pin.page(ctx).querySelectorAll('.wo-ghost-piece'), function (p) { return [p.textContent, p.title, p.getAttribute('contenteditable')]; }), [['', 'Side note: aside', 'false'], ['c', '', 'false']]);
  assert.ok(pieces);
  await pin.close(ctx);
});

test('a press: the caret where it was pressed, and the menu, which goes as soon as a key is', async function () {
  var ctx = await pin.open();
  function menu() { return !pin.byId(ctx, 'ghostPopover').classList.contains('wo-hidden'); }
  function click(node) { node.dispatchEvent(new ctx.win.MouseEvent('click', { bubbles: true })); }
  show(ctx, M);
  caretAt(ctx, 6, false); // where a browser puts it for a press on the left of their first letter
  click(box(ctx).querySelector('.wo-ghost'));
  assert.deepEqual([menu(), isIn(ctx), ctx.doc.activeElement === box(ctx)], [true, true, true]);
  pin.press(ctx, 'Shift');
  assert.equal(menu(), true, 'not for a key that does nothing');
  assert.equal(marked(ctx), 'front {~~¦ghost~~} and');
  assert.equal(menu(), false);
  caretAt(ctx, 12, false);
  click(box(ctx).querySelector('.wo-ghost'));
  assert.equal(marked(ctx), 'front {~~¦ghost¦~~} and', 'on the right of the last');
  caretAt(ctx, 13, true);
  click(box(ctx)); // beside them, though the browser says in
  assert.equal(menu(), false);
  assert.equal(marked(ctx), 'front {~~¦ghost¦~~}¦ and');
  // Words chosen by the press have the toolbar.
  show(ctx, M);
  choose(ctx, [6, true], [11, true]);
  click(box(ctx).querySelector('.wo-ghost'));
  assert.equal(menu(), false);
  await pin.close(ctx);
});

test('the menu’s buttons put the caret where the words were', async function () {
  var ctx = await pin.open();
  function pressed(button, text, at) {
    show(ctx, text);
    caretAt(ctx, at, true);
    box(ctx).querySelector('.wo-ghost').click();
    pin.byId(ctx, button).click();
    return marked(ctx);
  }
  assert.equal(pressed('ghostRestoreBtn', M, 8), 'front gh¦ost and');
  assert.equal(pressed('ghostDeleteBtn', M, 8), 'front ¦and');
  assert.equal(pressed('ghostToOverflowBtn', M, 8), 'front ¦and');
  assert.equal(ctx.App.getDoc().overflow[0].text, 'ghost');
  show(ctx, M); // the focus is elsewhere: so it stays
  ctx.doc.activeElement.blur();
  box(ctx).querySelector('.wo-ghost').click();
  pin.byId(ctx, 'ghostRestoreBtn').click();
  assert.equal(ctx.doc.activeElement, ctx.doc.body);
  await pin.close(ctx);
});

test('the menu stays by the caret as the page scrolls under it', async function () {
  var ctx = await pin.open(function (win) { pin.layOutRanges(win, true); });
  show(ctx, M);
  caretAt(ctx, 8, true);
  box(ctx).querySelector('.wo-ghost').click();
  var at = pin.byId(ctx, 'ghostPopover');
  var top = at.style.top;
  assert.ok(top);
  at.style.top = '0px';
  ctx.win.dispatchEvent(new ctx.win.Event('scroll'));
  assert.equal(at.style.top, top);
  ctx.app.closeAllPopoversExcept(null);
  at.style.top = '0px';
  ctx.win.dispatchEvent(new ctx.win.Event('scroll'));
  assert.equal(at.style.top, '0px', 'closed, it is left');
  await pin.close(ctx);
});

test('a word composed in ghosted words, at their edges, and over words chosen', async function () {
  var ctx = await pin.open();
  function says(type) { ctx.doc.activeElement.dispatchEvent(new ctx.win.CompositionEvent(type, { bubbles: true })); }
  function composed(place, word) {
    show(ctx, M);
    if (Array.isArray(place[0])) choose(ctx, place[0], place[1]);
    else caretAt(ctx, place[0], place[1]);
    says('compositionstart');
    word.split('').forEach(function (letter) { pin.browserTypes(ctx, 'insertCompositionText', letter, { composing: true }); });
    says('compositionend');
    return marked(ctx);
  }
  assert.equal(composed([6, true], 'ab'), 'front {~~ab¦ghost~~} and');
  assert.equal(composed([11, true], 'ab'), 'front {~~ghostab¦~~} and');
  assert.equal(composed([11, false], 'ab'), 'front {~~ghost~~}ab¦ and');
  assert.equal(composed([[6, true], [11, true]], 'ab'), 'front {~~ab¦~~} and', 'over all of them');
  assert.equal(composed([[3, false], [8, true]], 'ab'), 'froab¦{~~ost~~} and', 'over an edge');
  ctx.App.performUndo();
  ctx.App.performUndo();
  assert.equal(texts(ctx)[0], M);
  // Deleted to nothing as it was composed, they go once it is done.
  show(ctx, M);
  caretAt(ctx, 11, true);
  says('compositionstart');
  box(ctx).querySelector('.wo-ghost').firstChild.data = '';
  box(ctx).dispatchEvent(new ctx.win.InputEvent('input', { bubbles: true, isComposing: true, inputType: 'insertCompositionText', data: '' }));
  assert.ok(box(ctx).querySelector('.wo-ghost'), 'not before');
  says('compositionend');
  assert.equal(marked(ctx), 'front ¦ and');
  await pin.close(ctx);
});

test('signs typed in a link in ghosted words, and beside bold that ends in one, read back with no backslash of their own', async function () {
  var ctx = await pin.open();
  /** The letters the ghost shows, drawn again from the draft. */
  function drawnAgain() {
    show(ctx, texts(ctx)[0]);
    return box(ctx).querySelector('.wo-ghost').textContent.replace(/\u200B/g, '');
  }
  function typeIn(text, at, letters) {
    ctx.win.getSelection().collapse(text, at);
    pin.browserTypes(ctx, 'insertText', letters);
  }
  show(ctx, '{~~see [the \\|\\|page](https://example.com/a) for it~~}');
  box(ctx).focus();
  var signs = box(ctx).querySelectorAll('a .wo-esc');
  typeIn(signs[signs.length - 1].firstChild, 1, ']');
  assert.equal(texts(ctx)[0], '{~~see [the \\|\\|\\]page](https://example.com/a) for it~~}');
  assert.equal(drawnAgain(), 'see the ||]page for it');
  show(ctx, '{~~m **bq**it~~}');
  box(ctx).focus();
  typeIn(box(ctx).querySelector('.wo-ghost strong').firstChild, 2, '|');
  typeIn(box(ctx).querySelector('.wo-ghost').firstChild, 2, '||');
  assert.equal(drawnAgain(), 'm ||bq|it');
  show(ctx, '{~~at $a^2$ it~~}');
  box(ctx).focus();
  typeIn(box(ctx).querySelector('.wo-ghost').firstChild, 3, '^');
  assert.equal(texts(ctx)[0], '{~~at \\^$a^2$ it~~}', 'a sign the equation after it holds doesn’t pair with that');
  typeIn(box(ctx).querySelector('.wo-ghost').firstChild, 4, '*');
  assert.equal(texts(ctx)[0], '{~~at ^*$a^2$ it~~}');
  await pin.close(ctx);
});

test('the browser’s own Undo and Redo, from a touch gesture or the keyboard’s button, are the app’s, which knows what was typed', async function () {
  var ctx = await pin.open();
  function asks(type) {
    var ev = new ctx.win.InputEvent('beforeinput', { bubbles: true, cancelable: true, inputType: type });
    box(ctx).dispatchEvent(ev);
    return ev.defaultPrevented;
  }
  show(ctx, M);
  caretAt(ctx, 8, true);
  pin.browserTypes(ctx, 'insertText', 'x');
  var typed = texts(ctx)[0];
  assert.notEqual(typed, M);
  assert.equal(asks('historyUndo'), true);
  assert.equal(texts(ctx)[0], M);
  assert.equal(asks('historyRedo'), true);
  assert.equal(texts(ctx)[0], typed);
  asks('historyUndo');
  ctx.state.undoStack.length = 0;
  assert.equal(asks('historyUndo'), true, 'nothing left to undo: the browser’s own would take letters by where they were');
  assert.equal(texts(ctx)[0], M);
  await pin.close(ctx);
});

test('straight after a line break that ghosted words end at, with a piece next, the caret has a place of its own: a browser would type on the line before', async function () {
  var ctx = await pin.open();
  function heldAfterBreak(md) {
    show(ctx, md);
    box(ctx).focus();
    var line = box(ctx).querySelector('.wo-br');
    ctx.win.getSelection().collapse(box(ctx), Array.from(box(ctx).childNodes).indexOf(line) + 1);
    ctx.doc.dispatchEvent(new ctx.win.Event('selectionchange'));
    var sel = ctx.win.getSelection();
    return sel.focusNode.nodeType === 3 && sel.focusNode.previousSibling === line && sel.focusNode.data === '\u200B';
  }
  assert.equal(heldAfterBreak('{~~one~~}\\\n^[note] two'), true);
  assert.equal(heldAfterBreak('{~~one~~}\\\ntwo'), false, 'a letter next is enough');
  assert.equal(heldAfterBreak('one\\\n^[note] two'), false, 'nothing ghosted');
  assert.equal(texts(ctx)[0], 'one\\\n^[note] two');
  await pin.close(ctx);
});

test('a word composed between two ghosts that touch, or in one of them, and taken back, leaves them two; the word between two deleted so makes them one', async function () {
  var ctx = await pin.open();
  function says(type) { ctx.doc.activeElement.dispatchEvent(new ctx.win.CompositionEvent(type, { bubbles: true })); }
  /** The word at the caret composed, and deleted as it was: the letters before the caret go. */
  function takenBack(md, at, inside, count) {
    show(ctx, md);
    caretAt(ctx, at, inside);
    says('compositionstart');
    if (!count) pin.browserTypes(ctx, 'insertCompositionText', 'a', { composing: true });
    var sel = ctx.win.getSelection();
    sel.focusNode.deleteData(sel.focusOffset - (count || 1), count || 1);
    box(ctx).dispatchEvent(new ctx.win.InputEvent('input', { bubbles: true, isComposing: true, inputType: 'insertCompositionText', data: '' }));
    says('compositionend');
    return texts(ctx)[0];
  }
  assert.equal(takenBack('{~~one~~}{~~two~~}', 3, false), '{~~one~~}{~~two~~}');
  assert.equal(takenBack('{~~one~~}{~~two~~}', 2, true), '{~~one~~}{~~two~~}');
  assert.equal(takenBack('{~~one~~}ab{~~two~~}', 5, false, 2), '{~~onetwo~~}');
  await pin.close(ctx);
});

test('a keyboard that says of a deletion only once it is done, and took the page’s own space for the letter: the letter goes', async function () {
  var ctx = await pin.open();
  function deletes(place) {
    show(ctx, M);
    caretAt(ctx, place[0], place[1]);
    var sel = ctx.win.getSelection();
    box(ctx).dispatchEvent(new ctx.win.InputEvent('beforeinput', { bubbles: true, cancelable: false, inputType: 'deleteContentBackward' }));
    sel.focusNode.deleteData(sel.focusOffset - 1, 1);
    box(ctx).dispatchEvent(new ctx.win.InputEvent('input', { bubbles: true, inputType: 'deleteContentBackward' }));
    return marked(ctx);
  }
  assert.equal(deletes([11, false]), 'front {~~ghos¦~~} and');
  assert.equal(deletes([6, true]), 'front¦{~~ghost~~} and');
  assert.equal(deletes([8, true]), 'front {~~g¦ost~~} and', 'a letter it did take is enough');
  show(ctx, M);
  caretAt(ctx, 6, true);
  var sel = ctx.win.getSelection();
  box(ctx).dispatchEvent(new ctx.win.InputEvent('beforeinput', { bubbles: true, cancelable: false, inputType: 'deleteContentForward' }));
  sel.focusNode.deleteData(sel.focusOffset, 1);
  box(ctx).dispatchEvent(new ctx.win.InputEvent('input', { bubbles: true, inputType: 'deleteContentForward' }));
  assert.equal(marked(ctx), 'front {~~¦host~~} and');
  await pin.close(ctx);
});

test('pasted in ghosted words, letters, an address and the page’s own words are ghosted too', async function () {
  var ctx = await pin.open();
  function pasted(text, from, to) {
    show(ctx, M);
    if (to) choose(ctx, from, to);
    else caretAt(ctx, from[0], from[1]);
    var ev = new ctx.win.Event('paste', { bubbles: true, cancelable: true });
    ev.clipboardData = { getData: function (type) { return type === 'text/plain' ? text : ''; }, items: [], types: ['text/plain'] };
    ctx.doc.activeElement.dispatchEvent(ev);
    return marked(ctx);
  }
  assert.equal(pasted('a ~~} {b || c}', [8, true]), 'front {~~gha \\~\\~} {b \\|\\| c}¦ost~~} and');
  assert.equal(pasted('**new**', [6, true], [11, true]), 'front {~~**new¦**~~} and');
  assert.equal(pasted('new', [6, false]), 'front new¦{~~ghost~~} and');
  assert.equal(pasted('https://example.com/a', [7, true], [9, true]), 'front {~~g[ho¦](https://example.com/a)st~~} and');
  assert.equal(pasted('one\n\ntwo\n\nthree', [8, true]), 'front {~~ghone~~} ¶ two ¶ {~~three¦ost~~} and');
  assert.equal(ctx.App.getDoc().blocks[1].ghosted, true, 'a paragraph between them is ghosted whole');
  assert.equal(pasted('new', [3, false], [8, true]), 'fronew¦{~~ost~~} and');
  await pin.close(ctx);
});

test('in Write ghosted words can’t be typed in; the caret leaves them when the view changes', async function () {
  var ctx = await pin.open();
  function locked() { return Array.from(pin.page(ctx).querySelectorAll('.wo-ghost'), function (g) { return g.getAttribute('contenteditable'); }); }
  show(ctx, M);
  caretAt(ctx, 8, true);
  assert.deepEqual(locked(), [null]);
  ctx.App.setViewMode('write');
  assert.deepEqual(locked(), ['false']);
  assert.equal(ctx.win.getSelection().focusNode.parentElement.closest('.wo-ghost'), null);
  assert.equal(pin.page(ctx).querySelector('.is-in'), null);
  ctx.App.setViewMode('review');
  assert.deepEqual(locked(), [null]);
  await pin.close(ctx);
});

test('Undo and Redo put the caret back with the words, a run of typing one step, in any paragraph', async function () {
  var ctx = await pin.open();
  function caret() { return JSON.parse(JSON.stringify(ctx.app.caretUi.placeNow())); }
  show(ctx, [M, 'plain words']);
  caretAt(ctx, 8, true);
  keys(ctx, ['x', 'y', 'z']);
  ctx.App.performUndo();
  assert.deepEqual([texts(ctx)[0], caret()], [M, { blockId: 'b0', at: 8, inside: true }]);
  ctx.App.performRedo();
  assert.deepEqual([texts(ctx)[0], caret()], ['front {~~ghxyzost~~} and', { blockId: 'b0', at: 11, inside: true }]);
  show(ctx, [M, 'plain words']);
  caretAt(ctx, 5, false, 1);
  keys(ctx, ['x', 'y']);
  ctx.App.performUndo();
  assert.deepEqual([texts(ctx)[1], caret()], ['plain words', { blockId: 'b1', at: 5, inside: false }]);
  // With the focus elsewhere, it is left there: a phone's keyboard isn't raised.
  ctx.doc.activeElement.blur();
  ctx.App.performRedo();
  assert.equal(ctx.doc.activeElement, ctx.doc.body);
  await pin.close(ctx);
});

test('words cut out of ghosted words leave the rest, and are ghosted where they go', async function () {
  var ctx = await pin.open();
  function clip(type, text) {
    var ev = new ctx.win.Event(type, { bubbles: true, cancelable: true });
    var held = { 'text/plain': text || '' };
    ev.clipboardData = { setData: function (kind, value) { held[kind] = value; }, getData: function (kind) { return held[kind] || ''; }, items: [], types: ['text/plain', 'text/html'] };
    ctx.doc.activeElement.dispatchEvent(ev);
    return { taken: ev.defaultPrevented, words: held['text/plain'] };
  }
  show(ctx, M);
  choose(ctx, [7, true], [9, true]);
  if (!clip('cut').taken) ahead(ctx, 'deleteByCut');
  assert.equal(texts(ctx)[0], 'front {~~gst~~} and');
  caretAt(ctx, 13, false);
  clip('paste', 'ho');
  assert.equal(texts(ctx)[0], 'front {~~gst~~} and{~~ho~~}');
  caretAt(ctx, 7, true);
  clip('paste', 'ho');
  assert.equal(texts(ctx)[0], 'front {~~ghost~~} and{~~ho~~}');
  // Put back beside the rest of them, they are one again.
  show(ctx, 'a {~~b [@smith2000] c~~} d');
  choose(ctx, [0, false], [5, true]);
  if (!clip('cut').taken) ahead(ctx, 'deleteByCut');
  assert.equal(texts(ctx)[0], '{~~ c~~} d');
  clip('paste', ctx.win.WriteOnClips ? 'a b (smith2000?)' : '');
  assert.equal(texts(ctx)[0], 'a {~~b [@smith2000] c~~} d');
  await pin.close(ctx);
});
