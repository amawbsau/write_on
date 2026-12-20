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
    proofs: ['40 homes tested', 'PHPP certified'], use: ['measured', 'comfort'], avoid: ['eco', 'cutting-edge'],
    word: '', firstIn: '', rung: '', givenUp: '', rivalWords: [], ladders: []
  });
  assert.deepEqual(Positioning.card(null), {
    who: '', problem: '', different: '', proofs: [], use: [], avoid: [],
    word: '', firstIn: '', rung: '', givenUp: '', rivalWords: [], ladders: []
  });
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

// phrase-pattern-2 (stream #187): an avoid word matches with either apostrophe and across any spaces.
test('an avoid word is found whichever apostrophe the draft uses, and across a line break', function () {
  var list = Positioning.fromCard({ avoid: ['world\'s first', 'game changer'] });
  var found = Positioning.check(paras(['The world’s first retrofit.', 'A real game\nchanger.']), list);
  assert.deepEqual(found.map(function (f) { return [f.blockId, f.words, f.index]; }), [['b0', 'world’s first', 4], ['b1', 'game\nchanger', 7]]);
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

// The card read through the laws (issue #166, ML2, options L4 and L7; docs/adr/0027): four more
// fields (the word to own, the field you could be first in, the rung you're on, what you've given
// up), the words rivals hold, and the reader's ladders, all entries of the same list.
var LAWS_CARD = {
  word: ' measured ', firstIn: 'homes checked a year after handover', rung: 'third, behind two larger practices',
  givenUp: 'SAP-only jobs', rivalWords: ['certified', 'Certified', 'fast'],
  ladders: [
    { field: 'Passivhaus consultants, Wales', rivals: ['Hafod Building Physics', ' Tyddyn Energy ', ''], you: 2 },
    { field: '', rivals: ['x'], you: 0 }
  ]
};

test('the laws\' fields, rivals\' words and ladders are entries of the card\'s list, and come back as the card', function () {
  var list = Positioning.fromCard(LAWS_CARD);
  assert.deepEqual(list, [
    { kind: 'word', text: 'measured' },
    { kind: 'firstIn', text: 'homes checked a year after handover' },
    { kind: 'rung', text: 'third, behind two larger practices' },
    { kind: 'givenUp', text: 'SAP-only jobs' },
    { kind: 'rivalWord', text: 'certified' },
    { kind: 'rivalWord', text: 'fast' },
    { kind: 'ladder', text: 'Passivhaus consultants, Wales', rungs: 'Hafod Building Physics\nTyddyn Energy', you: 2 }
  ]);
  var c = Positioning.card(list);
  assert.equal(c.word, 'measured');
  assert.equal(c.firstIn, 'homes checked a year after handover');
  assert.equal(c.rung, 'third, behind two larger practices');
  assert.equal(c.givenUp, 'SAP-only jobs');
  assert.deepEqual(c.rivalWords, ['certified', 'fast']);
  assert.deepEqual(c.ladders, [{ field: 'Passivhaus consultants, Wales', rivals: ['Hafod Building Physics', 'Tyddyn Energy'], you: 2 }]);
  var empty = Positioning.card([]);
  assert.deepEqual([empty.word, empty.firstIn, empty.rung, empty.givenUp, empty.rivalWords, empty.ladders], ['', '', '', '', [], []]);
});

test('a ladder is tidied: each rival once, seven at most, your rung within it, five ladders at most, each field once', function () {
  var eight = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'];
  var list = Positioning.list([
    { kind: 'ladder', text: 'one', rungs: 'A\na\n\nB', you: 9 },
    { kind: 'ladder', text: 'One', rungs: 'C', you: 0 },
    { kind: 'ladder', text: 'two', rungs: eight.join('\n'), you: -1 },
    { kind: 'ladder', text: 'three', rungs: 5, you: 'x' },
    { kind: 'ladder', text: 'four' }, { kind: 'ladder', text: 'five' }, { kind: 'ladder', text: 'six' }
  ]);
  assert.deepEqual(list, [
    { kind: 'ladder', text: 'one', rungs: 'A\nB', you: 2 },
    { kind: 'ladder', text: 'two', rungs: eight.slice(0, 7).join('\n'), you: 0 },
    { kind: 'ladder', text: 'three', rungs: '', you: 0 },
    { kind: 'ladder', text: 'four', rungs: '', you: 0 },
    { kind: 'ladder', text: 'five', rungs: '', you: 0 }
  ]);
});

test('the ladders can be replaced in the list, leaving every other entry as it was', function () {
  var list = Positioning.fromCard(Object.assign({}, CARD, LAWS_CARD));
  var next = Positioning.withLadders(list, [{ field: 'Retrofit assessors', rivals: [], you: 0 }]);
  assert.deepEqual(next.filter(function (e) { return e.kind !== 'ladder'; }), list.filter(function (e) { return e.kind !== 'ladder'; }));
  assert.deepEqual(Positioning.card(next).ladders, [{ field: 'Retrofit assessors', rivals: [], you: 0 }]);
  assert.deepEqual(Positioning.withLadders(null, null), []);
  assert.equal(Positioning.isEmpty(next), false);
});

test('drift counts words as the editor does: dashes and Markdown marks are not words', function () {
  var list = Positioning.fromCard(CARD);
  var thirtyEight = new Array(39).join('word ').trim();
  var padded = thirtyEight + ' \u2014 \u2014 \u2014 **';
  assert.deepEqual(Positioning.check(paras([padded]), list), [], '38 words and four marks are under 40');
  assert.equal(Positioning.check(paras([thirtyEight + ' more words']), list).length, 1, '40 words are asked');
});
