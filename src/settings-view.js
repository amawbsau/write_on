/*
 * Write_On Settings view
 * How the arrow keys move along Settings' section list (docs/reviews/2026-12-11-ui-slices.md,
 * slice 8): the section list is a set of tabs, and the arrows, Home and End move between them.
 * And what Appearance offers (slice 8b): the themes as swatches and the alternative markers as
 * examples, each named by how it looks.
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
   * The themes, in the order shown: the stored id, the name, and the swatch's colours. Each name
   * says light or dark, then the paper and accent (slice L2); the ids stay, as people have them stored.
   */
  var THEMES = [
    { id: 'light', name: 'Light, warm paper', paper: '#faf8f5', ink: '#1c1b18', accent: '#c86d1f' },
    { id: 'dark', name: 'Dark, warm paper', paper: '#161513', ink: '#ece8e1', accent: '#e58e3c' },
    { id: 'jason-midnight', name: 'Dark, midnight blue', paper: '#070a1e', ink: '#ecc8b7', accent: '#7f79cf' },
    { id: 'gwilym-light', name: 'Light, ivory with red', paper: '#fffff8', ink: '#111111', accent: '#b22d2a' },
    { id: 'gwilym-dark', name: 'Dark, charcoal with rose', paper: '#161614', ink: '#eceae0', accent: '#d17f7d' }
  ];

  /**
   * "System" (slice 13, the desktop app only): Warm paper while the system is light, Dark paper
   * while it is dark. Its swatch is the one paper with the other's ink.
   */
  var SYSTEM_THEME = { id: 'system', name: 'Match the system', paper: '#faf8f5', ink: '#161513', accent: '#c86d1f' };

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

  var WriteOnSettingsView = {
    tabAfter: tabAfter,
    scrollToShow: scrollToShow,
    THEMES: THEMES,
    SYSTEM_THEME: SYSTEM_THEME,
    resolveTheme: resolveTheme,
    MARKERS: MARKERS,
    markerDrawn: markerDrawn
  };

  root.WriteOnSettingsView = WriteOnSettingsView;
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = WriteOnSettingsView;
  }
})(typeof globalThis !== 'undefined' ? globalThis : this);
