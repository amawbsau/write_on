'use strict';

// The pages' shell (stream #259, slice Q5; docs/adr/0054 as amended): the one source of how a published page
// looks. The server makes pages with it and the app's build carries a copy of this very file for its preview, so
// it must stand alone and run where there is no Node. page-html.test.js and page-fonts.test.js test what it makes.
var test = require('node:test');
var assert = require('node:assert/strict');
var fs = require('node:fs');
var path = require('node:path');
var vm = require('node:vm');
var pageShell = require('../lib/page-shell.js');
var pageHtml = require('../lib/page-html.js');
var pageFonts = require('../lib/page-fonts.js');

var FILE = path.resolve(__dirname, '..', 'lib', 'page-shell.js');
var SOURCE = fs.readFileSync(FILE, 'utf8');
var AT = Date.UTC(2026, 11, 25, 12);

/** The file run as a browser would run the copy: no require, no Buffer, no process; only `module` to hang its exports on. */
function inABrowser() {
  var module = { exports: {} };
  vm.runInNewContext('(function (module) {' + SOURCE + '\n})', {})(module);
  return module.exports;
}

test('the shell stands alone: it requires nothing and runs with nothing of Node\'s', function () {
  assert.doesNotMatch(SOURCE, /\brequire\(|\bBuffer\b|\bprocess\b|\b__dirname\b/);
  assert.doesNotMatch(SOURCE, /<\/script/i, 'it is copied into the page\'s inline script');
  var copy = inABrowser();
  var o = { handle: 'bo', name: 'Bo Marsh', index: true, typeface: 'alegreya-sans', publishedAt: AT, updatedAt: AT };
  assert.deepEqual(Object.assign({}, copy.frame(o)), pageHtml.frame(o), 'and makes there what the server makes');
});

test('the server\'s pages, typefaces and stylesheet are the shell\'s own: one source', function () {
  assert.equal(pageHtml.page, pageShell.page);
  assert.equal(pageHtml.frame, pageShell.frame);
  assert.equal(pageHtml.styleFor, pageShell.styleFor);
  assert.equal(pageFonts.css, pageShell.css);
  assert.deepEqual(pageFonts.ids(), pageShell.ids());
});

test('a frame links the writer\'s index as their pages do: under /@name, or at the root of their subdomain', function () {
  var o = { handle: 'bo', name: '', index: true, publishedAt: AT, updatedAt: AT };
  assert.match(pageShell.frame(o).before, /<a href="\/@bo">@bo<\/a> · 25 December 2026/);
  assert.match(pageShell.frame(Object.assign({ home: '' }, o)).before, /<a href="\/">@bo<\/a>/);
});

test('the faces a page\'s stylesheet holds are found by family, style, weight and subset, as base64; nothing else is', function () {
  var rule = function (family, weight, data) {
    return '@font-face {\n  font-family: \'' + family + '\';\n  font-style: normal;\n  font-weight: ' + weight + ';\n  font-display: swap;\n' +
      '  src: url(' + data + ') format(\'woff2\');\n  unicode-range: U+0174-0177, U+1E80-1E85, U+1E9E, U+1EF2-1EF3;\n}\n';
  };
  var held = pageShell.embedded(rule('Alegreya Sans', 700, 'data:font/woff2;base64,QUJD') + rule('Caveat', 400, 'data:font/woff2;base64,WFla') +
    rule('Alegreya Sans', 400, 'https://example.com/a.woff2'));
  assert.deepEqual(held, { 'alegreya-sans-700-cy.woff2': 'QUJD' });
  assert.deepEqual(pageShell.embedded(''), {});
  assert.deepEqual(pageShell.embedded(rule('Alegreya Sans', 700, 'data:font/woff2;base64,QUJD')), held, 'read afresh each time');
});

// Q6 (docs/adr/0077): a drawing on a page follows the reader's light or dark.
test('Q6: a drawing is a picture: its SVG for a browser that shows one, its PNG inside for everything else', function () {
  var img = '<img src="/@/images/p.png" alt="Figure 1" loading="lazy"/>';
  assert.equal(pageShell.drawing(img, '/@/images/s.svg'),
    '<picture class="wo-drawing"><source type="image/svg+xml" srcset="/@/images/s.svg"/>' + img + '</picture>');
  assert.equal(pageShell.drawing(img, '/@/images/s.svg', '/@/images/d.svg'),
    '<picture class="wo-drawing wo-drawing-light"><source type="image/svg+xml" srcset="/@/images/s.svg"/>' + img + '</picture>' +
    '<picture class="wo-drawing wo-drawing-dark"><source type="image/svg+xml" srcset="/@/images/d.svg"/>' + img + '</picture>',
    'one that holds a picture: a second, for a dark page, its picture turned back');
  assert.match(pageShell.drawing(img, 'a"b<c'), /srcset="a&quot;b&lt;c"/);
});

test('Q6: on a dark page a drawing is turned as the canvas\'s dark mode turns it, by the reader\'s setting or the switch', function () {
  var css = pageShell.styleFor('serif');
  var light = '--draw:none;--draw-light:inline;--draw-dark:none';
  var dark = '--draw:invert(93%) hue-rotate(180deg);--draw-light:none;--draw-dark:inline';
  assert.ok(css.includes(':root{--bg:#fffff8;') && css.includes(light + ';color-scheme:light}'), 'light as it comes');
  assert.ok(css.includes('@media (prefers-color-scheme: dark){:root{--bg:#18191b;') && css.includes(dark + ';color-scheme:dark}}'), 'the reader\'s dark');
  assert.match(css, /:root:has\(#wo-theme-light:checked\)\{[^}]*--draw:none;--draw-light:inline;--draw-dark:none;color-scheme:light\}/);
  assert.match(css, /:root:has\(#wo-theme-dark:checked\)\{[^}]*--draw:invert\(93%\) hue-rotate\(180deg\);--draw-light:none;--draw-dark:inline;color-scheme:dark\}/);
  assert.ok(css.includes('.wo-drawing img{filter:var(--draw)}'));
  assert.ok(css.includes('.wo-drawing-light{display:var(--draw-light)}'));
  assert.ok(css.includes('.wo-drawing-dark{display:var(--draw-dark)}'));
});
