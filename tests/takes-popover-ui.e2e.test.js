'use strict';

// The takes popover (src/takes-popover-ui.js, ADR 0037), in jsdom: opening, placing, trying takes
// from the arrows and the pointer, and Esc on a new take, where there is little or nothing to act on.
// The usual paths are tests/alternatives.e2e.test.js's.
var test = require('node:test');
var assert = require('node:assert/strict');
var appDom = require('./helpers/app-dom.js');
var byId = appDom.byId;
var shown = appDom.shown;

var WORD = 'The {old || >new} boat sails.';

function block(id, takes, active) {
  return { id: id, type: 'p', variants: takes, activeVariant: active || 0 };
}

async function using(blocks, run) {
  var ctx = appDom.open({
    width: 1400,
    drafts: [{ id: 'doc-a', title: 'Boats', updatedAt: 2, overflow: [], meta: {}, blocks: blocks }]
  });
  try {
    await run(ctx);
  } finally {
    await appDom.closeApp(ctx.dom);
  }
}

function blocks(ctx) {
  var state = ctx.App.getState();
  return state.docs.filter(function (d) { return d.id === state.activeDocId; })[0].blocks;
}

function takes(ctx, i) {
  return Array.from(blocks(ctx)[i || 0].variants);
}

function press(ctx, node, key, extra) {
  var ev = new ctx.win.KeyboardEvent('keydown', Object.assign({ key: key, bubbles: true, cancelable: true }, extra));
  node.dispatchEvent(ev);
  return ev.defaultPrevented;
}

function hover(ctx, id) {
  ctx.doc.querySelector('[data-block-id="' + id + '"]').dispatchEvent(new ctx.win.MouseEvent('mouseover', { bubbles: true }));
}

test('nothing opens or cycles for a paragraph or a word the draft doesn\'t have', async function () {
  await using([block('b0', [WORD]), block('b1', ['Alone.'])], async function (ctx) {
    ctx.App.openBlockAltPopover('gone');
    assert.ok(!shown(ctx, 'altPopover'));
    assert.equal(ctx.App.cycleBlockAlt('gone', 1), false);
    assert.equal(ctx.App.cycleBlockAlt('b1', 1), false);
    assert.equal(ctx.App.cycleInlineAlt('gone', 'x', 1), false);
    ctx.App.openInlineAltPopover('gone', 'x');
    assert.equal(ctx.doc.querySelectorAll('#altOptionsList .wo-alt-option-row').length, 0);
  });
});

test('trying a paragraph\'s takes closes the list open on one of its words', async function () {
  await using([block('b0', [WORD, 'Another.']), block('b1', ['One.', 'Two.'])], async function (ctx) {
    ctx.doc.querySelector('.wo-alt').click();
    assert.equal(ctx.App.cycleBlockAlt('b1', 1), true);
    assert.ok(shown(ctx, 'altPopover'), 'another paragraph leaves it open');
    assert.equal(ctx.App.cycleBlockAlt('b0', 1), true);
    assert.ok(!shown(ctx, 'altPopover'));
    assert.equal(ctx.App.getState().altTarget, null);
  });
});

test('Up and Down leave the takes alone with a modifier, and in a field or a menu', async function () {
  await using([block('b0', [WORD])], async function (ctx) {
    ctx.doc.querySelector('.wo-alt').click();
    var before = takes(ctx)[0];
    assert.equal(press(ctx, ctx.doc.body, 'ArrowDown', { altKey: true }), false);
    var line = byId(ctx, 'altNewInput');
    line.focus();
    press(ctx, line, 'ArrowDown');
    var item = ctx.doc.createElement('button');
    var menu = ctx.doc.createElement('div');
    menu.className = 'wo-menu';
    menu.appendChild(item);
    ctx.doc.body.appendChild(menu);
    item.focus();
    press(ctx, item, 'ArrowDown');
    assert.equal(takes(ctx)[0], before);
    item.blur();
    Object.defineProperty(ctx.doc, 'activeElement', { configurable: true, get: function () { return null; } });
    assert.equal(press(ctx, ctx.doc.body, 'ArrowUp'), true);
    assert.equal(takes(ctx)[0], 'The {old || new} boat sails.');
  });
});

test('the arrows try a hovered paragraph\'s takes, and nothing on one with a single take', async function () {
  await using([block('b0', ['One.', 'Two.']), block('b1', ['Alone.'])], async function (ctx) {
    hover(ctx, 'b1');
    assert.equal(press(ctx, ctx.doc.body, 'ArrowDown'), false);
    hover(ctx, 'b0');
    assert.equal(press(ctx, ctx.doc.body, 'ArrowDown'), true);
    assert.equal(blocks(ctx)[0].activeVariant, 1);
  });
});

test('the popover sits beside its paragraph when the button that opened it has gone', async function () {
  await using([block('b0', ['One.', 'Two.'])], async function (ctx) {
    var button = ctx.doc.createElement('button');
    ctx.doc.body.appendChild(button);
    ctx.App.openBlockAltPopover('b0');
    ctx.App.getState().altAnchor = button;
    button.remove();
    Object.defineProperty(ctx.win, 'innerWidth', { configurable: true, get: function () { return 0; } });
    Object.defineProperty(ctx.win, 'innerHeight', { configurable: true, get: function () { return 0; } });
    ctx.win.dispatchEvent(new ctx.win.Event('resize'));
    assert.ok(ctx.doc.querySelector('[data-block-id="b0"]').classList.contains('is-alt-target'));
    assert.ok(byId(ctx, 'altPopover').getAttribute('data-side'));
  });
});

test('a take\'s field takes its words\' height', async function () {
  await using([block('b0', ['One.', 'Two.'])], async function (ctx) {
    Object.defineProperty(ctx.win.HTMLTextAreaElement.prototype, 'scrollHeight', { configurable: true, get: function () { return 40; } });
    ctx.App.openBlockAltPopover('b0');
    assert.equal(ctx.doc.querySelector('.wo-alt-option-textarea').style.height, '40px');
  });
});

test('takes that are each one choice open as paragraph takes; a pair that reads the same is one', async function () {
  await using([
    block('b0', ['{a || >a}', 'Plain.'], 1),
    block('b1', ['{one || >two}'])
  ], async function (ctx) {
    ctx.App.openBlockAltPopover('b0');
    assert.deepEqual(takes(ctx, 0), ['a', 'Plain.']);
    assert.equal(blocks(ctx)[0].activeVariant, 1);
    ctx.App.openBlockAltPopover('b1');
    assert.deepEqual(takes(ctx, 1), ['one', 'two']);
    assert.equal(blocks(ctx)[1].activeVariant, 1);
  });
});

function esc(ctx) {
  press(ctx, ctx.doc.body, 'Escape');
}

test('Esc drops a new take never typed into, for a word with nowhere to put the caret too', async function () {
  await using([block('b0', ['The {boat || >boat} sails.']), block('b1', ['The {one || two} boat.'])], async function (ctx) {
    var spans = ctx.doc.querySelectorAll('.wo-alt');
    spans[0].click();
    ctx.doc.querySelector('[data-block-id="b0"] .wo-editable').classList.remove('wo-editable');
    esc(ctx);
    assert.deepEqual(takes(ctx, 0), ['The boat sails.']);
    ctx.doc.querySelector('.wo-alt').click();
    esc(ctx);
    assert.deepEqual(takes(ctx, 1), ['The {one || two} boat.']);
  });
});

test('Esc keeps the first option of a new take when none is marked, and its label may be bare', async function () {
  await using([block('b0', ['The {boat || boat} sails.'])], async function (ctx) {
    ctx.doc.querySelector('.wo-alt').click();
    var label = ctx.doc.querySelector('.wo-alt .wo-alt-label');
    if (label) label.classList.remove('wo-alt-label');
    esc(ctx);
    assert.deepEqual(takes(ctx), ['The boat sails.']);
  });
});

test('Esc with the list closed, or its paragraph gone, changes nothing', async function () {
  await using([block('b0', ['One.', 'Two.'])], async function (ctx) {
    var state = ctx.App.getState();
    ctx.App.openBlockAltPopover('b0');
    state.altTarget = { mode: 'block', blockId: 'gone' };
    esc(ctx);
    ctx.App.openBlockAltPopover('b0');
    byId(ctx, 'altPopover').classList.add('wo-hidden');
    esc(ctx);
    state.altTarget = null;
    esc(ctx);
    assert.deepEqual(takes(ctx), ['One.', 'Two.']);
  });
});

function addTake(ctx, words) {
  byId(ctx, 'altNewInput').value = words;
  byId(ctx, 'altAddForm').dispatchEvent(new ctx.win.Event('submit', { bubbles: true, cancelable: true }));
}

test('the new take line shows a take already there, and closes a list with nothing to add to', async function () {
  await using([block('b0', [WORD]), block('b1', ['One.', 'Two.'])], async function (ctx) {
    var state = ctx.App.getState();
    ctx.doc.querySelector('.wo-alt').click();
    addTake(ctx, ' OLD ');
    assert.equal(takes(ctx, 0)[0], 'The {old || new} boat sails.');
    ctx.App.openBlockAltPopover('b1');
    addTake(ctx, 'two.');
    assert.equal(blocks(ctx)[1].activeVariant, 1);
    assert.deepEqual(takes(ctx, 1), ['One.', 'Two.']);
    [null, { mode: 'block', blockId: 'gone' }, { mode: 'inline', blockId: 'gone', altId: 'x' }].forEach(function (target) {
      ctx.App.openBlockAltPopover('b1');
      state.altTarget = target;
      addTake(ctx, 'Three.');
      assert.ok(!shown(ctx, 'altPopover'));
      assert.equal(state.altTarget, null);
    });
    assert.deepEqual(takes(ctx, 1), ['One.', 'Two.']);
  });
});

test('switching a linked word switches its siblings, here and in other paragraphs', async function () {
  await using([
    block('b0', ['{#tone: old || >new} and {#tone: cold || >warm}.']),
    block('b1', ['A {#tone: apple || >pear}.']),
    block('b2', ['{#tone:x || y} stays.'])
  ], async function (ctx) {
    var first = ctx.doc.querySelector('.wo-alt');
    assert.equal(ctx.App.cycleInlineAlt('b0', first.getAttribute('data-alt-id'), 1), true);
    assert.equal(takes(ctx, 0)[0], '{#tone:old || new} and {#tone:cold || warm}.');
    assert.equal(takes(ctx, 1)[0], 'An {#tone:apple || pear}.');
    assert.equal(takes(ctx, 2)[0], '{#tone:x || y} stays.');
  });
});

test('a word asked about by a mark that has gone is the one the popover is on', async function () {
  await using([block('b0', ['{old || new} and {cold || warm}.'])], async function (ctx) {
    ctx.doc.querySelectorAll('.wo-alt')[1].click();
    assert.equal(ctx.App.cycleInlineAlt('b0', 'gone', 1), true);
    assert.equal(takes(ctx)[0], '{old || new} and {cold || >warm}.');
  });
});
