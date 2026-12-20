'use strict';

// The brief kept with each draft, and the draft's switch for the clear writing and marketing
// checks (issue #42, slice CM1): what is stored, read back and handed to the later checks.
var test = require('node:test');
var assert = require('node:assert/strict');
var Brief = require('../src/brief.js');

test('the audiences and the five stages of awareness, in order', function () {
  assert.deepEqual(Brief.AUDIENCES.map(function (a) { return a.id; }),
    ['homeowner', 'architect', 'developer', 'housing-association', 'council', 'own']);
  assert.deepEqual(Brief.AWARENESS.map(function (a) { return a.id; }),
    ['unaware', 'problem', 'solution', 'product', 'ready']);
  assert.deepEqual(Brief.AWARENESS.map(function (a) { return a.label; }),
    ['Unaware', 'Knows the problem', 'Knows the solutions', 'Knows this', 'Ready']);
  assert.deepEqual(Brief.TEXT_FIELDS,
    ['audienceOwn', 'problem', 'oneThing', 'proof', 'callToAction', 'tone']);
});

test('a missing or malformed brief reads as empty', function () {
  var empty = Brief.normalize(undefined);
  assert.deepEqual(empty, {
    audience: '', audienceOwn: '', awareness: '', problem: '', oneThing: '', proof: '', callToAction: '', tone: ''
  });
  assert.deepEqual(Brief.normalize('a string'), empty);
  assert.deepEqual(Brief.normalize([1, 2]), empty);
  assert.deepEqual(Brief.normalize(null), empty);
  assert.equal(Brief.isEmpty(empty), true);
  assert.equal(Brief.isEmpty(undefined), true);
});

test('a brief is trimmed, unknown choices dropped, numbers kept as text and long text cut', function () {
  var b = Brief.normalize({
    audience: 'martians', awareness: 'problem', problem: '  Cold rooms and damp  ', oneThing: 42,
    proof: { no: 'object' }, callToAction: 'x'.repeat(900), tone: 'Warm, plain', extra: 'dropped'
  });
  assert.equal(b.audience, '');
  assert.equal(b.awareness, 'problem');
  assert.equal(b.problem, 'Cold rooms and damp');
  assert.equal(b.oneThing, '42');
  assert.equal(b.proof, '');
  assert.equal(b.callToAction.length, Brief.MAX_TEXT);
  assert.equal(b.tone, 'Warm, plain');
  assert.equal('extra' in b, false);
  assert.equal(Brief.isEmpty(b), false);
});

test('the author’s own words for the audience are kept only with "own"', function () {
  assert.equal(Brief.normalize({ audience: 'own', audienceOwn: ' Self-builders ' }).audienceOwn, 'Self-builders');
  assert.equal(Brief.normalize({ audience: 'council', audienceOwn: 'Self-builders' }).audienceOwn, '');
  assert.equal(Brief.normalize({ audience: 'own', audienceOwn: 'y'.repeat(200) }).audienceOwn.length, Brief.MAX_SHORT);
  assert.equal(Brief.normalize({ tone: 'z'.repeat(200) }).tone.length, Brief.MAX_SHORT);
});

test('who the brief is for, by label or the author’s own words', function () {
  assert.equal(Brief.audienceLabel({ audience: 'housing-association' }), 'Housing association');
  assert.equal(Brief.audienceLabel({ audience: 'own', audienceOwn: 'Self-builders' }), 'Self-builders');
  assert.equal(Brief.audienceLabel({ audience: 'own' }), '');
  assert.equal(Brief.audienceLabel({}), '');
  assert.equal(Brief.awarenessLabel({ awareness: 'ready' }), 'Ready');
  assert.equal(Brief.awarenessLabel({ awareness: 'nope' }), '');
});

test('what is stored: the brief when it says something, and the switch only when on', function () {
  assert.deepEqual(Brief.metaFields({}), {});
  assert.deepEqual(Brief.metaFields({ brief: { audience: 'nope' }, clearWriting: 'yes' }), {});
  assert.deepEqual(Brief.metaFields({ brief: { oneThing: ' Warm rooms ' }, clearWriting: true }), {
    brief: { audience: '', audienceOwn: '', awareness: '', problem: '', oneThing: 'Warm rooms', proof: '', callToAction: '', tone: '' },
    clearWriting: true
  });
});

test('the checks are off unless the draft has them on', function () {
  assert.equal(Brief.checksOn(undefined), false);
  assert.equal(Brief.checksOn({}), false);
  assert.equal(Brief.checksOn({ clearWriting: 'true' }), false);
  assert.equal(Brief.checksOn({ clearWriting: true }), true);
  assert.equal(Brief.checksOn({ brief: { oneThing: 'Warm rooms' } }), false, 'a brief alone does not turn them on');
});

test('later checks get the brief only while the draft has them on', function () {
  assert.equal(Brief.forChecks({ brief: { oneThing: 'Warm rooms' } }), null);
  var on = Brief.forChecks({ clearWriting: true, brief: { audience: 'architect', awareness: 'solution', oneThing: 'Warm rooms' } });
  assert.equal(on.oneThing, 'Warm rooms');
  assert.equal(on.audienceLabel, 'Architect');
  assert.equal(on.awarenessLabel, 'Knows the solutions');
  assert.equal(on.empty, false);
  var bare = Brief.forChecks({ clearWriting: true });
  assert.equal(bare.empty, true);
  assert.equal(bare.oneThing, '');
});

test('a summary names the filled fields, in the form’s order', function () {
  assert.deepEqual(Brief.summary({}), []);
  assert.deepEqual(Brief.summary({ audience: 'own', audienceOwn: 'Self-builders', awareness: 'problem', oneThing: 'Warm rooms', callToAction: 'Book a call' }), [
    { label: 'For', text: 'Self-builders' },
    { label: 'They', text: 'Knows the problem' },
    { label: 'One thing', text: 'Warm rooms' },
    { label: 'Call to action', text: 'Book a call' }
  ]);
  assert.deepEqual(Brief.summary({ problem: 'Cold', proof: 'PHPP', tone: 'Plain' }).map(function (r) { return r.label; }),
    ['Their problem', 'Proof', 'Tone']);
});
