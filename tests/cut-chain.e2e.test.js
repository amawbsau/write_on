'use strict';

// The daily goal, its bar and confetti (stream #420, removal 22) and the chain calendar, its rest days
// and freezes, milestones and the weekly recap (removal 21) are cut (docs/CUT.md), in jsdom: a writer
// who had all of it on opens a normal page that offers none of it, while sprints and the writing log
// work as before. The cut settings stay in the account's goals record, which is replaced whole on each save, so they are
// carried exactly as stored through a change here, a change from another device, a sign-in, a backup
// and a reload.
var test = require('node:test');
var assert = require('node:assert/strict');
var appDom = require('./helpers/app-dom.js');
var fakeServer = require('./helpers/fake-drafts-server.js').fakeServer;
var byId = appDom.byId;
var shown = appDom.shown;

var WRITER = { id: 'u1', name: 'Writer', admin: false };
// Every cut field set to something other than its default; the rest days in an order the app never wrote.
var CUT = {
  dailyGoal: 5, goalBar: true, goalConfetti: true,
  chainCalendar: true, chainRestDays: [6, 0, 3], chainFreezes: 2, chainBy: 'week', chainWeekDays: 3,
  milestones: true, weeklyRecap: true
};
var KEPT = { sprints: true, nudge: false, nudgeAfter: 120, leftOff: false, leftOffChosen: true, starter: true };
var ALL = Object.assign({}, KEPT, CUT);
var GONE = /daily (word )?goal|word goal|confetti|goals? (is )?reached|chain ?calendar|writing chain|the chain\b|current chain|longest chain|rest days?|freeze day|milestones? in|weekly recap|last week/i;
var HARBOUR = { id: 'doc-harbour', title: 'Harbour', updatedAt: 1, blocks: [{ id: 'h1', type: 'p', variants: ['Boats.'], activeVariant: 0 }], overflow: [] };

function clone(v) {
  return JSON.parse(JSON.stringify(v));
}

/** The local date `n` days before today, as YYYY-MM-DD. */
function daysAgo(n) {
  var d = new Date();
  d = new Date(d.getFullYear(), d.getMonth(), d.getDate() - n, 12);
  var pad = function (x) { return (x < 10 ? '0' : '') + x; };
  return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
}

/** Two weeks of writing with a sprint and a 7-day run, and a recap shown long ago. */
function oldLog() {
  var log = { days: {}, celebrated: daysAgo(9), recapShown: '2020-01-06' };
  for (var n = 14; n >= 1; n -= 1) log.days[daysAgo(n)] = { words: 700, drafts: { 'doc-harbour': 700 }, goal: 500 };
  log.days[daysAgo(8)].sprints = [{ minutes: 25, words: 310, endedAt: 1 }];
  return log;
}

async function open(options) {
  var opts = options || {};
  var storage = {};
  if (opts.log) storage[appDom.KEYS.log] = JSON.stringify(opts.log);
  var errors = [];
  var ctx = appDom.open({
    url: opts.server ? null : undefined,
    drafts: { activeDocId: HARBOUR.id, docs: [clone(HARBOUR)] }, settings: opts.settings, storage: storage,
    beforeParse: function (win) {
      win.addEventListener('error', function (e) { errors.push(e.message); });
      if (opts.server) win.fetch = opts.server.fetch;
    }
  });
  ctx.errors = errors;
  await ctx.App.getState().recoveryReady;
  if (opts.server) {
    await ctx.App.getState().accountReady;
    await ctx.App.getState().goalsReady;
  }
  await appDom.settle(ctx);
  assert.equal(ctx.doc.documentElement.getAttribute('data-booted'), 'true', 'the page finished starting');
  return ctx;
}

function settle(ms) { return new Promise(function (resolve) { setTimeout(resolve, ms); }); }

function storedSettings(ctx) {
  return JSON.parse(ctx.win.localStorage.getItem(appDom.KEYS.settings));
}

function storedLog(ctx) {
  return JSON.parse(ctx.win.localStorage.getItem(appDom.KEYS.log));
}

function cutOf(settings) {
  var out = {};
  Object.keys(CUT).forEach(function (name) { out[name] = settings[name]; });
  return clone(out);
}

function change(ctx, id, value) {
  var input = byId(ctx, id);
  if (typeof value === 'boolean') input.checked = value;
  else input.value = value;
  input.dispatchEvent(new ctx.win.Event('change', { bubbles: true }));
}

async function write(ctx, text) {
  var p = ctx.doc.querySelector('.wo-block .wo-editable');
  p.textContent = text;
  p.dispatchEvent(new ctx.win.InputEvent('input', { bubbles: true, inputType: 'insertText' }));
  await settle(300);
}

/** Everything a reader of the page can be shown: its text, and the names its controls carry. */
function words(ctx) {
  var page = ctx.doc.body.cloneNode(true);
  Array.from(page.querySelectorAll('script, style')).forEach(function (n) { n.remove(); });
  var named = Array.from(page.querySelectorAll('*'), function (n) {
    return ['title', 'aria-label', 'placeholder'].map(function (a) { return n.getAttribute(a) || ''; }).join(' ');
  });
  return page.textContent + ' ' + named.join(' ');
}

test('a writer who had all of it on opens a page that offers none of it, and keeps sprints', async function () {
  var ctx = await open({ settings: ALL, log: oldLog() });
  assert.deepEqual(ctx.errors, []);
  ['WritingChain', 'Milestones'].forEach(function (name) { assert.equal(ctx.win['WriteOn' + name], undefined, name); });
  assert.equal(ctx.doc.querySelector('[id*="chain" i], [id*="confetti" i], [id*="goalBar" i], [id*="DailyGoal" i], [class*="wo-goal"], [class*="wo-confetti"], [id*="recap" i], [id*="milestone" i], [data-rest-day], [class*="wo-chain"], [class*="wo-recap"]'), null);
  byId(ctx, 'statsPillBtn').click();
  assert.equal(shown(ctx, 'sprintBtn'), true);
  byId(ctx, 'toolsMenuBtn').click();
  assert.equal(shown(ctx, 'menuSprint'), true);
  byId(ctx, 'settingsBtn').click();
  byId(ctx, 'settingsTab-goals').click();
  assert.equal((words(ctx).match(GONE) || [''])[0], '');
  ctx.win.WriteOnCommands.COMMANDS.forEach(function (c) { assert.doesNotMatch(c.label, GONE, c.id); });
  // Writing past the old goal brings no shower, and marks nothing.
  byId(ctx, 'closeSettingsBtn').click();
  await write(ctx, 'Boats came in late at dusk with gulls over the harbour wall.');
  assert.equal(ctx.doc.querySelector('[class*="confetti"]'), null);
  // The days recorded stay, their goals, the celebration's mark and the recap's with them.
  var log = storedLog(ctx);
  assert.equal(log.celebrated, oldLog().celebrated);
  assert.equal(log.recapShown, oldLog().recapShown);
  assert.ok(log.days[daysAgo(0)].words > 0, 'today is recorded');
  assert.equal('goal' in log.days[daysAgo(0)], false, 'and stamped with no goal');
  delete log.days[daysAgo(0)];
  assert.deepEqual(log, oldLog());
  await appDom.closeApp(ctx.dom);
});

test('on this device the cut settings are kept as stored through a change, writing, a backup and a reload', async function () {
  var ctx = await open({ settings: ALL, log: oldLog() });
  change(ctx, 'settingNudgeAfter', '30');
  await write(ctx, 'Boats came in late at dusk with gulls.');
  byId(ctx, 'backupDraftsBtn').click();
  var settings = storedSettings(ctx);
  var log = storedLog(ctx);
  await appDom.closeApp(ctx.dom);
  assert.equal(settings.nudgeAfter, 30);
  assert.deepEqual(cutOf(settings), CUT);
  assert.equal(log.recapShown, '2020-01-06');
  assert.equal(log.celebrated, oldLog().celebrated);
  assert.equal(log.days[daysAgo(1)].goal, 500, 'a day keeps the goal it had');
  assert.equal('goal' in log.days[daysAgo(0)], false);
  assert.ok(log.days[daysAgo(0)].words > 0);
  var again = await open({ settings: settings, log: log });
  change(again, 'settingSprints', false);
  assert.deepEqual(cutOf(storedSettings(again)), CUT);
  assert.deepEqual(storedLog(again), log, 'the log, after a reload');
  await appDom.closeApp(again.dom);
});

function puts(server) {
  return server.calls.filter(function (c) { return c.key === 'PUT /api/settings/goals'; });
}

test('signed in, the account’s cut fields come to a device and go back unchanged when a setting changes here or elsewhere', async function () {
  var server = fakeServer(WRITER);
  server.goals = { goals: clone(ALL), updatedAt: 1 };
  var ctx = await open({ server: server });
  assert.deepEqual(cutOf(ctx.App.getState().settings), CUT, 'applied at sign-in');
  change(ctx, 'settingNudgeAfter', '30');
  await settle(1100);
  await ctx.App.getState().goalsSent;
  assert.equal(puts(server).length, 1);
  assert.deepEqual(cutOf(puts(server)[0].body.goals), CUT);
  assert.deepEqual(cutOf(storedSettings(ctx)), CUT);
  var settings = storedSettings(ctx);
  await appDom.closeApp(ctx.dom);

  // Another device's change, to a cut field (a page from before the cut) and a kept one.
  var theirs = Object.assign({}, CUT, { dailyGoal: 750, goalConfetti: false });
  Object.assign(server.goals.goals, theirs, { nudgeAfter: 60 });
  var later = await open({ server: server, settings: settings });
  assert.equal(later.App.getState().settings.nudgeAfter, 60);
  assert.deepEqual(cutOf(later.App.getState().settings), theirs);
  assert.deepEqual(cutOf(server.goals.goals), theirs);
  await appDom.closeApp(later.dom);
});

test('an account with no goals yet takes this device’s cut fields as they are stored', async function () {
  var server = fakeServer(WRITER);
  var ctx = await open({ server: server, settings: ALL });
  assert.equal(puts(server).length, 1);
  assert.deepEqual(puts(server)[0].body.goals, ALL);
  await appDom.closeApp(ctx.dom);
});
