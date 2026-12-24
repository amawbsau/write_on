/*
 * Write_On Typewriter
 * Focus mode's typewriter scrolling and dimming (review of 23 December 2026, EN-06 B; ADR 0049;
 * the dimming's default, FW-07 B, ADR 0068):
 * where to scroll so the line being written stays about two-fifths down the writing area, how to
 * scroll there (at once when the system asks for reduced motion), the two settings, and which
 * sentence holds the caret. Pure: the page measures and scrolls, and paints the sentence.
 */
(function (root) {
  'use strict';

  /** How far down the writing area the line being written is held. */
  var HOLD = 0.4;
  var DIMS = ['off', 'paragraph', 'sentence'];
  var DIM_LABELS = { off: 'Nothing', paragraph: 'All but the current paragraph', sentence: 'All but the current sentence' };
  /** A sentence's end: its stop, any closing quotes or brackets, then space; or a line break. */
  var SENTENCE_END = /[.!?…]+["'”’)\]]*\s+|\n+/g;

  /** What "Dim all but" starts on (FW-07 B, ADR 0068): the paragraph. */
  var DIM = 'paragraph';

  /**
   * "Dim all but" as the stored settings have it. `focusDimChosen` is set the first time the
   * choice is used, so an `off` without it is the default every copy stored before ADR 0068,
   * never a choice, and reads as the paragraph; a paragraph or a sentence was always chosen.
   */
  function dim(s) {
    if (DIMS.indexOf(s.focusDim) === -1) return DIM;
    return s.focusDim === 'off' && s.focusDimChosen !== true ? DIM : s.focusDim;
  }

  /** The settings, put right: typewriter scrolling is on unless turned off; all but the paragraph dims unless chosen otherwise. */
  function options(settings) {
    var s = settings || {};
    return {
      typewriter: s.typewriter !== false,
      focusDim: dim(s),
      focusDimChosen: s.focusDimChosen === true
    };
  }

  /** The choice, used: its value, and that it was chosen. */
  function chooseDim(value) {
    return { focusDim: DIMS.indexOf(value) === -1 ? DIM : value, focusDimChosen: true };
  }

  /** What the page does now: both only in focus mode. */
  function active(settings, focusMode) {
    var o = options(settings);
    return { typewriter: Boolean(focusMode) && o.typewriter, dim: focusMode ? o.focusDim : 'off' };
  }

  /**
   * The scroll position that puts the caret's line two-fifths down the writing area, or null when
   * it is there already (within a pixel) or the page cannot scroll that far. `m` is
   * { caretTop, caretBottom, areaTop, areaBottom, scrollTop, maxScroll } in pixels: the caret's
   * line and the area as the window shows them, and the scroller's position and its limit.
   */
  function scrollTo(m) {
    var line = (m.caretTop + m.caretBottom) / 2;
    var held = m.areaTop + HOLD * (m.areaBottom - m.areaTop);
    var target = Math.round(Math.min(Math.max(0, m.maxScroll), Math.max(0, m.scrollTop + line - held)));
    return Math.abs(target - m.scrollTop) < 1 ? null : target;
  }

  /** How to scroll there: smoothly, or at once when the system asks for reduced motion. */
  function behavior(reducedMotion) {
    return reducedMotion ? 'auto' : 'smooth';
  }

  /** Every sentence of the text as { start, end }, the space after its stop left out. */
  function sentences(text) {
    var spans = [];
    var from = text.length - text.replace(/^\s+/, '').length;
    var match;
    SENTENCE_END.lastIndex = 0;
    while ((match = SENTENCE_END.exec(text))) {
      spans.push({ start: from, end: match.index + match[0].replace(/\s+$/, '').length });
      from = match.index + match[0].length;
    }
    if (text.slice(from).trim()) spans.push({ start: from, end: text.length });
    return spans;
  }

  /**
   * The sentence the caret is in, as { start, end } offsets into the paragraph's text: the one it
   * is inside or at the end of; in the space after a sentence, with none begun, the one before.
   * Null for a paragraph with no words.
   */
  function sentenceAt(text, offset) {
    var spans = sentences(String(text || ''));
    var found = null;
    spans.forEach(function (span) {
      if (span.start <= offset) found = span;
    });
    return found || spans[0] || null;
  }

  var WriteOnTypewriter = {
    HOLD: HOLD,
    DIMS: DIMS,
    DIM_LABELS: DIM_LABELS,
    options: options,
    chooseDim: chooseDim,
    active: active,
    scrollTo: scrollTo,
    behavior: behavior,
    sentences: sentences,
    sentenceAt: sentenceAt
  };

  root.WriteOnTypewriter = WriteOnTypewriter;
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = WriteOnTypewriter;
  }
})(typeof globalThis !== 'undefined' ? globalThis : this);
