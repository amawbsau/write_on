'use strict';

// The typefaces a writer may choose for their published pages (issue #158, PP5; docs/adr/0028): the
// reader's own serif, or one of the app's embedded faces, served from the server's own origin by a fixed
// name. The "security:" tests: only the known faces are served, whatever the request's path.
var test = require('node:test');
var assert = require('node:assert/strict');
var fs = require('node:fs');
var path = require('node:path');
var crypto = require('node:crypto');
var pageFonts = require('../lib/page-fonts.js');

var BUILT = fs.readFileSync(path.resolve(__dirname, '..', '..', 'write_on.html'));
var LATIN = 'U+0000-00FF, U+0131, U+0152-0153, U+02BB-02BC, U+02C6, U+02DA, U+02DC, U+0304, U+0308, U+0329, U+2000-206F, U+20AC, U+2122, U+2191, U+2193, U+2212, U+2215, U+FEFF, U+FFFD';

/** A page with one @font-face of the app's form. */
function pageWith(family, style, weight, range, bytes) {
  return '<style>@font-face {\n  font-family: \'' + family + '\';\n  font-style: ' + style + ';\n  font-weight: ' + weight + ';\n  font-display: swap;\n' +
    '  src: url(data:font/woff2;base64,' + Buffer.from(bytes).toString('base64') + ') format(\'woff2\');\n  unicode-range: ' + range + ';\n}</style>';
}

test('the choices: the reader\'s own serif first (the default), then the embedded faces that suit reading', function () {
  assert.equal(pageFonts.DEFAULT, 'serif');
  assert.deepEqual(pageFonts.ids(), ['serif', 'alegreya-sans', 'ibm-plex-mono']);
  assert.equal(pageFonts.isFace('alegreya-sans'), true);
  ['caveat', 'alegreya-sans-sc', 'Serif', '', null, 3, 'toString', '__proto__', 'constructor'].forEach(function (v) {
    assert.equal(pageFonts.isFace(v), false, String(v));
  });
  assert.equal(pageFonts.faceOf('ibm-plex-mono'), 'ibm-plex-mono');
  assert.equal(pageFonts.faceOf('nonsense'), 'serif', 'anything else reads as the default');
  assert.equal(pageFonts.faceOf(undefined), 'serif');
});

test('the reader\'s own serif needs no CSS of its own and no file', function () {
  assert.equal(pageFonts.css('serif'), '');
  assert.equal(pageFonts.css('nonsense'), '');
});

test('an embedded face\'s CSS: its files from this origin\'s fixed names, then the text in it', function () {
  var css = pageFonts.css('alegreya-sans');
  var urls = css.match(/url\([^)]*\)/g);
  assert.deepEqual(urls, [
    'url(/@/fonts/alegreya-sans-400.woff2)', 'url(/@/fonts/alegreya-sans-400-cy.woff2)',
    'url(/@/fonts/alegreya-sans-400-italic.woff2)', 'url(/@/fonts/alegreya-sans-400-italic-cy.woff2)',
    'url(/@/fonts/alegreya-sans-700.woff2)', 'url(/@/fonts/alegreya-sans-700-cy.woff2)',
    'url(/@/fonts/alegreya-sans-700-italic.woff2)', 'url(/@/fonts/alegreya-sans-700-italic-cy.woff2)'
  ]);
  assert.match(css, /@font-face\{font-family:"Alegreya Sans";font-style:normal;font-weight:400;font-display:swap;src:url\(\/@\/fonts\/alegreya-sans-400\.woff2\) format\("woff2"\);unicode-range:U\+0000-00FF/);
  assert.match(css, /body\{font-family:"Alegreya Sans",/);
  assert.doesNotMatch(css, /https?:|@import|data:/, 'nothing from anywhere else');
  var mono = pageFonts.css('ibm-plex-mono');
  assert.deepEqual(mono.match(/url\([^)]*\)/g), ['url(/@/fonts/ibm-plex-mono-400.woff2)', 'url(/@/fonts/ibm-plex-mono-400-italic.woff2)', 'url(/@/fonts/ibm-plex-mono-700.woff2)']);
  assert.match(mono, /body\{font-family:"IBM Plex Mono",[^}]*monospace;font-size:1\.05rem\}/);
});

test('the files are read from the page the server serves: each known face by its family, style, weight and subset', function () {
  var page = pageWith('Alegreya Sans', 'italic', 700, LATIN, 'wOF2-a') + pageWith('Caveat', 'normal', 400, LATIN, 'wOF2-c') +
    pageWith('Alegreya Sans', 'italic', 700, 'U+0174-0177, U+1E80-1E85, U+1E9E, U+1EF2-1EF3', 'wOF2-cy');
  var fonts = pageFonts.createFonts(Buffer.from(page));
  assert.equal(fonts.file('alegreya-sans-700-italic.woff2').toString(), 'wOF2-a');
  assert.equal(fonts.file('alegreya-sans-700-italic-cy.woff2').toString(), 'wOF2-cy');
  assert.equal(fonts.file('alegreya-sans-400.woff2'), null, 'not in this page');
  assert.equal(fonts.file('caveat-400.woff2'), null, 'not a face for pages');
});

test('security: only a known name is served, never anything the request\'s path names', function () {
  var fonts = pageFonts.createFonts(Buffer.from(pageWith('Alegreya Sans', 'normal', 400, LATIN, 'wOF2-x')));
  ['../write_on.html', 'alegreya-sans-400.woff2/..', 'ALEGREYA-SANS-400.woff2', 'toString', '__proto__', 'constructor', 'hasOwnProperty', '', null].forEach(function (name) {
    assert.equal(fonts.file(name), null, String(name));
  });
  assert.equal(pageFonts.pathOf('/@/fonts/alegreya-sans-400.woff2'), 'alegreya-sans-400.woff2');
  ['/@/fonts/../x.woff2', '/@/fonts/a/b.woff2', '/@/fonts/x.ttf', '/@/fonts/', '/@/images/x.woff2', '/@/fonts/x.woff2?'].forEach(function (p) {
    assert.equal(pageFonts.pathOf(p), null, p);
  });
});

test('security: a face that isn\'t a woff2 is not served', function () {
  var fonts = pageFonts.createFonts(Buffer.from(pageWith('Alegreya Sans', 'normal', 400, LATIN, '<script>x</script>')));
  assert.equal(fonts.file('alegreya-sans-400.woff2'), null);
});

// The fonts are served as immutable: a changed face must have a new name, or readers keep the old one for a year.
var PINNED = {
  'alegreya-sans-400.woff2': '2c01d6a061b11a2b', 'alegreya-sans-400-cy.woff2': '235265c4a8d499a8',
  'alegreya-sans-400-italic.woff2': '7be5a0ff16d72e22', 'alegreya-sans-400-italic-cy.woff2': '881a3affcfd2f761',
  'alegreya-sans-700.woff2': '07f88ebb336c5622', 'alegreya-sans-700-cy.woff2': 'ee2ac10e67d7b319',
  'alegreya-sans-700-italic.woff2': 'f337879820055cec', 'alegreya-sans-700-italic-cy.woff2': '28529572dd106ef7',
  'ibm-plex-mono-400.woff2': '08949f728dc52d52', 'ibm-plex-mono-400-italic.woff2': '0840095faae86403', 'ibm-plex-mono-700.woff2': '4f84d86cfd060f4d'
};

test('the committed build holds every file the faces name, each a woff2, unchanged since it was named', function () {
  var fonts = pageFonts.createFonts(BUILT);
  assert.deepEqual(pageFonts.names().sort(), Object.keys(PINNED).sort());
  pageFonts.names().forEach(function (name) {
    var file = fonts.file(name);
    assert.ok(file, name);
    assert.equal(file.subarray(0, 4).toString('latin1'), 'wOF2', name);
    var hash = crypto.createHash('sha256').update(file).digest('hex').slice(0, 16);
    assert.equal(hash, PINNED[name], name + ' changed: give it a new name in page-fonts.js (it is served immutable)');
  });
});
