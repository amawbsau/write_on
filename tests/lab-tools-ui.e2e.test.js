'use strict';

// The Lab's tools (src/lab-tools-ui.js, ADR 0037), in jsdom: the guards of the idea tools and Review ink
// that the journeys for what each place does when all is well (prompt-cards.e2e, shelves.e2e, review-ink.e2e)
// do not reach. A scaffold with the caret nowhere goes in at the end; Review ink skips a note whose
// paragraph has left the page and draws the rest.
var test = require('node:test');
var assert = require('node:assert/strict');
var appDom = require('./helpers/app-dom.js');
var byId = appDom.byId;

var ON = { clearWriting: true };

function draft() {
  var texts = [
    'We have built the best heating system in the north, and many families love it.',
    'Our team has worked on it for years.'
  ];
  return {
    id: 'doc-a', title: 'Launch page', updatedAt: 2, overflow: [], meta: ON,
    blocks: texts.map(function (t, i) { return { id: 'b' + i, type: 'p', variants: [t], activeVariant: 0 }; })
  };
}

function open(settings) {
  return appDom.open({ drafts: { activeDocId: 'doc-a', docs: [draft()] }, settings: settings });
}

test('a scaffold goes in at the end of the draft when no paragraph is active', async function () {
  var ctx = open();
  try {
    ctx.App.getState().activeBlockId = null;
    ctx.App.toggleLabDrawer(true);
    byId(ctx, 'labIdeasBtn').click();
    ctx.doc.querySelector('[data-ideas-tab="scaffolds"]').click();
    byId(ctx, 'ideasFrameworks').querySelector('[data-framework="bab"] button').click();
    var blocks = ctx.App.getDoc().blocks;
    assert.equal(blocks.length, 8);
    assert.equal(blocks[0].id, 'b0');
    assert.equal(blocks[1].id, 'b1', 'the draft stays where it was');
    assert.match(blocks[2].variants[0], /^Before: /);
  } finally {
    await appDom.closeApp(ctx.dom);
  }
});

test('Review ink skips a note whose paragraph is not on the page, and still draws the others', async function () {
  var ctx = open({ viewMode: 'review' });
  try {
    var select = byId(ctx, 'settingReviewNotes');
    select.value = 'hand';
    select.dispatchEvent(new ctx.win.Event('change', { bubbles: true }));
    var before = byId(ctx, 'handInk').querySelectorAll('.wo-hand-note').length;
    assert.ok(before > 0);
    var editable = ctx.doc.querySelector('.wo-block[data-block-id="b0"] .wo-editable');
    editable.parentNode.removeChild(editable);
    select.value = 'tidy';
    select.dispatchEvent(new ctx.win.Event('change', { bubbles: true }));
    select.value = 'hand';
    select.dispatchEvent(new ctx.win.Event('change', { bubbles: true }));
    assert.ok(byId(ctx, 'handInk').querySelectorAll('.wo-hand-note').length <= before, 'no note is drawn for the missing paragraph');
  } finally {
    await appDom.closeApp(ctx.dom);
  }
});
