'use strict';

// The drawn caret at a full line, and a press past a paragraph whose note is out of sight (stream #420), in jsdom,
// which has no layout: the places it would measure are given here. Real lines, keys and touch are in
// tests/line-end.journey.test.js.
var test = require('node:test');
var assert = require('node:assert/strict');
var appDom = require('./helpers/app-dom.js');

async function open(md) {
  var ctx = appDom.open();
  await ctx.App.getState().recoveryReady;
  var piece = ctx.Core.parseWorkingMarkdown(md, { title: 'Report' });
  ctx.App.getState().docs.unshift(piece);
  ctx.App.switchDraft(piece.id);
  ctx.doc.activeElement.blur();
  ctx.App.setViewMode('write');
  return ctx;
}

function box(ctx, i) { return ctx.doc.querySelectorAll('#editorContainer .wo-editable')[i]; }

/** The column is 0 to 200 wide; the browser's caret is at `x`. */
function layout(ctx, x) {
  ctx.win.Element.prototype.getBoundingClientRect = function () { return { left: 0, top: 0, right: 200, bottom: 20, width: 200, height: 20 }; };
  ctx.win.Range.prototype.getClientRects = function () { return [{ left: x, right: x, top: 2, bottom: 18, height: 16 }]; };
}

/** The caret at the end of a place, after what `typed` adds there. */
function caretAtEnd(ctx, el, typed) {
  el.focus();
  if (typed) el.appendChild(ctx.doc.createTextNode(typed));
  var range = ctx.doc.createRange();
  range.selectNodeContents(el);
  range.collapse(false);
  var sel = ctx.win.getSelection();
  sel.removeAllRanges();
  sel.addRange(range);
  ctx.doc.dispatchEvent(new ctx.win.Event('selectionchange'));
}

test('past the column after a space, the caret is drawn and the browser\'s made clear; back in it, both are as before', async function () {
  var ctx = await open('Full line');
  var el = box(ctx, 0);
  layout(ctx, 210);
  caretAtEnd(ctx, el, ' ');
  assert.equal(ctx.doc.querySelectorAll('.wo-hung-caret').length, 1);
  assert.ok(el.classList.contains('is-hung'));
  assert.notEqual(el.style.paddingBottom, '', 'room for the line it is drawn on');
  layout(ctx, 100);
  ctx.win.dispatchEvent(new ctx.win.Event('resize'));
  assert.equal(ctx.doc.querySelectorAll('.wo-hung-caret').length, 0);
  assert.ok(!el.classList.contains('is-hung'));
  assert.equal(el.style.paddingBottom, '');
  await appDom.closeApp(ctx.dom);
});

test('after a letter, or with words chosen, none is drawn', async function () {
  var ctx = await open('Full line');
  var el = box(ctx, 0);
  layout(ctx, 210);
  caretAtEnd(ctx, el);
  assert.equal(ctx.doc.querySelector('.wo-hung-caret'), null);
  ctx.win.getSelection().selectAllChildren(el);
  ctx.doc.dispatchEvent(new ctx.win.Event('selectionchange'));
  assert.equal(ctx.doc.querySelector('.wo-hung-caret'), null);
  await appDom.closeApp(ctx.dom);
});

/** A press at (x, y) on a block, over, with the caret left before the note as a browser leaves it. */
async function pressAt(ctx, el, x, y) {
  var down = new ctx.win.MouseEvent('pointerdown', { bubbles: true, clientX: x, clientY: y });
  el.dispatchEvent(down);
  el.focus();
  var walker = ctx.doc.createTreeWalker(el, 4);
  var first = walker.nextNode();
  ctx.win.getSelection().collapse(first, first.data.trimEnd().length);
  el.dispatchEvent(new ctx.win.MouseEvent('pointerup', { bubbles: true }));
  await new Promise(function (done) { ctx.win.setTimeout(done, 30); });
}

function caretBefore(ctx, el) {
  var range = ctx.win.getSelection().getRangeAt(0).cloneRange();
  range.setStart(el, 0);
  return range.toString();
}

test('a press past the words of a paragraph with a note out of sight puts the caret at its end, and one inside them doesn\'t', async function () {
  for (var [x, want] of [[190, 'A glossary [? Coll]'], [50, 'A glossary']]) {
    var ctx = await open('A glossary [? Coll]');
    ctx.win.Range.prototype.getClientRects = function () { return [{ left: 0, right: 100, top: 2, bottom: 18, height: 16 }]; };
    var el = box(ctx, 0);
    await pressAt(ctx, el, x, 10);
    assert.equal(caretBefore(ctx, el), want);
    await appDom.closeApp(ctx.dom);
  }
});
