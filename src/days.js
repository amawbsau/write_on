/*
 * Write_On days
 * A day is one concept: the author's local calendar day. Its key (YYYY-MM-DD), day arithmetic that
 * a clock change never moves, the month names the app words dates with, and the one way the app
 * says "when" (ADR 0042, docs/GLOSSARY.md): "just now", "5 minutes ago" within the hour, then the
 * moment, "today at 09:05", "yesterday at 21:20", "12 Dec at 21:20", "30 Dec 2025 at 09:00". The
 * month tables stay ours, not the platform's: ICU words September "Sept" and would move pinned strings.
 * Pure: the moment and "now" come as arguments.
 */
(function (root) {
  'use strict';

  var MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
  var MONTHS_SHORT = MONTHS.map(function (name) { return name.slice(0, 3); });
  var MINUTE = 60000;
  var HOUR = 60 * MINUTE;

  function pad(n) {
    return (n < 10 ? '0' : '') + n;
  }

  /** The local date of a moment, as YYYY-MM-DD. */
  function dayKey(date) {
    return date.getFullYear() + '-' + pad(date.getMonth() + 1) + '-' + pad(date.getDate());
  }

  /** The date of a day's key, at noon so that a clock change never moves it to another day. */
  function dateOf(key) {
    var p = key.split('-').map(Number);
    return new Date(p[0], p[1] - 1, p[2], 12);
  }

  /** The date `n` calendar days from a date, at noon. */
  function addDays(date, n) {
    return new Date(date.getFullYear(), date.getMonth(), date.getDate() + n, 12);
  }

  /** The Monday of the week a date is in. */
  function monday(date) {
    return addDays(date, -((date.getDay() + 6) % 7));
  }

  /** The local time of a moment, as HH:MM. */
  function clock(date) {
    return pad(date.getHours()) + ':' + pad(date.getMinutes());
  }

  function sameDay(a, b) {
    return a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();
  }

  /** "5 Dec", or "5 Dec 2026" with the year. */
  function dateLabel(date, withYear) {
    var label = date.getDate() + ' ' + MONTHS_SHORT[date.getMonth()];
    return withYear ? label + ' ' + date.getFullYear() : label;
  }

  function momentOf(value) {
    return value instanceof Date ? value : new Date(value);
  }

  /** The day before a date's, at noon. */
  function dayBefore(date) {
    return addDays(date, -1);
  }

  /** A day in words: "today", "yesterday", "5 Dec", or "30 Dec 2025" when it is not this year. */
  function dayWords(at, now) {
    var date = new Date(at);
    var today = new Date(now);
    if (sameDay(date, today)) return 'today';
    if (sameDay(date, dayBefore(today))) return 'yesterday';
    return dateLabel(date, date.getFullYear() !== today.getFullYear());
  }

  /** A moment in words: its day, then its time, "today at 09:05", "12 Dec at 21:20". */
  function moment(at, now) {
    return dayWords(at, now) + ' at ' + clock(new Date(at));
  }

  /** How long ago while it is fresh, "just now", "5 minutes ago"; an hour on, the moment. */
  function recent(at, now) {
    var gap = now - at;
    if (gap < MINUTE) return 'just now';
    if (gap < HOUR) {
      var mins = Math.floor(gap / MINUTE);
      return mins + (mins === 1 ? ' minute ago' : ' minutes ago');
    }
    return moment(at, now);
  }

  var STYLES = { moment: moment, day: dayWords };

  /**
   * A moment in words, the one way the app says when (ADR 0042): "just now", "5 minutes ago" within
   * the hour, then the moment. Style 'moment' says the moment even within the hour (an entry in a
   * series: a snapshot, a server version); 'day' says the day alone. `at` and `now` are
   * milliseconds or Dates.
   */
  function when(at, now, style) {
    var say = STYLES[style] || recent;
    return say(momentOf(at).getTime(), momentOf(now).getTime());
  }

  /** Words that start a line or a heading: "Today at 09:05". */
  function capitalised(text) {
    return text.charAt(0).toUpperCase() + text.slice(1);
  }

  var WriteOnDays = {
    MONTHS: MONTHS,
    MONTHS_SHORT: MONTHS_SHORT,
    dayKey: dayKey,
    dateOf: dateOf,
    addDays: addDays,
    monday: monday,
    clock: clock,
    sameDay: sameDay,
    dateLabel: dateLabel,
    when: when,
    capitalised: capitalised
  };

  root.WriteOnDays = WriteOnDays;
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = WriteOnDays;
  }
})(typeof globalThis !== 'undefined' ? globalThis : this);
