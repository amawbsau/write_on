'use strict';

// Calendar days and "when, in words" (src/days.js): the local-day key, day arithmetic, the month
// tables and the four wordings the app has for a moment (stream #187, days). The wordings are
// today's, kept exactly; unifying them is a design slice of its own.
var test = require('node:test');
var assert = require('node:assert/strict');
var Days = require('../src/days.js');

function local(y, m, d, h, min) {
  return new Date(y, m - 1, d, h || 0, min || 0);
}

test('dayKey is the local date as YYYY-MM-DD, padded', function () {
  assert.equal(Days.dayKey(local(2026, 3, 5, 0, 1)), '2026-03-05');
  assert.equal(Days.dayKey(local(2026, 12, 31, 23, 59)), '2026-12-31');
});

test('dateOf reads a day key at noon, so a clock change never moves it', function () {
  var d = Days.dateOf('2026-03-29');
  assert.equal(d.getHours(), 12);
  assert.equal(Days.dayKey(d), '2026-03-29');
});

test('addDays moves by calendar days across a month and a year, keeping noon', function () {
  assert.equal(Days.dayKey(Days.addDays(local(2026, 12, 30), 3)), '2027-01-02');
  assert.equal(Days.dayKey(Days.addDays(local(2026, 3, 1), -1)), '2026-02-28');
  assert.equal(Days.addDays(local(2026, 6, 1, 3), 0).getHours(), 12);
});

test('monday is the Monday of the week a date is in; a Sunday belongs to the week before it', function () {
  assert.equal(Days.dayKey(Days.monday(local(2026, 12, 20))), '2026-12-14'); // Sunday
  assert.equal(Days.dayKey(Days.monday(local(2026, 12, 14))), '2026-12-14'); // Monday
  assert.equal(Days.dayKey(Days.monday(local(2026, 12, 17))), '2026-12-14'); // Thursday
});

test('the month tables are the app’s own wording, not the platform’s', function () {
  assert.equal(Days.MONTHS.length, 12);
  assert.equal(Days.MONTHS[8], 'September');
  assert.equal(Days.MONTHS_SHORT[8], 'Sep');
  assert.deepEqual(Days.MONTHS_SHORT, Days.MONTHS.map(function (m) { return m.slice(0, 3); }));
});

test('clock is the local time as HH:MM', function () {
  assert.equal(Days.clock(local(2026, 1, 1, 9, 5)), '09:05');
  assert.equal(Days.clock(local(2026, 1, 1, 21, 20)), '21:20');
});

test('sameDay compares the local calendar day, not the hour', function () {
  assert.equal(Days.sameDay(local(2026, 5, 1, 0, 1), local(2026, 5, 1, 23, 59)), true);
  assert.equal(Days.sameDay(local(2026, 5, 1, 23, 59), local(2026, 5, 2, 0, 1)), false);
  assert.equal(Days.sameDay(local(2025, 5, 1), local(2026, 5, 1)), false);
});

test('dateLabel is "5 Dec", or "5 Dec 2026" with the year', function () {
  assert.equal(Days.dateLabel(local(2026, 12, 5)), '5 Dec');
  assert.equal(Days.dateLabel(local(2026, 12, 5), true), '5 Dec 2026');
  assert.equal(Days.dateLabel(local(2026, 9, 12), true), '12 Sep 2026');
});

var NOW = local(2026, 12, 20, 12, 0).getTime();
var MIN = 60000;
var HOUR = 60 * MIN;
var DAY = 24 * HOUR;

test('when "ago" says a draft’s edit as a person would, a week or more back its date', function () {
  function ago(gap) { return Days.when(NOW - gap, NOW, 'ago'); }
  assert.equal(ago(30 * 1000), 'just now');
  assert.equal(ago(5 * MIN), '5 min ago');
  assert.equal(ago(3 * HOUR), '3 h ago');
  assert.equal(ago(DAY + HOUR), 'yesterday');
  assert.equal(ago(3 * DAY), '3 days ago');
  assert.equal(ago(10 * DAY), Days.dayKey(new Date(NOW - 10 * DAY)));
});

test('when "plain" says the saved time in plain words, naming the day once it is not today', function () {
  function plain(at) { return Days.when(at, NOW, 'plain'); }
  assert.equal(plain(NOW - 10 * 1000), 'just now');
  assert.equal(plain(NOW - MIN), '1 minute ago');
  assert.equal(plain(NOW - 5 * MIN), '5 minutes ago');
  assert.equal(plain(local(2026, 12, 20, 9, 5).getTime()), 'at 09:05');
  assert.equal(plain(local(2026, 12, 12, 21, 20).getTime()), 'on 12 Dec at 21:20');
});

test('when "snapshot" says today or the date, then the time', function () {
  assert.equal(Days.when(local(2026, 12, 20, 9, 5).getTime(), NOW, 'snapshot'), 'today 09:05');
  assert.equal(Days.when(local(2026, 12, 5, 18, 30).getTime(), NOW, 'snapshot'), '5 Dec 18:30');
});

test('when "day" says Today, Yesterday or the full date', function () {
  assert.equal(Days.when(local(2026, 12, 20, 1).getTime(), NOW, 'day'), 'Today');
  assert.equal(Days.when(local(2026, 12, 19, 23).getTime(), NOW, 'day'), 'Yesterday');
  assert.equal(Days.when(local(2026, 12, 5).getTime(), NOW, 'day'), '5 Dec 2026');
});

test('when takes dates as well as milliseconds, and a style it does not know says the date', function () {
  assert.equal(Days.when(local(2026, 12, 20, 9, 5), new Date(NOW), 'snapshot'), 'today 09:05');
  assert.equal(Days.when(local(2026, 12, 5, 9, 5), NOW, 'nonsense'), '5 Dec 2026');
});
