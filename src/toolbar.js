/*
 * Write_On Toolbar
 * Pure decisions behind the toolbar (docs/reviews/2026-12-11-ui-slices.md, slice 3): what the
 * word pill says and how full its meter is towards the target, and whether the File menu offers
 * the system share sheet; and (slice T2, issue #63) where a floating toolbar goes and how far the
 * on-screen keyboard lifts the phone's bottom bar.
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

  var GUTTER = 12;

  /** A measured size, or `fallback` where it is missing or zero. */
  function sizeOr(value, fallback) {
    return Number(value) > 0 ? Number(value) : fallback;
  }

  /**
   * Where a floating node of `size` ({ width, height }) goes beside `rect` (the selection or its
   * anchor) in a viewport of `view` ({ width, height }): from the rect's left edge, kept inside the
   * 12 px gutters; above it (by its own height) when `preferAbove` and there is room, else below,
   * risen to stay on screen near the foot. Returns { left, top } in whole pixels.
   */
  function floatingPosition(rect, size, view, preferAbove) {
    var s = size || {};
    var v = view || {};
    var width = sizeOr(s.width, 320);
    var height = sizeOr(s.height, 34);
    var vw = sizeOr(v.width, 1024);
    var vh = sizeOr(v.height, 768);
    var left = Math.max(GUTTER, Math.min(rect.left, vw - width - GUTTER));
    var top = preferAbove ? rect.top - height - 8 : rect.bottom + 8;
    if (top < 60) top = rect.bottom + 8;
    if (top + 220 > vh && !preferAbove) top = Math.max(60, vh - 260);
    return { left: Math.round(left), top: Math.round(top) };
  }

  /**
   * How far the on-screen keyboard covers the layout viewport's foot: the window's height less the
   * visual viewport's bottom edge. Where the keyboard resizes the page itself (Chromium on Android,
   * with `interactive-widget=resizes-content`), the two match and nothing is added; iPad Safari
   * shrinks only the visual viewport, so the bar rises by the keyboard's height.
   */
  function keyboardOffset(innerHeight, visualViewport) {
    if (!visualViewport) return 0;
    var bottom = (Number(visualViewport.height) || 0) + (Number(visualViewport.offsetTop) || 0);
    return Math.max(0, Math.round((Number(innerHeight) || 0) - bottom));
  }

  var WriteOnToolbar = {
    wordPill: wordPill,
    canShare: canShare,
    floatingPosition: floatingPosition,
    keyboardOffset: keyboardOffset
  };

  root.WriteOnToolbar = WriteOnToolbar;
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = WriteOnToolbar;
  }
})(typeof globalThis !== 'undefined' ? globalThis : this);
