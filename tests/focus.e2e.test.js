'use strict';

// Focus mode and small polish (slice 10 of docs/reviews/2026-12-11-ui-slices.md, mockups 7 and 8),
// in jsdom: focus mode shows a hairline filling towards the word target, one quiet line (words,
// session time, words added, saved) and a small dock (Drafts, Lab, Overflow, palette); Esc leaves
// it; "Write_On ON" and "Bar" are gone. Overflow's "Insert into Draft" is an outline button, and
// Settings says what ghost visibility does.
var test = require('node:test');
var assert = require('node:assert/strict');
var appDom = require('./helpers/app-dom.js');

// Focus mode keeps its session time ticking; leave it after each test so nothing keeps running.
var opened = [];
test.afterEach(function () {
  opened.splice(0).forEach(function (app) { app.toggleMinimalChrome(false); });
});

function open() {
  var ctx = appDom.open();
  opened.push(ctx.App);
  var state = ctx.App.getState();
  var draft = ctx.Core.parseWorkingMarkdown('# Harbour\n\nThe boats came home at dusk.\n', { title: 'Harbour' });
  state.docs.unshift(draft);
  ctx.App.switchDraft(draft.id);
  return ctx;
}

function press(ctx, key, opts) {
  var o = opts || {};
  ctx.doc.dispatchEvent(new ctx.win.KeyboardEvent('keydown', {
    key: key, ctrlKey: Boolean(o.ctrlKey), shiftKey: Boolean(o.shiftKey), bubbles: true, cancelable: true
  }));
}

function enterFocus(ctx) {
  ctx.doc.getElementById('chromeToggleBtn').click();
  assert.equal(ctx.doc.documentElement.getAttribute('data-chrome'), 'minimal');
}

function text(ctx, id) {
  return ctx.doc.getElementById(id).textContent.trim();
}

function addParagraph(ctx, words) {
  var draft = ctx.App.getDoc();
  draft.blocks.push(ctx.Core.createBlock('p', [words]));
  ctx.App.switchDraft(draft.id);
}

test('focus mode shows one quiet line: words, session time, words added and saved', function () {
  var ctx = open();
  enterFocus(ctx);
  var hud = ctx.doc.getElementById('minimalHud');
  assert.equal(text(ctx, 'minWordsText'), '7 words');
  assert.equal(text(ctx, 'minSessionTime'), '0 min');
  assert.equal(text(ctx, 'minWordsAdded'), '+0 added');
  assert.match(text(ctx, 'minSavedText'), /^(Saved|Saving…)$/);

  ctx.App.getState().focusSession.startedAt -= 25 * 60 * 1000;
  addParagraph(ctx, 'Gulls circled over the wall.');
  assert.equal(text(ctx, 'minWordsAdded'), '+5 added');
  assert.equal(text(ctx, 'minSessionTime'), '25 min');

  assert.doesNotMatch(hud.textContent, /drafti.ng ON/);
  assert.doesNotMatch(hud.textContent, /\bBar\b/);
  assert.equal(ctx.doc.getElementById('minWordCountSwitch'), null);
});

test('a hairline at the top fills towards the word target, and is hidden without one', function () {
  var ctx = open();
  enterFocus(ctx);
  var line = ctx.doc.getElementById('minTargetLine');
  assert.ok(line.classList.contains('wo-hidden'), 'no target, no hairline');

  ctx.App.getDoc().meta.targetWords = 14;
  ctx.App.switchDraft(ctx.App.getDoc().id);
  assert.ok(!line.classList.contains('wo-hidden'));
  assert.equal(line.getAttribute('role'), 'progressbar');
  assert.equal(line.getAttribute('aria-valuenow'), '50');
  assert.equal(line.getAttribute('aria-valuetext'), '7 of 14 words');
  assert.equal(ctx.doc.getElementById('minTargetFill').style.width, '50%');
});

test('the dock holds Drafts, Lab, Overflow and the palette, and each opens its place', function () {
  var ctx = open();
  enterFocus(ctx);
  var dock = ctx.doc.getElementById('minDock');
  var ids = Array.prototype.map.call(dock.querySelectorAll('button'), function (b) { return b.id; });
  assert.deepEqual(ids, ['minDraftsBtn', 'minLabBtn', 'minOverflowBtn', 'minPaletteBtn']);

  ctx.doc.getElementById('minLabBtn').click();
  assert.ok(!ctx.doc.getElementById('labDrawer').classList.contains('wo-hidden'));
  assert.equal(ctx.doc.getElementById('minLabCount').textContent, ctx.doc.getElementById('labBadge').textContent);

  ctx.doc.getElementById('minOverflowBtn').click();
  assert.ok(!ctx.doc.getElementById('overflowDrawer').classList.contains('wo-hidden'));

  ctx.doc.getElementById('minPaletteBtn').click();
  assert.ok(!ctx.doc.getElementById('commandPalette').classList.contains('wo-hidden'));
  assert.equal(ctx.doc.getElementById('minPaletteBtn').getAttribute('aria-label'), 'Command palette');
});

test('Esc leaves focus mode; with the palette open, Esc closes only the palette', function () {
  var ctx = open();
  enterFocus(ctx);
  press(ctx, 'k', { ctrlKey: true });
  assert.ok(!ctx.doc.getElementById('commandPalette').classList.contains('wo-hidden'));
  press(ctx, 'Escape');
  assert.ok(ctx.doc.getElementById('commandPalette').classList.contains('wo-hidden'));
  assert.equal(ctx.doc.documentElement.getAttribute('data-chrome'), 'minimal');

  press(ctx, 'Escape');
  assert.equal(ctx.doc.documentElement.getAttribute('data-chrome'), 'full');
  assert.ok(ctx.doc.getElementById('minimalHud').classList.contains('wo-hidden'));
  assert.equal(ctx.App.getState().settings.chrome, 'full');
});

test('the leave button names Esc; the view modes and the Lab guide stay in the palette', function () {
  var ctx = open();
  enterFocus(ctx);
  var leave = ctx.doc.getElementById('minExpandChromeBtn');
  assert.equal(leave.getAttribute('aria-label'), 'Leave focus mode');
  assert.match(leave.title, /Esc/);
  leave.click();
  assert.equal(ctx.doc.documentElement.getAttribute('data-chrome'), 'full');

  var Commands = ctx.win.WriteOnCommands;
  var write = Commands.COMMANDS.filter(function (c) { return c.id === 'view.modeWrite'; })[0];
  ctx.App.runCommand(write);
  assert.ok(ctx.doc.documentElement.classList.contains('wo-mode-write'));
  var review = Commands.COMMANDS.filter(function (c) { return c.id === 'view.modeReview'; })[0];
  ctx.App.runCommand(review);
  assert.ok(ctx.doc.documentElement.classList.contains('wo-mode-review'));

  var guide = Commands.COMMANDS.filter(function (c) { return c.id === 'view.labGuide'; })[0];
  ctx.App.runCommand(guide);
  assert.ok(!ctx.doc.getElementById('labGuideOverlay').classList.contains('wo-hidden'));
});

// Since U11c (the owner, 13 December) the card's buttons are quiet words with no box.
test('Overflow\'s Use (once "Insert into Draft") is a quiet button, not the accent', function () {
  var ctx = open();
  ctx.App.sweepBlockToOverflow(ctx.App.getDoc().blocks[1].id);
  ctx.doc.getElementById('overflowToggleBtn').click();
  var insert = Array.prototype.filter.call(ctx.doc.querySelectorAll('#overflowList .wo-card button'), function (b) {
    return b.textContent === 'Use';
  })[0];
  assert.ok(insert.classList.contains('wo-btn-quiet'));
  assert.ok(!insert.classList.contains('wo-btn-outline'));
  assert.ok(!insert.classList.contains('wo-btn-accent'));
});

test('Settings says what ghost visibility does', function () {
  var ctx = open();
  var range = ctx.doc.getElementById('settingGhostOpacity');
  var note = ctx.doc.getElementById(range.getAttribute('aria-describedby'));
  assert.ok(note, 'the slider is described');
  assert.match(note.textContent, /ghost/i);
  assert.match(note.textContent, /word count/);
  assert.match(note.textContent, /export/);
});

test('LAB in focus mode opens the Lab sidebar', function () {
  var ctx = open();
  ctx.doc.querySelector('#settingTheme input[value="tock-dark"]').click();
  enterFocus(ctx);
  ctx.doc.getElementById('minLabBtn').click();
  assert.ok(!ctx.doc.getElementById('labDrawer').classList.contains('wo-hidden'));
  assert.ok(ctx.doc.getElementById('labGuideOverlay').classList.contains('wo-hidden'));
});

// The palette takes you to Overflow's note box.
function paletteRun(ctx, id) {
  var cmd = ctx.win.WriteOnCommands.COMMANDS.filter(function (c) { return c.id === id; })[0];
  assert.ok(cmd, id + ' is registered');
  assert.ok(ctx.win.WriteOnCommands.inPalette(cmd), 'and in the palette');
  ctx.App.runCommand(cmd);
}

test('the palette\'s "Overflow: new card and margin notes" opens Overflow with the caret in its box', function () {
  var ctx = open();
  var drawer = ctx.doc.getElementById('overflowDrawer');
  paletteRun(ctx, 'overflow.extras');
  assert.ok(!drawer.classList.contains('wo-hidden'), 'Overflow opens');
  assert.equal(ctx.doc.activeElement, ctx.doc.getElementById('overflowInput'));
  var scratch = ctx.doc.getElementById('overflowScratchpad');
  scratch.value = 'An outline, roughly.';
  scratch.dispatchEvent(new ctx.win.Event('input', { bubbles: true }));
  assert.equal(ctx.App.getDoc().meta.overflowNotes, 'An outline, roughly.', 'the margin notes still keep');
});

// Slice U2 (issue #21): Overflow takes typing and works on a phone. "Write a note…" at the top
// adds a card on Enter (Shift+Enter a new line); a card's text is edited in place by tapping or
// clicking into it; each card's Use puts it into the page after the paragraph that last held the
// caret (the end if none), through the same path as a drag, so the same undo and session stats.
var STORAGE_DOCS_KEY = appDom.KEYS.docs;

function overflowWith(ctx, texts) {
  var docModel = ctx.App.getDoc();
  docModel.overflow = texts.map(function (t, i) { return { id: 'ov_u2_' + i, text: t, createdAt: i }; });
  ctx.App.toggleOverflowDrawer(true);
  return docModel;
}

function keydown(ctx, target, key, opts) {
  var o = opts || {};
  var ev = new ctx.win.KeyboardEvent('keydown', {
    key: key, shiftKey: Boolean(o.shiftKey), ctrlKey: Boolean(o.ctrlKey), isComposing: Boolean(o.isComposing),
    bubbles: true, cancelable: true
  });
  target.dispatchEvent(ev);
  return ev;
}

function cardButton(ctx, label, index) {
  var card = ctx.doc.querySelectorAll('#overflowList .wo-card')[index || 0];
  return Array.prototype.filter.call(card.querySelectorAll('button'), function (b) { return b.textContent === label; })[0];
}

test('Overflow: Enter in "Write a note…" adds a card and keeps the field ready; Shift+Enter is a new line', function () {
  var ctx = open();
  var docModel = overflowWith(ctx, []);
  var input = ctx.doc.getElementById('overflowInput');
  assert.equal(input.getAttribute('placeholder'), 'Write a note…');
  input.focus();
  input.value = 'A spare line about the harbour.';
  var shift = keydown(ctx, input, 'Enter', { shiftKey: true });
  assert.ok(!shift.defaultPrevented, 'Shift+Enter leaves the textarea to start a new line');
  assert.equal(docModel.overflow.length, 0);
  var composing = keydown(ctx, input, 'Enter', { isComposing: true });
  assert.ok(!composing.defaultPrevented, 'Enter that ends an IME composition adds nothing');
  assert.equal(docModel.overflow.length, 0);

  var enter = keydown(ctx, input, 'Enter');
  assert.ok(enter.defaultPrevented);
  assert.equal(docModel.overflow.length, 1);
  assert.equal(docModel.overflow[0].text, 'A spare line about the harbour.');
  assert.equal(input.value, '', 'the field empties for the next note');
  assert.equal(ctx.doc.activeElement, input, 'and keeps the caret');
  assert.equal(ctx.doc.querySelectorAll('#overflowList .wo-card').length, 1, 'the card shows at once');
  assert.equal(ctx.doc.getElementById('overflowBadge').textContent, '1');

  keydown(ctx, input, 'Enter');
  assert.equal(docModel.overflow.length, 1, 'an empty note adds nothing');
});

test('Overflow: when empty, it says you can write a note here as well as sweep', function () {
  var ctx = open();
  overflowWith(ctx, []);
  var empty = ctx.doc.querySelector('#overflowList .wo-empty-state');
  assert.match(empty.textContent, /Overflow is empty/);
  assert.match(empty.textContent, /[Ww]rite a note/);
  assert.match(empty.textContent, /sweep/);
});

test('Overflow: a card is edited in place by clicking into its text; Enter keeps it, Escape leaves it as it was', function () {
  var ctx = open();
  var docModel = overflowWith(ctx, ['The tide was out.', 'Gulls on the wall.']);
  var card = ctx.doc.querySelector('#overflowList .wo-card');
  card.querySelector('.wo-card-text').click();
  var editor = card.querySelector('.wo-card-editor');
  assert.ok(editor, 'clicking the text opens it for editing in the card');
  assert.equal(ctx.doc.activeElement, editor);
  assert.equal(editor.value, 'The tide was out.');
  assert.equal(card.getAttribute('draggable'), 'false', 'no drag starts while its text is being edited');
  editor.value = 'The tide was far out.';
  var shift = keydown(ctx, editor, 'Enter', { shiftKey: true });
  assert.ok(!shift.defaultPrevented, 'Shift+Enter is a new line in the card');
  keydown(ctx, editor, 'Enter');
  assert.equal(docModel.overflow[0].text, 'The tide was far out.');
  assert.ok(!ctx.doc.querySelector('#overflowList .wo-card-editor'), 'the card shows its text again');
  assert.match(ctx.win.localStorage.getItem(STORAGE_DOCS_KEY), /The tide was far out\./, 'saved as cards are');

  var second = ctx.doc.querySelectorAll('#overflowList .wo-card')[1];
  second.querySelector('.wo-card-text').click();
  var ed2 = second.querySelector('.wo-card-editor');
  ed2.value = 'Something else.';
  keydown(ctx, ed2, 'Escape');
  assert.equal(docModel.overflow[1].text, 'Gulls on the wall.', 'Escape keeps the card as it was');
  assert.equal(ctx.doc.querySelectorAll('#overflowList .wo-card')[1].getAttribute('draggable'), 'true', 'and it drags again');

  assert.ok(cardButton(ctx, 'Edit'), 'the Edit button is still there');
});

test('Overflow: Use puts the card after the paragraph that last held the caret, exactly as a drop there does', function () {
  var ctx = open();
  var docModel = ctx.App.getDoc();
  docModel.blocks.push(ctx.Core.createBlock('p', ['The nets were drying.']));
  ctx.App.switchDraft(docModel.id);
  var firstId = docModel.blocks[0].id;
  ctx.doc.querySelector('.wo-block[data-block-id="' + firstId + '"] .wo-editable').dispatchEvent(new ctx.win.FocusEvent('focus'));
  overflowWith(ctx, ['Used from the phone.', 'Dropped by mouse.']);
  var drafted = docModel.meta.sessionStats.drafted || 0;
  var blocksBefore = docModel.blocks.length;

  var use = cardButton(ctx, 'Use');
  assert.ok(use, 'each card has Use');
  assert.match(use.getAttribute('aria-label'), /^Use: put this card into the page/);
  use.click();
  assert.equal(docModel.blocks[1].variants[0], 'Used from the phone.');
  assert.equal(docModel.overflow.length, 1, 'the card leaves Overflow');
  assert.equal(docModel.meta.sessionStats.drafted, drafted + 1, 'counted as drafted, as a drag is');

  // A drop of the other card on the same paragraph lands in the same place.
  var target = ctx.doc.querySelector('.wo-block[data-block-id="' + firstId + '"]');
  var dragged = ctx.doc.querySelector('#overflowList .wo-card');
  dragged.dispatchEvent(new ctx.win.Event('dragstart', { bubbles: true }));
  target.dispatchEvent(new ctx.win.Event('drop', { bubbles: true, cancelable: true }));
  assert.equal(docModel.blocks[1].variants[0], 'Dropped by mouse.', 'drag and drop still work, to the same place');
  assert.equal(docModel.blocks[2].variants[0], 'Used from the phone.');
  assert.equal(docModel.meta.sessionStats.drafted, drafted + 2);

  ctx.App.performUndo();
  ctx.App.performUndo();
  assert.equal(ctx.App.getDoc().overflow.length, 2, 'Undo puts both cards back in Overflow');
  assert.equal(ctx.App.getDoc().blocks.length, blocksBefore);
});

test('Overflow: Use with no caret in the draft puts the card at the end', function () {
  var ctx = open();
  var docModel = ctx.App.getDoc();
  ctx.App.getState().activeBlockId = null;
  overflowWith(ctx, ['A closing line.']);
  cardButton(ctx, 'Use').click();
  assert.equal(docModel.blocks[docModel.blocks.length - 1].variants[0], 'A closing line.');
});

test('Overflow: on a phone, Use closes Overflow so the card is seen landing; wider, Overflow stays open', function () {
  var ctx = open();
  var drawer = ctx.doc.getElementById('overflowDrawer');
  overflowWith(ctx, ['One.', 'Two.']);
  cardButton(ctx, 'Use').click();
  assert.ok(!drawer.classList.contains('wo-hidden'), 'on a wide screen Overflow stays open');
  Object.defineProperty(ctx.win, 'innerWidth', { value: 390, configurable: true });
  cardButton(ctx, 'Use').click();
  assert.ok(drawer.classList.contains('wo-hidden'), 'on a phone it closes');
  assert.equal(ctx.doc.getElementById('overflowToggleBtn').getAttribute('aria-pressed'), 'false');
});

// Slice U10 (the owner, 13 December 2026): a card dragged from Overflow into the draft is a move,
// not a copy, so iPadOS draws no green "+" copy badge on it. The badge is the system's: only the
// iPad can show it gone; this checks the effects the page asks for.
test('Overflow: a card dragged into the draft is a move, not a copy', function () {
  var ctx = open();
  var docModel = ctx.App.getDoc();
  overflowWith(ctx, ['Moved, not copied.']);
  function withTransfer(type) {
    var ev = new ctx.win.Event(type, { bubbles: true, cancelable: true });
    var transfer = { effectAllowed: 'uninitialized', dropEffect: 'none', data: {}, setData: function (k, v) { this.data[k] = v; }, getData: function (k) { return this.data[k] || ''; } };
    Object.defineProperty(ev, 'dataTransfer', { value: transfer });
    return ev;
  }
  var start = withTransfer('dragstart');
  ctx.doc.querySelector('#overflowList .wo-card').dispatchEvent(start);
  assert.equal(start.dataTransfer.effectAllowed, 'move', 'the card offers only a move');
  var over = withTransfer('dragover');
  ctx.doc.querySelector('.wo-block[data-block-id="' + docModel.blocks[0].id + '"]').dispatchEvent(over);
  assert.equal(over.defaultPrevented, true, 'the paragraph takes it');
  assert.equal(over.dataTransfer.dropEffect, 'move', 'as a move');
  var stray = withTransfer('dragover');
  ctx.App.getState().draggedOverflowId = null;
  ctx.doc.querySelector('.wo-block[data-block-id="' + docModel.blocks[0].id + '"]').dispatchEvent(stray);
  assert.equal(stray.dataTransfer.dropEffect, 'none', 'other drags are left alone');
});

// U11c (the owner, 14 December): the writing box grows with its note, and is back to its rows once stashed.
test('Overflow\'s writing box takes its note\'s height as it is typed, and drops it once the card is stashed', function () {
  var ctx = open();
  ctx.doc.getElementById('overflowToggleBtn').click();
  var box = ctx.doc.getElementById('overflowInput');
  box.value = 'A note\nover\nseveral lines';
  box.dispatchEvent(new ctx.win.Event('input', { bubbles: true }));
  assert.match(box.style.height, /px$/, 'a height from its text');
  box.dispatchEvent(new ctx.win.KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
  assert.equal(box.value, '');
  assert.equal(box.style.height, '', 'its own two rows again');
  assert.equal(ctx.App.getDoc().overflow[0].text, 'A note\nover\nseveral lines');
});

// A phone is a matchMedia stub: jsdom has no media queries.
function openAt(phone) {
  var ctx = appDom.open({
    beforeParse: function (win) {
      win.matchMedia = function (query) {
        return { matches: phone && query.indexOf('max-width: 640px') !== -1, media: query, addEventListener: function () {}, addListener: function () {} };
      };
    }
  });
  opened.push(ctx.App);
  var draft = ctx.Core.parseWorkingMarkdown('# Harbour\n\nThe boats came home at dusk.\n', { title: 'Harbour' });
  ctx.App.getState().docs.unshift(draft);
  ctx.App.switchDraft(draft.id);
  ctx.App.getState().lastPointerType = 'touch';
  return ctx;
}

function toasts(ctx) {
  return Array.prototype.map.call(ctx.doc.querySelectorAll('#toastContainer .wo-toast'), function (t) { return t.textContent; });
}

// FW-07 B (stream #259, ADR 0068): focus mode opens with no notice over the text, by touch too. The
// hints of U11a and U19 are gone; the button they named is in its corner until the first key.
test('FW-07: entering focus mode by touch says nothing over the text; "Leave ×" is on screen', function () {
  var ctx = openAt(true);
  enterFocus(ctx);
  assert.deepEqual(toasts(ctx), []);
  assert.ok(!ctx.doc.getElementById('minExpandChromeBtn').closest('.wo-hidden'));
  var wide = openAt(false);
  enterFocus(wide);
  assert.deepEqual(toasts(wide), [], 'wider than a phone');
});
