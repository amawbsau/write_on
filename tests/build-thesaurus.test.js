'use strict';

// scripts/build-thesaurus.js marks where each part of speech's first sense ends (issue #21,
// slice DR11), so Echo Radar's chips can offer only it while ?? keeps every sense.
var test = require('node:test');
var assert = require('node:assert/strict');
var Build = require('../scripts/build-thesaurus.js');

var XML = [
  '<LexicalEntry id="e-phrase-n">',
  '<Lemma writtenForm="phrase" partOfSpeech="n"/>',
  '<Sense id="s1" synset="phrase-1"/>',
  '<Sense id="s2" synset="phrase-2"/>',
  '</LexicalEntry>',
  '<LexicalEntry id="e-phrase-v">',
  '<Lemma writtenForm="phrase" partOfSpeech="v"/>',
  '<Sense id="s3" synset="phrase-3"/>',
  '</LexicalEntry>',
  '<LexicalEntry id="e-idiom-n">',
  '<Lemma writtenForm="idiom" partOfSpeech="n"/>',
  '<Sense id="s4" synset="phrase-2"/>',
  '</LexicalEntry>',
  '<LexicalEntry id="e-word-v">',
  '<Lemma writtenForm="word" partOfSpeech="v"/>',
  '<Sense id="s5" synset="phrase-3"/>',
  '</LexicalEntry>',
  '<LexicalEntry id="e-lull-n">',
  '<Lemma writtenForm="lull" partOfSpeech="n"/>',
  '<Sense id="s6" synset="lull-1"/>',
  '</LexicalEntry>',
  '<LexicalEntry id="e-lull-n2">',
  '<Lemma writtenForm="lull" partOfSpeech="n"/>',
  '<Sense id="s7" synset="lull-2"/>',
  '</LexicalEntry>',
  '<LexicalEntry id="e-calm-n">',
  '<Lemma writtenForm="calm" partOfSpeech="n"/>',
  '<Sense id="s8" synset="lull-2"/>',
  '</LexicalEntry>',
  '<Synset id="phrase-1" members="e-phrase-n">',
  '<Synset id="phrase-2" members="e-phrase-n e-idiom-n">',
  '<Synset id="phrase-3" members="e-phrase-v e-word-v">',
  '<Synset id="lull-1" members="e-lull-n">',
  '<Synset id="lull-2" members="e-lull-n2 e-calm-n">'
];

test('a ";" follows the first sense\'s synonyms; a group that is all first sense has none', function () {
  var model = Build.parseLines(XML);
  var data = Build.serialize(Build.buildEntries(model, ['phrase', 'idiom', 'word', 'lull', 'calm']));
  var entries = data.split('|');
  assert.ok(entries.indexOf('phrase/n;idiom/vword') !== -1, data);
  assert.ok(entries.indexOf('idiom/nphrase') !== -1, data);
  assert.ok(entries.indexOf('lull/n;calm') !== -1, 'a later entry of the same part of speech is not the first sense: ' + data);
});

test('the cut falls inside what is kept', function () {
  var groups = [{ pos: 'n', senses: 2, synonyms: ['a', 'b', 'c'], first: 2 }];
  assert.equal(Build.serializeEntry('x', groups), 'x/na,b;c');
  groups[0].first = 3;
  assert.equal(Build.serializeEntry('x', groups), 'x/na,b,c');
});
