'use strict';

// The toolbar's pure decisions (slice 3 of docs/reviews/2026-12-11-ui-slices.md): what the word
// pill says and how full its meter is, and whether the system share sheet is offered.
var test = require('node:test');
var assert = require('node:assert/strict');
var Toolbar = require('../src/toolbar.js');

test('with no target, the word pill shows the count alone and no meter', function () {
  assert.deepEqual(Toolbar.wordPill(160, 0), { label: '160 words', target: '', fraction: 0, over: false });
  assert.equal(Toolbar.wordPill(1, null).label, '1 word');
  assert.equal(Toolbar.wordPill(0).label, '0 words');
});

test('towards a target, the meter fills with the share of it reached', function () {
  assert.deepEqual(Toolbar.wordPill(160, 450), { label: '160 words', target: 'of 450', fraction: 160 / 450, over: false });
  assert.deepEqual(Toolbar.wordPill(450, 450), { label: '450 words', target: 'of 450', fraction: 1, over: false });
});

test('past the target, the meter stays full and says it is over', function () {
  assert.deepEqual(Toolbar.wordPill(500, 450), { label: '500 words', target: 'of 450', fraction: 1, over: true });
});

test('counts and targets that are not whole positive numbers are read as none', function () {
  assert.equal(Toolbar.wordPill(-3, 450).label, '0 words');
  assert.equal(Toolbar.wordPill('abc', -10).target, '');
  assert.equal(Toolbar.wordPill(12.7, '40').label, '12 words');
  assert.equal(Toolbar.wordPill(12, '40').target, 'of 40');
});

test('the share items are offered only where the system share sheet exists', function () {
  assert.equal(Toolbar.canShare({ share: function () {} }), true);
  assert.equal(Toolbar.canShare({}), false);
  assert.equal(Toolbar.canShare(null), false);
  assert.equal(Toolbar.canShare(undefined), false);
});
