'use strict';

// The problem log (issue #147, TS3, option P1; src/problem-log.js; docs/adr/0021): one list across
// drafts of the problems people tell the author about, in their words, with who has it, how often
// it's heard, how painful it is, what they do now and how well it fits the author's work; sorted
// by how often × how painful × fit; fed from customer words and pasted notes by the author's choice.
var test = require('node:test');
var assert = require('node:assert/strict');
var Log = require('../src/problem-log.js');

function problem(text, extra) {
  return Object.assign({ text: text, who: '', heard: 1, pain: 'costly', now: '', fit: 'fits' }, extra || {});
}

test('an entry keeps the client\'s words and its facts, tidied; one with no words is dropped', function () {
  assert.deepEqual(Log.entry({ text: '  Overheating   in the loft room ', who: 'self-builders', heard: '7', pain: 'severe', now: 'a fan', fit: 'partly' }),
    { text: 'Overheating in the loft room', who: 'self-builders', heard: 7, pain: 'severe', now: 'a fan', fit: 'partly' });
  assert.deepEqual(Log.entry({ text: 'Mould', heard: -3, pain: 'awful', fit: 'maybe' }), problem('Mould'), 'unknown pain and fit, and a count below one, take the defaults');
  assert.equal(Log.entry({ text: 'Mould', heard: 5000 }).heard, 999, 'heard at most 999 times');
  assert.equal(Log.entry({ text: 'Mould', heard: 2.6 }).heard, 2, 'a whole number of times');
  assert.equal(Log.entry({ text: '   ' }), null);
  assert.equal(Log.entry('loose words'), null);
  assert.equal(Log.entry({ text: 'x'.repeat(500) }).text.length, 400);
});

test('the log keeps each problem once, whatever its case, a hundred at most', function () {
  var list = Log.list([problem('Damp'), problem('damp'), { text: '' }, null, problem('Draughts')]);
  assert.deepEqual(list.map(function (p) { return p.text; }), ['Damp', 'Draughts']);
  assert.equal(Log.list(Array.from({ length: 120 }, function (_, i) { return problem('p' + i); })).length, 100);
  assert.deepEqual(Log.list('not a list'), []);
});

test('a problem\'s score is how often × how painful × how well it fits', function () {
  assert.equal(Log.score(problem('a', { heard: 7, pain: 'severe', fit: 'fits' })), 42);
  assert.equal(Log.score(problem('a', { heard: 4, pain: 'nuisance', fit: 'partly' })), 4);
  assert.equal(Log.score(problem('a', { heard: 9, pain: 'severe', fit: 'no' })), 0, 'one that doesn\'t fit sinks');
});

test('ranked: highest score first, ties in the log\'s own order, each with its place in the log', function () {
  var list = [
    problem('Mould behind wardrobes', { heard: 3, pain: 'costly', fit: 'partly' }),
    problem('Overheating in the loft room', { heard: 7, pain: 'costly', fit: 'fits' }),
    problem('Planning officer', { heard: 4, pain: 'nuisance', fit: 'fits' }),
    problem('Cold floors', { heard: 3, pain: 'costly', fit: 'partly' })
  ];
  assert.deepEqual(Log.ranked(list).map(function (r) { return [r.entry.text, r.index, r.score]; }), [
    ['Overheating in the loft room', 1, 28],
    ['Planning officer', 2, 8],
    ['Mould behind wardrobes', 0, 6],
    ['Cold floors', 3, 6]
  ]);
});

test('a problem\'s line says how often, how painful, how well it fits, who has it and what they do now', function () {
  assert.equal(Log.line(problem('a', { heard: 7, pain: 'costly', fit: 'fits', who: 'self-builders', now: 'open windows' })),
    'heard 7× · costly · fits your work · self-builders · now: open windows');
  assert.equal(Log.line(problem('a', { heard: 1, pain: 'nuisance', fit: 'no' })), 'heard once · a nuisance · doesn’t fit your work');
});

test('heard again counts one more, up to the most', function () {
  var list = [problem('a', { heard: 2 }), problem('b', { heard: 999 })];
  assert.equal(Log.heardAgain(list, 0)[0].heard, 3);
  assert.equal(Log.heardAgain(list, 1)[1].heard, 999);
  assert.equal(list[0].heard, 2, 'the list given is left as it was');
  assert.deepEqual(Log.heardAgain(list, 5), list);
});

test('offered from customer words and pasted notes: only what isn\'t in the log already', function () {
  var list = [problem('Cold in the back bedroom')];
  assert.deepEqual(Log.notLogged(list, ['cold in the back bedroom', 'bills we can’t predict', '']), ['bills we can’t predict']);
  assert.deepEqual(Log.notLogged(null, ['a', 'A']), ['a'], 'each once');
});

test('the pain and fit choices name themselves for the form', function () {
  assert.deepEqual(Log.PAINS.map(function (p) { return p.id; }), ['nuisance', 'costly', 'severe']);
  assert.deepEqual(Log.FITS.map(function (f) { return f.id; }), ['fits', 'partly', 'no']);
});
