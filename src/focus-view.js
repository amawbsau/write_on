/*
 * Write_On Focus View
 * Pure decisions behind focus mode (docs/reviews/2026-12-11-ui-slices.md, slice 10, mockup 8):
 * the quiet line (words, the session's time, words added, saved) and the hairline filling
 * towards the word target.
 */
(function (root) {
  'use strict';

  var MINUTE = 60 * 1000;

  /** A whole number of at least zero, or 0 for anything else. */
  function wholeCount(value) {
    var n = Math.floor(Number(value));
    return n > 0 ? n : 0;
  }

  /** How long the session has run: "25 min", then "1 h 05". */
  function duration(ms) {
    var minutes = wholeCount(Number(ms) / MINUTE);
    if (minutes < 60) return minutes + ' min';
    var rest = minutes % 60;
    return Math.floor(minutes / 60) + ' h ' + (rest < 10 ? '0' : '') + rest;
  }

  /** The words added since the session began, signed: "+40 added", "−20 added". */
  function added(words, startWords) {
    var diff = startWords === undefined ? 0 : wholeCount(words) - wholeCount(startWords);
    return (diff < 0 ? '−' + -diff : '+' + diff) + ' added';
  }

  /** Whether the draft is saved, as the save status says it. */
  function savedWord(status) {
    if (status.error) return 'Not saved';
    return status.saving ? 'Saving…' : 'Saved';
  }

  function wordsLabel(count) {
    return count + (count === 1 ? ' word' : ' words');
  }

  /** The quiet line's four parts. */
  function focusLine(s) {
    return {
      words: wordsLabel(wholeCount(s.words)),
      time: duration(s.elapsedMs),
      added: added(s.words, s.startWords),
      saved: savedWord(s)
    };
  }

  /** The hairline: shown only with a target, filled in whole percents, full once past it. */
  function targetLine(words, target) {
    var count = wholeCount(words);
    var cap = wholeCount(target);
    if (!cap) return { shown: false, percent: 0, over: false, label: '' };
    return {
      shown: true,
      percent: Math.min(100, Math.floor((count / cap) * 100)),
      over: count > cap,
      label: count + ' of ' + cap + ' words'
    };
  }

  var WriteOnFocusView = {
    duration: duration,
    added: added,
    savedWord: savedWord,
    focusLine: focusLine,
    targetLine: targetLine
  };

  root.WriteOnFocusView = WriteOnFocusView;
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = WriteOnFocusView;
  }
})(typeof globalThis !== 'undefined' ? globalThis : this);
