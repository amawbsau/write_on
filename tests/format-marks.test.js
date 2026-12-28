'use strict';

// The rules for bold, italic and struck words (src/format-marks.js): on whole paragraphs, and in Source.
var test = require('node:test');
var assert = require('node:assert/strict');
var Marks = require('../src/format-marks.js');

/** Whole paragraphs with the format given. */
function toggledAll(mds, format) { return Marks.toggledAll(mds.map(function (md) { return { words: md, tail: '' }; }), format); }

/** A whole paragraph with the format given once, and given again; null where nothing changes. */
function twice(md, format) {
  var once = toggledAll([md], format)[0];
  return [once, once === null ? null : toggledAll([once], format)[0]];
}

function each(format, rows) {
  rows.forEach(function (row) { assert.deepEqual(twice(row[0], format), [row[1], row[2]], format + ' on ' + row[0]); });
}

test('bold and italic go on, come off, and leave each other', function () {
  each('bold', [['word', '**word**', 'word'], ['*word*', '***word***', '*word*'], ['***word***', '*word*', '***word***'], ['a **b** c', '**a b c**', 'a b c'],
    ['a *b* c', '**a *b* c**', 'a *b* c'], ['**One** **two**', 'One two', '**One two**']]);
  each('italic', [['word', '*word*', 'word'], ['**word**', '***word***', '**word**'], ['a *b* **c**', '*a b **c***', 'a b **c**']]);
});

test('a link keeps its address and struck words their strike, whatever goes on or comes off round them', function () {
  each('bold', [['*[The harbour](https://e.com/h)*', '***[The harbour](https://e.com/h)***', '*[The harbour](https://e.com/h)*'],
    ['**[The harbour](https://e.com/h)**', '[The harbour](https://e.com/h)', '**[The harbour](https://e.com/h)**'], ['**~~struck~~**', '~~struck~~', '**~~struck~~**']]);
  each('italic', [['**[The harbour](https://e.com/h)**', '***[The harbour](https://e.com/h)***', '**[The harbour](https://e.com/h)**'], ['*~~struck~~*', '~~struck~~', '*~~struck~~*']]);
});

test('stars that aren\'t marks stay: typed ones, an address\'s, an equation\'s and code\'s', function () {
  each('italic', [['2 \\* 3 \\* 4', '*2 \\* 3 \\* 4*', '2 \\* 3 \\* 4'], ['on $a*b*c$', '*on $a*b*c$*', 'on $a*b*c$'], ['a `*b*`', '*a `*b*`*', 'a `*b*`'], ['a*b', '*a\\*b*', 'a\\*b']]);
  each('bold', [['https://e.com/x**y', '**https://e.com/x\\*\\*y**', 'https://e.com/x\\*\\*y'], ['a*b', '**a*b**', 'a*b']]);
  each('struck', [['~5 boats', '~5 ~~boats~~', '~5 boats']]);
});

test('beside code or a take the marks aren\'t put inside each other, and the take keeps its own', function () {
  each('bold', [['**The first** `code` word', '**The first `code` word**', 'The first `code` word'], ['go {now || >**later**} on', '**go** {now || >**later**} **on**', 'go {now || >**later**} on'],
    ['a [new]{.newthought} day', '**a** [**new**]{.newthought} **day**', 'a [new]{.newthought} day'], ['**The boats\\\ncame.**', 'The boats\\\ncame.', '**The boats\\\ncame.**']]);
});

test('what can\'t take a format stays as it is, and the rest takes it', function () {
  ['`code`', '$x$', '![a](b.png)', '{a || b}', '', ' ', '~~`a`~~'].forEach(function (md) { assert.deepEqual(twice(md, 'bold'), [null, null], md); });
  // Bold up to a comma inside a word has no Markdown; the word before it does.
  var leaves = Marks.read('one two,three').map(function (l) { return Object.assign({}, l, { text: 'one two,' }); }).concat(Marks.read('three').map(function (l) { return Object.assign({}, l, { chosen: false }); }));
  assert.equal(Marks.toggled(leaves, 'bold', null), '**one two,**three');
  // Of several, those that have it stay, until all do; one that can't have it doesn't stop it coming off.
  assert.deepEqual(toggledAll(['**a**', 'b', '`c`'], 'bold'), [null, '**b**', null]);
  assert.deepEqual(toggledAll(['**a**', '**b**', '`c`'], 'bold'), ['a', 'b', null]);
  assert.deepEqual(toggledAll([], 'bold'), []);
  // The punctuation after a quote's closing mark is read with its words, and takes no format.
  assert.deepEqual(Marks.toggledAll([{ words: 'The tide', tail: '.' }, { words: '', tail: '.' }], 'bold'), ['**The tide**', null]);
});

test('two texts read alike by their words and looks, not by how their marks are written', function () {
  assert.equal(Marks.sameLooks('**a** **b**', '**a b**'), true);
  assert.equal(Marks.sameLooks('__a__', '**a**'), true);
  ['*a* **b**', '`a b`', '[**a b**](https://e.com/)', '~~**a b**~~', '[**a b**]{.newthought}'].forEach(function (md) { assert.equal(Marks.sameLooks(md, '**a b**'), false, md); });
  assert.equal(Marks.sameLooks('`a` `b`', '`a b`'), false);
});

/** Source with the selection between [ and ]. */
function source(marked, marker) {
  var start = marked.indexOf('[');
  var end = marked.indexOf(']') - 1;
  var out = Marks.inSource(marked.replace(/[[\]]/g, ''), start, end, marker);
  return out.text.slice(0, out.start) + '[' + out.text.slice(out.start, out.end) + ']' + out.text.slice(out.end);
}

test('in Source the marks go round the selection, or come off from round it or inside it', function () {
  [['a [b] c', '**', 'a **[b]** c'], ['a **[b]** c', '**', 'a [b] c'], ['a [**b**] c', '**', 'a [b] c'], ['a *[b]* c', '**', 'a ***[b]*** c'],
    ['a ***[b]*** c', '**', 'a *[b]* c'], ['a [***b***] c', '**', 'a [*b*] c'], ['a [b] c', '*', 'a *[b]* c'], ['a *[b]* c', '*', 'a [b] c'],
    ['a **[b]** c', '*', 'a ***[b]*** c'], ['a ***[b]*** c', '*', 'a **[b]** c'], ['a [*b*] c', '*', 'a [b] c'], ['a [***b***] c', '*', 'a [**b**] c'],
    ['[]', '**', '**[]**'], ['**[]**', '**', '[]'], ['**[b] c', '**', '****[b]** c'], ['[***]', '**', '**[***]**'], ['[***b**]', '**', '**[***b**]**'],
    // Bold isn't italic, the marks of two pairs aren't one pair, and a typed star isn't a mark.
    ['a [**b**] c', '*', 'a *[**b**]* c'], ['[*a* *b*]', '*', '[a b]'], ['[**a** b **c**]', '**', '**[**a** b **c**]**'], ['\\*[b]* c', '*', '\\**[b]** c'], ['[*2 \\* 3*]', '*', '[2 \\* 3]']].forEach(function (one) {
    assert.equal(source(one[0], one[1]), one[2], one[1] + ' on ' + one[0]);
  });
});

test('ghosted words are words again, in a take and a note too, reading as they did', function () {
  [['a {~~b~~} c', 'a b c'], ['{~~a {~~b~~} c', 'a {~~b c'], ['{x {~~y~~} || >z} ^[n {~~m~~}]', '{x y || >z} ^[n m]'], ['no ghost', 'no ghost'],
    ['{a || \u00a0 || b} ^[{a || \u00a0}]', '{a ||  || b} ^[{a || \u00a0}]'], ['{{~~~~y~~~~} || z}', '{{~~~~y~~~~} || z}'], ['{~~__one__~~}two', '**one**two'], ['{~~2 *~~}3* 4', '2 \\*3\\* 4']].forEach(function (row) {
    assert.equal(Marks.unghosted(row[0]), row[1], row[0]);
  });
  assert.equal(Marks.unghosted('`{~~a~~}`'), '\\`a\\`', 'two marks with no pair until then');
  assert.equal(Marks.unghosted('x{~~\\~~}[ y'), null, 'the backslash would be lost');
});

test('a paragraph cut in three: each part reads by itself as it did in the whole', function () {
  function leaves(md, from, to) {
    return Marks.read(md).reduce(function (out, leaf) {
      return out.concat(Array.from(leaf.text, function (c) { return Object.assign({}, leaf, { text: c }); }));
    }, []).map(function (leaf, i) { return Object.assign(leaf, { chosen: i >= from && i < to }); });
  }
  assert.deepEqual(Marks.cutAsShown(leaves('one two three', 4, 7), ['one ', 'two', ' three']), ['one ', 'two', ' three']);
  assert.deepEqual(Marks.cutAsShown(leaves('2 *3* 4', 0, 1), ['', '2', ' *3 4']), ['', '2', ' *3* 4'], 'written again where it would read otherwise');
  var slash = Object.assign(leaves('x', 0, 0)[0], { text: '\\[' });
  assert.deepEqual(Marks.cutAsShown([slash].concat(leaves('y', 0, 1)), ['\\[', 'y', '']), ['\\[', 'y', ''], 'as it was where it can\'t be');
  assert.deepEqual(Marks.cutAsShown(leaves('one', 3, 3), ['one', '', '']), ['one', '', ''], 'nothing chosen');
});

test('text as Markdown that shows it as it is: as it stands where it can, else its marks escaped', function () {
  var same = ['', '  ', 'x = 1;', 'if (a > 2) go();', 'a * b', 'snake_case_name', 'me@'];
  same.forEach(function (text) { assert.equal(Marks.literal(text), text); });
  var made = {
    '{a || b}': '\\{a \\|\\| b\\}',
    'let *b* = `c`;': 'let \\*b\\* = \\`c\\`;',
    'see [@doe2019].': 'see \\[\\@doe2019\\].',
    '# late': '\\# late',
    '- item.': '\\- item\\.',
    '---': '\\-\\-\\-'
  };
  Object.keys(made).forEach(function (text) { assert.equal(Marks.literal(text), made[text]); });
  ['{~~x~~} ^[y] [z]{.newthought} $a$ ![b](c.png) [d](https://example.com) <https://example.com> ~~e~~ \\* f\\\\', '1. {#g: a || >b}', '> **x** _y_', ':::ghost', '| a | b |'].forEach(function (text) {
    var shown = Marks.read(Marks.literal(text));
    assert.equal(shown.map(function (leaf) { return leaf.text; }).join(''), text);
    assert.ok(shown.every(function (leaf) { return leaf.kind === '' || leaf.kind === 'mark'; }), text);
  });
});

test('what is left when words between marks go reads as it did: the marks on either side don\'t find each other', function () {
  function left(before, chosen, after) {
    var rest = Marks.read(before).concat(Object.assign({}, Marks.read(chosen)[0]), Marks.read(after)).map(function (leaf, i, all) {
      return Object.assign({}, leaf, { chosen: i === all.length - Marks.read(after).length - 1 });
    });
    return Marks.leftAsShown(rest, before + after);
  }
  assert.equal(left('One ', 'two', 'three'), 'One three', 'as it stands where it can');
  assert.equal(left('a *b', 'x', 'c* d'), 'a \\*bc\\* d');
  assert.equal(left('a _', 'x', 'b_ d'), 'a \\_b\\_ d');
  assert.equal(left('[a](javascript:b', '(1)', ')'), '\\[a\\](javascript:b)');
  assert.equal(left('One\\\n', 'two', ''), 'One\\\n', 'a line break where they met is no difference');
  assert.equal(left('*One', 'two', '*\\\n'), '\\*One\\*', 'nor is it left at an end');
  assert.equal(left('`a', 'x', ' {~~b~~}`'), '`a {~~b~~}`');
  assert.equal(left('{~', '~~', '~b~~}'), '{\\~\\~b\\~\\~}', 'nor made a ghost');
});
