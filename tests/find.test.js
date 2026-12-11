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
  assert.equal(Find.countLabel('x', m, 1), '2 of 3 · in an alternative');
  assert.equal(Find.countLabel('x', m, 2), '3 of 3 · ghosted');
});
