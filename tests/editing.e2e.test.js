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
