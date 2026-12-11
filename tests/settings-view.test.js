'use strict';

// Settings in sections (slice 8 of docs/reviews/2026-12-11-ui-slices.md, mockup 5): how the arrow
// keys move along the section list.
var test = require('node:test');
var assert = require('node:assert/strict');
var View = require('../src/settings-view.js');

test('the arrow keys move along the section list and wrap; Home and End go to its ends', function () {
  assert.equal(View.tabAfter(0, 6, 'ArrowDown'), 1);
  assert.equal(View.tabAfter(0, 6, 'ArrowRight'), 1);
  assert.equal(View.tabAfter(5, 6, 'ArrowDown'), 0);
  assert.equal(View.tabAfter(2, 6, 'ArrowUp'), 1);
  assert.equal(View.tabAfter(2, 6, 'ArrowLeft'), 1);
  assert.equal(View.tabAfter(0, 6, 'ArrowUp'), 5);
  assert.equal(View.tabAfter(3, 6, 'Home'), 0);
  assert.equal(View.tabAfter(3, 6, 'End'), 5);
});

test('any other key, or an empty list, moves nowhere', function () {
  assert.equal(View.tabAfter(2, 6, 'Enter'), -1);
  assert.equal(View.tabAfter(2, 6, 'a'), -1);
  assert.equal(View.tabAfter(0, 0, 'ArrowDown'), -1);
});
