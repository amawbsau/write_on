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
  assert.equal(Mode.resolve('nonsense'), 'write');
  assert.equal(Mode.resolve(undefined, 'review'), 'review');
  assert.equal(Mode.resolve(undefined, 'everything'), 'write');
});

test('the mode the writer chose wins over where it starts', function () {
  assert.equal(Mode.resolve('review'), 'review');
  assert.equal(Mode.resolve('edits', 'review'), 'edits');
  assert.equal(Mode.resolve('write', 'review'), 'write');
});

test('the shortcut cycles Write, Edits, Review and back to Write', function () {
  assert.equal(Mode.next('write'), 'edits');
  assert.equal(Mode.next('edits'), 'review');
  assert.equal(Mode.next('review'), 'write');
  assert.equal(Mode.next('unknown'), 'write');
});

test('the page root carries one class per mode, and the others are cleared', function () {
  assert.equal(Mode.rootClass('edits'), 'wo-mode-edits');
  assert.deepEqual(Mode.ROOT_CLASSES, ['wo-mode-write', 'wo-mode-edits', 'wo-mode-review']);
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

// Skim view was cut (stream #420, removal 24): a stored 'skim' is no mode.
test('a stored Skim, from before the cut, is read as no mode', function () {
  assert.equal(Mode.normalize('skim'), null);
  assert.equal(Mode.resolve('skim'), 'write');
  assert.equal(Mode.resolve('skim', 'review'), 'review');
  assert.equal(Mode.next('skim'), 'write');
});

test('Review opens the Lab wherever it is entered, but not in focus mode and not at a launch on a phone (OQ-03 B, OQ-08 A)', function () {
  assert.equal(Mode.opensLab('review'), true);
  assert.equal(Mode.opensLab('review', { launch: true }), true, 'a launch into a stored Review');
  assert.equal(Mode.opensLab('review', { phone: true }), true, 'chosen by hand on a phone');
  assert.equal(Mode.opensLab('review', { launch: true, phone: true }), false, 'the Lab would cover the page the writer came to');
  assert.equal(Mode.opensLab('review', { focus: true }), false, 'focus mode is the page alone');
  ['write', 'edits'].forEach(function (mode) {
    assert.equal(Mode.opensLab(mode, {}), false, mode);
  });
});
