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

test('the leave button names Esc; plain view and the Lab guide stay in the palette', function () {
  var ctx = open();
  enterFocus(ctx);
  var leave = ctx.doc.getElementById('minExpandChromeBtn');
  assert.equal(leave.getAttribute('aria-label'), 'Leave focus mode');
  assert.match(leave.title, /Esc/);
  leave.click();
  assert.equal(ctx.doc.documentElement.getAttribute('data-chrome'), 'full');

  var Commands = ctx.win.WriteOnCommands;
  var plain = Commands.COMMANDS.filter(function (c) { return c.id === 'view.plain'; })[0];
  ctx.App.runCommand(plain);
  assert.equal(ctx.doc.documentElement.getAttribute('data-writeon'), 'off');
  ctx.App.runCommand(plain);
  assert.equal(ctx.doc.documentElement.getAttribute('data-writeon'), 'on');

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
// dots turn Write_On's marks on or off, M↓ shows the Markdown, and the foot row saves, opens
// and posts to LinkedIn.
test('the focus icons run their commands from the registry', function () {
  var ctx = open();
  enterFocus(ctx);
  var html = ctx.doc.documentElement;
  var plain = ctx.doc.getElementById('minMarksBtn');
  assert.equal(plain.getAttribute('data-command'), 'view.plain');
  assert.equal(plain.getAttribute('aria-pressed'), 'true', 'the marks are on');
  plain.click();
  assert.equal(html.getAttribute('data-writeon'), 'off');
  assert.equal(plain.getAttribute('aria-pressed'), 'false');
  plain.click();
  assert.equal(html.getAttribute('data-writeon'), 'on');
  assert.equal(plain.getAttribute('aria-pressed'), 'true');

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

// Slice 15d, his narration: clicking the word count turns Write_On's marks on, as the three dots do.
test('clicking the count line turns Write_On\'s marks on or off', function () {
  var ctx = open();
  enterFocus(ctx);
  var count = ctx.doc.getElementById('minCountText');
  var html = ctx.doc.documentElement;
  assert.equal(count.tagName, 'BUTTON', 'the count line can be reached from the keyboard');
  assert.equal(count.getAttribute('aria-pressed'), 'true');
  assert.match(count.title, /marks/i);
  count.click();
  assert.equal(html.getAttribute('data-writeon'), 'off');
  assert.equal(count.getAttribute('aria-pressed'), 'false');
  assert.equal(ctx.doc.getElementById('minMarksBtn').getAttribute('aria-pressed'), 'false', 'the three dots follow');
  count.click();
  assert.equal(html.getAttribute('data-writeon'), 'on');
  assert.equal(count.getAttribute('aria-pressed'), 'true');
  var stats = ctx.Core.computeDocumentStats(ctx.App.getDoc());
  assert.equal(count.textContent.trim(), stats.activeWords + ' words ' + stats.activeChars + ' chars', 'it still reads as the count');
});
