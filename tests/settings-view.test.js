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
var SOURCES = /37signals|jason|gwilym|tufte|marginalia|video|blog|default|tock|check-in/i;

test('the themes are eight swatches, each named by its look and with its paper, ink and accent', function () {
  assert.deepEqual(View.THEMES.map(function (t) { return t.id; }), ['light', 'dark', 'gwilym-light', 'gwilym-dark', 'tock-light', 'tock-dark', 'fizzy-light', 'fizzy-dark']);
  assert.deepEqual(View.THEMES.map(function (t) { return t.name; }), ['Light, warm paper', 'Dark, warm paper', 'Light, ivory with red', 'Dark, charcoal with rose', 'Light, cream with highlighter', 'Dark, umber with highlighter', 'Light, Fizzy white with blue', 'Dark, Fizzy navy with blue']);
  View.THEMES.forEach(function (t) {
    ['paper', 'ink', 'accent'].forEach(function (k) { assert.match(t[k], /^#[0-9a-f]{6}$/, t.id + ' ' + k); });
    assert.doesNotMatch(t.name, SOURCES);
    assert.match(t.name, /^(Light|Dark), /, t.id + ' says whether it is light or dark');
  });
  var papers = View.THEMES.map(function (t) { return t.paper; });
  assert.equal(new Set(papers).size, 8, 'eight different papers');
});

// Slice 15: Midnight blue's swatch is the measured page, body ink and accent.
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

// Slice 13: "System" follows the system's light or dark.
test('"System" is Warm paper in light and Dark paper in dark; every other theme is itself', function () {
  assert.equal(View.SYSTEM_THEME.id, 'system');
  assert.equal(View.SYSTEM_THEME.name, 'Match the system');
  ['paper', 'ink', 'accent'].forEach(function (k) { assert.match(View.SYSTEM_THEME[k], /^#[0-9a-f]{6}$/); });
  assert.equal(View.resolveTheme('system', false), 'light');
  assert.equal(View.resolveTheme('system', true), 'dark');
  assert.equal(View.resolveTheme('gwilym-dark', false), 'gwilym-dark');
  assert.equal(View.resolveTheme('light', true), 'light');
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
  assert.equal(View.pairsOnChange('tock-light', 'tock-dark'), null, 'light to dark keeps the writer\'s font');
});

test('the cream theme\'s swatches are its paper and ink, with the highlighter as the accent', function () {
  var rows = View.THEMES.slice(4, 6).map(function (t) { return [t.paper, t.ink, t.accent]; });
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
var IDS = ['light', 'dark', 'gwilym-light', 'gwilym-dark', 'tock-light', 'tock-dark', 'fizzy-light', 'fizzy-dark'];
var PLAIN = { font: 'serif', fontSize: 19, highlight: 'squiggle' };
var GWILYM = { font: 'alegreya', fontSize: 21, highlight: 'dotted' };
var MIDNIGHT = { font: 'mono', fontSize: 20, highlight: 'squiggle' };
var CREAM = { font: 'sans', fontSize: 19, highlight: 'squiggle' };

test('each theme says whether it is dark, and the page\'s scheme follows it', function () {
  assert.deepEqual(View.THEMES.map(function (t) { return t.dark; }), [false, true, false, true, false, true, false, true]);
  View.THEMES.forEach(function (t) {
    assert.equal(t.dark, /^Dark, /.test(t.name), t.id + ': its name and its darkness agree');
  });
  assert.deepEqual(IDS.map(View.scheme), ['light', 'dark', 'light', 'dark', 'light', 'dark', 'light', 'dark']);
  assert.equal(View.scheme('system'), 'light', 'unresolved, as a theme no one knows');
  assert.equal(View.scheme('nonsense'), 'light');
});

test('the stored theme ids are System and the eight, in the order offered', function () {
  assert.deepEqual(View.THEME_IDS, ['system'].concat(IDS));
});

test('each theme brings its font, size and marker', function () {
  assert.deepEqual(View.THEMES.map(function (t) { return t.pairs; }), [PLAIN, PLAIN, GWILYM, GWILYM, CREAM, CREAM, CREAM, CREAM]);
  assert.deepEqual(View.pairsFor('system'), PLAIN, 'System is Warm or Dark paper, both plain');
  assert.deepEqual(View.pairsFor(undefined), PLAIN);
});

test('changing theme brings the new pairing only when it differs from the old one', function () {
  assert.equal(View.pairsOnChange('light', 'dark'), null, 'warm to dark paper keeps the writer\'s font');
  assert.equal(View.pairsOnChange('gwilym-light', 'gwilym-dark'), null);
  assert.equal(View.pairsOnChange('system', 'light'), null);
  assert.equal(View.pairsOnChange('dark', 'system'), null);
  assert.deepEqual(View.pairsOnChange('light', 'gwilym-light'), GWILYM);
  assert.deepEqual(View.pairsOnChange('system', 'gwilym-dark'), GWILYM);
  assert.deepEqual(View.pairsOnChange('gwilym-dark', 'jason-midnight'), MIDNIGHT);
  assert.deepEqual(View.pairsOnChange('jason-midnight', 'gwilym-light'), GWILYM);
  assert.deepEqual(View.pairsOnChange('jason-midnight', 'dark'), PLAIN);
  assert.deepEqual(View.pairsOnChange('gwilym-light', 'system'), PLAIN);
  assert.deepEqual(View.pairsOnChange(undefined, 'jason-midnight'), MIDNIGHT);
  var given = View.pairsOnChange('light', 'gwilym-light');
  given.font = 'changed';
  assert.equal(View.pairsFor('gwilym-light').font, 'alegreya', 'what it gives is a copy');
});

test('no theme names a view to start in: Write is where every theme starts (FW-04)', function () {
  assert.deepEqual(View.THEMES.filter(function (t) { return 'firstView' in t; }), []);
  assert.equal(View.firstView, undefined);
});

test('the browser\'s colour for each theme is its paper, Warm paper\'s for any other', function () {
  assert.deepEqual(IDS.map(View.browserColour), ['#faf8f5', '#161513', '#fffff8', '#161614', '#faf6ee', '#171512', '#ffffff', '#0d181d']);
  assert.equal(View.browserColour('system'), '#faf8f5');
  assert.equal(View.browserColour('nonsense'), '#faf8f5');
});

// The cut, removal 16: a stored theme that is gone is drawn as another until the writer picks one.
test('a gone Midnight blue is drawn as Dark, warm paper, and brought what it brought', function () {
  assert.equal(View.themeFor('jason-midnight'), null);
  assert.equal(View.THEME_IDS.indexOf('jason-midnight'), -1);
  assert.equal(View.isGone('jason-midnight'), true);
  assert.equal(View.isGone('dark'), false);
  assert.equal(View.isGone('toString'), false);
  assert.equal(View.resolveTheme('jason-midnight', false), 'dark');
  assert.equal(View.resolveTheme('jason-midnight', true), 'dark');
  assert.deepEqual(View.pairsFor('jason-midnight'), MIDNIGHT);
});

test('a gone theme\'s own face gives way to the shown theme\'s; a face the writer chose stays', function () {
  assert.equal(View.faceDrawn('jason-midnight', 'mono'), 'serif');
  assert.equal(View.faceDrawn('jason-midnight', 'sans'), 'sans');
  assert.equal(View.faceDrawn('dark', 'mono'), 'mono', 'a theme still offered draws what is stored');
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

// Stream #309, slice T8 (ADR 0073, amended): the look of a Fizzy board, in two rows, and `fizzy` for a link.
test('"fizzy" follows the device to the Fizzy look\'s light or dark row; it is not a stored theme', function () {
  assert.equal(View.resolveTheme('fizzy', false), 'fizzy-light');
  assert.equal(View.resolveTheme('fizzy', true), 'fizzy-dark');
  assert.equal(View.followsDevice('fizzy'), true);
  assert.equal(View.followsDevice('fizzy-light'), false);
  assert.equal(View.THEME_IDS.indexOf('fizzy'), -1);
  assert.ok(View.THEME_IDS.indexOf('fizzy-light') !== -1 && View.THEME_IDS.indexOf('fizzy-dark') !== -1);
  assert.deepEqual(View.pairsFor('fizzy'), { font: 'sans', fontSize: 19, highlight: 'squiggle' });
  assert.equal(View.pairsOnChange('fizzy-light', 'fizzy-dark'), null);
  assert.equal(View.pairsOnChange('tock-light', 'fizzy-light'), null, 'the same face, size and marker');
});

test('a change of theme is eased only on a drawn page, from one theme to another, with motion welcome', function () {
  var drawn = { booted: true, still: false };
  assert.equal(View.eases('light', 'dark', drawn), true);
  assert.equal(View.eases('light', 'light', drawn), false, 'no change');
  assert.equal(View.eases('light', 'dark', { booted: false, still: false }), false, 'the first paint');
  assert.equal(View.eases('light', 'dark', { booted: true, still: true }), false, 'reduced motion, or a page that cannot ask');
  assert.equal(View.eases(null, 'dark', drawn), false, 'a page with no theme yet');
});
