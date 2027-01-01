'use strict';

// The draft's notes to develop and its terms as the Lab lists them (stream #420, brief T2; ADR 0097, amended):
// every note wherever it is, with where it is when it doesn't show on the page, and each term once.
var test = require('node:test');
var assert = require('node:assert/strict');
var Core = require('../src/core.js');
var InlineRuns = require('../src/inline-runs.js');
var OpenNotes = require('../src/open-notes.js');
var Preflight = require('../src/preflight.js');
var draft = require('./helpers/noted-draft.js');

function doc(md) { return Core.parseWorkingMarkdown(md); }
function notes(md) { return OpenNotes.notes(doc(md)).map(function (n) { return n.words + (n.where ? ' (' + n.where + ')' : ''); }); }
function terms(md) { return OpenNotes.terms(doc(md)).map(function (t) { return t.words + (t.where ? ' (' + t.where + ')' : ''); }); }

test('each note is listed, in the page\'s order, with its words as typed and its paragraph', function () {
  var d = doc('One [? find  a [@smith, p. 4]].\n\nTwo, `[? x]` and \\[? y].\n\n- three [? where?] and [? when?]');
  assert.deepEqual(OpenNotes.notes(d), [
    { blockId: d.blocks[0].id, mark: '[? find  a [@smith, p. 4]]', words: 'find a [@smith, p. 4]', where: '' },
    { blockId: d.blocks[2].id, mark: '[? where?]', words: 'where?', where: '' },
    { blockId: d.blocks[2].id, mark: '[? when?]', words: 'when?', where: '' }
  ]);
});

test('a note that doesn\'t show is listed all the same, and says where it is', function () {
  assert.deepEqual(notes('A {cold [? a] || >warm [? b]} day {~~gone [? c]~~}.^[Side [? d]] [Margin [? e]]{.marginnote}'),
    ['a (take)', 'b', 'c (ghost)', 'd (side)', 'e (side)']);
  assert.deepEqual(notes(':::alt [2]\nOne [? f]\n---\nTwo [? g]\n:::\n\n:::ghost\nSet aside [? h]\n:::'), ['f (take)', 'g', 'h (ghost)']);
  assert.deepEqual(notes('{one^[x [? i]] || two}'), ['i (side)']);
  assert.deepEqual(notes('{one || two^[x [? i]]}'), ['i (take)']);
  assert.deepEqual(notes('| a [? j] | b |\n| --- | --- |\n| c | d {~~e [? k]~~} |'), ['j', 'k (ghost)']);
});

test('a note that a copied take holds too is one note, and the same words written twice are two', function () {
  assert.deepEqual(notes(':::alt\nOne [? f]\n---\nTwo [? f] [? g]\n---\nThree [? g]\n:::'), ['f', 'g (take)']);
  assert.deepEqual(notes('{cold [? a] || warm [? a]}'), ['a']);
  assert.deepEqual(notes('One [? f] and [? f]'), ['f', 'f']);
});

test('code holds neither, and a draft with neither has two empty lists', function () {
  assert.deepEqual(notes('```\n[? kept] [= kept]\n```'), []);
  assert.deepEqual(terms('```\n[? kept] [= kept]\n```\n\nPlain'), []);
});

test('a term is listed once, however often it is marked, capitalised or set in bold, in the order of a glossary', function () {
  assert.deepEqual(terms('[= Thermal bridge] and [= sill], a [= thermal  bridge], **[= SILL]**.\n\n[= U-value] of the [= *thermal* bridge]'), ['sill', 'thermal bridge', 'U-value']);
  assert.deepEqual(terms('[= U-value]\n\n[= Étage] [= etui]'), ['Étage', 'etui', 'U-value']);
  var d = doc('A [= sill]\n\nB [= Sill]\n\nC [= sill] [= sill]');
  assert.deepEqual(OpenNotes.terms(d), [{ key: 'sill', words: 'sill', blockIds: d.blocks.map(function (b) { return b.id; }), where: '' }]);
});

test('a term that holds a take is the words that show; one that shows nowhere says where it is; a note\'s is no term', function () {
  assert.deepEqual(terms('a [= {plain || >lined} wall]'), ['lined wall']);
  assert.deepEqual(terms('{the [= sill] || >it} and {~~[= jamb]~~} [? see [= head]] [= {~~x~~}]'), ['jamb (ghost)', 'sill (take)']);
  assert.deepEqual(terms('{the [= sill] || >it} by the [= sill]'), ['sill']);
});

test('every note and term of a draft with them in every kind of place is found', function () {
  var d = doc(draft.MD);
  var inText = draft.MD.replace(/`[^`]*`/g, '').replace(/```[\s\S]*?```/g, '').match(/\[\? /g).length;
  assert.equal(OpenNotes.notes(d).length, inText);
  assert.deepEqual(terms(draft.MD), ['at the junction', 'junctions', 'lined wall', 'Part', 'Quoted', 'sill (side)', 'thermal bridge', 'U-value', 'ways']);
});

test('the notes in Overflow are counted, and its code is not read', function () {
  var d = doc('A [? on the page]\n\n<!-- overflow -->\n\nset aside [? one] [? two]\n\n<!-- card -->\n\n```\n[? no]\n```\n');
  assert.equal(d.overflow.length, 2);
  assert.equal(OpenNotes.inOverflow(d), 2);
  assert.equal(OpenNotes.notes(d).length, 1);
});

test('where a note is, in words', function () {
  assert.equal(OpenNotes.whereLabel('take'), 'in a take that isn’t showing');
  assert.equal(OpenNotes.whereLabel('ghost'), 'in ghosted text');
  assert.equal(OpenNotes.whereLabel('side'), 'in a side or margin note');
  assert.equal(OpenNotes.whereLabel(''), '');
});

test('the check before an export says how many notes are open, beside TK, from their own count', function () {
  var d = doc('TK and [? a] [? b].\n\nPlain.\n\n:::alt [2]\nOne [? c]\n---\nTwo\n:::\n\n:::ghost\nGone [? d]\n:::');
  var clean = Core.resolveCleanBlocks(d).map(function (b) { return { id: b.id, text: b.text }; });
  var items = Preflight.find({ blocks: d.blocks, tokens: Core.parseInlineTokens, clean: clean, slips: [], develop: OpenNotes.notes(d) });
  var ids = Preflight.numbered(d.blocks);
  assert.deepEqual(items.map(function (i) { return Preflight.describe(i, ids); }), [
    '¶ 1: 2 notes to develop', '¶ 1: “TK” still in the text',
    '¶ 3: 2 takes still open', '¶ 3: 1 note to develop, in a take that isn’t showing',
    '¶ 4: a ghosted paragraph, left out', '¶ 4: 1 note to develop, in ghosted text'
  ]);
  assert.equal(Preflight.summary(items), '6 things are still open in this draft. Notes still to develop: 4.');
  assert.equal(Preflight.summary(items.slice(3, 4)), '1 thing is still open in this draft. Notes still to develop: 1.');
  assert.equal(Preflight.summary(items.slice(1, 3)), '2 things are still open in this draft.');
});

test('what passes over typed text gives, at every place, what looking for each note afresh gave', function () {
  [draft.MD, 'a [? b {x || y}] {~~old~>new~~} [? c][? d] `[? e]` {~~g~~}', '[? a', '', 'plain'].forEach(function (text) {
    var found = InlineRuns.notesIn(text);
    var ends = InlineRuns.typedEnds(text);
    var plain = InlineRuns.typedEnds(text.replace(/\[\?/g, '[!'));
    for (var i = 0; i <= text.length; i += 1) {
      var note = found.find(function (n) { return n.start === i; });
      assert.equal(ends(i), note ? note.end : plain(i), text.slice(i, i + 20));
    }
  });
});
