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

test('with no stored mode, Midnight blue starts plain, in Write, and the other themes in Review', function () {
  assert.equal(Mode.resolve(undefined, 'jason-midnight'), 'write');
  assert.equal(Mode.resolve(undefined, 'light'), 'review', 'everything, as the page showed before the modes');
  assert.equal(Mode.resolve('nonsense', 'dark'), 'review');
});

test('the stored mode wins over the first-run default', function () {
  assert.equal(Mode.resolve('review', 'jason-midnight'), 'review');
  assert.equal(Mode.resolve('edits', 'jason-midnight'), 'edits');
  assert.equal(Mode.resolve('write', 'light'), 'write');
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

test('Write shows the text only', function () {
  ['alternatives', 'ghosts', 'takes', 'findings', 'spelling', 'lab'].forEach(function (mark) {
    assert.equal(Mode.shows('write', mark), false, mark);
  });
});

test('Edits shows the author\'s own changes and no check results', function () {
  assert.equal(Mode.shows('edits', 'alternatives'), true);
  assert.equal(Mode.shows('edits', 'ghosts'), true);
  assert.equal(Mode.shows('edits', 'takes'), true);
  assert.equal(Mode.shows('edits', 'findings'), false);
  assert.equal(Mode.shows('edits', 'spelling'), false);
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
