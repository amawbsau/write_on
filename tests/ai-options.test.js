'use strict';

// The AI-key options (issue #42, CM11): what each prompt sends, the shelves only behind their
// own setting (off by default), and the rules held in code whatever the provider answers: at most
// five new takes, none while "AI gives feedback only" is on.
var test = require('node:test');
var assert = require('node:assert/strict');
var Options = require('../src/ai-options.js');

var PARAS = [
  { id: 'b1', text: 'Warm homes' },
  { id: 'b2', text: 'A Passivhaus needs almost no heating. The best homes we build.' }
];

var BRIEF = {
  audienceLabel: 'Homeowner',
  awarenessLabel: 'Knows the problem',
  problem: 'cold bedrooms',
  oneThing: 'comfort all year',
  proof: '',
  callToAction: 'book a call',
  tone: ''
};

var SHELVES = {
  aiSendShelves: true,
  proofShelf: [{ kind: 'measured', text: '15 kWh/m²a measured', source: 'PHPP' }, { kind: 'testimonial', text: 'Warmest house we have lived in', source: '' }],
  customerWords: ['the bedroom is freezing']
};

test('the shelves are sent only while their own setting is on, which is off by default', function () {
  assert.equal(Options.sendsShelves(undefined), false);
  assert.equal(Options.sendsShelves({}), false);
  assert.equal(Options.sendsShelves({ aiSendShelves: 'yes' }), false);
  assert.equal(Options.shelvesFor({ proofShelf: SHELVES.proofShelf }), null);
  var s = Options.shelvesFor(SHELVES);
  assert.equal(s.proof.length, 2);
  assert.deepEqual(s.words, ['the bedroom is freezing']);
  assert.deepEqual(Options.shelvesFor({ aiSendShelves: true }), { proof: [], words: [] });
});

test('the brief goes into a prompt as its filled fields, one per line', function () {
  assert.equal(Options.briefText(BRIEF),
    'For: Homeowner\nThey: Knows the problem\nTheir problem, in their words: cold bedrooms\nThe one thing to say: comfort all year\nCall to action: book a call');
  assert.equal(Options.briefText(null), '');
  assert.equal(Options.persona(BRIEF), 'Homeowner');
  assert.equal(Options.persona(null), '');
});

test('the headline prompt sends the takes so far, the brief and the draft, and asks for JSON takes', function () {
  var p = Options.headlinePrompts({ takes: ['Warm homes'], brief: BRIEF, paragraphs: PARAS });
  assert.match(p.system, /five/);
  assert.match(p.system, /\{"takes"/);
  assert.match(p.user, /For: Homeowner/);
  assert.match(p.user, /takes so far:\n- Warm homes/);
  assert.match(p.user, /"""\nWarm homes\n\nA Passivhaus needs almost no heating/);
  var bare = Options.headlinePrompts({ paragraphs: PARAS });
  assert.doesNotMatch(bare.user, /The brief/);
});

test('the sceptic quotes the draft, gives no wording, and sees the proof shelf only when it is passed', function () {
  var without = Options.scepticPrompts({ brief: BRIEF, paragraphs: PARAS });
  assert.match(without.system, /sceptical reader/);
  assert.match(without.system, /reading as: Homeowner/);
  assert.match(without.system, /Never write replacement wording/);
  assert.match(without.system, /exactly/);
  assert.doesNotMatch(without.system + without.user, /proof shelf|15 kWh/);
  var withShelf = Options.scepticPrompts({ brief: BRIEF, paragraphs: PARAS, shelves: Options.shelvesFor(SHELVES) });
  assert.match(withShelf.system, /proof shelf is given/);
  assert.match(withShelf.user, /- 15 kWh\/m²a measured \(PHPP\)\n- Warmest house we have lived in\n/);
  var empty = Options.scepticPrompts({ paragraphs: PARAS, shelves: { proof: [], words: [] } });
  assert.doesNotMatch(empty.system, /reading as|proof shelf/);
});

test('a plan is read as a plan: the sceptic aims at the strategy, not the copy (issue #147, TS1)', function () {
  var copy = Options.scepticPrompts({ brief: BRIEF, paragraphs: PARAS });
  assert.match(copy.system, /a claim without proof/);
  assert.doesNotMatch(copy.system, /read it as a plan/);
  var plan = Options.scepticPrompts({ brief: BRIEF, paragraphs: PARAS, plan: 'strategy' });
  assert.match(plan.system, /This draft is a strategy: read it as a plan, not as copy\. Aim your objections at the plan itself, not the wording/);
  assert.match(plan.system, /how it would most likely fail/);
  assert.doesNotMatch(plan.system, /a claim without proof/);
  assert.match(plan.system, /Never write replacement wording/);
});

test('the persona reads as the brief’s audience and sees customer words only when they are passed', function () {
  var without = Options.personaPrompts({ brief: BRIEF, paragraphs: PARAS });
  assert.match(without.system, /as this reader: Homeowner \(Knows the problem\)/);
  assert.match(without.system, /Never write replacement wording/);
  assert.doesNotMatch(without.user, /freezing/);
  var withWords = Options.personaPrompts({ brief: { audienceLabel: 'Council' }, paragraphs: PARAS, shelves: Options.shelvesFor(SHELVES) });
  assert.match(withWords.system, /this reader: Council\./);
  assert.match(withWords.user, /own words:\n- the bedroom is freezing/);
  assert.equal(Options.personaPrompts({ paragraphs: PARAS }).system.indexOf('reader: .') !== -1, true);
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
  assert.equal(Options.reportNote('sceptic', null), 'The AI sent no report: try again');
  assert.equal(Options.reportNote('sceptic', { comments: [1, 2], unfound: 0, wordingCut: 0 }), 'Sceptic’s objections: 2 comments');
  assert.equal(Options.reportNote('persona', { comments: [1], unfound: 1, wordingCut: 2 }),
    'Persona reader: 1 comment. 1 left out: their words aren’t in this draft. 2 suggested wordings cut');
});
