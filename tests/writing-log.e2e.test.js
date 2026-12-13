'use strict';

// Keep writing, slice K1 (issue #26), in jsdom: the writing log as the author types, the daily
// goal in Settings, the 2 px bar and the once-a-day confetti, all off until turned on. The bar's
// layout in each theme, and the confetti in a real browser, are checked in Chromium
// (tests/browser.journey.test.js).
var test = require('node:test');
var assert = require('node:assert/strict');
var appDom = require('./helpers/app-dom.js');

var LOG_KEY = 'writeon_log_v1';
var DRAFT = '# Harbour\n\nThe boats came in late.\n';

function today() {
  var d = new Date();
  var pad = function (n) { return (n < 10 ? '0' : '') + n; };
  return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
}

async function open(options) {
  var opts = options || {};
  var storage = {};
  if (opts.settings) storage.writeon_settings_v1 = JSON.stringify(opts.settings);
  if (opts.log) storage[LOG_KEY] = JSON.stringify(opts.log);
  var dom = appDom.openApp({
    storage: storage,
    beforeParse: function (win) {
      appDom.stubBrowserServices(win);
      if (opts.reducedMotion) {
        win.matchMedia = function (q) {
          return { matches: /prefers-reduced-motion/.test(q), media: q, addEventListener: function () {}, addListener: function () {} };
        };
      }
    }
  });
  var win = dom.window;
  var ctx = { dom: dom, win: win, doc: win.document, App: win.WriteOnApp, Core: win.WriteOnCore };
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
  return JSON.parse(ctx.win.localStorage.getItem('writeon_settings_v1'));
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
  assert.ok(ctx.doc.getElementById('settingsPanel-writing').contains(ctx.doc.getElementById('settingDailyGoal')), 'the goal is in Writing');
  await appDom.closeApp(ctx.dom);
});

test('typing logs the words added today, by draft; cutting takes none back off', async function () {
  var ctx = await open();
  await type(ctx, 'The boats came in late at dusk with gulls.');
  assert.deepEqual(storedLog(ctx).days[today()], { words: 4, drafts: (function () { var d = {}; d[ctx.docId] = 4; return d; })() });

  await type(ctx, 'The boats came.', 'deleteContentBackward');
  assert.equal(storedLog(ctx).days[today()].words, 4, 'the cut takes nothing off');

  await type(ctx, 'The boats came. One two three four five six.', 'insertFromPaste');
  assert.equal(storedLog(ctx).days[today()].words, 10, 'a paste counts');
  assert.equal(ctx.App.getWritingLog().days[today()].words, 10);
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
