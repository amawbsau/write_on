'use strict';

// Writing help, item 7 (issue #22): read aloud that leaves a list. The voices offered are the
// device's own (owner decision: on-device voices only); the chosen one is kept as a setting;
// Read from here starts at the caret's paragraph; the stumbles marked while listening are kept as
// Lab findings, for this draft as it is now.
var test = require('node:test');
var assert = require('node:assert/strict');
var ReadAloud = require('../src/read-aloud.js');

function voice(name, lang, local, isDefault, uri) {
  return { name: name, lang: lang, localService: local, default: Boolean(isDefault), voiceURI: uri === undefined ? name : uri };
}

var VOICES = [
  voice('Google UK English Female', 'en-GB', false, false),
  voice('Samantha', 'en-US', true, false),
  voice('Daniel', 'en-GB', true, true),
  voice('Amélie', 'fr-CA', true, false),
  voice('Daniel', 'en-GB', true, false) // the same voice listed twice
];

function cue(blockId, sentenceIndex, text) {
  return { id: blockId + '.' + sentenceIndex, blockId: blockId, sentenceIndex: sentenceIndex, text: text };
}

test('only on-device voices are offered, once each, by language then name, with a label', function () {
  var voices = ReadAloud.onDeviceVoices(VOICES);
  assert.deepEqual(voices.map(function (v) { return v.label; }), ['Daniel (en-GB)', 'Samantha (en-US)', 'Amélie (fr-CA)']);
  assert.deepEqual(voices[0], { id: 'Daniel', name: 'Daniel', lang: 'en-GB', isDefault: true, label: 'Daniel (en-GB)' });
  assert.ok(voices.every(function (v) { return v.name.indexOf('Google') === -1; }), 'a network voice is never offered');
});

test('no voices, or none on the device, offers none', function () {
  assert.deepEqual(ReadAloud.onDeviceVoices(undefined), []);
  assert.deepEqual(ReadAloud.onDeviceVoices([voice('Google US English', 'en-US', false, true)]), []);
});

test('a voice with no URI is known by its name, and one with no language is labelled by name alone', function () {
  var voices = ReadAloud.onDeviceVoices([voice('Fred', '', true, false, '')]);
  assert.deepEqual(voices, [{ id: 'Fred', name: 'Fred', lang: '', isDefault: false, label: 'Fred' }]);
});

test('the voice to speak with: the chosen one, else the device default, else the first, never a network voice', function () {
  assert.equal(ReadAloud.pickVoice(VOICES, 'Samantha').name, 'Samantha', 'the chosen voice');
  assert.equal(ReadAloud.pickVoice(VOICES, '').name, 'Daniel', 'automatic: the default on-device voice');
  assert.equal(ReadAloud.pickVoice(VOICES, 'Gone').name, 'Daniel', 'a chosen voice no longer here falls back');
  assert.equal(ReadAloud.pickVoice(VOICES, 'Google UK English Female').name, 'Daniel', 'never a network voice, even if chosen');
  var noDefault = [voice('Google', 'en-US', false, true), voice('Zoe', 'en-US', true, false), voice('Alex', 'en-US', true, false)];
  assert.equal(ReadAloud.pickVoice(noDefault, '').name, 'Alex', 'with no on-device default, the first offered');
  assert.equal(ReadAloud.pickVoice([voice('Google', 'en-US', false, true)], ''), null, 'none on the device');
  assert.equal(ReadAloud.pickVoice(null, 'x'), null);
});

test('the chosen voice is kept as a string; anything else is automatic', function () {
  assert.equal(ReadAloud.storedVoice('Daniel'), 'Daniel');
  assert.equal(ReadAloud.storedVoice(undefined), '');
  assert.equal(ReadAloud.storedVoice(42), '');
  assert.equal(ReadAloud.storedVoice('  '), '');
});

test('Read from here starts at the first sentence of the caret’s paragraph', function () {
  var cues = [cue('a', 0, 'One.'), cue('b', 0, 'Two.'), cue('b', 1, 'Three.'), cue('d', 0, 'Four.')];
  var order = ['a', 'b', 'c', 'd', 'e'];
  assert.equal(ReadAloud.startAt(cues, order, 'b'), 1);
  assert.equal(ReadAloud.startAt(cues, order, 'a'), 0);
  assert.equal(ReadAloud.startAt(cues, order, 'c'), 3, 'a paragraph with nothing to read (a heading, a ghost): the next one');
  assert.equal(ReadAloud.startAt(cues, order, 'e'), -1, 'nothing after it to read');
  assert.equal(ReadAloud.startAt(cues, order, 'gone'), 0, 'no caret: from the start');
  assert.equal(ReadAloud.startAt(cues, order, null), 0);
  assert.equal(ReadAloud.startAt([], order, 'a'), -1, 'nothing to read at all');
});

test('a stumble is kept once, with its paragraph and sentence', function () {
  var list = ReadAloud.withStumble([], cue('b', 1, 'The thing which was the thing.'));
  assert.deepEqual(list, [{ blockId: 'b', sentenceIndex: 1, text: 'The thing which was the thing.' }]);
  assert.equal(ReadAloud.withStumble(list, cue('b', 1, 'The thing which was the thing.')), list, 'the same sentence twice is one stumble');
  var more = ReadAloud.withStumble(list, cue('a', 0, 'Clunky, it was.'));
  assert.equal(more.length, 2);
  assert.equal(list.length, 1, 'the list given is left as it was');
  assert.deepEqual(ReadAloud.withStumble(undefined, cue('a', 0, 'Hi.')).length, 1);
  assert.equal(ReadAloud.withStumble(list, null), list, 'no sentence, no stumble');
});

test('the stumbles still in the draft: a paragraph gone or a sentence rewritten drops its stumble', function () {
  var list = [
    { blockId: 'a', sentenceIndex: 0, text: 'Clunky, it was.' },
    { blockId: 'b', sentenceIndex: 1, text: 'The thing which was the thing.' },
    { blockId: 'gone', sentenceIndex: 0, text: 'Lost.' }
  ];
  var paras = [
    { id: 'a', text: 'Clunky, it was. Then smooth.' },
    { id: 'b', text: 'It reads better now.' }
  ];
  assert.deepEqual(ReadAloud.stillThere(list, paras), [list[0]]);
  assert.deepEqual(ReadAloud.stillThere(undefined, paras), []);
});

test('the bar’s line: where the reading is and how many stumbles', function () {
  assert.equal(ReadAloud.status(true, 2, 10), 'Reading aloud (3 / 10)');
  assert.equal(ReadAloud.status(false, 9, 10), 'Paused (10 / 10)');
  assert.equal(ReadAloud.status(true, 12, 10), 'Reading aloud (10 / 10)', 'never past the end');
  assert.equal(ReadAloud.stumbleCount(1), '1 stumble');
  assert.equal(ReadAloud.stumbleCount(0), '0 stumbles');
  assert.equal(ReadAloud.stumbleCount(3), '3 stumbles');
});

test('goOn finds the pass’s place in the draft as it is now', function () {
  function cue(blockId, sentenceIndex) { return { blockId: blockId, sentenceIndex: sentenceIndex }; }
  var was = [cue('a', 0), cue('a', 1), cue('b', 0), cue('c', 0)];
  assert.equal(ReadAloud.goOn(was, 0, was, 0), 0);
  assert.equal(ReadAloud.goOn(was, 0, was, 1), 1);
  assert.equal(ReadAloud.goOn(was, 1, was, 1), 2);
  assert.equal(ReadAloud.goOn(was, 3, was, 1), 4, 'nothing left');
  // The sentence after it in the same paragraph is gone: on to the next paragraph.
  assert.equal(ReadAloud.goOn(was, 0, [cue('a', 0), cue('b', 0)], 1), 1);
  // The paragraph being read is gone, and the one after it: the next one left.
  assert.equal(ReadAloud.goOn(was, 1, [cue('c', 0)], 0), 0);
  assert.equal(ReadAloud.goOn(was, 1, [cue('z', 0)], 1), 1);
});
