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
    ctx.doc.body.dispatchEvent(new ctx.win.KeyboardEvent('keydown', { key: 'K', ctrlKey: true, shiftKey: true, bubbles: true, cancelable: true }));
    assert.match(ctx.doc.body.textContent, /Put the caret in a paragraph to add a link/);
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
