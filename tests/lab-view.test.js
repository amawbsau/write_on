'use strict';

// The Lab as three things worth a look (slice 9 of docs/reviews/2026-12-11-ui-slices.md, mockup 6):
// three plain scores, then the findings most important first, each with its paragraph, a plain
// description and the right remedy; every finding can be ignored.
var test = require('node:test');
var assert = require('node:assert/strict');
var Lab = require('../src/lab-view.js');

function finding(kind, blockId, match, extra) {
  var f = { id: kind + blockId + match, kind: kind, blockId: blockId, match: match, severity: 'info' };
  Object.keys(extra || {}).forEach(function (k) { f[k] = extra[k]; });
  return f;
}

var BLOCKS = ['h', 'p1', 'p2', 'p3'];

var REPORT = {
  counts: { longSentences: 1, veryLongSentences: 1, filler: 3, passive: 1, echo: 1, adverbs: 1 },
  findings: [
    finding('filler', 'p1', 'just'),
    finding('passive', 'p2', 'was written'),
    finding('filler', 'p1', 'really'),
    finding('adverb', 'p3', 'quickly'),
    finding('longSentence', 'p3', 'A winding one.', { wordCount: 27, severity: 'warn' }),
    finding('echo', 'p2', 'the the', { severity: 'warn' }),
    finding('filler', 'p3', 'very'),
    finding('veryLongSentence', 'p2', 'A very long one.', { wordCount: 38, severity: 'high' })
  ]
};

test('three plain scores: clear sentences, active voice, long sentences', function () {
  assert.deepEqual(Lab.scores(REPORT.counts, 10), [
    { id: 'clear', label: 'Clear sentences', value: '80%' },
    { id: 'active', label: 'Active voice', value: '90%' },
    { id: 'long', label: 'Long sentences', value: '2' }
  ]);
  assert.deepEqual(Lab.scores({}, 0).map(function (s) { return s.value; }), ['100%', '100%', '0'], 'an empty page');
  assert.equal(Lab.scores({ passive: 9 }, 3)[1].value, '0%', 'never below nothing');
});

test('the findings come most important first, each with its paragraph', function () {
  var list = Lab.worthALook(REPORT.findings, BLOCKS, {});
  assert.deepEqual(list.map(function (f) { return f.kind + ' ¶' + f.paragraph; }), [
    'veryLongSentence ¶3', 'longSentence ¶4', 'passive ¶3', 'filler ¶2', 'filler ¶4', 'echo ¶3', 'adverb ¶4'
  ]);
});

test('filler in one paragraph is one finding, with every word to ghost', function () {
  var filler = Lab.worthALook(REPORT.findings, BLOCKS, {})[3];
  assert.deepEqual(filler.matches, ['just', 'really']);
  assert.equal(filler.description, 'Filler: “just”, “really”. Cut them and see if it reads better.');
});

test('each finding has the right remedy: passive voice gets an active alternative, never Ghost', function () {
  var byKind = {};
  Lab.worthALook(REPORT.findings, BLOCKS, {}).forEach(function (f) { byKind[f.kind] = f.remedy; });
  assert.deepEqual(byKind.veryLongSentence, { id: 'alternative', label: 'Try a shorter take' });
  assert.deepEqual(byKind.longSentence, { id: 'alternative', label: 'Try a shorter take' });
  assert.deepEqual(byKind.passive, { id: 'alternative', label: 'Add an active alternative' });
  assert.deepEqual(byKind.filler, { id: 'ghost', label: 'Ghost these' });
  assert.deepEqual(byKind.adverb, { id: 'alternative', label: 'Try a stronger verb' });
  assert.deepEqual(byKind.echo, { id: 'show', label: 'Show me' });
});

test('the descriptions are plain', function () {
  var text = Lab.worthALook(REPORT.findings, BLOCKS, {}).map(function (f) { return f.description; });
  assert.deepEqual(text, [
    'A very long sentence: 38 words. Readers may lose the thread.',
    'A long sentence: 27 words.',
    'Passive voice: “was written”. Say who does it.',
    'Filler: “just”, “really”. Cut them and see if it reads better.',
    'Filler: “very”. Cut it and see if it reads better.',
    'The same word twice: “the the”.',
    'An adverb: “quickly”. A stronger verb may do its work.'
  ]);
});

test('an ignored finding is left out, by a key that names it', function () {
  var all = Lab.worthALook(REPORT.findings, BLOCKS, {});
  var ignored = {};
  ignored[all[0].key] = true;
  ignored[all[3].key] = true;
  var left = Lab.worthALook(REPORT.findings, BLOCKS, ignored);
  assert.equal(left.length, all.length - 2);
  assert.ok(left.every(function (f) { return f.key !== all[0].key && f.key !== all[3].key; }));
  assert.equal(all[2].key, 'passive|p2|was written');
});

test('a finding in a paragraph the page no longer has still counts, at the end', function () {
  var list = Lab.worthALook([finding('passive', 'gone', 'was seen'), finding('passive', 'p1', 'is done')], BLOCKS, {});
  assert.deepEqual(list.map(function (f) { return f.paragraph; }), [2, 0]);
});

test('the Lab button says how many findings it counts', function () {
  assert.equal(Lab.buttonTitle(0), 'Lab: no findings worth a look');
  assert.equal(Lab.buttonTitle(1), 'Lab: 1 finding worth a look');
  assert.equal(Lab.buttonTitle(4), 'Lab: 4 findings worth a look');
});

test('a phrase becomes an alternative of itself, in the first plain text that holds it', function () {
  var tokens = [
    { kind: 'ghost', text: 'was written' },
    { kind: 'text', value: 'It was written by us.' }
  ];
  assert.deepEqual(Lab.withAlternative(tokens, 'was written'), [
    { kind: 'ghost', text: 'was written' },
    { kind: 'text', value: 'It ' },
    { kind: 'alt', options: ['was written', 'was written'], active: 0 },
    { kind: 'text', value: ' by us.' }
  ]);
  assert.equal(Lab.withAlternative(tokens, 'not there'), null);
  assert.equal(Lab.withAlternative(tokens, ''), null);
});
