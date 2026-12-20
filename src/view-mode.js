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
  var MEANS = { write: 'text only', edits: 'your changes', review: 'everything', skim: 'what a skimmer sees' };

  // What each mode shows. Edits is the author's own changes; Review adds what the app found.
  var OWN = ['alternatives', 'ghosts', 'takes'];
  var FOUND = ['findings', 'spelling', 'lab'];
  var SHOWN = { write: [], edits: OWN, review: OWN.concat(FOUND), skim: [] };

  // The view each theme starts in comes from its row in SettingsView.THEMES (stream #189): Midnight
  // blue starts plain, as its reference does; the others show everything, as the page did before the modes.
  var SettingsView = root.WriteOnSettingsView || require('./settings-view.js');

  /** The modes offered: Skim joins the three while Skim view is on in Settings. */
  function modes(skimOn) {
    return skimOn ? WITH_SKIM : MODES;
  }

  /** A known mode, or null; Skim only while it is on. */
  function normalize(mode, skimOn) {
    return modes(skimOn).indexOf(mode) === -1 ? null : mode;
  }

  /** The mode in use: the stored one, else the theme's first-run mode, else Review. */
  function resolve(stored, theme, skimOn) {
    return normalize(stored, skimOn) || SettingsView.firstView(theme) || 'review';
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

  /** The switch's title: the mode on, what it shows, and the next press. */
  function switchTitle(mode, skimOn) {
    return 'View: ' + LABELS[mode] + ' (' + MEANS[mode] + '). Next: ' + LABELS[next(mode, skimOn)];
  }

  // Focus mode's dots (slice 16, U15): one per mode offered, DOT_STEP apart, DOT_EDGE in from each end.
  var DOT_STEP = 8.5;
  var DOT_EDGE = 4.5;

  /** Where focus mode's dots go: each mode's centre, and the width of the box that holds them. */
  function dots(skimOn) {
    var list = modes(skimOn);
    return {
      width: 2 * DOT_EDGE + DOT_STEP * (list.length - 1),
      dots: list.map(function (mode, i) { return { mode: mode, cx: DOT_EDGE + DOT_STEP * i }; })
    };
  }

  var WriteOnViewMode = {
    MODES: MODES,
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
    switchTitle: switchTitle,
    dots: dots
  };

  root.WriteOnViewMode = WriteOnViewMode;
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = WriteOnViewMode;
  }
})(typeof globalThis !== 'undefined' ? globalThis : this);
