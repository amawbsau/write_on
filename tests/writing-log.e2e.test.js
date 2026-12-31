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

test('the day\'s goal is kept in its entry as words are written', async function () {
  var ctx = await open({ settings: { dailyGoal: 500 } });
  await type(ctx, 'The boats came in late at dusk with gulls.');
  assert.equal(storedLog(ctx).days[today()].goal, 500);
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

test('sprints and the nudge are off until turned on, beside the goal in Settings > Goals & habits', async function () {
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
