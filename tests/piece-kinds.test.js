'use strict';

// Kinds of piece (issue #147, slice TS1, X1): what each kind shows and stores.
var test = require('node:test');
var assert = require('node:assert/strict');
var Kinds = require('../src/piece-kinds.js');

test('the kinds, in the picker’s order', function () {
  assert.deepEqual(Kinds.KINDS.map(function (k) { return k.id; }), ['marketing', 'proposal', 'problem', 'strategy', 'decision']);
  assert.equal(Kinds.KINDS[3].label, 'Strategy');
});

test('a draft’s kind is read from its meta, and an unknown or missing one is none', function () {
  assert.equal(Kinds.kindOf({ pieceKind: 'strategy' }), 'strategy');
  assert.equal(Kinds.kindOf({ pieceKind: 'novel' }), '');
  assert.equal(Kinds.kindOf({}), '');
  assert.equal(Kinds.kindOf(null), '');
  assert.equal(Kinds.kindOf([]), '');
});

test('only a known kind is stored', function () {
  assert.deepEqual(Kinds.metaFields({ pieceKind: 'decision', brief: {} }), { pieceKind: 'decision' });
  assert.deepEqual(Kinds.metaFields({ pieceKind: 'poem' }), {});
  assert.deepEqual(Kinds.metaFields(undefined), {});
});

test('each kind describes itself for the picker; none has no note', function () {
  assert.deepEqual(Kinds.describe(''), { id: '', label: 'Not set', note: '' });
  assert.match(Kinds.describe('strategy').note, /diagnosis, a guiding policy and coherent actions \(after Rumelt\)\. No call to action/);
  assert.match(Kinds.describe('marketing').note, /call to action/);
});

test('a strategy shows no call to action or awareness, and names its fields for a plan', function () {
  assert.equal(Kinds.showsField('strategy', 'callToAction'), false);
  assert.equal(Kinds.showsField('strategy', 'awareness'), false);
  assert.equal(Kinds.showsField('strategy', 'problem'), true);
  assert.equal(Kinds.showsField('', 'callToAction'), true);
  assert.equal(Kinds.showsField('marketing', 'awareness'), true);
  assert.equal(Kinds.fieldLabel('strategy', 'oneThing'), 'The guiding policy, in a sentence');
  assert.equal(Kinds.fieldLabel('decision', 'oneThing'), 'The recommendation');
  assert.equal(Kinds.fieldLabel('marketing', 'oneThing'), '');
  assert.equal(Kinds.fieldLabel('', 'problem'), '');
});

test('the checks read a brief without the fields its kind hides, and keep null', function () {
  var brief = { audience: 'council', callToAction: 'Call us', awareness: 'problem', awarenessLabel: 'Knows the problem', oneThing: 'Fabric first' };
  var plan = Kinds.briefFor('strategy', brief);
  assert.equal(plan.callToAction, '');
  assert.equal(plan.awareness, '');
  assert.equal(plan.awarenessLabel, '');
  assert.equal(plan.oneThing, 'Fabric first');
  assert.equal(brief.callToAction, 'Call us', 'the brief itself is left alone');
  assert.deepEqual(Kinds.briefFor('', brief), brief);
  assert.equal(Kinds.briefFor('strategy', null), null);
});

test('the lenses follow the kind: a strategy drops “so what” and adds the bad-strategy lens', function () {
  var report = { claims: [1], benefits: [2], end: [3] };
  assert.deepEqual(Kinds.lenses('strategy', report), { claims: [1], end: [3] });
  assert.deepEqual(Kinds.lenses('marketing', report), report);
  assert.deepEqual(Kinds.lenses('', report), report);
  assert.equal(report.benefits.length, 1, 'the report itself is left alone');
  assert.equal(Kinds.addsLens('strategy', 'badStrategy'), true);
  assert.equal(Kinds.addsLens('decision', 'badStrategy'), false);
  assert.equal(Kinds.addsLens('', 'badStrategy'), false);
});

test('the scaffolds and the cards’ first group follow the kind; none offers every scaffold', function () {
  assert.equal(Kinds.offersFramework('strategy', 'kernel'), true);
  assert.equal(Kinds.offersFramework('strategy', 'aida'), false);
  assert.equal(Kinds.offersFramework('marketing', 'kernel'), false);
  ['pas', 'aida', 'bab', 'kernel'].forEach(function (f) { assert.equal(Kinds.offersFramework('', f), true, f); });
  assert.equal(Kinds.deck('strategy'), 'laws', 'the laws first for a strategy (issue #166, ML1)');
  assert.equal(Kinds.deck('marketing'), 'laws', 'and for a marketing piece');
  assert.equal(Kinds.deck('proposal'), 'plans');
  assert.equal(Kinds.deck(''), 'clarity');
});

test('the sceptic reads a plan as a plan: strategies, decisions and proposals', function () {
  assert.equal(Kinds.planName('strategy'), 'strategy');
  assert.equal(Kinds.planName('decision'), 'decision memo');
  assert.equal(Kinds.planName('proposal'), 'proposal or bid');
  assert.equal(Kinds.planName('marketing'), '');
  assert.equal(Kinds.planName(''), '');
});

test('the positioning card’s lens reads a piece that speaks for the business, or one with no kind (issue #147, TS3)', function () {
  assert.deepEqual(['', 'marketing', 'proposal', 'problem', 'strategy', 'decision', 'unknown'].map(Kinds.checksPositioning),
    [true, true, true, false, false, false, true]);
});

test('who else reads this (TS2) is a brief field every kind shows, and the Plan parts follow the kind', function () {
  assert.ok(Kinds.FIELDS.indexOf('readers') !== -1);
  ['', 'marketing', 'proposal', 'problem', 'strategy', 'decision'].forEach(function (id) {
    assert.equal(Kinds.showsField(id, 'readers'), true, id);
  });
  assert.deepEqual(Kinds.planParts(''), ['experiments', 'readers', 'estimates'], 'no kind: every part, as before kinds');
  assert.deepEqual(Kinds.planParts('marketing'), ['readers']);
  assert.deepEqual(Kinds.planParts('problem'), ['readers', 'estimates']);
  ['proposal', 'strategy', 'decision'].forEach(function (id) {
    assert.deepEqual(Kinds.planParts(id), ['experiments', 'readers', 'estimates'], id);
  });
  assert.deepEqual(Kinds.planParts('nonsense'), ['experiments', 'readers', 'estimates']);
});
