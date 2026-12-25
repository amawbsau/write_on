'use strict';

// The first launch's line, owed until it is answered (slice T6 of stream #309; ADR 0067 as amended,
// ADR 0072), in jsdom. A first launch marks the line as owed in the settings on this device
// (`startOwed`); a later opening offers it as a first launch does, at three openings in all, until
// the tour is started (the line, Help, the palette), the sample is opened from it or × is pressed.
// Typing past it is no answer. A copy stored before this owes nothing. jsdom cannot reload, so a
// later opening is a new page on everything the last one stored. Real storage, a real reload and
// the layout: december-f3.journey.test.js and arrival.journey.test.js.
var test = require('node:test');
var assert = require('node:assert/strict');
var appDom = require('./helpers/app-dom.js');
var core = require('../src/core.js');

var LINE = 'New here? Take the tour · Open the sample draft Close';
var NO_SAMPLE = 'New here? Take the tour Close';

function $(ctx, id) { return ctx.doc.getElementById(id); }
function shown(ctx, id) { return appDom.shown(ctx, id); }
function state(ctx) { return ctx.App.getState(); }
function settle(ms) { return new Promise(function (r) { setTimeout(r, ms || 30); }); }
function stored(ctx) { return JSON.parse(ctx.win.localStorage.getItem(appDom.KEYS.settings)); }
function left(ctx) { return stored(ctx).startOwed.left; }
function line(ctx) {
  if (!shown(ctx, 'startOffer')) return null;
  return Array.prototype.filter.call($(ctx, 'startOffer').children, function (n) { return !n.classList.contains('wo-hidden'); })
    .map(function (n) { return (n.getAttribute('aria-label') || n.textContent).trim(); }).join(' ');
}

async function opened(options) {
  var ctx = appDom.open(Object.assign({ firstRun: true }, options));
  await state(ctx).recoveryReady;
  await settle();
  return ctx;
}

/** Everything the page has stored, once its first save is in; the page is then closed. */
async function leftBehind(ctx) {
  await settle(300);
  var all = {};
  for (var i = 0; i < ctx.win.localStorage.length; i++) all[ctx.win.localStorage.key(i)] = ctx.win.localStorage.getItem(ctx.win.localStorage.key(i));
  await appDom.closeApp(ctx.dom);
  return all;
}

/** A later opening: a new page on what `ctx` stored, at `url` when one is given. */
async function later(ctx, url) {
  return opened({ storage: await leftBehind(ctx), url: url });
}

function type(ctx, text) {
  var target = ctx.doc.querySelectorAll('#editorContainer .wo-block .wo-editable')[1];
  target.textContent = text;
  target.dispatchEvent(new ctx.win.InputEvent('input', { bubbles: true, inputType: 'insertText' }));
}

function returningDrafts() {
  return [core.parseWorkingMarkdown('# Harbour\n\nThe boats came in late.\n', { title: 'Harbour' })];
}

test('a new install: the line is owed from the first launch, typed past it is offered again, at three openings in all', async function () {
  var first = await opened();
  assert.equal(line(first), LINE);
  assert.deepEqual(stored(first).startOwed, { left: 2, sample: state(first).docs[1].id }, 'owed, and this opening was one of the three');
  type(first, 'A first line.');
  assert.equal(line(first), null, 'the first word takes it away for this opening');
  assert.equal(left(first), 2, 'and is no answer');

  var second = await later(first);
  assert.equal(line(second), LINE, 'a return, with drafts stored: offered as a first launch offers it');
  assert.equal(second.doc.documentElement.classList.contains('wo-start-foot'), true);
  assert.equal(left(second), 1);
  assert.match(JSON.stringify(state(second).docs[0]), /A first line\./, 'over the draft they were writing');

  var third = await later(second);
  assert.equal(line(third), LINE, 'left alone, it is offered once more');
  assert.deepEqual(stored(third).startOwed, { left: 0, sample: '' }, 'the third opening is the last: nothing is kept');
  type(third, 'A first line. And a second.');
  assert.equal(line(third), null);

  var fourth = await later(third);
  assert.equal(line(fourth), null, 'three openings and no answer: it is not asked again');
  $(fourth, 'menuTour').click();
  await settle();
  assert.equal(shown(fourth, 'tourCard'), true, 'the tour stays in Help');
  await appDom.closeApp(fourth.dom);
});

test('an install from before this version, with drafts: never offered, whatever its settings held, and nothing is guessed into them', async function () {
  var old = await opened({ drafts: returningDrafts(), settings: { theme: 'light', writeFirstTold: true, leftOff: false } });
  assert.equal(line(old), null);
  assert.deepEqual(stored(old).startOwed, { left: 0, sample: '' }, 'the default: nothing owed');
  var again = await later(old);
  assert.equal(line(again), null);
  await appDom.closeApp(again.dom);

  var bare = await opened({ drafts: returningDrafts() });
  assert.equal(line(bare), null, 'drafts and no settings at all');
  await appDom.closeApp(bare.dom);

  var odd = await opened({ drafts: returningDrafts(), settings: { writeFirstTold: true, startOwed: true } });
  assert.equal(line(odd), null, 'a mark of another shape is not believed');
  await appDom.closeApp(odd.dom);
});

test('answered with ×: not offered at the next opening', async function () {
  var first = await opened();
  $(first, 'startOfferCloseBtn').click();
  assert.equal(line(first), null);
  assert.deepEqual(stored(first).startOwed, { left: 0, sample: '' });
  var second = await later(first);
  assert.equal(line(second), null);
  await appDom.closeApp(second.dom);
});

test('answered at a later opening by opening the sample from the line', async function () {
  var first = await opened();
  type(first, 'A first line.');
  var second = await later(first);
  assert.equal(line(second), LINE);
  $(second, 'startOfferSampleBtn').click();
  assert.match($(second, 'docTitleInput').value, /Settling/, 'the sample the first launch made, known by its stored id');
  assert.deepEqual(stored(second).startOwed, { left: 0, sample: '' });
  var third = await later(second);
  assert.equal(line(third), null);
  await appDom.closeApp(third.dom);
});

test('answered by starting the tour from Help while the line is there, or from the palette after typing past it', async function () {
  var first = await opened();
  $(first, 'menuTour').click();
  await settle();
  assert.equal(shown(first, 'tourCard'), true);
  assert.equal(line(first), null, 'the tour taken: the line goes');
  assert.equal(left(first), 0, 'started is answered, finished or not');
  $(first, 'tourSkipBtn').click();
  var second = await later(first);
  assert.equal(line(second), null);
  await appDom.closeApp(second.dom);

  var other = await opened();
  type(other, 'A first line.');
  assert.equal(left(other), 2);
  other.doc.body.dispatchEvent(new other.win.KeyboardEvent('keydown', { key: 'k', ctrlKey: true, bubbles: true, cancelable: true }));
  var input = $(other, 'paletteInput');
  input.value = 'walkthrough';
  input.dispatchEvent(new other.win.Event('input', { bubbles: true }));
  input.dispatchEvent(new other.win.KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }));
  await settle();
  assert.equal(shown(other, 'tourCard'), true);
  assert.equal(left(other), 0, 'the tour from the palette answers a line that had gone for this opening');
  $(other, 'tourSkipBtn').click();
  var after = await later(other);
  assert.equal(line(after), null);
  await appDom.closeApp(after.dom);
});

test('a session link first: the line is held and uses up no opening; a later plain opening offers it, and it goes at the first word', async function () {
  var visit = await opened({ url: 'http://localhost/#session=25' });
  assert.equal(line(visit), null, 'the sprint\'s offer has the foot');
  assert.deepEqual(stored(visit).startOwed, { left: 3, sample: state(visit).docs[1].id }, 'owed, and not yet shown at any opening');
  type(visit, 'Words for the session.');
  assert.ok(state(visit).sprint, 'the first key started the sprint');

  var plain = await later(visit);
  assert.equal(state(plain).sprint, null);
  assert.equal(line(plain), LINE, 'the tab closed mid-session: the line is offered at the next opening');
  assert.equal(left(plain), 2);
  type(plain, 'Words for the session. More.');
  assert.equal(line(plain), null, 'at an ordinary opening it does not wait');

  var linked = await later(plain, 'http://localhost/#session=25');
  assert.equal(line(linked), null, 'a later visit by a link holds it again');
  assert.equal(left(linked), 2);
  $(linked, 'arrivalCloseBtn').click();
  assert.equal(line(linked), LINE, 'declined: the session is over and the line is there');
  assert.equal(left(linked), 1);
  await appDom.closeApp(linked.dom);
});

test('the sample deleted since: the line offers the tour alone; the journeys\' kit is offered nothing and spends nothing', async function () {
  var first = await opened();
  type(first, 'A first line.');
  var store = await leftBehind(first);
  var docs = JSON.parse(store[appDom.KEYS.docs]);
  docs.docs = docs.docs.slice(0, 1);
  var gone = await opened({ storage: Object.assign({}, store, { [appDom.KEYS.docs]: JSON.stringify(docs) }) });
  assert.equal(line(gone), NO_SAMPLE);
  await appDom.closeApp(gone.dom);

  var kit = await opened({ firstRun: false, storage: store });
  assert.equal(line(kit), null, 'a journey that did not ask for a first launch sees no line, even on a store that owes one');
  assert.equal(left(kit), 2, 'and uses up none of its openings');
  await appDom.closeApp(kit.dom);

  var kitFirst = await opened({ firstRun: false });
  assert.equal(line(kitFirst), null);
  assert.deepEqual(stored(kitFirst).startOwed, { left: 0, sample: '' }, 'the kit\'s own first launch owes nothing');
  await appDom.closeApp(kitFirst.dom);
});

test('nothing is sent because of the mark, and it is not among what follows the account', async function () {
  var asked = [];
  var ctx = await opened({ beforeParse: function (win) { win.fetch = function (url, init) { asked.push(String(url) + ' ' + JSON.stringify(init || {})); return Promise.reject(new Error('offline')); }; } });
  $(ctx, 'startOfferCloseBtn').click();
  await settle(100);
  assert.deepEqual(asked.filter(function (a) { return /startOwed/.test(a); }), []);
  await appDom.closeApp(ctx.dom);
});
