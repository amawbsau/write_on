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

/** A block after the note whose words are `words` is ticked, the nth of those typed the same: its takes, or null when nothing is left of it. */
function done(md, mark, nth) {
  var b = doc(md).blocks[0];
  var got = OpenNotes.done(b, mark, nth || 0);
  return got && (got.isGone ? null : got.variants.length > 1 ? got.variants : got.variants[0]);
}

test('a note that is done leaves the text, and the gap closes as an export closes it', function () {
  [['A cold corner [? a], and more', 'A cold corner, and more'], ['[? a] Then', 'Then'], ['One [? a] two', 'One two'], ['Ends [? a]', 'Ends'], ['(See [? a])', '(See)'], ['One [? a]^[x] two', 'One^[x] two'],
    ['Wall^[[? a]] on', 'Wall on'], ['Wall^[see [? a]] on', 'Wall^[see] on'], ['a [= sill [? a]] b', 'a [= sill] b'], ['**bold [? a]** x', '**bold** x'],
    ['{cold [? a] || >warm} day', '{cold || >warm} day'], ['x {~~gone [? a]~~} y', 'x {~~gone~~} y'], ['x {~~[? a]~~} y', 'x y'], ['one\\\n[? a]', 'one'],
    ['# Head [? a]', 'Head'], ['- item [? a]', 'item'], ['`[? a]` [? a] b', '`[? a]` b']].forEach(function (pair) {
    assert.equal(done(pair[0], '[? a]'), pair[1], pair[0]);
    var was = doc(pair[0]);
    var now = doc(pair[0]);
    now.blocks[0].variants = OpenNotes.done(now.blocks[0], '[? a]', 0).variants;
    assert.equal(Core.serializeCleanMarkdown(now), Core.serializeCleanMarkdown(was), 'the export is the same: ' + pair[0]);
  });
});

test('only that note goes: of two alike the one ticked, and every other mark and space stays as typed', function () {
  assert.equal(done('One [? f], two [? f].', '[? f]', 0), 'One, two [? f].');
  assert.equal(done('One [? f], two [? f].', '[? f]', 1), 'One [? f], two.');
  assert.equal(done('a  b [? x] [? f] [= t] [? y [z]] c', '[? f]', 0), 'a  b [? x] [= t] [? y [z]] c');
  assert.equal(done('[? f][? x]^[[? y]] {[? z] || b}', '[? f]', 0), '[? x]^[[? y]] {[? z] || b}');
  assert.equal(done('| a [? j] | b [? j] |\n| :-- | --- |\n| c | d [? k] |', '[? j]', 1), '| a [? j] | b |\n|:--|---|\n| c | d [? k] |');
});

test('a note that copied takes hold too goes from them with it, and another of the same words on show keeps them', function () {
  assert.deepEqual(done(':::alt\nOne [? f]\n---\nTwo [? f] [? g]\n---\nThree [? f], [? f].\n:::', '[? f]', 0), ['One', 'Two [? g]', 'Three,.']);
  assert.deepEqual(done(':::alt\nOne [? f] and [? f]\n---\nTwo [? f]\n:::', '[? f]', 1), ['One [? f] and', 'Two [? f]']);
  assert.equal(done('{cold [? a] || >warm [? a]}', '[? a]', 0), '{cold || >warm}');
  assert.deepEqual(done(':::alt [2]\nOne [? f]\n---\nTwo\n:::', '[? f]', 0), ['One', 'Two'], 'one in a take that isn\'t showing');
  assert.deepEqual([OpenNotes.done(doc('{cold [? a] || >warm [? a]}').blocks[0], '[? a]', 0).copies, OpenNotes.done(doc('x [? a]').blocks[0], '[? a]', 0).copies], [1, 0]);
});

test('a paragraph that was only the note goes whole, unless another take has words', function () {
  assert.equal(done('[? a]', '[? a]'), null);
  assert.equal(OpenNotes.done(doc('[? a]').blocks[0], '[? a]', 0).isGone, true);
  assert.deepEqual(done(':::alt\n[? a]\n---\nWords\n:::', '[? a]'), ['', 'Words']);
  assert.equal(done('[? a] [? b]', '[? a]'), '[? b]');
});

test('a note that is no longer there is not taken for another', function () {
  assert.equal(OpenNotes.done(doc('One [? b]').blocks[0], '[? a]', 0), null);
  assert.equal(OpenNotes.done(doc('One [? a]').blocks[0], '[? a]', 1), null);
});

test('each note of a draft with them in every kind of place can be ticked off, one by one, and the exports never change', function () {
  var d = doc(draft.MD);
  var clean = Core.serializeCleanMarkdown(d);
  for (var left = OpenNotes.notes(d); left.length; left = OpenNotes.notes(d)) {
    var at = d.blocks.findIndex(function (b) { return b.id === left[0].blockId; });
    var got = OpenNotes.done(d.blocks[at], left[0].mark, 0);
    if (got.isGone) d.blocks.splice(at, 1);
    else d.blocks[at].variants = got.variants;
    assert.equal(OpenNotes.notes(d).length, left.length - 1, left[0].mark);
    assert.equal(Core.serializeCleanMarkdown(d), clean, left[0].mark);
  }
  assert.deepEqual(terms(Core.serializeWorkingMarkdown(d)), terms(draft.MD), 'the terms stay');
});

test('code holds neither, and a draft with neither has two empty lists', function () {
  assert.deepEqual(notes('```\n[? kept] [= kept]\n```'), []);
  assert.deepEqual(terms('```\n[? kept] [= kept]\n```\n\nPlain'), []);
});

test('a term is listed once, however often it is marked, capitalised or set in bold, in the order of a glossary', function () {
  assert.deepEqual(terms('[= Thermal bridge] and [= sill], a [= thermal  bridge], **[= SILL]**.\n\n[= U-value] of the [= *thermal* bridge]'), ['sill', 'thermal bridge', 'U-value']);
  assert.deepEqual(terms('[= U-value]\n\n[= Étage] [= etui]'), ['Étage', 'etui', 'U-value']);
  var d = doc('A [= sill]\n\nB [= Sill]\n\nC [= sill] [= sill]');
  assert.deepEqual(OpenNotes.terms(d), [{ key: 'sill', words: 'sill', md: 'sill', blockIds: d.blocks.map(function (b) { return b.id; }), where: '' }]);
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
