'use strict';

// Starting (src/starting.js, ADR 0067; focused writing review FW-01, FW-02, FW-03): what a first
// launch opens and offers, "Where you left off" on until the writer says otherwise, and the place
// the caret was in.
var test = require('node:test');
var assert = require('node:assert/strict');
var Starting = require('../src/starting.js');
var Core = require('../src/core.js');
var DraftLists = require('../src/draft-lists.js');
var Welcome = require('../src/welcome.js');
var Settings = require('../src/settings.js');
var GoalsSync = require('../src/goals-sync.js');

test('a blank draft is an empty title line and one empty paragraph, with no title of its own', function () {
  var blank = Starting.blankDraft();
  assert.equal(blank.title, '');
  assert.deepEqual(blank.blocks.map(function (b) { return b.type; }), ['h1', 'p']);
  assert.equal(Core.computeDocumentStats(blank).activeWords, 0);
  assert.notEqual(Starting.blankDraft().id, blank.id, 'each its own draft');
});

test('a first launch opens the blank draft and keeps the sample in the Library behind it (FW-01)', function () {
  var blank = Starting.blankDraft();
  var sample = Welcome.createWelcomeDocument();
  var first = Starting.firstDrafts(blank, sample, false);
  assert.deepEqual(first.docs, [blank, sample]);
  assert.equal(first.activeDocId, blank.id);
  assert.equal(first.sampleId, sample.id);
});

test('the journeys\' kit opens on the sample alone, as every first launch did before', function () {
  var sample = Welcome.createWelcomeDocument();
  var first = Starting.firstDrafts(Starting.blankDraft(), sample, true);
  assert.deepEqual(first.docs, [sample]);
  assert.equal(first.activeDocId, sample.id);
});

test('the line is offered on a first launch only: not over a recovered copy, once written in, or in the kit', function () {
  assert.equal(Starting.offers({ firstRun: true }), true);
  assert.equal(Starting.offers({ firstRun: true, source: 'local' }), true);
  assert.equal(Starting.offers({ firstRun: false }), false);
  assert.equal(Starting.offers({ firstRun: true, source: 'recovery' }), false);
  assert.equal(Starting.offers({ firstRun: true, edited: true }), false);
  assert.equal(Starting.offers({ firstRun: true, sampleFirst: true }), false);
  assert.equal(Starting.offers(null), false);
});

test('a line still owed on this device is offered as on a first launch, on the same terms (T6)', function () {
  assert.equal(Starting.offers({ firstRun: false, owed: true }), true);
  assert.equal(Starting.offers({ firstRun: false, owed: true, source: 'recovery' }), false);
  assert.equal(Starting.offers({ firstRun: false, owed: true, edited: true }), false);
  assert.equal(Starting.offers({ firstRun: false, owed: true, sampleFirst: true }), false);
  assert.equal(Starting.offers({ firstRun: false, owed: false }), false);
});

test('a first launch owes the line: not one whose drafts came back from the recovery copy, not the kit, not a return (T6)', function () {
  assert.equal(Starting.owes({ firstRun: true }), true);
  assert.equal(Starting.owes({ firstRun: true, source: 'local', edited: true }), true, 'written in before it could be offered: still unanswered');
  assert.equal(Starting.owes({ firstRun: true, source: 'recovery' }), false, 'a writer whose drafts came back is no new writer');
  assert.equal(Starting.owes({ firstRun: true, sampleFirst: true }), false);
  assert.equal(Starting.owes({ firstRun: false }), false);
  assert.equal(Starting.owes(null), false);
});

test('what is owed is read from the settings: openings left and the sample; a copy without it owes nothing (T6)', function () {
  var none = { left: 0, sample: '' };
  assert.deepEqual(Starting.owed({}), none, 'stored before this version: answered, with nothing guessed');
  assert.deepEqual(Starting.owed(null), none);
  assert.deepEqual(Starting.owed(Settings.defaults()), none, 'and the default says the same');
  assert.deepEqual(Starting.owed({ startOwed: { left: 2, sample: 'doc_sample' } }), { left: 2, sample: 'doc_sample' });
  assert.deepEqual(Starting.owed({ startOwed: { left: 1 } }), { left: 1, sample: '' });
  [true, 3, 'yes', [], { left: -1 }, { left: 1.5 }, { left: '2' }, { left: Starting.OPENINGS + 1 }, { left: NaN }].forEach(function (mark) {
    assert.deepEqual(Starting.owed({ startOwed: mark }), none, JSON.stringify(mark) + ' is not believed');
  });
  assert.deepEqual(Starting.owed({ startOwed: { left: 1, sample: 7 } }), { left: 1, sample: '' });
});

test('owed at a first launch for three openings; each opening it is shown at takes one; an answer ends it (T6)', function () {
  assert.equal(Starting.OPENINGS, 3);
  var s = Starting.owing('doc_sample');
  assert.deepEqual(s, { startOwed: { left: 3, sample: 'doc_sample' } });
  assert.deepEqual(Starting.owing(null), { startOwed: { left: 3, sample: '' } });
  s = Starting.shownOnce(s);
  assert.deepEqual(s, { startOwed: { left: 2, sample: 'doc_sample' } });
  s = Starting.shownOnce(Starting.shownOnce(s));
  assert.deepEqual(s, { startOwed: { left: 0, sample: '' } }, 'the third was the last: nothing is kept');
  assert.deepEqual(Starting.shownOnce(s), s);
  assert.deepEqual(Starting.ANSWERED, { startOwed: { left: 0, sample: '' } });
  assert.deepEqual(Starting.shownOnce({}), Starting.ANSWERED);
});

test('the mark is this device\'s: it is in the settings record and not among the account\'s goals (T6)', function () {
  assert.deepEqual(Settings.DEFAULTS.startOwed, { left: 0, sample: '' });
  assert.deepEqual(Settings.stored({ startOwed: { left: 2, sample: 'd' } }).startOwed, { left: 2, sample: 'd' });
  assert.equal(GoalsSync.FIELDS.indexOf('startOwed'), -1);
});

test('the line\'s words are the owner\'s', function () {
  assert.equal([Starting.OFFER.lead, Starting.OFFER.sample].join(' '), 'New here? Open the sample draft');
  assert.equal('tour' in Starting.OFFER, false);
  assert.equal(Starting.OFFER.sampleShort, 'Sample draft', 'on a phone, as its mock-up drew');
});

test('"Open the sample draft" opens the sample while it is still a draft here', function () {
  var sample = Welcome.createWelcomeDocument();
  var other = Starting.blankDraft();
  assert.equal(Starting.sampleIn([other, sample], sample.id), sample);
  assert.equal(Starting.sampleIn([other], sample.id), null);
  assert.equal(Starting.sampleIn([other, sample], null), null);
  assert.equal(Starting.sampleIn(null, sample.id), null);
  DraftLists.markDeleted(sample, Date.now());
  assert.equal(Starting.sampleIn([other, sample], sample.id), null, 'not from Recently deleted');
});

test('"Where you left off" is on for a new writer, and for one who never used the switch (FW-02)', function () {
  assert.equal(Settings.defaults().leftOff, true);
  assert.equal(Settings.defaults().leftOffChosen, false);
  assert.equal(Starting.leftOff(Settings.defaults()), true);
  assert.equal(Starting.leftOff({ leftOff: false }), true, 'the default every copy stored before ADR 0067');
  assert.equal(Starting.leftOff({ leftOff: false, leftOffChosen: false }), true);
  assert.equal(Starting.leftOff({}), true);
  assert.equal(Starting.leftOff(null), true);
});

test('a writer who used the switch keeps what they chose', function () {
  assert.deepEqual(Starting.chooseLeftOff(false), { leftOff: false, leftOffChosen: true });
  assert.deepEqual(Starting.chooseLeftOff(true), { leftOff: true, leftOffChosen: true });
  assert.equal(Starting.leftOff(Starting.chooseLeftOff(false)), false);
  assert.equal(Starting.leftOff(Starting.chooseLeftOff(true)), true);
  assert.equal(Starting.leftOff({ leftOff: 'yes', leftOffChosen: true }), false, 'only true is on');
  assert.equal(Starting.leftOff({ leftOff: false, leftOffChosen: 'yes' }), true, 'only true is chosen');
});

test('the choice goes with the account\'s Goals & habits, so every device reads it alike', function () {
  assert.ok(GoalsSync.FIELDS.indexOf('leftOffChosen') !== -1);
});

test('an account\'s goals kept before the choice was marked: on was chosen, off was the default', function () {
  assert.deepEqual(Starting.goalsRead({ dailyGoal: 300, leftOff: false }), { dailyGoal: 300, leftOff: false, leftOffChosen: false });
  assert.deepEqual(Starting.goalsRead({ leftOff: true }), { leftOff: true, leftOffChosen: true });
  var marked = { leftOff: false, leftOffChosen: true };
  assert.equal(Starting.goalsRead(marked), marked, 'a marked copy is read as it is');
  assert.equal(Starting.goalsRead(null), null);
  var old = { leftOff: false };
  Starting.goalsRead(old);
  assert.deepEqual(old, { leftOff: false }, 'the account\'s copy is not changed');
});

test('the caret\'s place is a draft, a paragraph and how far into it', function () {
  assert.deepEqual(Starting.caretPlace('doc-a', 'blk-2', 14), { docId: 'doc-a', blockId: 'blk-2', offset: 14 });
  assert.deepEqual(Starting.caretPlace('doc-a', 'blk-2', -1), { docId: 'doc-a', blockId: 'blk-2', offset: 0 }, 'a paragraph with the focus and no caret: its start');
  assert.deepEqual(Starting.caretPlace('doc-a', 'blk-2', 3.7), { docId: 'doc-a', blockId: 'blk-2', offset: 3 });
  assert.equal(Starting.caretPlace('doc-a', '', 3), null);
  assert.equal(Starting.caretPlace('', 'blk-2', 3), null);
});

test('a kept place holds only in its own draft, while its paragraph is there', function () {
  var place = Starting.caretPlace('doc-a', 'blk-2', 14);
  assert.equal(Starting.placeHolds(place, 'doc-a', ['blk-1', 'blk-2']), true);
  assert.equal(Starting.placeHolds(place, 'doc-b', ['blk-1', 'blk-2']), false);
  assert.equal(Starting.placeHolds(place, 'doc-a', ['blk-1']), false);
  assert.equal(Starting.placeHolds(place, 'doc-a', null), false);
  assert.equal(Starting.placeHolds(null, 'doc-a', ['blk-2']), false);
});

// F6 (ADR 0067, decisions 16 to 18): a writer who never chose a view was shown Review by their
// theme and now starts in Write; they are told once.
test('a returning writer who never chose a view is told once that the view is Write (F6)', function () {
  assert.equal(Starting.tellsOfWrite({}, { firstRun: false }), true, 'a copy stored before F6');
  assert.equal(Starting.tellsOfWrite({ writeFirstTold: false }, { firstRun: false }), true);
  assert.equal(Starting.tellsOfWrite(null, { firstRun: false }), true, 'drafts stored and no settings at all');
});

test('never on a first launch, never to a writer who chose a view, never twice, never in the journeys\' kit (F6)', function () {
  assert.equal(Starting.tellsOfWrite({}, { firstRun: true }), false, 'a new writer has nothing to be told');
  ['write', 'edits', 'review', 'skim'].forEach(function (mode) {
    assert.equal(Starting.tellsOfWrite({ viewMode: mode }, { firstRun: false }), false, mode + ' was chosen');
  });
  assert.equal(Starting.tellsOfWrite({ writeFirstTold: true }, { firstRun: false }), false, 'told already');
  assert.equal(Starting.tellsOfWrite({}, { firstRun: false, sampleFirst: true }), false, 'the kit starts in Review');
  assert.equal(Starting.tellsOfWrite({}, null), false);
});

test('the note says the view and offers the way back; the flag starts unset and is stored once set (F6)', function () {
  assert.equal(Starting.WRITE_NOTE.text, 'Showing Write');
  assert.equal(Starting.WRITE_NOTE.back, 'Review');
  assert.equal(Starting.WRITE_NOTE.close, 'Close this note');
  assert.equal('ms' in Starting.WRITE_NOTE, false, 'it stays until it is answered (OQ-04 B)');
  assert.equal(Settings.defaults().writeFirstTold, false);
  assert.equal(Settings.stored({ writeFirstTold: true }).writeFirstTold, true);
  assert.equal(Settings.forStorage({ writeFirstTold: true }).writeFirstTold, true);
  assert.equal(GoalsSync.FIELDS.indexOf('writeFirstTold'), -1, 'this device\'s, not the account\'s');
});
