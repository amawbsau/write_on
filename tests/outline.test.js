'use strict';

var test = require('node:test');
var assert = require('node:assert/strict');
var Outline = require('../src/outline.js');

function p(id, text) {
  return { id: id, type: 'p', text: text };
}

test('each paragraph’s job is its first sentence, numbered in order; headings mark sections', function () {
  var out = Outline.build([
    { id: 'h', type: 'h2', text: 'Why we build' },
    p('a', 'Houses should last a century. Most now last forty years. That is a waste.'),
    { id: 'q', type: 'quote', text: 'A quote is not a paragraph of the argument.' },
    p('b', 'Timber frames can be repaired')
  ], []);
  assert.deepEqual(out.rows.map(function (r) { return [r.kind, r.blockId, r.number, r.job || r.text]; }), [
    ['heading', 'h', undefined, 'Why we build'],
    ['paragraph', 'a', 1, 'Houses should last a century.'],
    ['paragraph', 'b', 2, 'Timber frames can be repaired']
  ]);
  assert.equal(out.rows[0].level, 2);
  assert.equal(out.rows[1].words, 14);
  assert.equal(out.rows[1].sentences, 3);
  assert.deepEqual(out.rows[1].flags, []);
});

test('empty paragraphs are left out, and a very long first sentence is shortened for the panel', function () {
  var long = new Array(60).join('word ') + 'end.';
  var out = Outline.build([p('a', '   '), p('b', long)], []);
  assert.equal(out.rows.length, 1);
  assert.ok(out.rows[0].job.length <= Outline.JOB_LENGTH + 1);
  assert.ok(/…$/.test(out.rows[0].job));
});

test('a paragraph that opens by pointing back is asked for its own point', function () {
  var out = Outline.build([p('a', 'Walls breathe.'), p('b', 'This matters because damp rots timber.')], []);
  assert.deepEqual(out.rows[1].flags.map(function (f) { return f.id; }), ['leans']);
  assert.match(out.rows[1].flags[0].text, /“This”/);
  assert.deepEqual(out.rows[0].flags, []);
});

test('a first sentence over 35 words, and a paragraph over 180 words, are flagged with their counts', function () {
  var lead = new Array(41).join('wall ') + 'ends.';
  var body = new Array(181).join('more ');
  var out = Outline.build([p('a', lead + ' ' + body.trim() + '.')], []);
  var ids = out.rows[0].flags.map(function (f) { return f.id; });
  assert.deepEqual(ids, ['long-lead', 'many-jobs']);
  assert.match(out.rows[0].flags[0].text, /41 words/);
  assert.match(out.rows[0].flags[1].text, /221 words/);
});

test('two paragraphs whose jobs share most of their words are both flagged, each naming the other', function () {
  var out = Outline.build([
    p('a', 'Timber houses last longer than brick houses. Evidence follows.'),
    p('b', 'Something else entirely, about roofs and slates.'),
    p('c', 'Brick houses never last as long as timber houses do.')
  ], []);
  assert.deepEqual(out.rows[0].flags, [{ id: 'same-job', text: 'The same job as paragraph 3?' }]);
  assert.deepEqual(out.rows[2].flags, [{ id: 'same-job', text: 'The same job as paragraph 1?' }]);
  assert.deepEqual(out.rows[1].flags, []);
});

test('short jobs are not compared: three content words are needed', function () {
  var out = Outline.build([p('a', 'Brick works.'), p('b', 'Brick works.')], []);
  assert.deepEqual(out.rows[0].flags, []);
});

test('a note is one line, trimmed and kept to the note length', function () {
  assert.equal(Outline.cleanNote('  sets up\nthe   problem  '), 'sets up the problem');
  assert.equal(Outline.cleanNote(null), '');
  assert.equal(Outline.cleanNote(new Array(300).join('x')).length, Outline.NOTE_LENGTH);
});

test('setNote adds, changes and (empty) removes a paragraph’s note, keeping its lead words', function () {
  var row = { blockId: 'a', lead: 'houses should last a century' };
  var notes = Outline.setNote([], row, 'The claim');
  assert.deepEqual(notes, [{ blockId: 'a', lead: 'houses should last a century', note: 'The claim' }]);
  notes = Outline.setNote(notes, row, 'The thesis');
  assert.deepEqual(notes, [{ blockId: 'a', lead: 'houses should last a century', note: 'The thesis' }]);
  assert.deepEqual(Outline.setNote(notes, row, '  '), []);
  assert.deepEqual(Outline.setNote(undefined, row, ''), []);
});

test('the lead is the first eight words, lower case, without punctuation', function () {
  assert.equal(Outline.lead('Houses, it seems, should last a century or more, said the architect.'), 'houses it seems should last a century or');
  assert.equal(Outline.lead(''), '');
});

test('notes attach by block id; a note whose id is gone attaches by its lead words, and the id is relinked', function () {
  var stored = [
    { blockId: 'a', lead: 'walls breathe', note: 'Opening' },
    { blockId: 'old', lead: 'timber frames can be repaired', note: 'Proof' },
    { blockId: 'gone', lead: 'a paragraph since cut', note: 'Orphan' },
    { bad: true },
    'nonsense'
  ];
  var out = Outline.build([p('a', 'Walls breathe.'), p('b2', 'Timber frames can be repaired.')], stored);
  assert.equal(out.rows[0].note, 'Opening');
  assert.equal(out.rows[1].note, 'Proof');
  assert.deepEqual(out.orphans, [{ blockId: 'gone', lead: 'a paragraph since cut', note: 'Orphan' }]);
  assert.deepEqual(out.notes, [
    { blockId: 'a', lead: 'walls breathe', note: 'Opening' },
    { blockId: 'b2', lead: 'timber frames can be repaired', note: 'Proof' },
    { blockId: 'gone', lead: 'a paragraph since cut', note: 'Orphan' }
  ]);
  assert.equal(out.changed, true);
});

test('a lead goes with the paragraph’s opening as it is edited; nothing changes when nothing moved', function () {
  var stored = [{ blockId: 'a', lead: 'walls breathe', note: 'Opening' }];
  var same = Outline.build([p('a', 'Walls breathe.')], stored);
  assert.equal(same.changed, false);
  var edited = Outline.build([p('a', 'Old walls breathe.')], stored);
  assert.equal(edited.notes[0].lead, 'old walls breathe');
  assert.equal(edited.changed, true);
  assert.deepEqual(Outline.build([], 'not a list').notes, []);
});

test('one paragraph takes one note: a second note on the same lead goes to the next matching paragraph or stays an orphan', function () {
  var stored = [
    { blockId: 'x', lead: 'same words', note: 'First' },
    { blockId: 'y', lead: 'same words', note: 'Second' }
  ];
  var out = Outline.build([p('a', 'Same words.')], stored);
  assert.equal(out.rows[0].note, 'First');
  assert.deepEqual(out.orphans.map(function (n) { return n.note; }), ['Second']);
});

test('removeNote drops one note, as the panel’s × on an orphan does', function () {
  var notes = [
    { blockId: 'a', lead: 'walls breathe', note: 'Opening' },
    { blockId: 'gone', lead: 'cut', note: 'Orphan' }
  ];
  var orphan = notes[1];
  assert.deepEqual(Outline.removeNote(notes, orphan), [notes[0]]);
});

test('an empty paragraph that has a note is a row, "Not written yet", and keeps its note (the Board, ADR 0052)', function () {
  var blocks = [
    { id: 'a', type: 'p', text: 'The tide was out.' },
    { id: 'e', type: 'p', text: '' },
    { id: 'f', type: 'p', text: '  ' },
    { id: 'b', type: 'p', text: 'Gulls sat along the wall.' }
  ];
  var out = Outline.build(blocks, [{ blockId: 'e', lead: '', note: 'What the wall was for' }]);
  assert.deepEqual(out.rows.map(function (r) { return [r.blockId, r.number, r.job, r.note]; }), [
    ['a', 1, 'The tide was out.', ''],
    ['e', 2, 'Not written yet', 'What the wall was for'],
    ['b', 3, 'Gulls sat along the wall.', '']
  ]);
  assert.equal(out.rows[1].planned, true);
  assert.deepEqual(out.orphans, []);
  assert.equal(out.changed, false);
  assert.equal(Outline.build(blocks, []).rows.length, 2);
});
