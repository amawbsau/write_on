'use strict';

// Words, sentences and a word's case (src/words.js): one definition the word count, the style
// guides and the writing log share (stream #187, `words` slice 1). Today's rules, moved: no count
// changes here. Widening a word to every script is the next slice (owner decision Q4).
var test = require('node:test');
var assert = require('node:assert/strict');
var Words = require('../src/words.js');

test('a word is letters, digits and apostrophes, joined by hyphens or underscores', function () {
  assert.deepEqual(Words.wordsIn('A well-known snake_case word, 42 times.'), ['A', 'well-known', 'snake_case', 'word', '42', 'times']);
  assert.equal(Words.countWords('A well-known snake_case word, 42 times.'), 6);
});

test('a contraction is one word with either apostrophe', function () {
  assert.equal(Words.countWords("I don't know"), 3);
  assert.equal(Words.countWords('I don\u2019t know'), 3);
});

test('accented Latin letters are part of a word', function () {
  assert.deepEqual(Words.wordsIn('café naïve Łódź'), ['café', 'naïve', 'Łódź']);
});

test('today, letters outside Latin are not yet words (the next slice widens this)', function () {
  assert.equal(Words.countWords('Καλημέρα κόσμε'), 0);
  assert.equal(Words.countWords('Привет мир'), 0);
});

test('punctuation, dashes and spaces alone are no words', function () {
  assert.equal(Words.countWords(' \u2014 ... -- !'), 0);
  assert.deepEqual(Words.wordsIn(''), []);
  assert.equal(Words.countWords(null), 0);
  assert.equal(Words.countWords(undefined), 0);
});

test('wordsIn can be called again on the same text with the same result', function () {
  var text = 'one two three';
  assert.deepEqual(Words.wordsIn(text), Words.wordsIn(text));
});

test('a sentence ends at . ! or ? before a space and a capital, digit, quote or bracket', function () {
  assert.deepEqual(Words.splitSentences('It rained. Then it stopped! Did it? 3 days later "sun". (Yes.)'),
    ['It rained.', 'Then it stopped!', 'Did it?', '3 days later "sun".', '(Yes.)']);
});

test('a full stop before a lower-case word does not end a sentence', function () {
  assert.deepEqual(Words.splitSentences('See e.g. this one. And that.'), ['See e.g. this one.', 'And that.']);
});

test('text with no full stop is one sentence; blank text none', function () {
  assert.deepEqual(Words.splitSentences('  just words  '), ['just words']);
  assert.deepEqual(Words.splitSentences('   '), []);
  assert.deepEqual(Words.splitSentences(null), []);
});

test('sentencesOf gives each sentence with where it starts and ends in the text', function () {
  var text = '  One.  Two!\nThree?  ';
  var found = Words.sentencesOf(text);
  assert.deepEqual(found, [
    { text: 'One.', start: 2, end: 6 },
    { text: 'Two!', start: 8, end: 12 },
    { text: 'Three?', start: 13, end: 19 }
  ]);
  found.forEach(function (s) { assert.equal(text.slice(s.start, s.end), s.text); });
});

test('sentencesOf of blank text is no sentences', function () {
  assert.deepEqual(Words.sentencesOf(''), []);
  assert.deepEqual(Words.sentencesOf(undefined), []);
});

test('matchCase gives the replacement the case of the word it replaces', function () {
  assert.equal(Words.matchCase('BIG', 'large'), 'LARGE');
  assert.equal(Words.matchCase('Big', 'large'), 'Large');
  assert.equal(Words.matchCase('big', 'large'), 'large');
  assert.equal(Words.matchCase('A', 'one'), 'One', 'one capital letter is a capitalised word, not shouting');
  assert.equal(Words.matchCase('', 'large'), 'large');
});

test('reading time is the words over 225 a minute, rounded up, at least a minute for any words', function () {
  assert.equal(Words.WORDS_READ_PER_MINUTE, 225);
  assert.equal(Words.readingMinutes(0), 0);
  assert.equal(Words.readingMinutes(1), 1);
  assert.equal(Words.readingMinutes(225), 1);
  assert.equal(Words.readingMinutes(226), 2);
});
