'use strict';

var test = require('node:test');
var assert = require('node:assert/strict');
var FeedbackOnly = require('../src/feedback-only.js');

var ON = { aiFeedbackOnly: true, provider: 'anthropic', apiKey: 'k', model: 'm' };
var OFF = { provider: 'anthropic', apiKey: 'k', model: 'm' };

test('the setting starts off: only true turns it on', function () {
  assert.equal(FeedbackOnly.isOn(undefined), false);
  assert.equal(FeedbackOnly.isOn({}), false);
  assert.equal(FeedbackOnly.isOn({ aiFeedbackOnly: 'yes' }), false);
  assert.equal(FeedbackOnly.isOn(ON), true);
});

test('?? asks no AI for wording while it is on: the settings it uses have no provider', function () {
  var s = FeedbackOnly.wordingSettings(ON);
  assert.equal(s.provider, 'none');
  assert.equal(s.apiKey, '');
  assert.equal(ON.provider, 'anthropic', 'the stored settings are untouched');
  assert.equal(FeedbackOnly.wordingSettings(OFF), OFF);
});

test('alternatives from an AI are dropped in code while it is on; offline synonyms stay', function () {
  var ai = { alternatives: ['a', 'b'], source: 'anthropic' };
  assert.deepEqual(FeedbackOnly.alternatives(ai, ON), { alternatives: [], source: 'anthropic', dropped: 2 });
  assert.equal(FeedbackOnly.alternatives(ai, OFF), ai);
  var offline = { alternatives: ['c'], source: 'offline' };
  assert.equal(FeedbackOnly.alternatives(offline, ON), offline);
  assert.deepEqual(FeedbackOnly.alternatives(null, ON), { alternatives: [], source: 'offline', dropped: 0 });
});

test('the AI style review keeps its findings and reasons but loses every suggested wording', function () {
  var res = {
    source: 'openai',
    scorecard: { flags: 2 },
    findings: [
      { id: '1', kind: 'swap', action: 'alt', phrase: 'utilise', suggestion: 'use', message: 'Plain words', wordsSaved: 0 },
      { id: '2', kind: 'question', action: 'ghost', phrase: 'very', suggestion: '', message: 'Needed?', wordsSaved: 1 }
    ]
  };
  var out = FeedbackOnly.styleReview(res, ON);
  assert.deepEqual(out.findings[0], { id: '1', kind: 'question', action: 'ghost', phrase: 'utilise', suggestion: '', message: 'Plain words', wordsSaved: 1 });
  assert.deepEqual(out.findings[1], res.findings[1]);
  assert.equal(out.source, 'openai');
  assert.equal(out.dropped, 1);
  assert.equal(res.findings[0].suggestion, 'use', 'the answer itself is untouched');
  assert.equal(FeedbackOnly.styleReview(res, OFF), res);
});

test('the offline style review is rules, not AI: it passes as it is', function () {
  var res = { source: 'offline', findings: [{ kind: 'swap', suggestion: 'use', phrase: 'utilise' }] };
  assert.equal(FeedbackOnly.styleReview(res, ON), res);
  assert.equal(FeedbackOnly.styleReview(null, ON), null);
});

test('AI trims show what to cut and why, without new wording', function () {
  var res = {
    source: 'gemini',
    proposals: [
      { id: 't1', phrase: 'in order to', replacement: 'to', wordsSaved: 2, reason: 'Wordy' },
      { id: 't2', phrase: 'really', replacement: '', wordsSaved: 1, reason: 'Filler' }
    ]
  };
  var out = FeedbackOnly.trims(res, ON);
  assert.deepEqual(out.proposals[0], { id: 't1', phrase: 'in order to', replacement: '', wordsSaved: 3, reason: 'Wordy' });
  assert.deepEqual(out.proposals[1], res.proposals[1]);
  assert.equal(out.dropped, 1);
  assert.equal(FeedbackOnly.trims(res, OFF), res);
  var offline = { source: 'offline', proposals: [{ phrase: 'x', replacement: 'y' }] };
  assert.equal(FeedbackOnly.trims(offline, ON), offline);
  assert.deepEqual(FeedbackOnly.trims({ source: 'gemini' }, ON).proposals, []);
});

test('what the toast says when wording was dropped', function () {
  assert.equal(FeedbackOnly.droppedNote(0), '');
  assert.equal(FeedbackOnly.droppedNote(1), '1 suggested wording left out: AI gives feedback only');
  assert.equal(FeedbackOnly.droppedNote(3), '3 suggested wordings left out: AI gives feedback only');
});

test('answers missing their lists, or a phrase, are read as empty', function () {
  assert.deepEqual(FeedbackOnly.alternatives({ source: 'openai' }, ON).dropped, 0);
  assert.deepEqual(FeedbackOnly.styleReview({ source: 'openai' }, ON).findings, []);
  assert.equal(FeedbackOnly.trims({ source: 'openai', proposals: [{ replacement: 'x' }] }, ON).proposals[0].wordsSaved, 0);
});

test('a reader report never carries wording, whatever the setting: only the quote and the comment stay', function () {
  var res = {
    saying: 'Timber outlasts brick.',
    comments: [
      { quote: 'Here is why', comment: 'Why?', suggestion: 'Here is the reason' },
      { quote: 'damp', comment: 'Damp?', replacement: 'wet', rewrite: 'Wet rots walls' },
      { quote: 'walls', comment: 'Which?', blockId: 'b3' },
      'not an object',
      null
    ]
  };
  var out = FeedbackOnly.report(res);
  assert.deepEqual(JSON.parse(JSON.stringify(out.comments)), [
    { quote: 'Here is why', comment: 'Why?' },
    { quote: 'damp', comment: 'Damp?' },
    { quote: 'walls', comment: 'Which?' }
  ]);
  assert.equal(out.dropped, 2);
  assert.equal(out.saying, 'Timber outlasts brick.');
  assert.deepEqual(JSON.parse(JSON.stringify(FeedbackOnly.report(null))), { saying: '', comments: [], dropped: 0 });
});

test('words saved by a dropped wording are counted as the editor counts words', function () {
  var out = FeedbackOnly.styleReview({ source: 'openai', findings: [
    { id: '1', kind: 'swap', action: 'alt', phrase: 'a \u2014 b', suggestion: 'c', message: 'm', wordsSaved: 0 }
  ] }, ON);
  assert.equal(out.findings[0].wordsSaved, 2);
});
