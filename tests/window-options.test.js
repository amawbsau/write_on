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

test('Esc leaves full screen, and only when the window is full screen', function () {
  var esc = { type: 'keyDown', key: 'Escape' };
  assert.equal(W.leavesFullScreen(esc, true), true);
  assert.equal(W.leavesFullScreen(esc, false), false);
  assert.equal(W.leavesFullScreen({ type: 'keyUp', key: 'Escape' }, true), false);
  assert.equal(W.leavesFullScreen({ type: 'keyDown', key: 'a' }, true), false);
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
