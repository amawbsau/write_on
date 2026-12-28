'use strict';

// A reviewer's CriticMarkup read back in (stream #259, slice K5: EN-05; ADR 0079): each mark as the
// take, ghost or margin note the app has for it, no words lost whatever the marks hold, all of them
// taken or refused at once, and the app's own export read back as the draft it was made from.
var test = require('node:test');
var assert = require('node:assert/strict');
var Core = require('../src/core.js');
var Critic = require('../src/critic-markup.js');
var Marks = require('../src/review-marks.js');
var Read = require('../src/critic-read.js');

function read(md) { return Read.read(md, Core); }
function text(md) { return read(md).text; }
function blocksOf(md) { return Core.parseWorkingMarkdown(md).blocks; }

/** The clean words once every mark is taken, or refused, without the margin notes; every piece must be known for the reviewer's. */
function settled(md, taken) {
  var review = read(md);
  var blocks = blocksOf(review.text);
  var held = Marks.claim(blocks, blocksOf(review.marked), Core);
  assert.equal(Marks.count(held), review.changes, 'each piece is known in ' + JSON.stringify(review.text));
  return clean(Marks.settle(blocks, held, taken, Core).blocks);
}
function clean(blocks) { return blocks.map(function (b) { return Core.resolveInlineClean(b.variants[0]); }).join('\n'); }

test('each mark becomes what the app has for it', function () {
  assert.equal(text('The plan is {~~quick~>fast~~}.\n'), 'The plan is {quick || >fast}.\n');
  assert.equal(text('A {++very++} big plan.\n'), 'A { || >very} big plan.\n');
  assert.equal(text('It is {--very--} cheap.\n'), 'It is {~~very~~} cheap.\n');
  assert.equal(text('Cheap{>>Says who?<<}.\n'), 'Cheap[Says who?]{.marginnote}.\n');
  assert.equal(text('It is {==cheap==}{>>Is it?<<}.\n'), 'It is cheap[Is it?]{.marginnote}.\n');
  assert.equal(text('It is {==cheap ==}.\n'), 'It is cheap[The reviewer highlighted the words before this]{.marginnote} .\n');
  var all = read('{~~a~>b~~} {++c++} {--d--} {>>e<<} {==f==}');
  assert.deepEqual([all.changes, all.comments, all.plain], [3, 2, 0]);
  assert.equal(Read.found(all), true);
});

test('what is not a mark in balance is text, exactly as typed', function () {
  [
    '', 'Plain.\r\n', '{a || >b} and {~~gone~~}.\n', '{ + + }\n', '{++++} {>><<}',
    'In 1990{--}1995 and 2000{--}2005.', 'a {==} b {==} c', 'x {++} y {++} z {>>} w {~~} v {~~}', '{{-- a template --}} {{++ x ++}}',
    'An {++ open mark.\n', 'closed ++} --} ~~} <<} ==}', 'A {++ b {-- c ++} d', 'A {-- b {++ c --} d {>> e',
    'a \uE010 b {++c++}'
  ].forEach(function (md) {
    var r = read(md);
    assert.equal(r.text, md);
    assert.equal(r.marked, md);
    assert.equal(Read.found(r), false, md);
  });
  assert.equal(read(null).text, '');
  assert.equal(text('A {++ b {++c++} d 1990{--}95 {--e--}'), 'A {++ b { || >c} d 1990{--}95 {~~e~~}', 'a mark in balance beside them is read');
  assert.equal(text('{~~gone~~} then {~~a~>b~~}'), '{~~gone~~} then {a || >b}', 'a ghost beside a replacement');
});

test('code, maths, escapes and what is under the draft are not read', function () {
  ['`{++a++}`', '``{--a`b--}``', '```\n{++a++}\n```', '```js\n{--a--}', '~~~\n{>>a<<}\n~~~\n', '$x^{++}$ and $y^{++}$', '$$\n{--a--}\n$$', '\\{++a++}',
    'Body.\n\n<!-- overflow -->\n\n{++a card++}\n'].forEach(function (md) {
    assert.equal(text(md), md);
  });
  assert.equal(text('```\n{++a++}\n```\n{++b++}\n\n<!-- overflow -->\n\n{++c++}\n'), '```\n{++a++}\n```\n{ || >b}\n\n<!-- overflow -->\n\n{++c++}\n');
  assert.equal(text('It costs {~~$5~>$6~~} or `x` ```.'), 'It costs {$5 || >$6} or `x` ```.');
  assert.equal(text('It costs {--$5--} and {++$x++} now.'), 'It costs {~~$5~~} and { || >$x} now.', 'two prices are not maths');
  assert.equal(text('{--see `--}` here--} now'), '{~~see `--}` here~~} now', 'a closer in code closes nothing');
  assert.equal(text('{--a\n\n```\n--}\n```\n\nb'), '{--a\n\n```\n--}\n```\n\nb');
});

test('a space that belongs to one wording only is settled with it', function () {
  assert.equal(text('A{++ very++} big plan.'), 'A { || >very} big plan.');
  assert.equal(text('ropes{~~,~> and~~} nets'), '{ropes, || >ropes and} nets');
  assert.equal(text('(a){~~,~> and~~} b'), '(a){~~,~~} { || >and} b', 'no word beside it to take in');
  [
    ['A{++ very++} big plan.', 'A big plan.', 'A very big plan.'],
    ['ropes{~~,~> and~~} nets', 'ropes, nets', 'ropes and nets'],
    ['(a){~~,~> and~~} b', '(a), b', '(a) and b'],
    ['in{-- --}to and{++ ++}so', 'in to andso', 'into and so'],
    ['foo{-- bar--}baz', 'foo barbaz', 'foobaz'],
    ['foo{++ bar ++}baz', 'foobaz', 'foo bar baz'],
    ['foo{-- a--}{++ b++}bar', 'foo abar', 'foo bbar'],
    ['foo{-- a--}{++ b++}{>>why<<}bar', 'foo abar', 'foo bbar']
  ].forEach(function (c) {
    assert.equal(settled(c[0], false), c[1]);
    assert.equal(settled(c[0], true), c[2]);
  });
});

test('a mark over several paragraphs is one in each, inside its heading, item or quote', function () {
  assert.equal(text('{--One.\n\n## Two\n\n- three\n- four--}\n'), '{~~One.~~}\n\n## {~~Two~~}\n\n- {~~three~~}\n- {~~four~~}\n');
  assert.equal(text('End.{++\n\nNew one.\n\n> Quoted++}\n\nNext.'), 'End.\n\n{ || >New one.}\n\n> { || >Quoted}\n\nNext.');
  assert.equal(text('{--wrapped\nline--} and {--hard\\\nbreak--}, {--two  \nspaces--}'), '{~~wrapped line~~} and {~~hard\\\nbreak~~}, {~~two\\\nspaces~~}');
  assert.equal(text('{~~## Old~>## New~~}'), '## {Old || >New}');
  assert.equal(text('{~~One.\n\nTwo.~>Three.~~}'), '{~~One.~~}\n\n{~~Two.~~}\n\n{ || >Three.}');
  assert.equal(text('So {~~one.\n\nTwo.~>three.~~}'), 'So {~~one.~~}\n\n{~~Two.~~} { || >three.}');
  assert.equal(text('{~~gone~>~~}{~~~>come~~}'), '{~~gone~~}{ || >come}');
});

test('what a take can\'t hold is ghosted with a note, and settled as the rest are', function () {
  var add = read('Say {++a || b++} now.');
  assert.equal(add.text, 'Say {~~a || b~~}[The reviewer added the ghosted words before this]{.marginnote} now.');
  assert.deepEqual([add.changes, add.ghosted, add.plain], [1, 1, 0]);
  assert.equal(settled('Say {++a || b++} now.', true), 'Say a || b now.');
  assert.equal(settled('Say {++a || b++} now.', false), 'Say now.');
  assert.equal(settled('Say {~~a } b~>c } d~~} now.', true), 'Say c } d now.');
  assert.equal(settled('Say {~~a } b~>c } d~~} now.', false), 'Say a } b now.');
  assert.equal(settled('{~~#g:a~>b~~} c', false), '#g:a c', 'not taken for a linked take');
});

test('a mark that can\'t be read, or holds others, is left as typed and counted, never in silence', function () {
  [
    ['{--Before.\n\n---\n\nAfter.--}', 1], ['{~~| a |\n|---|~>Words.~~}', 1], ['{++\n```\ncode\n```\n++}', 1],
    ['End.{++\n\nNew.\n\n++}Next', 1], ['one{--\n\n--}two', 1],
    ['{++a {--b--} c++}', 2], ['{--a {>>b<<} c {++d++}--}', 3],
    ['{a || {++b++}} x', 1], ['^[n {++b++}] {>>c<<}', 1], ['{~~gone {++x++}~~}', 2]
  ].forEach(function (c) {
    var r = read(c[0]);
    assert.equal(r.plain, c[1], c[0]);
    assert.equal(r.text.indexOf(c[0].replace(/ \{>>c<<\}$/, '')), 0, 'as typed: ' + r.text);
  });
  var lit = read('It is {==some {++new++} text==}{>>c<<}.');
  assert.equal(lit.text, 'It is some { || >new} text[c]{.marginnote}.', 'marks in a highlight are read');
  assert.deepEqual([lit.changes, lit.comments, lit.plain], [1, 1, 0]);
  assert.equal(settled('[l {++b++}](http://x.y)', true), '[l b](http://x.y)', 'part of a link');
  assert.equal(text('{>>two\nlines ] and {++ here<<}'), '[two lines ) and {++ here]{.marginnote}');
});

test('the app\'s own export, read back, is the draft it was made from', function () {
  [
    '# Review\n\nThe plan is {quick || >fast} and {~~very~~} cheap[Says who?]{.marginnote}.\n',
    'A {quick || >fast || rapid} plan, { || >very} big.\n',
    'A {fast || >quick || rapid || swift} plan.\n',
    '## {~~Gone~~} title\n\n- one {a || >b}\n- {~~two~~}\n\n> {c || >d} said\n',
    '| Name | Role |\n|---|---|\n| {Ann || >Bea} | {~~cook~~} |\n'
  ].forEach(function (md) {
    var out = Critic.markdown(Core.parseWorkingMarkdown(md), Core);
    var back = Core.parseWorkingMarkdown(text(out));
    assert.equal(Critic.markdown(back, Core), out, out);
    assert.equal(Core.serializeWorkingMarkdown(back), Core.serializeWorkingMarkdown(Core.parseWorkingMarkdown(md)));
  });
  assert.equal(text('x{>>Another take: y<<}'), 'x[Another take: y]{.marginnote}', 'only straight after a take');
  assert.equal(text('{~~a~>b~~}{>>Another take: c } d<<}'), '{a || >b}[Another take: c } d]{.marginnote}', 'a take that can\'t be one is a note');
});

/** Numbers made up from a seed, the same every run. */
function maker(seed) {
  function next() {
    seed = (seed * 1103515245 + 12345) % 2147483648;
    return Math.floor(seed / 65536);
  }
  return function (list) { return list[next() % list.length]; };
}
/** Words as they compare: a gap closed by the app is one space, and none before a stop. */
function plain(md) { return clean(blocksOf(md)).replace(/\s+/g, ' ').replace(/ (?=[,.])/g, '').trim(); }

test('made-up drafts: Refuse all gives back the words before the marks, Take all the reviewer\'s', function () {
  var pick = maker(11);
  var n = 0;
  var left = 0;
  function some() { return pick(['', '', ' ']) + 'w' + (n += 1) + pick(['', '', ' x', ' || y', ' } z', ',', '\n\nv', '\n- i', '{--}', '{==}']) + pick(['', '', ' ']); }
  for (var i = 0; i < 1500; i += 1) {
    var given = '';
    var yours = '';
    var theirs = '';
    for (var k = 0; k < 6; k += 1) {
      var a = some();
      var b = some();
      var kind = pick(['', '', '+', '-', '~', '>', '=', '=+']);
      var put = {
        '': [a, a, a], '+': ['{++' + a + '++}', '', a], '-': ['{--' + a + '--}', a, ''], '~': ['{~~' + a + '~>' + b + '~~}', a, b],
        '>': ['{>>' + a + '<<}', '', ''], '=': ['{==' + a + '==}', a, a], '=+': ['{==' + a + '{++' + b + '++}==}', a, a + b]
      }[kind];
      var gap = pick([' ', ' ', '', '\n\n', '.', ' {--}', '{++} ']);
      given += put[0] + gap;
      yours += put[1] + gap;
      theirs += put[2] + gap;
    }
    var review = read(given);
    if (review.plain) {
      left += 1;
      continue;
    }
    assert.equal(plain(settled(given, false)), plain(yours), 'refused: ' + JSON.stringify(given));
    assert.equal(plain(settled(given, true)), plain(theirs), 'taken: ' + JSON.stringify(given));
  }
  assert.ok(left < 900, 'most are read: ' + left);
});

test('made-up text of openers and closers: every letter is still there, and without a mark in balance nothing moves', function () {
  var pick = maker(5);
  for (var i = 0; i < 3000; i += 1) {
    var given = '';
    for (var k = 0; k < 9; k += 1) given += pick(['{--}', '{++}', '{==}', '{++', '{--', '{~~', '{>>', '{==', '++}', '--}', '~~}', '<<}', '==}', '~>', ' ', 'a', 'b c', '`', '$', '\n\n', '{', '}', '||']);
    var r = read(given);
    if (!Read.found(r)) assert.equal(r.text, given);
    var letters = given.replace(/[^abc]/g, '');
    var kept = r.text.replace(/\[The reviewer [^\]]*\]\{\.marginnote\}/g, '').replace(/\{\.marginnote\}/g, '');
    letters.split('').forEach(function (c) { assert.ok(kept.split(c).length >= letters.split(c).length, given + ' → ' + r.text); });
    settled(given, true);
  }
});

test('a long text of marks that never close is read at once, and so is one of many that do', function () {
  var from = Date.now();
  var md = new Array(30000).join('{++ {-- {>> ') + new Array(30000).join('~~} ');
  assert.equal(text(md), md);
  assert.equal(read(new Array(500).join('One {++two++} three.\n\n')).changes, 499);
  assert.ok(Date.now() - from < 8000);
});

test('it is said in plain words', function () {
  function said(changes, comments, ghosted, left) { return Read.words({ changes: changes, comments: comments, ghosted: ghosted, plain: left }); }
  assert.equal(said(1, 0, 0, 0), 'A reviewer’s marks are in this draft: 1 change. Each change is a take or ghosted words: click one to choose.');
  assert.equal(said(0, 2, 0, 1), 'A reviewer’s marks are in this draft: 2 comments. Comments are margin notes; delete them before you publish. 1 mark couldn’t be read, so it is in the text as typed.');
  assert.equal(said(2, 0, 1, 2), 'A reviewer’s marks are in this draft: 2 changes. Each change is a take or ghosted words: click one to choose. 1 addition no take can hold is ghosted, with a note beside. 2 marks couldn’t be read, so they are in the text as typed.');
  assert.match(said(2, 0, 2, 0), /2 additions no take can hold are ghosted/);
  assert.equal(Read.settledWords(3, true), 'Took 3 changes');
  assert.equal(Read.settledWords(1, false), 'Refused 1 change');
});
