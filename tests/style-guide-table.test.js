'use strict';

// Each style guide is one complete table entry (stream #187, guide-table): its rules, its own
// structural check, whether its finds count as words to cut, and which rules are figures of
// speech. analyzeStyleGuides only loops over the table, so a guide is added or changed in one place.
var test = require('node:test');
var assert = require('node:assert/strict');
var Core = require('../src/core.js');
var Guides = require('../src/style-guides.js');
var Fixture = require('./fixtures/style-guides-fixture.js');
var GOLDEN = require('./fixtures/style-guides-golden.json');

function draft(paragraphs) {
  return Core.createDocument({
    title: 'Test draft',
    blocks: paragraphs.map(function (p) { return Core.createBlock('p', [p]); })
  });
}

function guide(id) {
  return Guides.STYLE_GUIDES.filter(function (g) { return g.id === id; })[0];
}

test('every guide finds exactly what it found before it became a table entry', function () {
  var now = Fixture.reports(Guides, Core);
  Object.keys(GOLDEN).forEach(function (key) {
    assert.deepEqual(now[key], GOLDEN[key], 'the "' + key + '" report is unchanged');
  });
});

test('the fixture sets off every rule of every guide', function () {
  var messages = {};
  GOLDEN.all.findings.forEach(function (f) { messages[f.guideId + '|' + f.message] = true; });
  Guides.STYLE_GUIDES.forEach(function (g) {
    g.rules.forEach(function (rule) {
      assert.ok(messages[g.id + '|' + rule.msg], g.id + ' rule "' + rule.msg + '" is in the fixture');
    });
  });
});

test('a guide says itself whether its finds count as words to cut', function () {
  var counting = Guides.STYLE_GUIDES.filter(function (g) { return g.countsSavings; }).map(function (g) { return g.id; });
  assert.deepEqual(counting, ['orwell', 'strunk', 'zinsser']);
  Guides.STYLE_GUIDES.forEach(function (g) {
    assert.equal(typeof g.countsSavings, 'boolean', g.id + ' says whether it counts savings');
  });
});

test('a figure of speech is known by its rule’s figure, not by the words of its label', function () {
  var figures = {};
  Guides.STYLE_GUIDES.forEach(function (g) {
    g.rules.forEach(function (rule) {
      if (rule.figure) figures[rule.figure] = (figures[rule.figure] || 0) + 1;
    });
  });
  assert.deepEqual(figures, { metaphor: 2, buzzword: 1, cliche: 2 });

  var doc = draft(['At the end of the day, going forward, we move the needle.']);
  var before = Guides.analyzeStyleGuides(doc, ['orwell', 'economist']).scorecard.buzzOrMetaphorCount;
  assert.equal(before, 3);
  var orwell = guide('orwell');
  var label = orwell.rules[0].rule;
  orwell.rules[0].rule = 'Rule 1 · Tired image';
  try {
    assert.equal(Guides.analyzeStyleGuides(doc, ['orwell', 'economist']).scorecard.buzzOrMetaphorCount, before,
      'rewording a label leaves the scorecard alone');
  } finally {
    orwell.rules[0].rule = label;
  }
});

test('a guide added to the table is read whole: its rules, its own check and its savings', function () {
  Guides.STYLE_GUIDES.push({
    id: 'test',
    name: 'Test guide',
    shortName: 'Test',
    subtitle: 'For the table',
    colorToken: 'navy',
    countsSavings: true,
    rules: [{ re: /\bwhole lot of\b/gi, rule: 'Padding', replacement: 'much', figure: 'cliche', msg: 'Say "much".' }],
    check: function (block, sentences) {
      return sentences.length > 1
        ? [{ ruleLabel: 'Two sentences', kind: 'sentence', phrase: sentences[1], suggestion: '', action: 'ghost', wordsSaved: 0, message: 'A second sentence.' }]
        : [];
    }
  });
  try {
    var report = Guides.analyzeStyleGuides(draft(['A whole lot of rain fell. Then it stopped.']), ['test']);
    assert.deepEqual(report.findings.map(function (f) { return [f.guideId, f.guideName, f.ruleLabel, f.phrase, f.suggestion]; }), [
      ['test', 'Test guide', 'Padding', 'whole lot of', 'much'],
      ['test', 'Test guide', 'Two sentences', 'Then it stopped.', '']
    ]);
    assert.equal(report.scorecard.wordsToCut, 2);
    assert.equal(report.scorecard.buzzOrMetaphorCount, 1);
  } finally {
    Guides.STYLE_GUIDES.pop();
  }
});

test('a phrase rule matches the phrase across a line break and with either apostrophe', function () {
  var report = Guides.analyzeStyleGuides(draft([
    'At the end of the\nday the Achilles’ heel showed; it goes without\nsaying that we met prior to it.'
  ]), ['orwell', 'zinsser', 'plain']);
  assert.deepEqual(report.findings.map(function (f) { return f.phrase; }), [
    'At the end of the\nday', 'Achilles’ heel', 'it goes without\nsaying that', 'prior to'
  ]);
});

test('a phrase rule matches whole words in any script, not inside one', function () {
  var report = Guides.analyzeStyleGuides(draft(['Cafésufficient is one word; Ωcommence too.']), ['orwell']);
  assert.deepEqual(report.findings, []);
});
