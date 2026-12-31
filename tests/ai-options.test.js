'use strict';

// The AI's headline takes (issue #42, CM11): what the prompt sends (the heading's takes and the
// draft, nothing else), and the rules held in code whatever the provider answers: at most five new
// takes, none while "AI gives feedback only" is on.
var test = require('node:test');
var assert = require('node:assert/strict');
var Options = require('../src/ai-options.js');

var PARAS = [
  { id: 'b1', text: 'Warm homes' },
  { id: 'b2', text: 'A Passivhaus needs almost no heating. The best homes we build.' }
];

test('the headline prompt sends the takes so far and the draft, whatever else it is given, and asks for JSON takes', function () {
  var p = Options.headlinePrompts({ takes: ['Warm homes', 'Warmer homes'], paragraphs: PARAS, brief: { audienceLabel: 'Homeowner', oneThing: 'comfort' } });
  assert.match(p.system, /five/);
  assert.match(p.system, /\{"takes"/);
  assert.equal(p.user, 'The heading’s takes so far:\n- Warm homes\n- Warmer homes\n\n' +
    'The draft:\n\n"""\nWarm homes\n\nA Passivhaus needs almost no heating. The best homes we build.\n"""');
  assert.doesNotMatch(p.system, /brief/i);
  assert.equal(Options.headlinePrompts({}).user, 'The heading’s takes so far:\n\n\nThe draft:\n\n"""\n\n"""');
});

test('new takes: one line each, cleaned, none the heading has, five at most', function () {
  var answer = 'Here you are: ' + JSON.stringify({ takes: [
    '1. "Warm all winter, for almost nothing"', '- Warm homes', '**Comfort, every room**', 'Comfort, every room',
    'A', 'B', 'C', 'D', 'x'.repeat(201), 42
  ] });
  var res = Options.headlines(answer, ['Warm homes'], false);
  assert.deepEqual(res.takes, ['Warm all winter, for almost nothing', 'Comfort, every room', 'A', 'B', 'C']);
  assert.equal(res.dropped, 0);
  assert.equal(Options.MAX_TAKES, 5);
});

test('while "AI gives feedback only" is on, no take is kept: a take is wording', function () {
  var res = Options.headlines(JSON.stringify({ takes: ['One', 'Two'] }), [], true);
  assert.deepEqual(res, { takes: [], dropped: 2 });
});

test('an answer that is not takes reads as none', function () {
  assert.equal(Options.headlines('no json here', []), null);
  assert.equal(Options.headlines('{"takes": "one"}', []), null);
  assert.equal(Options.headlines('{broken}', []), null);
  assert.equal(Options.headlines('} {', []), null);
  assert.deepEqual(Options.headlines('{"takes":[]}').takes, []);
});

test('the toast lines say what came back and what was left out', function () {
  assert.equal(Options.headlinesNote(null), 'The AI sent no takes: try again');
  assert.equal(Options.headlinesNote({ takes: [], dropped: 2 }), '2 takes left out: AI gives feedback only');
  assert.equal(Options.headlinesNote({ takes: [], dropped: 0 }), 'No new takes: the AI’s were ones the heading has');
  assert.equal(Options.headlinesNote({ takes: ['a'], dropped: 0 }), '1 new take from your AI: add the ones you like');
});
