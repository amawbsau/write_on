'use strict';

// Whether a take's words can be read back whole (stream #188, takes-marks): the takes syntax,
// {a || >b}, has no escape, so the rule writes the take, parses the paragraph and compares. It is
// the parser's own answer, not a list of characters (src/core.js, takeHolds and newTakesHold), and
// Find's replacing keeps to it (src/find.js).
var test = require('node:test');
var assert = require('node:assert/strict');
var Core = require('../src/core.js');
var Alternatives = require('../src/alternatives.js');
var Find = require('../src/find.js');

/** Whether the paragraph's first choice can hold `words` in its `place`. */
function holds(paragraph, place, words) {
  var tokens = Core.parseInlineTokens(paragraph);
  var at = tokens.findIndex(function (t) { return t.kind === 'alt'; });
  return Core.takeHolds(tokens, at, place, words);
}

var BOAT = 'The {old || >new || grey} boat.';

test('words that would garble the paragraph are not held', function () {
  ['a}', 'a}bcd', 'a{', '}{', 'a || b', '||', '`a}`', '$\\{x$', '{a}}'].forEach(function (words) {
    [0, 1, 2].forEach(function (place) {
      assert.equal(holds(BOAT, place, words), false, words + ' at ' + place);
    });
  });
});

test('a > at the start is held only where it is never read as the showing take\'s mark', function () {
  assert.equal(holds(BOAT, 0, '> b'), true);
  assert.equal(holds(BOAT, 1, '> b'), false, 'lost once another take shows');
  assert.equal(holds(BOAT, 2, '>b'), false);
  assert.equal(holds(BOAT, 1, 'a > b'), true);
});

test('what a take holds today it still holds', function () {
  [
    '', 'plain words', ' spaced ', 'a {b} c', '{x || y}', 'a | b', '**bold** and *it*', '[a link](https://example.com/a)',
    '`code {x}`', '$\\frac{a}{b}$', 'words {~~ghosted~~} here', 'a note^[of mine]', '[side]{.marginnote}',
    '[a new thought]{.newthought}', '#1: first', '~~struck~~ words'
  ].forEach(function (words) {
    assert.equal(holds(BOAT, 1, words), true, words);
    assert.equal(holds('The {#sea:old || >new} boat and {#sea:its || >a} sail.', 1, words), true, 'linked: ' + words);
  });
});

test('the first take can\'t begin as a link or a ghost does', function () {
  assert.equal(holds(BOAT, 0, '#tag: words'), false);
  assert.equal(holds(BOAT, 0, '~~struck~~ words'), false);
  assert.equal(holds('A {#sea:old || new} boat.', 0, '#tag: words'), true, 'a linked choice has its link already');
});

test('the rest of the paragraph counts, and what was there before is not held against new words', function () {
  assert.equal(holds('Set {x {old || >new} boat.', 1, 'a}'), false, 'a brace open before the take');
  assert.equal(holds('Set {x {old || >new} boat.', 1, 'grey'), true);
  assert.equal(holds('The {old || >>b} boat.', 0, 'grey'), true, 'another take that begins with >');
});

test('a take just made holds all its words, or is not made', function () {
  function made(words, second) {
    return Core.newTakesHold([{ kind: 'text', value: 'The ' }, { kind: 'alt', options: [words, second || words], active: 0 }, { kind: 'text', value: ' boat.' }]);
  }
  assert.equal(made('old'), true);
  assert.equal(made('a}'), false);
  assert.equal(made('a{', '}b'), false, 'two halves that only balance together');
  assert.equal(made('old', '>new'), false);
  assert.equal(Core.newTakesHold(Core.parseInlineTokens('The {old || >>b} boat.')), true, 'only the new ones are asked');
});

function block(raw) {
  return { id: 'b', type: 'p', variants: [raw], activeVariant: 0 };
}

function replaceAll(raw, query, words) {
  var blocks = [block(raw)];
  var done = Find.replacing(blocks, Find.find(blocks, query, { alternatives: true }), words);
  return { raw: done.blocks[0].variants[0], left: done.left.length };
}

test('Find replaces nothing that a take can\'t hold, and says how many it left', function () {
  assert.deepEqual(replaceAll('A cat, {cat || >dog} here.', 'cat', 'a}b'), { raw: 'A a}b, {cat || >dog} here.', left: 1 });
  assert.deepEqual(replaceAll('A {cat || >dog} here.', 'dog', 'x || y'), { raw: 'A {cat || >dog} here.', left: 1 });
  assert.deepEqual(replaceAll('A {cat || >dog} here.', 'dog', '>x'), { raw: 'A {cat || >dog} here.', left: 1 });
  assert.deepEqual(replaceAll('A {c {x} d || >dog} here.', '{', ''), { raw: 'A {c {x} d || >dog} here.', left: 1 }, 'half a pair taken away');
  assert.deepEqual(replaceAll('A {axxb || >dog} here.', 'x', '|'), { raw: 'A {ax|b || >dog} here.', left: 1 }, 'each is right alone, not together');
  assert.deepEqual(replaceAll('A {cat||dog} here.', 'cat', 'x|'), { raw: 'A {cat||dog} here.', left: 1 }, 'takes written with no spaces');
});

test('Find still replaces in takes, in ghosted words and beside them', function () {
  assert.deepEqual(replaceAll('A cat {cat || >cat {x}} sat.', 'cat', 'dog {y}'), { raw: 'A dog {y} {dog {y} || >dog {y} {x}} sat.', left: 0 });
  var blocks = [block('A {~~cat~~} and {a || >b} cat.')];
  var all = Find.find(blocks, 'cat', { ghosts: true });
  assert.equal(Find.replace(blocks, all, 'a}')[0].variants[0], 'A {~~a}~~} and {a || >b} a}.');
  assert.equal(Find.replacedLabel(1, 0), 'Replaced 1 match');
  assert.equal(Find.replacedLabel(3, 0), 'Replaced 3 matches');
  assert.equal(Find.replacedLabel(3, 2), 'Replaced 3 matches; 2 are in takes that can’t hold the new words');
  assert.equal(Find.replacedLabel(0, 1), 'Replaced 0 matches; 1 is in a take that can’t hold the new words');
});

test('the words the list uses: by the field, for a new take, for a refusal, and once in Overflow', function () {
  assert.match(Alternatives.heldNote('a'), /can’t keep these words as a take. It still has “a”\. .*{ or }/);
  assert.match(Alternatives.heldNote(''), /It still has the take empty\./);
  assert.match(Alternatives.heldNote(null), /can’t be a take as they are\./);
  assert.match(Alternatives.refusedNote('a}b'), /^“a}b” can’t be a take\. /);
  assert.equal(Alternatives.movedNote(['a}b']), '“a}b” can’t be a take, so it’s in Overflow');
  assert.equal(Alternatives.movedNote(['a}b', 'c{']), '2 takes couldn’t be stored, so they’re in Overflow');
});

test('a ghost holds its words unless a ghost\'s marks in the paragraph would end it or begin it elsewhere', function () {
  [['See ', '`a`', ' there.'], ['', 'one || two', ''], ['{a ', 'b', ' c}'], ['~~a~~', '~~b~~', '']].forEach(function (p) {
    assert.equal(Core.newGhostHolds(p[0], p[1], p[2]), true, p.join('|'));
  });
  [['See ', '`a ~~} b`', ''], ['A {~~ never closed, ', 'b', ' c'], ['', 'x {~~y~~} z', ''], ['{a || b ', 'c', '}']].forEach(function (p) {
    assert.equal(Core.newGhostHolds(p[0], p[1], p[2]), false, p.join('|'));
  });
  assert.match(Alternatives.notGhostedNote('`a ~~} b`'), /^“.*” can’t be ghosted\. /);
});
