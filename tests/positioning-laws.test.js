'use strict';

// The positioning card and the reader's ladder read through Ries & Trout's laws (issue #166, ML2,
// options L4 and L7; src/positioning-laws.js): the laws they use, named by title and credited; the
// card's own questions (Focus, Exclusivity, Category, Ladder, Sacrifice); a draft that claims a word
// the card lists as a rival's; the word suggested from the problem log; the ladder's questions
// (Ladder, Duality, Opposite, Category, Division). Every question asks; nothing is rewritten.
var test = require('node:test');
var assert = require('node:assert/strict');
var Laws = require('../src/positioning-laws.js');
var Shared = require('../src/marketing-laws.js');

function card(fields) {
  return Object.assign({ word: '', firstIn: '', rung: '', givenUp: '', rivalWords: [], ladders: [] }, fields);
}

function laws(asks) {
  return asks.map(function (a) { return a.law; });
}

test('the laws it uses are named by title, each with the app\'s own line, credited to Ries & Trout', function () {
  assert.deepEqual(Object.keys(Laws.LAWS), ['focus', 'exclusivity', 'category', 'ladder', 'sacrifice', 'duality', 'opposite', 'division']);
  assert.equal(Laws.LAWS.focus.title, 'Focus');
  Object.keys(Laws.LAWS).forEach(function (id) {
    assert.deepEqual(Laws.LAWS[id], { title: Shared.law(id).title, line: Shared.law(id).line }, id + ' is worded once, in src/marketing-laws.js');
  });
  assert.equal(Laws.CREDIT, 'Ries & Trout');
  assert.match(Laws.FULL_CREDIT, /Al Ries and Jack Trout, The 22 Immutable Laws of Marketing \(1993\)/);
  assert.equal(Laws.credit('ladder'), 'Ries & Trout, Ladder');
  Object.keys(Laws.FIELDS).forEach(function (field) {
    var f = Laws.FIELDS[field];
    assert.ok(Laws.LAWS[f.law], field + ' names a law');
    assert.match(f.question, /\?$/, field + ' asks');
  });
  assert.deepEqual(Object.keys(Laws.FIELDS), ['word', 'firstIn', 'rung', 'givenUp', 'rivalWords']);
});

test('an empty card is asked for its word, a field to be first in and what it gives up', function () {
  var asks = Laws.asks(card({}));
  assert.deepEqual(laws(asks), ['focus', 'category', 'sacrifice']);
  asks.forEach(function (a) {
    assert.equal(a.credit, Laws.credit(a.law));
    assert.match(a.question, /\?$/);
  });
  assert.deepEqual(laws(Laws.asks(null)), ['focus', 'category', 'sacrifice']);
});

test('a word that is several ideas, or that a rival holds, is asked about; a rung below the top too', function () {
  var asks = Laws.asks(card({
    word: 'measured and affordable', firstIn: 'homes checked a year after handover',
    rung: 'third, behind two larger practices', givenUp: 'SAP-only jobs', rivalWords: ['Measured and affordable']
  }));
  assert.deepEqual(laws(asks), ['focus', 'exclusivity', 'ladder']);
  assert.match(asks[0].question, /“measured and affordable”/);
  assert.match(asks[1].question, /rival/);
  assert.match(asks[2].question, /third, behind two larger practices/);
  assert.deepEqual(laws(Laws.asks(card({ word: 'measured, tested', firstIn: 'x', givenUp: 'y' }))), ['focus']);
  assert.deepEqual(laws(Laws.asks(card({ word: 'measured', firstIn: 'x', givenUp: 'y', rung: 'Top of the ladder' }))), [], 'the top rung is not asked');
  assert.deepEqual(laws(Laws.asks(card({ word: 'measured', firstIn: 'x', givenUp: 'y', rung: 'first' }))), []);
});

function paras(texts) {
  return texts.map(function (text, i) { return { id: 'b' + i, text: text }; });
}

test('a draft that claims a word the card lists as a rival\'s gets a quiet question, credited, once a paragraph a word', function () {
  var found = Laws.check(paras(['', 'Certified comfort, certified again.', 'Fast, fastidious work.']), card({ rivalWords: ['certified', 'fast'] }));
  assert.deepEqual(found.map(function (f) { return [f.blockId, f.words, f.index]; }), [['b1', 'Certified', 0], ['b2', 'Fast', 0]]);
  assert.equal(found[0].kind, 'rivalWord');
  assert.match(found[0].question, /“certified”/);
  assert.match(found[0].question, /Exclusivity/);
  assert.deepEqual(Laws.check(paras(['Fastidious work.']), card({ rivalWords: ['fast'] })), [], 'whole words only');
  assert.deepEqual(Laws.check(null, card({ rivalWords: ['fast'] })), []);
  assert.deepEqual(Laws.check(paras(['Fast.']), null), []);
});

// phrase-pattern-2 (stream #187): a rival's word matches with either apostrophe.
test('a rival\'s word is found whichever apostrophe the draft uses', function () {
  var found = Laws.check(paras(['Simply Britain’s best boiler.']), card({ rivalWords: ['Britain\'s best'] }));
  assert.deepEqual(found.map(function (f) { return [f.words, f.index]; }), [['Britain’s best', 7]]);
});

var LOG = [
  { text: 'Mould behind the wardrobes', heard: 4 },
  { text: 'Cold bedrooms and mould', heard: 3 },
  { text: 'Bills they cannot predict', heard: 1 },
  { text: 'the and of', heard: 9 },
  'not a problem'
];

test('the problem log suggests the word, from what clients say most: words weighted by how often each problem is heard', function () {
  assert.deepEqual(Laws.suggest(LOG, card({})), ['mould', 'wardrobes', 'cold']);
  assert.deepEqual(Laws.suggest(LOG, card({ word: 'Mould' })), ['wardrobes', 'cold', 'bedrooms'], 'not the word already kept');
  assert.deepEqual(Laws.suggest([{ text: 'damp', heard: 0 }], card({})), ['damp'], 'a problem heard no times counts once');
  assert.deepEqual(Laws.suggest(null, null), []);
});

function ladder(rivals, you) {
  return { field: 'Passivhaus consultants, Wales', rivals: rivals, you: you };
}

test('the ladder asks by the laws of position: Ladder, Duality, Opposite, Category, Division', function () {
  var third = Laws.ladderAsks(ladder(['Hafod', 'Tyddyn'], 2));
  assert.deepEqual(laws(third), ['ladder', 'duality', 'category']);
  assert.match(third[0].question, /Rung three\. What can a third rung say that the top one can’t\?/);
  assert.equal(third[2].narrower, true, 'Category offers an empty ladder for a narrower field');
  assert.equal(third[2].credit, 'Ries & Trout, Category');

  var second = Laws.ladderAsks(ladder(['Hafod'], 1));
  assert.deepEqual(laws(second), ['ladder', 'opposite', 'category']);
  assert.match(second[1].question, /Hafod/);

  assert.deepEqual(laws(Laws.ladderAsks(ladder(['Hafod'], 0))), ['duality']);
  assert.deepEqual(laws(Laws.ladderAsks(ladder([], 0))), ['ladder']);
  var crowded = Laws.ladderAsks(ladder(['a', 'b', 'c', 'd', 'e'], 0));
  assert.deepEqual(laws(crowded), ['duality', 'division']);
  assert.match(crowded[1].question, /Six names/);
  assert.match(Laws.ladderAsks(ladder(['a', 'b', 'c', 'd', 'e', 'f', 'g'], 7))[0].question, /Rung eight/);
  assert.match(Laws.ladderAsks(ladder(['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h', 'i'], 9))[0].question, /Rung 10/);
});
