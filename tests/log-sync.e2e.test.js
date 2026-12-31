'use strict';

// The writing log added up across devices, in jsdom (issue #23, W12b; docs/adr/0017), against the
// stand-in server: 300 words written here and 200 on another device add up to 500 for today; this
// device sends only its own words; what a log keeps from the cut goal (docs/CUT.md) is sent and read
// on; signed out, or opened as a file, nothing is asked. Nothing on the page shows the total. Chromium and the real server: log-sync.journey.test.js.
var test = require('node:test');
var assert = require('node:assert/strict');
var appDom = require('./helpers/app-dom.js');
var fakeServer = require('./helpers/fake-drafts-server.js').fakeServer;

var WRITER = { id: 'u1', name: 'Writer', admin: false };
var LOG_KEY = appDom.KEYS.log;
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
  var storage = {};
  if (o.log) storage[LOG_KEY] = JSON.stringify(o.log);
  var seeded = !/^file:/.test(o.url || ''); // a file: page has no storage to seed in jsdom
  return appDom.open({
    url: o.url,
    storage: seeded ? storage : undefined,
    beforeParse: function (win) {
      if (server) win.fetch = server.fetch;
    }
  });
}

function settle(ms) { return new Promise(function (resolve) { setTimeout(resolve, ms || 20); }); }

async function ready(ctx) {
  await ctx.App.getState().accountReady;
  await ctx.App.getState().goalsReady;
  await ctx.App.syncNow();
  await settle();
}

function total(ctx) {
  return ctx.App.getShownLog().days[today()].words;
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

test('300 words here and 200 on another device add up to 500; only this device\'s are sent', async function () {
  var server = fakeServer(WRITER);
  server.writingLogs[PHONE] = { device: PHONE, log: logOf(200), updatedAt: 5 };
  var ctx = open(server, { log: logOf(300) });
  await ready(ctx);
  assert.equal(total(ctx), 500);
  assert.equal(puts(server).length, 1);
  var sent = puts(server)[0].body;
  assert.equal(sent.log.days[today()].words, 300, 'this device\'s own words, never the sum');
  assert.match(sent.device, /^[a-z0-9]{16}$/);
  assert.equal(ctx.win.localStorage.getItem(appDom.KEYS.device), sent.device, 'its id kept here');
  assert.equal(ctx.App.getWritingLog().days[today()].words, 300, 'this device\'s log stays its own');
  await ctx.App.syncNow();
  assert.equal(puts(server).length, 1, 'unchanged, not sent again');
  await appDom.closeApp(ctx.dom);
});

test('a day\'s goal and the day it was celebrated are sent and read on; a new day gets neither', async function () {
  var server = fakeServer(WRITER);
  var theirs = logOf(495, { celebrated: today() });
  theirs.days[today()].goal = 400;
  server.writingLogs[PHONE] = { device: PHONE, log: theirs, updatedAt: 5 };
  var own = { days: { '2000-01-01': { words: 9, drafts: {}, goal: 250 } }, celebrated: '2000-01-01' };
  var ctx = open(server, { log: own });
  await ready(ctx);
  await write(ctx, words(10));
  await ctx.App.syncNow();
  var sent = puts(server).pop().body.log;
  assert.equal(sent.days['2000-01-01'].goal, 250);
  assert.equal(sent.celebrated, '2000-01-01');
  assert.equal('goal' in sent.days[today()], false, 'no new day is stamped');
  assert.equal(ctx.App.getShownLog().days[today()].goal, 400, 'the other device\'s stamp is read');
  assert.equal(ctx.App.getShownLog().celebrated, today());
  assert.equal(total(ctx), 505);
  await appDom.closeApp(ctx.dom);
});

test('signed out, the other devices\' words are no longer added', async function () {
  var server = fakeServer(WRITER);
  server.writingLogs[PHONE] = { device: PHONE, log: logOf(200), updatedAt: 5 };
  var ctx = open(server, { log: logOf(300) });
  await ready(ctx);
  assert.equal(total(ctx), 500);
  ctx.doc.getElementById('accountSignOutBtn').click();
  await settle(50);
  assert.equal(total(ctx), 300);
  await appDom.closeApp(ctx.dom);
});

test('signed out, or opened as a file, the writing log is never asked for or sent', async function () {
  var server = fakeServer(null);
  var ctx = open(server, { log: logOf(300) });
  await ready(ctx);
  assert.equal(server.calls.filter(function (c) { return /writing-log/.test(c.key); }).length, 0);
  assert.equal(total(ctx), 300);
  assert.equal(ctx.win.localStorage.getItem(appDom.KEYS.device), null, 'no device id made');
  await appDom.closeApp(ctx.dom);

  var file = open(null, { url: 'file:///write_on.html' });
  var asked = [];
  file.win.fetch = function (url) { asked.push(url); return Promise.reject(new Error('offline')); };
  await ready(file);
  assert.deepEqual(asked, []);
  await appDom.closeApp(file.dom);
});
