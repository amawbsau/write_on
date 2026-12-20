'use strict';

// Words, sentences and a word's case (src/words.js): one definition the word count, the style
// guides and the writing log share (stream #187). Slice 2 widened a word to every script and a
// sentence's start to any capital (owner decision Q4, docs/adr/0034-a-word-in-every-script.md).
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

test('Greek and Cyrillic words count, as a reader counts them', function () {
  assert.deepEqual(Words.wordsIn('Καλημέρα κόσμε'), ['Καλημέρα', 'κόσμε']);
  assert.deepEqual(Words.wordsIn('Привет мир'), ['Привет', 'мир']);
});

test('Hebrew, Arabic and Devanagari words count, their vowel marks inside the word', function () {
  assert.equal(Words.countWords('\u05e9\u05b8\u05c1\u05dc\u05d5\u05b9\u05dd \u05e2\u05d5\u05b9\u05dc\u05b8\u05dd'), 2);
  assert.equal(Words.countWords('\u0645\u0631\u062d\u0628\u0627 \u0628\u0627\u0644\u0639\u0627\u0644\u0645'), 2);
  assert.deepEqual(Words.wordsIn('\u0928\u092e\u0938\u094d\u0924\u0947 \u0926\u0941\u0928\u093f\u092f\u093e'),
    ['\u0928\u092e\u0938\u094d\u0924\u0947', '\u0926\u0941\u0928\u093f\u092f\u093e']);
});

test('a combining accent stays in its word', function () {
  assert.deepEqual(Words.wordsIn('cafe\u0301 e\u0301te\u0301'), ['cafe\u0301', 'e\u0301te\u0301']);
});

test('Latin letters beyond Latin Extended-B are part of a word (Vietnamese)', function () {
  assert.deepEqual(Words.wordsIn('Vi\u1ec7t Nam'), ['Vi\u1ec7t', 'Nam']);
});

test('a run of Chinese or Japanese with no spaces is one word: the rule splits on what is not a letter', function () {
  assert.equal(Words.countWords('\u6211\u559c\u6b22\u5199\u4f5c'), 1);
  assert.equal(Words.countWords('\u6211\u559c\u6b22\u3002\u4f60\u5462'), 2, 'the ideographic full stop separates');
});

test('the multiplication and division signs are not letters: 3\u00d74 is two words', function () {
  assert.deepEqual(Words.wordsIn('3\u00d74 and 8\u00f72'), ['3', '4', 'and', '8', '2']);
});

test('a contraction in any script is one word with either apostrophe', function () {
  assert.deepEqual(Words.wordsIn('l\u2019\u00e9t\u00e9 d\u2019\u0391\u03b8\u03ae\u03bd\u03b1'),
    ['l\u2019\u00e9t\u00e9', 'd\u2019\u0391\u03b8\u03ae\u03bd\u03b1']);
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

test('a sentence can start with a capital in any script, accented or not', function () {
  assert.deepEqual(Words.splitSentences('It rained. \u00c9mile left. \u0399\u03c3\u03c9\u03c2. \u0414\u0430.'),
    ['It rained.', '\u00c9mile left.', '\u0399\u03c3\u03c9\u03c2.', '\u0414\u0430.']);
});

test('a sentence can start with a digit in any script', function () {
  assert.deepEqual(Words.splitSentences('Done. \u0663 more.'), ['Done.', '\u0663 more.']);
});

test('a full stop before a lower-case word in any script does not end a sentence', function () {
  assert.deepEqual(Words.splitSentences('See \u03c0.\u03c7. \u03b1\u03c5\u03c4\u03cc. And that.'),
    ['See \u03c0.\u03c7. \u03b1\u03c5\u03c4\u03cc.', 'And that.']);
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

// plainText: a line's Markdown off, as the editor's count reads it (core's rules, stream #187).
test('plainText takes bold, italic and code marks off and keeps their words', function () {
  assert.equal(Words.plainText('**bold**, *it*, ***both***, __b__, _i_ and `code`'), 'bold, it, both, b, i and code');
});

test('plainText keeps a link\u2019s words and drops its address', function () {
  assert.equal(Words.plainText('see [the **docs**](https://x.y/z) now'), 'see the docs now');
  assert.equal(Words.plainText('mail <https://a.b/c>'), 'mail https://a.b/c');
});

test('plainText reads an image as its alt text', function () {
  assert.equal(Words.plainText('![a cat](cat.png) sat'), 'a cat sat');
  assert.equal(Words.plainText('![](cat.png)sat'), 'sat');
});

test('plainText keeps struck words, an equation\u2019s text and escaped marks', function () {
  assert.equal(Words.plainText('~~gone~~ $x+y$ \\*not\\*'), 'gone x+y *not*');
});

test('plainText leaves words inside a word\u2019s underscores and {++\u2026++} as written', function () {
  assert.equal(Words.plainText('snake_case_name {++new words++}'), 'snake_case_name {++new words++}');
});

test('plainText of nothing is empty', function () {
  assert.equal(Words.plainText(null), '');
  assert.equal(Words.plainText(undefined), '');
});

test('a link\u2019s address is not counted as words once Markdown is off', function () {
  assert.equal(Words.countWords(Words.plainText('Read [the guide](https://example.com/a/b) today.')), 4);
});
