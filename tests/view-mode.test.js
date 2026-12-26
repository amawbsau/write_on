'use strict';

// The three view modes (slice 16 of the UI slices stream, issue #21): how much markup the page
// shows, for the whole app. Write is the text only; Edits the author's own changes; Review
// everything, the Lab's and the checks' findings included.
var test = require('node:test');
var assert = require('node:assert/strict');
var Mode = require('../src/view-mode.js');

test('there are three modes, from the least markup to the most', function () {
  assert.deepEqual(Mode.MODES, ['write', 'edits', 'review']);
  assert.deepEqual(Mode.MODES.map(Mode.label), ['Write', 'Edits', 'Review']);
});

test('a stored mode is kept; anything else is no mode', function () {
  assert.equal(Mode.normalize('edits'), 'edits');
  assert.equal(Mode.normalize('Edits'), null);
  assert.equal(Mode.normalize(undefined), null);
  assert.equal(Mode.normalize('plain'), null);
});

test('with no stored mode every theme starts in Write (FW-04); the journeys\' kit may name another', function () {
  assert.equal(Mode.FIRST, 'write');
  assert.equal(Mode.resolve(undefined), 'write');
  assert.equal(Mode.resolve('nonsense', false), 'write');
  assert.equal(Mode.resolve(undefined, false, 'review'), 'review');
  assert.equal(Mode.resolve(undefined, true, 'skim'), 'write', 'never Skim, which Settings turns on');
  assert.equal(Mode.resolve(undefined, false, 'everything'), 'write');
});

test('the mode the writer chose wins over where it starts', function () {
  assert.equal(Mode.resolve('review'), 'review');
  assert.equal(Mode.resolve('edits', false, 'review'), 'edits');
  assert.equal(Mode.resolve('write', false, 'review'), 'write');
});

test('the shortcut cycles Write, Edits, Review and back to Write', function () {
  assert.equal(Mode.next('write'), 'edits');
  assert.equal(Mode.next('edits'), 'review');
  assert.equal(Mode.next('review'), 'write');
  assert.equal(Mode.next('unknown'), 'write');
});

test('the page root carries one class per mode, and the others are cleared', function () {
  assert.equal(Mode.rootClass('edits'), 'wo-mode-edits');
  assert.deepEqual(Mode.ROOT_CLASSES, ['wo-mode-write', 'wo-mode-edits', 'wo-mode-review', 'wo-mode-skim']);
});

test('Write shows the text only, with its spelling checked (F6)', function () {
  ['alternatives', 'ghosts', 'takes', 'findings', 'lab'].forEach(function (mark) {
    assert.equal(Mode.shows('write', mark), false, mark);
  });
  assert.equal(Mode.shows('write', 'spelling'), true);
});

test('Edits shows the author\'s own changes and no check results', function () {
  assert.equal(Mode.shows('edits', 'alternatives'), true);
  assert.equal(Mode.shows('edits', 'ghosts'), true);
  assert.equal(Mode.shows('edits', 'takes'), true);
  assert.equal(Mode.shows('edits', 'findings'), false);
  assert.equal(Mode.shows('edits', 'spelling'), true, 'spelling is checked wherever the text is typed (F6)');
  assert.equal(Mode.shows('edits', 'lab'), false);
});

test('Review shows everything', function () {
  ['alternatives', 'ghosts', 'takes', 'findings', 'spelling', 'lab'].forEach(function (mark) {
    assert.equal(Mode.shows('review', mark), true, mark);
  });
  assert.equal(Mode.shows('review', 'something new'), false, 'only the marks it knows');
});

test('entering Review recomputes the findings; the other modes leave them', function () {
  assert.equal(Mode.recomputes('edits', 'review'), true);
  assert.equal(Mode.recomputes('write', 'review'), true);
  assert.equal(Mode.recomputes('review', 'review'), false, 'not entering it');
  assert.equal(Mode.recomputes('review', 'write'), false);
});

test('the Lab opens only in Review: asking for it elsewhere moves to Review', function () {
  assert.equal(Mode.forLab('write'), 'review');
  assert.equal(Mode.forLab('edits'), 'review');
  assert.equal(Mode.forLab('review'), 'review');
});

test('the switch says which mode is on and what the next press does', function () {
  assert.equal(Mode.switchTitle('write'), 'View: Write (text only). Next: Edits');
  assert.equal(Mode.switchTitle('edits'), 'View: Edits (your changes). Next: Review');
  assert.equal(Mode.switchTitle('review'), 'View: Review (everything). Next: Write');
});

// Skim view (issue #42, slice CM5): a fourth mode, offered only while Settings turns it on.
test('Skim is a mode only while it is turned on in Settings', function () {
  assert.deepEqual(Mode.modes(false), ['write', 'edits', 'review']);
  assert.deepEqual(Mode.modes(true), ['write', 'edits', 'review', 'skim']);
  assert.equal(Mode.label('skim'), 'Skim');
  assert.equal(Mode.normalize('skim'), null, 'not while it is off');
  assert.equal(Mode.normalize('skim', true), 'skim');
  assert.equal(Mode.normalize('edits', true), 'edits');
});

test('a stored Skim falls back to the first-run mode while Skim view is off', function () {
  assert.equal(Mode.resolve('skim', true), 'skim');
  assert.equal(Mode.resolve('skim', false), 'write');
  assert.equal(Mode.resolve('skim', false, 'review'), 'review');
});

test('with Skim on, the shortcut cycles Write, Edits, Review, Skim and back to Write', function () {
  assert.equal(Mode.next('review', true), 'skim');
  assert.equal(Mode.next('skim', true), 'write');
  assert.equal(Mode.next('review', false), 'write');
  assert.equal(Mode.next('skim', false), 'write', 'a Skim left over steps to Write');
});

test('Skim view shows no marks on the page: it draws its own list, and the Lab opens in Review', function () {
  ['alternatives', 'ghosts', 'takes', 'findings', 'spelling', 'lab'].forEach(function (mark) {
    assert.equal(Mode.shows('skim', mark), false, mark);
  });
  assert.equal(Mode.forLab('skim'), 'review');
  assert.equal(Mode.recomputes('skim', 'review'), true);
});

test('the switch names Skim as the next press after Review only while it is on', function () {
  assert.equal(Mode.switchTitle('review', true), 'View: Review (everything). Next: Skim');
  assert.equal(Mode.switchTitle('skim', true), 'View: Skim (what a skimmer sees). Next: Write');
  assert.equal(Mode.switchTitle('review', false), 'View: Review (everything). Next: Write');
});

test('focus mode’s dots: one per mode offered, 8.5 apart, and the box as wide as they are (U15)', function () {
  assert.deepEqual(Mode.dots(false), {
    width: 26,
    dots: [{ mode: 'write', cx: 4.5 }, { mode: 'edits', cx: 13 }, { mode: 'review', cx: 21.5 }]
  });
  assert.deepEqual(Mode.dots(true), {
    width: 34.5,
    dots: [{ mode: 'write', cx: 4.5 }, { mode: 'edits', cx: 13 }, { mode: 'review', cx: 21.5 }, { mode: 'skim', cx: 30 }]
  });
});

test('Review opens the Lab wherever it is entered, but not in focus mode and not at a launch on a phone (OQ-03 B, OQ-08 A)', function () {
  assert.equal(Mode.opensLab('review'), true);
  assert.equal(Mode.opensLab('review', { launch: true }), true, 'a launch into a stored Review');
  assert.equal(Mode.opensLab('review', { phone: true }), true, 'chosen by hand on a phone');
  assert.equal(Mode.opensLab('review', { launch: true, phone: true }), false, 'the Lab would cover the page the writer came to');
  assert.equal(Mode.opensLab('review', { focus: true }), false, 'focus mode is the page alone');
  ['write', 'edits', 'skim'].forEach(function (mode) {
    assert.equal(Mode.opensLab(mode, {}), false, mode);
  });
});
