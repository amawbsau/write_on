/*
 * Write_On View Mode
 * The three view modes (docs/reviews/2026-12-11-ui-slices.md, slice 16): one setting, for the
 * whole app, for how much markup the page shows. Write is the text only; Edits the author's own
 * changes (alternatives, ghosts, takes); Review everything, the Lab's and the checks' findings
 * included. Hiding never removes anything: the page's root carries one class the stylesheet reads.
 * Skim (issue #42, slice CM5) is a fourth mode, offered only while Settings turns Skim view on: the
 * page gives way to what a skimmer sees (src/skim.js), and no marks.
 */
(function (root) {
  'use strict';

  var MODES = ['write', 'edits', 'review'];
  var SKIM = 'skim';
  var WITH_SKIM = MODES.concat(SKIM);
  var LABELS = { write: 'Write', edits: 'Edits', review: 'Review', skim: 'Skim' };

  // What each mode shows. Edits is the author's own changes; Review adds what the app found.
  // Spelling is the browser's own check of what is being typed, so every view the text is typed
  // in has it (F6, the owner's answer of 24 December); Settings' switch turns it off.
  var TYPED = ['spelling'];
  var OWN = ['alternatives', 'ghosts', 'takes'];
  var FOUND = ['findings', 'lab'];
  var SHOWN = { write: TYPED, edits: TYPED.concat(OWN), review: TYPED.concat(OWN, FOUND), skim: [] };

  // Write is where every theme starts (FW-04, ADR 0067): nothing is counted or marked while a first
  // draft is being written. A view the writer chose is stored, and kept.
  var FIRST = 'write';

  /** The modes offered: Skim joins the three while Skim view is on in Settings. */
  function modes(skimOn) {
    return skimOn ? WITH_SKIM : MODES;
  }

  /** A known mode, or null; Skim only while it is on. */
  function normalize(mode, skimOn) {
    return modes(skimOn).indexOf(mode) === -1 ? null : mode;
  }

  /** The mode in use: the one the writer chose (the stored one), else `first`, else Write. */
  function resolve(stored, skimOn, first) {
    return normalize(stored, skimOn) || normalize(first, false) || FIRST;
  }

  /** The mode after this one, for the shortcut and the switch: Write, Edits, Review, (Skim,) Write. */
  function next(mode, skimOn) {
    var list = modes(skimOn);
    var at = list.indexOf(mode);
    return list[(at + 1) % list.length];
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
    SKIM: SKIM,
    ROOT_CLASSES: WITH_SKIM.map(rootClass),
    modes: modes,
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
