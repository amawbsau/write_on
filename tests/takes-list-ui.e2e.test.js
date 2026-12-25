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

/*
 * Words a take can't hold (stream #188, takes-marks). The takes syntax has no escape, so words that
 * can't be read back whole (Core.takeHolds) never reach the draft: the field keeps what was typed,
 * the draft keeps the last words it could store, and the list says so by the field.
 */

function field(ctx, i) {
  return rows(ctx)[i].querySelector('.wo-alt-option-input');
}

function setWords(ctx, input, value) {
  input.value = value;
  fire(ctx, input, 'input');
}

/** Type `text` in place of a field's words, key by key; the draft's paragraph after each. */
function typeOver(ctx, input, text) {
  return Array.from(text, function (_, i) {
    setWords(ctx, input, text.slice(0, i + 1));
    return raw(ctx);
  });
}

function raw(ctx, i) {
  var blk = draft(ctx).blocks[i || 0];
  return blk.variants[blk.activeVariant];
}

function cards(ctx) {
  return Array.from(draft(ctx).overflow, function (card) { return card.text; });
}

function toasts(ctx) {
  return byId(ctx, 'toastContainer').textContent;
}

function note(ctx, input) {
  var id = input.getAttribute('aria-describedby');
  return id ? byId(ctx, id) : null;
}

function select(ctx, words) {
  var editable = ctx.doc.querySelector('.wo-editable');
  var node = editable.firstChild;
  var range = ctx.doc.createRange();
  range.setStart(node, node.nodeValue.indexOf(words));
  range.setEnd(node, node.nodeValue.indexOf(words) + words.length);
  var sel = ctx.win.getSelection();
  sel.removeAllRanges();
  sel.addRange(range);
  ctx.doc.dispatchEvent(new ctx.win.Event('selectionchange'));
}

function settle() {
  return new Promise(function (resolve) { setTimeout(resolve, 0); });
}

test('typing a}bcd in a take leaves the draft at its last whole words, and the field as typed', async function () {
  await using([block('b0', [WORD])], async function (ctx) {
    openWord(ctx);
    var input = field(ctx, 1);
    var a = 'The {old || >a} boat sails.';
    assert.deepEqual(typeOver(ctx, input, 'a}bcd'), [a, a, a, a, a]);
    assert.equal(input.value, 'a}bcd');
    assert.equal(field(ctx, 1), input, 'the list was not drawn afresh');
  });
});

test('the same for ||, a > at the start, a brace in code, and the first take', async function () {
  await using([block('b0', [WORD])], async function (ctx) {
    openWord(ctx);
    typeOver(ctx, field(ctx, 1), 'x || y');
    assert.equal(raw(ctx), 'The {old || >x |} boat sails.');
    typeOver(ctx, field(ctx, 1), '>z');
    assert.equal(raw(ctx), 'The {old || >x |} boat sails.');
    typeOver(ctx, field(ctx, 1), 'the `a}`');
    assert.equal(raw(ctx), 'The {old || >the `a} boat sails.');
    typeOver(ctx, field(ctx, 0), '~~b~~ c');
    assert.equal(raw(ctx), 'The {~ || >the `a} boat sails.');
  });
});

test('the list says so by the field, once, and stops when the words can be stored', async function () {
  await using([block('b0', [WORD])], async function (ctx) {
    openWord(ctx);
    var input = field(ctx, 1);
    var status = byId(ctx, 'altHeldStatus');
    assert.equal(status.getAttribute('role'), 'status');
    var said = [];
    var seen = new ctx.win.MutationObserver(function () { said.push(status.textContent); });
    seen.observe(status, { childList: true });
    typeOver(ctx, input, 'a{b');
    assert.equal(input.getAttribute('aria-invalid'), 'true');
    assert.match(note(ctx, input).textContent, /It still has “a”/);
    assert.equal(note(ctx, input).previousElementSibling, rows(ctx)[1]);
    await settle();
    assert.deepEqual(said, [note(ctx, input).textContent], 'announced once, not at every key');
    field(ctx, 0).click();
    input.click();
    assert.equal(byId(ctx, 'altSettleBtn').textContent, 'Keep “a”', 'the button names what it would keep');
    setWords(ctx, input, 'a{b}');
    assert.equal(raw(ctx), 'The {old || >a{b}} boat sails.');
    assert.equal(input.hasAttribute('aria-invalid'), false);
    assert.equal(note(ctx, input), null);
    assert.equal(ctx.doc.querySelector('.wo-alt-held'), null);
  });
});

test('closing the list with words it can\'t store puts them in Overflow, in a step of their own', async function () {
  await using([block('b0', [WORD])], async function (ctx) {
    openWord(ctx);
    typeOver(ctx, field(ctx, 1), 'a}bcd');
    typeOver(ctx, field(ctx, 0), 'c{');
    byId(ctx, 'altCloseBtn').click();
    await settle();
    assert.deepEqual(cards(ctx), ['a}bcd', 'c{']);
    assert.match(toasts(ctx), /in Overflow/);
    assert.equal(raw(ctx), 'The {c || >a} boat sails.');
    ctx.App.performUndo();
    assert.deepEqual(cards(ctx), []);
    assert.equal(raw(ctx), 'The {c || >a} boat sails.');
    openWord(ctx);
    byId(ctx, 'altCloseBtn').click();
    await settle();
    assert.deepEqual(cards(ctx), [], 'nothing waits twice');
  });
});

test('they go to Overflow too when the list is drawn afresh, or the page is left', async function () {
  await using([block('b0', [WORD])], async function (ctx) {
    openWord(ctx);
    typeOver(ctx, field(ctx, 1), 'a}');
    rows(ctx)[0].querySelector('.wo-alt-radio').click();
    assert.deepEqual(cards(ctx), ['a}']);
    assert.equal(field(ctx, 1).value, 'a');
    typeOver(ctx, field(ctx, 1), 'b}');
    ctx.win.dispatchEvent(new ctx.win.Event('pagehide'));
    assert.deepEqual(cards(ctx), ['b}', 'a}']);
    assert.equal(field(ctx, 1).value, 'b');
  });
});

test('they stay with their own draft when another is opened, and go with one that is gone', async function () {
  await using([block('b0', [WORD])], async function (ctx) {
    var state = ctx.App.getState();
    var boats = draft(ctx);
    var other = ctx.Core.parseWorkingMarkdown('Another.', { title: 'Other' });
    state.docs.push(other);
    openWord(ctx);
    typeOver(ctx, field(ctx, 1), 'a}');
    ctx.App.switchDraft(other.id);
    await settle();
    assert.deepEqual(Array.from(boats.overflow, function (c) { return c.text; }), ['a}']);
    assert.deepEqual(cards(ctx), []);
    ctx.App.switchDraft(boats.id);
    openWord(ctx);
    typeOver(ctx, field(ctx, 1), 'b}');
    state.docs = [other];
    state.activeDocId = other.id;
    byId(ctx, 'altCloseBtn').click();
    await settle();
    assert.deepEqual(cards(ctx), []);
  });
});

test('Undo in a field holding such words is the field\'s own, so it can\'t undo something else', async function () {
  await using([block('b0', [WORD])], async function (ctx) {
    openWord(ctx);
    var input = field(ctx, 1);
    function pageUndoes() {
      var ev = new ctx.win.KeyboardEvent('keydown', { key: 'z', ctrlKey: true, bubbles: true, cancelable: true });
      input.dispatchEvent(ev);
      return ev.defaultPrevented;
    }
    input.focus();
    typeOver(ctx, input, 'a}');
    assert.equal(pageUndoes(), false);
    assert.equal(raw(ctx), 'The {old || >a} boat sails.');
    setWords(ctx, input, 'ab');
    assert.equal(pageUndoes(), true);
    assert.equal(raw(ctx), WORD);
  });
});

test('the new take line keeps words that can\'t be a take, says so, and lets them go when they can', async function () {
  await using([block('b0', [WORD])], async function (ctx) {
    openWord(ctx);
    var line = byId(ctx, 'altNewInput');
    setWords(ctx, line, 'grey}');
    press(ctx, line, 'Enter');
    press(ctx, line, 'Enter');
    assert.equal(raw(ctx), WORD);
    assert.equal(line.value, 'grey}');
    assert.match(note(ctx, line).textContent, /can’t be a take as they are/);
    setWords(ctx, line, 'grey}}');
    assert.ok(note(ctx, line), 'still said while it is still so');
    setWords(ctx, line, 'grey');
    assert.equal(note(ctx, line), null);
    press(ctx, line, 'Enter');
    assert.equal(raw(ctx), 'The {old || new || >grey} boat sails.');
    setWords(ctx, line, 'blue || red');
    press(ctx, line, 'Enter');
    byId(ctx, 'altCloseBtn').click();
    await settle();
    assert.deepEqual(cards(ctx), ['blue || red']);
    assert.equal(line.value, '');
    assert.equal(note(ctx, line), null);
  });
});

test('?? with marks after it is a request, and Suggest takes the line\'s words as one', async function () {
  await using([block('b0', [WORD])], async function (ctx) {
    openWord(ctx);
    var line = byId(ctx, 'altNewInput');
    setWords(ctx, line, '?? with a }');
    press(ctx, line, 'Enter');
    assert.equal(note(ctx, line), null);
    await settle();
    setWords(ctx, line, 'plain}');
    press(ctx, line, 'Enter');
    byId(ctx, 'altAiSuggestBtn').click();
    assert.equal(note(ctx, line), null);
    await settle();
    byId(ctx, 'altCloseBtn').click();
    await settle();
    assert.deepEqual(cards(ctx), []);
  });
});

test('a paragraph\'s takes hold any words: each is stored on its own', async function () {
  await using([block('b0', ['One.', 'Two.'])], async function (ctx) {
    ctx.App.openBlockAltPopover('b0');
    typeOver(ctx, field(ctx, 1), '> a}b || c{');
    assert.equal(draft(ctx).blocks[0].variants[1], '> a}b || c{');
    var line = byId(ctx, 'altNewInput');
    setWords(ctx, line, 'd} || e');
    press(ctx, line, 'Enter');
    assert.deepEqual(Array.from(draft(ctx).blocks[0].variants), ['One.', '> a}b || c{', 'd} || e']);
    assert.equal(ctx.doc.querySelector('.wo-alt-held'), null);
  });
});

test('+ Take on words a take can\'t hold makes none, and says why', async function () {
  await using([block('b0', ['The a} boat sails.'])], async function (ctx) {
    select(ctx, 'a}');
    byId(ctx, 'selAltBtn').click();
    assert.equal(raw(ctx), 'The a} boat sails.');
    assert.equal(ctx.App.getState().undoStack.length, 0);
    assert.match(toasts(ctx), /“a}” can’t be a take/);
    select(ctx, 'boat');
    byId(ctx, 'selAltBtn').click();
    assert.equal(raw(ctx), 'The a} {boat || boat} sails.');
  });
});

test('"Write another take" on a sentence a take can\'t hold changes nothing and keeps the offer', async function () {
  await using([block('b0', ['Set } the {old || >new} boat.'])], async function (ctx) {
    openWord(ctx);
    ctx.App.switchAltGranularityTab('sentence');
    byId(ctx, 'altAnotherBtn').click();
    assert.equal(raw(ctx), 'Set } the {old || >new} boat.');
    assert.equal(ctx.App.getState().undoStack.length, 0);
    assert.deepEqual(cards(ctx), []);
    assert.match(toasts(ctx), /can’t be a take/);
    assert.ok(byId(ctx, 'altPopover').classList.contains('is-offer'));
  });
});

test('suggested takes a take can\'t hold are left out, and the others added', async function () {
  await using([block('b0', [WORD])], async function (ctx) {
    openWord(ctx);
    var added = ctx.App.appendAltOptions(['gr{ey', 'blue', '>red', 'a || b'], true, 'ai');
    assert.deepEqual(Array.from(added), ['blue']);
    assert.equal(raw(ctx), 'The {old || new || >blue} boat sails.');
    assert.deepEqual(Array.from(ctx.App.appendAltOptions(['x}'], true, 'ai')), []);
  });
});

test('removing or clearing takes never leaves first one that can\'t be', async function () {
  await using([block('b0', ['The {old || >~~new~~ x || grey} boat.']), block('b1', [WORD])], async function (ctx) {
    openWord(ctx);
    rows(ctx)[0].querySelector('.wo-icon-btn').click();
    assert.equal(raw(ctx), 'The {old || >~~new~~ x || grey} boat.');
    assert.match(toasts(ctx), /can’t be the first take/);
    draft(ctx).meta.botOptions = { old: 'ai' };
    assert.equal(ctx.App.clearBotAlternatives(), false);
    assert.equal(raw(ctx), 'The {old || >~~new~~ x || grey} boat.');
    assert.equal(ctx.App.getState().undoStack.length, 0);
    rows(ctx)[2].querySelector('.wo-icon-btn').click();
    assert.equal(raw(ctx), 'The {old || >~~new~~ x} boat.');
  });
});

test('the Lab\'s takes keep to the same rule', async function () {
  await using([block('b0', ['A boat } sails.'])], async function (ctx) {
    assert.equal(ctx.App.applyStyleFindingAsAlt('b0', 'boat', 'ship}'), false);
    assert.equal(raw(ctx), 'A boat } sails.');
    assert.match(toasts(ctx), /“ship}” can’t be a take/);
    assert.equal(ctx.App.applyStyleFindingAsAlt('b0', 'gone', 'ship'), false);
    assert.equal(ctx.App.applyStyleFindingAsAlt('b0', 'boat', 'ship'), true);
    assert.equal(raw(ctx), 'A {boat || >ship} } sails.');
  });
});
