/*
 * Write_On Settings view
 * How the arrow keys move along Settings' section list (docs/reviews/2026-12-11-ui-slices.md,
 * slice 8): the section list is a set of tabs, and the arrows, Home and End move between them.
 * And what Appearance offers (slice 8b): the themes as swatches and the alternative markers as
 * examples, each named by how it looks. And which face Settings shows on a phone (ED-12, stream
 * #259): the list of sections, or one of them.
 */
(function (root) {
  'use strict';

  var STEPS = { ArrowDown: 1, ArrowRight: 1, ArrowUp: -1, ArrowLeft: -1 };

  /**
   * The section the key moves to from the one at index, in a list of count: the arrows step
   * and wrap, Home and End go to the ends. -1 for any other key or an empty list.
   */
  function tabAfter(index, count, key) {
    if (count < 1) return -1;
    if (key === 'Home') return 0;
    if (key === 'End') return count - 1;
    var step = STEPS[key];
    if (!step) return -1;
    return (index + step + count) % count;
  }

  var SCROLL_ROOM = 24;

  /**
   * Where a row that scrolls sideways (Settings' tabs on a phone, DR12) should be scrolled so the
   * item at itemLeft (itemWidth wide, in the row's own coordinates) shows, with a little of the
   * next one: unchanged when it already shows.
   */
  function scrollToShow(scrollLeft, viewWidth, itemLeft, itemWidth) {
    if (itemLeft < scrollLeft) return Math.max(0, itemLeft - SCROLL_ROOM);
    if (itemLeft + itemWidth > scrollLeft + viewWidth) return itemLeft + itemWidth - viewWidth + SCROLL_ROOM;
    return scrollLeft;
  }

  /**
   * Which face of Settings a phone shows (ED-12): 'list', its sections as rows, or 'section', the
   * one chosen with Back above it. It opens on the list, a choice shows the section and Back the
   * list again. Wider than a phone the list sits beside the section, so the face is always 'section'.
   */
  function face(event, onPhone) {
    if (!onPhone) return 'section';
    return event === 'open' || event === 'back' ? 'list' : 'section';
  }

  // The font, size and marker a theme brings when it is chosen (see pairsOnChange).
  var PLAIN = { font: 'serif', fontSize: 19, highlight: 'squiggle' };
  var GWILYM = { font: 'alegreya', fontSize: 21, highlight: 'dotted' };
  var MIDNIGHT = { font: 'mono', fontSize: 20, highlight: 'squiggle' };

  /**
   * The themes, in the order shown: the stored id, the name, and the swatch's colours. Each name
   * says light or dark, then the paper and accent (slice L2); the ids stay, as people have them stored.
   * What each theme brings is said here once (stream #189): whether it is dark (the page's
   * data-scheme, which the stylesheet's dark rules key on), its font pairing, the view it starts
   * in, and Midnight blue's own behaviour: the Lab as a menu (slice 15e), a take previewed as it's
   * typed (slice 15f) and the short count and leave button on a phone (U18, U19).
   */
  var THEMES = [
    { id: 'light', name: 'Light, warm paper', paper: '#faf8f5', ink: '#1c1b18', accent: '#c86d1f',
      dark: false, pairs: PLAIN, firstView: 'review' },
    { id: 'dark', name: 'Dark, warm paper', paper: '#161513', ink: '#ece8e1', accent: '#e58e3c',
      dark: true, pairs: PLAIN, firstView: 'review' },
    { id: 'jason-midnight', name: 'Dark, midnight blue', paper: '#070a1e', ink: '#ecc8b7', accent: '#7f79cf',
      dark: true, pairs: MIDNIGHT, firstView: 'write', labAsMenu: true, previewWhileTyping: true, compactOnPhone: true },
    { id: 'gwilym-light', name: 'Light, ivory with red', paper: '#fffff8', ink: '#111111', accent: '#b22d2a',
      dark: false, pairs: GWILYM, firstView: 'review' },
    { id: 'gwilym-dark', name: 'Dark, charcoal with rose', paper: '#161614', ink: '#eceae0', accent: '#d17f7d',
      dark: true, pairs: GWILYM, firstView: 'review' }
  ];

  /** The theme with this id, or null (System and anything unknown). */
  function themeFor(id) {
    return THEMES.filter(function (t) { return t.id === id; })[0] || null;
  }

  /** 'dark' or 'light': the page's data-scheme for a theme the page shows. */
  function scheme(id) {
    var theme = themeFor(id);
    return theme && theme.dark ? 'dark' : 'light';
  }

  /** The font, size and marker a theme brings; System's (Warm or Dark paper) are the plain ones. */
  function pairsFor(id) {
    var theme = themeFor(id);
    return Object.assign({}, theme ? theme.pairs : PLAIN);
  }

  /** What changing theme brings: the new theme's pairing when it differs from the old's, else null. */
  function pairsOnChange(prevId, nextId) {
    var was = pairsFor(prevId);
    var next = pairsFor(nextId);
    var same = Object.keys(next).every(function (k) { return was[k] === next[k]; });
    return same ? null : next;
  }

  /** The view a theme starts in before one is chosen (slice 16), or null for none of the five. */
  function firstView(id) {
    var theme = themeFor(id);
    return theme ? theme.firstView : null;
  }

  /** The browser's colour (the theme-color meta) for a theme: its paper, Warm paper's for any other. */
  function browserColour(id) {
    return (themeFor(id) || THEMES[0]).paper;
  }

  /** Whether a theme has one of its own behaviours (labAsMenu, previewWhileTyping, compactOnPhone). */
  function themeHas(id, flag) {
    var theme = themeFor(id);
    return Boolean(theme) && theme[flag] === true;
  }

  /**
   * "System" (slice 13, the desktop app only): Warm paper while the system is light, Dark paper
   * while it is dark. Its swatch is the one paper with the other's ink.
   */
  var SYSTEM_THEME = { id: 'system', name: 'Match the system', paper: '#faf8f5', ink: '#161513', accent: '#c86d1f' };

  /** Every theme id a writer may have stored: System, then the five. */
  var THEME_IDS = [SYSTEM_THEME.id].concat(THEMES.map(function (t) { return t.id; }));

  /** The theme the page shows for the one chosen: "System" by the system's scheme, others as they are. */
  function resolveTheme(id, prefersDark) {
    if (id !== SYSTEM_THEME.id) return id;
    return prefersDark ? 'dark' : 'light';
  }

  /**
   * The take markers, in the order shown: the stored id and the name. DR7 (issue #21, the owner's
   * yes of 14 December 2026) kept three of seven.
   */
  var MARKERS = [
    { id: 'squiggle', name: 'Squiggle and dots' },
    { id: 'dotted', name: 'Dotted underline' },
    { id: 'superscript', name: 'Small number only' }
  ];

  /**
   * The markers no longer offered, each drawn as the nearest kept. A stored choice of one is left
   * as stored until the writer picks another, so nothing is lost if they come back.
   */
  var RETIRED_MARKERS = { sketch: 'squiggle', pencil: 'squiggle', slip: 'dotted', underline: 'dotted' };

  /** The marker the page draws for a stored choice: itself, its nearest, or '' for none. */
  function markerDrawn(id) {
    var kept = MARKERS.some(function (m) { return m.id === id; });
    if (kept) return id;
    return Object.prototype.hasOwnProperty.call(RETIRED_MARKERS, id) ? RETIRED_MARKERS[id] : '';
  }

  /**
   * How many px the chrome's words grow for a page text of `fontSize` px (ED-13): none up to the
   * usual 19, then a step for every 2 px, so someone who raises one raises both. Never smaller.
   */
  function chromeStep(fontSize) {
    var size = Number(fontSize) || 19;
    return Math.max(0, Math.min(2, Math.floor((size - 18) / 2)));
  }

  var WriteOnSettingsView = {
    tabAfter: tabAfter,
    scrollToShow: scrollToShow,
    face: face,
    THEMES: THEMES,
    THEME_IDS: THEME_IDS,
    themeFor: themeFor,
    scheme: scheme,
    pairsFor: pairsFor,
    pairsOnChange: pairsOnChange,
    firstView: firstView,
    browserColour: browserColour,
    themeHas: themeHas,
    SYSTEM_THEME: SYSTEM_THEME,
    resolveTheme: resolveTheme,
    MARKERS: MARKERS,
    markerDrawn: markerDrawn,
    chromeStep: chromeStep
  };

  root.WriteOnSettingsView = WriteOnSettingsView;
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = WriteOnSettingsView;
  }
})(typeof globalThis !== 'undefined' ? globalThis : this);
