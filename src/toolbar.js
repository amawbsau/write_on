/*
 * Write_On Toolbar
 * Pure decisions behind the toolbar (docs/reviews/2026-12-11-ui-slices.md, slice 3): what the
 * word pill says and how full its meter is towards the target, and whether the File menu offers
 * the system share sheet.
 */
(function (root) {
  'use strict';

  /** A whole number of at least zero, or 0 for anything else. */
  function wholeCount(value) {
    var n = Math.floor(Number(value));
    return n > 0 ? n : 0;
  }

  /**
   * The word pill: "160 words", and with a target "of 450" and the share of it reached
   * (0 to 1, full once past it).
   */
  function wordPill(words, target) {
    var count = wholeCount(words);
    var cap = wholeCount(target);
    var label = count + (count === 1 ? ' word' : ' words');
    if (!cap) return { label: label, target: '', fraction: 0, over: false };
    return { label: label, target: 'of ' + cap, fraction: Math.min(1, count / cap), over: count > cap };
  }

  /** True where the system share sheet exists (iPad, phones), so File offers to share. */
  function canShare(nav) {
    return Boolean(nav) && typeof nav.share === 'function';
  }

  var WriteOnToolbar = { wordPill: wordPill, canShare: canShare };

  root.WriteOnToolbar = WriteOnToolbar;
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = WriteOnToolbar;
  }
})(typeof globalThis !== 'undefined' ? globalThis : this);
