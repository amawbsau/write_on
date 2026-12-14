'use strict';

// Goals & habits follow the account, in jsdom (issue #23, W12a; docs/adr/0017), against the
// stand-in server: a fresh device signed in to an account with goals takes them (the goal bar shows,
// the settings say so); an account with none takes this device's; a goal changed here is sent once,
// after a pause, with the goals' fields alone, and a change to the look and feel sends nothing; a
// failure keeps the goals here and says so; signed out or opened as a file, nothing is asked.
// Chromium: goals-sync.journey.test.js.
var test = require('node:test');
var assert = require('node:assert/strict');
var appDom = require('./helpers/app-dom.js');
var fakeServer = require('./helpers/fake-drafts-server.js').fakeServer;

var WRITER = { id: 'u1', name: 'Writer', admin: false };
var GOALS = {
  dailyGoal: 600, goalBar: true, goalConfetti: false,
  chainCalendar: true, chainRestDays: [0], chainFreezes: 2, chainBy: 'week', chainWeekDays: 4,
  sprints: true, nudge: false, nudgeAfter: 120,
  milestones: true, weeklyRecap: false, leftOff: false, starter: true
};

function open(server, url, settings) {
  var dom = appDom.openApp({
    url: url || 'http://localhost/',
    beforeParse: function (win) {
      appDom.stubBrowserServices(win);
      if (settings) win.localStorage.setItem('writeon_settings_v1', JSON.stringify(settings));
      if (server) win.fetch = server.fetch;
    }
  });
  var win = dom.window;
  return { dom: dom, win: win, doc: win.document, App: win.WriteOnApp };
}

function settle(ms) { return new Promise(function (resolve) { setTimeout(resolve, ms || 20); }); }

async function ready(ctx) {
  await ctx.App.getState().accountReady;
  await ctx.App.getState().goalsReady;
  await settle();
}

/** Waits past the page's pause before it sends changed goals, then for the send. */
async function sent(ctx) {
  await settle(1100);
  await ctx.App.getState().goalsSent;
  await settle();
}

function $(ctx, id) { return ctx.doc.getElementById(id); }

function hidden(ctx, id) { return $(ctx, id).classList.contains('wo-hidden'); }

function change(ctx, id, value) {
  var input = $(ctx, id);
  if (typeof value === 'boolean') input.checked = value;
  else input.value = value;
  input.dispatchEvent(new ctx.win.Event('change', { bubbles: true }));
}

function puts(server) {
  return server.calls.filter(function (c) { return c.key === 'PUT /api/settings/goals'; });
}

function goalsOf(settings) {
  var out = {};
  Object.keys(GOALS).forEach(function (k) { out[k] = settings[k]; });
  return JSON.parse(JSON.stringify(out)); // out of the page's realm, so its arrays compare as Node's
}

test('a fresh device signed in to an account with goals takes them: the goal bar shows and Settings says so', async function () {
  var server = fakeServer(WRITER);
  server.goals = { goals: GOALS, updatedAt: 1 };
  var ctx = open(server, null, { theme: 'dark' });
  await ready(ctx);
  var settings = ctx.App.getState().settings;
  assert.deepEqual(goalsOf(settings), GOALS);
  assert.equal(settings.theme, 'dark', 'the look and feel stays this device\'s');
  assert.equal(hidden(ctx, 'goalBar'), false, 'the goal bar shows');
  assert.equal($(ctx, 'settingDailyGoal').value, '600');
  assert.equal($(ctx, 'settingChainBy').value, 'week');
  assert.equal($(ctx, 'settingSprints').checked, true);
  assert.match($(ctx, 'goalsAccountNote').textContent, /follow your account/);
  assert.equal(hidden(ctx, 'goalsAccountNote'), false);
  var kept = JSON.parse(ctx.win.localStorage.getItem('writeon_settings_v1'));
  assert.equal(kept.dailyGoal, 600, 'saved here too, so the page works offline');
  await settle(1100);
  assert.equal(puts(server).length, 0, 'the account\'s goals are this device\'s: nothing sent');
  await appDom.closeApp(ctx.dom);
});

test('an account with no goals yet takes this device\'s, with the goals\' fields alone', async function () {
  var server = fakeServer(WRITER);
  var ctx = open(server, null, { dailyGoal: 400, goalBar: true, theme: 'dark', provider: 'anthropic' });
  await ready(ctx);
  assert.equal(puts(server).length, 1);
  var body = puts(server)[0].body;
  assert.deepEqual(Object.keys(body), ['goals']);
  assert.deepEqual(Object.keys(body.goals).sort(), Object.keys(GOALS).sort());
  assert.equal(body.goals.dailyGoal, 400);
  assert.equal(server.goals.goals.goalBar, true);
  await appDom.closeApp(ctx.dom);
});

test('signed in, a goal changed here is sent once, after a pause; the look and feel sends nothing', async function () {
  var server = fakeServer(WRITER);
  server.goals = { goals: GOALS, updatedAt: 1 };
  var ctx = open(server);
  await ready(ctx);
  change(ctx, 'settingDailyGoal', '900');
  change(ctx, 'settingGoalConfetti', true);
  assert.equal(puts(server).length, 0, 'not at once');
  await sent(ctx);
  assert.equal(puts(server).length, 1, 'two changes, one send');
  assert.equal(puts(server)[0].body.goals.dailyGoal, 900);
  assert.equal(puts(server)[0].body.goals.goalConfetti, true);
  assert.equal(puts(server)[0].headers['X-Write-On'], '1');
  change(ctx, 'settingHighContrast', true);
  await settle(1100);
  assert.equal(ctx.App.getState().settings.highContrast, true);
  assert.equal(puts(server).length, 1, 'the look and feel stays on this device');
  await appDom.closeApp(ctx.dom);
});

test('goals the account couldn\'t keep stay on this device and say so; a 401 signs out', async function () {
  var server = fakeServer(WRITER);
  server.goals = { goals: GOALS, updatedAt: 1 };
  var ctx = open(server);
  await ready(ctx);
  server.down = true;
  change(ctx, 'settingDailyGoal', '250');
  await sent(ctx);
  assert.equal(ctx.App.getState().settings.dailyGoal, 250);
  assert.match($(ctx, 'goalsAccountNote').textContent, /kept on this device/);
  server.down = false;
  server.user = null;
  change(ctx, 'settingDailyGoal', '350');
  await sent(ctx);
  await settle(50);
  assert.equal(ctx.App.getState().settings.dailyGoal, 350);
  assert.equal(server.goals.goals.dailyGoal, 600);
  assert.equal(hidden(ctx, 'goalsAccountNote'), true, 'signed out: nothing about the account');
  await appDom.closeApp(ctx.dom);
});

test('signed out, or opened as a file, the goals are never asked for or sent', async function () {
  var server = fakeServer(null);
  var ctx = open(server);
  await ready(ctx);
  change(ctx, 'settingDailyGoal', '500');
  await settle(1100);
  assert.equal(server.calls.filter(function (c) { return /settings\/goals/.test(c.key); }).length, 0);
  assert.equal(hidden(ctx, 'goalsAccountNote'), true);
  await appDom.closeApp(ctx.dom);

  var file = open(null, 'file:///write_on.html');
  var asked = [];
  file.win.fetch = function (url) { asked.push(url); return Promise.reject(new Error('offline')); };
  await ready(file);
  change(file, 'settingDailyGoal', '500');
  await settle(1100);
  assert.deepEqual(asked, []);
  assert.equal(hidden(file, 'goalsAccountNote'), true);
  await appDom.closeApp(file.dom);
});
