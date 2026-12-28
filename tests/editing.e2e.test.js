'use strict';

// Typing in a paragraph (src/editing-ui.js): what tests/editing-stored.e2e.test.js, which goes by chance, does
// not reach or would not show, each told by itself.
var test = require('node:test');
var assert = require('node:assert/strict');
var pin = require('./helpers/editing-pin.js');

var ctx = null;
test.before(async function () { ctx = await pin.open(); });

function block(id, type, takes) { return { id: id, type: type, variants: [].concat(takes), activeVariant: 0 }; }

function show(blocks) { pin.show(ctx, { blocks: blocks, meta: {} }, 1, false); }

function on(row) { return pin.editables(ctx)[row]; }

/** The caret, or a selection, in the paragraph's first text. */
function select(row, from, to) {
  var text = on(row).firstChild;
  on(row).focus();
  pin.select(ctx, { node: text, offset: from }, { node: text, offset: to === undefined ? from : to });
}

function words() { return Array.from(ctx.App.getDoc().blocks, function (b) { return b.variants[b.activeVariant]; }); }

function says(node, type, how) {
  var ev = new ctx.win.Event(type, { bubbles: true, cancelable: true });
  Object.assign(ev, how);
  node.dispatchEvent(ev);
  return ev;
}

test('a hidden space goes only when the caret is alone by letters, and the browser\'s other joiner is no letter', function () {
  show([block('a', 'p', 'gulls')]);
  on(0).firstChild.nodeValue = 'gu\u200Blls';
  select(0, 1, 4);
  says(on(0), 'input');
  assert.equal(on(0).textContent, 'gu\u200Blls'); // it would lose what is chosen
  select(0, 4);
  says(on(0), 'input');
  assert.equal(on(0).textContent, 'gulls');
  assert.equal(ctx.win.getSelection().anchorOffset, 3);
  assert.deepEqual(words(), ['gulls']);

  on(0).textContent = '\u2060\u200B';
  select(0, 2);
  says(on(0), 'input');
  assert.equal(on(0).textContent, '\u2060\u200B'); // nothing is typed there yet
});

test('a pasted thing that says it is a picture and gives no file is left to the browser', async function () {
  show([block('a', 'p', 'gulls')]);
  select(0, 2);
  var ev = says(on(0), 'paste', { clipboardData: { types: [], items: [{ kind: 'file', type: 'image/png', getAsFile: function () { return null; } }], getData: function () { return ''; } } });
  await pin.settled();
  assert.equal(ev.defaultPrevented, false);
  assert.deepEqual(ctx.doc.querySelectorAll('.wo-toast').length, 0);
});

test('a first heading that is ghosted doesn\'t name the draft as it is typed in', function () {
  show([Object.assign(block('a', 'h1', 'Quay'), { ghosted: true }), block('b', 'p', 'gulls')]);
  select(0, 4);
  pin.browserTypes(ctx, 'insertText', 's');
  assert.deepEqual(words(), ['Quays', 'gulls']);
  assert.equal(ctx.App.getDoc().title, 'Harbour');
});

test('two dashes left at the caret by deleting what followed them stay two', function () {
  show([block('a', 'p', 'late--x')]);
  select(0, 6, 7);
  pin.browserTypes(ctx, 'deleteContentBackward');
  assert.deepEqual(words(), ['late--']);
});

test('the takes list\'s row says the paragraph\'s words as they are typed, as tall as they need, but not while it is hidden or typed in', function () {
  show([block('a', 'p', ['gulls', 'terns'])]);
  Object.defineProperty(ctx.win.HTMLTextAreaElement.prototype, 'scrollHeight', { configurable: true, get: function () { return 20 + this.value.length; } });
  ctx.app.openBlockAltPopover('a', on(0));
  var row = ctx.doc.querySelector('#altOptionsList .wo-alt-option-row.is-active .wo-alt-option-input');
  function types(text) {
    on(0).textContent = text;
    says(on(0), 'input');
    return row.value;
  }
  on(0).focus();
  assert.equal(types('gulls wait'), 'gulls wait');
  assert.equal(parseInt(row.style.height, 10) >= 30, true, row.style.height);
  row.focus();
  assert.equal(types('gulls waited'), 'gulls wait');
  on(0).focus();
  pin.byId(ctx, 'altPopover').classList.add('wo-hidden');
  assert.equal(types('gulls waited here'), 'gulls wait');
});

test('a change told of by a paragraph just taken off the page is stored all the same', function () {
  show([block('a', 'p', 'gulls')]);
  var loose = on(0);
  loose.remove();
  loose.textContent = 'gulls waited';
  says(loose, 'input');
  assert.deepEqual(words(), ['gulls waited']);
});

test('a drop that carries no list of files is not a picture\'s', function () {
  show([block('a', 'p', 'gulls')]);
  var threw = 0;
  function heard() { threw += 1; }
  ctx.win.addEventListener('error', heard);
  says(on(0), 'drop', { dataTransfer: { files: null, types: [], getData: function () { return ''; } } });
  ctx.win.removeEventListener('error', heard);
  assert.equal(threw, 0);
});

/* ---- typing-fixes-2 (stream #188): in Chromium, tests/typing-fixes.journey.test.js ---- */

function clipboard(text, html, name) {
  var file = new ctx.win.File(['x'], name || 'image.png', { type: 'image/png' });
  var held = { 'text/plain': text, 'text/html': html };
  return { clipboardData: { types: [], items: [{ kind: 'file', type: 'image/png', getAsFile: function () { return file; } }], getData: function (type) { return held[type] || ''; } } };
}

async function pasted(given) {
  show([block('a', 'p', 'gulls')]);
  select(0, 5);
  says(on(0), 'paste', given);
  for (var i = 0; i < 50 && words().join() === 'gulls'; i += 1) await new Promise(function (done) { setTimeout(done, 10); }); // a picture is read first
  return words().map(function (one) { return one.replace(/!\[.*?\]\(.*?\)/, '(picture)'); });
}

test('a picture pasted with words is only of them; with its address, its file\'s name or an img, it is the picture', async function () {
  assert.deepEqual(await pasted(clipboard(' wait', '<p> wait</p>')), ['gulls wait']);
  assert.deepEqual(await pasted(clipboard(' wait', '')), ['gulls wait']);
  assert.deepEqual(await pasted(clipboard('', '<img src="https://example.com/a.png">')), ['gulls', '(picture)']);
  assert.deepEqual(await pasted(clipboard('tern.png', '', 'tern.png')), ['gulls', '(picture)']);
});

test('--- in a paragraph with other takes makes the rule below it, one step for Undo', async function () {
  show([block('a', 'p', ['--', 'Other.'])]);
  select(0, 2);
  on(0).textContent = '--';
  select(0, 2);
  pin.browserTypes(ctx, 'insertText', '-');
  var after = Array.from(ctx.App.getDoc().blocks, function (b) { return [b.type].concat(Array.from(b.variants)); });
  assert.deepEqual(after, [['p', '', 'Other.'], ['hr', '---'], ['p', '']]);
  assert.match(ctx.doc.querySelector('.wo-toast').textContent, /keeps its other takes/);
  assert.equal(ctx.state.undoStack.length, 1);
  ctx.App.performUndo();
  assert.deepEqual(Array.from(ctx.App.getDoc().blocks[0].variants), ['--', 'Other.']);
  assert.equal(ctx.App.getDoc().blocks.length, 1);
  await ctx.app.saveToStorage(); // the one Undo began is done with the window
});

test('marks an input method composes make the paragraph what they say once the word is done, and not before', function () {
  function composes(text, at) {
    show([block('a', 'p', '')]);
    on(0).textContent = text;
    select(0, at);
    says(on(0), 'input', { isComposing: true, inputType: 'insertCompositionText' });
    assert.equal(ctx.App.getDoc().blocks[0].type, 'p');
    says(on(0), 'compositionend');
    return [ctx.App.getDoc().blocks[0].type, words()[0], ctx.app.caretOffsetIn(on(0))];
  }
  assert.deepEqual(composes('- b', 3), ['ul', 'b', 1]);
  assert.deepEqual(composes('- b', 0), ['ul', 'b', 0]);
  assert.deepEqual(composes('b', 1), ['p', 'b', 1]);
  assert.deepEqual(composes('---', 3), ['hr', '---', 0]);
  show([block('a', 'h2', '- b')]);
  says(on(0), 'compositionend');
  assert.equal(ctx.App.getDoc().blocks[0].type, 'h2');
});

test('a hidden space stays while a word is composed beside it, and goes once it is done; a caret left in a piece comes out of it', function () {
  show([block('a', 'p', '{a || b} after')]);
  var text = on(0).firstChild;
  assert.equal(text.nodeValue, '\u200B');
  text.nodeValue = '\u200Bh';
  ctx.win.getSelection().collapse(text, 2);
  says(on(0), 'input', { isComposing: true, inputType: 'insertCompositionText' });
  assert.equal(text.nodeValue, '\u200Bh');
  assert.equal(words()[0], 'h{a || b} after');
  says(on(0), 'compositionend');
  assert.equal(text.nodeValue, 'h');

  var take = on(0).querySelector('.wo-alt');
  var label = take.querySelector('.wo-alt-label').firstChild;
  [[1, 2], [0, 1]].forEach(function (way) { // after its letters, or before them
    ctx.win.getSelection().collapse(label, way[0]);
    says(on(0), 'compositionend');
    var sel = ctx.win.getSelection();
    assert.deepEqual([sel.anchorNode === on(0), sel.anchorOffset], [true, way[1]]);
  });
  ctx.win.getSelection().removeAllRanges();
  says(on(0), 'compositionend');
  assert.equal(words()[0], 'h{a || b} after');
});

test('a heading\'s marks before words already there name the draft; those of a second paragraph don\'t', function () {
  ['a', 'b'].forEach(function (id, row) {
    show([block('a', 'p', 'Quay'), block('b', 'p', 'Quay')]);
    on(row).textContent = '# Quay';
    select(row, 2);
    says(on(row), 'input', { inputType: 'insertText' });
    assert.equal(ctx.App.getDoc().blocks[row].type, 'h1');
    assert.equal(ctx.App.getDoc().title, row ? 'Harbour' : 'Quay');
  });
});
