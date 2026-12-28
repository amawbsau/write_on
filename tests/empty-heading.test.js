'use strict';

// A heading whose words are all taken away (stream #188, empty-heading) is still that heading when
// its .md is read back, at every level; a paragraph that says only ## is still that paragraph; and
// a list item or a quotation with an empty take is still what it was.
var test = require('node:test');
var assert = require('node:assert/strict');
var Core = require('../src/core.js');
var Cards = require('../src/overflow-cards.js');
var Outline = require('../src/outline.js');
var SourceText = require('../src/source-text.js');

var LEVELS = [1, 2, 3, 4, 5, 6];
var MARKS = LEVELS.map(function (n) { return '#'.repeat(n); });

function block(type, takes, more) {
  return Object.assign(Core.createBlock(type, [].concat(takes)), more);
}

function shape(b) {
  return [b.type, b.variants, b.activeVariant, b.ghosted, Boolean(b.fullwidth)];
}

function draft(blocks, title) {
  return Core.createDocument({ title: title, blocks: blocks });
}

/** As editors that trim each line leave a file. */
function trimmedLines(md) {
  return md.replace(/[ \t]+$/gm, '');
}

/** The blocks are the same read back from a piece of a .md and from a whole one, its lines trimmed or not. */
function comeBack(blocks, title) {
  var want = blocks.map(shape);
  var piece = Core.writeBlocks(blocks);
  var whole = Core.serializeWorkingMarkdown(draft(blocks, title));
  [piece, trimmedLines(piece)].forEach(function (md) {
    assert.deepEqual(Core.readBlocks(md).map(shape), want, JSON.stringify(md));
  });
  [whole, trimmedLines(whole), whole.replace(/\n/g, '\r\n')].forEach(function (md) {
    var read = Core.parseWorkingMarkdown(md);
    assert.deepEqual(read.blocks.map(shape), want, JSON.stringify(md));
    if (title) assert.equal(read.title, title);
  });
}

test('an emptied heading of any level is that heading when it is read back: alone, first, last, between and two in a row', function () {
  var words = function (text) { return block('p', text); };
  LEVELS.forEach(function (n) {
    var empty = function (more) { return block('h' + n, '', more); };
    comeBack([empty()]);
    comeBack([empty(), words('after')]);
    comeBack([words('before'), empty()]);
    comeBack([words('before'), empty(), words('after')]);
    comeBack([words('before'), empty(), empty(), words('after')]);
    comeBack([block('ul', 'item'), empty(), block('quote', 'said'), empty(), block('hr', '---')]);
    comeBack([empty(), words('after')], 'A title of its own');
  });
  comeBack(LEVELS.map(function (n) { return block('h' + n, ''); }), 'Every level');
});

test('an emptied heading comes back ghosted, in full width, and with its takes', function () {
  LEVELS.forEach(function (n) {
    var type = 'h' + n;
    comeBack([block(type, '', { ghosted: true }), block('p', 'after')]);
    comeBack([block(type, '', { fullwidth: true }), block('p', 'wide', { fullwidth: true })]);
    [['', 'two'], ['one', ''], ['one', '', 'three'], ['', '']].forEach(function (takes) {
      takes.forEach(function (_, at) {
        comeBack([block('p', 'before'), block(type, takes, { activeVariant: at }), block('p', 'after')], 'With takes');
        comeBack([block(type, takes, { activeVariant: at, ghosted: true })]);
      });
    });
  });
});

test('a paragraph that says only # to ###### is still that paragraph, a take of one too', function () {
  MARKS.forEach(function (marks) {
    comeBack([block('p', marks)]);
    comeBack([block('p', 'before'), block('p', marks, { ghosted: true }), block('h2', ''), block('p', marks, { fullwidth: true })]);
    [[marks, 'two'], ['one', marks], [marks, marks], [marks, marks + '#######']].forEach(function (takes) {
      comeBack([block('p', takes, { activeVariant: 1 })]);
    });
  });
  assert.equal(Core.writeBlocks([block('p', '##')]), '\\##', 'as Markdown says a sign is only a sign');
  assert.equal(Core.writeBlocks([block('p', '#######')]), '#######', 'seven are no heading');
});

test('## after a line break, in a quote, a list or code is the writer\'s, as it was', function () {
  comeBack([block('p', 'one\\\n##')]);
  comeBack([block('p', '##\\\ntwo')]);
  comeBack([block('quote', '##'), block('ul', '##'), block('ol', '##'), block('code', '##')]);
  assert.deepEqual(Core.readBlocks('one\n##\ntwo').map(shape), [block('p', 'one ## two')].map(shape));
  assert.deepEqual(Core.readBlocks('\\## and more').map(shape), [block('p', '\\## and more')].map(shape));
});

test('files saved before: ## alone is an emptied heading, and among takes that are no headings it is words', function () {
  assert.deepEqual(Core.readBlocks('one\n\n##\n\ntwo').map(shape), [block('p', 'one'), block('h2', ''), block('p', 'two')].map(shape));
  assert.deepEqual(Core.readBlocks(':::alt\n##\n---\nwords\n:::').map(shape), [block('p', ['##', 'words'])].map(shape));
  assert.deepEqual(Core.readBlocks(':::alt [2]\nwords\n---\n##\n:::').map(shape), [block('p', ['words', '##'], { activeVariant: 1 })].map(shape));
});

test('text for comparing has a paragraph of ## as older apps wrote it, so a stored draft isn\'t taken for changed', function () {
  var doc = draft([block('p', '##'), block('p', ['#', 'x']), block('h3', '')], 'T');
  assert.equal(Core.serializeWorkingMarkdown(doc, { forComparing: true }), '<!-- title: T -->\n\n##\n\n:::alt\n#\n---\nx\n:::\n\n### \n');
  assert.equal(Core.serializeWorkingMarkdown(doc), '<!-- title: T -->\n\n\\##\n\n:::alt\n\\#\n---\nx\n:::\n\n### \n');
});

test('an emptied heading through Source and back is the same one, id and all', function () {
  var doc = draft([block('p', 'before'), block('h2', ''), block('p', '##'), block('p', 'after')], 'T');
  var ids = doc.blocks.map(function (b) { return b.id; });
  var text = SourceText.textOf(doc);
  SourceText.replace(doc, SourceText.shown(doc, text), Core.parseWorkingMarkdown(text.replace('after', 'after all')));
  assert.deepEqual(doc.blocks.map(function (b) { return b.id; }), ids);
  assert.deepEqual(doc.blocks.map(function (b) { return [b.type, b.variants[0]]; }), [['p', 'before'], ['h2', ''], ['p', '##'], ['p', 'after all']]);
});

test('the outline and the clean .md leave an emptied heading out, before and after it is read back', function () {
  var doc = draft([block('h2', 'Kept'), block('h2', ''), block('p', 'words')], 'T');
  [doc, Core.parseWorkingMarkdown(Core.serializeWorkingMarkdown(doc))].forEach(function (d) {
    assert.deepEqual(Outline.build(Core.resolveCleanBlocks(d)).rows.map(function (row) { return row.text || row.lead; }), ['Kept', 'words']);
    assert.equal(Core.serializeCleanMarkdown(d), '## Kept\n\nwords\n');
  });
});

test('an Overflow card that says only ## is words, and one that keeps an emptied heading keeps it', function () {
  MARKS.slice(1).forEach(function (marks) {
    assert.deepEqual(Cards.read(marks).map(shape), [block('p', marks)].map(shape), 'typed in the box, or kept before');
    assert.equal(Cards.write([block('p', marks)]), marks);
  });
  var takes = [block('h2', ['', 'two'])];
  var card = Cards.write(takes);
  assert.equal(card, '<!-- kept whole [{"type":"h2","variants":["","two"]}] -->');
  assert.deepEqual(Cards.read(card).map(shape), takes.map(shape));
});

/* A list item or a quotation with an empty take ------------------------------------------- */

var TAKES = [['', 'two'], ['one', ''], ['', 'two', 'three'], ['one', '', 'three'], ['one', 'two', ''], ['', '', 'three']];

/** Every one of TAKES, each take showing in turn, ghosted and not. */
function eachShowing(check) {
  TAKES.forEach(function (takes) {
    takes.forEach(function (_, at) {
      [false, true].forEach(function (ghosted) { check(takes, { activeVariant: at, ghosted: ghosted }); });
    });
  });
}

function listShape(b) {
  return shape(b).concat([b.indent || 0, b.start === undefined ? 1 : b.start]);
}

function listsComeBack(blocks) {
  var md = Core.serializeWorkingMarkdown(draft(blocks, 'T'));
  [md, trimmedLines(md)].forEach(function (text) {
    assert.deepEqual(Core.parseWorkingMarkdown(text).blocks.map(listShape), blocks.map(listShape), JSON.stringify(text));
  });
}

test('a list item or a quotation with an empty take comes back as it was, wherever the take is', function () {
  eachShowing(function (takes, more) {
    ['ul', 'ol', 'quote'].forEach(function (type) {
      comeBack([block('p', 'before'), block(type, takes, more), block('p', 'after')], 'With takes');
      comeBack([block(type, takes, Object.assign({ fullwidth: true }, more))]);
    });
  });
});

test('a nested item with an empty take keeps its level, and a numbered list its start', function () {
  eachShowing(function (takes, more) {
    ['ul', 'ol'].forEach(function (type) {
      listsComeBack([block(type, 'above'), block(type, takes, Object.assign({ indent: 1 }, more)), block(type, 'below', { indent: 2 })]);
    });
    listsComeBack([block('ol', takes, Object.assign({ start: 4 }, more)), block('ol', 'next')]);
    listsComeBack([block('ol', 'first', { start: 1986 }), block('ol', takes, more), block('ol', 'last')]);
  });
});

test('an item whose takes are all empty comes back while the space after its marks is there', function () {
  comeBackAsSaved([block('ul', ['', ''])]);
  comeBackAsSaved([block('ol', ['', ''], { activeVariant: 1 })]);
});

function comeBackAsSaved(blocks) {
  assert.deepEqual(Core.readBlocks(Core.writeBlocks(blocks)).map(shape), blocks.map(shape));
}

test('a paragraph\'s take that says only a list\'s mark stays words', function () {
  ['-', '*', '+', '1.', '12.'].forEach(function (mark) {
    [[mark, 'words'], ['words', mark], [mark, mark], ['', mark], [mark, ''], [mark, 'words', mark]].forEach(function (takes) {
      comeBack([block('p', takes, { activeVariant: 1 })]);
    });
    assert.equal(Core.writeBlocks([block('p', mark)]), mark, 'written as it was');
  });
});

/* Takes with line breaks in them ----------------------------------------------------------- */

/** Written and read back five times over, from a whole .md: the same each time. */
function staysTheSame(blocks) {
  var want = blocks.map(shape);
  var now = blocks;
  for (var n = 0; n < 5; n += 1) {
    now = Core.parseWorkingMarkdown(Core.serializeWorkingMarkdown(draft(now, 'T'))).blocks;
    assert.deepEqual(now.map(shape), want, 'reading ' + (n + 1));
  }
}

function eachWay(type, takes) {
  takes.forEach(function (_, at) {
    [{}, { ghosted: true }, { fullwidth: true }].forEach(function (more) {
      staysTheSame([block('p', 'before'), block(type, takes, Object.assign({ activeVariant: at }, more)), block('p', 'after')]);
    });
  });
}

var BROKEN = [
  ['one\\\ntwo', 'words'],
  ['words', 'one\\\ntwo\\\nthree', 'more'],
  ['words', '', 'one\\\ntwo'],
  ['', 'one\\\ntwo'],
  ['one\\\ntwo', 'three\\\n\\\nfour', '']
];

test('a take with line breaks in it stays the same however often it is saved and opened, in every kind of block', function () {
  ['quote', 'p', 'ul', 'ol', 'h1', 'h3'].forEach(function (type) {
    BROKEN.forEach(function (takes) { eachWay(type, takes); });
  });
});

test('a quotation\'s takes keep the writer\'s own marks: > at the start of a line, and quotation marks', function () {
  [
    ['one\\\n> two', 'words'],
    ['> one\\\n> two\\\nthree', 'one\\\n>two'],
    ['words', 'one\\\n> > two', ''],
    ['\u201Cone\\\ntwo\u201D', '"three\\\n> four"']
  ].forEach(function (takes) { eachWay('quote', takes); });
});

test('a quotation that had gained > signs opens with those its text now has, and gains no more', function () {
  var read = Core.readBlocks(':::alt\n> one\\\n> > two\n---\n> words\n:::');
  assert.deepEqual(read.map(shape), [block('quote', ['one\\\n> two', 'words'])].map(shape));
  staysTheSame(read);
});

test('a paragraph\'s take that begins with > in a line of its own, among takes that don\'t, is read as it was', function () {
  assert.deepEqual(Core.readBlocks(':::alt\nwords\n---\none\\\n> two\n:::').map(shape), [block('p', ['words', 'one\\\n> two'])].map(shape));
});

/* Overflow's cards hold their paragraphs as 1.0.0 wrote and read them ----------------------- */

test('a card kept before is known, and the same one is written still, so 1.0.0 knows it too', function () {
  [
    [block('h2', ['two', '']), '<!-- kept whole [{"type":"h2","variants":["two",""]}] -->', '## two'],
    [block('ul', ['two', '']), '<!-- kept whole [{"type":"ul","variants":["two",""]}] -->', '- two'],
    [block('quote', ['a\\\nb', 'x']), '<!-- kept whole [{"type":"quote","variants":["a\\\\\\nb","x"]}] -->', '> a\\\n> b'],
    [block('p', ['##', 'x']), '<!-- kept whole -->\n:::alt\n##\n---\nx\n:::', '##'],
    [block('p', ['x', '##']), '<!-- kept whole -->\n:::alt\nx\n---\n##\n:::', 'x'],
    [block('p', '##', { ghosted: true }), '<!-- kept whole -->\n:::ghost\n##\n:::', '##']
  ].forEach(function (one) {
    assert.equal(Cards.write([one[0]]), one[1]);
    assert.equal(Cards.shown(one[1]), one[2]);
    assert.deepEqual(Cards.read(one[1]).map(shape), [one[0]].map(shape));
    assert.equal(Cards.edited(one[1], Cards.editable(one[1]) + ' '), one[1], 'edited and left as it was');
  });
});
