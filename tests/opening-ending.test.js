'use strict';

// Point first and a strong end (issue #42, slices CM5 and CM6): a slow start is asked for the point,
// and a weak ending for the next step, after the peak-end rule.
var test = require('node:test');
var assert = require('node:assert/strict');
var Checks = require('../src/opening-ending.js');

function blocks(list) {
  return list.map(function (b, i) {
    return typeof b === 'string' ? { id: 'b' + i, type: 'p', text: b } : Object.assign({ id: 'b' + i }, b);
  });
}

test('a plain opening asks nothing, nor does a draft with nothing in it', function () {
  assert.deepEqual(Checks.check(blocks(['Our homes stay warm all winter.'])), []);
  assert.deepEqual(Checks.check(blocks([{ type: 'h1', text: 'We are delighted' }, 'The Joneses bought their semi in 2015.'])), [], 'a heading is not the opening');
  assert.deepEqual(Checks.check([]), []);
});

test('a slow start is asked to open with the point', function () {
  var found = Checks.check(blocks(['In today\'s world, energy matters more than ever. Our retrofit keeps the house warm.']));
  assert.equal(found.length, 1);
  assert.equal(found[0].kind, 'opening');
  assert.equal(found[0].blockId, 'b0');
  assert.equal(found[0].words, 'In today\'s world, energy matters more than ever.');
  assert.match(found[0].questions[0], /^“In today's world”: a slow start/);
  ['We are delighted to share our latest project.', 'As you may know, prices have risen.',
    'Have you ever wondered why old houses are cold?', 'In this post, I look at heat pumps.',
    'So, I wanted to tell you about our new homes.'].forEach(function (text) {
    assert.equal(Checks.check(blocks([text])).length, 1, text);
  });
  ['This report recommends a fabric-first retrofit.', 'Welcome warmth is what they wanted.'].forEach(function (text) {
    assert.equal(Checks.check(blocks([text])).length, 0, text);
  });
});

test('a weak ending is asked for the next step', function () {
  var found = Checks.ending(blocks(['Our homes are warm.', 'If you have any questions, don’t hesitate to contact us.']));
  assert.equal(found.length, 1);
  assert.equal(found[0].kind, 'ending');
  assert.equal(found[0].blockId, 'b1');
  assert.equal(found[0].words, 'If you have any questions, don’t hesitate to contact us.');
  assert.deepEqual(found[0].questions, [
    '“any questions”, “don’t hesitate”: a weak ending. What is the next step for the reader, and when? The last thing they read is what they remember.'
  ]);
  ['Click here to learn more.', 'Feel free to get in touch.', 'Thanks for reading!', 'Watch this space.'].forEach(function (text) {
    assert.equal(Checks.ending(blocks([text])).length, 1, text);
  });
});

test('a strong ending is left alone, and only the last paragraph is read', function () {
  assert.deepEqual(Checks.ending(blocks(['Any questions, ask.', 'Book a visit before March: two places are left.'])), []);
  assert.deepEqual(Checks.ending(blocks(['Warm homes.', { type: 'h2', text: 'Learn more' }])), [], 'a heading is not the ending');
  assert.deepEqual(Checks.ending([]), []);
});
