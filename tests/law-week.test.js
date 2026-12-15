'use strict';

// A law a week (issue #166, slice ML1, option L5): an opt-in 22-week course in Ries & Trout's laws.
// Kept as one list (settings.lawWeek, synced in the shelves' record, docs/adr/0026): the start date
// and a one-line note per law. Each week shows one law; a draft with the checks on gets its one
// question; its exercise opens as an ordinary draft; after 22 weeks the notes come out as a draft
// and the course can start again. Pure: dates are passed in.
var test = require('node:test');
var assert = require('node:assert/strict');
var Week = require('../src/law-week.js');

var MON = new Date(2026, 11, 14, 9, 0);

function day(offset) {
  return new Date(2026, 11, 14 + offset, 18, 30);
}

test('off until turned on: an empty list has no course', function () {
  assert.equal(Week.isOn([]), false);
  assert.equal(Week.current([], MON), null);
  assert.equal(Week.question([], MON), null);
});

test('turned on today it starts at week 1, on the first law; turned off, the notes stay', function () {
  var on = Week.begin([{ kind: 'note', law: 'focus', text: 'measured' }], MON);
  assert.deepEqual(on, [{ kind: 'start', text: '2026-12-14' }, { kind: 'note', law: 'focus', text: 'measured' }]);
  assert.equal(Week.isOn(on), true);
  var now = Week.current(on, MON);
  assert.equal(now.week, 1);
  assert.equal(now.of, 22);
  assert.equal(now.law.id, 'leadership');
  assert.equal(now.finished, false);
  assert.equal(now.line, 'Week 1 of 22 · Leadership · after Ries & Trout');
  assert.deepEqual(Week.stop(on), [{ kind: 'note', law: 'focus', text: 'measured' }]);
});

test('a week is seven days from the start, whatever the hour', function () {
  var on = Week.begin([], MON);
  assert.equal(Week.current(on, day(6)).week, 1);
  assert.equal(Week.current(on, day(7)).law.id, 'category');
  assert.equal(Week.current(on, day(7 * 12)).law.id, 'sacrifice');
  assert.equal(Week.current(on, day(7 * 21 + 6)).week, 22);
  assert.equal(Week.current(on, day(-3)).week, 1, 'a clock behind the start reads as week 1');
});

test('after 22 weeks the course is finished and asks no more questions', function () {
  var on = Week.begin([], MON);
  var done = Week.current(on, day(7 * 22));
  assert.equal(done.finished, true);
  assert.equal(done.law, null);
  assert.equal(done.line, '22 weeks done · your notes on the laws');
  assert.equal(Week.question(on, day(7 * 22)), null);
});

test('the week’s one question, credited', function () {
  var on = Week.begin([], MON);
  assert.deepEqual(Week.question(on, day(7 * 4)), {
    week: 5, law: 'focus', text: 'Focus: ' + require('../src/marketing-laws.js').law('focus').questions[0], source: 'Ries & Trout, Focus'
  });
});

test('one note per law, one line, kept trimmed; an empty note removes it', function () {
  var list = Week.withNote([], 'focus', '  Our word might be measured.\nreally ');
  assert.deepEqual(list, [{ kind: 'note', law: 'focus', text: 'Our word might be measured. really' }]);
  list = Week.withNote(list, 'focus', 'Measured, not modelled.');
  assert.equal(Week.note(list, 'focus'), 'Measured, not modelled.');
  assert.equal(Week.note(list, 'ladder'), '');
  assert.deepEqual(Week.withNote(list, 'focus', '   '), []);
  assert.deepEqual(Week.withNote([], 'nope', 'x'), [], 'only a known law');
  assert.equal(Week.withNote([], 'focus', 'x'.repeat(400))[0].text.length, Week.NOTE_MAX);
});

test('the list as stored: one start (a date), one note per known law, nothing else', function () {
  var stored = Week.list([
    { kind: 'start', text: '2026-12-14' }, { kind: 'start', text: '2027-01-01' }, { kind: 'start', text: 'soon' },
    { kind: 'note', law: 'focus', text: 'a' }, { kind: 'note', law: 'focus', text: 'b' }, { kind: 'note', law: 'nope', text: 'c' },
    { kind: 'note', law: 'ladder', text: '' }, { kind: 'other', text: 'd' }, 'loose', null
  ]);
  assert.deepEqual(stored, [{ kind: 'start', text: '2026-12-14' }, { kind: 'note', law: 'focus', text: 'a' }]);
  assert.deepEqual(Week.list('nope'), []);
  assert.equal(Week.isOn([{ kind: 'start', text: 'soon' }]), false);
});

test('the week’s exercise is an ordinary draft: the law, credited, ten minutes’ work and its questions', function () {
  var on = Week.begin([], MON);
  var draft = Week.exercise(Week.current(on, day(7 * 12)));
  assert.equal(draft.title, 'Week 13 of 22: Sacrifice');
  assert.deepEqual(draft.blocks.map(function (b) { return b.type; }), ['h1', 'p', 'h2', 'p', 'p', 'h2', 'p', 'p', 'p']);
  assert.equal(draft.blocks[1].text, 'Sacrifice, after Ries & Trout: Standing for something means giving up some services, some clients or the urge to change the message.');
  assert.equal(draft.blocks[2].text, 'Ten minutes');
  assert.match(draft.blocks[5].text, /^Questions/);
  assert.equal(draft.blocks[draft.blocks.length - 1].text, '', 'room to write');
});

test('the notes come out as a draft, in the laws’ order, crediting the book', function () {
  var list = Week.withNote(Week.withNote([], 'ladder', 'Third, behind two larger practices.'), 'focus', 'Measured.');
  var draft = Week.notesDraft(list);
  assert.equal(draft.title, 'My notes on the 22 laws');
  assert.deepEqual(draft.blocks.map(function (b) { return b.text; }), [
    'My notes on the 22 laws',
    'One line a week on each of the laws in Al Ries and Jack Trout, The 22 Immutable Laws of Marketing (1993).',
    'Focus', 'Measured.', 'Ladder', 'Third, behind two larger practices.'
  ]);
  assert.equal(Week.notesDraft([]).blocks.length, 2, 'no notes, no sections');
});

test('starting again begins a new 22 weeks from today and keeps the notes', function () {
  var on = Week.withNote(Week.begin([], MON), 'focus', 'Measured.');
  var again = Week.begin(on, day(7 * 23));
  assert.equal(Week.current(again, day(7 * 23)).week, 1);
  assert.equal(Week.note(again, 'focus'), 'Measured.');
});
