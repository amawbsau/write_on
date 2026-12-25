'use strict';

// Links and pasting (src/links-ui.js, ADR 0037), in jsdom. The link box, pasting and bare
// addresses have their journeys in markdown-formats.e2e and context-menu-ui.e2e; these are the
// paths those don't take.
var test = require('node:test');
var assert = require('node:assert/strict');
var appDom = require('./helpers/app-dom.js');
var byId = appDom.byId;

async function withApp(text, run) {
  var doc = {
    id: 'doc-a', title: 'Links', updatedAt: 2, overflow: [],
    blocks: [{ id: 'b0', type: 'p', variants: [text], activeVariant: 0 }]
  };
  var ctx = appDom.open({ drafts: [doc] });
  try {
    await appDom.settle(ctx);
    await run(ctx);
  } finally {
    await appDom.closeApp(ctx.dom);
  }
}

function editable(ctx) { return ctx.doc.querySelector('.wo-block[data-block-id="b0"] .wo-editable'); }

function blockText(ctx) {
  var block = ctx.App.getDoc().blocks[0];
  return block.variants[block.activeVariant];
}

test('Link with the caret in no paragraph says so and opens no box', async function () {
  await withApp('Nets dried.', async function (ctx) {
    ctx.win.getSelection().removeAllRanges();
    byId(ctx, 'selLinkBtn').click();
    assert.match(byId(ctx, 'toastContainer').textContent, /Put the caret in a paragraph to add a link/);
    assert.equal(byId(ctx, 'linkPopover').classList.contains('wo-hidden'), true);
  });
});

test('a bare address is linked when the caret is given as a place between the paragraph\'s pieces', async function () {
  await withApp('x', async function (ctx) {
    var ed = editable(ctx);
    ed.textContent = 'See www.example.com ';
    ed.focus();
    var range = ctx.doc.createRange();
    range.setStart(ed, ed.childNodes.length);
    range.collapse(true);
    var sel = ctx.win.getSelection();
    sel.removeAllRanges();
    sel.addRange(range);
    ed.dispatchEvent(new ctx.win.InputEvent('input', { bubbles: true, inputType: 'insertText', data: ' ' }));
    assert.equal(blockText(ctx), 'See [www.example.com](https://www.example.com) ');
  });
});

function range(ctx, node, start, end) {
  var r = ctx.doc.createRange();
  r.setStart(node, start);
  r.setEnd(node, end === undefined ? start : end);
  var sel = ctx.win.getSelection();
  sel.removeAllRanges();
  sel.addRange(r);
  return r;
}

/** Ctrl+V: the browser's paste event. */
function paste(ctx, text) {
  var ev = new ctx.win.Event('paste', { bubbles: true, cancelable: true });
  ev.clipboardData = { items: [], getData: function () { return text; } };
  editable(ctx).dispatchEvent(ev);
  return ev;
}

function typedSpace(ctx) {
  editable(ctx).dispatchEvent(new ctx.win.InputEvent('input', { bubbles: true, inputType: 'insertText', data: ' ' }));
}

test('Ctrl+V of an empty clipboard, or one something else took, changes nothing', async function () {
  await withApp('Nets dried.', async function (ctx) {
    var ed = editable(ctx);
    ed.focus();
    range(ctx, ed.firstChild, 4);
    assert.equal(paste(ctx, '').defaultPrevented, false);
    ed.addEventListener('paste', function (ev) { ev.preventDefault(); }, true);
    paste(ctx, 'more ');
    assert.equal(blockText(ctx), 'Nets dried.');
  });
});

test('pasted lines ending in a rule, at the paragraph\'s end, add no empty paragraph after it', async function () {
  await withApp('Nets dried.', async function (ctx) {
    var ed = editable(ctx);
    ed.focus();
    range(ctx, ed.firstChild, 11);
    paste(ctx, ' Floats too.\n\n---');
    assert.deepEqual(Array.from(ctx.App.getDoc().blocks, function (b) { return b.type; }), ['p', 'hr']);
  });
});

test('the link box opens under the selected words, and under the paragraph\'s own selection', async function () {
  await withApp('Nets dried.', async function (ctx) {
    ctx.win.Range.prototype.getBoundingClientRect = function () { return { top: 10, bottom: 20, left: 5, right: 45, width: 40, height: 10 }; };
    var ed = editable(ctx);
    ed.focus();
    range(ctx, ed.firstChild, 0, 4);
    byId(ctx, 'selLinkBtn').click();
    byId(ctx, 'linkUrlInput').value = 'https://nets.example';
    byId(ctx, 'linkApplyBtn').click();
    assert.equal(blockText(ctx), '[Nets](https://nets.example) dried.');
  });
});

test('Link with the caret between the paragraph\'s pieces puts the address there', async function () {
  await withApp('Nets dried.', async function (ctx) {
    var ed = editable(ctx);
    ed.focus();
    range(ctx, ed, ed.childNodes.length);
    byId(ctx, 'selLinkBtn').click();
    byId(ctx, 'linkUrlInput').value = 'https://nets.example';
    byId(ctx, 'linkApplyBtn').click();
    assert.equal(blockText(ctx), 'Nets dried. [https://nets.example](https://nets.example)');
  });
});

test('a new address for a link inside bold words leaves the caret after them; the closed box\'s buttons do nothing', async function () {
  await withApp('Go **[here](https://one.example)** now.', async function (ctx) {
    editable(ctx).querySelector('a.wo-link').dispatchEvent(new ctx.win.MouseEvent('click', { bubbles: true, cancelable: true }));
    byId(ctx, 'linkUrlInput').value = 'https://two.example';
    byId(ctx, 'linkApplyBtn').click();
    assert.equal(blockText(ctx), 'Go **[here](https://two.example)** now.');
    var sel = ctx.win.getSelection();
    assert.equal(sel.anchorNode, editable(ctx));
    byId(ctx, 'linkRemoveBtn').click();
    byId(ctx, 'linkForm').dispatchEvent(new ctx.win.Event('submit', { bubbles: true, cancelable: true }));
    assert.equal(blockText(ctx), 'Go **[here](https://two.example)** now.');
  });
});

test('no address is linked inside code, or while words are selected', async function () {
  await withApp('`www.example.com ` and www.example.org ', async function (ctx) {
    var ed = editable(ctx);
    var before = blockText(ctx);
    ed.focus();
    var code = ed.querySelector('code').firstChild;
    range(ctx, code, code.nodeValue.length);
    typedSpace(ctx);
    range(ctx, ed.lastChild, 0, ed.lastChild.nodeValue.length);
    typedSpace(ctx);
    assert.equal(blockText(ctx), before);
    assert.equal(ed.querySelector('a'), null);
  });
});
