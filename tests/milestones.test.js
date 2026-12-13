'use strict';

// Milestones and the weekly recap (slice K4 of the Keep writing stream, issue #26): quiet marks for
// the first 1,000 words in a draft and for 7, 30 and 100-day chains; and, on the first open of a
// week, one recap of the week before: words, days, the longest sprint and the most-worked draft.
var test = require('node:test');
var assert = require('node:assert/strict');
var Milestones = require('../src/milestones.js');
var Chain = require('../src/writing-chain.js');

// December 2026: Monday 7, Monday 14 and Monday 21.
function at(month, day, hour) {
  return new Date(2026, month - 1, day, hour === undefined ? 15 : hour);
}

function key(month, day) {
  return '2026-' + (month < 10 ? '0' : '') + month + '-' + (day < 10 ? '0' : '') + day;
}

function day(words, drafts, extra) {
  return Object.assign({ words: words, drafts: drafts || {} }, extra || {});
}

var EVERY_DAY = { restDays: [], freezes: 0, by: 'day', weekDays: 5 };

function titleOf(id) {
  return { a: 'Harbour', b: 'Gulls' }[id];
}

test('the first 1,000 words in a draft: marked on the day the draft\'s words, added up, reach 1,000', function () {
  var log = { days: {}, celebrated: '' };
  log.days[key(12, 1)] = day(600, { a: 600, b: 100 });
  log.days[key(12, 3)] = day(500, { a: 400, b: 100 });
  log.days[key(12, 4)] = day(900, { a: 50, b: 850 });
  var marks = Milestones.marks(log, Chain.history(log, EVERY_DAY, at(12, 4)));
  assert.deepEqual(marks[key(12, 3)], [{ kind: 'draft', docId: 'a' }]);
  assert.deepEqual(marks[key(12, 4)], [{ kind: 'draft', docId: 'b' }], 'once a draft is past 1,000 it is not marked again');
  assert.equal(marks[key(12, 1)], undefined);
});

test('7, 30 and 100-day chains are marked on the day they are reached, each time', function () {
  var log = { days: {}, celebrated: '' };
  for (var d = 1; d <= 31; d += 1) {
    if (d !== 9) log.days[key(12, d)] = day(10);
  }
  var marks = Milestones.marks(log, Chain.history(log, EVERY_DAY, at(12, 31)));
  assert.deepEqual(marks[key(12, 7)], [{ kind: 'chain', length: 7, unit: 'day' }]);
  assert.deepEqual(marks[key(12, 16)], [{ kind: 'chain', length: 7, unit: 'day' }], 'a new chain after a break reaches 7 again');
  assert.equal(marks[key(12, 30)], undefined, 'the second chain is 22 days long on the 31st');
  assert.deepEqual(Milestones.CHAINS, [7, 30, 100]);
});

test('counted by week, a chain of 7 weeks is marked in weeks', function () {
  var log = { days: {}, celebrated: '' };
  for (var w = 0; w < 7; w += 1) log.days[Milestones.keyOf(new Date(2026, 9, 26 + w * 7, 12))] = day(10);
  var opts = { restDays: [], freezes: 0, by: 'week', weekDays: 1 };
  var marks = Milestones.marks(log, Chain.history(log, opts, at(12, 7)));
  assert.deepEqual(marks[key(12, 7)], [{ kind: 'chain', length: 7, unit: 'week' }]);
});

test('a day\'s marks in words, for a screen reader and a tooltip', function () {
  var text = Milestones.describeMarks([{ kind: 'chain', length: 30, unit: 'day' }, { kind: 'draft', docId: 'a' }], titleOf);
  assert.equal(text, 'Milestone: a 30-day chain. Milestone: the first 1,000 words in “Harbour”.');
  assert.equal(Milestones.describeMarks([{ kind: 'draft', docId: 'gone' }], titleOf), 'Milestone: the first 1,000 words in a draft.');
  assert.equal(Milestones.describeMarks([{ kind: 'chain', length: 7, unit: 'week' }], titleOf), 'Milestone: a 7-week chain.');
  assert.equal(Milestones.describeMarks(undefined, titleOf), '');
});

test('last week runs Monday to Sunday before the week of today', function () {
  assert.deepEqual(Milestones.lastWeek(at(12, 16)), { from: key(12, 7), to: key(12, 13) });
  assert.deepEqual(Milestones.lastWeek(at(12, 14, 0)), { from: key(12, 7), to: key(12, 13) }, 'Monday just after midnight');
  assert.deepEqual(Milestones.lastWeek(at(12, 13, 23)), { from: key(11, 30), to: key(12, 6) }, 'Sunday is the end of its own week');
  assert.deepEqual(Milestones.lastWeek(new Date(2027, 0, 6, 12)), { from: key(12, 28), to: '2027-01-03' });
});

test('the recap is due on the first open of a week, until it has been shown that week', function () {
  assert.equal(Milestones.recapDue({ days: {}, celebrated: '' }, at(12, 16)), true, 'never shown');
  assert.equal(Milestones.recapDue({ days: {}, celebrated: '', recapShown: key(12, 13) }, at(12, 16)), true, 'shown last week');
  assert.equal(Milestones.recapDue({ days: {}, celebrated: '', recapShown: key(12, 14) }, at(12, 16)), false, 'shown this Monday');
  assert.equal(Milestones.recapDue({ days: {}, celebrated: '', recapShown: key(12, 16) }, at(12, 16)), false);
});

test('the recap of last week: words, days written, the longest sprint and the most-worked draft', function () {
  var log = { days: {}, celebrated: '' };
  log.days[key(12, 6)] = day(5000, { b: 5000 }); // the week before: not counted
  log.days[key(12, 7)] = day(400, { a: 300, b: 100 }, { sprints: [{ minutes: 25, words: 300, endedAt: 1 }] });
  log.days[key(12, 9)] = day(0, {}, { sprints: [{ minutes: 15, words: 0, endedAt: 2 }] });
  log.days[key(12, 12)] = day(450, { b: 450 }, { sprints: [{ minutes: 45, words: 200, endedAt: 3 }, { minutes: 45, words: 420, endedAt: 4 }] });
  log.days[key(12, 14)] = day(9000, { a: 9000 }); // this week: not counted
  var recap = Milestones.recap(log, at(12, 16));
  assert.deepEqual(recap, {
    from: key(12, 7),
    to: key(12, 13),
    words: 850,
    days: 2,
    sprint: { minutes: 45, words: 420 },
    draft: { docId: 'b', words: 550 }
  });
});

test('a draft tie goes to the one worked on first; no sprints, no longest sprint', function () {
  var log = { days: {}, celebrated: '' };
  log.days[key(12, 8)] = day(200, { a: 100, b: 100 });
  var recap = Milestones.recap(log, at(12, 14));
  assert.equal(recap.sprint, null);
  assert.deepEqual(recap.draft, { docId: 'a', words: 100 });
});

test('a week with no writing and no sprints has no recap', function () {
  var log = { days: {}, celebrated: '' };
  log.days[key(12, 2)] = day(300, { a: 300 });
  log.days[key(12, 10)] = day(0, {});
  assert.equal(Milestones.recap(log, at(12, 16)), null);
  assert.equal(Milestones.recap({ days: {}, celebrated: '' }, at(12, 16)), null);
});

test('the recap in words: its week, then a line for each part it has', function () {
  var recap = { from: key(12, 7), to: key(12, 13), words: 1850, days: 1, sprint: { minutes: 45, words: 420 }, draft: { docId: 'a', words: 1200 } };
  assert.equal(Milestones.weekTitle(recap), '7 to 13 December');
  assert.equal(Milestones.weekTitle({ from: key(11, 30), to: key(12, 6) }), '30 November to 6 December');
  assert.equal(Milestones.weekTitle({ from: key(12, 28), to: '2027-01-03' }), '28 December to 3 January');
  assert.deepEqual(Milestones.recapLines(recap, titleOf), [
    '1,850 words written',
    'Wrote on 1 day',
    'Longest sprint: 45 minutes, 420 words',
    'Most worked on: “Harbour”, 1,200 words'
  ]);
  var plain = { from: key(12, 7), to: key(12, 13), words: 0, days: 0, sprint: { minutes: 1, words: 1 }, draft: { docId: 'gone', words: 5 } };
  assert.deepEqual(Milestones.recapLines(plain, titleOf), [
    '0 words written',
    'Wrote on 0 days',
    'Longest sprint: 1 minute, 1 word',
    'Most worked on: a draft no longer here, 5 words'
  ]);
  assert.deepEqual(Milestones.recapLines({ words: 3, days: 2, sprint: null, draft: null }, titleOf), ['3 words written', 'Wrote on 2 days']);
});

test('numbers are grouped in thousands', function () {
  assert.equal(Milestones.grouped(0), '0');
  assert.equal(Milestones.grouped(999), '999');
  assert.equal(Milestones.grouped(1000), '1,000');
  assert.equal(Milestones.grouped(1234567), '1,234,567');
});
