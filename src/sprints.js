/*
 * Write_On Sprints
 * A 15, 25, 45 or 90-minute writing sprint (90 since T1 of stream #309, ADR 0072) that ends in a one-line result, logged to the day in the
 * writing log (src/writing-log.js), and the pause after which the keep-going nudge dims the page's
 * edges (slice K3 of the Keep writing stream, issue #26). Pure: times are given in milliseconds.
 */
(function (root) {
  'use strict';

  var MINUTE = 60 * 1000;
  var LENGTHS = [15, 25, 45, 90];
  var DEFAULT_LENGTH = 25;
  var NUDGE_PAUSES = [30, 60, 120];
  var DEFAULT_PAUSE = 60;

  function oneOf(list, value, fallback) {
    var n = Number(value);
    return list.indexOf(n) === -1 ? fallback : n;
  }

  /** A sprint's length in minutes: one of LENGTHS, anything else 25. */
  function normalizeLength(value) {
    return oneOf(LENGTHS, value, DEFAULT_LENGTH);
  }

  /** The nudge's pause in seconds: 30, 60 or 120, anything else 60. */
  function normalizePause(value) {
    return oneOf(NUDGE_PAUSES, value, DEFAULT_PAUSE);
  }

  function start(minutes, now) {
    var length = normalizeLength(minutes);
    return { minutes: length, startedAt: now, endsAt: now + length * MINUTE, words: 0 };
  }

  /** A new sprint with words added; given nothing to add, the same sprint. */
  function addWords(sprint, words) {
    if (!(words > 0)) return sprint;
    return Object.assign({}, sprint, { words: sprint.words + Math.floor(words) });
  }

  function left(sprint, now) {
    return Math.max(0, sprint.endsAt - now);
  }

  /** The share of the sprint gone, from 0 to 1. */
  function share(sprint, now) {
    var gone = (now - sprint.startedAt) / (sprint.endsAt - sprint.startedAt);
    return Math.min(1, Math.max(0, gone));
  }

  function over(sprint, now) {
    return now >= sprint.endsAt;
  }

  function pad(n) {
    return (n < 10 ? '0' : '') + n;
  }

  /** Time left as m:ss, rounding up to the second. */
  function clock(ms) {
    var seconds = Math.ceil(Math.max(0, ms) / 1000);
    return Math.floor(seconds / 60) + ':' + pad(seconds % 60);
  }

  function plural(n, word) {
    return n + ' ' + word + (n === 1 ? '' : 's');
  }

  function describeLeft(sprint, now) {
    var minutes = Math.round(left(sprint, now) / MINUTE);
    var of = ' left of a ' + sprint.minutes + '-minute sprint';
    return minutes < 1 ? 'Less than a minute' + of : plural(minutes, 'minute') + of;
  }

  /**
   * The sprint as the log keeps it: run to its end, its length; stopped early, the whole minutes it
   * ran, or null under a minute (nothing logged).
   */
  function finish(sprint, now) {
    var ended = Math.min(now, sprint.endsAt);
    var minutes = Math.min(sprint.minutes, Math.floor((ended - sprint.startedAt) / MINUTE));
    if (minutes < 1) return null;
    return { minutes: minutes, words: sprint.words, endedAt: ended };
  }

  /** The one-line result of a finished sprint (null: stopped before a minute) of the length planned. */
  function result(entry, planned) {
    if (!entry) return 'Sprint stopped before a minute had passed: nothing logged.';
    var words = plural(entry.words, 'word') + '.';
    if (entry.minutes >= planned) return planned + '-minute sprint: ' + words;
    return 'Sprint stopped after ' + entry.minutes + ' of ' + planned + ' minutes: ' + words;
  }

  var WriteOnSprints = {
    LENGTHS: LENGTHS,
    NUDGE_PAUSES: NUDGE_PAUSES,
    normalizeLength: normalizeLength,
    normalizePause: normalizePause,
    start: start,
    addWords: addWords,
    left: left,
    share: share,
    over: over,
    clock: clock,
    describeLeft: describeLeft,
    finish: finish,
    result: result
  };

  root.WriteOnSprints = WriteOnSprints;
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = WriteOnSprints;
  }
})(typeof globalThis !== 'undefined' ? globalThis : this);
