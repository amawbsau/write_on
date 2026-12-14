'use strict';

// "Skip to the page", slice DR6 (issue #21, finding 19), in jsdom: the first focusable control in
// the app, and it puts the caret at the start of the first paragraph (a heading before it is
// passed over), or of the first block when no block is a paragraph. Where it shows and the tab
// order are checked in Chromium (tests/settings-dialogs.journey.test.js).
var test = require('node:test');
var assert = require('node:assert/strict');
var appDom = require('./helpers/app-dom.js');

async function open(blocks) {
  var dom = appDom.openApp({ beforeParse: appDom.stubBrowserServices });
  var win = dom.window;
  var ctx = { dom: dom, win: win, doc: win.document, App: win.WriteOnApp, Core: win.WriteOnCore };
  await ctx.App.getState().recoveryReady;
  var draft = ctx.App.getDoc();
  draft.blocks = blocks.map(function (b) { return ctx.Core.createBlock(b[0], [b[1]]); });
  ctx.App.switchDraft(draft.id);
  return ctx;
}

function caret(ctx) {
  var a = ctx.doc.activeElement;
  var sel = ctx.win.getSelection();
  return { text: a.textContent, type: a.closest('.wo-block').getAttribute('data-type'), inside: a.contains(sel.anchorNode), offset: sel.anchorOffset };
}

test('Skip to the page is the app\'s first focusable control, and puts the caret at the start of the first paragraph', async function () {
  var ctx = await open([['h1', 'A heading'], ['p', 'The first paragraph.'], ['p', 'The second.']]);
  var first = ctx.doc.querySelector('#appRoot button, #appRoot [href], #appRoot input, #appRoot [tabindex]:not([tabindex="-1"])');
  assert.equal(first.id, 'skipToPage');
  assert.equal(first.textContent, 'Skip to the page');
  first.click();
  assert.deepEqual(caret(ctx), { text: 'The first paragraph.', type: 'p', inside: true, offset: 0 });
  await appDom.closeApp(ctx.dom);
});

test('with no paragraph, Skip to the page goes to the first block', async function () {
  var ctx = await open([['h2', 'Only a heading']]);
  ctx.doc.getElementById('skipToPage').click();
  assert.equal(caret(ctx).text, 'Only a heading');
  await appDom.closeApp(ctx.dom);
});
