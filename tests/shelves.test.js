'use strict';

// The proof shelf, customer words and swipe file (issue #42, slice CM10): three small stores the
// author keeps on the device, as settings, and the offers made from them. Pure: src/shelves.js.
var test = require('node:test');
var assert = require('node:assert/strict');
var Shelves = require('../src/shelves.js');

test('the proof shelf keeps each entry with its kind, text and source, and drops what is not one', function () {
  var kept = Shelves.proofShelf([
    { kind: 'result', text: '  Measured 0.4 ACH at n50 on the Elm Road terrace. ', source: 'Test report, 2025' },
    { kind: 'certification', text: 'Certified Passivhaus, 2024' },
    { kind: 'bogus', text: 'A testimonial with an unknown kind' },
    { kind: 'result', text: '   ' },
    'junk',
    null,
    { kind: 'result', text: 'Measured 0.4 ACH at n50 on the Elm Road terrace.' }
  ]);
  assert.deepEqual(kept, [
    { kind: 'result', text: 'Measured 0.4 ACH at n50 on the Elm Road terrace.', source: 'Test report, 2025' },
    { kind: 'certification', text: 'Certified Passivhaus, 2024', source: '' },
    { kind: 'testimonial', text: 'A testimonial with an unknown kind', source: '' }
  ]);
  assert.deepEqual(Shelves.proofShelf('not a list'), []);
});

test('entries are cut to length and a shelf holds at most a hundred', function () {
  var long = Shelves.proofShelf([{ kind: 'result', text: 'x'.repeat(900), source: 'y'.repeat(300) }])[0];
  assert.equal(long.text.length, Shelves.MAX_TEXT);
  assert.equal(long.source.length, Shelves.MAX_SOURCE);
  var many = [];
  for (var i = 0; i < 120; i += 1) many.push('line ' + i);
  assert.equal(Shelves.swipeFile(many.map(function (t) { return { text: t }; })).length, Shelves.MAX_ENTRIES);
  assert.equal(Shelves.customerWords(many).length, Shelves.MAX_ENTRIES);
});

test('customer words are kept as phrases, once each whatever their case', function () {
  assert.deepEqual(Shelves.customerWords([' cold feet in the morning ', 'Cold feet in the morning', '', 7, 'damp in the corners']),
    ['cold feet in the morning', 'damp in the corners']);
  assert.deepEqual(Shelves.customerWords(null), []);
});

test('the swipe file keeps each line with a note of whose it is', function () {
  assert.deepEqual(Shelves.swipeFile([{ text: 'At 60 miles an hour the loudest noise comes from the electric clock.', note: 'Ogilvy' }, { note: 'no text' }, 'A bare line']),
    [{ text: 'At 60 miles an hour the loudest noise comes from the electric clock.', note: 'Ogilvy' }, { text: 'A bare line', note: '' }]);
});

test('an entry is added at the top, replaced where it was, or deleted', function () {
  var list = ['a', 'b', 'c'];
  assert.deepEqual(Shelves.withEntry(list, -1, 'z'), ['z', 'a', 'b', 'c']);
  assert.deepEqual(Shelves.withEntry(list, 1, 'B'), ['a', 'B', 'c']);
  assert.deepEqual(Shelves.withEntry(list, 9, 'z'), ['z', 'a', 'b', 'c'], 'an index out of range adds');
  assert.deepEqual(Shelves.withoutEntry(list, 1), ['a', 'c']);
  assert.deepEqual(Shelves.withoutEntry(list, 7), ['a', 'b', 'c']);
  assert.deepEqual(list, ['a', 'b', 'c'], 'the list given is not changed');
  assert.deepEqual(Shelves.withEntry(null, -1, 'z'), ['z']);
  assert.deepEqual(Shelves.withoutEntry(undefined, 0), []);
});

test('the proof offered for a claim puts the entries sharing its words first, three at most', function () {
  var shelf = Shelves.proofShelf([
    { kind: 'testimonial', text: 'We have not put the heating on since October.', source: 'Mrs Patel' },
    { kind: 'result', text: 'Measured heating demand 14 kWh/m²a in the first year.' },
    { kind: 'certification', text: 'Certified Passivhaus by the PHI, 2024.' },
    { kind: 'result', text: 'Airtightness 0.4 ACH at n50.' }
  ]);
  var offered = Shelves.proofFor(shelf, 'the best Passivhaus');
  assert.equal(offered.length, 3);
  assert.equal(offered[0].text, 'Certified Passivhaus by the PHI, 2024.');
  assert.deepEqual(offered.map(function (e) { return e.index; }), [2, 0, 1], 'the rest keep the shelf\'s order');
  assert.deepEqual(Shelves.proofFor([], 'the best'), []);
  assert.equal(Shelves.proofFor(shelf, '').length, 3);
});

test('the words offered for a feature are the brief\'s problem first, then those sharing its words', function () {
  var words = ['cold feet in the morning', 'condensation on the windows', 'bills going up'];
  assert.deepEqual(Shelves.wordsFor(words, 'The windows are triple glazed', 'We dread the winter bills'),
    ['We dread the winter bills', 'condensation on the windows', 'cold feet in the morning']);
  assert.deepEqual(Shelves.wordsFor(words, 'MVHR', ''), ['cold feet in the morning', 'condensation on the windows', 'bills going up']);
  assert.deepEqual(Shelves.wordsFor(['bills going up'], 'x', 'Bills going up'), ['Bills going up'], 'the problem is not offered twice');
  assert.deepEqual(Shelves.wordsFor([], 'x', ''), []);
});

test('pasted notes give the phrases that recur in them, longest first, with how often', function () {
  var notes = 'The house is always cold in the morning. My feet are cold in the morning.\n' +
    'We get condensation on the windows. Condensation on the windows every winter, and it is cold in the morning.\n' +
    'The bills keep going up.';
  var found = Shelves.recurring(notes);
  assert.deepEqual(found[0], { phrase: 'cold in the morning', count: 3 });
  assert.deepEqual(found[1], { phrase: 'condensation on the windows', count: 2 });
  assert.equal(found.some(function (f) { return f.phrase === 'in the morning'; }), false, 'a part of a longer phrase as often is not shown again');
  assert.equal(found.some(function (f) { return f.phrase === 'in the'; }), false, 'a phrase of small words alone is not one');
  assert.deepEqual(Shelves.recurring(''), []);
  assert.deepEqual(Shelves.recurring(42), []);
});

test('at most twelve phrases are found, the most often first', function () {
  var notes = [];
  for (var i = 0; i < 20; i += 1) notes.push('alpha' + i + ' beta' + i + '. alpha' + i + ' beta' + i + '.');
  notes.push('gamma delta. gamma delta. gamma delta.');
  var found = Shelves.recurring(notes.join(' '));
  assert.equal(found.length, 12);
  assert.deepEqual(found[0], { phrase: 'gamma delta', count: 3 });
});

test('the kinds of proof are named for the shelf', function () {
  assert.deepEqual(Shelves.PROOF_KINDS.map(function (k) { return k.id; }), ['result', 'certification', 'testimonial']);
  assert.equal(Shelves.kindLabel('certification'), 'Certification');
  assert.equal(Shelves.kindLabel('nope'), 'Testimonial');
});
