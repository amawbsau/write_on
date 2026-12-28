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
