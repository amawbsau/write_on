'use strict';

// The keys that part and join paragraphs (stream #188, typing-fixes: src/paragraph-breaks-ui.js) in jsdom: each
// case is a draft, what is chosen in it, a key, and the draft after it, by both roads a key comes: by name, and
// as `beforeinput` alone, as a phone's keyboard may send it. tests/paragraph-breaks.journey.test.js holds them
// in Chromium, with a rule on made-up drafts.
var test = require('node:test');
var assert = require('node:assert/strict');
var pin = require('./helpers/editing-pin.js');

var INPUTS = { Enter: 'insertParagraph', 'Shift+Enter': 'insertLineBreak', Backspace: 'deleteContentBackward', Delete: 'deleteContentForward' };
var ROADS = { 'by name': byName, 'as beforeinput': byInput };
var GHOSTED = { id: 'g', type: 'p', variants: ['Gone.'], activeVariant: 0, ghosted: true };

function byName(ctx, key) {
  var name = key.split('+').pop();
  return pin.press(ctx, name, { shiftKey: name !== key }) || byInput(ctx, key);
}

/** What the browser says ahead of a change, with `over`, the range it is about to delete. Whether the page took it. */
function byInput(ctx, key, over, how) {
  var ev = new ctx.win.InputEvent('beforeinput', Object.assign({ bubbles: true, cancelable: true, inputType: INPUTS[key] || key }, how));
  if (over) ev.getTargetRanges = function () { return over; };
  ctx.doc.activeElement.dispatchEvent(ev);
  return ev.defaultPrevented;
}

function show(ctx, blocks, mode) {
  ctx.App.setViewMode(mode || 'review');
  pin.show(ctx, { meta: {}, blocks: blocks.map(function (b, i) {
    return Array.isArray(b) ? { id: 'b' + i, type: b[0], variants: b.slice(1), activeVariant: 0 } : b;
  }) }, 1, false);
}

/** A place in a paragraph: so many letters into its text, or -1, its very end. */
function place(ctx, n, letters) {
  var id = ctx.App.getDoc().blocks[n].id;
  var root = pin.page(ctx).querySelector('.wo-editable[data-block-id="' + id + '"]');
  if (letters === -1) return { node: root, offset: root.childNodes.length };
  var at = pin.textsIn(root).find(function (node) {
    if (letters <= node.length) return true;
    letters -= node.length;
    return false;
  });
  return { node: at || root, offset: at ? letters : 0 };
}

function choose(ctx, n, from, to) {
  var at = place(ctx, n, from);
  var end = to === undefined ? at : place(ctx, n, to);
  var on = at.node.nodeType === 1 ? at.node : at.node.parentElement;
  on.closest('.wo-editable').focus();
  pin.select(ctx, at, end);
}

/** The draft, with `|` typed at the caret when there is one in it. */
function draft(ctx, typed) {
  if (typed) pin.browserTypes(ctx, 'insertText', '|');
  return ctx.App.getDoc().blocks.map(function (b) { return [b.type].concat(b.variants); });
}

function said(ctx) { return pin.byId(ctx, 'toastContainer').textContent; }

// [what, the draft, what is chosen: paragraph, from, to; the key, the draft after it, what is said, the view]
var CASES = [
  ['takes are never joined away', [['p', 'One.'], ['p', 'Shown.', 'Other.']], [1, 0], 'Backspace', [['p', 'One.'], ['p', '|Shown.', 'Other.']], /other takes/],
  ['takes move up into an empty paragraph', [['h2', ''], ['p', 'Shown.', 'Other.']], [1, 0], 'Backspace', [['h2', '|Shown.', 'Other.']]],
  ['the caret where two paragraphs met', [['p', 'One **two**', 'Else.'], ['p', '**three** four']], [1, 0], 'Backspace', [['p', 'One **two|three** four', 'Else.']]],
  ['the caret after a picture that ends the one above', [['p', 'See ![](https://example.com/a.png)'], ['p', 'it']], [1, 0], 'Backspace', [['p', 'See ![](https://example.com/a.png)|it']]],
  ['words joined to a quotation go inside its marks', [['quote', '“Gulls waited”.'], ['p', ' They did.']], [1, 0], 'Backspace', [['quote', '“Gulls waited.| They did.”']]],
  ['a line break joined to a heading is a space', [['h2', 'One'], ['p', 'two\\\nthree']], [1, 0], 'Backspace', [['h2', 'One|two three']]],
  ['an empty paragraph goes', [['p', 'One.'], ['p', '']], [1, 0], 'Backspace', [['p', 'One.|']]],
  ['words below code join it as they show', [['code', 'x = 1'], ['p', 'Say *this*\\\nnow']], [1, 0], 'Backspace', [['code', 'x = 1|Say this\nnow']]],
  ['words below empty code join it too', [['code', ''], ['p', '**Say**']], [1, 0], 'Backspace', [['code', '|Say']]],
  ['what code can’t hold stays out of it', [['code', 'x = 1'], ['p', 'A {~~ghost~~}']], [1, 0], 'Backspace', [['code', 'x = 1'], ['p', '|A {~~ghost~~}']], /code can’t hold/],
  ['a ghosted paragraph isn’t joined to', [GHOSTED, ['p', 'Two.']], [1, 0], 'Backspace', [['p', 'Gone.'], ['p', '|Two.']], /ghosted/],
  ['one out of sight is stepped over', [['p', 'One.'], GHOSTED, ['p', 'Three.']], [2, 0], 'Backspace', [['p', 'One.|Three.'], ['p', 'Gone.']], null, 'write'],
  ['with only one out of sight above, nothing', [GHOSTED, ['p', 'Two.']], [1, 0], 'Backspace', [['p', 'Gone.'], ['p', '|Two.']], null, 'write'],
  ['nothing joins a rule', [['hr', '---'], ['p', 'Two.']], [1, 0], 'Backspace', [['hr', '---'], ['p', '|Two.']]],
  ['code with marks in it becomes words that show them', [['code', '{a || b}\n*c*', '# d']], [0, 0], 'Backspace', [['p', '|\\{a \\|\\| b\\} \\*c\\*', '\\# d']]],
  ['code without them becomes the same words', [['code', 'x = a * 2;']], [0, 0], 'Backspace', [['p', '|x = a * 2;']]],
  ['a heading becomes a paragraph', [['p', 'One.'], ['h2', 'Two']], [1, 0], 'Backspace', [['p', 'One.'], ['p', '|Two']]],
  ['words chosen in code', [['code', 'let boat = late;']], [0, 8, 4], 'Enter', [['code', 'let \n| = late;']]],
  ['a new line in code', [['code', 'let boat']], [0, 3], 'Shift+Enter', [['code', 'let\n| boat']]],
  ['Enter on the empty last line of code', [['code', 'one\n']], [0, 4], 'Enter', [['code', 'one'], ['p', '|']]],
  ['words chosen in a paragraph', [['p', 'The **old boats** came.', 'Else.']], [0, 8, 13], 'Enter', [['p', 'The **old** ', 'Else.'], ['p', '| came.']]],
  ['all of an item chosen: the list goes on', [['ul', 'An item.']], [0, 0, -1], 'Enter', [['ul', ''], ['ul', '|']]],
  ['an empty item ends its list', [['ul', 'An item.'], ['ul', '']], [1, 0], 'Enter', [['ul', 'An item.'], ['p', '|']]],
  ['words chosen, a line break in their place', [['p', 'One two']], [0, 3, 4], 'Shift+Enter', [['p', 'One\\\n|two']]],
  ['no line break in a heading', [['h2', 'One two']], [0, 3], 'Shift+Enter', [['h2', 'One| two']]],
  ['the caret in a take goes after it', [['p', 'Go {now || later} on']], [0, 5], 'Enter', [['p', 'Go {now || later}'], ['p', '| on']]],
  ['a take chosen in part stays', [['p', 'Go {now || later} on']], [0, 1, 5], 'Enter', [['p', 'G'], ['p', '|{now || later} on']]],
  ['a quotation’s marks go with its words', [['quote', '“Gulls waited”']], [0, 0], 'Enter', [['quote', ''], ['p', '|“Gulls waited”']]],
  ['a quotation’s marks go when its words do', [['quote', '“Gulls”']], [0, 0, -1], 'Enter', [['quote', ''], ['p', '|']]],
  ['ghosted words out of sight stay', [['p', 'Say {~~never~~} now']], [0, 0, 12], 'Enter', [['p', '{~~never~~}'], ['p', '|w']], null, 'write'],
  ['ghosted words in sight are chosen as any are', [['p', 'Say {~~never~~} now']], [0, 0, 12], 'Enter', [['p', ''], ['p', '|w']]],
  ['code begun', [['p', '```js']], [0, -1], 'Enter', [['code', '|']]],
  ['code begun in a paragraph with takes goes below', [['p', '```', 'Say *this*.']], [0, -1], 'Enter', [['p', '', 'Say *this*.'], ['code', '|']], /other takes/],
  ['the marks for code chosen, they go', [['p', '```']], [0, 0, -1], 'Enter', [['p', ''], ['p', '|']]],
  ['a title leads to the empty paragraph under it', [['h1', 'Harbour'], ['p', '']], [0, -1], 'Enter', [['h1', 'Harbour'], ['p', '|']]]
];

Object.keys(ROADS).forEach(function (road) {
  test('what Enter, Shift+Enter and Backspace leave, ' + road + ', and one Undo puts it back', async function (t) {
    var ctx = await pin.open();
    for (var one of CASES) {
      await t.test(one[0], async function () {
        var says = one[5];
        show(ctx, one[1], one[6]);
        var before = pin.scrub(pin.stored(ctx)[0]);
        choose.apply(null, [ctx].concat(one[2]));
        ROADS[road](ctx, one[3]);
        var steps = ctx.state.undoStack.length;
        var changed = pin.scrub(pin.stored(ctx)[0]) !== before;
        if (says) assert.match(said(ctx), says);
        else assert.doesNotMatch(said(ctx), /Not joined|below/);
        if (changed) assert.equal(steps, 1);
        assert.deepEqual(JSON.parse(JSON.stringify(draft(ctx, true))), one[4]);
        ctx.state.undoStack.length = steps;
        if (changed) ctx.App.performUndo();
        if (changed) assert.equal(pin.scrub(pin.stored(ctx)[0]), before);
      });
    }
    await pin.close(ctx);
  });
});

test('a key while a word is being composed, or one the browser won’t give up, is left to it', async function () {
  var ctx = await pin.open();
  show(ctx, [['p', 'One two']]);
  choose(ctx, 0, 3);
  assert.equal(byInput(ctx, 'Enter', null, { cancelable: false }), false);
  assert.equal(byInput(ctx, 'Enter', null, { isComposing: true }), false);
  assert.equal(pin.press(ctx, 'Enter', { ctrlKey: true }), false);
  assert.equal(byInput(ctx, 'insertText'), false);
  assert.deepEqual(JSON.parse(JSON.stringify(draft(ctx))), [['p', 'One two']]);
  await pin.close(ctx);
});

test('Enter with nothing chosen on the page, or with what is chosen beginning above and ending below', async function () {
  var ctx = await pin.open();
  show(ctx, [['p', 'One two']]);
  choose(ctx, 0, 3);
  ctx.win.getSelection().removeAllRanges();
  pin.press(ctx, 'Enter');
  assert.deepEqual(JSON.parse(JSON.stringify(draft(ctx))), [['p', 'One two'], ['p', '']]);
  show(ctx, [['code', 'x = 1']]);
  choose(ctx, 0, 3);
  ctx.win.getSelection().removeAllRanges();
  pin.press(ctx, 'Enter');
  assert.deepEqual(JSON.parse(JSON.stringify(draft(ctx))), [['code', 'x = 1\n']]);
  show(ctx, [['p', 'One'], ['p', 'two'], ['p', 'three']]);
  choose(ctx, 1, 1);
  pin.select(ctx, place(ctx, 0, 1), place(ctx, 2, 1));
  ctx.App.clearMultiBlockSelection();
  pin.page(ctx).querySelector('[data-block-id="b1"].wo-editable').dispatchEvent(new ctx.win.KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }));
  assert.deepEqual(JSON.parse(JSON.stringify(draft(ctx))), [['p', 'One'], ['p', ''], ['p', ''], ['p', 'three']]);
  await pin.close(ctx);
});

test('in Write, letters deleted beside ghosted words leave them; elsewhere the browser deletes', async function () {
  var ctx = await pin.open();
  function rangeOver(from, to) {
    var range = ctx.doc.createRange();
    var a = place(ctx, 0, from);
    var b = place(ctx, 0, to);
    range.setStart(a.node, a.offset);
    range.setEnd(b.node, b.offset);
    return [range];
  }
  show(ctx, [['p', 'Say {~~never~~} now']], 'write');
  choose(ctx, 0, 12);
  assert.equal(byInput(ctx, 'Backspace', rangeOver(2, 12)), true);
  assert.deepEqual(JSON.parse(JSON.stringify(draft(ctx))), [['p', 'Sa{~~never~~}w']]);
  assert.equal(ctx.state.undoStack.length, 1);
  assert.equal(byInput(ctx, 'Backspace', []), false, 'nothing to delete');
  show(ctx, [['p', 'Say {~~never~~} now']]);
  choose(ctx, 0, 12);
  assert.equal(byInput(ctx, 'Backspace', rangeOver(2, 12)), false, 'in Review they are in sight');
  show(ctx, [['p', 'Say now']], 'write');
  choose(ctx, 0, 5);
  assert.equal(byInput(ctx, 'Backspace', rangeOver(4, 5)), false, 'no ghosted words');
  await pin.close(ctx);
});

test('with Source open, Delete and Backspace leave the paragraphs chosen on the page behind it', async function () {
  var ctx = await pin.open();
  ['Delete', 'Backspace'].forEach(function (key) {
    show(ctx, [['p', 'One'], ['p', 'two'], ['p', 'three']]);
    ctx.App.setMultiBlockSelection('b0', 'b1');
    ctx.App.toggleSourceMode();
    ctx.doc.activeElement.blur();
    assert.equal(pin.press(ctx, key), false);
    assert.deepEqual(JSON.parse(JSON.stringify(draft(ctx))), [['p', 'One'], ['p', 'two'], ['p', 'three']]);
    ctx.App.toggleSourceMode();
    ctx.App.setMultiBlockSelection('b0', 'b1');
    assert.equal(pin.press(ctx, key), true, 'on the page they go');
    assert.deepEqual(JSON.parse(JSON.stringify(draft(ctx))), [['p', 'three']]);
  });
  await pin.close(ctx);
});

test('in Write, letters typed over ghosted words out of sight leave them, by a keyboard, a correction or an input method', async function () {
  var ctx = await pin.open();
  var SAY = ['p', 'Say {~~never~~} now'];
  function over(from, to) {
    var a = place(ctx, 0, from);
    var b = place(ctx, 0, to);
    return [{ startContainer: a.node, startOffset: a.offset, endContainer: b.node, endOffset: b.offset }];
  }
  function shown(mode) {
    show(ctx, [SAY], mode || 'write');
    choose(ctx, 0, 0, -1);
  }
  shown();
  assert.equal(byInput(ctx, 'insertText', over(0, -1), { data: 'X' }), true);
  assert.deepEqual(JSON.parse(JSON.stringify(draft(ctx, true))), [['p', '{~~never~~}X|']]);
  ctx.App.performUndo();
  assert.deepEqual(JSON.parse(JSON.stringify(draft(ctx))), [SAY]);

  shown();
  ctx.doc.activeElement.dispatchEvent(new ctx.win.CompositionEvent('compositionstart', { bubbles: true }));
  assert.deepEqual(JSON.parse(JSON.stringify(draft(ctx))), [['p', '{~~never~~}']]);
  ctx.App.performUndo();
  assert.deepEqual(JSON.parse(JSON.stringify(draft(ctx))), [SAY]);

  shown();
  var ev = new ctx.win.InputEvent('beforeinput', { bubbles: true, cancelable: true, inputType: 'insertReplacementText' });
  ev.dataTransfer = { getData: function () { return 'Tell'; } };
  ev.getTargetRanges = function () { return over(0, 3); };
  ctx.doc.activeElement.dispatchEvent(ev);
  assert.deepEqual(JSON.parse(JSON.stringify(draft(ctx))), [['p', 'Tell {~~never~~} now']]);

  // Left to the browser: a caret, something that isn't letters, ghosted words in sight, and none.
  shown();
  assert.equal(byInput(ctx, 'insertText', over(3, 3), { data: 'X' }), false);
  assert.equal(byInput(ctx, 'insertReplacementText', over(0, 3)), false);
  assert.equal(byInput(ctx, 'insertFromPaste', over(0, 3)), false);
  choose(ctx, 0, 3);
  ctx.doc.activeElement.dispatchEvent(new ctx.win.CompositionEvent('compositionstart', { bubbles: true }));
  shown('review');
  assert.equal(byInput(ctx, 'insertText', over(0, -1), { data: 'X' }), false);
  ctx.doc.activeElement.dispatchEvent(new ctx.win.CompositionEvent('compositionstart', { bubbles: true }));
  assert.deepEqual(JSON.parse(JSON.stringify(draft(ctx))), [SAY]);
  await pin.close(ctx);
});

test('in Write, ghosted words out of sight that the browser takes with a word deleted as it was composed are put back', async function () {
  var ctx = await pin.open();
  function says(type) { ctx.doc.activeElement.dispatchEvent(new ctx.win.CompositionEvent(type, { bubbles: true })); }
  function ghosts() { return Array.from(ctx.doc.activeElement.querySelectorAll('.wo-ghost, .wo-ghost-gap')); }
  /** The draft once a word is composed `at` letters in, and `takes`, what the browser takes with it, is done. */
  function after(words, at, takes, mode) {
    show(ctx, [['p', words]], mode || 'write');
    choose(ctx, 0, at);
    says('compositionstart');
    takes(ghosts());
    ctx.doc.activeElement.dispatchEvent(new ctx.win.InputEvent('input', { bubbles: true, isComposing: true, inputType: 'insertCompositionText', data: '' }));
    says('compositionend');
    return stored(ctx)[0][1];
  }
  function all(nodes) { nodes.forEach(function (node) { node.remove(); }); }

  assert.equal(after('One {~~two~~}', 4, all), 'One {~~two~~}');
  assert.equal(after('One {~~two~~}{~~three~~} {~~four~~} five', 4, all), 'One {~~two~~}{~~three~~} {~~four~~} five');
  // What they stood before, or in, went too: after the caret, and at the end when that is nowhere.
  assert.equal(after('One {~~two~~} x', 3, function (nodes) {
    ctx.doc.activeElement.lastChild.remove();
    all(nodes);
  }), 'One {~~two~~}');
  assert.equal(after('One {~~two~~}', 4, function (nodes) {
    ctx.doc.activeElement.lastChild.remove();
    all(nodes);
    ctx.win.getSelection().removeAllRanges();
  }), 'One {~~two~~}');
  // Nothing taken, and ghosted words in sight, which the writer sees go.
  assert.equal(after('One {~~two~~}', 4, function () {}), 'One {~~two~~}');
  assert.equal(after('One {~~two~~}', 4, all, 'review'), 'One ');
  await pin.close(ctx);
});

/* ---- typing-fixes-3 ---- */

/** Words pasted where the selection is, as the browser tells of them. */
function paste(ctx, text) {
  var ev = new ctx.win.Event('paste', { bubbles: true, cancelable: true });
  ev.clipboardData = { items: [], types: ['text/plain'], getData: function (type) { return type === 'text/plain' ? text : ''; } };
  ctx.doc.activeElement.dispatchEvent(ev);
}

function stored(ctx) { return JSON.parse(JSON.stringify(draft(ctx))); }

test('several paragraphs chosen go by a deletion told of as `beforeinput` alone, in a paragraph or a cell; a cut is not one', async function () {
  var ctx = await pin.open();
  ['deleteContentBackward', 'deleteContentForward', 'deleteWordBackward'].forEach(function (type) {
    show(ctx, [['p', 'One'], ['p', 'two'], ['p', 'three']]);
    choose(ctx, 0, 0);
    ctx.App.setMultiBlockSelection('b0', 'b1');
    assert.equal(byInput(ctx, type), true, type);
    assert.deepEqual(stored(ctx), [['p', 'three']]);
    assert.equal(ctx.state.undoStack.length, 1);
  });
  show(ctx, [['p', 'One'], ['p', 'two']]);
  choose(ctx, 0, 0);
  ctx.App.setMultiBlockSelection('b0', 'b1');
  assert.equal(byInput(ctx, 'deleteByCut'), false);
  show(ctx, [['table', '| A |\n|---|\n| y |'], ['p', 'two'], ['p', 'three']]);
  pin.page(ctx).querySelector('.wo-cell').focus();
  assert.equal(byInput(ctx, 'deleteContentBackward'), false, 'one letter is the browser’s');
  ctx.App.setMultiBlockSelection('b0', 'b1');
  assert.equal(byInput(ctx, 'deleteContentBackward'), true);
  assert.deepEqual(stored(ctx), [['p', 'three']]);
  await pin.close(ctx);
});

test('in Write, words pasted over ghosted words out of sight leave them; what is pasted keeps its kind', async function () {
  var ctx = await pin.open();
  var SAY = ['p', 'Say {~~never~~} now'];
  function pasted(text, from, to, mode) {
    show(ctx, [SAY], mode || 'write');
    choose(ctx, 0, from, to);
    paste(ctx, text);
    return stored(ctx);
  }
  assert.deepEqual(pasted('X', 0, -1), [['p', '{~~never~~}X']]);
  ctx.App.performUndo();
  assert.deepEqual(stored(ctx), [SAY]);
  assert.deepEqual(pasted('X', 2, 12), [['p', 'Sa{~~never~~}Xw']]);
  assert.deepEqual(pasted('# T\n\nx', 0, -1), [['h1', '{~~never~~}T'], ['p', 'x']]);
  assert.deepEqual(pasted('# T\n\nx', 2, -1), [['p', 'Sa{~~never~~}T'], ['p', 'x']]);
  assert.deepEqual(pasted('---\n\nx', 0, -1), [['p', '{~~never~~}'], ['hr', '---'], ['p', 'x']]);
  assert.deepEqual(pasted('https://example.com', 0, -1), [['p', '[Say {~~never~~} now](https://example.com)']]);
  assert.deepEqual(pasted('X', 0, -1, 'review'), [['p', 'X']], 'in sight, they are replaced');
  await pin.close(ctx);
});

test('in Write, words typed, composed or pasted over ghosted words in a table’s cell leave them', async function () {
  var ctx = await pin.open();
  function cell(from, to, mode) {
    show(ctx, [['table', '| A |\n|---|\n| Say {~~never~~} now |']], mode || 'write');
    var box = pin.page(ctx).querySelector('.wo-cell[data-r="1"]');
    box.focus();
    pin.select(ctx, { node: box.firstChild, offset: from }, { node: box.firstChild, offset: to });
    return box;
  }
  function row() { return ctx.App.getDoc().blocks[0].variants[0].split('\n')[2]; }
  cell(0, 19);
  assert.equal(byInput(ctx, 'insertText', null, { data: 'X' }), true);
  assert.equal(row(), '| {~~never~~}X |');
  ctx.App.performUndo();
  assert.equal(row(), '| Say {~~never~~} now |');
  cell(0, 19);
  paste(ctx, 'two\nlines');
  assert.equal(row(), '| {~~never~~}two lines |');
  cell(2, 17).dispatchEvent(new ctx.win.CompositionEvent('compositionstart', { bubbles: true }));
  assert.equal(row(), '| Sa{~~never~~}ow |');
  cell(4, 15).dispatchEvent(new ctx.win.CompositionEvent('compositionstart', { bubbles: true }));
  assert.equal(row(), '| Say {~~never~~} now |', 'chosen by themselves: the browser’s');
  cell(0, 19, 'review');
  assert.equal(byInput(ctx, 'insertText', null, { data: 'X' }), false);
  cell(3, 3);
  assert.equal(byInput(ctx, 'insertText', null, { data: 'X' }), false);
  assert.equal(byInput(ctx, 'deleteContentBackward'), false);
  await pin.close(ctx);
});
