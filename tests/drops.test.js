'use strict';

// Where dropped words leave their spaces, and what is left where they were (src/drops.js).
var test = require('node:test');
var assert = require('node:assert/strict');
var Drops = require('../src/drops.js');
var Core = require('../src/core.js');

function put(before, words, after) {
  var around = Drops.spaces(before, words, after);
  return before + around[0] + words + around[1] + after;
}

test('dropped words never run into those beside them, and take no space they don\'t need', function () {
  assert.equal(put('One ', 'two', 'three'), 'One two three');
  assert.equal(put('One', 'two', ' three'), 'One two three');
  assert.equal(put('', 'one', 'two'), 'one two');
  assert.equal(put('One', 'two', ''), 'One two');
  assert.equal(put('One', 'two', '.'), 'One two.');
  assert.equal(put('(', 'one', ')'), '(one)');
  assert.equal(put('Said “', 'one', '” she'), 'Said “one” she');
  assert.equal(put('End.', 'New', ' start'), 'End. New start');
  assert.equal(put('One', ', two', ' three'), 'One, two three');
  assert.equal(put('One ', 'two ', 'three'), 'One two three');
  assert.equal(put('see', '🌊', ' here'), 'see 🌊 here');
});

test('inside a word nothing is added, nor between words written without spaces', function () {
  assert.equal(put('bo', 'oat', 'ts'), 'booatts');
  assert.equal(put('漢', '字', '文'), '漢字文');
  assert.equal(put('漢', 'one', ' two'), '漢one two');
});

test('letters out of the middle of a word are known from whole words', function () {
  assert.equal(Drops.wholeWords('The ', 'boat', ' came'), true);
  assert.equal(Drops.wholeWords('', 'boat', ''), true);
  assert.equal(Drops.wholeWords('b', 'oat', ' came'), false);
  assert.equal(Drops.wholeWords('The ', 'bo', 'at'), false);
  assert.equal(Drops.wholeWords('caf', 'é', '.'), false);
});

test('words moved within a text leave one space behind, wherever they go', function () {
  function move(before, between, after, back) { return Drops.moved(before, between, after, back, Core.closeGap); }
  assert.deepEqual(move('One ', 'two ', ' four', true), { before: 'One ', after: 'two four' });
  assert.deepEqual(move('One ', ' three ', 'four', false), { before: 'One three ', after: 'four' });
  assert.deepEqual(move('Alpha', ' ', ' gamma', true), { before: 'Alpha', after: ' gamma' });
  assert.deepEqual(move('', ' two', '', false), { before: 'two', after: '' });
});

test('a field\'s text closes over the words that leave it', function () {
  assert.equal(Drops.closed('One ', ' three'), 'One three');
  assert.equal(Drops.closed('', ' two'), 'two');
  assert.equal(Drops.closed('One ', ''), 'One');
  assert.equal(Drops.closed('One', ' two'), 'One two');
  assert.equal(Drops.closed('', ''), '');
});

test('a place in the words a cell shows is found in its Markdown', function () {
  assert.equal(Drops.placeIn('**bold** x', 'bold x', 0), 0);
  assert.equal(Drops.placeIn('**bold** x', 'bold x', 5), 9);
  assert.equal(Drops.placeIn('plain', 'plain', 3), 3);
  assert.equal(Drops.placeIn('[@smith]', 'Smith, 2000', 3), 8, 'the end, when they aren\'t its own words');
});

test('the line breaks round dropped text go, and a place of one line has one', function () {
  assert.equal(Drops.trimmedLines('\r\nOne\r\n\r\nTwo\r\n'), 'One\n\nTwo');
  assert.equal(Drops.trimmedLines(' one '), ' one ');
  assert.equal(Drops.oneLine('One\\\ntwo\n\nthree'), 'One two three');
});
