/*
 * Write_On: the quiet page (focused writing review FW-06, FW-07, FW-08, FW-09, FW-16; docs/adr/0068).
 * The rules of a page that keeps out of the way while it is written on: when the bar rests and
 * when it comes back, how long a line is, how much room is kept under the line being written,
 * and what the foot of a draft says once there is something to read back. Pure: the page listens,
 * measures, scrolls and draws (src/quiet-page-ui.js).
 */
(function (root) {
  'use strict';

  /** The bar rests after this much typing, and is back after this long a pause. */
  var REST_AFTER_MS = 2000;
  var WAKE_AFTER_MS = 3000;
  /** The share of the writing area kept clear under the line being written. */
  var ROOM = 0.4;
  /** The foot of a draft speaks from this many words: a few sentences, something to read back. */
  var FOOT_FROM_WORDS = 40;

  var LENGTHS = ['narrow', 'medium', 'wide'];
  var LENGTH = 'medium';
  var LENGTH_LABELS = { narrow: 'Narrow (about 62 characters)', medium: 'Medium (about 70)', wide: 'Wide (about 80)' };

  var FOOT = {
    name: 'Read it back',
    lead: 'Read it back:',
    review: 'Review',
    aloud: 'Read aloud',
    outline: 'Outline',
    back: 'Back to writing'
  };

  /** The two settings, put right: the bar rests unless that is turned off; a line is medium unless chosen. */
  function options(settings) {
    var s = settings || {};
    return {
      restBar: s.restBar !== false,
      lineLength: LENGTHS.indexOf(s.lineLength) === -1 ? LENGTH : s.lineLength
    };
  }

  /**
   * Whether typing rests the chrome, and after how long: in focus mode always and at the first
   * key (FW-07); elsewhere after two seconds of typing, while Settings has it on (FW-06). Null
   * when typing rests nothing.
   */
  function restAfter(settings, focusMode) {
    if (focusMode) return 0;
    return options(settings).restBar ? WriteOnQuietPage.REST_AFTER_MS : null;
  }

  /**
   * The resting bar's clock. `typed(after)` is a key in the text: once a run of typing has lasted
   * `after` ms the bar rests. A pause of `wakeAfter` ends the run and brings the bar back, and so
   * does `wake()` (the mouse, Esc, the palette, the focus moving into the bar), at once.
   * `o` is { wakeAfter, now, set, clear, change }: `set` and `clear` as setTimeout and
   * clearTimeout (the page's `set` reads WAKE_AFTER_MS itself), `change(resting)` told only when
   * it changes.
   */
  function rest(o) {
    var began = null;
    var timer = null;
    var resting = false;

    function become(next) {
      if (resting === next) return;
      resting = next;
      o.change(next);
    }

    function wake() {
      if (timer !== null) o.clear(timer);
      timer = null;
      began = null;
      become(false);
    }

    function typed(after) {
      var at = o.now();
      if (began === null) began = at;
      if (timer !== null) o.clear(timer);
      timer = o.set(wake, o.wakeAfter);
      if (at - began >= after) become(true);
    }

    /** Rests at once, with nothing typed: a visit that came to write (ADR 0072). It stays until woken. */
    function down() {
      become(true);
    }

    return { typed: typed, wake: wake, down: down, resting: function () { return resting; } };
  }

  /**
   * The scroll position that lifts the caret's line out of the band kept clear at the foot of
   * the writing area, or null when it is above the band already or the page cannot scroll. `m` is
   * { caretBottom, areaTop, areaBottom, scrollTop, maxScroll } in pixels, as Typewriter.scrollTo's.
   */
  function roomScroll(m) {
    var band = m.areaTop + (1 - ROOM) * (m.areaBottom - m.areaTop);
    var target = Math.round(Math.min(Math.max(0, m.maxScroll), m.scrollTop + m.caretBottom - band));
    return target - m.scrollTop < 1 ? null : target;
  }

  /** A block's kinds that hold no line of text to carry on from. */
  var NO_TEXT = ['hr', 'code', 'table'];
  var ENDS_IN_A_FIGURE = /!\[[^\]]*\]\([^)]*\)\s*$/;

  /**
   * Whether typing after a draft needs a new paragraph: when it ends in a rule, a table, a code
   * block or a figure, or has no block at all. Otherwise the caret goes to the end of its last
   * block. `last` is { type, text } of the last block.
   */
  function needsParagraphAfter(last) {
    if (!last || NO_TEXT.indexOf(last.type) !== -1) return true;
    return ENDS_IN_A_FIGURE.test(String(last.text || ''));
  }

  function plural(n, word) {
    return n + ' ' + word + (n === 1 ? '' : 's');
  }

  /**
   * The foot of a draft: "342 words · 2 minutes to read", and beside Review how much it found.
   * `s` is { words, minutes, findings }. Not shown until there is something to read back.
   */
  function footLine(s) {
    var words = Math.max(0, Math.floor(Number(s && s.words) || 0));
    var minutes = Math.max(1, Math.floor(Number(s && s.minutes) || 0));
    var findings = Math.max(0, Math.floor(Number(s && s.findings) || 0));
    return {
      shown: words >= FOOT_FROM_WORDS,
      count: plural(words, 'word') + ' · ' + plural(minutes, 'minute') + ' to read',
      findings: findings ? plural(findings, 'thing') + ' worth a look' : ''
    };
  }

  var WriteOnQuietPage = {
    REST_AFTER_MS: REST_AFTER_MS,
    WAKE_AFTER_MS: WAKE_AFTER_MS,
    ROOM: ROOM,
    FOOT_FROM_WORDS: FOOT_FROM_WORDS,
    LENGTHS: LENGTHS,
    LENGTH_LABELS: LENGTH_LABELS,
    FOOT: FOOT,
    options: options,
    restAfter: restAfter,
    rest: rest,
    roomScroll: roomScroll,
    needsParagraphAfter: needsParagraphAfter,
    footLine: footLine
  };

  root.WriteOnQuietPage = WriteOnQuietPage;
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = WriteOnQuietPage;
  }
})(typeof globalThis !== 'undefined' ? globalThis : this);
