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

// Slice 8b: Appearance shows themes as swatches, named by look.
var SOURCES = /37signals|jason|gwilym|tufte|marginalia|video|blog|default|tock|check-in/i;

test('the themes are four swatches, each named by its look and with its paper, ink and accent', function () {
  assert.deepEqual(View.THEMES.map(function (t) { return t.id; }), ['tock-light', 'tock-dark', 'gwilym-light', 'gwilym-dark']);
  assert.deepEqual(View.THEMES.map(function (t) { return t.name; }), ['Light, cream with highlighter', 'Dark, umber with highlighter', 'Light, ivory with red', 'Dark, charcoal with rose']);
  View.THEMES.forEach(function (t) {
    ['paper', 'ink', 'accent'].forEach(function (k) { assert.match(t[k], /^#[0-9a-f]{6}$/, t.id + ' ' + k); });
    assert.doesNotMatch(t.name, SOURCES);
    assert.match(t.name, /^(Light|Dark), /, t.id + ' says whether it is light or dark');
  });
  var papers = View.THEMES.map(function (t) { return t.paper; });
  assert.equal(new Set(papers).size, 4, 'four different papers');
});

// Slice 13: "System" follows the system's light or dark.
test('"System" is the check-in look, by the device\'s light or dark; every other theme is itself', function () {
  assert.equal(View.SYSTEM_THEME.id, 'system');
  assert.equal(View.SYSTEM_THEME.name, 'Match the device, cream or umber');
  ['paper', 'night', 'ink', 'accent'].forEach(function (k) { assert.match(View.SYSTEM_THEME[k], /^#[0-9a-f]{6}$/); });
  assert.equal(View.resolveTheme('system', false), 'tock-light');
  assert.equal(View.resolveTheme('system', true), 'tock-dark');
  assert.equal(View.resolveTheme('gwilym-dark', false), 'gwilym-dark');
});

// Stream #309, T2 (ADR 0073): the cream theme is two rows, light and dark, as the others are; and
// `tock` names the pair for a visit from the check-in, which follows the device as System does.
test('"tock" follows the device to the cream theme\'s light or dark row; it is not a stored theme', function () {
  assert.equal(View.resolveTheme('tock', false), 'tock-light');
  assert.equal(View.resolveTheme('tock', true), 'tock-dark');
  assert.equal(View.resolveTheme('tock-dark', false), 'tock-dark', 'a row chosen in Settings stays as chosen');
  assert.deepEqual(['system', 'tock', 'tock-light', 'light', 'nonsense', undefined, 'constructor'].map(View.followsDevice),
    [true, true, false, false, false, false, false]);
  assert.equal(View.THEME_IDS.indexOf('tock'), -1);
  assert.deepEqual(View.pairsFor('tock'), CREAM, 'the pairing of the rows it resolves to');
});

test('the cream theme\'s swatches are its paper and ink, with the highlighter as the accent', function () {
  var rows = View.THEMES.slice(0, 2).map(function (t) { return [t.paper, t.ink, t.accent]; });
  assert.deepEqual(rows, [['#faf6ee', '#1d1a16', '#ffd75e'], ['#171512', '#f3eee4', '#ffd75e']]);
});

// Slice DR12 (finding 12): on a phone the tabs are one row that scrolls sideways; the selected tab
// is brought into view with a little of its neighbour showing, and a tab already in view stays put.
test('scrollToShow brings a tab into a sideways row, and leaves one already in view', function () {
  assert.equal(View.scrollToShow(0, 300, 100, 80), 0, 'in view: unchanged');
  assert.equal(View.scrollToShow(0, 300, 400, 80), 400 + 80 - 300 + 24, 'past the right edge: its right edge in, with room');
  assert.equal(View.scrollToShow(200, 300, 100, 80), 100 - 24, 'before the left edge: its left edge in, with room');
  assert.equal(View.scrollToShow(200, 300, 10, 80), 0, 'never before the start');
});

// Stream #189, slice 4 (`themes`): the table says what each theme brings, and the rest of the app
// reads it from here instead of naming theme ids.
var IDS = ['tock-light', 'tock-dark', 'gwilym-light', 'gwilym-dark'];
var GWILYM = { font: 'alegreya', fontSize: 21, highlight: 'dotted' };
var CREAM = { font: 'sans', fontSize: 19, highlight: 'squiggle' };

test('each theme says whether it is dark, and the page\'s scheme follows it', function () {
  assert.deepEqual(View.THEMES.map(function (t) { return t.dark; }), [false, true, false, true]);
  View.THEMES.forEach(function (t) {
    assert.equal(t.dark, /^Dark, /.test(t.name), t.id + ': its name and its darkness agree');
  });
  assert.deepEqual(IDS.map(View.scheme), ['light', 'dark', 'light', 'dark']);
  assert.equal(View.scheme('system'), 'light', 'unresolved, as a theme no one knows');
  assert.equal(View.scheme('nonsense'), 'light');
});

test('the stored theme ids are System and the four, in the order offered', function () {
  assert.deepEqual(View.THEME_IDS, ['system'].concat(IDS));
});

test('each theme has its typeface, text size and marker', function () {
  assert.deepEqual(View.THEMES.map(function (t) { return t.pairs; }), [CREAM, CREAM, GWILYM, GWILYM]);
  assert.deepEqual(View.pairsFor('system'), CREAM, 'System is the check-in look, light or dark');
  assert.deepEqual(View.pairsFor(undefined), CREAM);
  View.pairsFor('gwilym-light').font = 'changed';
  assert.equal(View.pairsFor('gwilym-light').font, 'alegreya', 'what it gives is a copy');
});

test('picking a theme brings its text size when it differs from that of the look shown', function () {
  function pick(theme, next, size) { return View.sizeOnPick({ theme: theme, fontSize: size }, next); }
  assert.equal(pick('tock-light', 'tock-dark', 23), 23, 'cream to umber keeps the writer\'s size');
  assert.equal(pick('gwilym-light', 'gwilym-dark', 17), 17);
  assert.equal(pick('system', 'tock-light', 23), 23);
  assert.equal(pick('tock-dark', 'system', 15), 15);
  assert.equal(pick('tock-light', 'gwilym-light', 23), 21);
  assert.equal(pick('system', 'gwilym-dark', 19), 21);
  assert.equal(pick('gwilym-light', 'system', 23), 19);
  assert.equal(pick(undefined, 'gwilym-light', 19), 21);
  assert.equal(pick('jason-midnight', 'gwilym-light', 20), 21);
});

test('picking the look a gone theme is drawn in keeps the writer\'s size, save the one that theme had brought', function () {
  assert.equal(View.sizeOnPick({ theme: 'light', fontSize: 19 }, 'tock-light'), 19);
  assert.equal(View.sizeOnPick({ theme: 'light', fontSize: 23 }, 'tock-dark'), 23);
  assert.equal(View.sizeOnPick({ theme: 'dark', fontSize: 20 }, 'system'), 20);
  assert.equal(View.sizeOnPick({ theme: 'fizzy-dark', fontSize: 20 }, 'tock-dark'), 20);
  assert.equal(View.sizeOnPick({ theme: 'jason-midnight', fontSize: 20 }, 'tock-dark'), 19);
  assert.equal(View.sizeOnPick({ theme: 'jason-midnight', fontSize: 23 }, 'tock-dark'), 23);
});

test('no theme names a view to start in: Write is where every theme starts (FW-04)', function () {
  assert.deepEqual(View.THEMES.filter(function (t) { return 'firstView' in t; }), []);
  assert.equal(View.firstView, undefined);
});

test('the browser\'s colour for each theme is its paper, the light check-in look\'s for any other', function () {
  assert.deepEqual(IDS.map(View.browserColour), ['#faf6ee', '#171512', '#fffff8', '#161614']);
  assert.equal(View.browserColour('system'), '#faf6ee');
  assert.equal(View.browserColour('nonsense'), '#faf6ee');
});

// The cut, removals 16 to 18: a stored theme that is gone is drawn as the check-in look of its
// lightness, whatever the device, until the writer picks one.
test('each gone theme is drawn as the check-in look of its lightness, with that look\'s typeface and marker', function () {
  var gone = { light: 'tock-light', dark: 'tock-dark', 'jason-midnight': 'tock-dark', 'fizzy-light': 'tock-light', 'fizzy-dark': 'tock-dark' };
  Object.keys(gone).forEach(function (id) {
    assert.equal(View.themeFor(id), null, id);
    assert.equal(View.THEME_IDS.indexOf(id), -1, id);
    assert.equal(View.isGone(id), true, id);
    assert.equal(View.resolveTheme(id, false), gone[id]);
    assert.equal(View.resolveTheme(id, true), gone[id]);
    assert.deepEqual(View.pairsFor(id), CREAM, id);
  });
  ['tock-light', 'system', 'toString', undefined].forEach(function (id) { assert.equal(View.isGone(id), false, String(id)); });
});

// ED-12 A (stream #259): on a phone Settings is a list of its sections first; a tap opens one and
// Back returns. Wider, the list sits beside the section, so the section is always the face.
test('face: a phone opens Settings on the list, a choice shows the section, Back the list again', function () {
  assert.equal(View.face('open', true), 'list', 'a phone opens on the list');
  assert.equal(View.face('open', false), 'section', 'wider, the section shows beside the list');
  assert.equal(View.face('choose', true), 'section');
  assert.equal(View.face('choose', false), 'section');
  assert.equal(View.face('back', true), 'list');
  assert.equal(View.face('back', false), 'section', 'wider there is nowhere to go back to');
  assert.equal(View.face('anything else', true), 'section');
});

test('ED-13: the chrome grows a step for every 2 px of page text over the usual, and never shrinks', function () {
  var steps = [15, 16, 17, 18, 19, 20, 21, 22, 23].map(View.chromeStep);
  assert.deepEqual(steps, [0, 0, 0, 0, 0, 1, 1, 2, 2]);
  assert.equal(View.chromeStep(undefined), 0, 'no stored size is the usual one');
  assert.equal(View.chromeStep('21'), 1, 'a stored string counts');
  assert.equal(View.chromeStep(40), 2, 'no further than two steps');
});

test('a change of theme is eased only on a drawn page, from one theme to another, with motion welcome', function () {
  var drawn = { booted: true, still: false };
  assert.equal(View.eases('tock-light', 'tock-dark', drawn), true);
  assert.equal(View.eases('tock-light', 'tock-light', drawn), false, 'no change');
  assert.equal(View.eases('tock-light', 'tock-dark', { booted: false, still: false }), false, 'the first paint');
  assert.equal(View.eases('tock-light', 'tock-dark', { booted: true, still: true }), false, 'reduced motion, or a page that cannot ask');
  assert.equal(View.eases(null, 'tock-dark', drawn), false, 'a page with no theme yet');
});
