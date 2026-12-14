'use strict';

// The iPad full-screen tip (issue #21, slice U13): iPad Safari leaves element full screen when the
// keyboard comes up, so on an iPad the Full screen button also says how to get full screen that
// stays. Everywhere else, and when leaving full screen, nothing is said.
var test = require('node:test');
var assert = require('node:assert/strict');
var FullScreen = require('../src/full-screen.js');

var IPADOS_UA = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Safari/605.1.15';
var OLD_IPAD_UA = 'Mozilla/5.0 (iPad; CPU OS 12_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/12.1.2 Mobile/15E148 Safari/604.1';
var IPHONE_UA = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1';
var CHROME_UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';

function ipadSafari(extra) {
  return Object.assign({ navigator: { userAgent: IPADOS_UA, platform: 'MacIntel', maxTouchPoints: 5 } }, extra || {});
}

test('the tip is the owner\'s words', function () {
  assert.equal(FullScreen.TIP, 'On iPad, Add to Home Screen for full screen that stays while you type');
});

test('iPadOS Safari, which reports a Mac with touch points, gets the tip on entering full screen', function () {
  assert.equal(FullScreen.tip(ipadSafari(), true), FullScreen.TIP);
});

test('an older iPad that names itself in its user agent gets the tip too', function () {
  assert.equal(FullScreen.tip({ navigator: { userAgent: OLD_IPAD_UA, platform: 'iPad', maxTouchPoints: 5 } }, true), FullScreen.TIP);
});

test('leaving full screen says nothing', function () {
  assert.equal(FullScreen.tip(ipadSafari(), false), null);
});

test('a Mac with a trackpad (no touch points) gets no tip', function () {
  assert.equal(FullScreen.tip({ navigator: { userAgent: IPADOS_UA, platform: 'MacIntel', maxTouchPoints: 0 } }, true), null);
  assert.equal(FullScreen.tip({ navigator: { userAgent: IPADOS_UA, platform: 'MacIntel' } }, true), null);
});

test('the home-screen app, already full screen, gets no tip', function () {
  assert.equal(FullScreen.tip(ipadSafari({ navigator: { userAgent: IPADOS_UA, platform: 'MacIntel', maxTouchPoints: 5, standalone: true } }), true), null);
  assert.equal(FullScreen.tip(ipadSafari({ standaloneDisplay: true }), true), null);
});

test('Scriptable and the desktop app get no tip', function () {
  assert.equal(FullScreen.tip(ipadSafari({ scriptable: true }), true), null);
  assert.equal(FullScreen.tip(ipadSafari({ electron: true }), true), null);
});

test('other browsers and devices get no tip', function () {
  assert.equal(FullScreen.tip({ navigator: { userAgent: CHROME_UA, platform: 'Win32', maxTouchPoints: 10 } }, true), null);
  assert.equal(FullScreen.tip({ navigator: { userAgent: IPHONE_UA, platform: 'iPhone', maxTouchPoints: 5 } }, true), null);
});

test('a missing navigator, or one with missing fields, gets no tip', function () {
  assert.equal(FullScreen.tip({}, true), null);
  assert.equal(FullScreen.tip({ navigator: {} }, true), null);
});
