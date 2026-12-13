'use strict';

// Writing help, item 5 (issue #22): the readability gauge. Flesch reading ease and Flesch–Kincaid
// grade for the draft and for each paragraph, with syllables counted by rule; the average
// sentence, split as the rhythm view splits it; and the draft's three hardest paragraphs. It
// measures; it never rewrites.
var test = require('node:test');
var assert = require('node:assert/strict');
var Readability = require('../src/readability.js');
var Rhythm = require('../src/rhythm.js');

function paras(texts) {
  return texts.map(function (t, i) { return { id: 'p' + (i + 1), text: t }; });
}

test('syllables are counted by rule on known words', function () {
  var known = {
    the: 1, cat: 1, a: 1, you: 1, make: 1, makes: 1, lines: 1, jumped: 1, goes: 1, free: 1, through: 1,
    water: 2, table: 2, people: 2, simple: 2, wanted: 2, yellow: 2, pages: 2, boxes: 2, going: 2, being: 2, lovely: 2,
    beautiful: 3, syllable: 3, completely: 3, media: 3, radio: 3, giant: 2, special: 2, nation: 2,
    readability: 5, elephant: 3, university: 5
  };
  Object.keys(known).forEach(function (w) {
    assert.equal(Readability.syllables(w), known[w], w);
  });
});

test('a few common words the rules miscount are known by name', function () {
  assert.equal(Readability.syllables('idea'), 3);
  assert.equal(Readability.syllables('area'), 3);
  assert.equal(Readability.syllables('create'), 2);
  assert.equal(Readability.syllables('quiet'), 2);
  assert.equal(Readability.syllables('science'), 2);
});

test('syllables ignore case, apostrophes and hyphens; a figure is one, an empty word none', function () {
  assert.equal(Readability.syllables('Water'), 2);
  assert.equal(Readability.syllables('don’t'), 1);
  assert.equal(Readability.syllables('well-known'), 2);
  assert.equal(Readability.syllables('2026'), 1);
  assert.equal(Readability.syllables(''), 0);
});

test('reading ease and grade for the draft, by Flesch’s and Flesch–Kincaid’s formulas', function () {
  // 2 sentences, 13 words, 17 syllables.
  var r = Readability.measure(paras(['The cat sat on the mat. Water makes people simple, the table said.']));
  assert.equal(r.sentences, 2);
  assert.equal(r.words, 13);
  assert.equal(r.syllables, 17);
  // 206.835 − 1.015 × 6.5 − 84.6 × 17/13 = 89.6; 0.39 × 6.5 + 11.8 × 17/13 − 15.59 = 2.4
  assert.equal(r.ease, 90);
  assert.equal(r.grade, 2.4);
  assert.equal(r.average, 6.5);
});

test('ease stays within 0 to 100 and grade at 0 or above', function () {
  var easy = Readability.measure(paras(['Go. Run. Sit.']));
  assert.equal(easy.ease, 100);
  assert.equal(easy.grade, 0);
  var hard = Readability.measure(paras(['Institutionalised interdisciplinary epistemological considerations notwithstanding, ' +
    'contemporaneous administrative reorganisation necessitates comprehensive reconsideration of organisational accountability.']));
  assert.equal(hard.ease, 0);
  assert.ok(hard.grade > 20, String(hard.grade));
});

test('the average sentence matches the rhythm view’s', function () {
  var texts = ['It rose 3.5 per cent, e.g. in May. “Good,” she said. (It was.) 2027 is next.', 'Short one here. A somewhat longer sentence follows it now.'];
  assert.equal(Readability.measure(paras(texts)).average, Rhythm.measure(paras(texts)).average);
});

test('a draft with no words has no scores', function () {
  var r = Readability.measure(paras(['', '— …']));
  assert.equal(r.words, 0);
  assert.equal(r.ease, null);
  assert.equal(r.grade, null);
  assert.equal(r.average, 0);
  assert.deepEqual(r.hardest, []);
  assert.deepEqual(Readability.measure(null).paragraphs, []);
});

test('each paragraph has its own scores; one with no words has none', function () {
  var r = Readability.measure(paras(['The cat sat on the mat.', '']));
  assert.deepEqual(r.paragraphs[0], { id: 'p1', words: 6, sentences: 1, syllables: 6, ease: 100, grade: 0 });
  assert.deepEqual(r.paragraphs[1], { id: 'p2', words: 0, sentences: 0, syllables: 0, ease: null, grade: null });
});

var EASY = 'The dog ran to the shop. It got a bun. Then it went home to bed.';
var HARD = 'Notwithstanding considerable organisational complexity, the administration’s comprehensive ' +
  'reconsideration of interdepartmental responsibilities necessitated substantial institutional realignment.';
var HARDER = 'Epistemological indeterminacy, characteristically unacknowledged, systematically undermines ' +
  'contemporaneous interdisciplinary methodological generalisations.';
var MIDDLE = 'Our committee considered several proposals before deciding which recommendation deserved further investigation and funding.';

test('the three hardest paragraphs, hardest first, by grade', function () {
  var r = Readability.measure(paras([EASY, HARD, MIDDLE, HARDER, EASY]));
  assert.deepEqual(r.hardest.map(function (h) { return h.id; }), ['p4', 'p2', 'p3']);
  assert.ok(r.hardest[0].grade >= r.hardest[1].grade);
});

test('a paragraph too short to judge fairly is never among the hardest', function () {
  var r = Readability.measure(paras(['Notwithstanding interdepartmental considerations.', EASY]));
  assert.deepEqual(r.hardest.map(function (h) { return h.id; }), ['p2']);
});

test('ease bands name how hard a score reads', function () {
  assert.equal(Readability.band(95), 'very easy');
  assert.equal(Readability.band(85), 'easy');
  assert.equal(Readability.band(75), 'fairly easy');
  assert.equal(Readability.band(65), 'plain English');
  assert.equal(Readability.band(55), 'fairly hard');
  assert.equal(Readability.band(40), 'hard');
  assert.equal(Readability.band(10), 'very hard');
  assert.equal(Readability.band(null), '');
});

test('the gauge’s words: the scores, the average sentence, and each hard paragraph by its number on the page', function () {
  var r = Readability.measure(paras([EASY, HARD]));
  var v = Readability.view(r, ['h1', 'p1', 'p2']);
  assert.equal(v.empty, false);
  assert.equal(v.ease, String(r.ease));
  assert.equal(v.easeBand, Readability.band(r.ease));
  assert.equal(v.grade, String(r.grade));
  assert.equal(v.average, '7.8');
  assert.equal(v.hardest.length, 2);
  assert.equal(v.hardest[0].id, 'p2');
  assert.equal(v.hardest[0].number, 3);
  assert.equal(v.hardest[0].label, '¶ 3: grade ' + r.hardest[0].grade + ', ' + Readability.band(r.hardest[0].ease));
});

test('the gauge’s words for a draft with nothing to measure', function () {
  var v = Readability.view(Readability.measure([]), []);
  assert.equal(v.empty, true);
  assert.equal(v.ease, '–');
  assert.equal(v.grade, '–');
  assert.equal(v.average, '–');
  assert.deepEqual(v.hardest, []);
});
