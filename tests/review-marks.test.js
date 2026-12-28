'use strict';

// Which takes and ghosts are the reviewer's (stream #259, slice K5; ADR 0079): known by where they
// are, never by what they say, through typing, splitting, moving, Undo's return and a paste; settled
// without a touch to the writer's own.
var test = require('node:test');
var assert = require('node:assert/strict');
var Core = require('../src/core.js');
var Marks = require('../src/review-marks.js');
var Read = require('../src/critic-read.js');

/** Blocks from [id, words] pairs; an M in the words stands for the reviewer's mark. */
function blocks(pairs, marked) {
  return pairs.map(function (p) {
    return { id: p[0], type: p[2] || 'p', variants: [].concat(p[1]).map(function (t) { return t.replace(/M(?=\{)/g, marked ? Marks.MARK : ''); }) };
  });
}
function held(pairs) { return Marks.claim(blocks(pairs), blocks(pairs, true), Core); }
function taken(pairs, state) {
  return Marks.settle(blocks(pairs), state, true, Core).blocks.map(function (b) { return b.variants.join('/'); });
}
/** The draft changed from one to the next: what Take all then leaves. */
function after(states) {
  var state = held(states[0]);
  states.slice(1).forEach(function (s) { state = Marks.follow(state, blocks(s), Core); });
  return taken(states[states.length - 1], state);
}

test('a word the writer ghosted is never taken for the reviewer\'s of the same words', function () {
  var draft = [['a', 'A {~~very~~} big M{~~very~~} plan.'], ['b', 'And {~~very~~}, {x || >y} M{x || >y}.']];
  assert.deepEqual(taken(draft, held(draft)), ['A {~~very~~} big plan.', 'And {~~very~~}, {x || >y} y.']);
  assert.equal(Marks.count(held(draft)), 2);
});

test('they are followed through a change before, between, inside a paragraph split, joined or moved', function () {
  var start = [['a', 'One {~~v~~} and M{~~v~~} end.'], ['b', 'Two M{p || >q}.'], ['c', 'Last.']];
  var cases = [
    [[['a', 'New One {~~v~~} and {~~v~~} end.'], ['b', 'Two {p || >q}.'], ['c', 'Last.']], ['New One {~~v~~} and end.', 'Two q.', 'Last.']],
    [[['a', 'One {~~v~~} and'], ['n', '{~~v~~} end.'], ['b', 'Two {p || >q}.'], ['c', 'Last.']], ['One {~~v~~} and', 'end.', 'Two q.', 'Last.']],
    [[['a', 'One {~~v~~} and {~~v~~} end. Two {p || >q}.'], ['c', 'Last.']], ['One {~~v~~} and end. Two q.', 'Last.']],
    [[['b', 'Two {p || >q}.'], ['c', 'Last.'], ['a', 'One {~~v~~} and {~~v~~} end.']], ['Two q.', 'Last.', 'One {~~v~~} and end.']],
    [[['a', 'One {~~v~~} and {~~v~~} end.'], ['b', 'Two {>p || q}.'], ['c', 'Last.']].map(function (p) { return [p[0], p[1].replace('>p', 'p')]; }), ['One {~~v~~} and end.', 'Two q.', 'Last.']],
    [[['a', 'One {~~v~~} and {~~v~~} end.'], ['b', 'Two {p || >mine}.'], ['c', 'Last.']], ['One {~~v~~} and end.', 'Two {p || >mine}.', 'Last.']],
    [[['a', 'One {~~v~~} and {~~v~~} end.'], ['b', 'Two {p || >q}.'], ['c', 'Last {~~v~~}.']], ['One {~~v~~} and end.', 'Two q.', 'Last {~~v~~}.']]
  ];
  cases.forEach(function (c) { assert.deepEqual(after([start, c[0]]), c[1], JSON.stringify(c[0])); });
});

test('one settled by hand and the writer\'s own made of the same words: the writer\'s is left', function () {
  assert.deepEqual(after([[['a', 'A M{~~v~~} b c.']], [['a', 'A b c.']], [['a', 'A b {~~v~~} c.']]]), ['A b {~~v~~} c.']);
});

test('where one change leaves it unsure which is the reviewer\'s, neither is taken', function () {
  assert.deepEqual(after([[['a', 'x M{~~v~~} y']], [['a', 'p {~~v~~} q {~~v~~} r']]]), ['p {~~v~~} q {~~v~~} r']);
  assert.deepEqual(after([[['a', 'x M{~~v~~} y M{~~v~~} z']], [['a', 'p {~~v~~} q']]]), ['p q'], 'both were the reviewer\'s, so the one left is');
  assert.deepEqual(after([[['a', 'x {~~v~~} y M{~~v~~} z']], [['a', 'p {~~v~~} q']]]), ['p {~~v~~} q']);
});

test('a paste is found where it went, the same words beside it or not', function () {
  function pasted(before, words, now) {
    var review = Read.read(words, Core);
    var state = Marks.claimPasted(blocks([['a', before]]), blocks([['a', now]]), Core.parseWorkingMarkdown(review.marked).blocks, Core);
    return [Marks.count(state), taken([['a', now]], state)[0]];
  }
  assert.deepEqual(pasted('A {~~v~~} b.', '{--v--}', 'A {~~v~~} b{~~v~~}.'), [1, 'A {~~v~~} b.']);
  assert.deepEqual(pasted('{~~v~~} b', '{--v--} c {++d++} ', '{~~v~~} c { || >d} {~~v~~} b'), [2, 'c d {~~v~~} b'], 'before the writer\'s own');
  assert.deepEqual(pasted('A b', '{--v--}', 'Something else {~~w~~}'), [0, 'Something else {~~w~~}'], 'not found: none is claimed');
});

test('code, a table and a paragraph\'s other takes', function () {
  var draft = [['a', '`M{~~v~~}`', 'code'], ['t', '| {~~v~~} | M{~~v~~} |\n|---|---|\n| M{a || >b} | c |', 'table'], ['p', ['One M{~~v~~}.', 'Two {~~v~~}.']], ['e', '']];
  var out = taken(draft, held(draft));
  assert.equal(out[0], '`{~~v~~}`');
  assert.match(out[1], /^\| \{~~v~~\} \|\s+\|\n.*\n\| b\s+\| c/);
  assert.deepEqual(out.slice(2), ['One./Two {~~v~~}.', ''], 'an empty paragraph of the writer\'s stays');
});

test('text that no longer matches what was read claims nothing; a draft keeps a paragraph', function () {
  var none = Marks.claim(blocks([['a', 'x']]), blocks([['a', 'M{~~v~~}']], true), Core);
  assert.equal(Marks.count(none), 0);
  assert.deepEqual(taken([['a', 'M{~~v~~}']], held([['a', 'M{~~v~~}']])), ['']);
  assert.equal(Marks.strip('a' + Marks.MARK + 'b' + Marks.ADDED), 'ab');
});
