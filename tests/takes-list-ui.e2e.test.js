'use strict';

// The takes list's choosing and editing (src/takes-list-ui.js, ADR 0037), in jsdom: what its rows,
// "Write another take", the new take line, the held width and the typed preview do when there is
// nothing to act on, and the paths the popover's journeys don't reach (tests/alternatives.e2e.test.js).
var test = require('node:test');
var assert = require('node:assert/strict');
var appDom = require('./helpers/app-dom.js');
var byId = appDom.byId;
var shown = appDom.shown;

var WORD = 'The {old || >new} boat sails.';

function block(id, takes, active) {
  return { id: id, type: 'p', variants: takes, activeVariant: active || 0 };
}

async function using(blocks, run, settings) {
  var ctx = appDom.open({
    width: 1400,
    drafts: [{ id: 'doc-a', title: 'Boats', updatedAt: 2, overflow: [], meta: {}, blocks: blocks }],
    settings: settings
  });
  try {
    await run(ctx);
  } finally {
    await appDom.closeApp(ctx.dom);
  }
}

function draft(ctx) {
  var state = ctx.App.getState();
  return state.docs.filter(function (d) { return d.id === state.activeDocId; })[0];
}

function stored(ctx) {
  return JSON.stringify(draft(ctx).blocks);
}

function openWord(ctx) {
  ctx.doc.querySelector('.wo-alt').click();
}

function rows(ctx) {
  return ctx.doc.querySelectorAll('#altOptionsList .wo-alt-option-row');
}

function fire(ctx, node, type) {
  node.dispatchEvent(new ctx.win.Event(type, { bubbles: true, cancelable: true }));
}

function press(ctx, node, key) {
  node.dispatchEvent(new ctx.win.KeyboardEvent('keydown', { key: key, bubbles: true, cancelable: true }));
}

/** Every way a row of the open list, and "Write another take", can act on the take. */
function useEveryControl(ctx) {
  var row = rows(ctx)[0];
  var input = row.querySelector('.wo-alt-option-input');
  row.querySelector('.wo-alt-radio').click();
  input.click();
  input.value = 'changed';
  fire(ctx, input, 'input');
  byId(ctx, 'altAnotherBtn').click();
}

test('the list does nothing once no take is open, or the one it names has gone from the draft', async function () {
  await using([block('b0', [WORD]), block('b1', ['One.', 'Two.'])], async function (ctx) {
    var state = ctx.App.getState();
    var targets = [null, { mode: 'inline', blockId: 'gone', altId: 'x' }, { mode: 'block', blockId: 'gone' }];
    var before = stored(ctx);
    openWord(ctx);
    targets.forEach(function (target) {
      state.altTarget = target;
      useEveryControl(ctx);
    });
    assert.equal(stored(ctx), before);
    assert.equal(state.undoStack.length, 0);
  });
});

test('choosing a paragraph\'s take with the caret in its row keeps the list, and marks the one showing', async function () {
  await using([block('b0', ['One.', 'Two.'])], async function (ctx) {
    ctx.App.openBlockAltPopover('b0');
    var row = rows(ctx)[1];
    row.querySelector('.wo-alt-edit-btn').click();
    assert.equal(draft(ctx).blocks[0].activeVariant, 1);
    assert.equal(rows(ctx)[1], row, 'the list was not drawn afresh');
    assert.ok(row.classList.contains('is-active'));
    var input = row.querySelector('.wo-alt-option-input');
    input.value = 'One.';
    fire(ctx, input, 'input');
    assert.equal(byId(ctx, 'altBlindSettleBtn').disabled, true);
    assert.match(byId(ctx, 'altBlindSettleBtn').title, /second distinct option/);
    byId(ctx, 'altBlindSettleBtn').remove();
    input.value = 'Three.';
    fire(ctx, input, 'input');
    assert.equal(draft(ctx).blocks[0].variants[1], 'Three.');
  });
});

test('"Write another take" copies the first take when the one showing is blank', async function () {
  await using([block('b0', ['One.', ''], 1), block('b1', ['', ''], 1)], async function (ctx) {
    ctx.App.openBlockAltPopover('b0');
    byId(ctx, 'altAnotherBtn').click();
    assert.deepEqual(Array.from(draft(ctx).blocks[0].variants), ['One.', '', 'One.']);
    ctx.App.openBlockAltPopover('b1');
    byId(ctx, 'altAnotherBtn').click();
    assert.equal(draft(ctx).blocks[1].variants.pop(), '');
  });
});

test('a take whose Edit can\'t take the focus is still opened for editing', async function () {
  await using([block('b0', ['One.', 'Two.'])], async function (ctx) {
    ctx.App.openBlockAltPopover('b0');
    var row = rows(ctx)[0];
    var input = row.querySelector('.wo-alt-option-input');
    input.focus = function () { throw new Error('refused'); };
    row.querySelector('.wo-alt-edit-btn').click();
    assert.ok(row.classList.contains('is-editing'));
    assert.ok(!input.classList.contains('wo-hidden'));
  });
});

test('Return on the new take line adds the take; other keys do not', async function () {
  await using([block('b0', [WORD])], async function (ctx) {
    openWord(ctx);
    var line = byId(ctx, 'altNewInput');
    line.value = 'grey';
    press(ctx, line, 'a');
    assert.doesNotMatch(draft(ctx).blocks[0].variants[0], /grey/);
    press(ctx, line, 'Enter');
    assert.match(draft(ctx).blocks[0].variants[0], />grey/);
  });
});

/** Give the page's takes a width in jsdom, which lays nothing out: each character 10px. */
function layOut(ctx, lineWidth) {
  var proto = ctx.win.HTMLElement.prototype;
  proto.getBoundingClientRect = function () {
    var width = this.textContent.length * 10;
    return { left: 0, top: 0, right: width, bottom: 20, width: width, height: 20 };
  };
  Object.defineProperty(ctx.win.Element.prototype, 'clientWidth', { configurable: true, get: function () { return lineWidth; } });
}

test('a word keeps the width of its longest take while its list is open, and lets it go on close', async function () {
  await using([block('b0', ['The {old || >considerably older} boat.'])], async function (ctx) {
    layOut(ctx, 2000);
    openWord(ctx);
    var span = ctx.doc.querySelector('.wo-alt');
    assert.ok(span.classList.contains('is-held'));
    assert.ok(parseInt(span.style.minWidth, 10) >= 'considerably older'.length * 10, span.style.minWidth);
    assert.equal(ctx.doc.querySelector('.wo-alt-probe'), null);
    byId(ctx, 'altCloseBtn').click();
    await new Promise(function (resolve) { setTimeout(resolve, 0); });
    assert.ok(!span.classList.contains('is-held'));
    assert.equal(span.style.minWidth, '');
  });
});

test('a take too wide for the line is not held', async function () {
  await using([block('b0', ['The {old || >considerably older} boat.'])], async function (ctx) {
    layOut(ctx, 100);
    openWord(ctx);
    assert.ok(!ctx.doc.querySelector('.wo-alt').classList.contains('is-held'));
  });
});

/** Type on the new take line, in the theme whose page shows it as it is typed. */
function type(ctx, text) {
  var line = byId(ctx, 'altNewInput');
  line.value = text;
  fire(ctx, line, 'input');
}

var PREVIEWING = { theme: 'jason-midnight' };

test('a take being typed shows on the page, afresh after a redraw, and leaves when the line is left', async function () {
  await using([block('b0', [WORD])], async function (ctx) {
    openWord(ctx);
    assert.ok(shown(ctx, 'altPopover'));
    type(ctx, 'grey');
    var label = ctx.doc.querySelector('.wo-alt.is-previewing .wo-alt-label');
    assert.equal(label.textContent, 'grey');
    var span = label.closest('.wo-alt');
    span.replaceWith(span.cloneNode(true));
    type(ctx, 'green');
    assert.equal(ctx.doc.querySelector('.wo-alt .wo-alt-label').textContent, 'green');
    fire(ctx, byId(ctx, 'altNewInput'), 'blur');
  }, PREVIEWING);
});

test('there is no preview where the page has nowhere to show it', async function () {
  await using([block('b0', [WORD]), block('b1', ['One.', 'Two.'])], async function (ctx) {
    var state = ctx.App.getState();
    var before = byId(ctx, 'editorContainer').textContent;
    openWord(ctx);
    state.altTarget = { mode: 'inline', blockId: 'gone', altId: 'x' };
    type(ctx, 'grey');
    state.altTarget = { mode: 'inline', blockId: 'b0', altId: 'x' };
    type(ctx, 'grey');
    ctx.doc.querySelector('[data-block-id="b1"] .wo-editable').classList.remove('wo-editable');
    state.altTarget = { mode: 'block', blockId: 'b1' };
    type(ctx, 'grey');
    assert.equal(ctx.doc.querySelector('.wo-take-preview'), null);
    assert.equal(byId(ctx, 'editorContainer').textContent, before);
  }, PREVIEWING);
});
