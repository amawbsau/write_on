'use strict';

// An Overflow card that holds a whole paragraph (stream #188, sweep-whole; ADR 0075): what sweeping
// writes, Use gives back, whatever the block, and after the working .md too; and no card that was
// already there looks or behaves differently.
var test = require('node:test');
var assert = require('node:assert/strict');

var Core = require('../src/core.js');
var Cards = require('../src/overflow-cards.js');

function block(type, takes, more) {
  return Object.assign(Core.createBlock(type, takes), more || {});
}

/** What a block is, less its id. */
function facts(b) {
  var f = Object.assign({}, b);
  delete f.id;
  return f;
}

function sameBlocks(got, want, message) {
  assert.deepEqual(got.map(facts), want.map(facts), message);
}

/** The cards of a draft after it is saved and opened again. */
function reopened(cards) {
  var doc = Core.createDocument({ blocks: [block('p', ['Words.'])], overflow: cards.map(function (text) { return { id: 'c', text: text }; }) });
  return Core.parseWorkingMarkdown(Core.serializeWorkingMarkdown(doc)).overflow.map(function (c) { return c.text; });
}

/** Swept, and used at once or after Save and Open, beside other cards or alone, the blocks are the same. */
function keeps(blocks) {
  var card = Cards.write(blocks);
  sameBlocks(Cards.read(card), blocks, card);
  assert.deepEqual(reopened([card]), [card]);
  assert.deepEqual(reopened(['```\nleft open', card, 'Last.']), ['```\nleft open', card, 'Last.']);
  assert.equal(Cards.edited(card, Cards.editable(card)), card, 'Edit left as it was changes nothing');
  return card;
}

var MARK = '<!-- kept whole -->\n';

test('a paragraph with other takes is kept whole: its takes, and the one showing', function () {
  var card = keeps([block('p', ['One way.', 'Another way.', 'A third.'], { activeVariant: 1 })]);
  assert.equal(card, MARK + ':::alt [2]\nOne way.\n---\nAnother way.\n---\nA third.\n:::');
  assert.equal(Cards.shown(card), 'Another way.');
  assert.equal(Cards.more(card), 'With 2 other takes');
});

test('its words\' takes, their names and its ghosted text go too', function () {
  var card = keeps([block('p', ['The {old || >new} {#boat:hull || keel}{~~ of wood~~} **held**.^[A note]'])]);
  assert.equal(Cards.shown(card), 'The new hull **held**.^[A note]');
  assert.equal(Cards.more(card), 'With 2 other takes and ghosted text');
  assert.equal(Cards.more(Cards.write([block('p', ['a', 'b'])])), 'With 1 other take');
});

test('a ghosted paragraph comes back ghosted; words that are all ghosted are shown', function () {
  var card = keeps([block('p', ['Faded.'], { ghosted: true })]);
  assert.equal(Cards.shown(card), 'Faded.');
  assert.equal(Cards.more(card), 'With ghosted text');
  assert.equal(Cards.shown(keeps([block('p', ['{~~All faded~~}'])])), 'All faded');
  assert.equal(Cards.shown(keeps([block('p', ['', 'Only here.'])])), 'Only here.', 'and a take that has words, when the one showing has none');
});

test('every kind of block comes back as it was', function () {
  var kinds = ['p', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'quote', 'ul', 'ol', 'code'];
  kinds.forEach(function (type) {
    [['a'], ['a', 'b'], ['a {b || >c} {~~d~~}'], ['a\\\nb']].forEach(function (takes) {
      [{}, { ghosted: true }, { fullwidth: true }, { ghosted: true, fullwidth: true, activeVariant: takes.length - 1 }].forEach(function (more) {
        keeps([block(type, takes, more)]);
      });
    });
  });
  keeps([block('hr', ['---'])]);
  keeps([block('table', ['| a | b |\n|---|--:|\n| {c || >d} | {~~e~~} |'])]);
  keeps([block('code', ['{a || b}\n\n  x  y ,'], { lang: 'js' })]);
  keeps([block('ul', ['deep'], { indent: 2 })]);
  keeps([block('ol', ['third'], { start: 3, indent: 1 })]);
});

test('a paragraph with nothing more to it is the plain card it always was', function () {
  assert.equal(keeps([block('p', ['Just **words**.'])]), 'Just **words**.');
  assert.equal(keeps([block('h2', ['A heading'])]), '## A heading');
  assert.equal(keeps([block('ul', ['An item'])]), '- An item');
  assert.equal(keeps([block('code', ['x']) ]), '```\nx\n```');
  assert.equal(Cards.write([block('p', ['  ']), block('p', [''])]), '', 'no words, no card');
});

test('several paragraphs are one card and come back as several', function () {
  var card = keeps([block('h2', ['On boats']), block('p', ['One.', 'Two.']), block('ul', ['a']), block('ul', ['b'], { indent: 1 }), block('p', ['Faded.'], { ghosted: true })]);
  assert.equal(Cards.shown(card), '## On boats\n\nOne.\n\n- a\n    - b\n\nFaded.');
  assert.equal(Cards.more(card), 'With 1 other take and ghosted text');
  sameBlocks(Cards.read(Cards.write([block('p', ['One.']), block('p', ['']), block('p', ['Two.'])])), [block('p', ['One.']), block('p', ['Two.'])], 'an empty one is left behind');
});

test('what the working .md can\'t give back exactly is kept in the mark', function () {
  ['1986. A good year.', '> said', '# not a heading', ':::', '<!-- overflow -->', 'A <!-- card --> here {a || b}', 'a\nb', 'one\\\n::: two', 'a\u2028b --> c {x || y}'].forEach(function (words) {
    var card = keeps([block('p', [words, 'other'])]);
    assert.equal(Cards.shown(card), Core.resolveInlineClean(words, { keepNotes: true }));
    keeps([block('p', [words])]);
  });
  keeps([block('p', ['a', '> b', '- c'])]);
  keeps([block('code', ['a\n\n<!-- overflow -->\n\nb', 'c'], { lang: 'html' })]);
  assert.equal(Cards.write([block('p', ['1986. A good year.'])]), '<!-- kept whole [{"type":"p","variants":["1986. A good year."]}] -->');
});

test('a picture in a take that isn\'t showing is written with the draft', function () {
  var doc = Core.createDocument({
    blocks: [block('p', ['Words.'])],
    overflow: [{ id: 'c', text: Cards.write([block('p', ['Showing.', '![a](wo-img://pic)', '> ![b](wo-img://two)'])]) }],
    meta: { images: { pic: { id: 'pic', dataUri: 'data:,a' }, two: { id: 'two', dataUri: 'data:,b' } } }
  });
  assert.deepEqual(Object.keys(Core.parseWorkingMarkdown(Core.serializeWorkingMarkdown(doc)).meta.images), ['pic', 'two']);
});

test('Edit shows a whole card as the working .md writes it, and keeps what was changed', function () {
  var card = Cards.write([block('p', ['One.', 'Two {~~words~~}.'], { activeVariant: 1 })]);
  assert.equal(Cards.editable(card), ':::alt [2]\nOne.\n---\nTwo {~~words~~}.\n:::');
  sameBlocks(Cards.read(Cards.edited(card, ':::alt [2]\nOne.\n---\nTwo more {~~words~~}.\n:::')), [block('p', ['One.', 'Two more {~~words~~}.'], { activeVariant: 1 })]);
  assert.equal(Cards.edited(card, 'Only this.'), 'Only this.', 'nothing more to it: a plain card');
  assert.equal(Cards.edited(card, ':::alt\n:::'), card, 'no words left: as it was');
  assert.equal(Cards.edited('A {b || c}', ':::alt\nx\n---\ny\n:::'), ':::alt\nx\n---\ny\n:::', 'a plain card stays plain, whatever is typed in it');
});

test('a mark changed by hand into something else is plain words, all of them', function () {
  [
    MARK + ':::alt\na\n---\nb', MARK + ':::alt\n\n:::', MARK, '<!-- kept whole -->', ' ' + MARK + 'a',
    '<!-- kept whole [{] -->', '<!-- kept whole [] -->', '<!-- kept whole [null] -->', '<!-- kept whole [{"type":"p"}] -->',
    '<!-- kept whole [{"type":"p","variants":[]}] -->', '<!-- kept whole [{"type":"script","variants":["a","b"]}] -->',
    '<!-- kept whole [{"type":"p","variants":["a","b"]}] -->', '<!-- kept whole [{"type":"p","variants":["1. a"],"more":1}] -->'
  ].forEach(usedAsBefore);
});

test('part of a paragraph is a paragraph, and part of a code block code', function () {
  sameBlocks([Cards.part(block('h2', ['a b c']), ' b {c || d} ')], [block('p', ['b {c || d}'])]);
  sameBlocks([Cards.part(block('code', ['a\n b\nc'], { lang: 'js' }), ' b\n')], [block('code', [' b'], { lang: 'js' })]);
  sameBlocks([Cards.part(block('code', ['a']), 'a')], [block('code', ['a'])]);
});

/* Cards that were there before ---------------------------------------------------------- */

/** What the app did with any card's text before sweep-whole. */
function usedAsBefore(text) {
  var words = Core.stripBlockPrefix(text);
  sameBlocks(Cards.read(text), [block(words.type, [words.text])], text);
  assert.equal(Cards.shown(text), text);
  assert.equal(Cards.more(text), '');
  assert.equal(Cards.editable(text), text);
  assert.equal(Cards.edited(text, 'x ' + text), 'x ' + text);
}

test('a card that only looks like a whole paragraph is shown and used as before', function () {
  ['One.\n\nTwo.', 'a | b', '| a |\n|---|', '{a || >b} {~~c~~}', ':::alt [2]\na\n---\nb\n:::', ':::ghost\na\n:::', '::: {.fullwidth}\na\n:::', '## A\n\nb', '```js\na\n```', '- a\n- b', '<!-- a comment -->\nb'].forEach(usedAsBefore);
});

/* Made-up cards and drafts, the same ones every run --------------------------------------- */

function random(seed) {
  var s = seed;
  return function (list) {
    s = (s * 1103515245 + 12345) % 2147483648;
    return list[Math.floor((s / 2147483648) * list.length)];
  };
}

function someOf(pick, counts, make) {
  return Array.from({ length: pick(counts) }, make);
}

test('made-up cards from before are shown and used as before', function () {
  var pick = random(75);
  var lines = ['', '', 'words', '{a || >b}', '{~~c~~}', '|', '| a | b |', '|---|---|', '{', '}', ':::', ':::alt [2]', ':::ghost', '---', '# h', '#', '> q', '- a', '    - b', '3. c', '```', '```js', '<!-- card -->', '<!-- kept -->', '||'];
  for (var n = 0; n < 4000; n += 1) {
    var text = someOf(pick, [1, 2, 3, 5, 8], function () { return pick(lines); }).join(pick(['\n', '\n', ' '])).trim();
    if (text) usedAsBefore(text);
  }
});

test('made-up paragraphs swept, saved, opened and used are the same paragraphs', function () {
  var pick = random(325);
  var words = ['some words', 'a  b', '{one || >two}', '{#k:x || y || >z}', '{~~gone~~}', '**bold {c || d}**', '^[note]', '$x^2$', '`{e || f}`', '|', '{', '}', '||', ':::', '---', '> q', '# h', '- i', '2. j', '\\\n', '\n', '```', '<!-- card -->', '<!-- overflow -->', '<!-- kept whole -->', '-->', '[@key]', '[^1]: def', '![p](wo-img://pic)'];
  var types = ['p', 'p', 'p', 'h1', 'h3', 'quote', 'ul', 'ol', 'code', 'table', 'hr'];
  var marked = 0;
  function madeUp() {
    var type = pick(types);
    if (type === 'hr') return block('hr', ['---'], { ghosted: pick([false, true]) });
    var takes = someOf(pick, [1, 1, 2, 3], function () {
      var text = someOf(pick, [1, 2, 4], function () { return pick(words); }).join(' ').trim();
      return type === 'table' ? '| a | b |\n|---|---|\n| ' + pick(['c', '{d || >e}', '{~~f~~}']) + ' | g |' : text;
    });
    var more = { ghosted: pick([false, false, true]), activeVariant: pick(takes.map(function (_, i) { return i; })) };
    if (pick([0, 0, 1])) more.fullwidth = true;
    if (/^[uo]l$/.test(type) && pick([0, 1])) more.indent = pick([1, 2]);
    if (type === 'ol' && pick([0, 1])) more.start = pick([0, 4, 1986]);
    if (type === 'code' && pick([0, 1])) more.lang = 'js';
    return block(type, takes, more);
  }
  for (var n = 0; n < 4000; n += 1) {
    var blocks = someOf(pick, [1, 1, 1, 2, 3], madeUp).filter(function (b) { return Cards.write([b]); });
    if (!blocks.length) continue;
    var card = keeps(blocks);
    if (card.indexOf(MARK) === 0) marked += 1;
    else if (card.indexOf('<!-- kept whole [') !== 0) assert.equal(Cards.shown(card), card);
  }
  assert.ok(marked > 500, 'the working .md\'s own way is written wherever it reads back: ' + marked);
});

test('a paragraph that ends in a space is still known for a whole one', function () {
  var card = Cards.write([block('p', ['One {a || >b} ']), block('p', ['Two {~~c~~} d ', 'Other '], { activeVariant: 0 })]);
  sameBlocks(Cards.read(card), [block('p', ['One {a || >b}']), block('p', ['Two {~~c~~} d', 'Other'])]);
  assert.equal(Cards.shown(card), 'One b\n\nTwo d');
});

test('words whose take showing is empty have a card that holds the others', function () {
  var card = Cards.write([Cards.part(block('p', ['x']), '{ || the gulls}')]);
  sameBlocks(Cards.read(card), [block('p', ['{ || the gulls}'])]);
  assert.equal(Cards.write([block('p', ['{ || }'])]), '');
});

test('a line break at the end of the words cut out goes, not only its line\'s end', function () {
  function cut(md) { return Cards.part(block('p', ['x']), md).variants; }
  assert.deepEqual([cut(' two\\\n'), cut('two\\\n \\\n'), cut('two\\\nthree'), cut('two \\\\')], [['two'], ['two'], ['two\\\nthree'], ['two \\\\']]);
});
