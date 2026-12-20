'use strict';

// Stream #187, core-split: the Lab is its own module, src/lab.js. These replace the Lab half of
// core.test.js's omnibus "Lab diagnostics & offline trim engine" test with exact, hand-worked
// findings. The checks themselves are tested in lab-engine.test.js and lab-trust.test.js.
var test = require('node:test');
var assert = require('node:assert/strict');
var Core = require('../src/core.js');
var Lab = require('../src/lab.js');

// One 42-word sentence: "In order to … the page." counted by hand, one word between spaces.
var WINDING = 'In order to really test this, it is important to note that the sentence was written very ' +
  'slowly and keeps running far beyond thirty five words without pausing to catch its breath while ' +
  'the the words pile up needlessly across the page.';

function labOf(md) {
  return Lab.analyzeLab(Core.parseWorkingMarkdown(md));
}

function found(report) {
  return report.findings.map(function (f) { return f.kind + ':' + f.match; });
}

test('a winding sentence is found as very long, with its 42 words', function () {
  var long = labOf('# Lab Check\n\n' + WINDING).findings.filter(function (f) { return f.kind === 'veryLongSentence'; });
  assert.equal(long.length, 1);
  assert.equal(long[0].match, WINDING);
  assert.equal(long[0].wordCount, 42);
  assert.equal(long[0].severity, 'high');
});

test('every finding in a winding sentence, in the checks’ order, and its counts', function () {
  var report = labOf('# Lab Check\n\n' + WINDING);
  assert.deepEqual(found(report), [
    'repeatedWord:the the',
    'passive:was written',
    'adverb:slowly',
    'adverb:needlessly',
    'veryLongSentence:' + WINDING,
    'filler:In order to',
    'filler:really',
    'filler:it is important to note that',
    'filler:very'
  ]);
  assert.deepEqual(report.counts, {
    repeatedWords: 1, articles: 0, spacesBeforePunctuation: 0, passive: 1, expletives: 0, adverbs: 2,
    longSentences: 0, veryLongSentences: 1, convoluted: 0, overFormal: 0, filler: 4
  });
  assert.deepEqual(report.summary, { totalFindings: 9 });
});

test('a heading is read like any block, and each finding names its block', function () {
  var doc = Core.parseWorkingMarkdown('# The the heading\n\nPlain words here.');
  var report = Lab.analyzeLab(doc);
  assert.deepEqual(found(report), ['repeatedWord:The the']);
  assert.equal(report.findings[0].blockId, doc.blocks[0].id);
  assert.match(report.findings[0].id, /^lab_/);
});

test('Core.analyzeLab still answers for app.js, with the Lab’s findings', function () {
  var doc = Core.parseWorkingMarkdown(WINDING);
  assert.deepEqual(found(Core.analyzeLab(doc)), found(Lab.analyzeLab(doc)));
  assert.deepEqual(found(Core.analyzeLab(doc, ['filler'])), found(Lab.analyzeLab(doc, ['filler'])));
});

test('the Lab’s rules live in lab.js, not core.js', function () {
  assert.equal(Lab.LONG_SENTENCE_WORDS, 25);
  assert.equal(Lab.VERY_LONG_SENTENCE_WORDS, 35);
  assert.ok(Lab.PASSIVE_RE.test('it was written'));
  ['LAB_LENSES', 'PASSIVE_RE', 'LONG_SENTENCE_WORDS', 'VERY_LONG_SENTENCE_WORDS'].forEach(function (name) {
    assert.equal(Core[name], undefined, name);
  });
});
