'use strict';

// How the jsdom tests open the page (tests/helpers/app-dom.js, tests/helpers/selector-cache.js; docs/QUALITY.md,
// "How long it takes"): the quick way makes the very document the plain way does.
var test = require('node:test');
var assert = require('node:assert/strict');
var appDom = require('./helpers/app-dom.js');
var jsdom = require('jsdom');

function opened(html) {
  return new jsdom.JSDOM(html, { virtualConsole: new jsdom.VirtualConsole() });
}

test('the page opened with its stylesheet put back is the page parsed whole', function () {
  var page = appDom.sourcePage();
  assert.ok(page.css.length > 500000 && page.markup.length + page.css.length === page.html.length, 'the stylesheet, and only it, is taken out');
  var plain = opened(page.html);
  var quick = opened(page.markup);
  appDom.restoreStylesheet(quick.window.document);
  assert.ok(quick.serialize() === plain.serialize(), 'the same document');
  var rules = [plain, quick].map(function (dom) {
    return Array.from(dom.window.document.styleSheets, function (sheet) { return sheet.cssRules.length; });
  });
  assert.deepEqual(rules[1], rules[0], 'the same stylesheets read');
});

test('a document keeps every selector it has matched, however many the stylesheet has', function () {
  var doc = opened('<p class="c7">Words</p>').window.document;
  var matcher = require('nwsapi')({ document: doc, DOMException: doc.defaultView.DOMException });
  var p = doc.querySelector('p');
  for (var i = 0; i < 3000; i += 1) assert.equal(matcher.match('.c' + i, p), i === 7);
  var first = matcher.matchResolvers.get('.c0');
  assert.ok(first, 'the first is still there after 3000');
  matcher.match('.c0', p);
  assert.equal(matcher.matchResolvers.get('.c0'), first, 'and is not compiled again');
});
