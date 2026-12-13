'use strict';

// Today's Ink, slice U3 of the UI slices (issue #21): every paragraph changed today, in whichever
// session, measured against the draft as it stood at the start of the day (Time-Lapse's snapshots).
// Dates are passed in; the day is the local one.
var test = require('node:test');
var assert = require('node:assert/strict');
var Ink = require('../src/todays-ink.js');

var NOON = new Date(2026, 11, 13, 12, 0, 0).getTime();
var MIDNIGHT = new Date(2026, 11, 13, 0, 0, 0).getTime();
var YESTERDAY = new Date(2026, 11, 12, 18, 0, 0).getTime();

function block(id, text, extra) {
  return Object.assign({ id: id, type: 'p', ghosted: false, variants: [text], activeVariant: 0 }, extra || {});
}

function snap(label, timestamp, blocks) {
  return { id: label + timestamp, label: label, timestamp: timestamp, words: 0, blocksJson: JSON.stringify(blocks) };
}

var BEFORE = [block('a', 'The boats came in late.'), block('b', 'Nobody waited.'), block('c', 'Gulls.')];

test('the day starts at local midnight', function () {
  assert.equal(Ink.dayStart(NOON), MIDNIGHT);
  assert.equal(Ink.dayStart(MIDNIGHT), MIDNIGHT);
  assert.equal(Ink.dayStart(MIDNIGHT - 1), new Date(2026, 11, 12).getTime());
});

test('the start of today is the last snapshot before midnight', function () {
  var snaps = [snap('Edit', YESTERDAY - 1000, []), snap('Edit', YESTERDAY, BEFORE), snap('Current milestone', NOON - 5, [])];
  assert.equal(Ink.baseline(snaps, MIDNIGHT), snaps[1]);
});

test("today's Start of day snapshot wins over the last one before midnight", function () {
  var snaps = [snap('Edit', YESTERDAY, []), snap('Current milestone', MIDNIGHT + 5, []), snap(Ink.START_LABEL, MIDNIGHT + 10, BEFORE)];
  assert.equal(Ink.baseline(snaps, MIDNIGHT), snaps[2]);
});

test("an older day's Start of day snapshot is only a snapshot before midnight", function () {
  var snaps = [snap(Ink.START_LABEL, YESTERDAY - 5000, []), snap('Edit', YESTERDAY, BEFORE)];
  assert.equal(Ink.baseline(snaps, MIDNIGHT), snaps[1]);
});

test('with no snapshot before today and no Start of day, there is no start of today', function () {
  assert.equal(Ink.baseline([], MIDNIGHT), null);
  assert.equal(Ink.baseline(undefined, MIDNIGHT), null);
  assert.equal(Ink.baseline([snap('Edit', NOON, BEFORE)], MIDNIGHT), null);
});

test('a Start of day snapshot is needed until today has one', function () {
  assert.equal(Ink.needsStartOfDay([], MIDNIGHT), true);
  assert.equal(Ink.needsStartOfDay(undefined, MIDNIGHT), true);
  assert.equal(Ink.needsStartOfDay([snap(Ink.START_LABEL, YESTERDAY, [])], MIDNIGHT), true);
  assert.equal(Ink.needsStartOfDay([snap('Current milestone', NOON, [])], MIDNIGHT), true);
  assert.equal(Ink.needsStartOfDay([snap(Ink.START_LABEL, MIDNIGHT + 1, [])], MIDNIGHT), false);
});

test('a paragraph that is new or whose text differs is changed; the same text is not', function () {
  var now = [
    block('a', 'The boats came in late.'),
    block('b', 'Nobody waited on the quay.'),
    block('n', 'A new line.'),
    block('c', 'Gulls.', { ghosted: true })
  ];
  assert.deepEqual(Ink.changedBlocks(now, BEFORE), { b: true, n: true });
});

test('the text compared is the shown alternative', function () {
  var before = [block('a', 'One', { variants: ['One', 'Two'], activeVariant: 0 })];
  assert.deepEqual(Ink.changedBlocks([block('a', 'One', { variants: ['One', 'Two'], activeVariant: 1 })], before), { a: true });
  assert.deepEqual(Ink.changedBlocks([block('a', 'One', { variants: ['One', 'Three'], activeVariant: 0 })], before), {});
  assert.deepEqual(Ink.changedBlocks([{ id: 'a' }], [{ id: 'a', variants: [] }]), {});
});

test("today's ink against the start of the day, whichever session wrote it", function () {
  var now = [block('a', 'The boats came in late.'), block('b', 'Nobody waited on the quay.'), block('c', 'Gulls.')];
  var ink = Ink.todaysInk({
    blocks: now,
    snapshots: [snap('Edit', YESTERDAY, BEFORE)],
    sessionTouched: { a: true },
    now: NOON
  });
  assert.deepEqual(ink, { b: true });
});

test('a draft created today is all today’s ink', function () {
  var now = [block('a', 'x'), block('b', 'y')];
  var ink = Ink.todaysInk({ blocks: now, createdAt: MIDNIGHT + 60000, snapshots: [snap('Edit', YESTERDAY, now)], sessionTouched: {}, now: NOON });
  assert.deepEqual(ink, { a: true, b: true });
});

test('an older draft with no start of today falls back to the paragraphs touched in this session', function () {
  var now = [block('a', 'x'), block('b', 'y')];
  var touched = { b: true };
  var ink = Ink.todaysInk({ blocks: now, createdAt: YESTERDAY, snapshots: [], sessionTouched: touched, now: NOON });
  assert.deepEqual(ink, { b: true });
  assert.notEqual(ink, touched, 'a copy, not the session’s own map');
  assert.deepEqual(Ink.todaysInk({ blocks: now, now: NOON }), {});
});

test('an unreadable snapshot falls back to the session too', function () {
  var broken = { id: 'x', label: 'Edit', timestamp: YESTERDAY, blocksJson: '{not json' };
  var ink = Ink.todaysInk({ blocks: [block('a', 'x')], snapshots: [broken], sessionTouched: { a: true }, now: NOON });
  assert.deepEqual(ink, { a: true });
  var notList = { id: 'y', label: 'Edit', timestamp: YESTERDAY, blocksJson: '{}' };
  assert.deepEqual(Ink.todaysInk({ blocks: [block('a', 'x')], snapshots: [notList], sessionTouched: {}, now: NOON }), {});
});

test('the same snapshot is read once, and a new one is read afresh', function () {
  var first = snap('Edit', YESTERDAY, BEFORE);
  var input = { blocks: BEFORE, snapshots: [first], now: NOON };
  assert.deepEqual(Ink.todaysInk(input), {});
  assert.deepEqual(Ink.todaysInk(input), {});
  var second = snap('Edit', YESTERDAY + 1, [block('a', 'Other')]);
  assert.deepEqual(Ink.todaysInk({ blocks: BEFORE, snapshots: [first, second], now: NOON }), { a: true, b: true, c: true });
});

test('runs join neighbouring paragraphs into one bar', function () {
  assert.deepEqual(Ink.runs([false, true, true, true, false, true]), [
    null,
    { start: true, mid: false, end: false },
    { start: false, mid: true, end: false },
    { start: false, mid: false, end: true },
    null,
    { start: true, mid: false, end: true }
  ]);
  assert.deepEqual(Ink.runs([]), []);
});
