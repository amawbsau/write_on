'use strict';

// Keep writing, slices K1 and K2 (issue #26), in jsdom: the writing log as the author types, the daily
// goal in Settings, the 2 px bar and the once-a-day confetti, all off until turned on. The bar's
// layout in each theme, and the confetti in a real browser, are checked in Chromium
// (tests/browser.journey.test.js).
var test = require('node:test');
var assert = require('node:assert/strict');
var appDom = require('./helpers/app-dom.js');

var LOG_KEY = appDom.KEYS.log;
var DRAFT = '# Harbour\n\nThe boats came in late.\n';

function today() {
  var d = new Date();
  var pad = function (n) { return (n < 10 ? '0' : '') + n; };
  return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
}

async function open(options) {
  var opts = options || {};
  var storage = {};
  if (opts.log) storage[LOG_KEY] = JSON.stringify(opts.log);
  var ctx = appDom.open({
    drafts: opts.docs,
    settings: opts.settings,
    storage: storage,
    beforeParse: function (win) {
      if (opts.reducedMotion) {
        win.matchMedia = function (q) {
          return { matches: /prefers-reduced-motion/.test(q), media: q, addEventListener: function () {}, addListener: function () {} };
        };
      }
    }
  });
  await ctx.App.getState().recoveryReady;
  var draft = ctx.Core.parseWorkingMarkdown(DRAFT, { title: 'Harbour' });
  ctx.App.getState().docs.unshift(draft);
  ctx.App.switchDraft(draft.id);
  await settle();
  ctx.docId = draft.id;
  return ctx;
}

function settle() {
  return new Promise(function (r) { setTimeout(r, 300); });
}

function paragraph(ctx) {
  return ctx.doc.querySelectorAll('.wo-block .wo-editable')[1];
}

async function type(ctx, text, inputType) {
  var p = paragraph(ctx);
  p.textContent = text;
  p.dispatchEvent(new ctx.win.InputEvent('input', { bubbles: true, inputType: inputType || 'insertText' }));
  await settle();
}

function storedLog(ctx) {
  return JSON.parse(ctx.win.localStorage.getItem(LOG_KEY) || 'null');
}

function storedSettings(ctx) {
  return JSON.parse(ctx.win.localStorage.getItem(appDom.KEYS.settings));
}

function bar(ctx) {
  return ctx.doc.getElementById('goalBar');
}

function setGoal(ctx, value) {
  var input = ctx.doc.getElementById('settingDailyGoal');
  input.value = String(value);
  input.dispatchEvent(new ctx.win.Event('change', { bubbles: true }));
}

function setSwitch(ctx, id, on) {
  var input = ctx.doc.getElementById(id);
  input.checked = on;
  input.dispatchEvent(new ctx.win.Event('change', { bubbles: true }));
}

test('everything is off until the author turns it on', async function () {
  var ctx = await open();
  var s = storedSettings(ctx);
  assert.equal(s.dailyGoal, 0);
  assert.equal(s.goalBar, false);
  assert.equal(s.goalConfetti, false);
  assert.ok(bar(ctx).classList.contains('wo-hidden'), 'no bar');
  ctx.doc.getElementById('settingsBtn').click();
  assert.equal(ctx.doc.getElementById('settingDailyGoal').value, '');
  assert.equal(ctx.doc.getElementById('settingGoalBar').checked, false);
  assert.equal(ctx.doc.getElementById('settingGoalConfetti').checked, false);
  assert.ok(ctx.doc.getElementById('settingsPanel-goals').contains(ctx.doc.getElementById('settingDailyGoal')), 'the goal is in Goals & habits (DR6)');
  await appDom.closeApp(ctx.dom);
});

test('typing logs the words added today, by draft; cutting takes none back off', async function () {
  var ctx = await open();
  await type(ctx, 'The boats came in late at dusk with gulls.');
  assert.deepEqual(storedLog(ctx).days[today()], { words: 4, drafts: (function () { var d = {}; d[ctx.docId] = 4; return d; })(), goal: 0 });

  await type(ctx, 'The boats came.', 'deleteContentBackward');
  assert.equal(storedLog(ctx).days[today()].words, 4, 'the cut takes nothing off');

  await type(ctx, 'The boats came. One two three four five six.', 'insertFromPaste');
  assert.equal(storedLog(ctx).days[today()].words, 10, 'a paste counts');
  assert.equal(ctx.App.getWritingLog().days[today()].words, 10);
  await appDom.closeApp(ctx.dom);
});

test('a paragraph sent to Overflow logs no word for its card\'s marker (ADR 0074)', async function () {
  var ctx = await open();
  await type(ctx, 'The boats came in late at dusk with gulls.');
  ctx.App.sweepBlockToOverflow(ctx.App.getDoc().blocks[1].id);
  await settle();
  assert.equal(ctx.App.getDoc().overflow.length, 1);
  // 4 typed, and 1 for the name of the overflow marker, as before the card had one of its own.
  assert.equal(storedLog(ctx).days[today()].words, 5);
  await appDom.closeApp(ctx.dom);
});

test('a new draft or an opened file adds no words: only what is written counts', async function () {
  var ctx = await open();
  ctx.App.createNewDraft();
  await settle();
  var input = ctx.doc.getElementById('browserFileInput');
  var file = new ctx.win.File(['# Opened\n\nA whole file of words, already written somewhere else.\n'], 'opened.md', { type: 'text/markdown' });
  Object.defineProperty(input, 'files', { value: [file], configurable: true });
  input.dispatchEvent(new ctx.win.Event('change', { bubbles: true }));
  await settle();
  assert.equal(ctx.App.getDoc().title, 'Opened', 'the file is open');
  assert.equal(storedLog(ctx), null, 'nothing logged');
  await appDom.closeApp(ctx.dom);
});

test('the log survives a reload, and yesterday\'s words are not today\'s', async function () {
  var log = { days: { '2000-01-01': { words: 900, drafts: { old: 900 } } }, celebrated: '2000-01-01' };
  var ctx = await open({ log: log, settings: { dailyGoal: 500, goalBar: true } });
  assert.equal(bar(ctx).getAttribute('aria-valuenow'), '0', 'a day with no writing yet starts at nothing');
  await type(ctx, 'The boats came in late at dusk.');
  var stored = ctx.win.localStorage.getItem(LOG_KEY);
  await appDom.closeApp(ctx.dom);

  var again = await open({ log: JSON.parse(stored), settings: { dailyGoal: 500, goalBar: true } });
  assert.equal(again.App.getWritingLog().days[today()].words, 2);
  assert.equal(again.App.getWritingLog().days['2000-01-01'].words, 900, 'earlier days are kept');
  assert.equal(bar(again).getAttribute('aria-valuenow'), '2');
  await appDom.closeApp(again.dom);
});

test('the goal and the bar are set in Settings; the bar shows only with both, and fills as words are written', async function () {
  var ctx = await open();
  ctx.doc.getElementById('settingsBtn').click();
  setGoal(ctx, 8);
  assert.ok(bar(ctx).classList.contains('wo-hidden'), 'a goal alone shows no bar');
  setSwitch(ctx, 'settingGoalBar', true);
  assert.ok(!bar(ctx).classList.contains('wo-hidden'));
  assert.equal(bar(ctx).getAttribute('role'), 'progressbar');
  assert.equal(bar(ctx).getAttribute('aria-valuemax'), '8');
  assert.equal(bar(ctx).getAttribute('aria-valuenow'), '0');

  await type(ctx, 'The boats came in late at dusk.');
  assert.equal(bar(ctx).getAttribute('aria-valuenow'), '2');
  assert.equal(bar(ctx).getAttribute('aria-valuetext'), '2 of 8 words today');
  assert.equal(ctx.doc.getElementById('goalBarFill').style.width, '25%');

  await type(ctx, 'The boats came in late at dusk, and the gulls followed them home.');
  assert.equal(bar(ctx).getAttribute('aria-valuenow'), '8', 'full, and no further');
  assert.equal(ctx.doc.getElementById('goalBarFill').style.width, '100%');

  assert.equal(storedSettings(ctx).dailyGoal, 8);
  assert.equal(storedSettings(ctx).goalBar, true);
  setGoal(ctx, '');
  assert.ok(bar(ctx).classList.contains('wo-hidden'), 'no goal, no bar');
  assert.equal(storedSettings(ctx).dailyGoal, 0);
  setGoal(ctx, 'lots');
  assert.equal(ctx.doc.getElementById('settingDailyGoal').value, '', 'a goal that is not a number is none');
  await appDom.closeApp(ctx.dom);
});

test('confetti once, when the day\'s goal is reached', async function () {
  var ctx = await open({ settings: { dailyGoal: 3, goalBar: true, goalConfetti: true } });
  await type(ctx, 'The boats came in late two.');
  assert.equal(ctx.doc.getElementById('goalConfetti'), null, 'not before the goal');
  await type(ctx, 'The boats came in late two three four.');
  var shower = ctx.doc.getElementById('goalConfetti');
  assert.ok(shower, 'the goal is reached: confetti');
  assert.equal(shower.getAttribute('aria-hidden'), 'true');
  assert.ok(shower.querySelectorAll('.wo-confetti-piece').length > 0);
  assert.equal(storedLog(ctx).celebrated, today());
  shower.remove();

  await type(ctx, 'The boats came in late two three four five six seven.');
  assert.equal(ctx.doc.getElementById('goalConfetti'), null, 'only once a day');
  await appDom.closeApp(ctx.dom);
});

test('the shower clears itself away', async function () {
  var ctx = await open({ settings: { dailyGoal: 1, goalConfetti: true } });
  await type(ctx, 'The boats came in late again.');
  assert.ok(ctx.doc.getElementById('goalConfetti'));
  await new Promise(function (r) { setTimeout(r, ctx.win.WriteOnWritingLog.CONFETTI_MS + 300); });
  assert.equal(ctx.doc.getElementById('goalConfetti'), null);
  await appDom.closeApp(ctx.dom);
});

test('no confetti when it is off, or when the system asks for reduced motion', async function () {
  var off = await open({ settings: { dailyGoal: 1, goalBar: true } });
  await type(off, 'The boats came in late again.');
  assert.equal(off.doc.getElementById('goalConfetti'), null);
  await appDom.closeApp(off.dom);

  var calm = await open({ settings: { dailyGoal: 1, goalConfetti: true }, reducedMotion: true });
  await type(calm, 'The boats came in late again.');
  assert.equal(calm.doc.getElementById('goalConfetti'), null);
  assert.equal(storedLog(calm).celebrated, today(), 'the day is still marked, so it does not wait to burst later');
  await appDom.closeApp(calm.dom);
});

test('a log another window wrote is added to, not overwritten', async function () {
  var ctx = await open();
  var other = { days: {}, celebrated: '' };
  other.days[today()] = { words: 50, drafts: { elsewhere: 50 } };
  ctx.win.localStorage.setItem(LOG_KEY, JSON.stringify(other));
  await type(ctx, 'The boats came in late again.');
  assert.equal(storedLog(ctx).days[today()].words, 51);
  assert.equal(storedLog(ctx).days[today()].drafts.elsewhere, 50);
  await appDom.closeApp(ctx.dom);
});

test('the bar checks the day again when the page comes back', async function () {
  var ctx = await open({ settings: { dailyGoal: 10, goalBar: true } });
  await type(ctx, 'The boats came in late again.');
  assert.equal(bar(ctx).getAttribute('aria-valuenow'), '1');
  ctx.App.getState().writingLog = { days: {}, celebrated: '' }; // as if midnight had passed
  ctx.win.dispatchEvent(new ctx.win.Event('focus'));
  assert.equal(bar(ctx).getAttribute('aria-valuenow'), '0');
  await appDom.closeApp(ctx.dom);
});

// Slice K2: the chain calendar.

/** The local date `n` days before today, as YYYY-MM-DD. */
function daysAgo(n) {
  var d = new Date();
  d = new Date(d.getFullYear(), d.getMonth(), d.getDate() - n, 12);
  var pad = function (x) { return (x < 10 ? '0' : '') + x; };
  return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
}

function chainModal(ctx) {
  return ctx.doc.getElementById('chainModal');
}

/** The calendar's cell for a day, going back a month when the day is before the month shown. */
function cell(ctx, key) {
  var found = ctx.doc.querySelector('#chainGrid [data-day="' + key + '"]');
  if (found) return found;
  ctx.doc.getElementById('chainPrevBtn').click();
  return ctx.doc.querySelector('#chainGrid [data-day="' + key + '"]');
}

function openFromCount(ctx) {
  ctx.doc.getElementById('statsPillBtn').click();
  ctx.doc.getElementById('chainCalendarBtn').click();
}

var EVERY_DAY = { chainCalendar: true, chainRestDays: [], chainFreezes: 0 };

test('the chain calendar is off until turned on, beside the goal in Settings > Goals & habits', async function () {
  var ctx = await open();
  var s = storedSettings(ctx);
  assert.equal(s.chainCalendar, false);
  assert.deepEqual(s.chainRestDays, [0, 6], 'rest days are Saturday and Sunday');
  assert.equal(s.chainFreezes, 1);
  assert.equal(s.chainBy, 'day');
  assert.equal(s.chainWeekDays, 5);
  assert.ok(ctx.doc.getElementById('chainCalendarBtn').classList.contains('wo-hidden'), 'not in the count popover');
  assert.ok(ctx.doc.getElementById('menuChainCalendar').classList.contains('wo-hidden'), 'not in the Tools menu');
  ctx.doc.getElementById('settingsBtn').click();
  var writing = ctx.doc.getElementById('settingsPanel-goals'); // Goals & habits (DR6)
  assert.ok(writing.contains(ctx.doc.getElementById('settingChainCalendar')));
  assert.equal(ctx.doc.getElementById('settingChainCalendar').checked, false);
  var rest = Array.prototype.filter.call(writing.querySelectorAll('[data-rest-day]'), function (b) { return b.checked; });
  assert.deepEqual(rest.map(function (b) { return b.getAttribute('data-rest-day'); }).sort(), ['0', '6']);
  setSwitch(ctx, 'settingChainCalendar', true);
  assert.equal(storedSettings(ctx).chainCalendar, true);
  assert.ok(!ctx.doc.getElementById('chainCalendarBtn').classList.contains('wo-hidden'));
  assert.ok(!ctx.doc.getElementById('menuChainCalendar').classList.contains('wo-hidden'));
  await appDom.closeApp(ctx.dom);
});

test('the day\'s goal is kept in its entry as words are written', async function () {
  var ctx = await open({ settings: { dailyGoal: 500 } });
  await type(ctx, 'The boats came in late at dusk with gulls.');
  assert.equal(storedLog(ctx).days[today()].goal, 500);
  await appDom.closeApp(ctx.dom);
});

test('the calendar from the word count: goal days full, writing days light, the current and longest chain', async function () {
  var log = { days: {}, celebrated: '' };
  log.days[daysAgo(5)] = { words: 600, drafts: {}, goal: 500 };
  log.days[daysAgo(3)] = { words: 600, drafts: {}, goal: 500 };
  log.days[daysAgo(2)] = { words: 40, drafts: {}, goal: 0 };
  log.days[daysAgo(1)] = { words: 120, drafts: {}, goal: 500 };
  var ctx = await open({ log: log, settings: Object.assign({ dailyGoal: 500 }, EVERY_DAY) });
  openFromCount(ctx);
  assert.ok(!chainModal(ctx).classList.contains('wo-hidden'), 'the calendar is open');
  assert.equal(ctx.doc.activeElement.id, 'chainHeading');
  assert.ok(ctx.doc.getElementById('statsPopover').classList.contains('wo-hidden'), 'the popover closes behind it');
  assert.equal(ctx.doc.getElementById('chainSummary').textContent, 'Current chain: 0 days · Longest: 2 days');
  assert.ok(cell(ctx, daysAgo(1)).classList.contains('wo-chain-wrote'), 'short of the goal: a light mark');
  assert.ok(cell(ctx, daysAgo(2)).classList.contains('wo-chain-wrote'));
  var goalDay = cell(ctx, daysAgo(3));
  assert.ok(goalDay.classList.contains('wo-chain-goal'), 'the goal met: a full mark');
  assert.match(goalDay.getAttribute('aria-label'), /600 words, goal of 500 met/);
  ctx.doc.getElementById('closeChainBtn').click();
  assert.ok(chainModal(ctx).classList.contains('wo-hidden'));
  await appDom.closeApp(ctx.dom);
});

test('the calendar from the Tools menu; months back and forth; Esc closes it', async function () {
  var ctx = await open({ settings: EVERY_DAY });
  ctx.doc.getElementById('toolsMenuBtn').click();
  ctx.doc.getElementById('menuChainCalendar').click();
  assert.ok(!chainModal(ctx).classList.contains('wo-hidden'));
  var Chain = ctx.win.WriteOnWritingChain;
  var now = new Date();
  var title = ctx.doc.getElementById('chainMonthTitle');
  assert.equal(title.textContent, Chain.monthTitle(now.getFullYear(), now.getMonth()));
  var todayCell = ctx.doc.querySelector('#chainGrid [data-day="' + today() + '"]');
  assert.ok(todayCell.classList.contains('wo-chain-today'));
  assert.equal(todayCell.getAttribute('aria-current'), 'date');
  ctx.doc.getElementById('chainPrevBtn').click();
  var back = Chain.shiftMonth(now.getFullYear(), now.getMonth(), -1);
  assert.equal(title.textContent, Chain.monthTitle(back.year, back.month));
  ctx.doc.getElementById('chainNextBtn').click();
  ctx.doc.getElementById('chainNextBtn').click();
  var on = Chain.shiftMonth(now.getFullYear(), now.getMonth(), 1);
  assert.equal(title.textContent, Chain.monthTitle(on.year, on.month));
  assert.equal(ctx.doc.querySelectorAll('#chainGrid thead th').length, 7);
  ctx.doc.dispatchEvent(new ctx.win.KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
  assert.ok(chainModal(ctx).classList.contains('wo-hidden'));
  ctx.doc.getElementById('toolsMenuBtn').click();
  ctx.doc.getElementById('menuChainCalendar').click();
  assert.equal(title.textContent, Chain.monthTitle(now.getFullYear(), now.getMonth()), 'it opens on this month again');
  await appDom.closeApp(ctx.dom);
});

test('days logged before K2 are judged against the goal when first shown, and keep it', async function () {
  var log = { days: {}, celebrated: '' };
  log.days[daysAgo(2)] = { words: 300, drafts: {} };
  log.days[daysAgo(1)] = { words: 300, drafts: {} };
  var ctx = await open({ log: log, settings: Object.assign({ dailyGoal: 250 }, EVERY_DAY) });
  assert.equal(storedLog(ctx).days[daysAgo(1)].goal, undefined, 'not before the calendar is shown');
  openFromCount(ctx);
  assert.equal(ctx.doc.getElementById('chainSummary').textContent, 'Current chain: 2 days · Longest: 2 days');
  assert.equal(storedLog(ctx).days[daysAgo(1)].goal, 250);
  assert.equal(storedLog(ctx).days[daysAgo(2)].goal, 250);
  ctx.doc.getElementById('closeChainBtn').click();

  ctx.doc.getElementById('settingsBtn').click();
  setGoal(ctx, 1000);
  ctx.doc.getElementById('closeSettingsBtn').click();
  openFromCount(ctx);
  assert.equal(ctx.doc.getElementById('chainSummary').textContent, 'Current chain: 2 days · Longest: 2 days', 'a later goal does not judge them again');
  await appDom.closeApp(ctx.dom);
});

test('rest days, freezes and "N days a week" are set in Settings and change the chain', async function () {
  var log = { days: {}, celebrated: '' };
  log.days[daysAgo(3)] = { words: 50, drafts: {}, goal: 0 };
  log.days[daysAgo(1)] = { words: 50, drafts: {}, goal: 0 };
  var ctx = await open({ log: log, settings: EVERY_DAY });
  openFromCount(ctx);
  assert.equal(ctx.doc.getElementById('chainSummary').textContent, 'Current chain: 1 day · Longest: 1 day', 'the missed day between breaks it');
  ctx.doc.getElementById('closeChainBtn').click();

  ctx.doc.getElementById('settingsBtn').click();
  var freezes = ctx.doc.getElementById('settingChainFreezes');
  freezes.value = '1';
  freezes.dispatchEvent(new ctx.win.Event('change', { bubbles: true }));
  assert.equal(storedSettings(ctx).chainFreezes, 1);
  ctx.doc.getElementById('closeSettingsBtn').click();
  openFromCount(ctx);
  assert.equal(ctx.doc.getElementById('chainSummary').textContent, 'Current chain: 2 days · Longest: 2 days', 'a freeze day keeps it');
  assert.ok(cell(ctx, daysAgo(2)).classList.contains('wo-chain-frozen'));
  ctx.doc.getElementById('closeChainBtn').click();

  ctx.doc.getElementById('settingsBtn').click();
  var missed = new Date();
  missed = new Date(missed.getFullYear(), missed.getMonth(), missed.getDate() - 2, 12).getDay();
  setSwitch(ctx, 'settingChainRest' + missed, true);
  assert.deepEqual(storedSettings(ctx).chainRestDays, [missed]);
  var by = ctx.doc.getElementById('settingChainBy');
  by.value = 'week';
  by.dispatchEvent(new ctx.win.Event('change', { bubbles: true }));
  var weekDays = ctx.doc.getElementById('settingChainWeekDays');
  weekDays.value = '9';
  weekDays.dispatchEvent(new ctx.win.Event('change', { bubbles: true }));
  assert.equal(weekDays.value, '7', 'at most seven days a week');
  assert.equal(storedSettings(ctx).chainBy, 'week');
  assert.equal(storedSettings(ctx).chainWeekDays, 7);
  ctx.doc.getElementById('closeSettingsBtn').click();
  openFromCount(ctx);
  assert.match(ctx.doc.getElementById('chainSummary').textContent, /^Current chain: \d+ weeks? · Longest: \d+ weeks?$/);
  assert.ok(cell(ctx, daysAgo(2)).classList.contains('wo-chain-rest'));
  await appDom.closeApp(ctx.dom);
});

// Slice K3: sprints and the keep-going nudge.

var MINUTE = 60 * 1000;

function sprintBar(ctx) {
  return ctx.doc.getElementById('sprintBar');
}

function sprintModal(ctx) {
  return ctx.doc.getElementById('sprintModal');
}

function sprintFromCount(ctx, minutes) {
  ctx.doc.getElementById('statsPillBtn').click();
  ctx.doc.getElementById('sprintBtn').click();
  if (minutes) ctx.doc.querySelector('[data-sprint-minutes="' + minutes + '"]').click();
}

/** Move the running sprint back in time, as if `minutes` had passed since it started. */
function runFor(ctx, minutes) {
  var s = ctx.App.getState().sprint;
  s.startedAt -= minutes * MINUTE;
  s.endsAt -= minutes * MINUTE;
}

function tick() {
  return new Promise(function (r) { setTimeout(r, 1200); });
}

function toasts(ctx) {
  return Array.prototype.map.call(ctx.doc.querySelectorAll('#toastContainer .wo-toast'), function (n) { return n.textContent; });
}

test('sprints and the nudge are off until turned on, beside the goal and the chain in Settings > Goals & habits', async function () {
  var ctx = await open();
  var s = storedSettings(ctx);
  assert.equal(s.sprints, false);
  assert.equal(s.nudge, false);
  assert.equal(s.nudgeAfter, 60);
  assert.ok(ctx.doc.getElementById('sprintBtn').classList.contains('wo-hidden'), 'not in the count popover');
  assert.ok(ctx.doc.getElementById('menuSprint').classList.contains('wo-hidden'), 'not in the Tools menu');
  assert.ok(sprintBar(ctx).classList.contains('wo-hidden'));
  ctx.doc.getElementById('settingsBtn').click();
  var writing = ctx.doc.getElementById('settingsPanel-goals'); // Goals & habits (DR6)
  ['settingSprints', 'settingNudge', 'settingNudgeAfter'].forEach(function (id) {
    assert.ok(writing.contains(ctx.doc.getElementById(id)), id + ' is in Goals & habits');
  });
  assert.equal(ctx.doc.getElementById('settingSprints').checked, false);
  assert.equal(ctx.doc.getElementById('settingNudge').checked, false);
  assert.equal(ctx.doc.getElementById('settingNudgeAfter').value, '60');
  setSwitch(ctx, 'settingSprints', true);
  assert.equal(storedSettings(ctx).sprints, true);
  assert.ok(!ctx.doc.getElementById('sprintBtn').classList.contains('wo-hidden'));
  assert.ok(!ctx.doc.getElementById('menuSprint').classList.contains('wo-hidden'));
  setSwitch(ctx, 'settingNudge', true);
  var after = ctx.doc.getElementById('settingNudgeAfter');
  after.value = '120';
  after.dispatchEvent(new ctx.win.Event('change', { bubbles: true }));
  assert.equal(storedSettings(ctx).nudge, true);
  assert.equal(storedSettings(ctx).nudgeAfter, 120);
  await appDom.closeApp(ctx.dom);
});

test('a sprint from the word count: a slim bar runs, the words added count, and at the end a one-line result is logged to the day', async function () {
  var ctx = await open({ settings: { sprints: true } });
  await type(ctx, 'The boats came in late at dusk.');
  sprintFromCount(ctx);
  assert.ok(!sprintModal(ctx).classList.contains('wo-hidden'), 'the sprint dialog is open');
  assert.equal(ctx.doc.activeElement.id, 'sprintHeading');
  assert.deepEqual(Array.prototype.map.call(ctx.doc.querySelectorAll('[data-sprint-minutes]'), function (b) { return b.textContent.trim(); }), ['15 minutes', '25 minutes', '45 minutes', '90 minutes']);
  ctx.doc.querySelector('[data-sprint-minutes="15"]').click();
  assert.ok(sprintModal(ctx).classList.contains('wo-hidden'), 'starting closes the dialog, back to writing');
  assert.ok(!sprintBar(ctx).classList.contains('wo-hidden'), 'the bar shows');
  assert.equal(sprintBar(ctx).getAttribute('role'), 'progressbar');
  assert.equal(sprintBar(ctx).getAttribute('aria-valuetext'), '15 minutes left of a 15-minute sprint');

  await type(ctx, 'The boats came in late at dusk, and the gulls followed.');
  assert.equal(ctx.App.getState().sprint.words, 4, 'only the words added since the start count');

  runFor(ctx, 5);
  await tick();
  assert.equal(sprintBar(ctx).getAttribute('aria-valuenow'), '33');
  assert.equal(sprintBar(ctx).getAttribute('aria-valuetext'), '10 minutes left of a 15-minute sprint');
  var width = parseFloat(ctx.doc.getElementById('sprintBarFill').style.width);
  assert.ok(width >= 33.3 && width < 34, 'a third of the bar: ' + width);

  runFor(ctx, 10);
  await tick();
  assert.equal(ctx.App.getState().sprint, null, 'the sprint is over');
  assert.ok(sprintBar(ctx).classList.contains('wo-hidden'), 'the bar goes');
  assert.ok(toasts(ctx).indexOf('15-minute sprint: 4 words.') !== -1, 'the result, in one line');
  var sprints = storedLog(ctx).days[today()].sprints;
  assert.equal(sprints.length, 1);
  assert.equal(sprints[0].minutes, 15);
  assert.equal(sprints[0].words, 4);
  assert.equal(typeof sprints[0].endedAt, 'number');
  assert.equal(storedLog(ctx).days[today()].words, 6, 'the day\'s words are kept');

  ctx.doc.getElementById('toolsMenuBtn').click();
  ctx.doc.getElementById('menuSprint').click();
  assert.equal(ctx.doc.getElementById('sprintStatus').textContent, 'Last: 15-minute sprint: 4 words.');
  assert.ok(!ctx.doc.getElementById('sprintChoices').classList.contains('wo-hidden'), 'ready for another');
  ctx.doc.dispatchEvent(new ctx.win.KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
  assert.ok(sprintModal(ctx).classList.contains('wo-hidden'), 'Esc closes it');
  await appDom.closeApp(ctx.dom);
});

test('a running sprint can be stopped from the dialog: the minutes it ran are logged; under a minute, nothing', async function () {
  var ctx = await open({ settings: { sprints: true } });
  sprintFromCount(ctx, 25);
  await type(ctx, 'The boats came in late at dusk.');
  runFor(ctx, 12);
  ctx.doc.getElementById('toolsMenuBtn').click();
  ctx.doc.getElementById('menuSprint').click();
  assert.ok(ctx.doc.getElementById('sprintChoices').classList.contains('wo-hidden'), 'no new sprint while one runs');
  assert.match(ctx.doc.getElementById('sprintStatus').textContent, /^13:00 left · 2 words$/);
  ctx.doc.getElementById('sprintStopBtn').click();
  assert.ok(sprintModal(ctx).classList.contains('wo-hidden'));
  assert.equal(ctx.App.getState().sprint, null);
  assert.ok(toasts(ctx).indexOf('Sprint stopped after 12 of 25 minutes: 2 words.') !== -1);
  assert.equal(storedLog(ctx).days[today()].sprints[0].minutes, 12);

  sprintFromCount(ctx, 45);
  ctx.doc.getElementById('statsPillBtn').click();
  ctx.doc.getElementById('sprintBtn').click();
  ctx.doc.getElementById('sprintStopBtn').click();
  assert.ok(toasts(ctx).indexOf('Sprint stopped before a minute had passed: nothing logged.') !== -1);
  assert.equal(storedLog(ctx).days[today()].sprints.length, 1, 'nothing more logged');
  assert.ok(sprintBar(ctx).classList.contains('wo-hidden'));
  await appDom.closeApp(ctx.dom);
});

/** Hold back the app's timers of `ms`, to run them when the test says. */
function holdTimers(ctx, ms) {
  var held = [];
  var real = ctx.win.setTimeout;
  ctx.win.setTimeout = function (fn, delay) {
    if (delay === ms) {
      held.push(fn);
      return 0;
    }
    return real.apply(ctx.win, arguments);
  };
  return held;
}

function edges(ctx) {
  return ctx.doc.getElementById('nudgeEdges');
}

test('the nudge dims the page\'s edges after a pause in writing; typing brings the page back and nothing is deleted', async function () {
  var ctx = await open({ settings: { nudge: true, nudgeAfter: 30 } });
  var held = holdTimers(ctx, 30000);
  assert.equal(held.length, 0, 'not before any writing');
  assert.equal(edges(ctx).getAttribute('aria-hidden'), 'true');
  await type(ctx, 'The boats came in late at dusk.');
  assert.ok(held.length > 0, 'a pause of 30 seconds is waited for');
  assert.ok(!edges(ctx).classList.contains('wo-nudge-dim'));
  held[held.length - 1]();
  assert.ok(edges(ctx).classList.contains('wo-nudge-dim'), 'the pause is over: the edges dim');
  var text = paragraph(ctx).textContent;
  assert.equal(text, 'The boats came in late at dusk.', 'nothing deleted');
  await type(ctx, 'The boats came in late at dusk again.');
  assert.ok(!edges(ctx).classList.contains('wo-nudge-dim'), 'typing brings the page back');
  await appDom.closeApp(ctx.dom);
});

test('with the nudge off, a pause dims nothing; turning it off lifts a dim', async function () {
  var off = await open();
  var held = holdTimers(off, 60000);
  await type(off, 'The boats came in late at dusk.');
  assert.equal(held.length, 0);
  await appDom.closeApp(off.dom);

  var ctx = await open({ settings: { nudge: true } });
  var waits = holdTimers(ctx, 60000);
  await type(ctx, 'The boats came in late at dusk.');
  waits[waits.length - 1]();
  assert.ok(edges(ctx).classList.contains('wo-nudge-dim'));
  ctx.doc.getElementById('settingsBtn').click();
  setSwitch(ctx, 'settingNudge', false);
  assert.ok(!edges(ctx).classList.contains('wo-nudge-dim'));
  await appDom.closeApp(ctx.dom);
});

// Slice K4: milestones in the calendar, and the weekly recap.

/** The local date of the Monday `weeks` weeks before this week's, plus `days`, as YYYY-MM-DD. */
function weekDay(weeks, days) {
  var d = new Date();
  d = new Date(d.getFullYear(), d.getMonth(), d.getDate() - ((d.getDay() + 6) % 7) - weeks * 7 + days, 12);
  var pad = function (x) { return (x < 10 ? '0' : '') + x; };
  return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
}

var HARBOUR = { id: 'doc-harbour', title: 'Harbour', updatedAt: 1, blocks: [{ id: 'h1', type: 'p', variants: ['Boats.'], activeVariant: 0 }], overflow: [] };

function recapCard(ctx) {
  return ctx.doc.getElementById('recapCard');
}

/** Last week with writing on two days and a sprint, the Harbour draft most worked on. */
function lastWeekLog() {
  var log = { days: {}, celebrated: '' };
  log.days[weekDay(1, 0)] = { words: 700, drafts: { 'doc-harbour': 600, other: 100 }, goal: 0, sprints: [{ minutes: 25, words: 310, endedAt: 1 }] };
  log.days[weekDay(1, 3)] = { words: 650, drafts: { 'doc-harbour': 650 }, goal: 0 };
  return log;
}

test('milestones and the weekly recap are off until turned on, beside the other switches in Settings > Goals & habits', async function () {
  var ctx = await open({ log: lastWeekLog(), docs: [HARBOUR] });
  var s = storedSettings(ctx);
  assert.equal(s.milestones, false);
  assert.equal(s.weeklyRecap, false);
  assert.ok(recapCard(ctx).classList.contains('wo-hidden'), 'no recap while it is off');
  assert.equal(storedLog(ctx).recapShown, undefined, 'nothing is marked shown');
  ctx.doc.getElementById('settingsBtn').click();
  var writing = ctx.doc.getElementById('settingsPanel-goals'); // Goals & habits (DR6)
  ['settingMilestones', 'settingWeeklyRecap'].forEach(function (id) {
    assert.ok(writing.contains(ctx.doc.getElementById(id)), id + ' is in Goals & habits');
    assert.equal(ctx.doc.getElementById(id).checked, false);
  });
  setSwitch(ctx, 'settingMilestones', true);
  setSwitch(ctx, 'settingWeeklyRecap', true);
  assert.equal(storedSettings(ctx).milestones, true);
  assert.equal(storedSettings(ctx).weeklyRecap, true);
  await appDom.closeApp(ctx.dom);
});

test('the first open of the week shows one recap of last week; dismissed, it stays away, and the next open shows none', async function () {
  var ctx = await open({ log: lastWeekLog(), docs: [HARBOUR], settings: { weeklyRecap: true } });
  var card = recapCard(ctx);
  assert.ok(!card.classList.contains('wo-hidden'), 'the recap is shown');
  assert.equal(ctx.doc.getElementById('recapHeading').textContent, 'Last week');
  var lines = Array.prototype.map.call(card.querySelectorAll('#recapLines li'), function (li) { return li.textContent; });
  assert.deepEqual(lines, ['1,350 words written', 'Wrote on 2 days', 'Longest sprint: 25 minutes, 310 words', 'Most worked on: “Harbour”, 1,250 words']);
  assert.ok(ctx.doc.getElementById('recapWeek').textContent.length > 0, 'it names its week');
  assert.notEqual(ctx.doc.activeElement && ctx.doc.activeElement.closest('#recapCard'), card, 'it does not take the focus');
  assert.equal(storedLog(ctx).recapShown, today(), 'marked shown today');
  ctx.doc.getElementById('recapDismissBtn').click();
  assert.ok(card.classList.contains('wo-hidden'), 'dismissed');
  var stored = storedLog(ctx);
  await appDom.closeApp(ctx.dom);
  var again = await open({ log: stored, docs: [HARBOUR], settings: { weeklyRecap: true } });
  assert.ok(recapCard(again).classList.contains('wo-hidden'), 'not again this week');
  await appDom.closeApp(again.dom);
});

test('Esc puts the recap away from inside it; a week with nothing written shows none', async function () {
  var ctx = await open({ log: lastWeekLog(), settings: { weeklyRecap: true } });
  ctx.doc.getElementById('recapDismissBtn').focus();
  ctx.doc.getElementById('recapDismissBtn').dispatchEvent(new ctx.win.KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
  assert.ok(recapCard(ctx).classList.contains('wo-hidden'));
  await appDom.closeApp(ctx.dom);
  var quiet = { days: {}, celebrated: '' };
  quiet.days[weekDay(2, 1)] = { words: 400, drafts: { a: 400 }, goal: 0 };
  var none = await open({ log: quiet, settings: { weeklyRecap: true } });
  assert.ok(recapCard(none).classList.contains('wo-hidden'));
  await appDom.closeApp(none.dom);
});

test('milestones are quiet marks in the calendar: a 7-day chain and the first 1,000 words in a draft', async function () {
  var log = { days: {}, celebrated: '' };
  for (var n = 7; n >= 1; n -= 1) log.days[daysAgo(n)] = { words: 200, drafts: { 'doc-harbour': 200 }, goal: 0 };
  var settings = Object.assign({ milestones: true }, EVERY_DAY);
  var ctx = await open({ log: log, docs: [HARBOUR], settings: settings });
  openFromCount(ctx);
  var seventh = cell(ctx, daysAgo(1));
  assert.ok(seventh.classList.contains('wo-chain-milestone'));
  assert.match(seventh.getAttribute('aria-label'), /Milestone: a 7-day chain\./);
  var fifth = cell(ctx, daysAgo(3));
  assert.ok(fifth.classList.contains('wo-chain-milestone'));
  assert.match(fifth.getAttribute('aria-label'), /Milestone: the first 1,000 words in “Harbour”\./);
  assert.ok(!cell(ctx, daysAgo(2)).classList.contains('wo-chain-milestone'));
  assert.ok(!ctx.doc.getElementById('chainMilestoneLegend').classList.contains('wo-hidden'), 'the legend names the mark');
  await appDom.closeApp(ctx.dom);
  var off = await open({ log: log, docs: [HARBOUR], settings: EVERY_DAY });
  openFromCount(off);
  assert.equal(off.doc.querySelectorAll('#chainGrid .wo-chain-milestone').length, 0, 'no marks with milestones off');
  assert.doesNotMatch(cell(off, daysAgo(1)).getAttribute('aria-label'), /Milestone/);
  assert.ok(off.doc.getElementById('chainMilestoneLegend').classList.contains('wo-hidden'));
  await appDom.closeApp(off.dom);
});
