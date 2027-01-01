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

  // What each mode shows. Edits is the author's own changes; Review adds what the app found.
  // Spelling is the browser's own check of what is being typed, so every view the text is typed
  // in has it (F6, the owner's answer of 24 December); Settings' switch turns it off.
  var TYPED = ['spelling'];
  var OWN = ['alternatives', 'ghosts', 'takes'];
  var FOUND = ['findings', 'lab'];
  var SHOWN = { write: TYPED, edits: TYPED.concat(OWN), review: TYPED.concat(OWN, FOUND) };

  // Write is where every theme starts (FW-04, ADR 0067): nothing is counted or marked while a first
  // draft is being written. A view the writer chose is stored, and kept.
  var FIRST = 'write';

  /** A known mode, or null. */
  function normalize(mode) {
    return MODES.indexOf(mode) === -1 ? null : mode;
  }

  /** The mode in use: the one the writer chose (the stored one), else `first`, else Write. */
  function resolve(stored, first) {
    return normalize(stored) || normalize(first) || FIRST;
  }

  /** The mode after this one, for the shortcut and the switch: Write, Edits, Review, Write. */
  function next(mode) {
    return MODES[(MODES.indexOf(mode) + 1) % MODES.length];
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

  /**
   * Whether entering `mode` opens the Lab beside the page (FW-09; OQ-03 B, ADR 0068's amendment):
   * Review does, wherever it is entered. Not in focus mode, which is the page alone whatever the
   * view (OQ-08), and not at a launch on a phone, where the Lab would cover the page the writer came to.
   */
  function opensLab(mode, where) {
    var w = where || {};
    return mode === 'review' && !w.focus && !(w.launch && w.phone);
  }

  var WriteOnViewMode = {
    MODES: MODES,
    FIRST: FIRST,
    ROOT_CLASSES: MODES.map(rootClass),
    normalize: normalize,
    resolve: resolve,
    next: next,
    label: label,
    rootClass: rootClass,
    shows: shows,
    recomputes: recomputes,
    forLab: forLab,
    opensLab: opensLab,
  };

  root.WriteOnViewMode = WriteOnViewMode;
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = WriteOnViewMode;
  }
})(typeof globalThis !== 'undefined' ? globalThis : this);
