'use strict';

// Writing help, item 9 (issue #22): the check before export or publish. It lists what is still
// open in the draft, each with its paragraph: open takes and alternatives, ghosted words, TK, TODO
// and XXX markers, empty headings and likely slips. It lists and asks; it never changes the draft.
var test = require('node:test');
var assert = require('node:assert/strict');
var Preflight = require('../src/preflight.js');
var Core = require('../src/core.js');
var Slips = require('../src/slips.js');

function block(id, type, variants, extra) {
  return Object.assign({ id: id, type: type, variants: variants, activeVariant: 0 }, extra || {});
}

/** What the app passes: the blocks, the inline parser, the clean paragraphs and the slips. */
function check(blocks) {
  var doc = { blocks: blocks };
  var clean = Core.resolveCleanBlocks(doc).filter(function (b) { return b.type !== 'hr'; }).map(function (b) {
    return { id: b.id, text: Core.stripMarkdownFormatting(b.text) };
  });
  return Preflight.find({ blocks: blocks, tokens: Core.parseInlineTokens, clean: clean, slips: Slips.slips(clean) });
}

function described(blocks) {
  var ids = blocks.map(function (b) { return b.id; });
  return check(blocks).map(function (item) { return Preflight.describe(item, ids); });
}

test('a settled draft has nothing open', function () {
  assert.deepEqual(check([
    block('b1', 'h1', ['A title']),
    block('b2', 'p', ['A plain paragraph that is done.']),
    block('b3', 'hr', ['---'])
  ]), []);
});

test('a paragraph with more than one take is open, with how many takes', function () {
  var blocks = [block('b1', 'p', ['First.']), block('b2', 'p', ['One take.', 'Two takes.', 'Three takes.'])];
  assert.deepEqual(check(blocks), [{ kind: 'takes', blockId: 'b2', count: 3 }]);
  assert.deepEqual(described(blocks), ['¶ 2: 3 takes still open']);
});

test('a word\'s takes (inline alternatives) are counted per paragraph, and called takes (DR4)', function () {
  var blocks = [block('b1', 'p', ['A {quick || >fast} and {big || large} plan.'])];
  assert.deepEqual(check(blocks), [{ kind: 'alts', blockId: 'b1', count: 2 }]);
  assert.deepEqual(described(blocks), ['¶ 1: 2 takes still open']);
  assert.deepEqual(described([block('b1', 'p', ['A {quick || fast} plan.'])]), ['¶ 1: 1 take still open']);
});

test('a ghosted paragraph and ghosted words are listed: they will be left out', function () {
  var blocks = [
    block('b1', 'p', ['Gone {alpha || beta}.', 'Other take.'], { ghosted: true }),
    block('b2', 'p', ['Kept {~~this bit~~} and {~~that~~} too.'])
  ];
  assert.deepEqual(check(blocks), [
    { kind: 'ghosted', blockId: 'b1' },
    { kind: 'ghosts', blockId: 'b2', count: 2 }
  ]);
  assert.deepEqual(described(blocks), [
    '¶ 1: a ghosted paragraph, left out',
    '¶ 2: 2 ghosted passages, left out'
  ]);
  assert.deepEqual(described([block('b1', 'p', ['Kept {~~this~~}.'])]), ['¶ 1: 1 ghosted passage, left out']);
});

test('TK, TODO and XXX markers are found as words, in capitals, with their count', function () {
  var blocks = [
    block('b1', 'p', ['The date is TK and TK again. TODO: check.']),
    block('b2', 'p', ['XXX fix this. Tokens, todo and tkinter are words.'])
  ];
  assert.deepEqual(check(blocks), [
    { kind: 'marker', blockId: 'b1', words: 'TK', count: 2 },
    { kind: 'marker', blockId: 'b1', words: 'TODO', count: 1 },
    { kind: 'marker', blockId: 'b2', words: 'XXX', count: 1 }
  ]);
  assert.deepEqual(described(blocks), [
    '¶ 1: “TK” still in the text, 2 times',
    '¶ 1: “TODO” still in the text',
    '¶ 2: “XXX” still in the text'
  ]);
});

test('a marker in a ghosted passage is not listed: it will not go out', function () {
  assert.deepEqual(check([block('b1', 'p', ['Done {~~TK~~} now.'])]), [{ kind: 'ghosts', blockId: 'b1', count: 1 }]);
});

test('an empty heading is open; an empty paragraph is not, and a ghosted one is listed as ghosted', function () {
  var blocks = [
    block('b1', 'h2', ['']),
    block('b2', 'h3', ['  **  **  ']),
    block('b3', 'p', ['']),
    block('b4', 'h2', [''], { ghosted: true })
  ];
  assert.deepEqual(check(blocks), [
    { kind: 'heading', blockId: 'b1' },
    { kind: 'heading', blockId: 'b2' },
    { kind: 'ghosted', blockId: 'b4' }
  ]);
  assert.deepEqual(described(blocks).slice(0, 1), ['¶ 1: an empty heading']);
});

test('likely slips are listed with their question, in the paragraph they are in', function () {
  var blocks = [block('b1', 'p', ['Fine.']), block('b2', 'p', ['We could of gone.'])];
  var items = check(blocks);
  assert.deepEqual(items.map(function (i) { return i.kind + ' ' + i.blockId + ' ' + i.words; }), ['slip b2 could of']);
  assert.deepEqual(described(blocks), ['¶ 2: “could of”: did you mean “could have”?']);
});

test('items come in the page’s order, each paragraph’s together', function () {
  var blocks = [
    block('b1', 'p', ['We could of {gone || left}. TK', 'Second take.']),
    block('b2', 'h2', ['']),
    block('b3', 'p', ['Its a {~~very~~} good day.'])
  ];
  assert.deepEqual(check(blocks).map(function (i) { return i.blockId + ':' + i.kind; }), [
    'b1:takes', 'b1:alts', 'b1:marker', 'b1:slip', 'b2:heading', 'b3:ghosts', 'b3:slip'
  ]);
});

test('the active take is the one read: an open alternative in another take is not counted twice', function () {
  var blocks = [block('b1', 'p', ['Plain first.', 'With {a || b} second.'], { activeVariant: 0 })];
  assert.deepEqual(check(blocks), [{ kind: 'takes', blockId: 'b1', count: 2 }]);
  blocks[0].activeVariant = 1;
  assert.deepEqual(check(blocks), [{ kind: 'takes', blockId: 'b1', count: 2 }, { kind: 'alts', blockId: 'b1', count: 1 }]);
});

test('it copes with nothing: no options, no blocks, a block without variants', function () {
  assert.deepEqual(Preflight.find(), []);
  assert.deepEqual(Preflight.find({ blocks: [{ id: 'x', type: 'p' }] }), []);
  assert.deepEqual(Preflight.find({ blocks: [{ id: 'x', type: 'h1' }], tokens: Core.parseInlineTokens }), [{ kind: 'heading', blockId: 'x' }]);
});

test('a paragraph the page does not know is described without a number', function () {
  assert.equal(Preflight.describe({ kind: 'heading', blockId: 'gone' }, ['b1']), 'An empty heading');
  assert.equal(Preflight.describe({ kind: 'takes', blockId: 'gone', count: 2 }), '2 takes still open');
});

test('the summary counts what is open, or says nothing is', function () {
  assert.equal(Preflight.summary([]), 'Nothing is still open in this draft.');
  assert.equal(Preflight.summary([{ kind: 'heading', blockId: 'b1' }]), '1 thing is still open in this draft.');
  assert.equal(Preflight.summary([{ kind: 'heading', blockId: 'b1' }, { kind: 'ghosted', blockId: 'b2' }]),
    '2 things are still open in this draft.');
});

// DR5: Publish Studio's one line above Send, short enough for a phone.
test('the line above Send counts what is open in a few words, or says nothing', function () {
  assert.equal(Preflight.line([]), '');
  assert.equal(Preflight.line([{ kind: 'heading', blockId: 'b1' }]), '1 thing still open');
  assert.equal(Preflight.line([{ kind: 'heading', blockId: 'b1' }, { kind: 'ghosted', blockId: 'b2' }]), '2 things still open');
});

test('an empty side or margin note is listed before export (writing help 14)', function () {
  var items = described([
    block('a', 'p', ['Words^[] and more[ ]{.marginnote} and a kept^[note].'])
  ]);
  assert.deepEqual(items, ['¶ 1: 2 empty notes']);
  assert.deepEqual(described([block('a', 'p', ['One^[].'])]), ['¶ 1: an empty note']);
});

// DR4 (issue #21): ¶ numbers count text paragraphs and list items only, not the title, headings,
// rules or code; the Lab and the preflight both number with Preflight.numbered.
test('¶ numbers count text paragraphs and list items, not the title, headings, rules or code', function () {
  var blocks = [
    block('t', 'h1', ['A title']),
    block('a', 'p', ['One.']),
    block('h', 'h2', ['A heading']),
    block('b', 'quote', ['Two.']),
    block('r', 'hr', ['---']),
    block('c', 'code', ['x = 1']),
    block('l1', 'ul', ['Three.']),
    block('l2', 'ol', ['Four.']),
    block('e', 'p', ['Five, {older || >earlier}.']),
    { id: 'u', variants: ['Six, untyped.'], activeVariant: 0 }
  ];
  assert.deepEqual(Preflight.numbered(blocks), ['a', 'b', 'l1', 'l2', 'e', 'u']);
  var ids = Preflight.numbered(blocks);
  assert.deepEqual(check(blocks).map(function (item) { return Preflight.describe(item, ids); }), ['¶ 5: 1 take still open']);
  assert.equal(Preflight.describe({ kind: 'heading', blockId: 'h' }, ids), 'An empty heading', 'a heading has no ¶ number');
});
