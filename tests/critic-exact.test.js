'use strict';

// The standard a reviewer's CriticMarkup is read to (stream #259, slice K7: EN-05; ADR 0079): Refuse
// all gives back the writer's text character for character, Take all the reviewer's, in the same kinds
// of paragraph, and a mark that can't be held so is left as typed and counted. Thousands of made-up
// drafts of every kind of block, marks anywhere in them, nothing set aside but the notes made; then, the
// notes in it, each result saved and read again is the same. For
// other drafts: CRITIC_SEED=7 CRITIC_DRAFTS=40000 node --test tests/critic-exact.test.js
var test = require('node:test');
var assert = require('node:assert/strict');
var Core = require('../src/core.js');
var Read = require('../src/critic-read.js');
var Drafts = require('./helpers/reviewed-drafts.js');

test('made-up drafts, marks at every place: refused, the writer\'s text; taken, the reviewer\'s; the rest as typed and counted', function () {
  var make = Drafts.maker(Number(process.env.CRITIC_SEED || 259));
  var drafts = Number(process.env.CRITIC_DRAFTS || 5000);
  var seen = { read: 0, changes: 0, comments: 0, untold: 0, unsteady: 0, some: 0, none: 0, typed: 0, byHand: 0 };
  var faults = [];
  for (var i = 0; i < drafts; i += 1) {
    var parts = make();
    var given = Drafts.textOf(parts);
    var review = Read.read(given, Core);
    var fault = Drafts.faultIn(parts, review);
    var lasting = Drafts.lasting(parts, review);
    seen.untold += fault === null ? 1 : 0;
    seen.unsteady += lasting.steady ? 0 : 1;
    if (review.fell) seen[review.fell] += 1;
    seen.byHand += lasting.byHand ? 1 : 0;
    fault = fault || lasting.fault;
    if (fault) faults.push(JSON.stringify(given) + '\n ' + fault);
    seen.read += review.plain ? 0 : 1;
    seen.changes += review.changes;
    seen.comments += review.comments;
  }
  if (process.env.CRITIC_DRAFTS) console.log(JSON.stringify(seen));
  assert.equal(faults.length, 0, faults.length + ' of ' + drafts + ' drafts: ' + faults.slice(0, 3).join('\n'));
  assert.ok(seen.untold < drafts / 100, 'nearly every draft is judged');
  assert.ok(seen.unsteady < drafts / 5 && seen.some + seen.none + seen.typed + seen.byHand < drafts / 100, 'and little falls back: ' + JSON.stringify(seen));
  assert.ok(seen.read > drafts / 10 && seen.changes > drafts / 2 && seen.comments > drafts / 2, 'and enough is read: ' + JSON.stringify(seen));
});

test('in a draft as reviewers leave them, no single choice is ever held back, and one by one they come to what the buttons do', function () {
  var make = Drafts.ordinary(Number(process.env.CRITIC_SEED || 259));
  var of = 0;
  var untold = 0; // drafts where a piece can't be told from one alike beside it, once that is chosen
  for (var i = 0; i < 1500; i += 1) {
    var given = make();
    var review = Read.read(given, Core);
    var choices = Drafts.heldBack(review);
    of += choices.of;
    assert.equal(choices.held.length, 0, JSON.stringify(given) + ' → ' + JSON.stringify(choices.held[0]));
    [false, true].forEach(function (taken) {
      var fault = Drafts.byHandFault(review, taken);
      if (fault === null) untold += 1;
      else assert.equal(fault, '', JSON.stringify(given));
    });
  }
  assert.ok(of > 5000 && untold < 60, of + ' choices, ' + untold + ' drafts not told');
});
