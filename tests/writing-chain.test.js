'use strict';

// The chain calendar (slice K2 of the Keep writing stream, issue #26): goal days and writing days
// from the writing log, rest days that don't break the chain, one or two freeze days a month, the
// chain counted by day or as "N days a week", and the month the calendar shows.
var test = require('node:test');
var assert = require('node:assert/strict');
var Chain = require('../src/writing-chain.js');

// December 2026: the 1st is a Tuesday, the 5th and 6th a weekend, the 13th a Sunday.
function at(month, day) {
  return new Date(2026, month - 1, day, 15);
}

function key(month, day) {
  return '2026-' + (month < 10 ? '0' : '') + month + '-' + (day < 10 ? '0' : '') + day;
}

/** A log with these December days: [day, words, goal]. */
function logOf(entries, month) {
  var days = {};
  entries.forEach(function (e) {
    days[key(month || 12, e[0])] = { words: e[1], drafts: {}, goal: e[2] };
  });
  return { days: days, celebrated: '' };
}

var BY_DAY = { restDays: [0, 6], freezes: 0, by: 'day', weekDays: 5 };

function opts(extra) {
  return Object.assign({}, BY_DAY, extra || {});
}

test('the settings: rest days Saturday and Sunday, one freeze a month, by day, five days a week, unless set', function () {
  assert.deepEqual(Chain.options({}), { restDays: [0, 6], freezes: 1, by: 'day', weekDays: 5 });
  assert.deepEqual(Chain.options({ chainRestDays: [5, 1, 1, 9, 'x', 3.5], chainFreezes: '2', chainBy: 'week', chainWeekDays: '3' }),
    { restDays: [1, 5], freezes: 2, by: 'week', weekDays: 3 });
  assert.deepEqual(Chain.options({ chainRestDays: [], chainFreezes: 7, chainBy: 'month', chainWeekDays: 12 }),
    { restDays: [], freezes: 2, by: 'day', weekDays: 7 });
  assert.deepEqual(Chain.options({ chainRestDays: 'weekends', chainFreezes: -1, chainWeekDays: 0 }),
    { restDays: [0, 6], freezes: 0, by: 'day', weekDays: 1 });
  assert.equal(Chain.options({ chainFreezes: 'many' }).freezes, 1);
  assert.equal(Chain.options({ chainWeekDays: 'often' }).weekDays, 5);
});

test('a day\'s mark: full for the goal met, light for any writing, none without', function () {
  assert.equal(Chain.mark({ words: 500, goal: 500 }), 'goal');
  assert.equal(Chain.mark({ words: 499, goal: 500 }), 'wrote');
  assert.equal(Chain.mark({ words: 12, goal: 0 }), 'wrote', 'no goal that day: a writing day');
  assert.equal(Chain.mark({ words: 0, goal: 500 }), '');
  assert.equal(Chain.mark(undefined), '');
  assert.equal(Chain.met({ words: 499, goal: 500 }), false, 'short of the goal does not keep the chain');
  assert.equal(Chain.met({ words: 12, goal: 0 }), true, 'without a goal, any writing keeps it');
  assert.equal(Chain.met({ words: 12 }), true);
  assert.equal(Chain.met(undefined), false);
});

test('an empty log has no chain', function () {
  var h = Chain.history({ days: {} }, opts(), at(12, 13));
  assert.equal(h.current, 0);
  assert.equal(h.longest, 0);
  assert.equal(h.unit, 'day');
  assert.deepEqual(h.days, {});
});

test('by day: goal days in a row make the chain; a missed weekday breaks it', function () {
  // Tue 1 to Fri 4 met; Mon 7 missed; Tue 8 and Wed 9 met; today Thu 10 not yet.
  var log = logOf([[1, 600, 500], [2, 500, 500], [3, 700, 500], [4, 510, 500], [8, 900, 500], [9, 500, 500], [10, 20, 500]]);
  var h = Chain.history(log, opts(), at(12, 10));
  assert.equal(h.longest, 4, 'Tuesday to Friday, the weekend resting');
  assert.equal(h.current, 2, 'today, not yet met, does not break it');
  assert.equal(h.days[key(12, 1)].mark, 'goal');
  assert.equal(h.days[key(12, 10)].mark, 'wrote');
  assert.equal(h.days[key(12, 5)].rest, true);
  assert.equal(h.days[key(12, 7)].rest, false);
  assert.equal(h.days[key(12, 7)].frozen, false);
});

test('by day: today counts once it is met', function () {
  var log = logOf([[9, 500, 500], [10, 500, 500]]);
  assert.equal(Chain.history(log, opts(), at(12, 10)).current, 2);
});

test('by day: rest days don\'t break the chain, and a rest day written on counts', function () {
  var log = logOf([[4, 500, 500], [6, 500, 500], [7, 500, 500]]);
  var h = Chain.history(log, opts(), at(12, 7));
  assert.equal(h.current, 3, 'Friday, Sunday and Monday; the Saturday rested');
  var noRest = Chain.history(log, opts({ restDays: [] }), at(12, 7));
  assert.equal(noRest.current, 2, 'with no rest days, the empty Saturday breaks it');
  assert.equal(noRest.days[key(12, 5)].rest, false);
});

test('by day: a day short of its goal breaks the chain like a missed one', function () {
  var log = logOf([[1, 500, 500], [2, 100, 500], [3, 500, 500]]);
  var h = Chain.history(log, opts(), at(12, 3));
  assert.equal(h.current, 1);
  assert.equal(h.longest, 1);
});

test('by day: each day is judged against its own goal', function () {
  var log = logOf([[1, 300, 300], [2, 600, 600], [3, 50, 0]]);
  assert.equal(Chain.history(log, opts(), at(12, 3)).current, 3);
});

test('by day: freeze days keep the chain through a missed day, up to the month\'s allowance', function () {
  // Tue 1, Wed 2 met; Thu 3 missed; Fri 4 met; Mon 7 missed; Tue 8 met; Wed 9 missed; Thu 10 met.
  var log = logOf([[1, 500, 500], [2, 500, 500], [4, 500, 500], [8, 500, 500], [10, 500, 500]]);
  var none = Chain.history(log, opts({ freezes: 0 }), at(12, 10));
  assert.equal(none.current, 1);
  var one = Chain.history(log, opts({ freezes: 1 }), at(12, 10));
  assert.equal(one.days[key(12, 3)].frozen, true);
  assert.equal(one.days[key(12, 7)].frozen, false, 'the month\'s one freeze is spent');
  assert.equal(one.current, 1);
  assert.equal(one.longest, 3, 'Tue, Wed and Fri, Thursday frozen');
  var two = Chain.history(log, opts({ freezes: 2 }), at(12, 10));
  assert.equal(two.days[key(12, 7)].frozen, true);
  assert.equal(two.days[key(12, 9)].frozen, false);
  assert.equal(two.longest, 4);
  assert.equal(two.current, 1);
});

test('by day: freezes start again each month, and none is spent before a chain begins', function () {
  var log = {
    days: {
      '2026-11-27': { words: 500, drafts: {}, goal: 500 }, // Friday
      '2026-11-30': { words: 0, drafts: {}, goal: 500 }, // Monday, missed: November's freeze
      '2026-12-02': { words: 500, drafts: {}, goal: 500 } // Wednesday; Tuesday 1 missed: December's
    }
  };
  var h = Chain.history(log, opts({ freezes: 1 }), at(12, 2));
  assert.equal(h.days['2026-11-30'].frozen, true);
  assert.equal(h.days[key(12, 1)].frozen, true);
  assert.equal(h.current, 2);
  var late = logOf([[3, 500, 500]]);
  var h2 = Chain.history(late, opts({ freezes: 2, restDays: [] }), at(12, 6));
  assert.equal(h2.days[key(12, 4)].frozen, true);
  assert.equal(h2.days[key(12, 5)].frozen, true);
  assert.equal(h2.current, 1, 'Friday and Saturday frozen; today not yet met');
  var before = logOf([[2, 10, 500], [3, 500, 500]]);
  var h3 = Chain.history(before, opts({ freezes: 1 }), at(12, 4));
  assert.equal(h3.days[key(12, 2)].frozen, false, 'no chain to keep on the first day');
});

test('by week: N days a week keep the chain, counted in weeks from Monday', function () {
  // Week of Mon 30 Nov: Tue 1, Wed 2, Thu 3 met (3 days). Week of Mon 7: Mon 7, Tue 8 met (2).
  // Week of Mon 14 (today Wed 16): Mon 14, Tue 15 met (2).
  var log = {
    days: {
      '2026-12-01': { words: 500, drafts: {}, goal: 500 },
      '2026-12-02': { words: 500, drafts: {}, goal: 500 },
      '2026-12-03': { words: 500, drafts: {}, goal: 500 },
      '2026-12-07': { words: 500, drafts: {}, goal: 500 },
      '2026-12-08': { words: 50, drafts: {}, goal: 0 },
      '2026-12-14': { words: 500, drafts: {}, goal: 500 },
      '2026-12-15': { words: 500, drafts: {}, goal: 500 }
    }
  };
  var three = Chain.history(log, opts({ by: 'week', weekDays: 3 }), at(12, 16));
  assert.equal(three.unit, 'week');
  assert.equal(three.longest, 1);
  assert.equal(three.current, 0, 'last week fell short; this week, not yet three, does not break it');
  var two = Chain.history(log, opts({ by: 'week', weekDays: 2 }), at(12, 16));
  assert.equal(two.current, 3, 'this week counts once it has its two days');
  assert.equal(two.longest, 3);
  assert.equal(two.days[key(12, 5)].rest, true, 'rest days are still shown');
  assert.equal(two.days[key(12, 4)].frozen, false, 'no freezes by week');
});

test('the month\'s grid: weeks from Monday, with the days around the month filled in', function () {
  var grid = Chain.monthGrid(2026, 11); // December 2026
  assert.equal(grid.length, 5);
  assert.deepEqual(grid[0][0], { key: '2026-11-30', day: 30, inMonth: false });
  assert.deepEqual(grid[0][1], { key: '2026-12-01', day: 1, inMonth: true });
  assert.deepEqual(grid[4][3], { key: '2026-12-31', day: 31, inMonth: true });
  assert.deepEqual(grid[4][6], { key: '2027-01-03', day: 3, inMonth: false });
  grid.forEach(function (week) { assert.equal(week.length, 7); });
  assert.equal(Chain.monthGrid(2027, 1).length, 4, 'February 2027 starts on a Monday and fills four weeks');
  assert.equal(Chain.monthGrid(2026, 7).length, 6, 'August 2026 starts on a Saturday');
});

test('the month\'s title, and moving between months', function () {
  assert.equal(Chain.monthTitle(2026, 11), 'December 2026');
  assert.deepEqual(Chain.shiftMonth(2026, 11, 1), { year: 2027, month: 0 });
  assert.deepEqual(Chain.shiftMonth(2026, 0, -1), { year: 2025, month: 11 });
  assert.deepEqual(Chain.shiftMonth(2026, 5, -2), { year: 2026, month: 3 });
});

test('the weekday names for the grid\'s heading, from Monday', function () {
  assert.deepEqual(Chain.WEEKDAYS.map(function (d) { return d.short; }), ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun']);
  assert.equal(Chain.WEEKDAYS[6].day, 0, 'Sunday is day 0, as Date has it');
});

test('a day described for a screen reader', function () {
  assert.equal(Chain.describe('2026-12-13', { words: 520, goal: 500 }, { rest: true }), 'Sunday 13 December: 520 words, goal of 500 met. Rest day.');
  assert.equal(Chain.describe('2026-12-14', { words: 1, goal: 500 }, {}), 'Monday 14 December: 1 word, goal of 500.');
  assert.equal(Chain.describe('2026-12-15', { words: 40, goal: 0 }, {}), 'Tuesday 15 December: 40 words.');
  assert.equal(Chain.describe('2026-12-16', undefined, { frozen: true }), 'Wednesday 16 December: no writing. Freeze day.');
  assert.equal(Chain.describe('2026-12-17', undefined, undefined), 'Thursday 17 December: no writing.');
});

test('the chain in words', function () {
  assert.equal(Chain.summary({ current: 1, longest: 9, unit: 'day' }), 'Current chain: 1 day · Longest: 9 days');
  assert.equal(Chain.summary({ current: 3, longest: 1, unit: 'week' }), 'Current chain: 3 weeks · Longest: 1 week');
});

// Slice K4: each day that adds to the chain keeps the chain's length that day, for milestones.

test('by day: a day that keeps the chain has the chain\'s length that day; others have none', function () {
  var log = logOf([[1, 500, 500], [2, 500, 500], [3, 10, 500], [4, 500, 500]]);
  var h = Chain.history(log, opts(), at(12, 4));
  assert.equal(h.days[key(12, 1)].chain, 1);
  assert.equal(h.days[key(12, 2)].chain, 2);
  assert.equal(h.days[key(12, 3)].chain, 0, 'a broken day has none');
  assert.equal(h.days[key(12, 4)].chain, 1, 'the chain starts again');
});

test('by week: the day a week reaches its N days has the chain\'s length in weeks', function () {
  var log = logOf([[1, 500, 500], [2, 500, 500], [3, 500, 500], [7, 500, 500], [8, 500, 500]]);
  var h = Chain.history(log, opts({ by: 'week', weekDays: 2 }), at(12, 9));
  assert.equal(h.days[key(12, 1)].chain, 0);
  assert.equal(h.days[key(12, 2)].chain, 1, 'the first week counts on its second day');
  assert.equal(h.days[key(12, 3)].chain, 0, 'a day after the week counted adds nothing');
  assert.equal(h.days[key(12, 8)].chain, 2);
});
