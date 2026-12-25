'use strict';

// The writing log (slice K1 of the Keep writing stream, issue #26): words written per day and per
// draft, by the author's local date, kept on the device. "Words written" is the words added in an
// edit, not the draft's length: a paste counts, a cut never takes words back off the day.
var test = require('node:test');
var assert = require('node:assert/strict');
var Log = require('../src/writing-log.js');

// Local times: new Date(y, m, d, h, min) is in the time zone the tests run in, as the app's are.
function at(day, hour, minute) {
  return new Date(2026, 11, day, hour, minute || 0);
}

test('a day is named by its local date, whatever the time of day', function () {
  assert.equal(Log.dayKey(at(13, 0, 0)), '2026-12-13');
  assert.equal(Log.dayKey(at(13, 23, 59)), '2026-12-13');
  assert.equal(Log.dayKey(new Date(2026, 0, 5, 12)), '2026-01-05');
});

test('words added: typing counts the new words', function () {
  assert.equal(Log.wordsAdded('The boats came home.', 'The boats came home at dusk.'), 2);
});

test('words added: a paste counts every word pasted', function () {
  var pasted = 'one two three four five six seven eight nine ten';
  assert.equal(Log.wordsAdded('Start.', 'Start. ' + pasted), 10);
});

test('words added: deleting words adds nothing and takes nothing away', function () {
  assert.equal(Log.wordsAdded('The boats came home at dusk.', 'The boats came.'), 0);
  assert.equal(Log.wordsAdded('a b c d e', ''), 0);
});

test('words added: replacing a word counts the new word', function () {
  assert.equal(Log.wordsAdded('The boats came home.', 'The boats came back.'), 1);
});

test('words added: moving text or changing its case or markup adds nothing', function () {
  assert.equal(Log.wordsAdded('First line.\n\nSecond line.', 'Second line.\n\nFirst line.'), 0);
  assert.equal(Log.wordsAdded('the boats', 'The **boats**'), 0);
});

test('words added: a repeated word counts each time it is added', function () {
  assert.equal(Log.wordsAdded('very', 'very very very'), 2);
});

test('words added: hyphenated words and apostrophes are one word, as the word count has them', function () {
  assert.equal(Log.wordsAdded('', "the well-known author's"), 3);
});

test('words added: nothing before (a draft just opened) counts nothing', function () {
  assert.equal(Log.wordsAdded(null, 'A whole file opened from disk.'), 0);
  assert.equal(Log.wordsAdded(undefined, 'x'), 0);
});

test('an empty log has no words on any day', function () {
  var log = Log.empty();
  assert.deepEqual(log, { days: {}, celebrated: '' });
  assert.equal(Log.wordsOn(log, at(13, 9)), 0);
});

test('recording adds to the day and to the draft, and leaves the log it was given', function () {
  var log = Log.empty();
  var next = Log.record(log, 'doc-1', 12, at(13, 9));
  next = Log.record(next, 'doc-2', 5, at(13, 10));
  next = Log.record(next, 'doc-1', 3, at(13, 11));
  assert.equal(Log.wordsOn(next, at(13, 22)), 20);
  assert.deepEqual(next.days['2026-12-13'], { words: 20, drafts: { 'doc-1': 15, 'doc-2': 5 } });
  assert.deepEqual(log, Log.empty(), 'the log given is unchanged');
});

test('recording nothing returns the same log', function () {
  var log = Log.record(Log.empty(), 'doc-1', 4, at(13, 9));
  assert.equal(Log.record(log, 'doc-1', 0, at(13, 10)), log);
  assert.equal(Log.record(log, 'doc-1', -3, at(13, 10)), log);
  assert.equal(Log.record(log, 'doc-1', NaN, at(13, 10)), log);
});

test('at midnight the words go to the new day', function () {
  var log = Log.record(Log.empty(), 'doc-1', 30, at(13, 23, 59));
  log = Log.record(log, 'doc-1', 8, at(14, 0, 1));
  assert.equal(Log.wordsOn(log, at(13, 12)), 30);
  assert.equal(Log.wordsOn(log, at(14, 12)), 8);
});

test('a day with no writing has no entry and no words', function () {
  var log = Log.record(Log.empty(), 'doc-1', 30, at(12, 10));
  log = Log.record(log, 'doc-1', 10, at(14, 10));
  assert.equal(Log.wordsOn(log, at(13, 10)), 0);
  assert.deepEqual(Object.keys(log.days).sort(), ['2026-12-12', '2026-12-14']);
});

test('the log survives a reload: what is stored reads back the same', function () {
  var log = Log.record(Log.empty(), 'doc-1', 30, at(13, 10));
  log = Log.celebrate(log, at(13, 10));
  assert.deepEqual(Log.parse(Log.serialize(log)), log);
});

test('a stored log that is missing, broken or the wrong shape reads as empty, keeping what is sound', function () {
  assert.deepEqual(Log.parse(null), Log.empty());
  assert.deepEqual(Log.parse(''), Log.empty());
  assert.deepEqual(Log.parse('{not json'), Log.empty());
  assert.deepEqual(Log.parse('[]'), Log.empty());
  assert.deepEqual(Log.parse('{"days":"x","celebrated":4}'), Log.empty());
  var mixed = JSON.stringify({
    days: {
      '2026-12-13': { words: 7, drafts: { a: 7, b: 'x' } },
      '2026-12-14': { words: 'many' },
      'not-a-day': { words: 3 },
      '2026-12-15': null
    },
    celebrated: '2026-12-13'
  });
  assert.deepEqual(Log.parse(mixed), {
    days: { '2026-12-13': { words: 7, drafts: { a: 7 } }, '2026-12-14': { words: 0, drafts: {} } },
    celebrated: '2026-12-13'
  });
});

test('a goal is a whole number of words, or none', function () {
  assert.equal(Log.normalizeGoal(500), 500);
  assert.equal(Log.normalizeGoal('750'), 750);
  assert.equal(Log.normalizeGoal(499.6), 500);
  assert.equal(Log.normalizeGoal(''), 0);
  assert.equal(Log.normalizeGoal('lots'), 0);
  assert.equal(Log.normalizeGoal(-20), 0);
  assert.equal(Log.normalizeGoal(undefined), 0);
  assert.equal(Log.normalizeGoal(1e9), Log.MAX_GOAL);
});

test('progress is the share of the goal written, at most the whole bar', function () {
  assert.equal(Log.progress(0, 500), 0);
  assert.equal(Log.progress(250, 500), 0.5);
  assert.equal(Log.progress(900, 500), 1);
  assert.equal(Log.progress(100, 0), 0, 'no goal, no bar');
});

test('the goal is celebrated once a day, when it is reached', function () {
  var log = Log.record(Log.empty(), 'doc-1', 499, at(13, 10));
  assert.equal(Log.reached(log, 500, at(13, 10)), false);
  log = Log.record(log, 'doc-1', 1, at(13, 11));
  assert.equal(Log.reached(log, 500, at(13, 11)), true);
  assert.equal(Log.dueCelebration(log, 500, at(13, 11)), true);
  log = Log.celebrate(log, at(13, 11));
  assert.equal(Log.dueCelebration(log, 500, at(13, 12)), false, 'not twice on one day');
  log = Log.record(log, 'doc-1', 600, at(14, 9));
  assert.equal(Log.dueCelebration(log, 500, at(14, 9)), true, 'again the next day');
  assert.equal(Log.dueCelebration(log, 0, at(14, 9)), false, 'never without a goal');
});

test('confetti: a shower of pieces across the page, each with its own fall, from the random source given', function () {
  var calls = 0;
  var random = function () { calls += 1; return 0.5; };
  var pieces = Log.confettiPieces(40, random);
  assert.equal(pieces.length, 40);
  assert.ok(calls > 0);
  pieces.forEach(function (p, i) {
    assert.ok(p.left >= 0 && p.left <= 100, 'across the page');
    assert.ok(p.delay >= 0 && p.delay <= Log.CONFETTI_MS, 'starts within the shower');
    assert.ok(p.delay + p.duration <= Log.CONFETTI_MS, 'and has landed when it ends');
    assert.ok(p.tone >= 0 && p.tone < Log.CONFETTI_TONES);
    assert.equal(typeof p.drift, 'number');
    assert.equal(typeof p.spin, 'number');
    assert.equal(p.tone, i % Log.CONFETTI_TONES, 'the theme\'s tones in turn');
  });
  var edges = Log.confettiPieces(2, function () { return 0; }).concat(Log.confettiPieces(2, function () { return 0.999; }));
  edges.forEach(function (p) {
    assert.ok(p.left >= 0 && p.left <= 100);
    assert.ok(p.delay + p.duration <= Log.CONFETTI_MS);
  });
});

// Slice K2: "a goal day" is judged against the goal as it was that day, so the day's goal is stored
// in its entry when words are recorded (the owner's decision on storing the log, issue #26).
test('recording with a goal keeps the day\'s goal in its entry, the last goal set that day', function () {
  var log = Log.record(Log.empty(), 'doc-1', 12, at(13, 9), 500);
  assert.deepEqual(log.days['2026-12-13'], { words: 12, drafts: { 'doc-1': 12 }, goal: 500 });
  log = Log.record(log, 'doc-1', 3, at(13, 10), 300);
  assert.equal(log.days['2026-12-13'].goal, 300, 'the goal when the day\'s last words were written');
  log = Log.record(log, 'doc-1', 3, at(14, 10), 0);
  assert.equal(log.days['2026-12-14'].goal, 0, 'no goal that day is kept as 0');
  log = Log.record(log, 'doc-1', 3, at(14, 11));
  assert.equal(log.days['2026-12-14'].goal, 0, 'recorded without a goal, the day keeps the one it has');
  assert.equal(Log.goalOn(log, at(13, 12)), 300);
  assert.equal(Log.goalOn(log, at(15, 12)), undefined, 'a day with no entry has no goal');
});

test('the day\'s goal survives a reload; a broken one is dropped and a day logged before K2 has none', function () {
  var log = Log.record(Log.empty(), 'doc-1', 30, at(13, 10), 750);
  assert.deepEqual(Log.parse(Log.serialize(log)), log);
  var stored = JSON.stringify({
    days: {
      '2026-12-10': { words: 7, drafts: {} },
      '2026-12-11': { words: 7, drafts: {}, goal: 'lots' },
      '2026-12-12': { words: 7, drafts: {}, goal: -5 },
      '2026-12-13': { words: 7, drafts: {}, goal: 0 }
    }
  });
  var read = Log.parse(stored);
  assert.equal('goal' in read.days['2026-12-10'], false);
  assert.equal('goal' in read.days['2026-12-11'], false);
  assert.equal(read.days['2026-12-12'].goal, 0);
  assert.equal(read.days['2026-12-13'].goal, 0);
});

test('days logged before K2 take the goal of the moment they are first shown, once', function () {
  var stored = JSON.stringify({
    days: { '2026-12-10': { words: 700, drafts: {} }, '2026-12-11': { words: 90, drafts: {}, goal: 100 } },
    celebrated: '2026-12-11'
  });
  var log = Log.parse(stored);
  var stamped = Log.stampGoals(log, 500);
  assert.equal(stamped.days['2026-12-10'].goal, 500);
  assert.equal(stamped.days['2026-12-11'].goal, 100, 'a day that has its goal keeps it');
  assert.equal(stamped.celebrated, '2026-12-11');
  assert.equal(log.days['2026-12-10'].goal, undefined, 'the log given is unchanged');
  assert.equal(Log.stampGoals(stamped, 900), stamped, 'nothing left to stamp returns the same log');
});

// Slice K3: sprints logged to the day.

test('a sprint is added to the day it ended on, after any before it, keeping the day\'s words', function () {
  var log = Log.record(Log.empty(), 'doc-1', 40, at(13, 9), 500);
  var first = { minutes: 25, words: 40, endedAt: at(13, 9, 25).getTime() };
  var withSprint = Log.addSprint(log, first);
  assert.deepEqual(withSprint.days['2026-12-13'], { words: 40, drafts: { 'doc-1': 40 }, goal: 500, sprints: [first] });
  assert.equal(log.days['2026-12-13'].sprints, undefined, 'the log given is unchanged');
  var second = { minutes: 15, words: 0, endedAt: at(13, 11).getTime() };
  assert.deepEqual(Log.addSprint(withSprint, second).days['2026-12-13'].sprints, [first, second]);
  assert.equal(Log.addSprint(withSprint, null), withSprint, 'nothing to add returns the same log');
});

test('a sprint on a day with no writing makes an entry with no words', function () {
  var sprint = { minutes: 15, words: 0, endedAt: at(14, 8).getTime() };
  var log = Log.addSprint(Log.empty(), sprint);
  assert.deepEqual(log.days['2026-12-14'], { words: 0, drafts: {}, sprints: [sprint] });
  assert.equal(Log.wordsOn(log, at(14, 9)), 0);
});

test('words recorded after a sprint keep the day\'s sprints', function () {
  var sprint = { minutes: 25, words: 3, endedAt: at(13, 9).getTime() };
  var log = Log.record(Log.addSprint(Log.empty(), sprint), 'doc-1', 5, at(13, 10), 0);
  assert.deepEqual(log.days['2026-12-13'].sprints, [sprint]);
  assert.equal(log.days['2026-12-13'].words, 5);
  assert.deepEqual(Log.stampGoals(Log.addSprint(Log.empty(), sprint), 100).days['2026-12-13'].sprints, [sprint]);
});

test('sprints survive a reload; a broken sprint is dropped and the rest kept', function () {
  var good = { minutes: 25, words: 120, endedAt: at(13, 9).getTime() };
  var log = Log.addSprint(Log.empty(), good);
  assert.deepEqual(Log.parse(Log.serialize(log)), log);
  var stored = JSON.stringify({
    days: {
      '2026-12-13': {
        words: 7,
        drafts: {},
        sprints: [good, null, 'x', { minutes: 0, words: 1, endedAt: 1 }, { minutes: 91, words: 1, endedAt: 1 }, { minutes: 25, words: -1, endedAt: 1 },
          { minutes: 25, words: 2 }, { minutes: 120, words: 2, endedAt: 1 }, { minutes: 15.5, words: 2.5, endedAt: 1 }]
      },
      '2026-12-12': { words: 7, drafts: {}, sprints: 'lots' }
    }
  });
  var read = Log.parse(stored);
  assert.deepEqual(read.days['2026-12-13'].sprints, [good], 'only sound sprints are kept');
  assert.equal('sprints' in read.days['2026-12-12'], false, 'sprints that are not a list are none');
  assert.equal(read.days['2026-12-13'].words, 7);
});

// Slice K4: when the weekly recap was last shown, kept beside `celebrated`.

test('the recap is marked shown on a day, and every change to the log keeps that mark', function () {
  var shown = Log.recapShown(Log.empty(), at(14, 9));
  assert.deepEqual(shown, { days: {}, celebrated: '', recapShown: '2026-12-14' });
  var sprint = { minutes: 25, words: 3, endedAt: at(14, 10).getTime() };
  var log = Log.record(shown, 'doc-1', 5, at(14, 11), 500);
  assert.equal(log.recapShown, '2026-12-14', 'record keeps it');
  assert.equal(Log.addSprint(log, sprint).recapShown, '2026-12-14', 'addSprint keeps it');
  assert.equal(Log.celebrate(log, at(14, 12)).recapShown, '2026-12-14', 'celebrate keeps it');
  var unstamped = Log.recapShown(Log.parse(JSON.stringify({ days: { '2026-12-10': { words: 9, drafts: {} } } })), at(14, 9));
  assert.equal(Log.stampGoals(unstamped, 100).recapShown, '2026-12-14', 'stampGoals keeps it');
  assert.equal(Log.recapShown(log, at(14, 13)).days, log.days, 'marking it keeps the days');
  assert.equal(Log.celebrate(Log.empty(), at(14, 12)).recapShown, undefined, 'a log never shown a recap has no mark');
});

test('the recap\'s mark survives a reload; a broken one is dropped', function () {
  var log = Log.recapShown(Log.record(Log.empty(), 'doc-1', 5, at(14, 11), 0), at(14, 9));
  assert.deepEqual(Log.parse(Log.serialize(log)), log);
  assert.equal(Log.parse('{"days":{},"recapShown":"soon"}').recapShown, undefined);
  assert.equal(Log.parse('{"days":{},"recapShown":7}').recapShown, undefined);
});

test('a curly apostrophe is part of a word, as in the word count', function () {
  assert.equal(Log.wordsAdded('', 'I don\u2019t know'), 3);
});
