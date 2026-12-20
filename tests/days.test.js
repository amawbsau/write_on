'use strict';

// Calendar days and "when, in words" (src/days.js): the local-day key, day arithmetic, the month
// tables and the one way the app says when (ADR 0042, docs/GLOSSARY.md "when"): "just now",
// "5 minutes ago" within the hour, then the moment, "today at 09:05", "yesterday at 21:20",
// "12 Dec at 21:20", with the year only when it is not this year.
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

test('when says "just now", then minutes ago within the hour, one minute and many', function () {
  function said(gap) { return Days.when(NOW - gap, NOW); }
  assert.equal(said(0), 'just now');
  assert.equal(said(59 * 1000), 'just now');
  assert.equal(said(-5 * MIN), 'just now', 'a moment a clock puts after now is just now');
  assert.equal(said(MIN), '1 minute ago');
  assert.equal(said(5 * MIN + 30 * 1000), '5 minutes ago');
  assert.equal(said(59 * MIN), '59 minutes ago');
});

test('when says the moment once it is an hour old: today, yesterday or the date, then the time', function () {
  assert.equal(Days.when(NOW - HOUR, NOW), 'today at 11:00');
  assert.equal(Days.when(local(2026, 12, 20, 0, 5).getTime(), NOW), 'today at 00:05');
  assert.equal(Days.when(local(2026, 12, 19, 23, 55).getTime(), NOW), 'yesterday at 23:55');
  assert.equal(Days.when(local(2026, 12, 12, 21, 20).getTime(), NOW), '12 Dec at 21:20');
  assert.equal(Days.when(local(2026, 1, 3, 9, 0).getTime(), NOW), '3 Jan at 09:00');
  assert.equal(Days.when(local(2025, 12, 30, 9, 0).getTime(), NOW), '30 Dec 2025 at 09:00', 'another year names it');
});

test('yesterday is the calendar day before, across a month and a year', function () {
  var newYear = local(2027, 1, 1, 8, 0).getTime();
  assert.equal(Days.when(local(2026, 12, 31, 22, 0).getTime(), newYear), 'yesterday at 22:00');
  assert.equal(Days.when(local(2026, 12, 30, 22, 0).getTime(), newYear), '30 Dec 2026 at 22:00');
});

test('when "moment" says the moment even within the hour, for an entry in a series', function () {
  assert.equal(Days.when(NOW - 5 * MIN, NOW, 'moment'), 'today at 11:55');
  assert.equal(Days.when(local(2026, 12, 5, 18, 30).getTime(), NOW, 'moment'), '5 Dec at 18:30');
});

test('when "day" says the day alone: today, yesterday, or the date with a year only when it is not this one', function () {
  assert.equal(Days.when(local(2026, 12, 20, 1).getTime(), NOW, 'day'), 'today');
  assert.equal(Days.when(local(2026, 12, 19, 23).getTime(), NOW, 'day'), 'yesterday');
  assert.equal(Days.when(local(2026, 11, 2).getTime(), NOW, 'day'), '2 Nov');
  assert.equal(Days.when(local(2025, 1, 1).getTime(), NOW, 'day'), '1 Jan 2025');
});

test('when takes dates as well as milliseconds, and a style it does not know says it the usual way', function () {
  assert.equal(Days.when(local(2026, 12, 20, 9, 5), new Date(NOW), 'moment'), 'today at 09:05');
  assert.equal(Days.when(NOW - 5 * MIN, NOW, 'nonsense'), '5 minutes ago');
});

test('capitalised starts a line with a capital and leaves the rest as it is', function () {
  assert.equal(Days.capitalised('today at 09:05'), 'Today at 09:05');
  assert.equal(Days.capitalised('2 Nov'), '2 Nov');
  assert.equal(Days.capitalised(''), '');
});
