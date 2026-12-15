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
  var dom = appDom.openApp({ beforeParse: appDom.stubBrowserServices });
  var win = dom.window;
  var ctx = { dom: dom, win: win, doc: win.document, App: win.WriteOnApp, Core: win.WriteOnCore };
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

  assert.doesNotMatch(hud.textContent, /Write_On ON/);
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

// Midnight blue's count line (slice 15b): it reads the draft, or the selection while there is one
// in the page; a selection outside the page is not counted.
test('the count line holds the draft\'s words and characters, or the selection\'s', function () {
  var ctx = open();
  enterFocus(ctx);
  var stats = ctx.Core.computeDocumentStats(ctx.App.getDoc());
  assert.equal(text(ctx, 'minCountText'), stats.activeWords + ' words ' + stats.activeChars + ' chars');

  var para = ctx.doc.querySelector('.wo-block[data-type="p"] .wo-editable');
  var range = ctx.doc.createRange();
  range.setStart(para.firstChild, 4);
  range.setEnd(para.firstChild, 15);
  var sel = ctx.win.getSelection();
  sel.removeAllRanges();
  sel.addRange(range);
  ctx.doc.dispatchEvent(new ctx.win.Event('selectionchange'));
  assert.equal(text(ctx, 'minCountText'), '2 words 11 chars selected');

  var outside = ctx.doc.createRange();
  outside.selectNodeContents(ctx.doc.getElementById('minWordsText'));
  sel.removeAllRanges();
  sel.addRange(outside);
  ctx.doc.dispatchEvent(new ctx.win.Event('selectionchange'));
  assert.equal(text(ctx, 'minCountText'), stats.activeWords + ' words ' + stats.activeChars + ' chars');
});

// Slice 15c: Midnight blue's icons in focus mode run commands from the registry: the three
// dots step through the view modes (slice 16), M↓ shows the Markdown, and the foot row saves, opens
// and posts to LinkedIn.
test('the focus icons run their commands from the registry', function () {
  var ctx = open();
  enterFocus(ctx);
  var html = ctx.doc.documentElement;
  var dots = ctx.doc.getElementById('minMarksBtn');
  assert.equal(dots.getAttribute('data-command'), 'view.mode');
  assert.equal(dots.getAttribute('data-mode'), 'review', 'everything shows');
  dots.click();
  assert.ok(html.classList.contains('wo-mode-write'));
  assert.equal(dots.getAttribute('data-mode'), 'write');
  dots.click();
  assert.ok(html.classList.contains('wo-mode-edits'));
  assert.equal(dots.getAttribute('data-mode'), 'edits');

  ctx.doc.getElementById('minSourceBtn').click();
  assert.ok(ctx.doc.getElementById('sourceToggleBtn').classList.contains('is-active'), 'M↓ shows the Markdown');
  ctx.doc.getElementById('minSourceBtn').click();
  assert.ok(!ctx.doc.getElementById('sourceToggleBtn').classList.contains('is-active'));

  // The file and publish controls are only counted here, not run: they open pickers and dialogs.
  var clicked = [];
  ctx.doc.addEventListener('click', function (ev) {
    if (['menuSaveMd', 'menuOpenMd', 'publishModalBtn', 'pubTabLinkedin'].indexOf(ev.target.id) !== -1) {
      clicked.push(ev.target.id);
      ev.stopPropagation();
    }
  }, true);
  var foot = Array.prototype.map.call(ctx.doc.querySelectorAll('#minMidFoot button'), function (b) {
    return [b.id, b.getAttribute('data-command'), b.getAttribute('aria-label')];
  });
  assert.deepEqual(foot, [
    ['minSaveBtn', 'file.save', 'Save'],
    ['minOpenBtn', 'file.open', 'Open .md…'],
    ['minLinkedinBtn', 'publish.linkedin', 'Post to LinkedIn']
  ]);
  ctx.doc.getElementById('minSaveBtn').click();
  ctx.doc.getElementById('minOpenBtn').click();
  ctx.doc.getElementById('minLinkedinBtn').click();
  assert.deepEqual(clicked, ['menuSaveMd', 'menuOpenMd', 'publishModalBtn', 'pubTabLinkedin']);
  assert.match(ctx.doc.getElementById('minSaveBtn').title, /^Save \((Ctrl\+S|⌘S)\)$/, 'the tooltip names the key');
});

// Slice 15d, his narration: clicking the word count turns Write_On's marks on, as the three dots
// do; since slice 16 both step through the view modes.
test('clicking the count line steps through the view modes', function () {
  var ctx = open();
  enterFocus(ctx);
  var count = ctx.doc.getElementById('minCountText');
  var html = ctx.doc.documentElement;
  assert.equal(count.tagName, 'BUTTON', 'the count line can be reached from the keyboard');
  assert.match(count.title, /View: Review/);
  count.click();
  assert.ok(html.classList.contains('wo-mode-write'));
  assert.equal(ctx.doc.getElementById('minMarksBtn').getAttribute('data-mode'), 'write', 'the three dots follow');
  count.click();
  assert.ok(html.classList.contains('wo-mode-edits'));
  var stats = ctx.Core.computeDocumentStats(ctx.App.getDoc());
  assert.equal(count.textContent.trim(), stats.activeWords + ' words ' + stats.activeChars + ' chars', 'it still reads as the count');
});

// Slice 15e: in Midnight blue's focus mode, LAB opens the Lab as a menu above it, as his does:
// the lenses, then the trims as a row of takes, the one on the page marked. The Lab sidebar is a
// row away, at the menu's head.
function midnight(ctx) {
  ctx.doc.querySelector('#settingTheme input[value="jason-midnight"]').click();
  assert.equal(ctx.doc.documentElement.getAttribute('data-theme'), 'jason-midnight');
}

function pressedTrims(ctx) {
  return Array.prototype.filter.call(ctx.doc.querySelectorAll('.js-guide-trim'), function (b) {
    return b.getAttribute('aria-pressed') === 'true';
  }).map(function (b) { return b.getAttribute('data-pct'); });
}

test('Midnight blue: LAB opens the Lab as a menu, its trims a row of takes', async function () {
  var ctx = open();
  addParagraph(ctx, 'It is very basically quite important that we actually do this in order to land.');
  midnight(ctx);
  enterFocus(ctx);
  var lab = ctx.doc.getElementById('minLabBtn');
  var menu = ctx.doc.getElementById('labGuideOverlay');
  lab.click();
  assert.ok(!menu.classList.contains('wo-hidden'), 'the menu opens');
  assert.ok(ctx.doc.getElementById('labDrawer').classList.contains('wo-hidden'), 'not the sidebar');
  assert.equal(lab.getAttribute('aria-expanded'), 'true');

  var trims = Array.prototype.map.call(ctx.doc.querySelectorAll('.js-guide-trim'), function (b) {
    return [b.getAttribute('data-pct'), b.querySelector('.wo-guide-trim-name').textContent, (b.querySelector('.wo-guide-trim-pct') || { textContent: '' }).textContent];
  });
  assert.deepEqual(trims, [['0', 'Original', ''], ['10', 'Slight trim', '−10%'], ['20', 'Tighten more', '−20%'], ['30', 'Even sharper', '−30%'], ['50', 'Cut in half', '−50%']]);
  assert.deepEqual(pressedTrims(ctx), ['0'], 'the original is the take on the page');

  ctx.doc.querySelector('.js-guide-trim[data-pct="20"]').click();
  await new Promise(function (r) { setTimeout(r, 50); });
  assert.ok(ctx.App.getState().walkthroughActive, 'a trim opens the walk-through');
  assert.ok(ctx.doc.querySelectorAll('#editorContainer .wo-trim-dim').length > 0, 'and dims its cuts');
  assert.deepEqual(pressedTrims(ctx), ['20'], 'the trim is marked as the take showing');
  ctx.doc.getElementById('trimWalkDoneBtn').click();
  assert.deepEqual(pressedTrims(ctx), ['0'], 'done, the original is showing again');

  assert.ok(menu.classList.contains('wo-hidden'), 'the walk-through took the menu\'s place');
  lab.click();
  assert.ok(!menu.classList.contains('wo-hidden'));
  lab.click();
  assert.ok(menu.classList.contains('wo-hidden'), 'LAB closes its menu');
  assert.equal(lab.getAttribute('aria-expanded'), 'false');

  lab.click();
  var full = ctx.doc.getElementById('labGuideFullBtn');
  assert.equal(full.textContent.replace(/\s+/g, ' ').trim(), 'The Lab guide… every finding');
  full.click();
  assert.ok(menu.classList.contains('wo-hidden'), 'the menu closes');
  assert.ok(!ctx.doc.getElementById('labDrawer').classList.contains('wo-hidden'), 'and the Lab sidebar opens');
});

test('other themes: LAB in focus mode still opens the Lab sidebar', function () {
  var ctx = open();
  ctx.doc.querySelector('#settingTheme input[value="dark"]').click();
  enterFocus(ctx);
  ctx.doc.getElementById('minLabBtn').click();
  assert.ok(!ctx.doc.getElementById('labDrawer').classList.contains('wo-hidden'));
  assert.ok(ctx.doc.getElementById('labGuideOverlay').classList.contains('wo-hidden'));
});

// Slice 15f: Midnight blue's margin notes wait behind "notes" on the sidebar's hint line and a
// palette command; in other themes they stay where they were, and the command takes you to them.
// Since U2 its "Write a note…" box shows at the top as in the other themes (the Chromium journeys
// check what's painted).
function paletteRun(ctx, id) {
  var cmd = ctx.win.WriteOnCommands.COMMANDS.filter(function (c) { return c.id === id; })[0];
  assert.ok(cmd, id + ' is registered');
  assert.ok(ctx.win.WriteOnCommands.inPalette(cmd), 'and in the palette');
  ctx.App.runCommand(cmd);
}

test('Midnight blue: "notes" brings up the margin notes (and, since U2, "Write a note…" is always shown)', function () {
  var ctx = open();
  midnight(ctx);
  var drawer = ctx.doc.getElementById('overflowDrawer');
  var notes = ctx.doc.getElementById('overflowExtrasBtn');
  ctx.doc.getElementById('overflowToggleBtn').click();
  assert.ok(!drawer.classList.contains('wo-hidden'));
  assert.ok(!drawer.classList.contains('is-extras-open'), 'only the cards at first');
  assert.equal(notes.getAttribute('aria-expanded'), 'false');
  assert.equal(notes.getAttribute('aria-controls'), 'overflowAddForm overflowScratchpad');

  notes.click();
  assert.ok(drawer.classList.contains('is-extras-open'));
  assert.equal(notes.getAttribute('aria-expanded'), 'true');
  assert.equal(ctx.doc.activeElement, ctx.doc.getElementById('overflowInput'), 'ready to type a card');
  ctx.doc.getElementById('overflowInput').value = 'A card typed in Midnight.';
  ctx.doc.getElementById('overflowAddForm').dispatchEvent(new ctx.win.Event('submit', { bubbles: true, cancelable: true }));
  assert.equal(ctx.App.getDoc().overflow[0].text, 'A card typed in Midnight.', 'the stash box still stashes');

  notes.click();
  assert.ok(!drawer.classList.contains('is-extras-open'), '"notes" again puts them away');
  notes.click();
  ctx.doc.getElementById('closeOverflowBtn').click();
  ctx.doc.getElementById('overflowToggleBtn').click();
  assert.ok(!drawer.classList.contains('is-extras-open'), 'Overflow opens with the cards only again');
});

test('the palette\'s "Overflow: new card and margin notes" opens them, in Midnight blue and in the other themes', function () {
  var ctx = open();
  var drawer = ctx.doc.getElementById('overflowDrawer');
  paletteRun(ctx, 'overflow.extras');
  assert.ok(!drawer.classList.contains('wo-hidden'), 'Overflow opens');
  assert.equal(ctx.doc.activeElement, ctx.doc.getElementById('overflowInput'));

  ctx.doc.getElementById('closeOverflowBtn').click();
  midnight(ctx);
  paletteRun(ctx, 'overflow.extras');
  assert.ok(!drawer.classList.contains('wo-hidden'));
  assert.ok(drawer.classList.contains('is-extras-open'));
  assert.equal(ctx.doc.getElementById('overflowExtrasBtn').getAttribute('aria-expanded'), 'true');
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
var STORAGE_DOCS_KEY = 'writeon_docs_v1';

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

  ctx.doc.getElementById('ctxUndoBtn').click();
  ctx.doc.getElementById('ctxUndoBtn').click();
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

// Slice U19 (the owner's decision of 15 December 2026): on a phone (640 px or narrower) in
// Midnight blue's focus mode, a tap on the short count shows the full count as a toast instead of
// stepping the views (the dots do that), and the hint on entering names "Leave ×". jsdom has no
// media queries, so a phone is a matchMedia stub. Wider screens and the other themes unchanged.
function openAt(phone) {
  var dom = appDom.openApp({
    beforeParse: function (win) {
      appDom.stubBrowserServices(win);
      win.matchMedia = function (query) {
        return { matches: phone && query.indexOf('max-width: 640px') !== -1, media: query, addEventListener: function () {}, addListener: function () {} };
      };
    }
  });
  var win = dom.window;
  var ctx = { dom: dom, win: win, doc: win.document, App: win.WriteOnApp, Core: win.WriteOnCore };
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

test('U19: on a phone in Midnight blue, the hint on entering focus names "Leave ×"', function () {
  var ctx = openAt(true);
  midnight(ctx);
  enterFocus(ctx);
  assert.equal(toasts(ctx).pop(), 'Focus mode: tap Leave × to leave focus');
});

test('U19: elsewhere the hint is as it was (a phone in another theme, Midnight wider than a phone)', function () {
  var phone = openAt(true);
  enterFocus(phone);
  assert.equal(toasts(phone).pop(), 'Focus mode: tap Leave focus × to leave', 'a phone in another theme');
  var wide = openAt(false);
  midnight(wide);
  enterFocus(wide);
  assert.equal(toasts(wide).pop(), 'Focus mode: tap Leave focus × to leave', 'Midnight wider than a phone');
});

test('U19: on a phone in Midnight blue, a tap on the count shows the full count and keeps the view', function () {
  var ctx = openAt(true);
  midnight(ctx);
  enterFocus(ctx);
  var html = ctx.doc.documentElement;
  var count = ctx.doc.getElementById('minCountText');
  var before = html.className;
  var label = count.getAttribute('aria-label');
  count.click();
  var stats = ctx.Core.computeDocumentStats(ctx.App.getDoc());
  assert.equal(toasts(ctx).pop(), stats.activeWords + ' words, ' + stats.activeChars + ' characters');
  assert.equal(html.className, before, 'the view is unchanged');
  assert.equal(count.getAttribute('aria-label'), label, 'the full count is still its accessible name');
});

test('U19: wider than a phone, or in another theme, a tap on the count still steps the views', function () {
  var wide = openAt(false);
  midnight(wide);
  enterFocus(wide);
  var before = wide.doc.documentElement.className;
  wide.doc.getElementById('minCountText').click();
  assert.notEqual(wide.doc.documentElement.className, before, 'Midnight, wider than a phone');
  var phone = openAt(true);
  enterFocus(phone);
  phone.doc.getElementById('minCountText').click();
  assert.ok(phone.doc.documentElement.classList.contains('wo-mode-write'), 'a phone in another theme');
});
