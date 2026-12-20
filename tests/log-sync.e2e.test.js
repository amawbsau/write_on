'use strict';

// The writing log added up across devices, in jsdom (issue #23, W12b; docs/adr/0017), against the
// stand-in server: 300 words written here and 200 on another device show 500 towards today's goal;
// this device sends only its own words; the confetti shows once a day across devices; signed out,
// or opened as a file, nothing is asked. Chromium and the real server: log-sync.journey.test.js.
var test = require('node:test');
var assert = require('node:assert/strict');
var appDom = require('./helpers/app-dom.js');
var fakeServer = require('./helpers/fake-drafts-server.js').fakeServer;

var WRITER = { id: 'u1', name: 'Writer', admin: false };
var LOG_KEY = appDom.KEYS.log;
var GOAL = { dailyGoal: 500, goalBar: true, goalConfetti: true };
var PHONE = 'phone-device-0001';

function today() {
  var d = new Date();
  var pad = function (n) { return (n < 10 ? '0' : '') + n; };
  return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
}

function logOf(words, extra) {
  var days = {};
  days[today()] = { words: words, drafts: {} };
  return Object.assign({ days: days, celebrated: '' }, extra);
}

function open(server, opts) {
  var o = opts || {};
  var storage = { [appDom.KEYS.settings]: JSON.stringify(GOAL) };
  if (o.log) storage[LOG_KEY] = JSON.stringify(o.log);
  var dom = appDom.openApp({
    url: o.url || 'http://localhost/',
    storage: /^file:/.test(o.url || '') ? undefined : storage, // a file: page has no storage to seed in jsdom
    beforeParse: function (win) {
      appDom.stubBrowserServices(win);
      if (server) win.fetch = server.fetch;
    }
  });
  var win = dom.window;
  return { dom: dom, win: win, doc: win.document, App: win.WriteOnApp, Core: win.WriteOnCore };
}

function settle(ms) { return new Promise(function (resolve) { setTimeout(resolve, ms || 20); }); }

async function ready(ctx) {
  await ctx.App.getState().accountReady;
  await ctx.App.getState().goalsReady;
  await ctx.App.syncNow();
  await settle();
}

function bar(ctx) {
  return Number(ctx.doc.getElementById('goalBar').getAttribute('aria-valuenow'));
}

function puts(server) {
  return server.calls.filter(function (c) { return c.key === 'PUT /api/writing-log'; });
}

async function write(ctx, text) {
  var draft = ctx.Core.parseWorkingMarkdown('# Harbour\n\nThe boats came in late.\n', { title: 'Harbour' });
  ctx.App.getState().docs.unshift(draft);
  ctx.App.switchDraft(draft.id);
  await settle(300);
  var p = ctx.doc.querySelectorAll('.wo-block .wo-editable')[1];
  p.textContent = 'The boats came in late. ' + text;
  p.dispatchEvent(new ctx.win.InputEvent('input', { bubbles: true, inputType: 'insertText' }));
  await settle(300);
}

function words(n) {
  return new Array(n).fill('tide').map(function (w, i) { return w + i; }).join(' ');
}

test('300 words here and 200 on another device show 500 towards today\'s goal; only this device\'s are sent', async function () {
  var server = fakeServer(WRITER);
  server.writingLogs[PHONE] = { device: PHONE, log: logOf(200), updatedAt: 5 };
  var ctx = open(server, { log: logOf(300) });
  await ready(ctx);
  assert.equal(bar(ctx), 500);
  assert.match(ctx.doc.getElementById('goalBar').getAttribute('aria-valuetext'), /^500 of 500 words today$/);
  assert.equal(puts(server).length, 1);
  var sent = puts(server)[0].body;
  assert.equal(sent.log.days[today()].words, 300, 'this device\'s own words, never the sum');
  assert.match(sent.device, /^[a-z0-9]{16}$/);
  assert.equal(ctx.win.localStorage.getItem(appDom.KEYS.device), sent.device, 'its id kept here');
  assert.equal(ctx.App.getWritingLog().days[today()].words, 300, 'this device\'s log stays its own');
  await ctx.App.syncNow();
  assert.equal(puts(server).length, 1, 'unchanged, not sent again');
  assert.match(ctx.doc.getElementById('settingDailyGoalNote').textContent, /added up across every device/);
  await appDom.closeApp(ctx.dom);
});

test('the confetti shows once a day across devices', async function () {
  var server = fakeServer(WRITER);
  server.writingLogs[PHONE] = { device: PHONE, log: logOf(495, { celebrated: today() }), updatedAt: 5 };
  var ctx = open(server, { log: logOf(0) });
  await ready(ctx);
  await write(ctx, words(10));
  assert.equal(ctx.doc.getElementById('goalConfetti'), null, 'celebrated on the phone already');
  await appDom.closeApp(ctx.dom);

  var fresh = fakeServer(WRITER);
  fresh.writingLogs[PHONE] = { device: PHONE, log: logOf(495), updatedAt: 5 };
  var other = open(fresh, { log: logOf(0) });
  await ready(other);
  await write(other, words(10));
  assert.ok(other.doc.getElementById('goalConfetti'), 'the goal reached with the phone\'s words: confetti here');
  assert.equal(other.App.getWritingLog().celebrated, today());
  await other.App.syncNow();
  assert.equal(puts(fresh).pop().body.log.celebrated, today(), 'so the other devices don\'t celebrate again');
  await appDom.closeApp(other.dom);
});

test('signed out, the other devices\' words are no longer shown', async function () {
  var server = fakeServer(WRITER);
  server.writingLogs[PHONE] = { device: PHONE, log: logOf(200), updatedAt: 5 };
  var ctx = open(server, { log: logOf(300) });
  await ready(ctx);
  assert.equal(bar(ctx), 500);
  ctx.doc.getElementById('accountSignOutBtn').click();
  await settle(50);
  assert.equal(bar(ctx), 300);
  assert.match(ctx.doc.getElementById('settingDailyGoalNote').textContent, /Kept on this device only\.$/);
  await appDom.closeApp(ctx.dom);
});

test('signed out, or opened as a file, the writing log is never asked for or sent', async function () {
  var server = fakeServer(null);
  var ctx = open(server, { log: logOf(300) });
  await ready(ctx);
  assert.equal(server.calls.filter(function (c) { return /writing-log/.test(c.key); }).length, 0);
  assert.equal(bar(ctx), 300);
  assert.equal(ctx.win.localStorage.getItem(appDom.KEYS.device), null, 'no device id made');
  await appDom.closeApp(ctx.dom);

  var file = open(null, { url: 'file:///write_on.html' });
  var asked = [];
  file.win.fetch = function (url) { asked.push(url); return Promise.reject(new Error('offline')); };
  await ready(file);
  assert.deepEqual(asked, []);
  assert.equal(file.doc.getElementById('settingDailyGoalNote').textContent,
    'Words written today, in any draft: what you add counts, and cutting never takes words back off. Kept on this device only.');
  await appDom.closeApp(file.dom);
});
