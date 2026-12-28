'use strict';

// The print stylesheet (src/styles/print.css; F5 of stream #259) as text: it must not cost the
// jsdom journeys their stylesheet, and it may fetch nothing. The page number (OQ-18, ADR 0076) is a
// margin box, which jsdom cannot read, so it has a style element of its own in the template: a
// parser that drops it drops nothing else. What they do on paper is in tests/print.journey.test.js.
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

var NUMBER_STYLE = /<style id="pageNumberStyle" media="print">([^<]*)<\/style>/;

test('the page number is margin boxes in a style element of its own, after the stylesheet, and nothing else is in it', function () {
  var template = fs.readFileSync(path.join(__dirname, '..', 'src', 'template.html'), 'utf8');
  var own = NUMBER_STYLE.exec(template);
  assert.ok(own, 'template.html has <style id="pageNumberStyle" media="print">');
  assert.ok(template.indexOf('/*__INLINE_CSS__*/') < own.index, 'after the page\'s stylesheet');
  assert.equal(own[1].replace(/\/\*[^]*?\*\//g, '').replace(/\s+/g, ' ').trim(),
    '@page { @bottom-center { content: counter(page); font: 9pt Georgia, \'Times New Roman\', serif; color: #000; } } ' +
    '@page :first { @bottom-center { content: counter(pages, wo-first-page); } } ' +
    '@counter-style wo-first-page { system: cyclic; symbols: "1"; range: 2 infinite; fallback: wo-only-page; } ' +
    '@counter-style wo-only-page { system: cyclic; symbols: ""; }', 'the first page\'s number is the count of pages written as 1, or as nothing for one page (fq-02)');
  assert.doesNotMatch(own[1], /url\(|@import|@font-face/, 'it fetches nothing');
  assert.doesNotMatch(PRINT.replace(/\/\*[^]*?\*\//g, ''), /@(top|bottom|left|right)-/, 'print.css itself has no margin box');
  assert.equal(build.buildHtmlString(undefined, { omitScripts: true }).split('<style').length - 1, 2, 'the built page has the two style elements and no more');
});

test('jsdom drops the page number\'s element alone: the built page keeps its whole stylesheet', function () {
  var problems = [];
  var virtualConsole = new jsdom.VirtualConsole();
  virtualConsole.on('jsdomError', function (err) { problems.push(err.message); });
  var dom = new jsdom.JSDOM(build.buildHtmlString(undefined, { omitScripts: true }), { virtualConsole: virtualConsole });
  var sheets = dom.window.document.styleSheets;
  assert.equal(sheets.length, 1, 'one stylesheet read');
  assert.ok(sheets[0].cssRules.length > 1000, 'the page\'s own, whole: ' + sheets[0].cssRules.length + ' rules');
  assert.deepEqual(problems, ['Could not parse CSS stylesheet'], 'and one refused: the margin box');
});

test('the print rules fetch nothing and set the paper\'s margins without fixing its size', function () {
  assert.doesNotMatch(PRINT, /url\(|@import|@font-face/);
  var page = /@page\s*\{([^}]*)\}/.exec(PRINT);
  assert.ok(page, 'an @page rule');
  assert.match(page[1], /margin:\s*20mm 20mm 22mm/);
  assert.doesNotMatch(page[1], /size\s*:/, 'A4 or US Letter is the writer\'s printer\'s to say');
});
