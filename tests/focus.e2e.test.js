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
