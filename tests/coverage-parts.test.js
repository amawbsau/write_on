'use strict';

// Coverage in parts (scripts/coverage-parts.js; docs/QUALITY.md): every test file runs in exactly one
// part, a new one without being listed, and the merge refuses anything less than the whole.
var test = require('node:test');
var assert = require('node:assert/strict');
var parts = require('../scripts/coverage-parts.js');
var COVERED = require('../scripts/test-lists.js').COVERED;

test('every covered file is in exactly one part, however many there are', function () {
  [1, 2, 3, 4, 7].forEach(function (count) {
    var split = parts.split(COVERED, count);
    assert.equal(split.length, count);
    assert.deepEqual([].concat.apply([], split).sort(), COVERED.slice().sort());
    assert.deepEqual(parts.split(COVERED, count), split, 'the same on every machine');
  });
});

test('a new file is in a part by itself, and the parts weigh about the same', function () {
  var size = function (file) { return file === 'new.test.js' ? 5 : file.length; };
  var files = ['a.test.js', 'bbbb.test.js', 'cc.test.js', 'ddddddd.test.js', 'new.test.js'];
  assert.equal([].concat.apply([], parts.split(files, 3, size)).filter(function (f) { return f === 'new.test.js'; }).length, 1);
  var weights = parts.split(COVERED, 3).map(function (part) {
    return part.reduce(function (sum, file) { return sum + parts.weightOf(file); }, 0);
  });
  assert.ok(Math.max.apply(null, weights) < 1.02 * Math.min.apply(null, weights), weights.join(', '));
});

test('a part is written 2/3, and anything else is refused', function () {
  assert.deepEqual(parts.parsePart('2/3'), { part: 2, of: 3 });
  ['', undefined, '0/3', '4/3', '2', '2/3/4', 'a/b'].forEach(function (text) {
    assert.throws(function () { parts.parsePart(text); }, /a part is written/, String(text));
  });
});

test('the merge takes the whole and nothing less: a part missing, a file twice, a file unknown, a report lost', function () {
  var files = ['a', 'b', 'c'];
  var one = { files: ['a', 'b'], reports: 4 };
  var two = { files: ['c'], reports: 1 };
  assert.deepEqual(parts.problems([one, two], files), []);
  assert.deepEqual(parts.problems([one], files), ['c ran in 0 parts, not in one']);
  assert.deepEqual(parts.problems([], files).length, 3);
  assert.deepEqual(parts.problems([one, two, two], files), ['c ran in 2 parts, not in one']);
  assert.deepEqual(parts.problems([one, two, { files: ['d'], reports: 1 }], files), ['d ran, but is not a file coverage takes']);
  assert.deepEqual(parts.problems([{ files: ['a', 'b'], reports: 1 }, two], files), ['a part ran 2 files and left 1 coverage reports']);
});
