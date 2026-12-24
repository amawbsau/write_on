'use strict';

// "Show me" marks the repeated words (slice U8 of issue #21): which findings name words, which
// paragraphs hold them, where the words are, whether there is room for B (circles, a bracket and a
// note) or only A (a soft fill), the note's words and the bracket's extent. src/app.js measures and draws.
var test = require('node:test');
var assert = require('node:assert/strict');
var ShowWords = require('../src/show-words.js');

test('only findings about repeated words name words to mark', function () {
  assert.deepEqual(ShowWords.wordsFor({ kind: 'opener', matches: ['You'] }), { words: ['You'], opener: true, doubled: false });
  assert.deepEqual(ShowWords.wordsFor({ kind: 'usedOften', matches: ['in fact'] }), { words: ['in fact'], opener: false, doubled: false });
  assert.deepEqual(ShowWords.wordsFor({ kind: 'nearEcho', matches: ['tide', ' boats ', 'tide', ''] }), { words: ['tide', 'boats'], opener: false, doubled: false });
  assert.deepEqual(ShowWords.wordsFor({ kind: 'repeatedWord', matches: ['the the'] }), { words: ['the the'], opener: false, doubled: true });
  assert.deepEqual(ShowWords.wordsFor({ kind: 'opener', match: 'You' }), { words: ['You'], opener: true, doubled: false }, 'a finding before it is shown');
  assert.equal(ShowWords.wordsFor({ kind: 'claim', matches: ['the best'] }), null);
  assert.equal(ShowWords.wordsFor({ kind: 'opener', matches: ['  '] }), null);
  assert.equal(ShowWords.wordsFor({ kind: 'usedOften' }), null);
});

test('the paragraphs to mark: an echo\'s first and second, a used-often finding\'s every one, once each', function () {
  assert.deepEqual(ShowWords.places({ blockId: 'b2', alsoIn: ['b1', 'b2', 'b0'] }), ['b1', 'b2', 'b0']);
  assert.deepEqual(ShowWords.places({ blockId: 'b2', alsoIn: ['b2'] }), ['b2']);
  assert.deepEqual(ShowWords.places({ blockId: 'b1', blockIds: ['b1', 'b3', 'b4'] }), ['b1', 'b3', 'b4']);
  assert.deepEqual(ShowWords.places({ blockId: 'b5' }), ['b5']);
  assert.deepEqual(ShowWords.places({}), []);
});

var TEXT = 'Writing rarely moves in a straight line. You test two openings and keep the stronger. You fade a doubtful line rather than cut it.';

test('an opener is marked only where it opens a sentence', function () {
  var at = ShowWords.occurrences(TEXT + ' Thank you.', 'You', true);
  assert.deepEqual(at.map(function (o) { return TEXT.slice(o.start, o.end); }), ['You', 'You']);
  assert.equal(at[0].start, TEXT.indexOf('You test'));
  assert.deepEqual(ShowWords.occurrences('“You go.” You stay.', 'you', true).map(function (o) { return o.start; }), [1, 10]);
  assert.deepEqual(ShowWords.occurrences('You go.', 'You', true), [{ start: 0, end: 3 }]);
});

test('other words are marked wherever they stand whole, ignoring case, phrases across any space', function () {
  var text = 'Line by line; a lineage of lines. LINE\nby  line.';
  var at = ShowWords.occurrences(text, 'line', false);
  assert.deepEqual(at.map(function (o) { return text.slice(o.start, o.end); }), ['Line', 'line', 'LINE', 'line']);
  var phrase = ShowWords.occurrences(text, 'line by line', false);
  assert.deepEqual(phrase.map(function (o) { return text.slice(o.start, o.end); }), ['Line by line', 'LINE\nby  line']);
  assert.deepEqual(ShowWords.occurrences('don’t and don’t', 'don’t', false).length, 2);
  assert.deepEqual(ShowWords.occurrences('a (b) c', '(b)', false), [{ start: 2, end: 5 }]);
  assert.deepEqual(ShowWords.occurrences('', 'line', false), []);
  assert.deepEqual(ShowWords.occurrences('line', '', false), []);
});

// phrase-pattern-2 (stream #187): words are found by the one phrase rule.
test('words with an apostrophe are marked whichever apostrophe the text uses', function () {
  var text = 'don\'t, and don’t';
  assert.deepEqual(ShowWords.occurrences(text, 'don\'t', false), [{ start: 0, end: 5 }, { start: 11, end: 16 }]);
});

test('a doubled word is marked whole though the same letters run on from the word before', function () {
  assert.deepEqual(ShowWords.occurrences('Bathe the the dog.', 'the the', false), [{ start: 6, end: 13 }]);
});

test('where an offset falls among a paragraph\'s text nodes', function () {
  var texts = ['You ', 'test', ' two'];
  assert.deepEqual(ShowWords.point(texts, 0), { node: 0, offset: 0 });
  assert.deepEqual(ShowWords.point(texts, 4), { node: 0, offset: 4 });
  assert.deepEqual(ShowWords.point(texts, 4, true), { node: 1, offset: 0 });
  assert.deepEqual(ShowWords.point(texts, 6), { node: 1, offset: 2 });
  assert.deepEqual(ShowWords.point(texts, 12), { node: 2, offset: 4 });
  assert.deepEqual(ShowWords.point(['ab', '', 'cd'], 2, true), { node: 2, offset: 0 });
});

test('B where the margin left of the text has room for the bracket and the note, else A', function () {
  assert.equal(ShowWords.ROOM, 120);
  assert.equal(ShowWords.layout(240), 'B');
  assert.equal(ShowWords.layout(120), 'B');
  assert.equal(ShowWords.layout(119), 'A');
  assert.equal(ShowWords.layout(42), 'A');
  assert.equal(ShowWords.layout(NaN), 'A');
});

test('the note says the words and how often, an opener trailing off', function () {
  assert.equal(ShowWords.note({ words: ['You'], opener: true }, 2), '“You…” twice');
  assert.equal(ShowWords.note({ words: ['in fact'], opener: false }, 5), '“in fact” 5 times');
  assert.equal(ShowWords.note({ words: ['tide'], opener: false }, 1), '“tide” once');
  assert.equal(ShowWords.note({ words: ['tide', 'boats'], opener: false }, 4), '“tide”, “boats” again');
  assert.equal(ShowWords.note({ words: ['the the'], opener: false, doubled: true }, 1), '“the” twice in a row');
});

test('the bracket spans the marked lines of a paragraph, at the text\'s left', function () {
  var rects = [
    { left: 300, top: 40, right: 330, bottom: 62 },
    { left: 120, top: 70, right: 150, bottom: 92 }
  ];
  assert.deepEqual(ShowWords.span(rects, 100), { left: 100, top: 40, bottom: 92 });
  assert.equal(ShowWords.span([], 100), null);
});

test('the marks start left of the text, or left of what the margin already holds there (the Rhythm rail)', function () {
  assert.equal(ShowWords.edge(233, []), 233);
  assert.equal(ShowWords.edge(233, [165, 190]), 159);
  assert.equal(ShowWords.edge(233, [240]), 233, 'nothing left of the text: the text');
});

test('the marks last a few seconds', function () {
  assert.ok(ShowWords.LASTS >= 3000 && ShowWords.LASTS <= 10000);
});

// The focused-writing review's FW-10 (stream #259, F2): a long sentence's card lights that sentence.
test('a long sentence is marked whole, with the fill alone (FW-10)', function () {
  var s = 'There is a heron (grey) that stands on the gate, and a man who paints: every day.';
  assert.deepEqual(ShowWords.sentenceFor({ kind: 'longSentence', matches: [s] }), { words: [s], opener: false, doubled: false, sentence: true });
  assert.deepEqual(ShowWords.sentenceFor({ kind: 'veryLongSentence', match: s }).words, [s]);
  assert.equal(ShowWords.sentenceFor({ kind: 'filler', matches: ['really'] }), null);
  assert.equal(ShowWords.sentenceFor({ kind: 'longSentence', matches: [' '] }), null);
  var text = 'The long way is different. ' + s + ' In 2019 it rained.';
  assert.deepEqual(ShowWords.occurrences(text, s), [{ start: 27, end: 27 + s.length }]);
  assert.equal(ShowWords.layout(400, true), 'A', 'never the circles and the note');
  assert.equal(ShowWords.layout(400), 'B');
  assert.equal(ShowWords.layout(40), 'A');
});
