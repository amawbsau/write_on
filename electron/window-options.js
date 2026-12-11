'use strict';

// The desktop window's shape, decided in one place (slice 11 of docs/reviews/2026-12-11-ui-slices.md):
// the stored preferences in, the BrowserWindow options out. main.js adds the icon and the
// security settings (webPreferences), which stay there beside the checks on them.

/** The window's options: its place and size, and whether it shows a frame and menu bar. */
function windowOptions(prefs, bounds) {
  var b = bounds || {};
  var hidden = menuBarHidden(prefs);
  return {
    width: b.width || 1280,
    height: b.height || 860,
    x: b.x,
    y: b.y,
    minWidth: 720,
    minHeight: 520,
    title: 'Write_On',
    backgroundColor: '#080C1A',
    frame: !hidden,
    autoHideMenuBar: hidden
  };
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
  windowOptions: windowOptions,
  menuBarHidden: menuBarHidden,
  leavesFullScreen: leavesFullScreen,
  altMenuStep: altMenuStep
};
