'use strict';

// Sprints and the keep-going nudge (slice K3 of the Keep writing stream, issue #26): a 15, 25 or
// 45-minute timer that ends in a one-line result, and the pause after which the page's edges dim.
var test = require('node:test');
var assert = require('node:assert/strict');
var Sprints = require('../src/sprints.js');

var MIN = 60 * 1000;
var T0 = new Date(2026, 11, 13, 9, 0).getTime();

test('a sprint is 15, 25, 45 or 90 minutes; anything else is 25', function () {
  assert.deepEqual(Sprints.LENGTHS, [15, 25, 45, 90]);
  assert.equal(Sprints.normalizeLength('90'), 90);
  assert.equal(Sprints.normalizeLength(15), 15);
  assert.equal(Sprints.normalizeLength('45'), 45);
  assert.equal(Sprints.normalizeLength(20), 25);
  assert.equal(Sprints.normalizeLength('soon'), 25);
  assert.equal(Sprints.normalizeLength(undefined), 25);
});

test('a 90-minute sprint runs 90 minutes, ends in the usual line and fits the log (T1, ADR 0072)', function () {
  var s = Sprints.addWords(Sprints.start(90, T0), 1200);
  assert.equal(s.endsAt, T0 + 90 * MIN);
  assert.equal(Sprints.over(s, T0 + 89 * MIN), false);
  assert.equal(Sprints.clock(Sprints.left(s, T0)), '90:00');
  var entry = Sprints.finish(s, T0 + 95 * MIN);
  assert.deepEqual(entry, { minutes: 90, words: 1200, endedAt: T0 + 90 * MIN });
  assert.equal(Sprints.result(entry, 90), '90-minute sprint: 1200 words.');
  var WritingLog = require('../src/writing-log.js');
  assert.ok(Math.max.apply(null, Sprints.LENGTHS) <= WritingLog.MAX_SPRINT_MINUTES, 'the log keeps the longest sprint there is');
  var kept = WritingLog.parse(WritingLog.serialize(WritingLog.addSprint(WritingLog.empty(), entry)));
  assert.deepEqual(Object.keys(kept.days).map(function (k) { return kept.days[k].sprints; }), [[entry]], 'and it survives a reload');
});

test('a sprint starts now and ends its length later, with no words yet', function () {
  var s = Sprints.start(15, T0);
  assert.deepEqual(s, { minutes: 15, startedAt: T0, endsAt: T0 + 15 * MIN, words: 0 });
  assert.equal(Sprints.start(7, T0).minutes, 25, 'an unknown length is 25');
});

test('words written during a sprint add to it; a sprint given nothing is the same sprint', function () {
  var s = Sprints.start(25, T0);
  var more = Sprints.addWords(s, 12);
  assert.equal(more.words, 12);
  assert.equal(s.words, 0, 'the sprint it was given is left alone');
  assert.equal(Sprints.addWords(more, 3).words, 15);
  assert.equal(Sprints.addWords(more, 0), more);
  assert.equal(Sprints.addWords(more, -4), more);
  assert.equal(Sprints.addWords(more, NaN), more);
});

test('time left, the share gone and whether it is over', function () {
  var s = Sprints.start(25, T0);
  assert.equal(Sprints.left(s, T0), 25 * MIN);
  assert.equal(Sprints.left(s, T0 + 10 * MIN), 15 * MIN);
  assert.equal(Sprints.left(s, T0 + 30 * MIN), 0, 'never below nothing');
  assert.equal(Sprints.share(s, T0), 0);
  assert.equal(Sprints.share(s, T0 + 5 * MIN), 0.2);
  assert.equal(Sprints.share(s, T0 + 40 * MIN), 1);
  assert.equal(Sprints.share(s, T0 - MIN), 0, 'a clock set back reads as the start');
  assert.equal(Sprints.over(s, T0 + 24 * MIN), false);
  assert.equal(Sprints.over(s, T0 + 25 * MIN), true);
});

test('the clock shows minutes and seconds left, rounding up to the second', function () {
  assert.equal(Sprints.clock(25 * MIN), '25:00');
  assert.equal(Sprints.clock(9 * MIN + 5 * 1000), '9:05');
  assert.equal(Sprints.clock(400), '0:01');
  assert.equal(Sprints.clock(0), '0:00');
  assert.equal(Sprints.clock(-50), '0:00');
});

test('time left in words, for a screen reader', function () {
  var s = Sprints.start(25, T0);
  assert.equal(Sprints.describeLeft(s, T0), '25 minutes left of a 25-minute sprint');
  assert.equal(Sprints.describeLeft(s, T0 + 24 * MIN + 10 * 1000), '1 minute left of a 25-minute sprint');
  assert.equal(Sprints.describeLeft(s, T0 + 24 * MIN + 40 * 1000), 'Less than a minute left of a 25-minute sprint');
});

test('a sprint run to its end is logged at its length, with its words and when it ended', function () {
  var s = Sprints.addWords(Sprints.start(25, T0), 412);
  assert.deepEqual(Sprints.finish(s, T0 + 25 * MIN + 900), { minutes: 25, words: 412, endedAt: T0 + 25 * MIN });
});

test('a sprint stopped early is logged at the whole minutes it ran; under a minute is not logged', function () {
  var s = Sprints.addWords(Sprints.start(25, T0), 200);
  assert.deepEqual(Sprints.finish(s, T0 + 12 * MIN + 40 * 1000), { minutes: 12, words: 200, endedAt: T0 + 12 * MIN + 40 * 1000 });
  assert.equal(Sprints.finish(s, T0 + 50 * 1000), null);
});

test('the one-line result', function () {
  assert.equal(Sprints.result({ minutes: 25, words: 412 }, 25), '25-minute sprint: 412 words.');
  assert.equal(Sprints.result({ minutes: 15, words: 1 }, 15), '15-minute sprint: 1 word.');
  assert.equal(Sprints.result({ minutes: 12, words: 0 }, 25), 'Sprint stopped after 12 of 25 minutes: 0 words.');
  assert.equal(Sprints.result({ minutes: 1, words: 30 }, 45), 'Sprint stopped after 1 of 45 minutes: 30 words.');
  assert.equal(Sprints.result(null, 25), 'Sprint stopped before a minute had passed: nothing logged.');
});

test('the nudge waits 30 seconds, a minute or two minutes; anything else is a minute', function () {
  assert.deepEqual(Sprints.NUDGE_PAUSES, [30, 60, 120]);
  assert.equal(Sprints.normalizePause(30), 30);
  assert.equal(Sprints.normalizePause('120'), 120);
  assert.equal(Sprints.normalizePause(5), 60);
  assert.equal(Sprints.normalizePause(null), 60);
});
