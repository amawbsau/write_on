'use strict';

// Find and replace on the working Markdown (slice 6 of docs/reviews/2026-12-11-ui-slices.md):
// the matching reads each block's take as the working format writes it, so it knows which words
// show, which are other takes and which are ghosted, without looking at the page.
var test = require('node:test');
var assert = require('node:assert/strict');
var Find = require('../src/find.js');

function block(id, variants, extra) {
  var b = { id: id, type: 'p', variants: variants, activeVariant: 0, ghosted: false };
  Object.keys(extra || {}).forEach(function (k) { b[k] = extra[k]; });
  return b;
}

function spans(text, matches) {
  return matches.map(function (m) { return text.slice(m.start, m.end); });
}

test('a take splits into the words that show, the other takes and the ghosted words', function () {
  var text = 'Keep {the old || >the older} line {~~very~~} {#c:sea || ocean} here {not an alt}';
  var parts = Find.segments(text).map(function (s) { return [text.slice(s.start, s.end), s.where]; });
  assert.deepEqual(parts, [
    ['Keep ', 'text'],
    ['the old', 'alternative'],
    ['the older', 'text'],
    [' line ', 'text'],
    ['very', 'ghost'],
    [' ', 'text'],
    ['sea', 'text'],
    ['ocean', 'alternative'],
    [' here {not an alt}', 'text']
  ]);
  assert.deepEqual(Find.segments(''), []);
  assert.deepEqual(Find.segments('an {unclosed brace').map(function (s) { return s.where; }), ['text']);
  assert.deepEqual(Find.segments('{~~not closed').map(function (s) { return s.where; }), ['text']);
});

test('the query is matched as typed, with match case and whole word as options', function () {
  var text = 'The theme of these themes: the end.';
  assert.deepEqual(spans(text, Find.findInText(text, 'the', {})), ['The', 'the', 'the', 'the', 'the']);
  assert.deepEqual(spans(text, Find.findInText(text, 'the', { caseSensitive: true })), ['the', 'the', 'the', 'the']);
  assert.deepEqual(spans(text, Find.findInText(text, 'the', { wholeWord: true })), ['The', 'the']);
  assert.deepEqual(spans(text, Find.findInText(text, 'themes:', {})), ['themes:'], 'punctuation is literal');
  assert.deepEqual(Find.findInText('a.b axb', 'a.b', {}).length, 1, 'a dot is no wildcard');
  assert.deepEqual(Find.findInText('Café café', 'CAFÉ', { wholeWord: true }).length, 2, 'letters beyond ASCII');
  assert.deepEqual(Find.findInText(text, '', {}), [], 'an empty query finds nothing');
  assert.equal(Find.pattern('', {}), null);
});

test('alternatives and ghosted text are left out unless asked for', function () {
  var text = 'A {cat || >dog} and a {~~cat~~} and a cat';
  assert.deepEqual(Find.findInText(text, 'cat', {}).map(function (m) { return m.where; }), ['text']);
  assert.deepEqual(Find.findInText(text, 'cat', { alternatives: true }).map(function (m) { return m.where; }), ['alternative', 'text']);
  assert.deepEqual(Find.findInText(text, 'cat', { alternatives: true, ghosts: true }).map(function (m) { return m.where; }), ['alternative', 'ghost', 'text']);
  assert.deepEqual(spans(text, Find.findInText(text, 'dog', {})), ['dog'], 'the take that shows is always searched');
});

test('across the draft: other paragraph takes, ghosted paragraphs and rules', function () {
  var blocks = [
    block('a', ['The harbour at dawn.']),
    block('b', ['A first harbour take', 'A second harbour take'], { activeVariant: 1 }),
    block('c', ['A ghosted harbour'], { ghosted: true }),
    block('d', ['---'], { type: 'hr' })
  ];
  var plain = Find.find(blocks, 'harbour', {});
  assert.deepEqual(plain.map(function (m) { return [m.blockId, m.variant, m.where]; }), [['a', 0, 'text'], ['b', 1, 'text']]);
  assert.equal(plain[0].blockIndex, 0);
  var all = Find.find(blocks, 'harbour', { alternatives: true, ghosts: true });
  assert.deepEqual(all.map(function (m) { return [m.blockId, m.variant, m.where]; }), [
    ['a', 0, 'text'], ['b', 0, 'alternative'], ['b', 1, 'text'], ['c', 0, 'ghost']
  ]);
  assert.deepEqual(Find.find(blocks, '-', {}), [], 'rules are not text');
  assert.deepEqual(Find.find(null, 'x', {}), []);
});

test('replacing changes only the matched words, and leaves the blocks it was given alone', function () {
  var blocks = [block('a', ['one {cat || >cat} cat']), block('b', ['cat'])];
  var matches = Find.find(blocks, 'cat', { alternatives: true });
  assert.equal(matches.length, 4);
  var one = Find.replace(blocks, [matches[0]], 'dog');
  assert.equal(one[0].variants[0], 'one {dog || >cat} cat');
  assert.equal(one[1], blocks[1], 'untouched blocks are kept as they were');
  var all = Find.replace(blocks, matches, 'lion');
  assert.equal(all[0].variants[0], 'one {lion || >lion} lion');
  assert.equal(all[1].variants[0], 'lion');
  assert.equal(blocks[0].variants[0], 'one {cat || >cat} cat', 'the original is unchanged');
});

test('after a replace the next match is the first one past the new words, wrapping round', function () {
  var blocks = [block('a', ['cat cat']), block('b', ['cat'])];
  var before = Find.find(blocks, 'cat', {});
  var after = Find.find(Find.replace(blocks, [before[0]], 'cat-cat'), 'cat', {});
  assert.equal(Find.indexAfter(after, before[0], 'cat-cat'.length), 2, 'the words just put in are skipped');
  var last = Find.find(blocks, 'cat', {})[2];
  var wrapped = Find.find(Find.replace(blocks, [last], 'dog'), 'cat', {});
  assert.equal(Find.indexAfter(wrapped, last, 3), 0, 'past the last match it wraps to the first');
  assert.equal(Find.indexAfter([], last, 3), -1);
});

test('next and previous wrap, and the count says where the match is', function () {
  assert.equal(Find.step(0, 1, 3), 1);
  assert.equal(Find.step(2, 1, 3), 0);
  assert.equal(Find.step(0, -1, 3), 2);
  assert.equal(Find.step(-1, 1, 0), -1);
  var m = [{ where: 'text' }, { where: 'alternative' }, { where: 'ghost' }];
  assert.equal(Find.countLabel('', m, 0), '');
  assert.equal(Find.countLabel('x', [], -1), 'No matches');
  assert.equal(Find.countLabel('x', m, 0), '1 of 3');
  assert.equal(Find.countLabel('x', m, 1), '2 of 3 · in a take');
  assert.equal(Find.countLabel('x', m, 2), '3 of 3 · ghosted');
});

// Slice 6b: the match itself on the page.

test('image references and equations are left out of what is searched, so Replace all cannot break them', function () {
  var text = 'See ![the harbour](wo-img://harbour1) and $harbour^2$ and $$harbour$$ by the harbour.';
  assert.deepEqual(spans(text, Find.findInText(text, 'harbour', {})), ['harbour']);
  assert.equal(Find.findInText(text, 'harbour', {})[0].start, text.lastIndexOf('harbour'));
  var blocks = [block('a', [text])];
  var out = Find.replace(blocks, Find.find(blocks, 'harbour', {}), 'quay');
  assert.equal(out[0].variants[0], 'See ![the harbour](wo-img://harbour1) and $harbour^2$ and $$harbour$$ by the quay.');
  assert.deepEqual(Find.findInText('{a ![x](wo-img://x) || >b $x$ x}', 'x', { alternatives: true }).length, 1, 'inside alternatives too');
});

test('the inline runs are the ones the editor renders', function () {
  var Core = require('../src/core.js');
  assert.equal(Find.INLINE_RUNS, Core.createInlineRunRegex().source);
});

test('a match in the words that show has a place on the page: its run and where it sits in the shown words', function () {
  function place(text, query) {
    return Find.findInText(text, query, { alternatives: true, ghosts: true }).map(function (m) { return Find.pagePlace(text, m); });
  }
  assert.deepEqual(place('The **old** boat', 'old'), [{ markup: 0, inMarkup: false, start: 4, end: 7 }], 'bold marks do not show');
  assert.deepEqual(place('A $x$ and *the* boat', 'boat'), [{ markup: 0, inMarkup: false, start: 11, end: 15 }], 'nor do equations or italic marks');
  var line = 'The boats came {in late || >home} to the harbour.';
  assert.deepEqual(place(line, 'home'), [{ markup: 0, inMarkup: true, start: 0, end: 4 }], 'the shown take of the first alternative');
  assert.deepEqual(place(line, 'harbour'), [{ markup: 1, inMarkup: false, start: 8, end: 15 }], 'the run after it');
  assert.deepEqual(place(line, 'late'), [null], 'another take has no place');
  assert.deepEqual(place('A {~~ghost~~} and a {x || >y **ghost**} ghost', 'ghost'), [
    null,
    { markup: 1, inMarkup: true, start: 2, end: 7 },
    { markup: 2, inMarkup: false, start: 1, end: 6 }
  ], 'ghosted words have none; marks inside a take do not show');
});

test('notes are not searched and show no words in the run; a new thought shows its words (writing help 14)', function () {
  function place(text, query) {
    return Find.findInText(text, query, {}).map(function (m) { return Find.pagePlace(text, m); });
  }
  assert.deepEqual(Find.findInText('A boat^[the boat] and [boat]{.marginnote}.', 'boat', {}).length, 1);
  assert.deepEqual(place('A note^[x y z] then the boat', 'boat'), [{ markup: 0, inMarkup: false, start: 16, end: 20 }]);
  assert.deepEqual(place('[In the]{.newthought} boat', 'boat'), [{ markup: 0, inMarkup: false, start: 7, end: 11 }]);
  assert.deepEqual(place('[In the]{.newthought} boat', 'the'), [{ markup: 0, inMarkup: false, start: 3, end: 6 }]);
});

test('after the page changes, the current match is kept: the nearest in its paragraph, else the next', function () {
  var blocks = [
    { id: 'a', type: 'p', activeVariant: 0, variants: ['cat and cat'] },
    { id: 'b', type: 'p', activeVariant: 0, variants: ['a cat sat'] },
    { id: 'c', type: 'p', activeVariant: 0, variants: ['cat'] }
  ];
  var before = Find.find(blocks, 'cat', {});
  var current = before[2];
  assert.equal(current.blockId, 'b');
  blocks[0].variants[0] = 'cat and cat and cat';
  blocks[1].variants[0] = 'a big cat sat';
  var after = Find.find(blocks, 'cat', {});
  assert.equal(Find.keep(after, current), 3, 'the same words in the same paragraph, moved along');
  blocks[1].variants[0] = 'a dog sat';
  assert.equal(Find.keep(Find.find(blocks, 'cat', {}), current), 3, 'gone from its paragraph: the next one');
  blocks[2].variants[0] = 'dog';
  assert.equal(Find.keep(Find.find(blocks, 'cat', {}), current), 0, 'none after it: wraps to the first');
  assert.equal(Find.keep([], current), -1, 'none left');
  assert.equal(Find.keep(after, null), 0, 'no current match: the first');
});

// Slice M1: a link's words are searched and shown; its address is never searched or replaced.
test('a link\'s words are found and replaced, its address never', function () {
  var text = 'See [the harbour](https://harbour.example/harbour) by the harbour.';
  var found = Find.findInText(text, 'harbour', {});
  assert.equal(found.length, 2);
  assert.equal(found[0].start, text.indexOf('harbour'));
  var blocks = [block('a', [text])];
  var out = Find.replace(blocks, Find.find(blocks, 'harbour', {}), 'quay');
  assert.equal(out[0].variants[0], 'See [the quay](https://harbour.example/harbour) by the quay.');
  assert.deepEqual(Find.pagePlace(text, found[1]), { markup: 0, inMarkup: false, start: 23, end: 30 }, 'shown words leave out the [ and the address');
  assert.deepEqual(Find.findInText('[a margin]{.marginnote} margin', 'margin', {}).length, 1, 'a margin note is still not searched');
});

test('slice M3: page places in nested bold and italic, escapes, <address> links and long code fences', function () {
  function place(text, query) {
    return Find.findInText(text, query, {}).map(function (m) { var p = Find.pagePlace(text, m); return [p.start, p.end]; });
  }
  assert.deepEqual(place('**bold and *italic* inside**', 'inside'), [[16, 22]], 'shown: bold and italic inside');
  assert.deepEqual(place('*it __bold__ it* end', 'end'), [[11, 14]]);
  assert.deepEqual(place('**very **bold** phrase** here', 'here'), [[17, 21]], 'a line the old way still places as before');
  assert.deepEqual(place('Say \\*not\\* here', 'here'), [[10, 14]], 'shown: Say *not* here');
  assert.deepEqual(place('See <https://e.com> now', 'now'), [[18, 21]], 'shown: See https://e.com now');
  assert.deepEqual(place('``a ` b`` and x', 'x'), [[10, 11]], 'shown: a ` b and x');
  assert.deepEqual(place('A **b** ~~gone~~ c', 'c'), [[9, 10]], 'shown: A b gone c');
  assert.deepEqual(place('A $x$ **b** c', 'c'), [[5, 6]], 'an equation shows no words');
});
