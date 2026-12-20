'use strict';

// Experiment cards (issue #147, slice TS2, option H3): one card per untested assumption, kept in
// the draft's own record (doc.meta.experiments): what is stored, how cards are added, changed
// and removed, and how many are still untested.
var test = require('node:test');
var assert = require('node:assert/strict');
var Experiments = require('../src/experiments.js');

var CARD = {
  id: 'x1', belief: 'Architects will pay for a design-stage overheating check',
  test: 'Offer it to 5 practices this month', measure: 'How many say yes',
  decide: 'Fewer than 2 yes: drop it', result: ''
};

test('the fields, in the card’s order', function () {
  assert.deepEqual(Experiments.FIELDS.map(function (f) { return f.id; }),
    ['belief', 'test', 'measure', 'decide', 'result']);
  Experiments.FIELDS.forEach(function (f) { assert.ok(f.label && f.hint, f.id + ' has a label and a hint'); });
});

test('a card is trimmed, unknown fields dropped and long text cut', function () {
  var c = Experiments.normalize({ id: 'x2', belief: '  Demand doubles  ', test: 42, measure: { no: 1 }, decide: 'd'.repeat(900), extra: 'gone' });
  assert.deepEqual(Object.keys(c), ['id', 'belief', 'test', 'measure', 'decide', 'result']);
  assert.equal(c.belief, 'Demand doubles');
  assert.equal(c.test, '42');
  assert.equal(c.measure, '');
  assert.equal(c.decide.length, Experiments.MAX_TEXT);
  assert.equal(Experiments.normalize(null).id, '');
});

test('a list drops what isn’t a card, empty cards and cards past the limit, and gives each an id', function () {
  assert.deepEqual(Experiments.list(undefined), []);
  assert.deepEqual(Experiments.list('cards'), []);
  var many = [];
  for (var i = 0; i < Experiments.MAX_CARDS + 5; i += 1) many.push({ belief: 'b' + i });
  var kept = Experiments.list([null, { belief: '' }, CARD].concat(many));
  assert.equal(kept.length, Experiments.MAX_CARDS);
  assert.equal(kept[0].id, 'x1');
  assert.ok(kept[1].id && kept[1].id !== 'x1', 'a card without an id gets one');
  var ids = kept.map(function (c) { return c.id; });
  assert.equal(new Set(ids).size, ids.length, 'ids are unique');
});

test('an empty card stays in a list only while it is being written', function () {
  var added = Experiments.add([CARD]);
  assert.equal(added.length, 2);
  assert.equal(added[1].belief, '');
  assert.ok(added[1].id && added[1].id !== 'x1');
  assert.equal(Experiments.list(added).length, 1, 'stored lists drop the empty card');
  assert.equal(Experiments.add(added).length, 2, 'no second empty card while one is open');
});

test('a card is changed one field at a time and removed by its id', function () {
  var list = Experiments.change([CARD], 'x1', 'result', ' 1 of 5 said yes ');
  assert.equal(list[0].result, '1 of 5 said yes');
  assert.equal(Experiments.change(list, 'x1', 'colour', 'red')[0].colour, undefined, 'an unknown field is ignored');
  assert.deepEqual(Experiments.change(list, 'nope', 'belief', 'x'), list, 'an unknown card is ignored');
  assert.deepEqual(Experiments.remove(list, 'x1'), []);
});

test('untested: the cards with no result yet', function () {
  var tested = Experiments.change([CARD], 'x1', 'result', 'Two said yes');
  assert.equal(Experiments.isTested(tested[0]), true);
  assert.equal(Experiments.untested([CARD, tested[0], { id: 'x3', belief: 'More' }]), 2);
  assert.equal(Experiments.untestedLabel(0, 0), '');
  assert.equal(Experiments.untestedLabel(1, 2), '1 untested');
  assert.equal(Experiments.untestedLabel(0, 2), 'All tested');
});

test('questions a card asks, and never wording for it', function () {
  assert.deepEqual(Experiments.questions(CARD), []);
  var bare = Experiments.questions({ id: 'x', belief: 'Clients want monthly reports' });
  assert.deepEqual(bare, [
    'What’s the smallest test that would tell you?',
    'What result would change your mind? Set it before you look.'
  ]);
  assert.deepEqual(Experiments.questions({ id: 'x', belief: 'b', test: 't', result: 'Three said yes' }), [
    'A result with no decision rule set first: would any result have changed your mind?'
  ]);
  assert.deepEqual(Experiments.questions({ id: 'x', belief: '' }), []);
});

test('what the draft stores: the cards only when there are some', function () {
  assert.deepEqual(Experiments.metaFields({}), {});
  assert.deepEqual(Experiments.metaFields({ experiments: [{ belief: '' }] }), {});
  assert.deepEqual(Experiments.metaFields(null), {});
  assert.deepEqual(Experiments.metaFields({ experiments: [CARD] }), { experiments: [CARD] });
});
