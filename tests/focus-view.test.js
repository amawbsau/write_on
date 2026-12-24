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

// Midnight blue's count line (slice 15b): the draft's words and characters, or the selection's.
test('the count line reads the draft, or the selection while there is one', function () {
  assert.equal(Focus.countLine({ words: 535, chars: 3115 }), '535 words 3115 chars');
  assert.equal(Focus.countLine({ words: 535, chars: 3115 }, { words: 1, chars: 5 }), '1 word 5 chars selected');
  assert.equal(Focus.countLine({ words: 535, chars: 3115 }, { words: 5, chars: 26 }), '5 words 26 chars selected');
  assert.equal(Focus.countLine({ words: 1, chars: 1 }), '1 word 1 char');
  assert.equal(Focus.countLine({ words: 9, chars: 40 }, { words: 0, chars: 0 }), '9 words 40 chars', 'an empty selection is no selection');
  assert.equal(Focus.countLine({ words: 9, chars: 40 }, { words: 0, chars: 1 }), '0 words 1 char selected', 'a lone space is selected');
  assert.equal(Focus.countLine({}), '0 words 0 chars');
});

// Slice U18 (the owner's decision of 15 December 2026): on a phone the count reads "162 w", the
// full line in its title and accessible name; a selection's words while there is one.
test('the short count reads the words alone, the draft\'s or the selection\'s', function () {
  assert.equal(Focus.shortCount({ words: 162, chars: 942 }), '162 w');
  assert.equal(Focus.shortCount({ words: 162, chars: 942 }, { words: 5, chars: 26 }), '5 w');
  assert.equal(Focus.shortCount({ words: 9, chars: 40 }, { words: 0, chars: 0 }), '9 w', 'an empty selection is no selection');
  assert.equal(Focus.shortCount({}), '0 w');
});

// FW-07 B (the owner's decision of 24 December 2026, ADR 0068): focus mode opens without a notice
// over the text, so the toast's words of slices U11a and U19 are gone; "Leave focus ×" in the corner
// says the way out, and is on screen until the first key (tests/december-f4.e2e.test.js).
test('there is no toast for entering focus mode', function () {
  assert.equal(Focus.enterToast, undefined);
});

// Slice U19: a tap on the phone's short count shows the full count, in words.
test('the full count spells out words and characters, the draft\'s or the selection\'s', function () {
  assert.equal(Focus.fullCount({ words: 162, chars: 942 }), '162 words, 942 characters');
  assert.equal(Focus.fullCount({ words: 1, chars: 1 }), '1 word, 1 character');
  assert.equal(Focus.fullCount({ words: 162, chars: 942 }, { words: 5, chars: 26 }), '5 words, 26 characters selected');
  assert.equal(Focus.fullCount({ words: 9, chars: 40 }, { words: 0, chars: 0 }), '9 words, 40 characters');
  assert.equal(Focus.fullCount({}), '0 words, 0 characters');
});
