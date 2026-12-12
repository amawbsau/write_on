/*
 * Write_On View Mode
 * The three view modes (docs/reviews/2026-12-11-ui-slices.md, slice 16): one setting, for the
 * whole app, for how much markup the page shows. Write is the text only; Edits the author's own
 * changes (alternatives, ghosts, takes); Review everything, the Lab's and the checks' findings
 * included. Hiding never removes anything: the page's root carries one class the stylesheet reads.
 */
(function (root) {
  'use strict';

  var MODES = ['write', 'edits', 'review'];
  var LABELS = { write: 'Write', edits: 'Edits', review: 'Review' };
  var MEANS = { write: 'text only', edits: 'your changes', review: 'everything' };

  // What each mode shows. Edits is the author's own changes; Review adds what the app found.
  var OWN = ['alternatives', 'ghosts', 'takes'];
  var FOUND = ['findings', 'spelling', 'lab'];
  var SHOWN = { write: [], edits: OWN, review: OWN.concat(FOUND) };

  // Midnight blue starts plain, as its reference does; the other themes show everything, as the
  // page did before the modes.
  var FIRST_RUN = { 'jason-midnight': 'write' };

  /** A known mode, or null. */
  function normalize(mode) {
    return MODES.indexOf(mode) === -1 ? null : mode;
  }

  /** The mode in use: the stored one, else the theme's first-run mode, else Review. */
  function resolve(stored, theme) {
    return normalize(stored) || FIRST_RUN[theme] || 'review';
  }

  /** The mode after this one, for the shortcut and the switch: Write, Edits, Review, Write. */
  function next(mode) {
    var at = MODES.indexOf(mode);
    return MODES[(at + 1) % MODES.length];
  }

  function label(mode) {
    return LABELS[mode];
  }

  /** The class on the page's root for a mode. */
  function rootClass(mode) {
    return 'wo-mode-' + mode;
  }

  /** Whether a mode shows a kind of mark. */
  function shows(mode, mark) {
    return (SHOWN[mode] || []).indexOf(mark) !== -1;
  }

  /** Whether moving between two modes recomputes the findings: only on entering Review. */
  function recomputes(from, to) {
    return to === 'review' && from !== 'review';
  }

  /** The mode the Lab opens in: its findings show only in Review. */
  function forLab(mode) {
    return shows(mode, 'lab') ? mode : 'review';
  }

  /** The switch's title: the mode on, what it shows, and the next press. */
  function switchTitle(mode) {
    return 'View: ' + LABELS[mode] + ' (' + MEANS[mode] + '). Next: ' + LABELS[next(mode)];
  }

  var WriteOnViewMode = {
    MODES: MODES,
    ROOT_CLASSES: MODES.map(rootClass),
    normalize: normalize,
    resolve: resolve,
    next: next,
    label: label,
    rootClass: rootClass,
    shows: shows,
    recomputes: recomputes,
    forLab: forLab,
    switchTitle: switchTitle
  };

  root.WriteOnViewMode = WriteOnViewMode;
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = WriteOnViewMode;
  }
})(typeof globalThis !== 'undefined' ? globalThis : this);
