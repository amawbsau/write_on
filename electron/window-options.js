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
    width: b.width || 1280,
    height: b.height || 860,
    x: b.x,
    y: b.y,
    minWidth: 720,
    minHeight: 520,
    title: 'Write_On',
    backgroundColor: SOLID_BACKGROUND,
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

/** Esc leaves full screen, as in a browser. */
function leavesFullScreen(input, isFullScreen) {
  return Boolean(isFullScreen) && input.type === 'keyDown' && input.key === 'Escape';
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

module.exports = {
  windowLook: windowLook,
  windowOptions: windowOptions,
  pageLook: pageLook,
  overlayColors: overlayColors,
  accentHex: accentHex,
  menuBarHidden: menuBarHidden,
  leavesFullScreen: leavesFullScreen,
  altMenuStep: altMenuStep
};
