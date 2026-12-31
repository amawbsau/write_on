/*
 * Write_On Writing log
 * Words written per day and per draft, by the author's local date (slice K1 of the Keep writing
 * stream, issue #26). It stays on the device; on the hosted app, signed in, a copy also goes to the
 * account and every device's are added up where they're shown (W12b, src/log-sync.js). "Words written" is the words added
 * in an edit, not the draft's length: a paste counts, and cutting text never takes words back off
 * the day. Each day also keeps its sprints (slice K3): { minutes, words, endedAt }. A day's `goal`, the
 * day the goal was `celebrated` and the day the weekly recap was last shown (`recapShown`) are from
 * features since cut (docs/CUT.md): a log that has them keeps them, and nothing reads them.
 */
(function (root) {
  'use strict';

  // A word, as the word count has it (src/words.js).
  var Words = root.WriteOnWords || require('./words.js');
  var Days = root.WriteOnDays || require('./days.js');
  var dayKey = Days.dayKey;
  var DAY = /^\d{4}-\d{2}-\d{2}$/;
  var MAX_GOAL = 100000;
  var MAX_SPRINT_MINUTES = 90; // the longest of Sprints.LENGTHS (ADR 0072)

  /** How many times each word appears in a text, case aside. */
  function tally(text) {
    var counts = {};
    Words.wordsIn(String(text).toLowerCase()).forEach(function (w) {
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

  /** A new log with these days, keeping a stored celebration's day and recap's day. */
  function withDays(log, days) {
    return carryRecap({ days: days, celebrated: log.celebrated }, log);
  }

  function carryRecap(next, log) {
    if (log.recapShown) next.recapShown = log.recapShown;
    return next;
  }

  function count(n) {
    return Number.isFinite(n) && n > 0 ? Math.floor(n) : 0;
  }

  /** A new log with words added to the day of `date`, for the draft and in all. */
  function record(log, docId, words, date) {
    var add = count(words);
    if (!add) return log;
    var key = dayKey(date);
    var day = log.days[key] || { words: 0, drafts: {} };
    var drafts = Object.assign({}, day.drafts);
    drafts[docId] = (drafts[docId] || 0) + add;
    var days = Object.assign({}, log.days);
    days[key] = withGoal(withSprints({ words: day.words + add, drafts: drafts }, day.sprints), day.goal);
    return withDays(log, days);
  }

  /** A day with its sprints (slice K3), when it has any. */
  function withSprints(day, sprints) {
    if (sprints && sprints.length) day.sprints = sprints;
    return day;
  }

  /**
   * A new log with a finished sprint ({ minutes, words, endedAt }, src/sprints.js) added to the day
   * it ended on, after any sprints before it. A day with no writing gets an entry with no words.
   */
  function addSprint(log, sprint) {
    if (!sprint) return log;
    var key = dayKey(new Date(sprint.endedAt));
    var day = Object.assign({ words: 0, drafts: {} }, log.days[key]);
    day.sprints = (day.sprints || []).concat([sprint]);
    var days = Object.assign({}, log.days);
    days[key] = day;
    return withDays(log, days);
  }

  /** A day with its goal, when it has one (0 meaning no goal that day). */
  function withGoal(day, goal) {
    if (goal !== undefined) day.goal = goal;
    return day;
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
    var day = withSprints({ words: count(raw.words), drafts: drafts }, readSprints(raw.sprints));
    return withGoal(day, readGoal(raw.goal));
  }

  function wholeNumber(value, min, max) {
    return Number.isInteger(value) && value >= min && value <= max;
  }

  /** A stored sprint is sound with whole minutes (1 to 90), whole words and when it ended. */
  function soundSprint(raw) {
    return isObject(raw) && wholeNumber(raw.minutes, 1, MAX_SPRINT_MINUTES) &&
      wholeNumber(raw.words, 0, Number.MAX_SAFE_INTEGER) && wholeNumber(raw.endedAt, 1, Number.MAX_SAFE_INTEGER);
  }

  /** A day's stored sprints, keeping the sound ones; anything not a list is none. */
  function readSprints(raw) {
    if (!Array.isArray(raw)) return [];
    return raw.filter(soundSprint).map(function (s) {
      return { minutes: s.minutes, words: s.words, endedAt: s.endedAt };
    });
  }

  /** A stored goal, a whole number of words up to MAX_GOAL (0 for none); undefined when it isn't a number. */
  function readGoal(value) {
    if (typeof value !== 'number') return undefined;
    var n = Math.round(value);
    if (!Number.isFinite(n) || n <= 0) return 0;
    return Math.min(n, MAX_GOAL);
  }

  function isDay(value) {
    return typeof value === 'string' && DAY.test(value);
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
    if (isDay(parsed.celebrated)) log.celebrated = parsed.celebrated;
    if (isDay(parsed.recapShown)) log.recapShown = parsed.recapShown;
    return log;
  }

  var WriteOnWritingLog = {
    MAX_GOAL: MAX_GOAL,
    MAX_SPRINT_MINUTES: MAX_SPRINT_MINUTES,
    dayKey: dayKey,
    wordsAdded: wordsAdded,
    empty: empty,
    record: record,
    addSprint: addSprint,
    wordsOn: wordsOn,
    serialize: serialize,
    parse: parse
  };

  root.WriteOnWritingLog = WriteOnWritingLog;
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = WriteOnWritingLog;
  }
})(typeof globalThis !== 'undefined' ? globalThis : this);
