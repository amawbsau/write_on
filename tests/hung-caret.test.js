'use strict';

// Where the caret is drawn when a space hangs past a full line (stream #420), and whether a press is past a
// paragraph's words.
var test = require('node:test');
var assert = require('node:assert/strict');
var HungCaret = require('../src/hung-caret.js');
var LineNav = require('../src/line-nav.js');

var COLUMN = { left: 20, right: 220, bottom: 124 };
var out = { left: 225, top: 102, height: 18 };

test('a caret in the column, or on its edge, is the browser\'s own', function () {
  assert.equal(HungCaret.spot({ left: 100, top: 102, height: 18 }, COLUMN, 24, 'start'), null);
  assert.equal(HungCaret.spot({ left: 220.4, top: 102, height: 18 }, COLUMN, 24, 'start'), null);
});

test('past the column it is drawn at the start of the next line, with room for the line if the box has none', function () {
  assert.deepEqual(HungCaret.spot(out, COLUMN, 24, 'start'), { left: 20, top: 126, height: 18, room: 24 });
  assert.equal(HungCaret.spot(out, { left: 20, right: 220, bottom: 148 }, 24, 'start').room, 0);
});

test('a line\'s start follows its alignment', function () {
  assert.equal(HungCaret.spot(out, COLUMN, 24, 'left').left, 20);
  assert.equal(HungCaret.spot(out, COLUMN, 24, 'center').left, 120);
  assert.equal(HungCaret.spot(out, COLUMN, 24, 'right').left, 218);
  assert.equal(HungCaret.spot(out, COLUMN, 24, 'end').left, 218);
});

test('a press is past the words beyond the last line\'s end or under it, and on no other', function () {
  var lines = [{ top: 0, bottom: 20, left: 0, right: 200 }, { top: 24, bottom: 44, left: 0, right: 80 }];
  assert.equal(LineNav.pastEnd(lines, 90, 34), true);
  assert.equal(LineNav.pastEnd(lines, 90, 20), true, 'a little above the letters, in the line\'s leading');
  assert.equal(LineNav.pastEnd(lines, 10, 60), true);
  assert.equal(LineNav.pastEnd(lines, 79, 34), false);
  assert.equal(LineNav.pastEnd(lines, 210, 10), false, 'the end of a line that is not the last');
  assert.equal(LineNav.pastEnd([], 0, 0), true, 'no words at all');
});
