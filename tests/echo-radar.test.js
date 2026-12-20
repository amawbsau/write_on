'use strict';

// Echoes worth acting on (issue #21, slice DR11; design review 2, finding 5). Echo Radar leaves out
// number words, the parts of hyphenated words, function words the stop list missed, and a word
// used once in a heading and once in the text; its "+ Take" chips offer only the hand-written list
// or the first sense of the word's part of speech in its sentence, and nothing when none is left.
var test = require('node:test');
var assert = require('node:assert/strict');
var Core = require('../src/core.js');
var OfflineTakes = require('../src/offline-takes.js');
var Guides = require('../src/style-guides.js');

function draft(blocks) {
  return Core.createDocument({
    title: 'Echoes',
    blocks: blocks.map(function (b) {
      return Array.isArray(b) ? Core.createBlock(b[0], [b[1]]) : Core.createBlock('p', [b]);
    })
  });
}

function echoed(blocks) {
  return Guides.analyzeEchoRadar(draft(blocks), 60).map(function (e) { return e.stem; });
}

function echoOf(blocks, stem) {
  return Guides.analyzeEchoRadar(draft(blocks), 60).filter(function (e) { return e.stem === stem; })[0];
}

test('"twenty-five or thirty-five" is no echo: hyphenated words and number words are left out', function () {
  assert.deepEqual(echoed(['It took twenty-five or thirty-five tries to find the right words.']), []);
  assert.deepEqual(echoed(['Five boats came in at dusk, and later five more followed them home.']), []);
  assert.deepEqual(echoed(['A well-meant note, then another well-meant note from the harbour master.']), ['note']);
});

test('a hyphenated word still counts as one word apart', function () {
  var echo = echoOf(['The harbour, a well-known old harbour, slept.'], 'harbour');
  assert.equal(echo.distanceWords, 4);
});

test('"Without" … "without" is no echo, nor are the other function words the stop list missed', function () {
  assert.deepEqual(echoed(['Without a map we sailed, and without a light we came home.']), []);
  assert.deepEqual(echoed(['We went through the gate and through the yard, within reach and within sight.']), []);
});

test('a word in a heading and again in the text under it is no echo', function () {
  assert.deepEqual(echoed([['h2', 'Without a net'], 'Write without stopping to fix the harbour wall.']), []);
  assert.deepEqual(echoed([['h3', 'The harbour'], 'The harbour slept under the lamps.']), []);
  assert.deepEqual(echoed(['The harbour slept.', ['h1', 'Harbour lights']]), []);
  assert.deepEqual(echoed(['The harbour slept, and the harbour woke.']), ['harbour'], 'in the text it still counts');
});

test('a noun gets no chip from another sense: "phrase" offers no "musical phrase"', function () {
  var echo = echoOf(['The phrase stuck with me, and every phrase after it felt thin.'], 'phrase');
  assert.ok(echo, 'phrase still echoes');
  assert.equal(echo.suggestions.indexOf('musical phrase'), -1);
  assert.deepEqual(echo.suggestions, [], 'the first sense of the noun has no synonym of its own');
});

test('a word with no fitting take gets no chip; the hand-written list still gives its words', function () {
  assert.deepEqual(echoOf(['The garden was green and the garden was still.'], 'garden').suggestions, []);
  var quiet = echoOf(['The quiet room stayed quiet all night.'], 'quiet');
  assert.deepEqual(quiet.suggestions, ['calm', 'muted', 'still']);
});

test('the chips follow the word\'s part of speech in its sentence: the first sense only', function () {
  assert.deepEqual(OfflineTakes.suggestEchoTakes('phrase', 'every <<phrase>>'), []);
  assert.deepEqual(OfflineTakes.suggestEchoTakes('phrase', 'to <<phrase>>'), ['give voice', 'formulate', 'word']);
  assert.deepEqual(OfflineTakes.suggestEchoTakes('Quiet', 'The <<Quiet>>'), ['Calm', 'Muted', 'Still'], 'in the word\'s case');
  assert.deepEqual(OfflineTakes.suggestEchoTakes('', ''), []);
});

test('?? keeps the whole thesaurus: every sense is still offered there', function () {
  assert.deepEqual(OfflineTakes.suggestOfflineAlternatives('phrase', '', '').alternatives, ['musical phrase', 'idiom', 'idiomatic expression']);
});
