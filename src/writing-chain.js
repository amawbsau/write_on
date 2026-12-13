/*
 * Write_On Writing chain
 * The chain calendar's logic (slice K2 of the Keep writing stream, issue #26), from the writing log
 * (src/writing-log.js). A day keeps the chain when its words reach the goal it had (any writing,
 * on a day with no goal). Counted by day, rest days don't break the chain and a missed day can be
 * frozen, up to the month's allowance; counted as "N days a week", a week from Monday keeps it
 * with N such days. Today, and this week, never break it before they are over. Pure: dates come
 * as arguments.
 */
(function (root) {
  'use strict';

  var MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
  var DAY_NAMES = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
  // The grid's columns, from Monday; `day` is the weekday as Date has it (Sunday 0).
  var WEEKDAYS = [1, 2, 3, 4, 5, 6, 0].map(function (day) {
    return { day: day, short: DAY_NAMES[day].slice(0, 3), name: DAY_NAMES[day] };
  });
  var DEFAULT_REST = [0, 6];
  var DEFAULT_FREEZES = 1;
  var MAX_FREEZES = 2;
  var DEFAULT_WEEK_DAYS = 5;

  function pad(n) {
    return (n < 10 ? '0' : '') + n;
  }

  function keyOf(date) {
    return date.getFullYear() + '-' + pad(date.getMonth() + 1) + '-' + pad(date.getDate());
  }

  /** The date of a day's key, at noon so that a clock change never moves it to another day. */
  function dateOf(key) {
    var p = key.split('-').map(Number);
    return new Date(p[0], p[1] - 1, p[2], 12);
  }

  function addDays(date, n) {
    return new Date(date.getFullYear(), date.getMonth(), date.getDate() + n, 12);
  }

  /** The Monday of the week a date is in. */
  function monday(date) {
    return addDays(date, -((date.getDay() + 6) % 7));
  }

  function clamp(value, min, max, fallback) {
    var n = Math.round(Number(value));
    if (!Number.isFinite(n)) return fallback;
    return Math.min(max, Math.max(min, n));
  }

  function restDays(value) {
    if (!Array.isArray(value)) return DEFAULT_REST.slice();
    return [0, 1, 2, 3, 4, 5, 6].filter(function (d) { return value.indexOf(d) !== -1; });
  }

  /** The chain's settings, from the app's: rest days, freezes a month, by day or week, days a week. */
  function options(settings) {
    return {
      restDays: restDays(settings.chainRestDays),
      freezes: clamp(settings.chainFreezes, 0, MAX_FREEZES, DEFAULT_FREEZES),
      by: settings.chainBy === 'week' ? 'week' : 'day',
      weekDays: clamp(settings.chainWeekDays, 1, 7, DEFAULT_WEEK_DAYS)
    };
  }

  function goalOf(day) {
    return day.goal > 0 ? day.goal : 0;
  }

  /** Whether a logged day keeps the chain: its goal reached, or any writing on a day without one. */
  function met(day) {
    return Boolean(day) && day.words > 0 && day.words >= goalOf(day);
  }

  /** A day's mark: 'goal' (full) for its goal met, 'wrote' (light) for any writing, '' for none. */
  function mark(day) {
    if (!day || !(day.words > 0)) return '';
    return goalOf(day) > 0 && met(day) ? 'goal' : 'wrote';
  }

  function firstKey(log) {
    return Object.keys(log.days).sort()[0];
  }

  /** Every day from the first logged one to today, with its key and logged entry. */
  function eachDay(log, today, visit) {
    var first = firstKey(log);
    if (!first) return;
    var end = keyOf(today);
    for (var date = dateOf(first); keyOf(date) <= end; date = addDays(date, 1)) {
      visit(date, keyOf(date), log.days[keyOf(date)], keyOf(date) === end);
    }
  }

  /** The day's state in a by-day chain: 'kept', 'wait' (today, or a rest day), 'freeze' or 'break'. */
  function dayOutcome(entry, isRest, isToday, canFreeze) {
    if (met(entry)) return 'kept';
    if (isToday || isRest) return 'wait';
    return canFreeze ? 'freeze' : 'break';
  }

  function byDay(log, opts, today, h) {
    var chain = 0;
    var spent = {};
    eachDay(log, today, function (date, key, entry, isToday) {
      var month = key.slice(0, 7);
      var info = h.days[key];
      var canFreeze = chain > 0 && (spent[month] || 0) < opts.freezes;
      var outcome = dayOutcome(entry, info.rest, isToday, canFreeze);
      if (outcome === 'kept') info.chain = chain += 1;
      if (outcome === 'break') chain = 0;
      if (outcome === 'freeze') {
        spent[month] = (spent[month] || 0) + 1;
        info.frozen = true;
      }
      h.longest = Math.max(h.longest, chain);
    });
    h.current = chain;
  }

  /** Each week from Monday: its days that met their goal, and the day it reached N of them. */
  function weeksOf(log, opts, today) {
    var weeks = {};
    eachDay(log, today, function (date, key, entry) {
      var week = keyOf(monday(date));
      var w = weeks[week] || (weeks[week] = { met: 0, reachedOn: '' });
      if (!met(entry)) return;
      w.met += 1;
      if (w.met === opts.weekDays) w.reachedOn = key;
    });
    return weeks;
  }

  function byWeek(log, opts, today, h) {
    var weeks = weeksOf(log, opts, today);
    var thisWeek = keyOf(monday(today));
    var chain = 0;
    Object.keys(weeks).sort().forEach(function (week) {
      if (weeks[week].reachedOn) h.days[weeks[week].reachedOn].chain = chain += 1;
      else if (week !== thisWeek) chain = 0;
      h.longest = Math.max(h.longest, chain);
    });
    h.current = chain;
  }

  /**
   * The chain as of today: each day from the first logged to today, with its mark, whether it is a
   * rest day and whether it was frozen, and the chain's length on a day that added to it (slice K4's
   * milestones; 0 on other days); the current and longest chain, in days or weeks.
   */
  function history(log, opts, today) {
    var h = { days: {}, current: 0, longest: 0, unit: opts.by };
    eachDay(log, today, function (date, key, entry) {
      h.days[key] = { mark: mark(entry), rest: opts.restDays.indexOf(date.getDay()) !== -1, frozen: false, chain: 0 };
    });
    if (opts.by === 'week') byWeek(log, opts, today, h);
    else byDay(log, opts, today, h);
    return h;
  }

  /** The weeks the calendar shows for a month (0 to 11), from the Monday on or before its first day. */
  function monthGrid(year, month) {
    var weeks = [];
    var date = monday(new Date(year, month, 1, 12));
    while (weeks.length === 0 || date.getMonth() === month) {
      var week = [];
      for (var i = 0; i < 7; i += 1) {
        week.push({ key: keyOf(date), day: date.getDate(), inMonth: date.getMonth() === month });
        date = addDays(date, 1);
      }
      weeks.push(week);
    }
    return weeks;
  }

  function monthTitle(year, month) {
    return MONTHS[month] + ' ' + year;
  }

  function shiftMonth(year, month, delta) {
    var d = new Date(year, month + delta, 1, 12);
    return { year: d.getFullYear(), month: d.getMonth() };
  }

  function plural(n, unit) {
    return n + ' ' + unit + (n === 1 ? '' : 's');
  }

  function wordsPart(entry) {
    if (!entry || !(entry.words > 0)) return 'no writing';
    var goal = goalOf(entry);
    if (!goal) return plural(entry.words, 'word');
    return plural(entry.words, 'word') + ', goal of ' + goal + (met(entry) ? ' met' : '');
  }

  /** A day in words, for a screen reader and a tooltip. */
  function describe(key, entry, info) {
    var date = dateOf(key);
    var text = DAY_NAMES[date.getDay()] + ' ' + date.getDate() + ' ' + MONTHS[date.getMonth()] + ': ' + wordsPart(entry) + '.';
    var i = info || {};
    if (i.rest) text += ' Rest day.';
    if (i.frozen) text += ' Freeze day.';
    return text;
  }

  /** The current and longest chain in words. */
  function summary(h) {
    return 'Current chain: ' + plural(h.current, h.unit) + ' · Longest: ' + plural(h.longest, h.unit);
  }

  var WriteOnWritingChain = {
    WEEKDAYS: WEEKDAYS,
    MAX_FREEZES: MAX_FREEZES,
    options: options,
    met: met,
    mark: mark,
    history: history,
    monthGrid: monthGrid,
    monthTitle: monthTitle,
    shiftMonth: shiftMonth,
    describe: describe,
    summary: summary
  };

  root.WriteOnWritingChain = WriteOnWritingChain;
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = WriteOnWritingChain;
  }
})(typeof globalThis !== 'undefined' ? globalThis : this);
