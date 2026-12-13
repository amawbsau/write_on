/*
 * Write_On Writing log
 * Words written per day and per draft, by the author's local date (slice K1 of the Keep writing
 * stream, issue #26). It stays on the device and is never sent. "Words written" is the words added
 * in an edit, not the draft's length: a paste counts, and cutting text never takes words back off
 * the day. The daily goal, its bar and its once-a-day confetti read from it.
 */
(function (root) {
  'use strict';

  var DAY = /^\d{4}-\d{2}-\d{2}$/;
  // A word, as the word count has it (Core.countWords): letters, digits and apostrophes, joined by hyphens.
  var WORD = /[A-Za-z0-9À-ɏ']+(?:[-_][A-Za-z0-9À-ɏ']+)*/g;
  var MAX_GOAL = 100000;
  var CONFETTI_MS = 2400;
  var CONFETTI_TONES = 4;

  function pad(n) {
    return (n < 10 ? '0' : '') + n;
  }

  /** The local date of a moment, as YYYY-MM-DD. */
  function dayKey(date) {
    return date.getFullYear() + '-' + pad(date.getMonth() + 1) + '-' + pad(date.getDate());
  }

  /** How many times each word appears in a text, case aside. */
  function tally(text) {
    var counts = {};
    (String(text).toLowerCase().match(WORD) || []).forEach(function (w) {
      counts[w] = (counts[w] || 0) + 1;
    });
    return counts;
  }

  /**
   * The words added going from one text to the next: each word counted as often as it appears
   * more times than before. Deleting adds nothing; moving text, or changing its case or markup,
   * adds nothing; a replaced word counts once. Nothing before (a draft just opened) counts nothing.
   */
  function wordsAdded(before, after) {
    if (typeof before !== 'string') return 0;
    var was = tally(before);
    var now = tally(after);
    var added = 0;
    Object.keys(now).forEach(function (w) {
      added += Math.max(0, now[w] - (was[w] || 0));
    });
    return added;
  }

  function empty() {
    return { days: {}, celebrated: '' };
  }

  function count(n) {
    return Number.isFinite(n) && n > 0 ? Math.floor(n) : 0;
  }

  /**
   * A new log with words added to the day of `date`, for the draft and in all. Given the daily goal
   * of the moment (0 for none), the day keeps it, so the day is later judged against the goal it had
   * (slice K2); without one, the day keeps the goal it has.
   */
  function record(log, docId, words, date, goal) {
    var add = count(words);
    if (!add) return log;
    var key = dayKey(date);
    var day = log.days[key] || { words: 0, drafts: {} };
    var drafts = Object.assign({}, day.drafts);
    drafts[docId] = (drafts[docId] || 0) + add;
    var days = Object.assign({}, log.days);
    days[key] = withGoal({ words: day.words + add, drafts: drafts }, goal === undefined ? day.goal : goal);
    return { days: days, celebrated: log.celebrated };
  }

  /** A day with its goal, normalised, when it has one (0 meaning no goal that day). */
  function withGoal(day, goal) {
    if (goal !== undefined) day.goal = normalizeGoal(goal);
    return day;
  }

  /** The goal the day of `date` had: a number, 0 for none, undefined when unknown. */
  function goalOn(log, date) {
    var day = log.days[dayKey(date)];
    return day ? day.goal : undefined;
  }

  /**
   * Days logged before their goal was kept (before slice K2) take the goal of the moment they are
   * first shown, once: the owner's choice. The same log comes back when every day has its goal.
   */
  function stampGoals(log, goal) {
    var missing = Object.keys(log.days).filter(function (key) { return log.days[key].goal === undefined; });
    if (!missing.length) return log;
    var days = Object.assign({}, log.days);
    missing.forEach(function (key) {
      days[key] = withGoal(Object.assign({}, days[key]), goal);
    });
    return { days: days, celebrated: log.celebrated };
  }

  function wordsOn(log, date) {
    var day = log.days[dayKey(date)];
    return day ? day.words : 0;
  }

  function serialize(log) {
    return JSON.stringify(log);
  }

  function isObject(value) {
    return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
  }

  /** A stored day, keeping only sound counts. */
  function readDay(raw) {
    var drafts = {};
    var stored = isObject(raw.drafts) ? raw.drafts : {};
    Object.keys(stored).forEach(function (id) {
      if (count(stored[id])) drafts[id] = count(stored[id]);
    });
    return withGoal({ words: count(raw.words), drafts: drafts }, readGoal(raw.goal));
  }

  /** A stored goal: a number of words (negative reads as none), or undefined when it isn't a number. */
  function readGoal(value) {
    return typeof value === 'number' ? normalizeGoal(value) : undefined;
  }

  function readJson(raw) {
    try {
      return JSON.parse(raw);
    } catch (_) {
      return null;
    }
  }

  /** The log from its stored text: anything missing or broken reads as empty, what is sound is kept. */
  function parse(raw) {
    var parsed = typeof raw === 'string' && raw ? readJson(raw) : null;
    var log = empty();
    if (!isObject(parsed)) return log;
    var days = isObject(parsed.days) ? parsed.days : {};
    Object.keys(days).forEach(function (key) {
      if (DAY.test(key) && isObject(days[key])) log.days[key] = readDay(days[key]);
    });
    if (typeof parsed.celebrated === 'string' && DAY.test(parsed.celebrated)) log.celebrated = parsed.celebrated;
    return log;
  }

  /** A daily goal: a whole number of words up to MAX_GOAL, or 0 for none. */
  function normalizeGoal(value) {
    var n = Math.round(Number(value));
    if (!Number.isFinite(n) || n <= 0) return 0;
    return Math.min(n, MAX_GOAL);
  }

  /** The share of the goal written, from 0 to 1; 0 without a goal. */
  function progress(words, goal) {
    if (!goal) return 0;
    return Math.min(1, words / goal);
  }

  function reached(log, goal, date) {
    return goal > 0 && wordsOn(log, date) >= goal;
  }

  /** Whether the goal is reached today and not yet celebrated today. */
  function dueCelebration(log, goal, date) {
    return reached(log, goal, date) && log.celebrated !== dayKey(date);
  }

  function celebrate(log, date) {
    return { days: log.days, celebrated: dayKey(date) };
  }

  /**
   * The confetti shower's pieces, from a random source in [0, 1): where each starts across the
   * page (percent), when it starts and how long it falls (ms, landed within CONFETTI_MS), its drift
   * sideways (px), its spin (turns) and which of the theme's tones it takes, in turn.
   */
  function confettiPieces(n, random) {
    var pieces = [];
    for (var i = 0; i < n; i += 1) {
      var duration = 1400 + Math.round(random() * 600);
      pieces.push({
        left: Math.round(random() * 1000) / 10,
        delay: Math.round(random() * (CONFETTI_MS - duration)),
        duration: duration,
        drift: Math.round((random() - 0.5) * 160),
        spin: Math.round((random() * 4 - 2) * 10) / 10,
        tone: i % CONFETTI_TONES
      });
    }
    return pieces;
  }

  var WriteOnWritingLog = {
    MAX_GOAL: MAX_GOAL,
    CONFETTI_MS: CONFETTI_MS,
    CONFETTI_TONES: CONFETTI_TONES,
    dayKey: dayKey,
    wordsAdded: wordsAdded,
    empty: empty,
    record: record,
    goalOn: goalOn,
    stampGoals: stampGoals,
    wordsOn: wordsOn,
    serialize: serialize,
    parse: parse,
    normalizeGoal: normalizeGoal,
    progress: progress,
    reached: reached,
    dueCelebration: dueCelebration,
    celebrate: celebrate,
    confettiPieces: confettiPieces
  };

  root.WriteOnWritingLog = WriteOnWritingLog;
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = WriteOnWritingLog;
  }
})(typeof globalThis !== 'undefined' ? globalThis : this);
