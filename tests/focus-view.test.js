'use strict';

// Focus mode (slice 10 of docs/reviews/2026-12-11-ui-slices.md, mockup 8): one quiet line with
// the words, the session's time, the words added and whether it is saved, and a hairline filling
// towards the word target.
var test = require('node:test');
var assert = require('node:assert/strict');
var Focus = require('../src/focus-view.js');

var MIN = 60 * 1000;

test('the session time reads in minutes, then hours and minutes', function () {
  assert.equal(Focus.duration(0), '0 min');
  assert.equal(Focus.duration(59 * 1000), '0 min');
  assert.equal(Focus.duration(25 * MIN + 30 * 1000), '25 min');
  assert.equal(Focus.duration(59 * MIN), '59 min');
  assert.equal(Focus.duration(60 * MIN), '1 h 00');
  assert.equal(Focus.duration(125 * MIN), '2 h 05');
  assert.equal(Focus.duration(-5), '0 min', 'never before the session began');
  assert.equal(Focus.duration('soon'), '0 min');
});

test('the words added are signed, against the count when the session began', function () {
  assert.equal(Focus.added(160, 120), '+40 added');
  assert.equal(Focus.added(120, 120), '+0 added');
  assert.equal(Focus.added(100, 120), '−20 added');
  assert.equal(Focus.added(30, undefined), '+0 added', 'no start yet: nothing added');
});

test('saved reads as the save status does', function () {
  assert.equal(Focus.savedWord({}), 'Saved');
  assert.equal(Focus.savedWord({ saving: true }), 'Saving…');
  assert.equal(Focus.savedWord({ error: true, saving: true }), 'Not saved');
});

test('the quiet line: words, session time, words added, saved', function () {
  assert.deepEqual(
    Focus.focusLine({ words: 160, startWords: 120, elapsedMs: 25 * MIN, saving: false }),
    { words: '160 words', time: '25 min', added: '+40 added', saved: 'Saved' }
  );
  assert.equal(Focus.focusLine({ words: 1, startWords: 1, elapsedMs: 0 }).words, '1 word');
  assert.equal(Focus.focusLine({}).words, '0 words');
});

test('the hairline fills towards the target, and is only there with one', function () {
  assert.deepEqual(Focus.targetLine(160, 0), { shown: false, percent: 0, over: false, label: '' });
  assert.deepEqual(Focus.targetLine(160, 400), { shown: true, percent: 40, over: false, label: '160 of 400 words' });
  assert.deepEqual(Focus.targetLine(500, 400), { shown: true, percent: 100, over: true, label: '500 of 400 words' });
  assert.equal(Focus.targetLine(1, 3).percent, 33, 'whole percents');
});

// FW-07 B (the owner's decision of 24 December 2026, ADR 0068): focus mode opens without a notice
// over the text, so the toast's words of slices U11a and U19 are gone; "Leave focus ×" in the corner
// says the way out, and is on screen until the first key (tests/december-f4.e2e.test.js).
test('there is no toast for entering focus mode', function () {
  assert.equal(Focus.enterToast, undefined);
});

