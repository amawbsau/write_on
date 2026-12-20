'use strict';

// The bad-strategy lens (issue #147, slice TS1, S1, after Rumelt).
var test = require('node:test');
var assert = require('node:assert/strict');
var Strategy = require('../src/strategy.js');

function p(id, text, type) {
  return { id: id, type: type || 'p', text: text };
}

function asked(found) {
  return found.map(function (f) { return [f.blockId, f.words, f.question]; });
}

var FILLER = 'We have worked on houses across the county for twelve years and know the trades well. ';

test('nothing to check in an empty piece or one of headings only', function () {
  assert.deepEqual(Strategy.check([]), []);
  assert.deepEqual(Strategy.check(undefined), []);
  assert.deepEqual(Strategy.check([p('h', 'Strategy', 'h1'), p('e', '  ')]), []);
});

test('a goal written as a strategy is asked for its obstacle', function () {
  var found = Strategy.check([p('a', 'Our strategy is to be the leading Passivhaus consultancy in Wales. Because clients ask.')]);
  assert.deepEqual(asked(found), [[
    'a', 'be the leading Passivhaus consultancy in Wales',
    'That’s a goal, not a strategy. What’s the obstacle in the way, and what will you do about it?'
  ]]);
  assert.equal(found[0].kind, 'badStrategy');
  assert.equal(Strategy.check([p('a', 'We aim to become the go-to firm, because nobody else is.')])[0].words, 'become the go-to firm, because nobody else is');
});

test('fluff is asked what it means, each word once a paragraph', function () {
  var found = Strategy.check([p('a', 'A world-class, holistic and World-Class service. The problem is cost.')]);
  assert.deepEqual(found.map(function (f) { return f.words; }), ['world-class', 'holistic']);
  assert.equal(found[0].question, '“world-class”: fluff. What does it mean you’ll actually do?');
});

test('a piece of forty words or more with no diagnosis gets one finding at its first paragraph', function () {
  var long = [p('h', 'Plan', 'h1'), p('a', FILLER + FILLER), p('b', FILLER + FILLER)];
  assert.deepEqual(asked(Strategy.check(long)), [[
    'a', '', 'No diagnosis: what’s the challenge, the obstacle in the way? A strategy starts by saying what’s wrong.'
  ]]);
  assert.deepEqual(Strategy.check([p('a', FILLER)]), [], 'a short piece is not asked');
  var said = long.concat([p('c', 'The bottleneck is site supervision.')]);
  assert.deepEqual(Strategy.check(said), []);
  var headed = [p('d', 'Diagnosis: what is wrong?', 'h2')].concat(long.slice(1));
  assert.deepEqual(Strategy.check(headed), [], 'a diagnosis heading counts');
});

test('three aims in a row with no choice anywhere are asked which comes first', function () {
  var list = [
    p('a', 'This year we will:'), p('b', 'Grow turnover by a fifth', 'ul'), p('c', 'to improve margins', 'ul'),
    p('d', 'We will expand into Bristol', 'ul'), p('e', 'Hire a second assessor', 'ul')
  ];
  assert.deepEqual(asked(Strategy.check(list)), [[
    'b', 'Grow turnover by a fifth', 'A list of aims with no choice between them. Which comes first, and what will you stop or say no to?'
  ]]);
  assert.deepEqual(Strategy.check(list.slice(0, 3)), [], 'two aims are not a list of aims');
  assert.deepEqual(Strategy.check(list.concat([p('f', 'We will stop bidding for new-build work.')])), [], 'a choice made');
  var numbered = [p('a', 'Increase fees', 'ol'), p('b', 'Reduce rework', 'ol'), p('c', 'Win two councils', 'ol')];
  assert.equal(Strategy.check(numbered).length, 1, 'a run that ends the piece counts');
});

test('an action that shares no word with the guiding policy is asked how it follows', function () {
  var kernel = [
    p('h1', 'Diagnosis: what is the challenge?', 'h2'),
    p('d', 'Clients cannot see the comfort they are paying for.'),
    p('h2', 'Guiding policy: the approach', 'h2'),
    p('g', 'Measure every finished house and publish the readings.'),
    p('h3', 'Coherent actions', 'h2'),
    p('a1', 'Fit monitors in every handover', 'ul'),
    p('a2', 'Publish readings each quarter', 'ul'),
    p('a3', 'Sponsor the rugby club', 'ul'),
    p('a4', 'Show clients the comfort data', 'ul'),
    p('h4', 'Next', 'h2'),
    p('n', 'Sponsor nothing else.')
  ];
  assert.deepEqual(asked(Strategy.check(kernel)), [[
    'a1', 'Fit monitors in every handover', 'How does this action follow from your guiding policy? It shares no word with it.'
  ], [
    'a3', 'Sponsor the rugby club', 'How does this action follow from your guiding policy? It shares no word with it.'
  ]]);
  var noPolicy = kernel.filter(function (b) { return ['g', 'd'].indexOf(b.id) === -1; });
  assert.deepEqual(Strategy.check(noPolicy).filter(function (f) { return /follow/.test(f.question); }), [], 'no policy written yet');
});

test('only the first policy section counts', function () {
  var blocks = [
    p('h1', 'Policy', 'h2'), p('g', 'Measure houses.'), p('h2', 'Policy again', 'h2'), p('x', 'Sponsor clubs.'),
    p('h3', 'Actions', 'h2'), p('a', 'Sponsor clubs', 'ul'), p('b', 'Measure', 'ul')
  ];
  assert.deepEqual(Strategy.check(blocks).map(function (f) { return f.blockId; }), ['a']);
});

test('a word’s stem: its first five letters, none for short or common words', function () {
  assert.equal(Strategy.stem('Measured'), 'measu');
  assert.equal(Strategy.stem('the'), '');
  assert.equal(Strategy.stem('their'), '');
  assert.equal(Strategy.stem('club'), 'club');
});

test('the forty-word floor counts words as the editor does: dashes and Markdown marks are not words', function () {
  var thirtyEight = new Array(39).join('word ').trim();
  assert.deepEqual(Strategy.check([p('a', thirtyEight + ' \u2014 \u2014 \u2014 **')]), []);
  assert.equal(Strategy.check([p('a', thirtyEight + ' more words')]).length, 1);
});
