'use strict';

// Settings in sections (slice 8 of docs/reviews/2026-12-11-ui-slices.md, mockup 5): how the arrow
// keys move along the section list.
var test = require('node:test');
var assert = require('node:assert/strict');
var View = require('../src/settings-view.js');

test('the arrow keys move along the section list and wrap; Home and End go to its ends', function () {
  assert.equal(View.tabAfter(0, 6, 'ArrowDown'), 1);
  assert.equal(View.tabAfter(0, 6, 'ArrowRight'), 1);
  assert.equal(View.tabAfter(5, 6, 'ArrowDown'), 0);
  assert.equal(View.tabAfter(2, 6, 'ArrowUp'), 1);
  assert.equal(View.tabAfter(2, 6, 'ArrowLeft'), 1);
  assert.equal(View.tabAfter(0, 6, 'ArrowUp'), 5);
  assert.equal(View.tabAfter(3, 6, 'Home'), 0);
  assert.equal(View.tabAfter(3, 6, 'End'), 5);
});

test('any other key, or an empty list, moves nowhere', function () {
  assert.equal(View.tabAfter(2, 6, 'Enter'), -1);
  assert.equal(View.tabAfter(2, 6, 'a'), -1);
  assert.equal(View.tabAfter(0, 0, 'ArrowDown'), -1);
});

// Slice 8b: Appearance shows themes as swatches and markers as examples, named by look.
var SOURCES = /37signals|jason|gwilym|tufte|marginalia|video|blog|default/i;

test('the themes are five swatches, each named by its look and with its paper, ink and accent', function () {
  assert.deepEqual(View.THEMES.map(function (t) { return t.id; }), ['light', 'dark', 'jason-midnight', 'gwilym-light', 'gwilym-dark']);
  assert.deepEqual(View.THEMES.map(function (t) { return t.name; }), ['Light, warm paper', 'Dark, warm paper', 'Dark, midnight blue', 'Light, ivory with red', 'Dark, charcoal with rose']);
  View.THEMES.forEach(function (t) {
    ['paper', 'ink', 'accent'].forEach(function (k) { assert.match(t[k], /^#[0-9a-f]{6}$/, t.id + ' ' + k); });
    assert.doesNotMatch(t.name, SOURCES);
    assert.match(t.name, /^(Light|Dark), /, t.id + ' says whether it is light or dark');
  });
  var papers = View.THEMES.map(function (t) { return t.paper; });
  assert.equal(new Set(papers).size, 5, 'five different papers');
});

// Slice 15: Midnight blue's swatch is the measured page, body ink and accent.
test('Midnight blue\'s swatch is its measured paper, ink and accent', function () {
  var midnight = View.THEMES.filter(function (t) { return t.id === 'jason-midnight'; })[0];
  assert.deepEqual([midnight.paper, midnight.ink, midnight.accent], ['#070a1e', '#ecc8b7', '#7f79cf']);
});

// DR7 (issue #21, the owner's yes of 14 December): three markers, not seven.
test('the markers are three examples, named plainly', function () {
  assert.deepEqual(View.MARKERS.map(function (m) { return m.id; }), ['squiggle', 'dotted', 'superscript']);
  assert.deepEqual(View.MARKERS.map(function (m) { return m.name; }), ['Squiggle and dots', 'Dotted underline', 'Small number only']);
  View.MARKERS.forEach(function (m) { assert.doesNotMatch(m.name, SOURCES); });
});

test('a stored marker draws as itself, a retired one as its nearest, anything else as none', function () {
  ['squiggle', 'dotted', 'superscript'].forEach(function (id) { assert.equal(View.markerDrawn(id), id); });
  assert.equal(View.markerDrawn('sketch'), 'squiggle', 'pen stroke draws as the squiggle');
  assert.equal(View.markerDrawn('pencil'), 'squiggle', 'pencil draws as the squiggle');
  assert.equal(View.markerDrawn('slip'), 'dotted', 'tinted slip draws as the dotted underline');
  assert.equal(View.markerDrawn('underline'), 'dotted', 'underline and wash draws as the dotted underline');
  ['feathered', '', undefined, null, 'constructor', 'toString'].forEach(function (id) {
    assert.equal(View.markerDrawn(id), '', String(id) + ' is no marker');
  });
});

// Slice 13: in the desktop app, "System" follows the system's light or dark.
test('"System" is Warm paper in light and Dark paper in dark; every other theme is itself', function () {
  assert.equal(View.SYSTEM_THEME.id, 'system');
  assert.equal(View.SYSTEM_THEME.name, 'Match the system');
  ['paper', 'ink', 'accent'].forEach(function (k) { assert.match(View.SYSTEM_THEME[k], /^#[0-9a-f]{6}$/); });
  assert.equal(View.resolveTheme('system', false), 'light');
  assert.equal(View.resolveTheme('system', true), 'dark');
  assert.equal(View.resolveTheme('gwilym-dark', false), 'gwilym-dark');
  assert.equal(View.resolveTheme('light', true), 'light');
});

// Slice DR12 (finding 12): on a phone the tabs are one row that scrolls sideways; the selected tab
// is brought into view with a little of its neighbour showing, and a tab already in view stays put.
test('scrollToShow brings a tab into a sideways row, and leaves one already in view', function () {
  assert.equal(View.scrollToShow(0, 300, 100, 80), 0, 'in view: unchanged');
  assert.equal(View.scrollToShow(0, 300, 400, 80), 400 + 80 - 300 + 24, 'past the right edge: its right edge in, with room');
  assert.equal(View.scrollToShow(200, 300, 100, 80), 100 - 24, 'before the left edge: its left edge in, with room');
  assert.equal(View.scrollToShow(200, 300, 10, 80), 0, 'never before the start');
});
