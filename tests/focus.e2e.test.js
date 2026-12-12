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

test('Overflow\'s "Insert into Draft" is an outline button', function () {
  var ctx = open();
  ctx.App.sweepBlockToOverflow(ctx.App.getDoc().blocks[1].id);
  ctx.doc.getElementById('overflowToggleBtn').click();
  var insert = Array.prototype.filter.call(ctx.doc.querySelectorAll('#overflowList .wo-card button'), function (b) {
    return b.textContent === 'Insert into Draft';
  })[0];
  assert.ok(insert.classList.contains('wo-btn-outline'));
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

// Slice 15f: Midnight blue's Overflow shows only the cards, as the reference's does. The stash box
// and margin notes wait behind "notes" on the sidebar's hint line and a palette command; in other
// themes they stay where they were, and the command takes you to them.
function paletteRun(ctx, id) {
  var cmd = ctx.win.WriteOnCommands.COMMANDS.filter(function (c) { return c.id === id; })[0];
  assert.ok(cmd, id + ' is registered');
  assert.ok(ctx.win.WriteOnCommands.inPalette(cmd), 'and in the palette');
  ctx.App.runCommand(cmd);
}

test('Midnight blue: Overflow hides the stash box and margin notes until "notes" brings them up', function () {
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
