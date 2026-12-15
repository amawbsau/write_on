/*
 * Write_On Focus View
 * Pure decisions behind focus mode (docs/reviews/2026-12-11-ui-slices.md, slice 10, mockup 8):
 * the quiet line (words, the session's time, words added, saved) and the hairline filling
 * towards the word target; and Midnight blue's count line (slice 15b).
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

  function plural(count, one) {
    return count + ' ' + one + (count === 1 ? '' : 's');
  }

  /**
   * Midnight blue's count line: "535 words 3115 chars", or the selection's count with
   * "selected" after it while there is one.
   */
  function countLine(draft, selection) {
    var picked = selection && wholeCount(selection.chars) > 0;
    var c = picked ? selection : draft;
    var line = plural(wholeCount(c.words), 'word') + ' ' + plural(wholeCount(c.chars), 'char');
    return picked ? line + ' selected' : line;
  }

  /**
   * The count on a phone in Midnight blue (U18): the words alone, "162 w", the selection's while
   * there is one; the full line stays the count's title and accessible name.
   */
  function shortCount(draft, selection) {
    var c = selection && wholeCount(selection.chars) > 0 ? selection : draft;
    return wholeCount(c.words) + ' w';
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


  /**
   * The toast on entering focus mode: Esc with a keyboard; by touch, the way out on screen (slice
   * U11a), "Leave ×" where it reads so, on a phone in Midnight blue (U19, the owner's wording).
   */
  function enterToast(touch, shortLeave) {
    if (!touch) return 'Focus mode: Esc leaves';
    return shortLeave ? 'Focus mode: tap Leave × to leave focus' : 'Focus mode: tap Leave focus × to leave';
  }

  /**
   * The full count a tap on the phone's short count shows (U19): "162 words, 942 characters",
   * the selection's, with "selected", while there is one.
   */
  function fullCount(draft, selection) {
    var picked = selection && wholeCount(selection.chars) > 0;
    var c = picked ? selection : draft;
    var line = plural(wholeCount(c.words), 'word') + ', ' + plural(wholeCount(c.chars), 'character');
    return picked ? line + ' selected' : line;
  }

  var WriteOnFocusView = {
    duration: duration,
    added: added,
    savedWord: savedWord,
    focusLine: focusLine,
    countLine: countLine,
    shortCount: shortCount,
    fullCount: fullCount,
    targetLine: targetLine,
    enterToast: enterToast
  };

  root.WriteOnFocusView = WriteOnFocusView;
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = WriteOnFocusView;
  }
})(typeof globalThis !== 'undefined' ? globalThis : this);
