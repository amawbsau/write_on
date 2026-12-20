/*
 * Write_On days
 * A day is one concept: the author's local calendar day. Its key (YYYY-MM-DD), day arithmetic that
 * a clock change never moves, the month names the app words dates with, and the four ways the app
 * says "when" today (a draft's edit, the save line, a snapshot, a history version). The wordings
 * are kept as they were; unifying them is a design slice of its own (stream #187, days). The month
 * tables stay ours, not the platform's: ICU words September "Sept" and would move pinned strings.
 * Pure: the moment and "now" come as arguments.
 */
(function (root) {
  'use strict';

  var MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
  var MONTHS_SHORT = MONTHS.map(function (name) { return name.slice(0, 3); });
  var MINUTE = 60000;
  var HOUR = 60 * MINUTE;
  var DAY = 24 * HOUR;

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

  /** A draft's last edit: "just now", "5 min ago", "3 h ago", "yesterday", "3 days ago", then its date. */
  function agoShort(at, now) {
    var gap = now - at;
    if (gap < MINUTE) return 'just now';
    if (gap < HOUR) return Math.floor(gap / MINUTE) + ' min ago';
    if (gap < DAY) return Math.floor(gap / HOUR) + ' h ago';
    if (gap < 2 * DAY) return 'yesterday';
    if (gap < 7 * DAY) return Math.floor(gap / DAY) + ' days ago';
    return dayKey(new Date(at));
  }

  /** The save line: "just now", "5 minutes ago", "at 21:20", "on 12 Dec at 21:20". */
  function plain(at, now) {
    var gap = now - at;
    if (gap < MINUTE) return 'just now';
    if (gap < HOUR) {
      var mins = Math.floor(gap / MINUTE);
      return mins + (mins === 1 ? ' minute ago' : ' minutes ago');
    }
    var when = new Date(at);
    if (sameDay(when, new Date(now))) return 'at ' + clock(when);
    return 'on ' + dateLabel(when) + ' at ' + clock(when);
  }

  /** A snapshot: "today 09:05" or "5 Dec 18:30". */
  function snapshot(at, now) {
    var when = new Date(at);
    return (sameDay(when, new Date(now)) ? 'today' : dateLabel(when)) + ' ' + clock(when);
  }

  /** A history version's day: "Today", "Yesterday", or "5 Dec 2026". */
  function day(at, now) {
    var when = new Date(at);
    var today = new Date(now);
    if (sameDay(when, today)) return 'Today';
    if (sameDay(when, new Date(today.getFullYear(), today.getMonth(), today.getDate() - 1))) return 'Yesterday';
    return dateLabel(when, true);
  }

  var STYLES = { ago: agoShort, plain: plain, snapshot: snapshot, day: day };

  /**
   * A moment in words, as the style says it: 'ago' (a draft's edit), 'plain' (the save line),
   * 'snapshot', 'day' (a history version's day); any other style says the full date. `at` and `now`
   * are milliseconds or Dates.
   */
  function when(at, now, style) {
    var moment = momentOf(at).getTime();
    var present = momentOf(now).getTime();
    var say = STYLES[style];
    return say ? say(moment, present) : dateLabel(new Date(moment), true);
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
    when: when
  };

  root.WriteOnDays = WriteOnDays;
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = WriteOnDays;
  }
})(typeof globalThis !== 'undefined' ? globalThis : this);
