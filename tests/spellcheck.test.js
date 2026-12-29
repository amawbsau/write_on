'use strict';

// The offline spellchecker (src/spellcheck.js): explicit typo rules first, then one-edit
// suggestions from the core vocabulary; it stays quiet when it has nothing to suggest.
var test = require('node:test');
var assert = require('node:assert/strict');

var Spell = require('../src/spellcheck.js');

function check(word, opts) {
  return Spell.checkWord(word, opts);
}

test('explicit typo rules suggest their fix, in the word\'s case', function () {
  assert.deepEqual(check('teh'), { word: 'teh', misspelled: true, suggestions: ['the'] });
  assert.deepEqual(check('Teh').suggestions, ['The']);
  assert.deepEqual(check('nad').suggestions, ['and']);
  assert.deepEqual(check('recieve').suggestions, ['receive']);
});

test('one-edit suggestions come from the vocabulary, best first, up to maxSuggestions', function () {
  assert.deepEqual(check('wrod').suggestions, ['word', 'rod', 'wood']);
  assert.deepEqual(check('wrod', { maxSuggestions: 1 }).suggestions, ['word']);
  assert.deepEqual(Spell.getSuggestions('wrod'), ['word', 'rod', 'wood']);
});

test('capitalised words are taken as names unless they start a sentence', function () {
  assert.equal(check('Wrod').misspelled, false);
  assert.deepEqual(check('Wrod', { sentenceStart: true }).suggestions, ['Word', 'Rod', 'Wood']);
  assert.equal(check('Gwilym').misspelled, false);
});

test('acronyms, numbers, single letters, custom, ignored and recurring words pass', function () {
  ['HTML', 'abc123', 'a'].forEach(function (w) { assert.equal(check(w).misspelled, false, w); });
  assert.equal(check('writeon', { customWords: ['writeon'] }).misspelled, false);
  assert.equal(check('blorp', { ignoredWords: ['blorp'] }).misspelled, false);
  assert.equal(check('qwertyx', { docWords: { qwertyx: 2 } }).misspelled, false);
});

test('a word with no close match is not flagged (nothing useful to suggest)', function () {
  assert.deepEqual(check('zzqxv'), { word: 'zzqxv', misspelled: false, suggestions: [] });
});

test('isKnownWord knows stems, hyphenated compounds and curly apostrophes', function () {
  assert.equal(Spell.isKnownWord('running'), true);
  assert.equal(Spell.isKnownWord('well-known'), true);
  assert.equal(Spell.isKnownWord('it’s'), true);
  assert.equal(Spell.isKnownWord('foo-zzqxv'), false);
  // The app's own name, whole and as the word a right-click finds before its dot (ADR 0093).
  assert.equal(Spell.isKnownWord('drafti.ng'), true);
  assert.equal(Spell.isKnownWord('drafti'), true);
});

test('matchCase follows the original word: all caps, capitalised or lower', function () {
  assert.equal(Spell.matchCase('WROD', 'word'), 'WORD');
  assert.equal(Spell.matchCase('Wrod', 'word'), 'Word');
  assert.equal(Spell.matchCase('wrod', 'word'), 'word');
});

test("a possessive of a known word is known, and of an unknown one is not", function () {
  assert.equal(Spell.isKnownWord("writer's"), true);
  assert.equal(Spell.isKnownWord("house's"), true);
  assert.equal(Spell.isKnownWord("qzxv's"), false);
});

test('matchCase is words.js\u2019s: they differ only where the old copies disagreed', function () {
  var Words = require('../src/words.js');
  ['WROD', 'Wrod', 'wrod', 'A.', '123', '\u00C9COLE', 'I\u2019M', ''].forEach(function (w) {
    assert.equal(Spell.matchCase(w, 'word'), Words.matchCase(w, 'word'), w);
  });
  // Where the two copies differed, the one rule is the reader's: letters decide, in any script.
  assert.equal(Words.matchCase('A.', 'one'), 'One', 'one capital among marks is a capital, not shouting');
  assert.equal(Words.matchCase('123', 'one'), 'one', 'digits carry no case');
  assert.equal(Words.matchCase('\u00C9COLE', 'school'), 'SCHOOL', 'all capitals in a Latin-extended script shout');
  assert.equal(Words.matchCase('\u00C9cole', 'school'), 'School', 'a capital \u00C9 is a capital');
  assert.equal(Words.matchCase('I\u2019M', 'we are'), 'WE ARE');
  assert.equal(Words.matchCase('', 'x'), 'x');
  assert.equal(Words.matchCase('x', ''), '');
});
