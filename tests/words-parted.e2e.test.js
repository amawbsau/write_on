'use strict';

// HTML the page never draws, left in a paragraph by the browser (stream #188, drop-words): its own menu,
// dictation, a drag by touch, its undo. Where a block element or a plain br parts two words on the page,
// they are read back parted (src/inline-read-ui.js); a br a browser leaves beside words is still nothing.
var test = require('node:test');
var assert = require('node:assert/strict');
var appDom = require('./helpers/app-dom.js');

var TABLE = '| Boat | Berth |\n| --- | --- |\n| Curlew | 4 |';

async function withBlock(type, text, run) {
  var doc = {
    id: 'doc-a', title: 'Parted', updatedAt: 2, overflow: [],
    blocks: [{ id: 'b0', type: type, variants: [text], activeVariant: 0 }, { id: 'b1', type: 'p', variants: ['End.'], activeVariant: 0 }]
  };
  var ctx = appDom.open({ drafts: [doc] });
  try {
    await appDom.settle(ctx);
    await run(ctx, ctx.doc.querySelector('#editorContainer .wo-editable'));
  } finally {
    await appDom.closeApp(ctx.dom);
  }
}

function stored(ctx) {
  var block = ctx.App.getDoc().blocks[0];
  return block.variants[block.activeVariant];
}

function input(ctx, box, type) {
  box.dispatchEvent(new ctx.win.InputEvent('input', { bubbles: true, inputType: type || 'insertFromDrop' }));
}

/** What is stored once the browser has left this HTML in the paragraph. */
function storedOf(ctx, editable, html) {
  editable.innerHTML = html;
  input(ctx, editable);
  return stored(ctx);
}

var PIECE = '<span class="wo-ghost" data-ghost-text="gone">gone</span>';

test('words a block element or a plain br parts are stored parted', async function () {
  await withBlock('p', 'Word.', async function (ctx, editable) {
    [
      ['<p>One end</p><p>Two start</p>', 'One end Two start'],
      ['One<div>two</div>three', 'One two three'],
      ['One<br>two<br><br>three', 'One two three'],
      ['<ul><li>one</li><li><em>two</em></li></ul>', 'one *two*'],
      ['<h2>Head<br></h2>words', 'Head words'],
      ['<table><tbody><tr><td>x</td><td>y</td></tr></tbody></table>', 'x y'],
      ['<b>One<br>two</b>', '**One two**'],
      ['<a class="wo-link" data-href="https://e.com/">one<br>two</a>', '[one two](https://e.com/)'],
      ['One<div>' + PIECE + '</div>two', 'One {~~gone~~} two'],
      ['One<div><br></div><p>\u200B</p>two', 'One two']
    ].forEach(function (pair) { assert.equal(storedOf(ctx, editable, pair[0]), pair[1], pair[0]); });
  });
});

test('what a browser leaves while someone types is stored as it was', async function () {
  await withBlock('p', 'Word.', async function (ctx, editable) {
    [
      ['Word<br>', 'Word'],
      ['<br>Word', 'Word'],
      ['<div>Word</div>', 'Word'],
      ['<div><br></div>', ''],
      ['Word <br>two', 'Word two'],
      ['Word<br> two', 'Word two'],
      ['Word<br>\u00A0two', 'Word\u00A0two'],
      ['One<br class="wo-br"><br>two', 'One\\\ntwo'],
      ['One<br><br class="wo-br">two', 'One\\\ntwo'],
      ['<span>One</span><b>two</b>', 'One**two**']
    ].forEach(function (pair) { assert.equal(storedOf(ctx, editable, pair[0]), pair[1], pair[0]); });
  });
});

test('a paragraph cut at a place where the browser parted two words keeps them parted', async function () {
  await withBlock('p', 'Word.', async function (ctx, editable) {
    editable.innerHTML = 'One<div>two</div>';
    var range = ctx.doc.createRange();
    range.selectNodeContents(editable.querySelector('div'));
    ctx.state = ctx.App.getState();
    ctx.state.selectionState = { blockId: 'b0', text: 'two', range: range, editable: editable };
    ctx.App.runCommand({ run: 'bold' });
    assert.equal(stored(ctx), 'One **two**');
  });
});

test('lines the browser puts in a code block stay lines, whatever holds them', async function () {
  await withBlock('code', 'x', async function (ctx, editable) {
    [
      ['a<div>b</div>', 'a\nb'],
      ['<h2>a</h2><ul><li>b</li><li>c</li></ul>', 'a\nb\nc'],
      ['a<div>b</div>c', 'a\nb\nc'],
      ['a<br>b\n', 'a\nb'],
      ['<div>a\n</div>b', 'a\nb'],
      ['<div>a</div>\n', 'a']
    ].forEach(function (pair) { assert.equal(storedOf(ctx, editable, pair[0]), pair[1], pair[0]); });
  });
});

test('words the browser parts in a table\'s cell are stored parted', async function () {
  await withBlock('table', TABLE, async function (ctx) {
    var cell = ctx.doc.querySelector('.wo-cell[data-r="1"][data-c="0"]');
    cell.focus();
    cell.innerHTML = '<p>One end</p><p>Two start</p>';
    input(ctx, cell);
    assert.match(stored(ctx), /\| One end Two start \| 4 \|/);
  });
});
