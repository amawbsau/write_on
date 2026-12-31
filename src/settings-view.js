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

  // The font, size and marker a theme brings when it is chosen (see pairsOnPick).
  var CREAM = { font: 'sans', fontSize: 19, highlight: 'squiggle' };
  var GWILYM = { font: 'alegreya', fontSize: 21, highlight: 'dotted' };
  // What the cut themes brought, by which a stored copy tells their face from one the writer chose.
  var WARM = { font: 'serif', fontSize: 19, highlight: 'squiggle' };
  var MIDNIGHT = { font: 'mono', fontSize: 20, highlight: 'squiggle' };

  /**
   * The themes, in the order shown (after SYSTEM_THEME), the look a new writer starts in first: the stored id, the name, and the swatch's colours. Each name
   * says light or dark, then the paper and accent (slice L2); the ids stay, as people have them stored.
   * What each theme brings is said here once (stream #189): whether it is dark (the page's
   * data-scheme, which the stylesheet's dark rules key on) and its font pairing.
   */
  var THEMES = [
    // The look of the owner's check-in and Tock (stream #309, ADR 0073): the swatch's accent is the
    // highlighter, since the theme's accent for controls is its ink.
    { id: 'tock-light', name: 'Light, cream with highlighter', paper: '#faf6ee', ink: '#1d1a16', accent: '#ffd75e',
      dark: false, pairs: CREAM },
    { id: 'tock-dark', name: 'Dark, umber with highlighter', paper: '#171512', ink: '#f3eee4', accent: '#ffd75e',
      dark: true, pairs: CREAM },
    { id: 'gwilym-light', name: 'Light, ivory with red', paper: '#fffff8', ink: '#111111', accent: '#b22d2a',
      dark: false, pairs: GWILYM },
    { id: 'gwilym-dark', name: 'Dark, charcoal with rose', paper: '#161614', ink: '#eceae0', accent: '#d17f7d',
      dark: true, pairs: GWILYM }
  ];

  /**
   * The themes no longer offered (the cut, ADR 0095). A stored one is left as stored until the writer
   * picks a theme, and is drawn meanwhile as `shown`, the check-in look of its lightness; `pairs` is
   * what it brought, which gives way to the shown look's.
   */
  var GONE_THEMES = {
    light: { shown: 'tock-light', pairs: WARM },
    dark: { shown: 'tock-dark', pairs: WARM },
    'jason-midnight': { shown: 'tock-dark', pairs: MIDNIGHT },
    'fizzy-light': { shown: 'tock-light', pairs: CREAM },
    'fizzy-dark': { shown: 'tock-dark', pairs: CREAM }
  };

  function isGone(id) {
    return Object.prototype.hasOwnProperty.call(GONE_THEMES, id);
  }

  /** The theme with this id, or null (System, a gone theme and anything unknown). */
  function themeFor(id) {
    return THEMES.filter(function (t) { return t.id === id; })[0] || null;
  }

  /** 'dark' or 'light': the page's data-scheme for a theme the page shows. */
  function scheme(id) {
    var theme = themeFor(id);
    return theme && theme.dark ? 'dark' : 'light';
  }

  /** The font, size and marker of the look an id is drawn in: a gone theme's stand-in, the check-in look for any unknown. */
  function pairsFor(id) {
    var theme = themeFor(resolveTheme(id, false));
    return Object.assign({}, theme ? theme.pairs : CREAM);
  }

  /** The face drawn: the stored one, save a gone theme's own, which gives way to the shown theme's. */
  function faceDrawn(id, font) {
    if (!isGone(id) || font !== GONE_THEMES[id].pairs.font) return font;
    return pairsFor(id).font;
  }

  /**
   * What picking a theme over the stored settings brings: its font, size and marker when they differ
   * from those of the look shown. Within one look the writer's own stay; only what a gone theme had
   * brought itself gives way.
   */
  function pairsOnPick(settings, nextId) {
    var was = pairsFor(settings.theme);
    var next = pairsFor(nextId);
    var keys = Object.keys(next);
    if (keys.some(function (k) { return was[k] !== next[k]; })) return next;
    var gives = {};
    if (!isGone(settings.theme)) return gives;
    var brought = GONE_THEMES[settings.theme].pairs;
    keys.forEach(function (k) { if (settings[k] === brought[k]) gives[k] = next[k]; });
    return gives;
  }

  /** The browser's colour (the theme-color meta) for a theme: its paper, the light check-in look's for any other. */
  function browserColour(id) {
    return (themeFor(id) || THEMES[0]).paper;
  }

  /**
   * The check-in look by the device's light or dark: what a new writer starts with, offered first
   * (ADR 0095). Its swatch is half the light paper and half the dark (`night`), its ink one that
   * shows on both.
   */
  var SYSTEM_THEME = { id: 'system', name: 'Match the device, cream or umber', paper: '#faf6ee', night: '#171512', ink: '#8a8172', accent: '#ffd75e' };

  /** Every theme id Settings offers, in its order: System, then the rows. */
  var THEME_IDS = [SYSTEM_THEME.id].concat(THEMES.map(function (t) { return t.id; }));

  /**
   * The ids that name a light and a dark row and follow the device between them: "System", and
   * `tock`, which a link asks for (ADR 0073) and which is never stored.
   */
  var FOLLOWS = { system: ['tock-light', 'tock-dark'], tock: ['tock-light', 'tock-dark'] };

  /** Whether a theme id follows the device's light or dark. */
  function followsDevice(id) {
    return Object.prototype.hasOwnProperty.call(FOLLOWS, id);
  }

  /** The theme the page shows for the one chosen: a gone one's stand-in, one that follows the device by its scheme, others as they are. */
  function resolveTheme(id, prefersDark) {
    if (isGone(id)) return resolveTheme(GONE_THEMES[id].shown, prefersDark);
    if (!followsDevice(id)) return id;
    return FOLLOWS[id][prefersDark ? 1 : 0];
  }

  /**
   * Whether a change of the theme shown, from `prev` to `next`, is eased (ADR 0073): only on a page
   * already drawn (`booted`), from one theme to another, where motion is welcome (`still` is false).
   */
  function eases(prev, next, page) {
    return Boolean(prev) && prev !== next && page.booted && !page.still;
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
    pairsOnPick: pairsOnPick,
    browserColour: browserColour,
    isGone: isGone,
    faceDrawn: faceDrawn,
    SYSTEM_THEME: SYSTEM_THEME,
    resolveTheme: resolveTheme,
    followsDevice: followsDevice,
    eases: eases,
    MARKERS: MARKERS,
    markerDrawn: markerDrawn,
    chromeStep: chromeStep
  };

  root.WriteOnSettingsView = WriteOnSettingsView;
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = WriteOnSettingsView;
  }
})(typeof globalThis !== 'undefined' ? globalThis : this);
