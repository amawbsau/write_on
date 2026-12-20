'use strict';

// A line's inline Markdown read as runs (src/inline-runs.js): bold, italic, code, equations,
// images, links and struck words. Moved out of core.js so words.js can take Markdown off a line
// without core (stream #187, plainText).
var test = require('node:test');
var assert = require('node:assert/strict');
var Runs = require('../src/inline-runs.js');

test('each kind of run is read with its look', function () {
  assert.deepEqual(Runs.parseInlineRuns('a **b** *c* `d`'), [
    { text: 'a ' }, { text: 'b', bold: true }, { text: ' ' }, { text: 'c', italic: true }, { text: ' ' }, { text: 'd', code: true }
  ]);
});

test('a link is a run of its words with its address', function () {
  assert.deepEqual(Runs.parseInlineRuns('[go](https://x.y)'), [{ text: 'go', link: true, href: 'https://x.y' }]);
});

test('an image is a run with its alt text and source', function () {
  assert.deepEqual(Runs.parseInlineRuns('![a cat](cat.png)'), [{ text: 'a cat', image: true, alt: 'a cat', src: 'cat.png' }]);
});

test('equations are runs of their own, display or in the line', function () {
  assert.deepEqual(Runs.parseInlineRuns('$$E$$'), [{ text: 'E', math: true, display: true }]);
  assert.deepEqual(Runs.parseInlineRuns('$x$'), [{ text: 'x', math: true, display: false }]);
});

test('nothing reads as no runs', function () {
  assert.deepEqual(Runs.parseInlineRuns(null), []);
});

test('the marks around a run of marked words are its delimiter', function () {
  var cases = {
    '`c`': '`', '$$m$$': '', '$m$': '', '![a](b)': '', '[a](b)': '', '~~s~~': '~~',
    '***b***': '***', '**b**': '**', '__b__': '__', '*i*': '*', '_i_': '_', 'plain': '', '': ''
  };
  Object.keys(cases).forEach(function (token) {
    assert.equal(Runs.getInlineRunDelimiter(token), cases[token], token);
  });
  assert.equal(Runs.getInlineRunDelimiter(undefined), '');
});

test('a line the app always read flat is said to read flat', function () {
  assert.equal(Runs.readInline('a **b **c').flat, true);
  assert.equal(Runs.readInline('a **b** c').flat, false);
});

test('a hard break in a flat-read line is a run of its own', function () {
  var runs = Runs.parseInlineRuns('**very **a\\\nb');
  assert.ok(runs.some(function (r) { return r.hardBreak; }));
});

test('struck words inside bold read flat keep the bold, each piece a run of its own', function () {
  assert.deepEqual(Runs.parseInlineRuns('**a ~~s~~ b **c'), [
    { text: 'a ', bold: true }, { text: 's', bold: true, strike: true }, { text: ' b ', bold: true }, { text: 'c' }
  ]);
});
