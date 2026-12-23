'use strict';

// Backups (review of 23 December 2026, EN-01 A; ADR 0049): the Library and Settings say when the
// drafts were last backed up; a day on which a draft's text changes counts towards a quiet nudge,
// shown once a day after seven; and the browser is asked once, at the first save, to keep this
// page's storage. The record is kept with the settings (src/backups.js, tests/backups.test.js).
var test = require('node:test');
var assert = require('node:assert/strict');
var appDom = require('./helpers/app-dom.js');
var Days = require('../src/days.js');

var DAY = 24 * 3600 * 1000;
var TODAY = Days.dayKey(new Date());

function daysBefore(n) {
  var keys = [];
  for (var i = n; i >= 1; i -= 1) keys.push(Days.dayKey(Days.addDays(new Date(), -i)));
  return keys;
}

function storedBackup(ctx) {
  return JSON.parse(ctx.win.localStorage.getItem(appDom.KEYS.settings)).backup;
}

function line(ctx) {
  return ctx.doc.getElementById('backupLastLine').textContent;
}

function toasts(ctx) {
  return Array.prototype.map.call(ctx.doc.querySelectorAll('#toastContainer .wo-toast'), function (n) { return n.textContent; });
}

function type(ctx, text) {
  var node = ctx.doc.querySelectorAll('#editorContainer .wo-block .wo-editable')[1];
  node.textContent = text;
  node.dispatchEvent(new ctx.win.Event('input', { bubbles: true }));
}

function withDraft(options) {
  var ctx = appDom.open(options);
  var draft = ctx.Core.parseWorkingMarkdown('# Harbour\n\nThe boats came home.', { title: 'Harbour' });
  ctx.App.getState().docs.unshift(draft);
  ctx.App.switchDraft(draft.id);
  return ctx;
}

test('a new writer is told the drafts were never backed up, beside both buttons', async function () {
  var ctx = appDom.open();
  assert.equal(line(ctx), 'Never backed up');
  assert.equal(ctx.doc.getElementById('settingsBackupLast').textContent, 'Never backed up');
  assert.equal(ctx.doc.getElementById('backupDraftsBtn').getAttribute('aria-describedby'), 'backupLastLine');
  assert.equal(ctx.doc.getElementById('backupLastLine').parentNode, ctx.doc.getElementById('backupDraftsBtn').parentNode, 'beside the button');
  assert.deepEqual(toasts(ctx), [], 'and nothing nudges');
  await appDom.closeApp(ctx.dom);
});

test('the line says how long ago the last backup was, and its title the moment', async function () {
  var ctx = appDom.open({ settings: { backup: { at: Date.now() - 12 * DAY, changedDays: daysBefore(3) } } });
  assert.equal(line(ctx), 'Last backed up 12 days ago');
  assert.match(ctx.doc.getElementById('backupLastLine').title, /^Backed up \d+ \w{3}( \d{4})? at \d\d:\d\d\./);
  assert.equal(ctx.doc.getElementById('backupLastLine').classList.contains('is-due'), false);
  assert.deepEqual(toasts(ctx), []);
  await appDom.closeApp(ctx.dom);
});

test('backing up says "Last backed up today" and is remembered on this device', async function () {
  var ctx = appDom.open({ settings: { backup: { at: Date.now() - 12 * DAY, changedDays: daysBefore(7), nudgedOn: TODAY } } });
  assert.match(line(ctx), /^Last backed up 12 days ago · drafts have changed on 7 days since$/);
  assert.equal(ctx.doc.getElementById('backupLastLine').classList.contains('is-due'), true);
  ctx.doc.getElementById('backupDraftsBtn').click();
  await appDom.settle(ctx);
  assert.equal(line(ctx), 'Last backed up today');
  assert.equal(ctx.doc.getElementById('settingsBackupLast').textContent, 'Last backed up today');
  assert.equal(ctx.doc.getElementById('backupLastLine').classList.contains('is-due'), false);
  var kept = storedBackup(ctx);
  assert.ok(Date.now() - kept.at < 5000);
  assert.deepEqual(kept.changedDays, []);
  assert.equal(kept.nudgedOn, '');
  await appDom.closeApp(ctx.dom);
});

test('a day on which a draft\'s text changes is counted once; opening or re-saving the same text is not', async function () {
  var ctx = withDraft();
  await appDom.settle(ctx);
  assert.deepEqual(storedBackup(ctx).changedDays, [], 'opening the app and a draft changes nothing');
  type(ctx, 'The boats came home at dusk.');
  await appDom.settle(ctx);
  assert.deepEqual(storedBackup(ctx).changedDays, [TODAY]);
  type(ctx, 'The boats came home at dusk, late.');
  await appDom.settle(ctx);
  assert.deepEqual(storedBackup(ctx).changedDays, [TODAY]);
  await appDom.closeApp(ctx.dom);
});

test('after seven changed days the page nudges once, with a button that backs up', async function () {
  var ctx = appDom.open({ settings: { backup: { at: Date.now() - 20 * DAY, changedDays: daysBefore(7) } } });
  assert.deepEqual(toasts(ctx), ['Your drafts have changed on 7 days since the last backupBack up now']);
  assert.equal(storedBackup(ctx).nudgedOn, TODAY, 'the nudge is remembered for today');
  ctx.doc.querySelector('#toastContainer .wo-toast-act').click();
  await appDom.settle(ctx);
  assert.equal(line(ctx), 'Last backed up today');
  await appDom.closeApp(ctx.dom);

  var again = appDom.open({ settings: { backup: { at: Date.now() - 20 * DAY, changedDays: daysBefore(7), nudgedOn: TODAY } } });
  assert.deepEqual(toasts(again), [], 'not twice in a day');
  await appDom.closeApp(again.dom);
});

test('a writer who has never backed up is nudged in those words', async function () {
  var ctx = appDom.open({ settings: { backup: { changedDays: daysBefore(7) } } });
  assert.deepEqual(toasts(ctx), ['Your drafts have changed on 7 days and have never been backed upBack up now']);
  await appDom.closeApp(ctx.dom);
});

test('the seventh changed day turns the line; the nudge waits for the next start', async function () {
  var ctx = withDraft({ settings: { backup: { at: Date.now() - 9 * DAY, changedDays: daysBefore(6) } } });
  type(ctx, 'The boats came home at dusk.');
  await appDom.settle(ctx);
  assert.match(line(ctx), /drafts have changed on 7 days since$/);
  assert.deepEqual(toasts(ctx), [], 'nothing interrupts the typing');
  await appDom.closeApp(ctx.dom);
});

test('a cancelled save dialog in the desktop app is not a backup', async function () {
  var answer = { canceled: true };
  var ctx = appDom.open({ beforeParse: function (win) { win.electronAPI = { exportFile: async function () { return answer; } }; } });
  ctx.doc.getElementById('settingsBackupBtn').click();
  await appDom.settle(ctx);
  assert.equal(line(ctx), 'Never backed up');
  answer = { canceled: false };
  ctx.doc.getElementById('settingsBackupBtn').click();
  await appDom.settle(ctx);
  assert.equal(line(ctx), 'Last backed up today');
  await appDom.closeApp(ctx.dom);
});

test('the browser is asked once, at the first save, to keep this page\'s storage', async function () {
  var asked = 0;
  function persisting(win) {
    Object.defineProperty(win.navigator, 'storage', { configurable: true, value: { persist: function () { asked += 1; return Promise.resolve(true); } } });
  }
  var ctx = withDraft({ beforeParse: persisting });
  assert.equal(asked, 0, 'not before a save');
  type(ctx, 'The boats came home at dusk.');
  await appDom.settle(ctx);
  assert.equal(asked, 1);
  type(ctx, 'The boats came home at dusk, late.');
  await appDom.settle(ctx);
  assert.equal(asked, 1, 'once');
  assert.equal(storedBackup(ctx).persistAsked, true);
  await appDom.closeApp(ctx.dom);

  var later = withDraft({ beforeParse: persisting, settings: { backup: { persistAsked: true } } });
  type(later, 'The boats came home at dusk.');
  await appDom.settle(later);
  assert.equal(asked, 1, 'and never again on this device');
  await appDom.closeApp(later.dom);
});

test('a browser that refuses, or has no such request, is left alone', async function () {
  var ctx = withDraft({
    beforeParse: function (win) {
      Object.defineProperty(win.navigator, 'storage', { configurable: true, value: { persist: function () { return Promise.reject(new Error('no')); } } });
    }
  });
  type(ctx, 'The boats came home at dusk.');
  await appDom.settle(ctx);
  assert.equal(storedBackup(ctx).persistAsked, true);
  assert.match(ctx.doc.getElementById('saveStatus').textContent, /Saved/);
  await appDom.closeApp(ctx.dom);
});

test('keeping the record redraws nothing and sends nothing: only the stored settings change', async function () {
  var ctx = withDraft();
  ctx.doc.documentElement.setAttribute('data-chrome', 'marked');
  type(ctx, 'The boats came home at dusk.');
  await appDom.settle(ctx);
  assert.deepEqual(storedBackup(ctx).changedDays, [TODAY]);
  ctx.doc.getElementById('backupDraftsBtn').click();
  await appDom.settle(ctx);
  assert.equal(line(ctx), 'Last backed up today');
  assert.equal(ctx.doc.documentElement.getAttribute('data-chrome'), 'marked', 'the settings were not applied to the page again');
  await appDom.closeApp(ctx.dom);
});
