'use strict';

// The desktop window's shape, decided in one place (slice 11 of docs/reviews/2026-12-11-ui-slices.md):
// the stored preferences in, the BrowserWindow options out. main.js adds the icon and the
// security settings (webPreferences), which stay there beside the checks on them.
// Slice 13 adds the Windows look: the platform is given, never read here, so it is tested anywhere.

var SOLID_BACKGROUND = '#080C1A';
var CLEAR = '#00000000';
var TITLE_BAR_HEIGHT = 52; // the toolbar's height (.wo-topbar)
var FIRST_MICA_BUILD = 22621; // Windows 11 22H2, where Electron's backgroundMaterial works
var STANDARD_LOOK = { windows: false, titleBarOverlay: false, mica: false };
var STANDARD_SIZE = { width: 1280, height: 860 };
var MIN_ON_DISPLAY = 100; // px of the window, each way, that must be on a display for it to be reachable

/** What the platform offers: Windows draws caption buttons over the page; Windows 11 adds Mica. */
function windowLook(platform, release) {
  if (platform !== 'win32') return STANDARD_LOOK;
  var build = Number(String(release || '').split('.')[2]) || 0;
  return { windows: true, titleBarOverlay: true, mica: build >= FIRST_MICA_BUILD };
}

/**
 * The window's options: its place and size, whether it shows a frame and menu bar, and on Windows
 * the title bar overlay and Mica. Hiding the frame wins over both: only the page shows.
 */
function windowOptions(prefs, bounds, look) {
  var b = bounds || {};
  var l = look || STANDARD_LOOK;
  var hidden = menuBarHidden(prefs);
  var opts = {
    width: b.width || STANDARD_SIZE.width,
    height: b.height || STANDARD_SIZE.height,
    x: b.x,
    y: b.y,
    minWidth: 720,
    minHeight: 520,
    title: 'drafti.ng',
    backgroundColor: SOLID_BACKGROUND,
    // Made hidden: main shows it once the page has drawn, so no theme opens on this colour (EL-19).
    show: false,
    frame: !hidden,
    autoHideMenuBar: hidden
  };
  if (hidden) return opts;
  if (l.titleBarOverlay) {
    opts.titleBarStyle = 'hidden';
    opts.titleBarOverlay = { color: CLEAR, symbolColor: '#1c1b18', height: TITLE_BAR_HEIGHT };
    opts.autoHideMenuBar = true;
  }
  if (l.mica) {
    opts.backgroundMaterial = 'mica';
    opts.backgroundColor = CLEAR;
  }
  return opts;
}

function isSize(n) {
  return typeof n === 'number' && isFinite(n) && n > 0;
}

function isPlace(n) {
  return typeof n === 'number' && isFinite(n);
}

/** Stored bounds as four whole numbers, or null if they are not bounds. */
function readBounds(b) {
  if (!b || !isPlace(b.x) || !isPlace(b.y) || !isSize(b.width) || !isSize(b.height)) return null;
  return { x: Math.round(b.x), y: Math.round(b.y), width: Math.round(b.width), height: Math.round(b.height) };
}

function overlap(aStart, aLength, bStart, bLength) {
  return Math.min(aStart + aLength, bStart + bLength) - Math.max(aStart, bStart);
}

/** The first work area that holds enough of the bounds to reach the window, or null. */
function displayHolding(b, workAreas) {
  return (workAreas || []).filter(function (area) {
    return overlap(b.x, b.width, area.x, area.width) >= MIN_ON_DISPLAY &&
      overlap(b.y, b.height, area.y, area.height) >= MIN_ON_DISPLAY;
  })[0] || null;
}

/** One axis within a work area: a length longer than the area's starts where the area does. */
function within(start, length, areaStart, areaLength) {
  return length > areaLength ? { start: areaStart, length: areaLength } : { start: start, length: length };
}

/**
 * Where a new window opens (EL-15, ADR 0043). `displays` is { primary, all }: work areas, given by
 * main. A window rebuilt in place takes the bounds it is given. Remembered bounds are restored
 * where they still fall on a display, cut to it; otherwise the remembered (or standard) size, no
 * larger than the main display's work area, with no place, which centres it.
 */
function windowBounds(prefs, explicitBounds, displays) {
  if (explicitBounds) return explicitBounds;
  var d = displays || {};
  var stored = readBounds(prefs && prefs.bounds);
  var home = stored && displayHolding(stored, d.all);
  if (home) {
    var across = within(stored.x, stored.width, home.x, home.width);
    var down = within(stored.y, stored.height, home.y, home.height);
    return { x: across.start, y: down.start, width: across.length, height: down.length };
  }
  var size = stored || STANDARD_SIZE;
  var area = d.primary || size;
  return { width: Math.min(size.width, area.width), height: Math.min(size.height, area.height) };
}

/**
 * What window-prefs.json keeps of a closing window: its bounds when not maximised and whether it
 * was maximised. Bounds that cannot be read are left out, so the ones already stored stay.
 */
function storedWindowState(normalBounds, maximized) {
  var state = { maximized: Boolean(maximized) };
  var bounds = readBounds(normalBounds);
  if (bounds) state.bounds = bounds;
  return state;
}

/** The look the page is told, from the options its window was made with. */
function pageLook(opts, look) {
  return {
    windows: Boolean(look && look.windows),
    titleBarOverlay: Boolean(opts.titleBarOverlay),
    mica: opts.backgroundMaterial === 'mica'
  };
}

var HEX_COLOUR = /^#(?:[0-9a-f]{3}|[0-9a-f]{6}|[0-9a-f]{8})$/i;

/** The caption buttons' colours as the page asks for them, or null if either is not a colour. */
function overlayColors(req) {
  var r = req || {};
  if (!HEX_COLOUR.test(r.color) || !HEX_COLOUR.test(r.symbolColor)) return null;
  return { color: r.color, symbolColor: r.symbolColor, height: TITLE_BAR_HEIGHT };
}

/** The system accent ("RRGGBBAA" from Electron) as a CSS colour, or null. */
function accentHex(raw) {
  var m = /^#?([0-9a-f]{6})(?:[0-9a-f]{2})?$/i.exec(String(raw || ''));
  return m ? '#' + m[1].toLowerCase() : null;
}

/** "Hide window frame and menu bar" (stored as `frameless`) is the one setting that hides both. */
function menuBarHidden(prefs) {
  return Boolean(prefs && prefs.frameless);
}

/**
 * Alt pressed and let go with no other key shows the menu, as it does above a hidden menu bar.
 * `armed` is true while Alt is down on its own; the step gives the next `armed` and whether to show.
 */
function altMenuStep(armed, input) {
  var isAlt = input.key === 'Alt';
  if (input.type === 'keyDown') {
    return { armed: isAlt && !input.control && !input.shift && !input.meta, show: false };
  }
  if (input.type === 'keyUp' && isAlt) return { armed: false, show: armed };
  return { armed: armed, show: false };
}

// The zoom levels a step moves between, as browsers have them (EL-16): each is said as it is reached.
var ZOOM_STEPS = [50, 67, 75, 80, 90, 100, 110, 125, 150, 175, 200, 250, 300];

/**
 * The zoom, as a percentage, one step in (`direction` above 0) or out (below 0) from `factor`
 * (1 is 100 %), never past the ends; with no direction, 100.
 */
function zoomStep(factor, direction) {
  var now = Math.round((Number(factor) || 1) * 100);
  if (!direction) return 100;
  var beyond = ZOOM_STEPS.filter(function (step) { return direction > 0 ? step > now : step < now; });
  if (!beyond.length) return direction > 0 ? ZOOM_STEPS[ZOOM_STEPS.length - 1] : ZOOM_STEPS[0];
  return direction > 0 ? beyond[0] : beyond[beyond.length - 1];
}

/**
 * What the page's goal fraction means for the window's progress bar (EE-05): the fraction while
 * the day's goal is under way, -1 (no bar) for anything else: the goal met, off, or not a number.
 */
function progressValue(fraction) {
  return typeof fraction === 'number' && fraction >= 0 && fraction < 1 ? fraction : -1;
}

module.exports = {
  zoomStep: zoomStep,
  progressValue: progressValue,
  windowLook: windowLook,
  windowOptions: windowOptions,
  windowBounds: windowBounds,
  storedWindowState: storedWindowState,
  pageLook: pageLook,
  overlayColors: overlayColors,
  accentHex: accentHex,
  menuBarHidden: menuBarHidden,
  altMenuStep: altMenuStep
};
