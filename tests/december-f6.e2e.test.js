'use strict';

// F6 of stream #259, in jsdom: a writer who never chose a view and now starts in Write is told
// once, on the first launch after updating ("Showing Write · Review", the button going back to
// Review); one stored flag (`writeFirstTold`, ADR 0067 decisions 16 to 18). Never on a first
// launch, never to a writer who had chosen a view. Spelling in Write: view-mode.e2e.test.js. The
// text size in the menus and dialogs: december-f6.journey.test.js.
var test = require('node:test');
var assert = require('node:assert/strict');
var appDom = require('./helpers/app-dom.js');
var Core = require('../src/core.js');

var HARBOUR = '# Harbour\n\nThe boats came in late.\n';

function settle(ms) { return new Promise(function (r) { setTimeout(r, ms || 20); }); }

/** A launch: a first one with nothing stored, or a return with Harbour stored and these settings. */
async function launch(stored) {
  var options = { firstRun: true };
  if (stored) options.drafts = [Core.parseWorkingMarkdown(HARBOUR, { title: 'Harbour' })];
  if (stored && stored.settings) options.settings = stored.settings;
  var ctx = appDom.open(options);
  await ctx.App.getState().recoveryReady;
  await settle();
  return ctx;
}

function toasts(ctx) {
  return Array.prototype.map.call(ctx.doc.querySelectorAll('#toastContainer .wo-toast'), function (t) { return t.textContent; });
}

function storedSettings(ctx) {
  return JSON.parse(ctx.win.localStorage.getItem(appDom.KEYS.settings));
}

function mode(ctx) {
  return Array.prototype.filter.call(ctx.doc.documentElement.classList, function (c) { return /^wo-mode-/.test(c); }).join();
}

/** The same store, opened again: the next launch. */
async function again(ctx) {
  await settle(260); // the pending save
  var storage = {};
  for (var i = 0; i < ctx.win.localStorage.length; i += 1) storage[ctx.win.localStorage.key(i)] = ctx.win.localStorage.getItem(ctx.win.localStorage.key(i));
  var next = appDom.open({ firstRun: true, storage: storage });
  await next.App.getState().recoveryReady;
  await settle();
  return next;
}

test('after updating, a writer who never chose a view is told once that it is Write, and Review is one press back', async function () {
  var ctx = await launch({ settings: { theme: 'paper' } });
  assert.equal(mode(ctx), 'wo-mode-write');
  assert.deepEqual(toasts(ctx), ['Showing WriteReview×'], 'the note and its button');
  assert.equal(storedSettings(ctx).writeFirstTold, true, 'the one flag, stored at this launch');
  assert.equal(storedSettings(ctx).viewMode, undefined, 'being told is not choosing');

  ctx.doc.querySelector('#toastContainer .wo-toast-act').click();
  assert.equal(mode(ctx), 'wo-mode-review');
  assert.equal(storedSettings(ctx).viewMode, 'review', 'Review is now the view they chose');
  assert.deepEqual(toasts(ctx), [], 'the note goes with the press, and nothing else is said');
  assert.equal(ctx.App.getState().labOpen, true, 'Review as choosing it: the Lab opens too (OQ-04 B, OQ-03 B)');

  var next = await again(ctx);
  assert.equal(mode(next), 'wo-mode-review');
  assert.deepEqual(toasts(next), []);
});

test('the note is left alone: the view stays Write and the next launch says nothing', async function () {
  var ctx = await launch({});
  assert.deepEqual(toasts(ctx), ['Showing WriteReview×'], 'drafts stored, no settings stored');
  var next = await again(ctx);
  assert.equal(mode(next), 'wo-mode-write');
  assert.deepEqual(toasts(next), [], 'told once');
});

test('a writer who had chosen a view is never told, and a new writer has nothing to be told', async function () {
  var chose = await launch({ settings: { viewMode: 'edits' } });
  assert.equal(mode(chose), 'wo-mode-edits');
  assert.deepEqual(toasts(chose), []);
  var choseWrite = await launch({ settings: { viewMode: 'write' } });
  assert.deepEqual(toasts(choseWrite), []);

  var fresh = await launch(null);
  assert.equal(mode(fresh), 'wo-mode-write');
  assert.deepEqual(toasts(fresh), []);
  assert.equal(storedSettings(fresh).writeFirstTold, true, 'so the second launch is not taken for an update');
  var second = await again(fresh);
  assert.deepEqual(toasts(second), []);
});
