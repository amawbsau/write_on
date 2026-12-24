'use strict';

// The three view modes (slice 16 of the UI slices stream, issue #21), in jsdom: one setting for
// the whole app, a class on the page's root that the stylesheet reads, plus the Lab's open state.
// Write is the text only; Edits the author's own changes; Review everything. The top bar's switch,
// Midnight blue's three dots, the count line, a shortcut and the palette all set it.
var test = require('node:test');
var assert = require('node:assert/strict');
var appDom = require('./helpers/app-dom.js');

var DRAFT = '# Harbour\n\nThe boats came {home || back} at dusk {~~and the gulls followed~~}.\n\nIt was very really quite late.\n';

var opened = [];
test.afterEach(function () {
  opened.splice(0).forEach(function (app) { app.toggleMinimalChrome(false); });
});

/** The app on the Harbour draft. Most tests here start in Review (the journeys' kit); `firstRun` is the app's own start. */
function open(settings, firstRun) {
  var ctx = appDom.open({ settings: settings, firstRun: firstRun });
  opened.push(ctx.App);
  var draft = ctx.Core.parseWorkingMarkdown(DRAFT, { title: 'Harbour' });
  ctx.App.getState().docs.unshift(draft);
  ctx.App.switchDraft(draft.id);
  return ctx;
}

function rootModes(ctx) {
  return Array.prototype.filter.call(ctx.doc.documentElement.classList, function (c) { return /^wo-mode-/.test(c); });
}

function stored(ctx) {
  return JSON.parse(ctx.win.localStorage.getItem(appDom.KEYS.settings) || '{}').viewMode;
}

function command(ctx, id) {
  return ctx.win.WriteOnCommands.COMMANDS.filter(function (c) { return c.id === id; })[0];
}

function checked(ctx) {
  return Array.prototype.filter.call(ctx.doc.querySelectorAll('#viewModeSwitch [role="radio"]'), function (b) {
    return b.getAttribute('aria-checked') === 'true';
  }).map(function (b) { return b.getAttribute('data-mode'); });
}

test('the page starts in Write in every theme, with one mode class on its root (FW-04)', function () {
  [undefined, { theme: 'dark' }, { theme: 'gwilym-light' }].forEach(function (settings) {
    var ctx = open(settings, true);
    assert.deepEqual(rootModes(ctx), ['wo-mode-write']);
    assert.deepEqual(checked(ctx), ['write']);
    assert.equal(stored(ctx), undefined, 'nothing is stored until a mode is chosen');
  });
});

test('the journeys\' kit starts in Review, with one mode class on its root', function () {
  var ctx = open();
  assert.deepEqual(rootModes(ctx), ['wo-mode-review']);
  assert.deepEqual(checked(ctx), ['review']);
  assert.equal(stored(ctx), undefined, 'nothing is stored until a mode is chosen');
});

test('the top bar\'s switch sets each mode, stores it, and hides nothing from the draft', function () {
  var ctx = open();
  var before = ctx.Core.serializeWorkingMarkdown(ctx.App.getDoc());
  var buttons = ctx.doc.querySelectorAll('#viewModeSwitch [role="radio"]');
  assert.deepEqual(Array.prototype.map.call(buttons, function (b) { return b.textContent.trim(); }), ['Write', 'Edits', 'Review']);
  assert.equal(ctx.doc.getElementById('viewModeSwitch').getAttribute('role'), 'radiogroup');

  ctx.doc.querySelector('#viewModeSwitch [data-mode="write"]').click();
  assert.deepEqual(rootModes(ctx), ['wo-mode-write']);
  assert.deepEqual(checked(ctx), ['write']);
  assert.equal(stored(ctx), 'write');

  ctx.doc.querySelector('#viewModeSwitch [data-mode="edits"]').click();
  assert.deepEqual(rootModes(ctx), ['wo-mode-edits']);
  assert.equal(stored(ctx), 'edits');

  assert.equal(ctx.Core.serializeWorkingMarkdown(ctx.App.getDoc()), before, 'the alternatives and ghosts are all still there');
  assert.ok(ctx.doc.querySelector('.wo-alt'), 'the alternative is still on the page');
  assert.ok(ctx.doc.querySelector('.wo-ghost'), 'the ghost is still on the page');
});

test('the stored mode comes back on the next start', function () {
  var ctx = open({ viewMode: 'edits' });
  assert.deepEqual(rootModes(ctx), ['wo-mode-edits']);
  assert.deepEqual(checked(ctx), ['edits']);
});

// F6: spelling is checked in every view the text is typed in, in every theme; the Settings switch
// turns it off.
test('spelling is checked in Write, Edits and Review, in every theme, until the switch is off', function () {
  var ctx = open();
  var page = function () { return ctx.doc.querySelector('.wo-block[data-type="p"] .wo-editable').getAttribute('spellcheck'); };
  var title = function () { return ctx.doc.getElementById('docTitleInput').getAttribute('spellcheck'); };
  ['review', 'edits', 'write'].forEach(function (mode) {
    ctx.App.setViewMode(mode);
    assert.equal(page(), 'true', mode);
    assert.equal(title(), 'true', mode + ', the title');
    assert.equal(ctx.doc.documentElement.getAttribute('data-spellcheck'), 'on', mode);
  });
  ctx.doc.getElementById('settingSpellcheck').click();
  assert.equal(ctx.App.getState().settings.spellcheck, false);
  assert.equal(page(), 'false', 'the switch turns it off');
  assert.equal(title(), 'false');
  ctx.App.setViewMode('review');
  assert.equal(page(), 'false', 'and Review does not turn it back on');
});

test('a first launch in Midnight blue checks the spelling of what is typed (F6)', function () {
  var ctx = open({ theme: 'jason-midnight' }, true);
  assert.deepEqual(rootModes(ctx), ['wo-mode-write']);
  assert.equal(ctx.doc.documentElement.getAttribute('data-theme'), 'jason-midnight');
  assert.equal(ctx.doc.querySelector('.wo-block[data-type="p"] .wo-editable').getAttribute('spellcheck'), 'true');
  assert.equal(ctx.doc.getElementById('docTitleInput').getAttribute('spellcheck'), 'true');
});

test('Write and Edits close the Lab; opening the Lab moves to Review', function () {
  var ctx = open();
  ctx.doc.getElementById('labToggleBtn').click();
  assert.ok(!ctx.doc.getElementById('labDrawer').classList.contains('wo-hidden'));
  ctx.App.setViewMode('edits');
  assert.ok(ctx.doc.getElementById('labDrawer').classList.contains('wo-hidden'), 'Edits shows no check results');
  ctx.App.setViewMode('write');
  ctx.doc.getElementById('labToggleBtn').click();
  assert.ok(!ctx.doc.getElementById('labDrawer').classList.contains('wo-hidden'));
  assert.deepEqual(rootModes(ctx), ['wo-mode-review'], 'the Lab\'s findings show only in Review');
});

test('in Midnight blue, Write closes the Lab menu and its sidebar', function () {
  var ctx = open({ theme: 'jason-midnight', viewMode: 'review' });
  ctx.doc.getElementById('chromeToggleBtn').click();
  ctx.doc.getElementById('minLabBtn').click();
  assert.ok(!ctx.doc.getElementById('labGuideOverlay').classList.contains('wo-hidden'), 'LAB opens the menu');
  ctx.App.setViewMode('write');
  assert.ok(ctx.doc.getElementById('labGuideOverlay').classList.contains('wo-hidden'));
  assert.equal(ctx.doc.getElementById('minLabBtn').getAttribute('aria-expanded'), 'false');
  ctx.App.setViewMode('review');
  ctx.doc.getElementById('minLabBtn').click();
  ctx.doc.getElementById('labGuideFullBtn').click();
  assert.ok(!ctx.doc.getElementById('labDrawer').classList.contains('wo-hidden'), 'its head row opens the sidebar');
  ctx.App.setViewMode('write');
  assert.ok(ctx.doc.getElementById('labDrawer').classList.contains('wo-hidden'));
});

test('entering Review recomputes the findings', function () {
  var ctx = open({ viewMode: 'write' });
  var state = ctx.App.getState();
  var stale = { findings: [] };
  state.styleReport = stale;
  state.labReport = null;
  ctx.App.setViewMode('edits');
  assert.equal(state.styleReport, stale, 'Edits leaves them');
  ctx.App.setViewMode('review');
  assert.notEqual(state.styleReport, stale, 'the style guides ran again');
  assert.ok(state.labReport, 'the Lab ran again');
});

test('a shortcut cycles Write, Edits, Review, and the key list names it', function () {
  var ctx = open({ viewMode: 'write' });
  var cycle = command(ctx, 'view.mode');
  assert.equal(cycle.keys, 'Mod+.');
  var press = function () {
    ctx.doc.dispatchEvent(new ctx.win.KeyboardEvent('keydown', { key: '.', ctrlKey: true, bubbles: true, cancelable: true }));
  };
  press();
  assert.deepEqual(rootModes(ctx), ['wo-mode-edits']);
  press();
  assert.deepEqual(rootModes(ctx), ['wo-mode-review']);
  press();
  assert.deepEqual(rootModes(ctx), ['wo-mode-write']);
  var shortcuts = ctx.win.WriteOnCommands.shortcuts(ctx.win.WriteOnCommands.COMMANDS).map(function (s) { return s.id; });
  assert.ok(shortcuts.indexOf('view.mode') !== -1);
});

test('the command palette has each mode', function () {
  var ctx = open();
  [['view.modeWrite', 'wo-mode-write'], ['view.modeEdits', 'wo-mode-edits'], ['view.modeReview', 'wo-mode-review']].forEach(function (pair) {
    var c = command(ctx, pair[0]);
    assert.ok(ctx.win.WriteOnCommands.inPalette(c), pair[0] + ' is in the palette');
    ctx.App.runCommand(c);
    assert.deepEqual(rootModes(ctx), [pair[1]]);
  });
  var found = ctx.win.WriteOnCommands.flatten(ctx.win.WriteOnCommands.search(ctx.win.WriteOnCommands.COMMANDS, 'view edits'));
  assert.equal(found[0].id, 'view.modeEdits');
});

test('Midnight blue starts plain, in Write, until a mode is chosen; the stored mode wins after', function () {
  var ctx = open({ theme: 'jason-midnight' }, true);
  assert.deepEqual(rootModes(ctx), ['wo-mode-write']);
  var again = open({ theme: 'jason-midnight', viewMode: 'review' });
  assert.deepEqual(rootModes(again), ['wo-mode-review']);
});

test('Midnight\'s three dots and the count line cycle the modes, the dot of the mode filled', function () {
  var ctx = open({ theme: 'jason-midnight' }, true);
  ctx.doc.getElementById('chromeToggleBtn').click();
  var dots = ctx.doc.getElementById('minMarksBtn');
  var count = ctx.doc.getElementById('minCountText');
  assert.equal(dots.getAttribute('data-command'), 'view.mode');
  assert.equal(dots.getAttribute('data-mode'), 'write');
  assert.match(dots.getAttribute('aria-label'), /View: Write/);
  dots.click();
  assert.deepEqual(rootModes(ctx), ['wo-mode-edits']);
  assert.equal(dots.getAttribute('data-mode'), 'edits');
  count.click();
  assert.deepEqual(rootModes(ctx), ['wo-mode-review']);
  assert.match(count.title, /Next: Write/);
  assert.equal(stored(ctx), 'review');
  var stats = ctx.Core.computeDocumentStats(ctx.App.getDoc());
  assert.equal(count.textContent.trim(), stats.activeWords + ' words ' + stats.activeChars + ' chars', 'it still reads as the count');
});

// Slice 15f: under 1280 px and on touch the top bar's switch is hidden, so the More sheet has
// the same switch as a row, in every theme: a radiogroup that sets the one stored mode.
function moreChecked(ctx) {
  return Array.prototype.filter.call(ctx.doc.querySelectorAll('#mobileViewModeSwitch [role="radio"]'), function (b) {
    return b.getAttribute('aria-checked') === 'true';
  }).map(function (b) { return b.getAttribute('data-mode'); });
}

test('the More sheet has the view modes\' switch as a row, kept in step with the top bar', function () {
  var ctx = open();
  var group = ctx.doc.getElementById('mobileViewModeSwitch');
  assert.ok(group, 'the More sheet has the switch');
  assert.ok(ctx.doc.getElementById('mobileActions').contains(group), 'inside the More sheet');
  assert.equal(group.getAttribute('role'), 'radiogroup');
  assert.ok(group.getAttribute('aria-label'), 'the group is named');
  var buttons = group.querySelectorAll('[role="radio"]');
  assert.deepEqual(Array.prototype.map.call(buttons, function (b) { return b.textContent.trim(); }), ['Write', 'Edits', 'Review']);
  assert.deepEqual(moreChecked(ctx), ['review']);

  ctx.doc.getElementById('mobileMoreBtn').click();
  group.querySelector('[data-mode="write"]').click();
  assert.deepEqual(rootModes(ctx), ['wo-mode-write']);
  assert.equal(stored(ctx), 'write');
  assert.deepEqual(moreChecked(ctx), ['write']);
  assert.deepEqual(checked(ctx), ['write'], 'the top bar\'s switch follows');
  assert.ok(!ctx.doc.getElementById('mobileActions').classList.contains('wo-hidden'), 'the sheet stays open to try another mode');

  ctx.doc.querySelector('#viewModeSwitch [data-mode="edits"]').click();
  assert.deepEqual(moreChecked(ctx), ['edits'], 'and it follows the top bar');
});

test('the More sheet\'s switch is there in Midnight blue, starting on Write', function () {
  var ctx = open({ theme: 'jason-midnight' }, true);
  assert.deepEqual(moreChecked(ctx), ['write']);
  ctx.doc.querySelector('#mobileViewModeSwitch [data-mode="review"]').click();
  assert.equal(stored(ctx), 'review');
  assert.equal(ctx.doc.getElementById('minMarksBtn').getAttribute('data-mode'), 'review', 'the three dots follow');
});

// Slice 15g: between 1100 and 1279 px More stays in the top bar and its sheet opens under it, so
// opening More records where the button is for the stylesheet to place the sheet.
test('opening More records its left edge for the sheet to open under it', function () {
  var ctx = open();
  var more = ctx.doc.getElementById('mobileMoreBtn');
  more.getBoundingClientRect = function () { return { left: 512.4, right: 566, top: 10, bottom: 44, width: 54, height: 34 }; };
  more.click();
  var sheet = ctx.doc.getElementById('mobileActions');
  assert.ok(!sheet.classList.contains('wo-hidden'));
  assert.equal(sheet.style.getPropertyValue('--wo-more-left'), '512px');
  assert.equal(ctx.doc.activeElement.getAttribute('data-mode'), 'write', 'focus goes to the View row first');
});
