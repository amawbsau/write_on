'use strict';

// A reviewer's CriticMarkup read back in (stream #259, slice K7: EN-05; ADR 0079): each mark as the
// take, ghost or margin note the app has for it, what can't be one left as typed and counted, all of
// them taken or refused at once, and the app's own export read back as the draft it was made from.
// Made-up drafts, held to the letter: critic-exact.test.js.
var test = require('node:test');
var assert = require('node:assert/strict');
var Core = require('../src/core.js');
var Critic = require('../src/critic-markup.js');
var CriticFile = require('../src/critic-file.js');
var Marks = require('../src/review-marks.js');
var Read = require('../src/critic-read.js');

function read(md) { return Read.read(md, Core); }
function text(md) { return read(md).text; }
function blocksOf(md) { return Core.parseWorkingMarkdown(md).blocks; }

/** The blocks once every mark is taken, or refused; every piece must be known for the reviewer's. */
function settledBlocks(md, taken) {
  var review = read(md);
  var blocks = blocksOf(review.text);
  var held = Marks.claim(blocks, blocksOf(review.marked), Core);
  assert.equal(Marks.count(held), review.changes, 'each piece is known in ' + JSON.stringify(review.text));
  return Marks.settle(blocks, held, taken, Core).blocks;
}
/** Their text to the letter, the margin notes made of comments taken out. */
function settled(md, taken) {
  return settledBlocks(md, taken).map(function (b) { return b.variants[0]; }).join('\n').replace(/\[[^\]]*\]\{\.marginnote\}/g, '');
}

test('each mark becomes what the app has for it', function () {
  assert.equal(text('The plan is {~~quick~>fast~~}.\n'), 'The plan is {quick || >fast}.\n');
  assert.equal(text('A {++very++} big plan.\n'), 'A { || >very} big plan.\n');
  assert.equal(text('It is {--very--} cheap.\n'), 'It is {~~very~~} cheap.\n');
  assert.equal(text('Cheap{>>Says who?<<}.\n'), 'Cheap[Says who?]{.marginnote}.\n');
  assert.equal(text('It is {==cheap==}{>>Is it?<<}.\n'), 'It is cheap[Is it?]{.marginnote}.\n');
  assert.equal(text('It is {==cheap ==}.\n'), 'It is cheap[The words before this were highlighted]{.marginnote} .\n');
  var all = read('{~~a~>b~~} {++c++} {--d--} {>>e<<} {==f==}');
  assert.deepEqual([all.changes, all.comments, all.plain], [3, 2, 0]);
  assert.equal(Read.found(all), true);
});

test('what is not a mark in balance is text, exactly as typed', function () {
  [
    '', 'Plain.\r\n', '{a || >b} and {~~gone~~}.\n', '{ + + }\n', '{++++} {>><<}',
    'In 1990{--}1995 and 2000{--}2005.', 'a {==} b {==} c', 'x {++} y {++} z {>>} w {~~} v {~~}', '{{-- a template --}}',
    'An {++ open mark.\n', 'closed ++} --} ~~} <<} ==}', 'A {-- b {++ c'
  ].forEach(function (md) {
    var r = read(md);
    assert.equal(r.text, md);
    assert.equal(r.marked, md);
    assert.equal(Read.found(r), false, md);
  });
  assert.equal(read(null).text, '');
  ['A {++ b {-- c ++} d', 'A {-- b {++ c --} d', 'a \uE010 b {++c++}'].forEach(function (md) {
    assert.deepEqual([read(md).text, read(md).plain], [md, 1], 'one that closes over an open one is counted, as is one beside the app\'s own marks');
  });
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
  assert.equal(text('{--a\n\n```\n--}\n```\n\nb'), '{--a\n\n```\n--}\n```\n\nb');
  [['`{++a++}`', 1], ['```\n{++a++}\n```', 1], ['\\{++a++}', 0], ['$$\n{--a--}\n$$', 1], ['$x = {~~2~>3~~}$', 1], ['$x{--^2$ a--} b', 1], ['```\nx {>>open\n```', 1], ['$x^{++}$', 0], ['Body.\n\n<!-- overflow -->\n\n{++a card++}\n', 1],
    ['Body.\n\n<!-- overflow-notes -->\n\n{>>a card<<}\n', 1]].forEach(function (c) {
    assert.equal(read(c[0]).plain, c[1], 'in code, in maths and in the Overflow it is counted: ' + c[0]);
  });
});

test('a space that belongs to one wording only is settled with it', function () {
  assert.equal(text('A{++ very++} big plan.'), '{A || >A very} big plan.');
  assert.equal(text('ropes{~~,~> and~~} nets'), '{ropes, || >ropes and} nets');
  assert.deepEqual([text('(a){~~,~> and~~} b'), read('(a){~~,~> and~~} b').plain], ['(a){~~,~> and~~} b', 1], 'no word beside it to take in');
  [
    ['A{++ very++} big plan.', 'A big plan.', 'A very big plan.'],
    ['A {++very++} big plan.', 'A  big plan.', 'A very big plan.'],
    ['Il dit {++bien++}: oui', 'Il dit : oui', 'Il dit bien: oui'],
    ['use {++the++}.NET', 'use .NET', 'use the.NET'],
    ['_u_{--_u_--}', '_u__u_', '_u_'],
    ['**a**{++**b**++} {a||b}  c', '**a** {a||b}  c', '**a****b** {a||b}  c'],
    ['ropes{~~,~> and~~} nets', 'ropes, nets', 'ropes and nets'],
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
  assert.equal(text('{~~gone~>~~}{~~~>come~~}'), '{~~gone~~}{ || >come}');
});

test('what a take can\'t hold is left as typed and counted, never ghosted with a word of the app\'s', function () {
  ['Say {++a || b++} now.', 'Say {~~a } b~>c } d~~} now.', '{++## A } b++}', 'x {++a || b++} y {++a || b++} z'].forEach(function (md) {
    var r = read(md);
    assert.deepEqual([r.text, r.changes, r.plain], [md, 0, md.split('||').length === 3 ? 2 : 1]);
  });
  assert.equal(settled('Say {--a } b--} now.', true), 'Say  now.', 'struck words a ghost holds');
  assert.equal(settled('Say {~~a } b~>c~~} now.', false), 'Say a } b now.');
  assert.equal(settled('{~~#g:a~>b~~} c', false), '#g:a c', 'not taken for a linked take');
});

test('a take of the writer\'s whose words start with >> is no comment', function () {
  ['About {>>5% || about 5%} now.', '{>>a || >>b}', '{>>a {b} c || d} and {>>e || f}'].forEach(function (md) {
    var r = read(md);
    assert.deepEqual([r.text, Read.found(r)], [md, false], md);
  });
  assert.equal(read('{>>5% || about 5%} {--x--}{>>why<<}').text, '{>>5% || about 5%} {~~x~~}[why]{.marginnote}');
  assert.equal(read('a{>>this || that<<} b').comments, 1, 'closed as a comment is');
  assert.equal(read('a{>>this<<} {b || c}').comments, 1);
  assert.equal(read('a{>>never\n\n{b || c}').plain, 1);
  assert.equal(read('a{>>never {b || c}').plain, 1);
});

test('a mark that can\'t be read, or holds others, is left as typed and counted, never in silence', function () {
  [
    ['{--Before.\n\n---\n\nAfter.--}', 1], ['{~~| a |\n|---|~>Words.~~}', 1], ['{++\n```\ncode\n```\n++}', 1],
    ['{++# ++}Costs this year', 1], ['{~~# ~>## ~~}Head', 1], ['{--> --}Quoted', 1], ['{--# --}Title', 1], ['{++- ++}item', 1], ['{~~- ~>1. ~~}item', 1],
    ['{++    ++}- item', 1], ['a\n{++b++}\nc', 1], ['So {~~one.\n\nTwo.~>three.~~}', 1],
    ['{++\n```\n{--code--}\n```++}', 2], ['{==\n```\ncode\n```\n==}', 1],
    ['one{--\n\n--}two', 1],
    ['{++a {--b--} c++}', 2], ['{--a {>>b<<} c {++d++}--}', 3],
    ['{a || {++b++}} x', 1], ['^[n {++b++}] {>>c<<}', 1], ['{~~gone {++x++}~~}', 1], ['{>> <<} a', 1], ['A line\\{--\nand more--} b', 1]
  ].forEach(function (c) {
    var r = read(c[0]);
    assert.equal(r.plain, c[1], c[0]);
    var mark = /\{(?:\+\+|--|~~|>>|==)[^]*(?:\+\+|--|~~|<<|==)\}/.exec(c[0].replace(/ \{>>c<<\}$/, ''))[0];
    assert.ok(r.text.indexOf(mark) !== -1, 'as typed: ' + r.text);
  });
  var lit = read('It is {==some {++new++} text==}{>>c<<}.');
  assert.equal(lit.text, 'It is some { || >new} text[c]{.marginnote}.', 'marks in a highlight are read');
  assert.deepEqual([lit.changes, lit.comments, lit.plain], [1, 1, 0]);
  assert.equal(settled('[l {++b++}](http://x.y)', true), '[l b](http://x.y)', 'part of a link');
  var after = read('One {++1++}.\n\n{++```js\ncode\n```++}\n\nTwo {--2--}.');
  assert.deepEqual([after.changes, after.plain, after.moved], [2, 1, 1], 'typed so, the code would run on: it is moved, and the marks after it are read');
  assert.equal(read('```\na\n```\n\n{++```++} {++b++}').plain, 2, 'in code once the first is taken');
  assert.equal(text('{>>two\nlines ] and {++ here<<}'), '[two lines ) and {++ here]{.marginnote}');
});

test('a heading of any level whose words are all marked is read: refused or taken, it stays, empty where the words go', function () {
  ['#', '##', '######'].forEach(function (marks) {
    var type = 'h' + marks.length;
    [['{++New++}', '', 'New'], ['{--Old--}', 'Old', '']].forEach(function (c) {
      var given = 'Before.\n\n' + marks + ' ' + c[0] + '\n\nAfter.';
      var r = read(given);
      assert.deepEqual([r.changes, r.plain], [1, 0], given);
      [false, true].forEach(function (taken) {
        var blocks = Core.parseWorkingMarkdown(r.text).blocks;
        var held = Marks.claim(blocks, Core.parseWorkingMarkdown(r.marked).blocks, Core);
        var after = Marks.settleSafely(blocks, held, taken, Core).blocks;
        [after, Core.readBlocks(Core.writeBlocks(after))].forEach(function (list) {
          assert.deepEqual(list.map(function (b) { return [b.type, b.variants[0]]; }), [['p', 'Before.'], [type, c[taken ? 2 : 1]], ['p', 'After.']], given);
        });
      });
    });
  });
});

test('the app\'s own export, read back, is the draft it was made from', function () {
  [
    '# Review\n\nThe plan is {quick || >fast} and {~~very~~} cheap[Says who?]{.marginnote}.\n',
    'A {quick || >fast} plan, { || >very} big.\n',
    '## {~~Gone~~} title\n\n- one {a || >b}\n- {~~two~~}\n\n> {c || >d} said\n',
    '| Name | Role |\n|---|---|\n| {Ann || >Bea} | {~~cook~~} |\n'
  ].forEach(function (md) {
    var out = Critic.markdown(Core.parseWorkingMarkdown(md), Core);
    var back = Core.parseWorkingMarkdown(CriticFile.read(out, Core).text);
    assert.equal(Critic.markdown(back, Core), out, out);
    assert.equal(Core.serializeWorkingMarkdown(back), Core.serializeWorkingMarkdown(Core.parseWorkingMarkdown(md)));
  });
  assert.equal(text('A {~~quick~>fast~~}{>>Another take: rapid<<} plan.\n'), 'A {quick || >fast}[Another take: rapid]{.marginnote} plan.\n', 'in one from before there were tags, a third take is a note');
});

test('a comment or a highlight never costs a block its kind: one that would is left as typed, and counted', function () {
  ['{>>c<<}# Title', '{>>c<<}- item', '{>>c<<}> quote', '---{>>c<<}', '{==# ==}Title', '#{>>c<<} Title',     '1. a\n\n{>>c<<}\n\n2. b', ':::ghost\n{>>c<<}\n:::', 'Said {quick || {>>c<<}fast}.', '| a | b |\n|---|---|\n| c{>>x | y<<} | d |', '[Some {>>c<<}words]{.newthought} here'].forEach(function (md) {
    assert.deepEqual([read(md).text, read(md).plain, read(md).comments], [md, 1, 0]);
  });
  assert.deepEqual([read('3.\n{>>c<<}').plain, read('-\n{==b==}').plain], [1, 1], 'saved, the line under it would make it an item');
  var all = read('{>>All of it<<}\n\n# {>>a<<}Title{>>b<<}\n\n- {>>c<<}item\n> q{==w==}\n\n{>>d<<}\n```\nx\n```\n');
  assert.deepEqual([all.comments, all.plain], [6, 0]);
  assert.deepEqual(blocksOf(all.text).map(function (b) { return b.type; }), ['p', 'h1', 'ul', 'quote', 'p', 'code'], 'one that can stand where it is, a paragraph of its own before code, is read');
});

test('marks round a code block and straight after one are read, or counted', function () {
  [
    ['A\n\n{++\n```js\ncode\n```\n++}\n\n{--y--}', 'A\n\n{++\n```js\ncode\n```\n++}\n\n{~~y~~}', 1],
    ['```\nx\n```{++\n\nNew paragraph.++}', '```\nx\n```\n\n{ || >New paragraph.}', 0],
    ['```\nx\n```{>>why<<}\n\nB {--b--}', '```\nx\n```\n\n{>>why<<}\n\n\n\nB {~~b~~}', 1],
    ['{++a++}```\nx\n```', '\n\n{++a++}\n\n```\nx\n```', 1],
    ['A\n\n```\nx\n```{++```\ny\n```++}', 'A\n\n```\nx\n```\n\n````\n{++```\ny\n```++}\n````\n\n', 1],
    ['Never closed\n\n```\nx {++a++}', 'Never closed\n\n```\nx {++a++}', 1]
  ].forEach(function (c) {
    assert.deepEqual([text(c[0]), read(c[0]).plain], [c[1], c[2]]);
  });
});

test('a mark in the app\'s own take, ghost or note is left to the letter', function () {
  ['{quick||{==fast==}}', '{quick || >{==fast==} car}', '{~~gone {>>c<<}~~} x', '^[a {==b==}] c', '{~~a w{++b~~} c {~~d++}e~~}'].forEach(function (md) {
    assert.deepEqual([read(md).text, read(md).plain, Read.found(read(md))], [md, 1, true]);
  });
  assert.equal(text('{=={a || >b}==} c'), '{a || >b}[The words before this were highlighted]{.marginnote} c', 'one round them is read');
  assert.equal(settled('{--{~~gone~~} was--} c', false), '{~~gone~~} was c', 'and one that strikes a ghost');
  assert.equal(settled('{--{~~gone~~} was--} c', true), 'c');
  assert.equal(settled('A {{--a || >b--}} c', false), 'A {a || >b} c', 'or all the words of a take');
  assert.equal(read('{--{~~gone~~} } || was--}').plain, 1, 'the writer\'s ghost is no mark of the reviewer\'s');
});

test('the mark of a heading, item or quote goes with the words only when it is the reviewer\'s', function () {
  function left(md, taken) { return settledBlocks(md, taken).map(function (b) { return b.type + ':' + b.variants[0] + (b.start ? ' from ' + b.start : ''); }); }
  assert.deepEqual(left('- {++new++}\n- b', false), ['ul:', 'ul:b'], 'the writer\'s empty item stays');
  assert.deepEqual(left('{++- new\n++}- b', false), ['ul:b']);
  assert.deepEqual(left('{--# Title--}\n\nText', true), ['p:Text']);
  assert.deepEqual(left('# {--Title--}\n\nText', true), ['h1:', 'p:Text']);
  assert.deepEqual(left('{++- new++}{>>why<<}\n- b', false), ['p:[why]{.marginnote}', 'ul:b'], 'a comment on it stays, a paragraph');
  assert.deepEqual(left('1. a\n{--2. b--}\n3. c', true), ['ol:a', 'ol:c']);
  assert.deepEqual(left('1. a\n\n{--Para.--}\n\n2. b', true), ['ol:a', 'ol:b'], 'the number the list now gives it');
  assert.equal(read('{--1. a--}\n2. b').plain, 1, 'taken, the list would start at 2, which the app can\'t keep');
});

/** Picks made up from a seed, the same every run. */
function maker(seed) {
  return function (list) {
    seed = (seed * 1103515245 + 12345) % 2147483648;
    return list[Math.floor(seed / 65536) % list.length];
  };
}

test('made-up text of openers and closers: every letter is still there, and without a mark in balance nothing moves', function () {
  var pick = maker(5);
  for (var i = 0; i < 3000; i += 1) {
    var given = '';
    for (var k = 0; k < 9; k += 1) given += pick(['{--}', '{++}', '{==}', '{++', '{--', '{~~', '{>>', '{==', '++}', '--}', '~~}', '<<}', '==}', '~>', ' ', 'a', 'b c', '`', '$', '\n\n', '{', '}', '||']);
    var r = read(given);
    if (!Read.found(r)) assert.equal(r.text, given);
    var kept = r.text.replace(/\[The [^\]]* were highlighted\]\{\.marginnote\}/g, '').replace(/\{\.marginnote\}/g, '');
    ['a', 'b', 'c'].forEach(function (c) { assert.ok(kept.split(c).length >= given.split(c).length, given + ' → ' + r.text); });
    settled(given, true);
  }
});

test('a long text of marks that never close is read, and so is one of many that do', function () {
  var md = new Array(30000).join('{++ {-- {>> ') + new Array(30000).join('~~} ');
  assert.equal(text(md), md);
  assert.equal(read(new Array(500).join('One {++two++} three.\n\n')).changes, 499);
  var long = read(new Array(5001).join('one {++two++} three '));
  assert.equal(long.changes, 5000, 'in one paragraph');
  var blocks = blocksOf(long.text);
  var held = Marks.claim(blocks, blocksOf(long.marked), Core);
  assert.equal(Marks.count(Marks.follow(held, [Object.assign({}, blocks[0], { variants: ['x' + blocks[0].variants[0]] })], Core)), 5000, 'and followed');
  var never = read('{++```js\ncode\n```++}\n\n' + new Array(501).join('One {++two++} three.\n\n'));
  assert.deepEqual([never.changes, never.plain, never.moved], [500, 1, 1], 'nothing is swallowed by code left open');
  assert.equal(read(new Array(3001).join('{++') + 'x' + new Array(3001).join('++}')).plain, 3000, 'one in another, however deep');
  assert.equal(read(new Array(101).join('{==') + 'x' + new Array(101).join('==}')).plain, 100);
  assert.equal(read('{++a' + new Array(50001).join(' ') + 'b++}' + new Array(50001).join(' ') + '{--c--}').changes, 2);
  assert.equal(read('{++ ' + new Array(20001).join('` \\ $ ')).plain, 0);
});

test('a comment that never closes is counted and costs nothing after it', function () {
  var open = read('A{>>note<} end.\n\n## H\n\nMore {++x++}.');
  assert.deepEqual([open.text, open.changes, open.plain], ['A{>>note<} end.\n\n## H\n\nMore { || >x}.', 1, 1]);
  var later = read('A{>>note<} end.\n\n## H\n\nMore{>>why<<}.');
  assert.deepEqual([later.text, later.comments, later.plain], ['A{>>note<} end.\n\n## H\n\nMore[why]{.marginnote}.', 1, 1], 'not closed by a later one\'s end');
  var gap = read('A{>>one\n\ntwo<<} b {--c--}');
  assert.deepEqual([gap.text, gap.plain], ['A{>>one\n\ntwo<<} b {~~c~~}', 1], 'nor across a blank line');
});

test('a mark left as typed never changes the kind of the writer\'s other blocks: it goes on lines of its own, and is said to have moved', function () {
  function kinds(md) { return blocksOf(read(md).text).map(function (b) { return b.type; }); }
  [
    ['{>>c<<}\n| a | b |\n|---|---|\n| c | d |\n\nAfter.', ['p', 'table', 'p'], '{>>c<<}'],
    ['```\nx\n```{>>why<<}\n\n# After {--b--}', ['code', 'p', 'h1'], '{>>why<<}'],
    ['```\nx\n```{>>why<<}', ['code', 'p'], '{>>why<<}'],
    ['A\n\n{++```js\ncode\n```++}\n\nB {--b--}', ['p', 'code', 'p'], '{++```js\ncode\n```++}'],
    ['{++\n```\ncode++}\n\n- d', ['code', 'ul'], '{++\n```\ncode++}'],
    ['{>>\n<<}\n---\n\nb', ['p', 'hr', 'p'], '{>>\n<<}']
  ].forEach(function (c) {
    var r = read(c[0]);
    assert.deepEqual(kinds(c[0]), c[1], r.text);
    assert.ok(r.text.indexOf(c[2]) !== -1, 'every letter of it: ' + r.text);
    assert.deepEqual([r.plain, r.moved], [1, 1], c[0]);
  });
  assert.equal(read('```\nx\n```{>>why<<}\n\nB {--b--}').changes, 1, 'and what is after it is read');
  assert.equal(read('{>>c<<}# Title').moved, 0, 'its own block is left as typed');
});

test('a mark left as typed is there to the letter once saved, and every block of the writer\'s with it, before it and after', function () {
  function saved(md) { return Core.serializeWorkingMarkdown(Core.parseWorkingMarkdown(read(md).text)); }
  [
    ['```js{>>is this right?<<}\nx\n```\n\nAfter.', '{>>is this right?<<}', 1, '```js\nx\n```'],
    ['```js {>>is this right?<<}\nx\n```', '{>>is this right?<<}', 1, '```js\nx\n```'],
    ['~~~{--py--}\nx\n~~~', '{--py--}', 0, '```{--py--}\nx\n```'],
    ['End.{++\n\nNew.\n\n++}Next', '{++\n\nNew.\n\n++}', 0, 'End.'],
    ['Above.\n:::alt [2]{>>why?<<}\nOne\n---\nTwo\n:::\n\nAfter.', '{>>why?<<}', 1, ':::alt [2]\nOne\n---\nTwo\n:::'],
    [':::alt [2]\nOne\n---\nTwo\n:::{>>why?<<}\n\nAfter.', '{>>why?<<}', 1, ':::alt [2]\nOne\n---\nTwo\n:::'],
    ['::: {.fullwidth}{>>why?<<}\nWide\n:::\n\nAfter.', '{>>why?<<}', 1, '::: {.fullwidth}\nWide\n:::'],
    [':::ghost{>>why?<<}\nGone\n:::\n\nAfter.', '{>>why?<<}', 1, ':::ghost\nGone\n:::'],
    ['Some text.\n{--\n---\n--}\nMore.', '{--\n---\n--}', 1, '```\n\n---\n\nMore.'],
    ['Some text.\n{--\n---\n--}\nMore.', '{--\n---\n--}', 1, 'Some text.\n\n'],
    [':::alt [2]\nOne{-- x\n---\nTwo\n::--}:{++a++}\n\n> Quote', '{-- x\n---\nTwo\n::--}', 2, '> Quote'],
    [':::ghost\nw{++1\n:::\n\n++}The end.', '{++1\n:::\n\n++}', 0, 'The end.']
  ].forEach(function (c) {
    assert.ok(saved(c[0]).indexOf(c[1]) !== -1, 'the mark, in ' + JSON.stringify(saved(c[0])));
    assert.ok(saved(c[0]).indexOf(c[3]) !== -1, 'the writer\'s, in ' + JSON.stringify(saved(c[0])));
    assert.deepEqual([read(c[0]).plain >= 1, read(c[0]).moved], [true, c[2]], c[0]);
  });
});

test('a mark left as typed never joins two of the writer\'s blocks: saved, and taken out, the text is the writer\'s, breaks and all', function () {
  [
    ['{>>why?<<}# Title\nBody text.', '# Title\nBody text.', '{>>why?<<}'],
    ['Intro:\n{>>why?<<}- one', 'Intro:\n- one', '{>>why?<<}'],
    ['End one.\n{--\nDelete me. --}Keep me.', 'End one.\n\nDelete me. Keep me.', '{-- Delete me. --}'],
    ['a\n{>>c<<}> q', 'a\n> q', '{>>c<<}'],
    ['a\n{>>c<<}***\nb', 'a\n***\nb', '{>>c<<}'],
    ['a\n{>>c<<}\nb', 'a\n\nb', '{>>c<<}']
  ].forEach(function (c) {
    var r = read(c[0]);
    var saved = Core.serializeWorkingMarkdown(Core.parseWorkingMarkdown(r.text));
    var without = Core.serializeWorkingMarkdown(Core.parseWorkingMarkdown(saved.split(c[2]).join('')));
    assert.ok(saved.indexOf(c[2]) !== -1 && r.moved > 0, c[0] + ' → ' + saved);
    assert.equal(without, Core.serializeWorkingMarkdown(Core.parseWorkingMarkdown(c[1])), c[0] + ' → ' + saved);
  });
  assert.equal(read('{>>why?<<}# Title\n\nBody text.').moved, 0, 'alone on its lines it can stay');
});

test('what is read is read again as it is once saved, taken or refused, its notes in it', function () {
  function reloads(blocks) { return Marks.reloads(blocks, Core); }
  [
    '| a {--|--}{>>no need<<}\n|---|\n| b |', '| a | b {++|++}{>>close the row<<}\n|---|---|\n| c | d |', '- a\n{++- b++}{>>c<<}\n    - d',
    '- a\n{>>c<<}\n    - d', '1. a\n{++2. b++}{>>c<<}\n3. d'
  ].forEach(function (md) {
    var r = read(md);
    var blocks = blocksOf(r.text);
    var held = Marks.claim(blocks, blocksOf(r.marked), Core);
    assert.ok(reloads(blocks), 'as read: ' + r.text);
    [false, true].forEach(function (taken) { assert.ok(reloads(Marks.settle(blocks, held, taken, Core).blocks), taken + ': ' + r.text); });
  });
});

test('a ghost of the writer\'s on a fence\'s line is no mark never closed; one on a line that is a fence once marks are out is', function () {
  assert.equal(read('{~~w~{>>x ```<<}~}').plain + read('{~~w~{>>x ```<<}~}').comments, 1);
  var r = read('``{==`==}js {--k1z why\ncode\n```');
  assert.ok(Core.serializeWorkingMarkdown(Core.parseWorkingMarkdown(r.text)).indexOf('{--k1z why') !== -1, r.text);
  assert.ok(r.plain >= 1);
});

test('where the whole does not hold, the stretch it fails at is left; then all; then nothing is touched', function () {
  function stretches(n) { return Array.from({ length: n }, function () { return { units: [{ plain: false }, { plain: true }] }; }); }
  function reads(list) { return list.map(function (x) { return x.units[0].plain ? '-' : 'r'; }).join(''); }
  function fallen(n, holds) {
    var list = stretches(n);
    var fell = Read.fallBack(list, function () { return holds(reads(list)); });
    assert.ok(list.every(function (x) { return x.units[1].plain; }), 'one left before stays so');
    return [fell, reads(list)];
  }
  assert.deepEqual(fallen(5, function () { return true; }), ['', 'rrrrr']);
  assert.deepEqual(fallen(5, function (is) { return is[1] === '-' && is[4] === '-'; }), ['some', 'r-rr-']);
  assert.deepEqual(fallen(1, function (is) { return is === '-'; }), ['some', '-']);
  assert.deepEqual(fallen(9, function (is) { return is.indexOf('r') === -1; }), ['none', '---------']);
  assert.equal(fallen(3, function () { return false; })[0], 'typed');
});

test('a comment after a row\'s last pipe is a note in the last cell', function () {
  function rows(md) { return blocksOf(read(md).text)[0].variants[0].split('\n'); }
  assert.deepEqual(rows('| a | b |\n|---|---|\n| c | d |{>>why<<}\n| e | f | {>>so<<}{>>and<<}').map(function (row) { return row.trim(); }), ['| a | b |', '|---|---|', '| c | d[why]{.marginnote} |', '| e | f[so]{.marginnote}[and]{.marginnote} |']);
  assert.equal(rows('| a | b |{>>why<<}\n|---|---|\n| c | d |')[0], '| a | b[why]{.marginnote} |');
  assert.equal(read('a |{>>why<<} b\n\nor |{>>so<<}').text, 'a |[why]{.marginnote} b\n\nor |[so]{.marginnote}');
});

test('a highlight and the comment said of it are read or left as one, and counted', function () {
  var table = '| a | b |\n|---|---|\n';
  var row = read(table + '{==| c | d |==}{>>w<<}');
  assert.deepEqual([row.text, row.comments, row.plain], [table + '| c | d[w]{.marginnote} |', 1, 0]);
  assert.equal(read(table + '| c | {==d |==}{>>w<<}{>>x<<}\n| e | f |').text, table + '| c | d[w]{.marginnote}[x]{.marginnote} |\n| e | f |');
  assert.equal(read('It {==is ==}{>>w<<}so.').text, 'It is [w]{.marginnote}so.');
  assert.equal(read('It {==is {++not++}==}{>>w<<}{--so--}.').text, 'It is { || >not}[w]{.marginnote}{~~so~~}.');
  [table + '{==| c | d |==}{>>w | x<<}', 'It {==is==}{>> <<} so.', '# T\n\n{==# ==}{>>w<<}U'].forEach(function (md) {
    var r = read(md);
    if (r.plain) assert.deepEqual([r.plain, r.text.indexOf('{==') !== -1, r.text.indexOf('{>>') !== -1], [2, true, true], md + ' → ' + r.text);
    else assert.ok(!/\{[=>]/.test(r.text) && !/\| *\[/.test(r.text), r.text);
  });
});

test('a file whose marks can\'t be read safely is put in as typed, and says so', function () {
  var words = Read.words({ changes: 0, comments: 0, plain: 3, moved: 0, unsafe: true }, 0);
  assert.equal(words, 'This file has a reviewer’s kind of marks in it, but they could not be read safely, so it is exactly as typed: 3 marks.');
  assert.equal(Read.settledWords(2, true, 0, 1), 'Took 2 changes; 1 change is left for you to do by hand, since once saved it would change the text round it');
  assert.equal(Read.settledWords(5, true, 0, 1, 1), 'Took 5 changes; 1 change is left for you to do by hand, since once saved it would change the text round it; 1 more is left unchecked, since there were too many to check: choose it by hand');
  assert.equal(Read.settledWords(0, true, 0, 20, 3), '20 changes are left for you to do by hand, since once saved they would change the text round them; 3 more are left unchecked, since there were too many to check: choose them by hand');
  assert.equal(Read.settledWords(0, false, 0, 2), '2 changes are left for you to do by hand, since once saved they would change the text round them');
});

test('a long mark left as typed is found again, however many words it has', function () {
  var words = new Array(20001).join('word\n');
  var r = read('# T\n\n{--' + words + '{++x++}--} End.\n\nMore {--y--}.');
  assert.deepEqual([r.changes, r.plain], [1, 2]);
});

test('a mark never closed is kept to the letter too', function () {
  [
    ['```js {>>is this right\ncode\n```', '{>>is this right', '```js\ncode\n```'],
    [':::alt [2]{>>why\nOne\n---\nTwo\n:::', '{>>why', ':::alt [2]\nOne\n---\nTwo\n:::'],
    ['```js {++is this right\ncode\n```', '{++is this right', '```js\ncode\n```'],
    [':::ghost {--why\nOne\n:::', '{--why', ':::ghost\nOne\n:::']
  ].forEach(function (c) {
    var r = read(c[0]);
    var saved = Core.serializeWorkingMarkdown(Core.parseWorkingMarkdown(r.text));
    assert.ok(saved.indexOf(c[1]) !== -1 && saved.indexOf(c[2]) !== -1, c[0] + ' → ' + saved);
    assert.deepEqual([r.plain, r.moved], [1, 1]);
  });
  assert.equal(read('A{>>note<} end.').moved, 0);
});

test('thousands of marks with no blank line between them are moved to the end together', function () {
  var given = new Array(3001).join('{>>c<<}\n| a | b |\n|---|---|\n| c | d |\n');
  var r = read(given);
  assert.deepEqual([r.plain, r.moved, r.far], [3000, 3000, 'end']);
  assert.equal(blocksOf(r.text).filter(function (b) { return b.type === 'table'; }).length, blocksOf(given.replace(/\{>>c<<\}/g, '')).length);
});

/** In a process of its own, where it can count: ten times the marks, how many times the work. The same on any machine. */
function growth() {
  var path = require('node:path');
  function measure(Core, Read) {
    var work = 0; // the letters parsed and the things in lists gone through
    ['forEach', 'map', 'filter', 'some', 'every', 'reduce', 'findIndex', 'concat'].forEach(function (name) {
      var own = Array.prototype[name];
      Object.defineProperty(Array.prototype, name, { value: function () { work += this.length; return own.apply(this, arguments); } });
    });
    var parse = Core.parseWorkingMarkdown;
    Core.parseWorkingMarkdown = function (text) { work += text.length; return parse.apply(this, arguments); };
    function counted(n) {
      work = 0;
      var moved = Read.read('{>>c<<}\n| a | b |\n|---|---|\n| c | d |\n\n'.repeat(n), Core).moved;
      return moved === n ? work : NaN;
    }
    console.log(counted(5000) / counted(500));
  }
  var src = path.join(__dirname, '..', 'src');
  var code = '(' + measure + ')(' + ['core.js', 'critic-read.js'].map(function (f) { return 'require(' + JSON.stringify(path.join(src, f)) + ')'; }).join(', ') + ')';
  return Number(require('node:child_process').execFileSync(process.execPath, ['-e', code], { encoding: 'utf8' }));
}

test('marks on lines of their own are placed in work that grows with the draft, not with its square', function () {
  var times = growth();
  assert.ok(times < 50, 'ten times the marks in ' + times.toFixed(1) + ' times the work'); // 28; 81 when each mark looked at all the others
});

/** Long texts of each kind that was once slow, `n` pieces long; the size measured first beside each. */
var LONG = {
  'marks that never close': [600, function (n) { return '{++ {-- {>> '.repeat(n) + '~~} '.repeat(n); }],
  'a mark in each paragraph': [200, function (n) { return 'One {++two++} three.\n\n'.repeat(n); }],
  'marks in one paragraph': [500, function (n) { return 'one {++two++} three '.repeat(n); }],
  'marks after code left open': [100, function (n) { return '{++```js\ncode\n```++}\n\n' + 'One {++two++} three.\n\n'.repeat(n); }],
  'marks one in another': [300, function (n) { return '{++'.repeat(n) + 'x' + '++}'.repeat(n); }],
  'spaces': [5000, function (n) { return '{++a' + ' '.repeat(n) + 'b++}' + ' '.repeat(n) + '{--c--}'; }],
  'ticks, slashes and dollars': [2000, function (n) { return '{++ ' + '` \\ $ '.repeat(n); }],
  'odd letters in a comment': [2000, function (n) { return '{>>' + '$&*(['.repeat(n) + '<<}\n| a |\n|---|'; }],
  'tables with no blank line between them': [300, function (n) { return '{>>c<<}\n| a | b |\n|---|---|\n| c | d |\n'.repeat(n); }],
  // The writer's own, tagged (ADR 0092), and tags that agree with nothing.
  'tagged takes and ghosts': [1500, function (n) { return 'A {~~quick~>fast~~}{>>wo:take 2/2 fqtu3n<<} b {--very--}{>>wo:ghost 0x5hav<<}\n\n'.repeat(n); }],
  'tagged in one paragraph': [1000, function (n) { return 'A {~~quick~>fast~~}{>>wo:take 2/2 fqtu3n<<} b '.repeat(n); }],
  'an export of a draft with takes and ghosts': [500, function (n) { return globalThis.WriteOnCritic.markdown(globalThis.WriteOnCore.parseWorkingMarkdown('A {quick || >fast} b {~~very~~}\n\n'.repeat(n)), globalThis.WriteOnCore); }],
  'tags alone': [300, function (n) { return '{--a '.repeat(n) + 'b--}{>>wo:ghost aaaaaa<<}\n\n{>>wo:block aaaaaa<<} '.repeat(n); }],
  'takes over tags of blocks that are gone': [100, function (n) { return 'A {~~x~>y~~}{>>wo:take 2/2 aaaaaa<<}\n\n{>>wo:block aaaaaa<<}\n\n'.repeat(n); }],
  'tags of blocks with takes that are gone': [100, function (n) { return 'A {++x++} b\n\n{>>wo:block aaaaaa 0::::alt%0a;8:b<<}\n\n'.repeat(n); }],
  'tables changed over their tags': [60, function (n) { return '| a | b |\n|---|---|\n| c | {++d++} |\n\n{>>wo:block aaaaaa<<}\n\n'.repeat(n); }]
};
/** Those of them that are like a file a reviewer sends back: what each letter of any other may cost is said against the cheapest of these. */
var ORDINARY = ['a mark in each paragraph', 'marks in one paragraph', 'tagged takes and ghosts', 'an export of a draft with takes and ghosts'];
var MOST_A_LETTER = 40; // times that

test('ten times as long a text takes some ten times the work, never a hundred, and no kind of text many times the work of another for its length', function () {
  // Work against work in the same process, so that a slow or busy machine decides nothing.
  function measure(Core, Read, LONG) {
    function work(md, times) {
      var least = Infinity;
      for (var i = 0; i < times; i += 1) {
        var from = process.cpuUsage();
        Read.read(md, Core);
        var used = process.cpuUsage(from);
        least = Math.min(least, used.user + used.system);
      }
      return least;
    }
    var grown = {};
    var letter = {}; // the work for each letter of the long one
    Object.keys(LONG).forEach(function (kind) {
      var n = LONG[kind][0];
      var make = LONG[kind][1];
      work(make(n), 1); // the code warm
      var long = make(10 * n);
      var most = work(long, 2);
      grown[kind] = most / work(make(n), 4);
      letter[kind] = most / long.length;
    });
    console.log(JSON.stringify({ grown: grown, letter: letter }));
  }
  var modules = ['core', 'critic-file'].map(function (name) { return 'require(' + JSON.stringify(require('node:path').join(__dirname, '..', 'src', name + '.js')) + ')'; });
  var long = '{' + Object.keys(LONG).map(function (kind) { return JSON.stringify(kind) + ': [' + LONG[kind][0] + ', ' + LONG[kind][1] + ']'; }).join(', ') + '}';
  var code = '(' + measure + ')(' + modules.concat(long).join(', ') + ')';
  // The time limit is only a guard against a hang, many times what a slow machine needs.
  var measured = JSON.parse(require('node:child_process').execFileSync(process.execPath, ['-e', code], { encoding: 'utf8', timeout: 600000 }));
  var grown = measured.grown;
  var least = Math.min.apply(null, ORDINARY.map(function (kind) { return measured.letter[kind]; }));
  if (process.env.CRITIC_DRAFTS) console.log(JSON.stringify({ least: least, measured: measured }));
  Object.keys(LONG).forEach(function (kind) {
    assert.ok(grown[kind] < 30, kind + ': ' + grown[kind].toFixed(1) + ' times the work'); // 2 to 14; 93 for the odd letters when each looked at all the rest
    var times = measured.letter[kind] / least;
    assert.ok(times < MOST_A_LETTER, kind + ': ' + times.toFixed(1) + ' times the work a letter'); // up to 11; some 100 for the tags alone when each looked at the 200 lines above it once for every one of them
  });
});

test('a comment is a margin note, whatever its words', function () {
  assert.equal(text('{~~quick~>fast~~}{>>Another take: I would cut this<<}'), '{quick || >fast}[Another take: I would cut this]{.marginnote}');
});

test('a mark in code, or that cuts code, is left as typed and counted', function () {
  [
    ['`npm {--i--}{++install++}`', 2], ['`foo{--`--}', 1], ['```js{--\nw3\n\nw4\n```--}w8', 1], ['`{==`{++,++}==}', 2], ['`{++a++}`', 1], ['```\n{++a++}\n```\n\nb', 1],
    ['{--see `--}` here--} now', 1], ['a {++b `c++} d`', 1]
  ].forEach(function (c) {
    assert.deepEqual([text(c[0]), read(c[0]).plain, read(c[0]).changes], [c[0], c[1], 0]);
  });
  assert.deepEqual([read('`a\n{++b++} c`').plain, read('`a\n{++b++} c`').changes], [1, 0]);
  assert.equal(text('Use {++`npm`++} {--or `yarn`--}{>>a ` tick<<} `x`.'), 'Use { || >`npm`} {~~or `yarn`~~}[a ` tick]{.marginnote} `x`.', 'code whole in a mark is read');
});

test('it is said in plain words', function () {
  function said(changes, comments, left) { return Read.words({ changes: changes, comments: comments, plain: left }); }
  var each = ' Each change is a take or ghosted words: click one to choose. Take all and Refuse all settle every change here, your own takes and ghosted words too if this came from your export.';
  assert.equal(said(1, 0, 0), 'Marks in this file: 1 change.' + each);
  assert.equal(said(0, 2, 1), 'Marks in this file: 2 comments. Comments are margin notes, which are published with the draft. 1 mark couldn’t be read, so it is in the text as typed.');
  assert.equal(said(2, 0, 2), 'Marks in this file: 2 changes.' + each + ' 2 marks couldn’t be read, so they are in the text as typed.');
  assert.equal(Read.words(read('A {++b++}'), 0, true), 'Marks in what you pasted: 1 change.' + each);
  assert.equal(Read.words(read('A `{++b++}`'), 0, true), 'What you pasted has a reviewer’s kind of marks in it. 1 mark couldn’t be read, so it is in the text as typed.');
  assert.match(Read.words(read('{~~a~>b~~}{>>Another take: c<<}'), 0), /published with the draft\. One that starts “Another take” or “Other takes” holds more wordings of the take before it\.$/);
  function now(changes, comments, unsure) { return Read.words({ changes: 3, comments: 2, plain: 0 }, unsure || 0, false, { changes: changes, comments: comments }).split('. ')[0]; }
  assert.equal(now(3, 2), 'Marks in this file: 3 changes and 2 comments');
  assert.equal(now(1, 1), 'Marks in this file: 1 change left and 1 comment');
  assert.equal(now(0, 2), 'Marks in this file: no changes left and 2 comments');
  assert.equal(now(0, 0), 'Marks in this file: no changes left.');
  assert.equal(Read.words({ changes: 0, comments: 2, plain: 0 }, 0, false, { changes: 0, comments: 0 }), 'Marks in this file: no comments left.');
  assert.equal(Read.words({ changes: 4, comments: 0, plain: 0 }, 1, false, { changes: 3, comments: 0 }), 'Marks in this file: 3 changes left.' + each + ' 1 can’t be told from your own marks now, so Take all and Refuse all leave it for you to choose.');
  assert.equal(Read.hiddenWords(1), '1 change left to choose. The command “Reviewer’s marks” brings this back');
  assert.match(Read.words({ changes: 3, comments: 0, plain: 0 }, 1), /from your export\. 1 can’t be told from your own marks now, so Take all and Refuse all leave it for you to choose\.$/);
  assert.match(Read.words({ changes: 3, comments: 0, plain: 0 }, 2), / 2 can’t .* leave them for you/);
  function moved(n, of) { return Read.words({ changes: 0, comments: 0, plain: of, moved: n }).split('as typed.')[1]; }
  assert.equal(moved(1, 1), ' It was moved to lines of its own, so that what is around stays as it was.');
  assert.equal(moved(2, 2), ' They were moved to lines of their own, so that what is around stays as it was.');
  assert.equal(moved(1, 2), ' 1 of them was moved to lines of its own, so that what is around stays as it was.');
  assert.equal(moved(2, 3), ' 2 of them were moved to lines of their own, so that what is around stays as it was.');
  assert.equal(moved(0, 3), '');
  assert.equal(Read.settledWords(3, true, 0), 'Took 3 changes');
  assert.equal(Read.settledWords(1, false, 2), 'Refused 1 change; 2 changes are left for you to choose');
  assert.equal(Read.settledWords(0, true, 1), '1 change is left for you to choose');
  assert.equal(Read.settledWords(0, true, 0), 'No changes are left to choose');
});
