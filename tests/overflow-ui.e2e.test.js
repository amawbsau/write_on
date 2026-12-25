'use strict';

// The Overflow drawer and the sweeps at their edges (stream #188, app-split step 6 part 16:
// src/overflow-ui.js): the panel on a narrow screen, the note box and scratch notes, a card
// dragged into the page, the card's editor, what has nothing to do, and what is stored. Written on
// the code as it stood in app.js, before the move; tests/sweep-whole.e2e.test.js pins what
// sweeping, Use and Edit keep, and tests/overflow-bin.e2e.test.js Recently deleted.
var test = require('node:test');
var assert = require('node:assert/strict');
var appDom = require('./helpers/app-dom.js');

/** The app with these paragraphs as the draft and these cards in Overflow; `width` answers the media queries. */
async function withApp(options, run) {
  var o = options || {};
  var ctx = appDom.open({
    beforeParse: function (win) {
      if (!o.width) return;
      Object.defineProperty(win, 'innerWidth', { value: o.width, configurable: true });
      win.matchMedia = function (query) {
        var max = /max-width:\s*(\d+)px/.exec(query);
        return { matches: Boolean(max) && o.width <= Number(max[1]), media: query, addEventListener: function () {}, addListener: function () {} };
      };
    }
  });
  try {
    ctx.App.createNewDraft();
    var doc = ctx.App.getDoc();
    doc.blocks = (o.blocks || ['One.', 'Two.']).map(function (words, i) { return Object.assign(ctx.Core.createBlock('p', [words]), { id: 'b' + i }); });
    doc.overflow = (o.cards || []).map(function (words, i) { return { id: 'o' + i, text: words, createdAt: i }; });
    ctx.App.getState().undoStack.length = 0;
    ctx.App.switchDraft(doc.id);
    await run(ctx);
  } finally {
    await appDom.closeApp(ctx.dom);
  }
}

function node(ctx, id) { return ctx.doc.getElementById(id); }
function click(ctx, id) { node(ctx, id).click(); }
function card(ctx, i) { return ctx.doc.querySelectorAll('#overflowList .wo-card')[i || 0]; }
function words(ctx) { return Array.from(ctx.App.getDoc().blocks, function (b) { return b.variants[0]; }); }
function cards(ctx) { return Array.from(ctx.App.getDoc().overflow, function (c) { return c.text; }); }
function toasts(ctx) { return node(ctx, 'toastContainer').textContent; }
function open(ctx) { return appDom.shown(ctx, 'overflowDrawer'); }

function button(ctx, label, i) {
  return Array.prototype.filter.call(card(ctx, i).querySelectorAll('button'), function (b) { return b.textContent === label; })[0];
}

function key(ctx, target, name, more) {
  var ev = new ctx.win.KeyboardEvent('keydown', Object.assign({ key: name, bubbles: true, cancelable: true }, more));
  target.dispatchEvent(ev);
  return ev;
}

function drag(ctx, target, type, transfer) {
  var ev = new ctx.win.Event(type, { bubbles: true, cancelable: true });
  if (transfer) ev.dataTransfer = transfer;
  target.dispatchEvent(ev);
  return ev;
}

function block(ctx, i) { return ctx.doc.querySelector('.wo-block[data-block-id="b' + i + '"]'); }

test('the bar and the close button open and close Overflow, and closing puts its extras away', async function () {
  await withApp({}, async function (ctx) {
    assert.ok(!open(ctx));
    click(ctx, 'overflowToggleBtn');
    assert.ok(open(ctx));
    assert.ok(ctx.App.getState().overflowOpen);
    click(ctx, 'overflowExtrasBtn');
    assert.ok(node(ctx, 'overflowDrawer').classList.contains('is-extras-open'));
    assert.equal(ctx.doc.activeElement, node(ctx, 'overflowInput'));
    click(ctx, 'overflowExtrasBtn');
    assert.equal(node(ctx, 'overflowExtrasBtn').getAttribute('aria-expanded'), 'false');
    click(ctx, 'overflowExtrasBtn');
    click(ctx, 'closeOverflowBtn');
    assert.ok(!open(ctx));
    assert.ok(!node(ctx, 'overflowDrawer').classList.contains('is-extras-open'));
    assert.equal(node(ctx, 'overflowExtrasBtn').getAttribute('aria-expanded'), 'false');
    click(ctx, 'minOverflowBtn');
    assert.ok(open(ctx));
    click(ctx, 'overflowToggleBtn');
    assert.ok(!open(ctx));
  });
});

test('the command for scratch notes opens a closed Overflow at its extras', async function () {
  await withApp({}, async function (ctx) {
    ctx.App.runCommand({ run: 'overflowExtras' });
    assert.ok(open(ctx));
    assert.ok(node(ctx, 'overflowDrawer').classList.contains('is-extras-open'));
    assert.equal(ctx.doc.activeElement, node(ctx, 'overflowInput'));
    ctx.App.runCommand({ controls: ['overflowToggleBtn'] });
    assert.ok(!open(ctx));
  });
});

test('on a narrow screen Overflow closes for the outline, and on a phone Use closes it', async function () {
  await withApp({ width: 390, cards: ['Spare.', 'Second.'] }, async function (ctx) {
    click(ctx, 'mobileBarOverflowBtn');
    assert.ok(open(ctx));
    click(ctx, 'outlinePanelBtn');
    assert.ok(!open(ctx), 'the outline took the room');
    click(ctx, 'overflowToggleBtn');
    assert.ok(open(ctx));
    assert.ok(!appDom.shown(ctx, 'outlineDrawer'));
    ctx.App.getState().activeBlockId = 'b0';
    button(ctx, 'Use').click();
    assert.deepEqual(words(ctx), ['One.', 'Spare.', 'Two.']);
    assert.ok(!open(ctx), 'back to the page');
  });
});

test('on a wide screen Use leaves Overflow open; with no paragraph chosen the card goes to the end', async function () {
  await withApp({ width: 1400, cards: ['Spare.'] }, async function (ctx) {
    click(ctx, 'overflowToggleBtn');
    ctx.App.getState().activeBlockId = null;
    button(ctx, 'Use').click();
    assert.deepEqual(words(ctx), ['One.', 'Two.', 'Spare.']);
    assert.ok(open(ctx));
    assert.match(toasts(ctx), /Inserted card back into draft/);
    assert.equal(ctx.App.getState().activeBlockId, ctx.App.getDoc().blocks[2].id);
  });
});

test('a note is kept by the button or Enter, at the top; Shift, Ctrl, Cmd and an IME leave it in the box', async function () {
  await withApp({ cards: ['Older.'] }, async function (ctx) {
    click(ctx, 'overflowToggleBtn');
    var box = node(ctx, 'overflowInput');
    var submit = function () { node(ctx, 'overflowAddForm').dispatchEvent(new ctx.win.Event('submit', { bubbles: true, cancelable: true })); };
    box.value = '   ';
    submit();
    assert.deepEqual(cards(ctx), ['Older.']);
    box.value = '  By button.  ';
    submit();
    assert.deepEqual(cards(ctx), ['By button.', 'Older.']);
    assert.equal(box.value, '');
    box.value = 'By Enter.';
    [{ shiftKey: true }, { ctrlKey: true }, { metaKey: true }, { isComposing: true }].forEach(function (held) {
      assert.equal(key(ctx, box, 'Enter', held).defaultPrevented, false, Object.keys(held)[0]);
    });
    assert.equal(key(ctx, box, 'a').defaultPrevented, false);
    assert.equal(cards(ctx).length, 2);
    assert.equal(key(ctx, box, 'Enter').defaultPrevented, true);
    assert.deepEqual(cards(ctx), ['By Enter.', 'By button.', 'Older.']);
    assert.equal(node(ctx, 'overflowBadge').textContent, '3');
    assert.equal(card(ctx).querySelector('.wo-card-text').textContent, 'By Enter.', 'the open drawer shows it at once');
    await appDom.settle(ctx);
    assert.match(ctx.win.localStorage.getItem(appDom.KEYS.docs), /"text":"By Enter\."/);
  });
});

test('the note box grows with its note and is two rows again when empty', async function () {
  await withApp({}, async function (ctx) {
    var box = node(ctx, 'overflowInput');
    Object.defineProperty(box, 'scrollHeight', { configurable: true, value: 90 });
    box.value = 'A long note';
    box.dispatchEvent(new ctx.win.Event('input', { bubbles: true }));
    assert.equal(box.style.height, '90px');
    box.value = '';
    box.dispatchEvent(new ctx.win.Event('input', { bubbles: true }));
    assert.equal(box.style.height, '');
  });
});

test('scratch notes are saved with the draft and drawn again, but not over the box being typed in', async function () {
  await withApp({}, async function (ctx) {
    click(ctx, 'overflowToggleBtn');
    var scratch = node(ctx, 'overflowScratchpad');
    scratch.value = 'An outline.';
    scratch.dispatchEvent(new ctx.win.Event('input', { bubbles: true }));
    assert.equal(ctx.App.getDoc().meta.overflowNotes, 'An outline.');
    await appDom.settle(ctx);
    assert.match(ctx.win.localStorage.getItem(appDom.KEYS.docs), /"overflowNotes":"An outline\."/);
    click(ctx, 'closeOverflowBtn');
    scratch.value = 'stale';
    click(ctx, 'overflowToggleBtn');
    assert.equal(scratch.value, 'An outline.');
    scratch.focus();
    scratch.value = 'typing';
    ctx.App.getDoc().meta.overflowNotes = 'from elsewhere';
    ctx.App.refreshStatsAndLabIndicators();
    assert.equal(scratch.value, 'typing');
  });
});

test('a card dragged onto a paragraph goes in after it; the paragraph takes only a card', async function () {
  await withApp({ cards: ['Spare.', 'Second.'] }, async function (ctx) {
    click(ctx, 'overflowToggleBtn');
    assert.equal(drag(ctx, block(ctx, 0), 'dragover', { dropEffect: '' }).defaultPrevented, false, 'nothing dragged');
    assert.equal(drag(ctx, block(ctx, 0), 'drop').defaultPrevented, false);
    assert.equal(drag(ctx, block(ctx, 0), 'drop', { getData: function () { return ''; } }).defaultPrevented, false);
    var given = {};
    var transfer = { setData: function (kind, value) { given[kind] = value; } };
    drag(ctx, card(ctx), 'dragstart', transfer);
    assert.equal(transfer.effectAllowed, 'move');
    assert.deepEqual(given, { 'text/wo-overflow-id': 'o0', 'text/plain': 'Spare.' });
    assert.ok(card(ctx).classList.contains('is-dragging'));
    var over = { dropEffect: '' };
    assert.equal(drag(ctx, block(ctx, 0), 'dragover', over).defaultPrevented, true);
    assert.equal(over.dropEffect, 'move');
    assert.equal(drag(ctx, block(ctx, 0), 'dragover').defaultPrevented, true);
    assert.equal(drag(ctx, block(ctx, 0), 'drop', {}).defaultPrevented, true);
    assert.deepEqual(words(ctx), ['One.', 'Spare.', 'Two.']);
    assert.equal(ctx.App.getState().draggedOverflowId, null);
    ctx.App.performUndo();
    assert.deepEqual(words(ctx), ['One.', 'Two.']);
    assert.deepEqual(cards(ctx), ['Spare.', 'Second.']);
  });
});

test('a drop that only the data names still goes in, a dragged card ends where it was, and a card with no data drags', async function () {
  await withApp({ cards: ['Spare.'] }, async function (ctx) {
    click(ctx, 'overflowToggleBtn');
    drag(ctx, card(ctx), 'dragstart', { setData: function () { throw new Error('refused'); } });
    assert.equal(ctx.App.getState().draggedOverflowId, 'o0');
    drag(ctx, card(ctx), 'dragend');
    assert.equal(ctx.App.getState().draggedOverflowId, null);
    assert.ok(!card(ctx).classList.contains('is-dragging'));
    drag(ctx, card(ctx), 'dragstart');
    assert.equal(ctx.App.getState().draggedOverflowId, 'o0');
    drag(ctx, card(ctx), 'dragend');
    assert.equal(drag(ctx, block(ctx, 1), 'drop', { getData: function (kind) { return kind === 'text/wo-overflow-id' ? 'o0' : ''; } }).defaultPrevented, true);
    assert.deepEqual(words(ctx), ['One.', 'Two.', 'Spare.']);
    assert.equal(ctx.App.insertOverflowCard('o0'), false, 'gone already');
  });
});

test('the card editor: a click opens it once; Escape, an empty box, Enter, Ctrl+Enter and Cmd+Enter', async function () {
  await withApp({ cards: ['Spare.'] }, async function (ctx) {
    click(ctx, 'overflowToggleBtn');
    var edit = function (value) {
      card(ctx).querySelector('.wo-card-text').click();
      var box = card(ctx).querySelector('.wo-card-editor');
      assert.equal(box.selectionStart, box.value.length, 'the caret at the end');
      box.value = value;
      return box;
    };
    var box = edit('Changed.');
    assert.equal(card(ctx).getAttribute('draggable'), 'false');
    button(ctx, 'Edit').click();
    assert.equal(card(ctx).querySelectorAll('.wo-card-editor').length, 1);
    assert.equal(key(ctx, box, 'a').defaultPrevented, false);
    assert.equal(key(ctx, box, 'Enter', { shiftKey: true }).defaultPrevented, false);
    assert.equal(key(ctx, box, 'Escape').defaultPrevented, true);
    assert.deepEqual(cards(ctx), ['Spare.']);
    edit('   ').blur();
    assert.deepEqual(cards(ctx), ['Spare.']);
    [['One', {}], ['Two', { ctrlKey: true }], ['Three', { metaKey: true }]].forEach(function (way) {
      key(ctx, edit(way[0]), 'Enter', way[1]);
      assert.deepEqual(cards(ctx), [way[0]]);
      assert.equal(card(ctx).querySelector('.wo-card-text').textContent, way[0]);
    });
  });
});

test('Copy says so; an empty Overflow says what it is for', async function () {
  await withApp({ cards: ['Spare.'] }, async function (ctx) {
    var copied = [];
    Object.defineProperty(ctx.win.navigator, 'clipboard', { configurable: true, value: { writeText: function (t) { copied.push(t); return Promise.resolve(); } } });
    click(ctx, 'overflowToggleBtn');
    button(ctx, 'Copy').click();
    await appDom.settle(ctx);
    assert.deepEqual(copied, ['Spare.']);
    assert.match(toasts(ctx), /Copied Overflow card/);
    button(ctx, 'Delete').click();
    assert.match(node(ctx, 'overflowList').querySelector('.wo-empty-state').textContent, /^Overflow is empty/);
  });
});

test('there is nothing to sweep with no selection and no paragraph chosen, or for a paragraph that has gone', async function () {
  await withApp({}, async function (ctx) {
    var state = ctx.App.getState();
    state.activeBlockId = null;
    state.selectionState = null;
    click(ctx, 'selOverflowBtn');
    ctx.App.runCommand({ run: 'sweep' });
    state.selectionState = { text: '   ' };
    click(ctx, 'selOverflowBtn');
    assert.equal(ctx.App.sweepBlockToOverflow('gone'), false);
    assert.deepEqual(words(ctx), ['One.', 'Two.']);
    assert.deepEqual(cards(ctx), []);
    assert.equal(state.undoStack.length, 0);
  });
});

test('the block menu\'s sweep and the command store the card with the draft', async function () {
  await withApp({ blocks: ['One.', 'Two.', 'Three.'] }, async function (ctx) {
    ctx.App.getState().activeBlockId = 'b0';
    ctx.App.runCommand({ run: 'sweep' });
    block(ctx, 1).querySelector('.wo-gutter-btn').dispatchEvent(new ctx.win.MouseEvent('click', { bubbles: true, shiftKey: true }));
    click(ctx, 'blkSweepOverflowBtn');
    assert.deepEqual(cards(ctx), ['Two.', 'One.']);
    assert.match(toasts(ctx), /Swept block to Overflow/);
    await appDom.settle(ctx);
    var stored = JSON.parse(ctx.win.localStorage.getItem(appDom.KEYS.docs)).docs.filter(function (d) { return d.id === ctx.App.getDoc().id; })[0];
    assert.deepEqual(stored.overflow.map(function (c) { return Object.keys(c); }), [['id', 'text', 'createdAt'], ['id', 'text', 'createdAt']]);
    assert.deepEqual(stored.blocks.map(function (b) { return b.variants; }), [['Three.']]);
  });
});
