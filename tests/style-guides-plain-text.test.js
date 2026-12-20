'use strict';

// The style guides count words in a draft's plain text as the editor does: Markdown off by
// Words.plainText, core's rules (stream #187, plainText). Before, style-guides had its own simpler
// stripper that left links, images and escapes in, so a link's address counted as words.
var test = require('node:test');
var assert = require('node:assert/strict');
var Core = require('../src/core.js');
var Guides = require('../src/style-guides.js');

function draft(paragraphs) {
  return Core.createDocument({
    title: 'Test draft',
    blocks: paragraphs.map(function (p) { return Core.createBlock('p', [p]); })
  });
}

test('the cadence map counts a link as its words, not its address', function () {
  var rows = Guides.analyzeCadence(draft(['Read [the guide](https://example.com/a/b) today.']));
  assert.deepEqual(rows.blocks[0].sentences.map(function (s) { return [s.text, s.words]; }), [['Read the guide today.', 4]]);
});

test('the ear script reads an image as its alt text', function () {
  var cues = Guides.buildEarScript(draft(['![A cat](cat.png) sleeps on the mat.']));
  assert.deepEqual(cues.map(function (c) { return [c.text, c.wordCount]; }), [['A cat sleeps on the mat.', 6]]);
});

test('the ear script keeps an escaped mark as the reader sees it: plain text is not stripped twice', function () {
  var cues = Guides.buildEarScript(draft(['Use \\*stars\\* sparingly.']));
  assert.deepEqual(cues.map(function (c) { return c.text; }), ['Use *stars* sparingly.']);
});

test('words between {++ and ++} are the author\u2019s words and count', function () {
  var cues = Guides.buildEarScript(draft(['Keep {++these new++} words.']));
  assert.deepEqual(cues.map(function (c) { return c.wordCount; }), [4]);
});

test('a/an is chosen by a link\u2019s words, not its brackets', function () {
  assert.equal(Guides.needsIndefiniteAn('[hour](https://x.y) long'), true);
});
