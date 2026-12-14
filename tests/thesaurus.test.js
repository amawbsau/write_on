'use strict';

// The offline thesaurus behind ?? (issue #21, slice U11b): Open English WordNet 2024, embedded.
var test = require('node:test');
var assert = require('node:assert/strict');
var Thesaurus = require('../src/thesaurus.js');
var Data = require('../src/thesaurus-data.js');

var SMALL = [
  'buried/ainhumed,interred',
  'bury/vinter*,entomb,hide*',
  'often/rfrequently,oftentimes',
  'quiet/aquiet,hushed,muted/nlull,hush/vpipe down,hush',
  'run/nrace,streak/vrace*,hurry,dash',
  'try/vattempt,test,essay',
  'word/nnews,tidings/varticulate,phrase'
].join('|');

var small = Thesaurus.create(SMALL);

test('a headword gives its synonyms, the part of speech with the most senses first', function () {
  assert.deepEqual(small.lookup('word'), ['news', 'tidings', 'articulate', 'phrase']);
  assert.deepEqual(small.lookup('often'), ['frequently', 'oftentimes']);
  assert.deepEqual(small.lookup('nothing'), []);
  assert.deepEqual(small.lookup(''), []);
});

test('a part-of-speech hint puts that part of speech first', function () {
  assert.deepEqual(small.lookup('word', 'v'), ['articulate', 'phrase', 'news', 'tidings']);
  assert.deepEqual(small.lookup('quiet', 'n'), ['lull', 'hush', 'hushed', 'muted', 'pipe down']);
  assert.deepEqual(small.lookup('word', 'r'), ['news', 'tidings', 'articulate', 'phrase']);
});

test('the irregular mark is dropped from a synonym offered as it is', function () {
  assert.deepEqual(small.lookup('bury'), ['inter', 'entomb', 'hide']);
});

test('a plural noun gets plural synonyms, a past tense or -ing verb its own forms', function () {
  assert.deepEqual(small.lookup('words'), ['news', 'tidings', 'articulates', 'phrases']);
  assert.deepEqual(small.lookup('buried'), ['inhumed', 'interred', 'entombed'], 'its own entry, then its verb\'s');
  assert.deepEqual(small.lookup('burying'), ['entombing']);
  assert.deepEqual(small.lookup('tries'), ['attempts', 'tests', 'essays']);
  assert.deepEqual(small.lookup('tried'), ['attempted', 'tested', 'essayed']);
  assert.deepEqual(small.lookup('runs'), ['races', 'streaks', 'hurries', 'dashes']);
  assert.deepEqual(small.lookup('running'), ['hurrying', 'dashing']);
  assert.deepEqual(small.lookup('hushes'), []);
});

test('a phrase is inflected on its verb, or on a noun\'s last word', function () {
  assert.deepEqual(small.lookup('quieted', 'v'), ['piped down', 'hushed']);
  assert.equal(Thesaurus.inflectPhrase('trial run', 's', 'n'), 'trial runs');
  assert.equal(Thesaurus.inflectPhrase('pipe down', 's', 'v'), 'pipes down');
});

test('regular inflections', function () {
  assert.equal(Thesaurus.inflect('city', 's'), 'cities');
  assert.equal(Thesaurus.inflect('day', 's'), 'days');
  assert.equal(Thesaurus.inflect('box', 's'), 'boxes');
  assert.equal(Thesaurus.inflect('wish', 's'), 'wishes');
  assert.equal(Thesaurus.inflect('test', 's'), 'tests');
  assert.equal(Thesaurus.inflect('hope', 'ed'), 'hoped');
  assert.equal(Thesaurus.inflect('bury', 'ed'), 'buried');
  assert.equal(Thesaurus.inflect('play', 'ed'), 'played');
  assert.equal(Thesaurus.inflect('test', 'ed'), 'tested');
  assert.equal(Thesaurus.inflect('hope', 'ing'), 'hoping');
  assert.equal(Thesaurus.inflect('see', 'ing'), 'seeing');
  assert.equal(Thesaurus.inflect('die', 'ing'), 'dying');
  assert.equal(Thesaurus.inflect('test', 'ing'), 'testing');
});

test('the lemmas a form may come from, most likely first', function () {
  assert.deepEqual(Thesaurus.lemmasOf('cities'), [{ lemma: 'city', form: 's' }, { lemma: 'citie', form: 's' }, { lemma: 'citi', form: 's' }]);
  assert.deepEqual(Thesaurus.lemmasOf('stopped'), [{ lemma: 'stopp', form: 'ed' }, { lemma: 'stoppe', form: 'ed' }, { lemma: 'stop', form: 'ed' }]);
  assert.deepEqual(Thesaurus.lemmasOf('carried'), [{ lemma: 'carry', form: 'ed' }, { lemma: 'carri', form: 'ed' }, { lemma: 'carrie', form: 'ed' }]);
  assert.deepEqual(Thesaurus.lemmasOf('hoping'), [{ lemma: 'hop', form: 'ing' }, { lemma: 'hope', form: 'ing' }]);
  assert.deepEqual(Thesaurus.lemmasOf('glass'), []);
  assert.deepEqual(Thesaurus.lemmasOf('is'), []);
});

test('the hint from the word before: a noun after a determiner, a verb after "to", an adverb for -ly', function () {
  assert.equal(Thesaurus.posHint('word', 'Give me the <<word>> now'), 'n');
  assert.equal(Thesaurus.posHint('word', 'I want to <<word>> it'), 'v');
  assert.equal(Thesaurus.posHint('word', 'They <<word>> it'), 'v');
  assert.equal(Thesaurus.posHint('quiet', 'so very <<quiet>>'), 'a');
  assert.equal(Thesaurus.posHint('frequently', 'It <<frequently>> rains'), 'r');
  assert.equal(Thesaurus.posHint('word', 'Green <<word>>'), '');
  assert.equal(Thesaurus.posHint('word', ''), '');
  assert.equal(Thesaurus.posHint('word', 'no marks here'), '');
  assert.equal(Thesaurus.posHint('word', '<<word>> first'), '');
  assert.equal(Thesaurus.posHint('word'), '');
});

test('pooled: the word\'s hand-written list, then its WordNet synonyms, then the other takes\' (hand-written, then WordNet)', function () {
  var hand = { often: ['routinely', 'regularly'], word: ['term'] };
  var pooled = small.pool('frequently', ['frequently', 'often'], '', function (w) { return hand[w] || null; });
  assert.deepEqual(pooled, ['routinely', 'regularly', 'oftentimes']);
  var wordFirst = small.pool('word', ['word', 'Often', 'two words', ''], 'v', function (w) { return hand[w] || null; });
  assert.deepEqual(wordFirst, ['term', 'articulate', 'phrase', 'news', 'tidings', 'routinely', 'regularly', 'frequently', 'oftentimes']);
  assert.deepEqual(small.pool('word', null, '', null), ['news', 'tidings', 'articulate', 'phrase']);
});

test('a ";" ends a group\'s first sense; the lookup still offers every sense (slice DR11)', function () {
  var senses = Thesaurus.create('phrase/n;idiom,set phrase/vword,articulate|quiet/ahushed;still/nlull|bury/vinter*;hide');
  assert.deepEqual(senses.lookup('phrase'), ['idiom', 'set phrase', 'word', 'articulate']);
  assert.deepEqual(senses.firstSense('phrase', 'n'), [], 'the noun\'s first sense has no synonym');
  assert.deepEqual(senses.firstSense('phrase', 'v'), ['word', 'articulate'], 'a group with no ";" is all first sense');
  assert.deepEqual(senses.firstSense('phrase', ''), [], 'no hint: the commonest part of speech');
  assert.deepEqual(senses.firstSense('quiet', 'r'), ['hushed'], 'a hint with no group: the commonest');
  assert.deepEqual(senses.firstSense('phrases', 'n'), [], 'a form goes by its lemma');
  assert.deepEqual(senses.firstSense('phrased', ''), ['worded', 'articulated']);
  assert.deepEqual(senses.firstSense('buried', ''), [], 'an irregular synonym is never inflected');
  assert.deepEqual(senses.firstSense('bury', ''), ['inter']);
  assert.deepEqual(senses.firstSense('nothing', 'n'), []);
  assert.deepEqual(senses.firstSense('two words', 'n'), []);
});

test('the embedded data: Open English WordNet 2024, every one-word headword', function () {
  assert.equal(Data.source, 'Open English WordNet 2024');
  assert.ok(Data.headwords > 30000, String(Data.headwords));
  var full = Thesaurus.shared();
  assert.equal(full, Thesaurus.shared(), 'parsed once');
  assert.ok(full.lookup('frequently').indexOf('often') !== -1);
  assert.ok(full.lookup('buried').length > 0);
  assert.equal(full.lookup('word', 'n')[0], 'news');
  assert.ok(full.lookup('phrase').indexOf('musical phrase') !== -1, 'every sense, as before');
  assert.deepEqual(full.firstSense('phrase', 'n'), []);
  assert.deepEqual(full.firstSense('phrase', 'v'), ['give voice', 'formulate', 'word', 'articulate']);
});

test('the page grows by no more than the pull request says: 1.30 MB for the thesaurus', function () {
  var fs = require('node:fs');
  var path = require('node:path');
  var bytes = ['thesaurus-data.js', 'thesaurus.js'].reduce(function (sum, name) {
    return sum + fs.statSync(path.join(__dirname, '..', 'src', name)).size;
  }, 0);
  assert.ok(bytes <= 1300000, bytes + ' bytes');
});
