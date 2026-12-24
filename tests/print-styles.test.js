'use strict';

// The print stylesheet (src/styles/print.css; F5 of stream #259) as text: it must not cost the
// jsdom journeys their stylesheet, and it may fetch nothing. What it does on paper is in
// tests/print.journey.test.js.
var test = require('node:test');
var assert = require('node:assert/strict');
var fs = require('node:fs');
var path = require('node:path');
var jsdom = require('jsdom');
var build = require('../scripts/build-single-html.js');

var PRINT = fs.readFileSync(path.join(__dirname, '..', 'src', 'styles', 'print.css'), 'utf8');

function parseProblems(css) {
  var problems = [];
  var virtualConsole = new jsdom.VirtualConsole();
  virtualConsole.on('jsdomError', function (err) { problems.push(err.message); });
  new jsdom.JSDOM('<style>' + css + '</style>', { virtualConsole: virtualConsole });
  return problems;
}

test('jsdom reads the page\'s stylesheet, the print rules included', function () {
  assert.deepEqual(parseProblems(PRINT), []);
  assert.deepEqual(parseProblems(build.CSS_FILES.map(function (name) {
    return fs.readFileSync(path.join(__dirname, '..', 'src', 'styles', name), 'utf8');
  }).join(build.CSS_JOIN)), []);
  // The rule that would break it: a margin box inside @page.
  assert.equal(parseProblems('@page { @bottom-center { content: counter(page); } }').length, 1, 'if jsdom now reads margin boxes, page numbers can go in print.css');
});

test('the print rules fetch nothing and set the paper\'s margins without fixing its size', function () {
  assert.doesNotMatch(PRINT, /url\(|@import|@font-face/);
  var page = /@page\s*\{([^}]*)\}/.exec(PRINT);
  assert.ok(page, 'an @page rule');
  assert.match(page[1], /margin:\s*20mm 20mm 22mm/);
  assert.doesNotMatch(page[1], /size\s*:/, 'A4 or US Letter is the writer\'s printer\'s to say');
});
