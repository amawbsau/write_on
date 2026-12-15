'use strict';

// The reader's ladder (issue #166, ML2, option L7; src/ladder.js): one ladder per field, you and
// your rivals on its rungs, top first, which you move up and down; drawn by hand, in the margin
// notes' style. Its questions are src/positioning-laws.js's; it is kept on the positioning card.
var test = require('node:test');
var assert = require('node:assert/strict');
var Ladder = require('../src/ladder.js');

var L = { field: 'Passivhaus consultants, Wales', rivals: ['Hafod', 'Tyddyn'], you: 1 };

test('a ladder\'s rungs are you and your rivals, top first', function () {
  assert.deepEqual(Ladder.rungs(L), [{ name: 'Hafod', you: false }, { name: 'You', you: true }, { name: 'Tyddyn', you: false }]);
  assert.deepEqual(Ladder.rungs(null), [{ name: 'You', you: true }]);
});

test('a new ladder has you alone on its top rung', function () {
  assert.deepEqual(Ladder.create('  Retrofit   assessors '), { field: 'Retrofit assessors', rivals: [], you: 0 });
  assert.equal(Ladder.create('  '), null);
  assert.equal(Ladder.create(null), null);
});

test('a rung moves up or down, you with it or past it', function () {
  assert.deepEqual(Ladder.move(L, 1, 0), { field: L.field, rivals: ['Hafod', 'Tyddyn'], you: 0 }, 'you up to the top');
  assert.deepEqual(Ladder.move(L, 2, 0), { field: L.field, rivals: ['Tyddyn', 'Hafod'], you: 2 }, 'a rival to the top');
  assert.deepEqual(Ladder.move(L, 0, 2), { field: L.field, rivals: ['Tyddyn', 'Hafod'], you: 0 });
  assert.deepEqual(Ladder.move(L, 0, 9), { field: L.field, rivals: ['Tyddyn', 'Hafod'], you: 0 }, 'past the bottom stops there');
  assert.deepEqual(Ladder.move(L, 1, -1), Ladder.move(L, 1, 0), 'past the top stops there');
  assert.deepEqual(Ladder.move(L, 5, 0), L, 'no such rung, no change');
  assert.deepEqual(L, { field: 'Passivhaus consultants, Wales', rivals: ['Hafod', 'Tyddyn'], you: 1 }, 'the ladder given is unchanged');
});

test('a rival is added at the bottom, once, seven at most; one is taken off, never you', function () {
  assert.deepEqual(Ladder.addRival(L, ' Coed  Energy '), { field: L.field, rivals: ['Hafod', 'Tyddyn', 'Coed Energy'], you: 1 });
  assert.deepEqual(Ladder.addRival(L, 'hafod'), L, 'already on it');
  assert.deepEqual(Ladder.addRival(L, ' '), L);
  var full = { field: 'f', rivals: ['a', 'b', 'c', 'd', 'e', 'f', 'g'], you: 7 };
  assert.deepEqual(Ladder.addRival(full, 'h'), full);
  assert.equal(Ladder.full(full), true);
  assert.equal(Ladder.full(L), false);
  assert.deepEqual(Ladder.removeRung(L, 0), { field: L.field, rivals: ['Tyddyn'], you: 0 });
  assert.deepEqual(Ladder.removeRung(L, 2), { field: L.field, rivals: ['Hafod'], you: 1 });
  assert.deepEqual(Ladder.removeRung(L, 1), L, 'you stay on your ladder');
});

test('the drawing: two wobbly rails and a rung between each name, the same each time for the same seed', function () {
  var d = Ladder.drawing(3, 4);
  assert.equal(d.width, Ladder.WIDTH);
  assert.equal(d.height, 3 * Ladder.ROW + 2 * Ladder.PAD);
  assert.equal(d.rails.length, 2);
  assert.equal(d.rungs.length, 4);
  d.rails.concat(d.rungs).forEach(function (path) { assert.match(path, /^M[\d. -]+( Q[\d. -]+)+$/); });
  assert.deepEqual(Ladder.drawing(3, 4), d);
  assert.notDeepEqual(Ladder.drawing(3, 5).rungs, d.rungs, 'another seed, another hand');
  assert.equal(Ladder.drawing(0, 1).rungs.length, 2, 'never fewer than one rung drawn');
});
