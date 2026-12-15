'use strict';

// Marketing laws (issue #166, slice ML1): the 22 laws of Al Ries and Jack Trout's The 22 Immutable
// Laws of Marketing (1993), named by their titles in the book's order, each with the app's own
// one-line paraphrase, two or three questions and a ten-minute exercise, all written fresh, and
// credited "Ries & Trout". Kept in one place so the wording is easy to change.
var test = require('node:test');
var assert = require('node:assert/strict');
var Laws = require('../src/marketing-laws.js');

var TITLES = ['Leadership', 'Category', 'Mind', 'Perception', 'Focus', 'Exclusivity', 'Ladder', 'Duality',
  'Opposite', 'Division', 'Perspective', 'Line Extension', 'Sacrifice', 'Attributes', 'Candor', 'Singularity',
  'Unpredictability', 'Success', 'Failure', 'Hype', 'Acceleration', 'Resources'];

test('the 22 laws, by their titles, in the book’s order', function () {
  assert.equal(Laws.LAWS.length, 22);
  assert.deepEqual(Laws.LAWS.map(function (l) { return l.title; }), TITLES);
});

test('each law has an id, the app’s one-line paraphrase, two or three questions and an exercise', function () {
  var ids = {};
  Laws.LAWS.forEach(function (l) {
    assert.match(l.id, /^[a-z-]+$/, l.title);
    assert.equal(ids[l.id], undefined, 'ids are unique');
    ids[l.id] = true;
    assert.ok(l.line.length > 20 && l.line.length < 140, l.line);
    assert.ok(l.questions.length >= 2 && l.questions.length <= 3, l.title + ' questions');
    l.questions.forEach(function (q) { assert.match(q, /\?$/, q); });
    assert.ok(l.exercise.length > 20 && l.exercise.length < 200, l.exercise);
  });
});

test('the owner’s draft wording, as written on the options page', function () {
  assert.equal(Laws.law('focus').line, 'Aim to be the name that comes up when a buyer thinks of one word.');
  assert.equal(Laws.law('sacrifice').line, 'Standing for something means giving up some services, some clients or the urge to change the message.');
  assert.equal(Laws.law('resources').line, 'An idea needs money and time behind it before it reaches buyers’ minds.');
});

test('a law is found by its id; an unknown one is none', function () {
  assert.equal(Laws.law('line-extension').title, 'Line Extension');
  assert.equal(Laws.law('nope'), null);
  assert.equal(Laws.law(), null);
});

test('a law by its place, wrapping both ways', function () {
  assert.equal(Laws.at(0).id, 'leadership');
  assert.equal(Laws.at(22).id, 'leadership');
  assert.equal(Laws.at(-1).id, 'resources');
  assert.equal(Laws.at('x').id, 'leadership');
});

test('credited as the margin notes credit a writer: “Ries & Trout” and the law’s title, the book in full', function () {
  assert.equal(Laws.CREDIT, 'Ries & Trout');
  assert.equal(Laws.BOOK, 'Al Ries and Jack Trout, The 22 Immutable Laws of Marketing (1993)');
  assert.equal(Laws.source(Laws.law('ladder')), 'Ries & Trout, Ladder');
});
