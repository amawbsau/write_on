'use strict';

// The desktop window's shape (slice 11 of docs/reviews/2026-12-11-ui-slices.md): one setting hides
// the frame and the menu bar; Esc leaves full screen; Alt alone still shows the menu.
var test = require('node:test');
var assert = require('node:assert/strict');

var W = require('../electron/window-options.js');

test('a standard window has its frame and a menu bar that stays', function () {
  var opts = W.windowOptions({});
  assert.equal(opts.frame, true);
  assert.equal(opts.autoHideMenuBar, false);
  assert.equal(opts.width, 1280);
  assert.equal(opts.height, 860);
  assert.equal(opts.x, undefined);
  assert.equal(W.menuBarHidden({}), false);
});

test('hiding the window frame removes the frame and hides the menu bar', function () {
  var opts = W.windowOptions({ frameless: true });
  assert.equal(opts.frame, false);
  assert.equal(opts.autoHideMenuBar, true);
  assert.equal(W.menuBarHidden({ frameless: true }), true);
});

test('focus mode no longer touches the window: only the one setting does', function () {
  var opts = W.windowOptions({ minimalChrome: true });
  assert.equal(opts.frame, true);
  assert.equal(opts.autoHideMenuBar, false);
  assert.equal(W.menuBarHidden({ minimalChrome: true }), false);
});

test('a rebuilt window keeps the old one\'s place and size', function () {
  var opts = W.windowOptions({ frameless: true }, { x: 10, y: 20, width: 900, height: 700 });
  assert.deepEqual([opts.x, opts.y, opts.width, opts.height], [10, 20, 900, 700]);
  assert.equal(opts.minWidth, 720);
  assert.equal(opts.minHeight, 520);
});

test('the window is made hidden, for main to show once the page has drawn (EL-19)', function () {
  assert.equal(W.windowOptions({}, null).show, false);
  assert.equal(W.windowOptions({ frameless: true }, null).show, false);
  assert.equal(W.windowOptions({}, null, W.windowLook('win32', '10.0.22631')).show, false);
});

test('Esc in full screen is the page\'s to decide (EL-09): main has no rule for it', function () {
  assert.equal(W.leavesFullScreen, undefined);
});

test('Alt pressed and let go on its own shows the menu; Alt with another key does not', function () {
  var down = { type: 'keyDown', key: 'Alt' };
  var up = { type: 'keyUp', key: 'Alt' };
  var s = W.altMenuStep(false, down);
  assert.deepEqual(s, { armed: true, show: false });
  assert.deepEqual(W.altMenuStep(s.armed, up), { armed: false, show: true });

  s = W.altMenuStep(W.altMenuStep(false, down).armed, { type: 'keyDown', key: 'f', alt: true });
  assert.deepEqual(s, { armed: false, show: false });
  assert.deepEqual(W.altMenuStep(s.armed, up), { armed: false, show: false });

  assert.deepEqual(W.altMenuStep(false, { type: 'keyDown', key: 'Alt', control: true }), { armed: false, show: false });
  assert.deepEqual(W.altMenuStep(true, { type: 'keyUp', key: 'a' }), { armed: true, show: false });
});

// Slice 13: the Windows look. Win-only options are decided from the platform given, so these run
// on any machine.
var WIN11 = W.windowLook('win32', '10.0.22631');
var WIN10 = W.windowLook('win32', '10.0.19045');
var LINUX = W.windowLook('linux', '6.8.0');

test('Windows 11 gets the title bar overlay and Mica; Windows 10 the overlay only; elsewhere neither', function () {
  assert.deepEqual(WIN11, { windows: true, titleBarOverlay: true, mica: true });
  assert.deepEqual(WIN10, { windows: true, titleBarOverlay: true, mica: false });
  assert.deepEqual(LINUX, { windows: false, titleBarOverlay: false, mica: false });
  assert.deepEqual(W.windowLook('darwin', '24.1.0'), LINUX);
  assert.deepEqual(W.windowLook('win32', ''), WIN10, 'an unreadable release is not taken for Windows 11');
});

test('on Windows 11 the window hides its title bar, keeps the caption buttons and shows Mica', function () {
  var opts = W.windowOptions({}, null, WIN11);
  assert.equal(opts.frame, true);
  assert.equal(opts.titleBarStyle, 'hidden');
  assert.deepEqual(opts.titleBarOverlay, { color: '#00000000', symbolColor: '#1c1b18', height: 52 });
  assert.equal(opts.backgroundMaterial, 'mica');
  assert.equal(opts.backgroundColor, '#00000000', 'transparent, so the Mica shows through');
  assert.equal(opts.autoHideMenuBar, true, 'no menu bar under a hidden title bar: Alt brings the menu');
});

test('on Windows 10 the overlay comes with a solid background', function () {
  var opts = W.windowOptions({}, null, WIN10);
  assert.equal(opts.titleBarStyle, 'hidden');
  assert.equal(opts.backgroundMaterial, undefined);
  assert.equal(opts.backgroundColor, '#080C1A');
});

test('elsewhere the window is as before: no overlay, no Mica, a solid background', function () {
  var opts = W.windowOptions({}, null, LINUX);
  assert.deepEqual(opts, W.windowOptions({}));
  assert.equal(opts.titleBarStyle, undefined);
  assert.equal(opts.titleBarOverlay, undefined);
  assert.equal(opts.backgroundMaterial, undefined);
  assert.equal(opts.backgroundColor, '#080C1A');
});

test('hiding the window frame wins over the Windows title bar: only the page shows', function () {
  var opts = W.windowOptions({ frameless: true }, null, WIN11);
  assert.equal(opts.frame, false);
  assert.equal(opts.autoHideMenuBar, true);
  assert.equal(opts.titleBarStyle, undefined);
  assert.equal(opts.titleBarOverlay, undefined);
  assert.equal(opts.backgroundMaterial, undefined);
  assert.equal(opts.backgroundColor, '#080C1A');
});

test('the look the page is told follows the options the window was made with', function () {
  assert.deepEqual(W.pageLook(W.windowOptions({}, null, WIN11), WIN11), { windows: true, titleBarOverlay: true, mica: true });
  assert.deepEqual(W.pageLook(W.windowOptions({ frameless: true }, null, WIN11), WIN11), { windows: true, titleBarOverlay: false, mica: false });
  assert.deepEqual(W.pageLook(W.windowOptions({}), LINUX), { windows: false, titleBarOverlay: false, mica: false });
});

test('the caption buttons take the theme\'s colours, and only well-formed ones', function () {
  assert.deepEqual(W.overlayColors({ color: '#00000000', symbolColor: '#ECE8E1' }), { color: '#00000000', symbolColor: '#ECE8E1', height: 52 });
  assert.deepEqual(W.overlayColors({ color: '#161513', symbolColor: '#ece8e1' }), { color: '#161513', symbolColor: '#ece8e1', height: 52 });
  assert.equal(W.overlayColors({ color: 'red', symbolColor: '#ece8e1' }), null);
  assert.equal(W.overlayColors({ color: '#000', symbolColor: 'url(x)' }), null);
  assert.equal(W.overlayColors(null), null);
});

test('the system accent colour arrives as a CSS colour, or not at all', function () {
  assert.equal(W.accentHex('0078d4ff'), '#0078d4');
  assert.equal(W.accentHex('#0078D4'), '#0078d4');
  assert.equal(W.accentHex(''), null);
  assert.equal(W.accentHex('nope'), null);
  assert.equal(W.accentHex(undefined), null);
});

// EL-15 (ADR 0043): the window's place is remembered, and no window opens larger than the screen.
var LAPTOP = { x: 0, y: 0, width: 1366, height: 728 };
var DESK = { x: 0, y: 0, width: 1920, height: 1040 };
var SECOND = { x: 1920, y: 0, width: 1280, height: 984 };

test('a first window is the standard size where the screen has room, and left to be centred', function () {
  assert.deepEqual(W.windowBounds({}, null, { primary: DESK, all: [DESK] }), { width: 1280, height: 860 });
});

test('a first window is no larger than the display\'s work area', function () {
  assert.deepEqual(W.windowBounds({}, null, { primary: LAPTOP, all: [LAPTOP] }), { width: 1280, height: 728 });
  assert.deepEqual(W.windowBounds(null, null, { primary: { x: 0, y: 0, width: 1024, height: 600 }, all: [] }), { width: 1024, height: 600 });
});

test('the remembered bounds are restored where they still fall on a display', function () {
  var prefs = { bounds: { x: 40, y: 30, width: 900, height: 640 } };
  assert.deepEqual(W.windowBounds(prefs, null, { primary: DESK, all: [DESK, SECOND] }), { x: 40, y: 30, width: 900, height: 640 });
  var onSecond = { bounds: { x: 2000, y: 100, width: 900, height: 640 } };
  assert.deepEqual(W.windowBounds(onSecond, null, { primary: DESK, all: [DESK, SECOND] }), { x: 2000, y: 100, width: 900, height: 640 });
});

test('bounds on a display that has gone keep their size and are centred on the main one', function () {
  var prefs = { bounds: { x: 2000, y: 100, width: 900, height: 640 } };
  assert.deepEqual(W.windowBounds(prefs, null, { primary: DESK, all: [DESK] }), { width: 900, height: 640 });
});

test('a sliver left on a display is not enough: the window must be reachable', function () {
  var prefs = { bounds: { x: 1900, y: 100, width: 900, height: 640 } };
  assert.deepEqual(W.windowBounds(prefs, null, { primary: DESK, all: [DESK] }), { width: 900, height: 640 });
  var below = { bounds: { x: 100, y: 1000, width: 900, height: 640 } };
  assert.deepEqual(W.windowBounds(below, null, { primary: DESK, all: [DESK] }), { width: 900, height: 640 });
});

test('bounds from a larger screen are cut to the display they fall on', function () {
  var prefs = { bounds: { x: 20, y: 10, width: 1800, height: 1000 } };
  assert.deepEqual(W.windowBounds(prefs, null, { primary: LAPTOP, all: [LAPTOP] }), { x: 0, y: 0, width: 1366, height: 728 });
  var wide = { bounds: { x: 20, y: 10, width: 1800, height: 600 } };
  assert.deepEqual(W.windowBounds(wide, null, { primary: LAPTOP, all: [LAPTOP] }), { x: 0, y: 10, width: 1366, height: 600 });
});

test('stored bounds that are not four numbers are ignored', function () {
  var displays = { primary: DESK, all: [DESK] };
  [{ bounds: 'big' }, { bounds: { x: 0, y: 0, width: 'a', height: 5 } }, { bounds: { x: 0, y: 0, width: 0, height: 600 } },
    { bounds: { x: NaN, y: 0, width: 900, height: 600 } }, { bounds: { width: 900, height: 600 } }].forEach(function (prefs) {
    assert.deepEqual(W.windowBounds(prefs, null, displays), { width: 1280, height: 860 });
  });
});

test('a window rebuilt in place (the frameless switch) takes the bounds it is given', function () {
  var given = { x: 5, y: 6, width: 800, height: 600 };
  assert.deepEqual(W.windowBounds({ bounds: { x: 40, y: 30, width: 900, height: 640 } }, given, { primary: DESK, all: [DESK] }), given);
});

test('with no display told, the size stands as it is', function () {
  assert.deepEqual(W.windowBounds({}), { width: 1280, height: 860 });
  assert.deepEqual(W.windowBounds({ bounds: { x: 40, y: 30, width: 900, height: 640 } }), { width: 900, height: 640 });
});

test('what is kept of a window: its bounds when not maximised, in whole pixels, and whether it was maximised', function () {
  assert.deepEqual(W.storedWindowState({ x: 40.4, y: 30, width: 900.6, height: 640, extra: 1 }, false),
    { bounds: { x: 40, y: 30, width: 901, height: 640 }, maximized: false });
  assert.deepEqual(W.storedWindowState({ x: 0, y: 0, width: 900, height: 640 }, 1).maximized, true);
});

test('bounds that cannot be read keep only the maximised flag, so the old ones stay', function () {
  assert.deepEqual(W.storedWindowState(null, true), { maximized: true });
  assert.deepEqual(W.storedWindowState({ x: 0, y: 0, width: 0, height: 0 }, false), { maximized: false });
});

test('the window options take the bounds worked out for them', function () {
  var opts = W.windowOptions({}, W.windowBounds({ bounds: { x: 40, y: 30, width: 900, height: 640 } }, null, { primary: DESK, all: [DESK] }));
  assert.equal(opts.x, 40);
  assert.equal(opts.y, 30);
  assert.equal(opts.width, 900);
  assert.equal(opts.height, 640);
});

// Slice D6 (stream #259, ADR 0060): zoom in steps that can be said (EL-16), and the goal on the taskbar icon (EE-05).
test('zoom moves a step at a time between 50 % and 300 %, from wherever it was', function () {
  assert.equal(W.zoomStep(1, 1), 110);
  assert.equal(W.zoomStep(1.1, 1), 125);
  assert.equal(W.zoomStep(1.25, -1), 110);
  assert.equal(W.zoomStep(1, -1), 90);
  assert.equal(W.zoomStep(1.0954, 1), 125, 'an old half level (109.5 %) counts as 110');
  assert.equal(W.zoomStep(1.2, 1), 125, 'between steps, the next one up');
  assert.equal(W.zoomStep(1.2, -1), 110, 'or down');
  assert.equal(W.zoomStep(3, 1), 300, 'never past the top');
  assert.equal(W.zoomStep(5.16, 1), 300);
  assert.equal(W.zoomStep(0.5, -1), 50, 'nor the bottom');
  assert.equal(W.zoomStep(0.25, -1), 50);
  assert.equal(W.zoomStep(2.5, 0), 100, 'no direction is actual size');
  assert.equal(W.zoomStep(undefined, 1), 110);
});

test('the goal\'s fraction is the progress bar\'s while the goal is under way; anything else clears it', function () {
  assert.equal(W.progressValue(0.4), 0.4);
  assert.equal(W.progressValue(0), 0);
  [1, 1.5, -1, -0.1, NaN, Infinity, '0.5', null, undefined, { fraction: 0.5 }].forEach(function (off) {
    assert.equal(W.progressValue(off), -1, String(off));
  });
});
