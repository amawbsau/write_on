'use strict';

// Which takes and ghosts are the reviewer's (stream #259, slice K7; ADR 0079): known by where they
// are, never by what they say, through typing, splitting, moving, Undo's return and a paste; settled
// without a touch to the writer's own.
var test = require('node:test');
var assert = require('node:assert/strict');
var Core = require('../src/core.js');
var Marks = require('../src/review-marks.js');
var Read = require('../src/critic-read.js');

/** Blocks from [id, words] pairs; an M in the words stands for the reviewer's mark. */
function blocks(pairs, marked) {
  return pairs.map(function (p) {
    return { id: p[0], type: p[2] || 'p', variants: [].concat(p[1]).map(function (t) { return t.replace(/M(?=\{)/g, marked ? Marks.MARK : ''); }) };
  });
}
function held(pairs) { return Marks.claim(blocks(pairs), blocks(pairs, true), Core); }
function taken(pairs, state) {
  return Marks.settle(blocks(pairs), state, true, Core).blocks.map(function (b) { return b.variants.join('/'); });
}
/** The draft changed from one to the next: what Take all then leaves, and how many it can't tell. */
function after(states) {
  var state = held(states[0]);
  states.slice(1).forEach(function (s) { state = Marks.follow(state, blocks(s), Core); });
  return [taken(states[states.length - 1], state), Marks.unsure(state)];
}

test('they are followed through a change before, inside or after them, a paragraph split, joined or moved', function () {
  var last = ['c', 'Last {~~w~~}.'];
  var start = [['a', 'One M{~~v~~} end.'], ['b', 'Two M{p || >q}.'], last];
  [
    [[['a', 'New One {~~v~~} end.'], ['b', 'Two {p || >q}, more.'], last], ['New One  end.', 'Two q, more.', last[1]]],
    [[['a', 'One'], ['n', '{~~v~~} end.'], ['b', 'Two {p || >q}.'], last], ['One', 'end.', 'Two q.', last[1]]],
    [[['a', 'One {~~v~~} end. Two {p || >q}.'], last], ['One  end. Two q.', last[1]]],
    [[['b', 'Two {p || >q}.'], last, ['a', 'One {~~v~~} end.']], ['Two q.', last[1], 'One  end.']],
    [[['a', 'One {~~v~~} end.'], ['b', 'Two {p || q}.'], last], ['One  end.', 'Two q.', last[1]]],
    [[['a', 'One {~~v~~} end.'], ['b', 'Two {p || >mine}.'], last], ['One  end.', 'Two {p || >mine}.', last[1]]],
    [[['a', 'One {~~v~~} end.'], ['b', 'Two {p || >q}.'], ['c', 'Last {~~w~~} {~~v~~}.']], ['One  end.', 'Two q.', 'Last {~~w~~} {~~v~~}.']],
    [[['x', 'All one {~~v~~} end.'], ['y', 'Two {p || >q}.'], ['z', last[1]]], ['All one  end.', 'Two q.', last[1]]]
  ].forEach(function (c) { assert.deepEqual(after([start, c[0]]), [c[1], 0], JSON.stringify(c[0])); });
  assert.deepEqual(after([start, [['a', 'One end.'], ['b', 'Two {~~v~~} {p || >q}.'], last]]), [['One end.', 'Two {~~v~~} q.', last[1]], 1], 'moved to another paragraph: open, and counted');
});

test('an edit never hands the reviewer\'s mark to the writer\'s own of the same words', function () {
  [
    ['A M{~~very~~} big and very long day.', 'A very big and {~~very~~} long day.', 'A very big and {~~very~~} long day.', 1],
    ['{~~very~~} good and M{~~very~~} bad.', 'It was good and {~~very~~} bad, not {~~very~~}.', 'It was good and {~~very~~} bad, not {~~very~~}.', 1],
    ['{~~v~~} and M{~~v~~} b', '{~~v~~} and {~~v~~} b, more', '{~~v~~} and {~~v~~} b, more', 1],
    ['x M{~~v~~} y', 'x {~~v~~} y x {~~v~~} y', 'x {~~v~~} y x {~~v~~} y', 1],
    ['x M{~~v~~} y', 'p {~~v~~} q {~~v~~} r', 'p {~~v~~} q {~~v~~} r', 1],
    ['A M{~~v~~} b M{p || >q} c', 'A {~~v~~} b {p || >q} c {~~w~~}', 'A  b q c {~~w~~}', 0]
  ].forEach(function (c) {
    assert.deepEqual(after([[['a', c[0]]], [['a', c[1]]]]), [[c[2]], c[3]], c[0] + ' → ' + c[1]);
  });
  assert.deepEqual(after([[['a', 'A M{~~v~~} b c.']], [['a', 'A b c.']], [['a', 'A b {~~v~~} c.']]]), [['A b {~~v~~} c.'], 0], 'settled by hand, then one of the writer\'s made');
  assert.deepEqual(after([[['a', '{~~v~~} M{~~v~~}'], ['b', 'M{~~v~~} b']], [['a', '{~~v~~} {~~v~~}!'], ['b', '{~~v~~} b']]]), [['{~~v~~} {~~v~~}!', 'b'], 1], 'another paragraph\'s is as sure as it was');
});

test('a paste is found where it went, the same words beside it or not', function () {
  function pasted(before, words, now) {
    var review = Read.read(words, Core);
    var state = Marks.claimPasted(blocks([['a', before]]), blocks([['a', now]]), Core.parseWorkingMarkdown(review.marked).blocks, Core);
    return [Marks.count(state), taken([['a', now]], state)[0], Marks.unsure(state)];
  }
  assert.deepEqual(pasted('A {~~v~~} b.', '{--v--}', 'A {~~v~~} b{~~v~~}.'), [1, 'A {~~v~~} b.', 0]);
  assert.deepEqual(pasted('{~~v~~} b', '{--v--} c {++d++} ', '{~~v~~} c { || >d} {~~v~~} b'), [2, 'c d {~~v~~} b', 0], 'before the writer\'s own');
  assert.deepEqual(pasted('A b', '{--v--}', 'Something else {~~w~~}'), [0, 'Something else {~~w~~}', 1], 'not found: none is claimed');
  assert.deepEqual(pasted('x {~~v~~} y ', 'x {--v--} y ', 'x {~~v~~} y x {~~v~~} y '), [0, 'x {~~v~~} y x {~~v~~} y ', 1], 'before it or after it: no telling');
});

test('code, a table and a paragraph\'s other takes', function () {
  var draft = [['a', '`M{~~v~~}`', 'code'], ['t', '| {~~v~~} | M{~~v~~} |\n|---|---|\n| M{a || >b} | c |', 'table'], ['p', ['One M{~~v~~}.', 'Two {~~v~~}.']], ['e', '']];
  var out = taken(draft, held(draft));
  assert.equal(out[0], '`{~~v~~}`');
  assert.equal(out[1], '| {~~v~~} |  |\n|---|---|\n| b | c |', 'the table as it was typed');
  assert.deepEqual(out.slice(2), ['One ./Two {~~v~~}.', ''], 'an empty paragraph of the writer\'s stays');
});

test('what would be another thing once saved is not settled, and the rest is', function () {
  function settled(pairs, taken) {
    var out = Marks.settleSafely(blocks(pairs), held(pairs), taken, Core);
    return [out.blocks.map(function (b) { return b.variants[0]; }), out.count, out.byHand];
  }
  // Typed since the reading: a bare "3." before the reviewer's words, which refused would make an item of a paragraph.
  assert.deepEqual(settled([['a', '3.M{a || > b}c M{~~d~~}'], ['b', 'M{~~e~~} f']], false), [['3.ac d', 'e f'], 3, 0]);
  assert.deepEqual(settled([['a', 'M{x || >-} one'], ['b', 'M{~~e~~} f']], true), [['{x || >-} one', 'f'], 1, 1]);
  assert.deepEqual(settled([['w', '- mine'], ['a', 'M{x || >-} one'], ['b', 'M{~~e~~} f']], true), [['- mine', '{x || >-} one', 'f'], 1, 1], 'where the writer\'s own already is not read again as it is');
  assert.equal(Marks.reloads(blocks([['a', '- x']]), Core), false);
  assert.equal(Marks.reloads(blocks([['a', 'x'], ['e', '']]), Core), true);
});

test('one piece last in its paragraph, item, quote or heading can go, either way: the space it leaves is not saved', function () {
  ['p', 'ul', 'quote', 'h1', 'h2'].forEach(function (type) {
    var given = [Object.assign(blocks([['a', 'It is cheap. M{ || >And good.} N']])[0], { type: type })];
    given[0].variants = ['It is cheap. { || >And good.}'];
    var marked = [Object.assign({}, given[0], { variants: ['It is cheap. ' + Marks.MARK + '{ || >And good.}'] })];
    var known = Marks.claim(given, marked, Core);
    assert.equal(Marks.count(known), 1);
    ['It is cheap. ', ' It is cheap. ', 'It is cheap. And good.'].forEach(function (text) {
      assert.equal(Marks.chosen(given, known, 0, text, Core) === null, false, type + ': ' + text);
    });
  });
  var p = blocks([['a', '3.M{~~d~~} e']]);
  assert.equal(Marks.chosen(p, held([['a', '3.M{~~d~~} e']]), 0, '3. e', Core), null, 'an item once saved');
});

test('a choice that leaves no words in a block of the reviewer\'s making takes the block, as Refuse all does', function () {
  function after(type, md, text, more) {
    var given = [Object.assign(blocks([['a', md]])[0], { type: type }, more || {})].concat(blocks([['z', 'end']]));
    var marked = given.map(function (b) { return Object.assign({}, b); });
    given[0].variants = [Marks.strip(md)];
    return Marks.chosen(given, Marks.claim(given, marked, Core), 0, text, Core).map(function (b) { return [b.type, b.variants[0]]; });
  }
  var whole = Marks.MARK_WHOLE + '{ || >New}';
  var end = ['p', 'end'];
  ['h1', 'h2', 'h3', 'ul', 'ol', 'quote', 'p'].forEach(function (type) { assert.deepEqual(after(type, whole, ''), [end], type); });
  ['h1', 'ul', 'ol'].forEach(function (type) { assert.deepEqual(after(type, Marks.MARK + '{ || >New}', ''), [[type, ''], end], type + ', the mark the writer\'s'); });
  assert.deepEqual(after('ul', whole + '[c]{.marginnote}', '[c]{.marginnote}', { indent: 1 }), [['p', '[c]{.marginnote}'], end], 'its comment stays');
  assert.deepEqual(after('h2', '{ || >New}', ''), [['h2', ''], end], 'nor the writer\'s own take');
  assert.deepEqual(after('h2', whole, 'New'), [['h2', 'New'], end]);
  var one = blocks([['a', '{ || >New}']]);
  assert.deepEqual(Marks.chosen(one, Marks.claim(one, blocks([['a', whole]]), Core), 0, '', Core).map(function (b) { return [b.type, b.variants[0]]; }), [['p', '']], 'a draft is never without a paragraph');
});

test('the block stays the reviewer\'s while its pieces are chosen one by one', function () {
  var given = [Object.assign(blocks([['a', '{ || >New} {~~old~~}']])[0], { type: 'h2' })].concat(blocks([['z', 'end']]));
  var marked = [Object.assign({}, given[0], { variants: [Marks.MARK_WHOLE + '{ || >New} ' + Marks.MARK_WHOLE + '{~~old~~}'] }), given[1]];
  var known = Marks.claim(given, marked, Core);
  var once = Marks.chosen(given, known, 0, '{~~old~~}', Core);
  assert.equal(once.length, 2);
  assert.equal(Marks.chosen(once, Marks.follow(known, once, Core), 0, '', Core).length, 1);
});

test('past so many looked at one by one, the rest are left unlooked at, and counted apart', function () {
  var pairs = [];
  for (var i = 0; i < 30; i += 1) pairs.push(['b' + i, 'M{x || >-} one']);
  var out = Marks.settleSafely(blocks(pairs), held(pairs), true, Core);
  assert.deepEqual([out.count, out.byHand, out.unlooked], [0, 20, 10]);
});

test('after a settling, what is still the reviewer\'s is known by its place, for each review of the draft', function () {
  var pairs = [['a', 'M{~~x~~} {~~x~~} M{b || >c}'], ['b', 'M{x || >-} one'], ['c', 'M{ || >gone}']];
  var other = [['a', '{~~x~~} M{~~x~~} {b || >c}'], ['b', '{x || >-} one'], ['c', '{ || >gone}']];
  var out = Marks.settleSafely(blocks(pairs), held(pairs), true, Core);
  assert.deepEqual([out.count, out.byHand], [3, 1]);
  var mine = Marks.heldAfter(held(pairs), out.stayed, out.blocks, Core);
  assert.deepEqual([Marks.count(mine), Marks.unsure(mine)], [1, 0], 'the one left to do by hand');
  var theirs = Marks.heldAfter(held(other), out.stayed, out.blocks, Core);
  assert.deepEqual([Marks.count(theirs), Marks.unsure(theirs)], [1, 0]);
  assert.deepEqual(Marks.theirs(theirs[0], 0, Core.parseInlineTokens(out.blocks[0].variants[0])), [true, false], out.blocks[0].variants[0]);
});

test('a piece that can\'t be told is counted only while one like it is in the draft', function () {
  var state = Marks.follow(held([['a', 'x {~~b~~}'], ['z', 'M{~~b~~} y']]), blocks([['n', 'x {~~b~~} {~~b~~} y']]), Core);
  assert.deepEqual([Marks.count(state), Marks.unsure(state)], [0, 1]);
  state = Marks.follow(state, blocks([['n', 'x {~~b~~} b y']]), Core);
  assert.equal(Marks.unsure(state), 1, 'which of the two it was is not known');
  state = Marks.follow(state, blocks([['n', 'x b b y']]), Core);
  assert.equal(Marks.unsure(state), 0);
});

test('one settled by hand is no longer counted, though the writer has one alike in another paragraph', function () {
  var pairs = [['a', 'A {~~very~~} good day.'], ['b', 'It is M{~~very~~} cheap.']];
  ['It is  cheap.', 'It is very cheap.'].forEach(function (after) {
    var state = Marks.follow(held(pairs), blocks([['a', 'A {~~very~~} good day.'], ['b', after]]), Core);
    assert.deepEqual([Marks.count(state), Marks.unsure(state)], [0, 0]);
  });
});

test('how many of the reviewer\'s comments are still in the draft, not the writer\'s own alike', function () {
  var n = Marks.NOTE;
  var marked = blocks([['a', 'x[own]{.marginnote} y' + n + '[why]{.marginnote}' + n], ['b', n + '[why]{.marginnote}' + n + n + '[own]{.marginnote}' + n]]);
  var given = marked.map(function (b) { return Object.assign({}, b, { variants: [Marks.strip(b.variants[0])] }); });
  var start = Marks.claim(given, marked, Core);
  var left = Marks.commentsIn(marked, start, Core);
  assert.equal(left(start), 3);
  assert.equal(left(Marks.follow(start, blocks([['a', 'x[own]{.marginnote} y[why]{.marginnote}'], ['b', '[own]{.marginnote}']]), Core)), 2);
  assert.equal(left(Marks.follow(start, blocks([['a', 'x[own]{.marginnote}[mine]{.marginnote} y'], ['b', '']]), Core)), 0);
});

test('which of a paragraph\'s tokens are the reviewer\'s, in each of its takes', function () {
  var given = blocks([['a', '']]);
  given[0].variants = ['{~~x~~} a', 'b {~~x~~} {c || >d}'];
  var marked = [Object.assign({}, given[0], { variants: ['{~~x~~} a', 'b ' + Marks.MARK + '{~~x~~} {c || >d}'] })];
  var entry = Marks.claim(given, marked, Core)[0];
  assert.deepEqual(Marks.theirs(entry, 0, Core.parseInlineTokens(given[0].variants[0])), [false, false]);
  assert.deepEqual(Marks.theirs(entry, 1, Core.parseInlineTokens(given[0].variants[1])), [false, true, false, false]);
  assert.deepEqual(Marks.theirs(entry, 1, [{ kind: 'text', value: 'b x' }, { kind: 'alt', options: ['c', 'd'], active: 0 }]), [false, false]);
});

test('text that no longer matches what was read claims nothing; a draft keeps a paragraph', function () {
  var none = Marks.claim(blocks([['a', 'x']]), blocks([['a', 'M{~~v~~}']], true), Core);
  assert.equal(Marks.count(none), 0);
  assert.deepEqual(taken([['a', 'M{~~v~~}']], held([['a', 'M{~~v~~}']])), ['']);
  assert.equal(Marks.strip('a' + Marks.MARK + 'b' + Marks.MARK_WHOLE), 'ab');
});
