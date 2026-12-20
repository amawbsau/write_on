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

// phrase-pattern-2: the rule widened, a recorded decision (stream #187).
test('phraseSource matches the phrase across any run of spaces or a line break', function () {
  var re = new RegExp('^' + Phrase.phraseSource('at the  end') + '$', 'u');
  assert.ok(re.test('at the end'));
  assert.ok(re.test('at\nthe   end'));
  assert.ok(re.test('at the\u00A0end'));
  assert.equal(re.test('at theend'), false);
});

test('phraseSource matches either apostrophe, whichever the phrase was written with', function () {
  ['don\'t', 'don’t'].forEach(function (phrase) {
    var re = new RegExp('^' + Phrase.phraseSource(phrase) + '$', 'u');
    assert.ok(re.test('don\'t'), phrase);
    assert.ok(re.test('don’t'), phrase);
  });
});

test('wordPattern\'s match is the words themselves, so a global pattern finds neighbours', function () {
  var re = Phrase.wordPattern('very', { flags: 'giu' });
  var text = 'very very good';
  var found = [];
  var m;
  while ((m = re.exec(text)) !== null) found.push([m[0], m.index, m[1]]);
  assert.deepEqual(found, [['very', 0, 'very'], ['very', 5, 'very']]);
});

test('wordPattern treats a combining mark as part of the word', function () {
  assert.equal(Phrase.wordPattern('cafe').exec('cafe\u0301 au lait'), null);
  assert.equal(Phrase.wordPattern('cafe\u0301').exec('Cafe\u0301 au lait')[0], 'Cafe\u0301');
});

test('wordPattern takes a list of phrases, each one an alternative in the order given', function () {
  var re = Phrase.wordPattern(['by virtue of the fact that', 'by virtue of'], { flags: 'giu' });
  assert.equal(re.exec('By virtue of the fact that we won')[0], 'By virtue of the fact that');
  assert.equal(Phrase.wordPattern([]).exec('anything'), null, 'no phrases match nothing');
});

test('wordPattern with joiners treats those characters as joining words, so a phrase next to one is not whole', function () {
  var re = Phrase.wordPattern('utilize', { flags: 'giu', joiners: '-\'’_' });
  assert.equal(re.exec('the non-utilize rule'), null);
  assert.equal(re.exec('utilize-ish'), null);
  assert.equal(re.exec('utilize_x'), null);
  assert.equal(re.exec('we utilize it')[0], 'utilize');
  assert.ok(Phrase.wordPattern('utilize', { flags: 'giu' }).exec('the non-utilize rule'), 'without joiners a hyphen bounds a word');
  assert.ok(Phrase.wordPattern('a', { joiners: ']\\^' }).exec('[a]') === null, 'joiners are taken literally');
});
