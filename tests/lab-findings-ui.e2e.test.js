'use strict';

// The Lab's findings and their marks (src/lab-findings-ui.js, ADR 0037), in jsdom: the guards the journeys
// for what each does when all is well (show-words.e2e, lab.e2e, verify.e2e, repeats.e2e, rhythm.e2e) do not
// reach. A card whose paragraph has gone does nothing; words the Lab cannot find as plain text open the
// paragraph's alternatives with a take to write; and the marks are drawn again once Caveat has loaded, or
// cleared if the words have left the page.
var test = require('node:test');
var assert = require('node:assert/strict');
var appDom = require('./helpers/app-dom.js');

var LONG = 'The report was **written** by the team.';

function draft(text) {
  return {
    id: 'doc-a', title: 'Boats', updatedAt: 2, overflow: [], meta: {},
    blocks: [{ id: 'b0', type: 'p', variants: [text], activeVariant: 0 }]
  };
}

function open(text, beforeParse) {
  return appDom.open({ drafts: [draft(text)], beforeParse: beforeParse });
}

function card(ctx, lens) {
  ctx.App.toggleLabDrawer(true);
  return ctx.doc.querySelector('#labFindingsList .wo-finding-card[data-lens="' + lens + '"]');
}

function button(node, label) {
  return Array.prototype.filter.call(node.querySelectorAll('button'), function (b) { return b.textContent === label; })[0];
}

test('a remedy on a card whose paragraph has gone leaves the draft alone', async function () {
  var ctx = open('The report was written by the team.');
  try {
    var alternative = button(card(ctx, 'lab'), 'Add an active take');
    assert.ok(alternative, 'the passive sentence offers an alternative');
    var doc = ctx.App.getDoc();
    var gone = doc.blocks.splice(0, 1, { id: 'other', type: 'p', variants: ['Other words.'], activeVariant: 0 });
    alternative.click();
    assert.equal(doc.blocks[0].variants[0], 'Other words.');
    assert.equal(gone[0].variants[0], 'The report was written by the team.');
  } finally {
    await appDom.closeApp(ctx.dom);
  }
});

test('words that cannot be found as plain text open the paragraph’s alternatives, with a take to write', async function () {
  var ctx = open(LONG);
  try {
    button(card(ctx, 'lab'), 'Add an active take').click();
    var block = ctx.App.getDoc().blocks[0];
    assert.equal(block.variants.length, 2, 'the take is made here');
    assert.equal(block.variants[0], LONG, 'the writer’s own words are kept');
  } finally {
    await appDom.closeApp(ctx.dom);
  }
});

/** The page with every word measured as one rect, and Caveat loading when the test says. */
function measured(fonts) {
  return function (win) {
    win.Element.prototype.getClientRects = function () { return [{ left: 0, top: 0, right: 10, bottom: 10, width: 10 }]; };
    win.Range.prototype.getClientRects = function () { return [{ left: 40, top: 104, right: 70, bottom: 126, width: 30 }]; };
    Object.defineProperty(win.document, 'fonts', { configurable: true, value: { load: fonts.load, addEventListener: function () {} } });
  };
}

function caveat() {
  var loaded = {};
  loaded.promise = new Promise(function (resolve) { loaded.arrive = resolve; });
  loaded.load = function () { return loaded.promise; };
  return loaded;
}

test('the marks are drawn again when Caveat arrives, and cleared if the words have gone by then', async function () {
  var fonts = caveat();
  var ctx = open('You fade a line. You keep the other.', measured(fonts));
  try {
    var box = ctx.doc.getElementById('shownWords');
    ctx.App.showLabFinding({ kind: 'opener', matches: ['You'], blockId: 'b0' });
    assert.ok(box.querySelector('.wo-shown-fill'));
    ctx.doc.querySelector('.wo-block .wo-editable').textContent = 'Nothing to mark.';
    fonts.arrive();
    await fonts.promise;
    assert.equal(box.innerHTML, '');
    assert.equal(ctx.App.getState().shownWords, null);
  } finally {
    await appDom.closeApp(ctx.dom);
  }
});

