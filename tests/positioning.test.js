'use strict';

// The positioning card (issue #147, TS3, option M1; src/positioning.js; docs/adr/0021): one card for
// the business, not the draft: who you serve, the problem, what you do differently, three proof
// points, words to use and to avoid. Kept as a list of { kind, text } so it syncs like the shelves;
// a new brief can start from it; a draft that uses an "avoid" word or drifts from it gets a question.
var test = require('node:test');
var assert = require('node:assert/strict');
var Positioning = require('../src/positioning.js');

var CARD = {
  who: 'self-builders and small practices',
  problem: 'comfort and bills they can’t predict',
  different: 'measured, not modelled',
  proofs: ['40 homes tested', 'PHPP certified', ''],
  use: ['measured', 'comfort'],
  avoid: ['eco', 'cutting-edge']
};

test('a card becomes a list of { kind, text } and back, blanks left out', function () {
  var list = Positioning.fromCard(CARD);
  assert.deepEqual(list, [
    { kind: 'who', text: 'self-builders and small practices' },
    { kind: 'problem', text: 'comfort and bills they can’t predict' },
    { kind: 'different', text: 'measured, not modelled' },
    { kind: 'proof', text: '40 homes tested' },
    { kind: 'proof', text: 'PHPP certified' },
    { kind: 'use', text: 'measured' },
    { kind: 'use', text: 'comfort' },
    { kind: 'avoid', text: 'eco' },
    { kind: 'avoid', text: 'cutting-edge' }
  ]);
  assert.deepEqual(Positioning.card(list), {
    who: CARD.who, problem: CARD.problem, different: CARD.different,
    proofs: ['40 homes tested', 'PHPP certified'], use: ['measured', 'comfort'], avoid: ['eco', 'cutting-edge']
  });
  assert.deepEqual(Positioning.card(null), { who: '', problem: '', different: '', proofs: [], use: [], avoid: [] });
});

test('the stored list is tidied: known kinds only, one who, problem and difference, three proofs, each word once', function () {
  var list = Positioning.list([
    { kind: 'who', text: ' builders ' }, { kind: 'who', text: 'architects' }, { kind: 'motto', text: 'x' }, 'loose',
    { kind: 'proof', text: 'a' }, { kind: 'proof', text: 'b' }, { kind: 'proof', text: 'c' }, { kind: 'proof', text: 'd' },
    { kind: 'avoid', text: 'Eco' }, { kind: 'avoid', text: 'eco' }, { kind: 'use', text: 'eco' }, { kind: 'use', text: '' }
  ]);
  assert.deepEqual(list, [
    { kind: 'who', text: 'builders' },
    { kind: 'proof', text: 'a' }, { kind: 'proof', text: 'b' }, { kind: 'proof', text: 'c' },
    { kind: 'avoid', text: 'Eco' }, { kind: 'use', text: 'eco' }
  ]);
  assert.deepEqual(Positioning.list('nope'), []);
  assert.equal(Positioning.isEmpty([]), true);
  assert.equal(Positioning.isEmpty(list), false);
});

test('words to use or avoid typed with commas become one entry each', function () {
  assert.deepEqual(Positioning.words(' eco, cutting-edge,, “green” ;world-class '), ['eco', 'cutting-edge', '“green”', 'world-class']);
  assert.deepEqual(Positioning.words(undefined), []);
});

test('a new brief starts from the card: only its blank fields are filled', function () {
  var list = Positioning.fromCard(CARD);
  assert.deepEqual(Positioning.briefFrom(list, { audience: '', audienceOwn: '', problem: '', oneThing: '', proof: '', tone: 'warm' }), {
    audience: 'own', audienceOwn: 'self-builders and small practices', problem: 'comfort and bills they can’t predict',
    oneThing: 'measured, not modelled', proof: '40 homes tested; PHPP certified', tone: 'warm'
  });
  var kept = Positioning.briefFrom(list, { audience: 'homeowners', audienceOwn: '', problem: 'damp', oneThing: '', proof: '' });
  assert.equal(kept.audience, 'homeowners', 'a reader already chosen stays');
  assert.equal(kept.audienceOwn, '');
  assert.equal(kept.problem, 'damp');
  assert.deepEqual(Positioning.briefFrom([], { problem: '' }), { problem: '' }, 'an empty card fills nothing');
  assert.deepEqual(Positioning.briefFrom(list, null).oneThing, 'measured, not modelled');
});

function paras(texts) {
  return texts.map(function (text, i) { return { id: 'b' + i, text: text }; });
}

test('a word the card avoids is asked about where it is used, once a paragraph a word, whole words only', function () {
  var list = Positioning.fromCard(CARD);
  var found = Positioning.check(paras([
    'Our Eco retrofit gives measured comfort. Eco again.',
    'Economy matters; this is cutting-edge.'
  ]), list);
  assert.deepEqual(found.map(function (f) { return [f.blockId, f.words, f.index]; }), [['b0', 'Eco', 4], ['b1', 'cutting-edge', 25]]);
  assert.equal(found[0].kind, 'positioning');
  assert.match(found[0].question, /avoid “eco”/);
});

test('a piece that uses none of the card\'s words, nor who it serves, is asked once whether it has drifted', function () {
  var list = Positioning.fromCard(CARD);
  var long = 'We fit windows and doors across the region for anyone who asks, at a fair price, quickly and with care. ' +
    'Our team has years of experience and we are proud of our work and our reviews, and we would love to hear from you soon about yours.';
  var found = Positioning.check(paras(['', long]), list);
  assert.equal(found.length, 1);
  assert.equal(found[0].blockId, 'b1');
  assert.equal(found[0].words, '');
  assert.match(found[0].question, /measured, comfort/);
  assert.deepEqual(Positioning.check(paras([long + ' Measured.']), list), [], 'one of its words is enough');
  assert.deepEqual(Positioning.check(paras([long + ' For self-builders and small practices.']), list), [], 'or who it serves');
  assert.deepEqual(Positioning.check(paras(['Short and off message.']), list), [], 'a short piece isn\'t asked');
  assert.deepEqual(Positioning.check(paras([long]), Positioning.fromCard({ avoid: ['eco'] })), [], 'a card with no words to use asks nothing about drift');
  assert.deepEqual(Positioning.check(paras([long]), []), []);
  assert.deepEqual(Positioning.check(null, list), []);
});
