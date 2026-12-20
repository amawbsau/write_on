'use strict';

// Stream #187, lab-engine (owner Q1): one Lab engine. Lab.analyzeLab (src/lab.js), with every lens
// on, is the Lab guide lenses' engine; the lenses are views of its findings. One filler list, from
// src/phrase-lists.js; one name per check ("repeated word").
var test = require('node:test');
var assert = require('node:assert/strict');
var Core = require('../src/core.js');
var Guides = require('../src/style-guides.js');
var PhraseLists = require('../src/phrase-lists.js');
var LabView = require('../src/lab-view.js');
var Lab = require('../src/lab.js');

function draft(paragraphs) {
  return Core.createDocument({
    title: 'Test draft',
    blocks: paragraphs.map(function (p) { return Core.createBlock('p', [p]); })
  });
}

function found(findings) {
  return findings.map(function (f) { return f.kind + ':' + f.match; });
}

function marks(report) {
  return report.findings.map(function (f) { return f.lensId + ':' + f.phrase; });
}

var ALL_LENSES = ['grammar', 'weak', 'long', 'convoluted', 'tone', 'filler'];

test('each lens names the checks of the one engine it shows', function () {
  assert.deepEqual(Lab.LAB_LENSES.map(function (l) { return [l.id, l.kinds]; }), [
    ['grammar', ['repeatedWord', 'article', 'spaceBeforePunctuation']],
    ['weak', ['passive', 'expletive', 'adverb']],
    ['long', ['longSentence', 'veryLongSentence']],
    ['convoluted', ['convoluted']],
    ['tone', ['overFormal']],
    ['filler', ['filler']]
  ]);
  assert.equal(Guides.LAB_GUIDE_LENSES, Lab.LAB_LENSES, 'the Lab guide offers the engine’s lenses');
  assert.equal(Lab.LAB_LENSES[0].label, 'Check grammar and typos');
});

test('the Lab guide lenses mark exactly what the engine finds, each at its lens', function () {
  var doc = draft([
    'There is a plan. The the report was written by a heir \\, and we really agree.',
    'We should facilitate the plan quickly today.'
  ]);
  var engine = Lab.analyzeLab(doc);
  var lenses = Guides.analyzeLabGuideLenses(doc, ALL_LENSES);
  assert.deepEqual(found(engine.findings), [
    'repeatedWord:The the', 'article:a heir', 'spaceBeforePunctuation:r ,', 'passive:was written', 'expletive:There is a plan.',
    'filler:really', 'adverb:quickly', 'overFormal:facilitate'
  ]);
  assert.deepEqual(marks(lenses), [
    'grammar:The the', 'grammar:a heir', 'grammar:r ,', 'weak:was written', 'weak:There is a plan.',
    'filler:really', 'weak:quickly', 'tone:facilitate'
  ]);
  assert.deepEqual(lenses.findings.map(function (f) { return f.message; }), engine.findings.map(function (f) { return f.message; }));
  assert.deepEqual(lenses.countsByLens, { grammar: 3, weak: 3, long: 0, convoluted: 0, tone: 1, filler: 1 });
});

test('with some lenses on, the engine runs only their checks', function () {
  var doc = draft(['The the report was written very slowly.']);
  assert.deepEqual(found(Lab.analyzeLab(doc, ['filler']).findings), ['filler:very']);
  assert.deepEqual(found(Lab.analyzeLab(doc, []).findings), []);
  assert.deepEqual(marks(Guides.analyzeLabGuideLenses(doc, ['grammar'])), ['grammar:The the']);
  assert.deepEqual(Guides.analyzeLabGuideLenses(doc, []).findings, []);
});

test('a repeated word has one name in the Lab and in the grammar lens', function () {
  var doc = draft(['We sat by the the door.']);
  var f = Lab.analyzeLab(doc).findings[0];
  assert.equal(f.kind, 'repeatedWord');
  assert.equal(f.message, 'Repeated word "the the".');
  assert.equal(f.replacement, 'the');
  assert.equal(Lab.analyzeLab(doc).counts.repeatedWords, 1);
  var shown = LabView.worthALook(LabView.collect({ lab: Lab.analyzeLab(doc).findings }), [doc.blocks[0].id], {});
  assert.equal(shown[0].description, 'A repeated word: “the the”.');
  assert.equal(Guides.analyzeLabGuideLenses(doc, ['grammar']).findings[0].message, 'Repeated word "the the".');
});

test('a long sentence has one name and one message in the Lab and the long lens', function () {
  var long = 'Alpha bravo charlie delta echo foxtrot golf hotel india juliet kilo lima mike november oscar papa ' +
    'quebec romeo sierra tango uniform victor whiskey xray yankee.';
  var veryLong = 'Alpha ' + 'and more '.repeat(17) + 'end.';
  var report = Lab.analyzeLab(draft([long, veryLong]));
  assert.deepEqual(report.findings.map(function (f) { return [f.kind, f.wordCount, f.severity, f.message]; }), [
    ['longSentence', 25, 'warn', 'Long sentence (25 words) — test splitting into two breaths.'],
    ['veryLongSentence', 36, 'high', 'Very long sentence (36 words) — test splitting into two breaths.']
  ]);
  assert.equal(Lab.LONG_SENTENCE_WORDS, 25);
  assert.equal(Lab.VERY_LONG_SENTENCE_WORDS, 35);
  var lens = Guides.analyzeLabGuideLenses(draft([long, veryLong]), ['long']);
  assert.deepEqual(lens.findings.map(function (f) { return f.severity; }), ['warn', 'high']);
});

test('the one filler list is phrase-lists.js’s, in the Lab and the filler lens alike', function () {
  var filler = PhraseLists.entries(PhraseLists.FILLER).map(function (e) { return e.phrase; });
  assert.equal(filler.length, 46);
  ['just', 'probably', 'arguably', 'in order to', 'more or less'].forEach(function (w) {
    assert.ok(filler.indexOf(w) !== -1, w);
  });
  var doc = draft(['We just probably, arguably, need it in order to ship.']);
  assert.deepEqual(found(Lab.analyzeLab(doc, ['filler']).findings), ['filler:just', 'filler:probably', 'filler:arguably', 'filler:in order to']);
  assert.deepEqual(marks(Guides.analyzeLabGuideLenses(doc, ['filler'])), ['filler:just', 'filler:probably', 'filler:arguably', 'filler:in order to']);
  assert.equal(Lab.analyzeLab(doc).counts.adverbs, 0, 'arguably is filler, not an adverb to strengthen');
});

test('the weak lens marks the passive words and the expletive opener, not the whole passive sentence', function () {
  var doc = draft(['The memo was written and was sent. It is clear that we were told.']);
  assert.deepEqual(marks(Guides.analyzeLabGuideLenses(doc, ['weak'])), [
    'weak:was written', 'weak:was sent', 'weak:were told', 'weak:It is clear that we were told.'
  ]);
});

test('an over-formal word offers phrase-lists.js’s plainer word, only in a plain-voiced draft', function () {
  var entries = PhraseLists.entries(PhraseLists.OVER_FORMAL);
  assert.deepEqual(entries[0], { phrase: 'utilization', plainer: ['use'], source: 'write-on' });
  assert.equal(entries.length, 13);
  var f = Lab.analyzeLab(draft(['We need synergy now.'])).findings[0];
  assert.deepEqual([f.kind, f.match, f.replacement, f.message], ['overFormal', 'synergy', 'fit', 'Over-formal word "synergy" breaks plain voice — try "fit".']);
  var learned = draft(['Institutional synergistic paradigmatic operationalization deliverables.']);
  assert.deepEqual(Lab.analyzeLab(learned, ['tone']).findings, [], 'a draft whose words run long is not plain-voiced');
});

test('a convoluted sentence is found by its pauses', function () {
  var sentence = 'The plan, which we wrote, failed; the team, tired and late, left the work for another day and then went home.';
  var report = Lab.analyzeLab(draft([sentence]), ['convoluted']);
  assert.deepEqual(report.findings.map(function (f) { return [f.kind, f.match, f.message]; }), [
    ['convoluted', sentence, 'Convoluted clause chain (5 pauses / nested clauses) — untangle the core claim.']
  ]);
  assert.equal(report.counts.convoluted, 1);
});

test('the Lab list shows only the checks it has a card for: a lens-only finding hides no other card', function () {
  var doc = draft(['We facilitate it.']);
  var report = Lab.analyzeLab(doc);
  assert.deepEqual(found(report.findings), ['overFormal:facilitate']);
  var phrase = { id: 'wordy', list: 'wordy', blockId: doc.blocks[0].id, index: 3, words: 'facilitate', phrase: 'facilitate', plainer: ['help'], question: 'q' };
  var list = LabView.collect({ lab: report.findings, phrases: [phrase] });
  assert.deepEqual(list.map(function (f) { return f.lens + ':' + f.kind; }), ['phrases:phrase']);
});

test('the style guides read passives with the Lab’s one pattern', function () {
  var report = Guides.analyzeStyleGuides(draft(['The report was written by staff.']), ['orwell']);
  assert.deepEqual(report.findings.map(function (f) { return f.phrase; }), ['was written']);
  assert.equal(Guides.PASSIVE_VERBS_RE, undefined);
});
