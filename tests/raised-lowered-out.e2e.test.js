'use strict';

// Superscript and subscript copied and cut (stream #420, brief S2; ADR 0096), in jsdom: the clipboard is given
// m² and CO₂ and the page keeps the marks. The real keys and clipboard are in raised-lowered-out.journey.
var test = require('node:test');
var assert = require('node:assert/strict');
var appDom = require('./helpers/app-dom.js');

var page = null; // one for every test: opening it is most of a test's time

test.after(function () { return page && appDom.closeApp(page.dom); });

/** Run on a new draft of these blocks, [type, text] or a block's own fields, called Harbour. */
async function withBlocks(blocks, run) {
  if (!page) page = appDom.open({ drafts: [{ id: 'first', title: 'First', updatedAt: 2, overflow: [], meta: {}, blocks: [{ id: 'f', type: 'p', variants: ['x'], activeVariant: 0 }] }] });
  await appDom.settle(page);
  show(page, blocks);
  await run(page);
  page.win.getSelection().removeAllRanges();
}

function show(ctx, blocks) {
  var doc = ctx.win.WriteOnCore.parseWorkingMarkdown('x', { title: 'Harbour' });
  doc.blocks = ctx.win.JSON.parse(JSON.stringify(blocks.map(function (b, i) {
    return Object.assign({ id: 'b' + i, activeVariant: 0 }, Array.isArray(b) ? { type: b[0], variants: [b[1]] } : b);
  })));
  ctx.App.getState().docs.push(doc);
  ctx.App.switchDraft(doc.id);
  ctx.App.getState().multiBlockSelection = null;
  ctx.App.getState().undoStack.length = 0;
  ctx.doc.getElementById('overflowInput').value = '';
  ctx.doc.getElementById('toastContainer').textContent = '';
}

function boxes(ctx, selector) { return ctx.doc.querySelectorAll('#editorContainer ' + (selector || '.wo-editable')); }

function stored(ctx) {
  return Array.from(ctx.App.getDoc().blocks).map(function (b) { return b.type + ':' + Array.from(b.variants).join(' / ') + (b.ghosted ? ' (ghosted)' : ''); });
}

function pointIn(box, offset) {
  var walker = box.ownerDocument.createTreeWalker(box, 4);
  var left = offset;
  var node = walker.nextNode();
  while (node && left > node.nodeValue.length) {
    left -= node.nodeValue.length;
    node = walker.nextNode();
  }
  return node ? [node, left] : [box, 0];
}

function selectRange(ctx, range) {
  var sel = ctx.win.getSelection();
  sel.removeAllRanges();
  sel.addRange(range);
  return range;
}

/** Select from one count of a place's letters to another; a caret when only one is given. */
function select(ctx, box, start, end) {
  var range = ctx.doc.createRange();
  range.setStart.apply(range, pointIn(box, start));
  range.setEnd.apply(range, pointIn(box, end === undefined ? start : end));
  box.focus();
  return selectRange(ctx, range);
}



/** A clipboard event as a browser sends it, with what the page or the browser puts on the clipboard. */
function clip(ctx, type, node, data) {
  var ev = new ctx.win.Event(type, { bubbles: true, cancelable: true });
  var held = Object.assign({}, data);
  ev.clipboardData = {
    items: [], files: [], held: held,
    types: Object.keys(held),
    getData: function (t) { return held[t] || ''; },
    setData: function (t, v) { held[t] = v; }
  };
  (node || ctx.doc.activeElement).dispatchEvent(ev);
  return ev;
}


/** The words of a paragraph from the start of `from` to the end of `until`, chosen. */
function choose(ctx, box, from, until) {
  var text = box.textContent;
  var start = text.indexOf(from);
  return select(ctx, box, start, text.indexOf(until, start) + until.length);
}

function caretAtEnd(ctx, box) {
  select(ctx, box, box.textContent.length);
}

test('words copied from a paragraph are characters elsewhere, the page is left as it was, and a paste writes the marks', async function () {
  await withBlocks([['p', 'At m^2^ of CO~2~ on the 1^st^.'], ['p', 'To:']], async function (ctx) {
    var from = boxes(ctx)[0];
    var was = from.innerHTML;
    choose(ctx, from, 'At', '1st.');
    var held = clip(ctx, 'copy').clipboardData.held;
    assert.equal(held['text/plain'], 'At m\u00b2 of CO\u2082 on the 1st.');
    assert.match(held['text/html'], /<sup[^>]*>2<\/sup>/);
    assert.equal(from.innerHTML, was);
    var to = boxes(ctx)[1];
    caretAtEnd(ctx, to);
    clip(ctx, 'paste', to, held);
    assert.equal(stored(ctx)[1].replace(/\u00a0/g, ' '), 'p:To:At m^2^ of CO~2~ on the 1^st^.');
  });
});

test('a word out of a take, or part of a mark, keeps its mark too; a mark with other letters is left to the browser', async function () {
  await withBlocks([['p', 'a {drink H~2~O || water} 10^-34^ and x^2n^'], ['p', 'To:'], { type: 'code', variants: ['c'] }], async function (ctx) {
    var from = boxes(ctx)[0];
    var label = from.querySelector('.wo-alt-label');
    var walker = ctx.doc.createTreeWalker(label, 4);
    var nodes = [];
    for (var node = walker.nextNode(); node; node = walker.nextNode()) nodes.push(node);
    var range = ctx.doc.createRange();
    range.setStart(nodes[0], nodes[0].data.indexOf('H'));
    range.setEnd(nodes[nodes.length - 1], 1);
    from.focus();
    selectRange(ctx, range);
    var held = clip(ctx, 'copy', from).clipboardData.held;
    assert.equal(held['text/plain'], 'H\u2082O');
    var to = boxes(ctx)[1];
    caretAtEnd(ctx, to);
    clip(ctx, 'paste', to, held);
    assert.equal(stored(ctx)[1], 'p:To:H~2~O');

    // Code takes no marks: it is given the words as the browser writes them.
    var code = boxes(ctx)[2];
    caretAtEnd(ctx, code);
    clip(ctx, 'paste', code, held);
    assert.equal(stored(ctx)[2], 'code:cH2O');

    var mark = from.querySelectorAll('sup:not([class])')[0];
    var inside = ctx.doc.createRange();
    inside.setStart(mark.firstChild, 1);
    inside.setEnd(mark.firstChild, 3);
    selectRange(ctx, inside);
    assert.equal(clip(ctx, 'copy', from).clipboardData.held['text/plain'], '\u00b3\u2074', 'the letters chosen');
    choose(ctx, from, 'x2', 'x2n');
    assert.equal(clip(ctx, 'copy', from).defaultPrevented, false);
  });
});

test('words cut go the same way, as one step', async function () {
  await withBlocks([['p', 'Cut CO~2~ here.'], ['p', 'To:']], async function (ctx) {
    choose(ctx, boxes(ctx)[0], 'CO2', 'CO2');
    var held = clip(ctx, 'cut').clipboardData.held;
    assert.equal(held['text/plain'], 'CO\u2082');
    assert.equal(stored(ctx)[0].replace(/\u00a0/g, ' '), 'p:Cut  here.');
    var to = boxes(ctx)[1];
    caretAtEnd(ctx, to);
    clip(ctx, 'paste', to, held);
    assert.equal(stored(ctx)[1], 'p:To:CO~2~');
  });
});
