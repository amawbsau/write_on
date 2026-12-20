'use strict';

// Matching a word or phrase in prose (src/phrase-pattern.js): one definition of "whole word, any
// case" and of folding a phrase for comparison (stream #187, phrase-pattern).
var test = require('node:test');
var assert = require('node:assert/strict');
var Phrase = require('../src/phrase-pattern.js');

test('escapeRegExp makes every pattern character literal', function () {
  assert.equal(Phrase.escapeRegExp('a.b*c?(d)[e]{f}|g^h$i+j\\k'), 'a\\.b\\*c\\?\\(d\\)\\[e\\]\\{f\\}\\|g\\^h\\$i\\+j\\\\k');
  assert.equal(Phrase.escapeRegExp(null), '');
});

test('phraseSource is the phrase as a pattern source that matches itself', function () {
  assert.equal(new RegExp(Phrase.phraseSource('c++ (v2)')).test('c++ (v2)'), true);
  assert.equal(Phrase.phraseSource(undefined), '');
});

test('wordPattern finds a whole word whatever its case, with the word in group 1', function () {
  var m = Phrase.wordPattern('Game-changer', { flags: 'iu' }).exec('A real GAME-CHANGER, this.');
  assert.equal(m[1], 'GAME-CHANGER');
});

test('wordPattern does not match inside a longer word, in any script', function () {
  assert.equal(Phrase.wordPattern('use', { flags: 'iu' }).exec('reuse it, used'), null);
  assert.equal(Phrase.wordPattern('кот', { flags: 'iu' }).exec('котёнок'), null);
  assert.equal(Phrase.wordPattern('кот', { flags: 'iu' }).exec('Кот спит')[1], 'Кот');
});

test('wordPattern matches a phrase at the very start or end of the text', function () {
  assert.ok(Phrase.wordPattern('best in class', { flags: 'iu' }).exec('best in class'));
});

test('wordPattern treats pattern characters in the phrase literally', function () {
  assert.ok(Phrase.wordPattern('a.b', { flags: 'iu' }).exec('see a.b now'));
  assert.equal(Phrase.wordPattern('a.b', { flags: 'iu' }).exec('see axb now'), null);
});

test('wordPattern defaults to case-insensitive Unicode, and takes flags as given', function () {
  assert.ok(Phrase.wordPattern('word').exec('A WORD'));
  assert.equal(Phrase.wordPattern('word', { flags: 'u' }).exec('A WORD'), null);
  assert.equal(Phrase.wordPattern('word', { flags: 'giu' }).flags, 'giu');
});

test('wordPattern with plural also takes a trailing s', function () {
  assert.equal(Phrase.wordPattern('synergy', { plural: true }).exec('many synergys here')[1], 'synergys');
  assert.equal(Phrase.wordPattern('synergy').exec('many synergys here'), null);
});

test('fold lower-cases, straightens the apostrophe and collapses spaces', function () {
  assert.equal(Phrase.fold('  Don’t   STOP  '), 'don\'t stop');
  assert.equal(Phrase.fold(42), '42');
});
