'use strict';

// A reviewer's CriticMarkup read back in (stream #259, slice K7: EN-05; ADR 0079): each mark as the
// take, ghost or margin note the app has for it, what can't be one left as typed and counted, all of
// them taken or refused at once, and the app's own export read back as the draft it was made from.
// Made-up drafts, held to the letter: critic-exact.test.js.
var test = require('node:test');
var assert = require('node:assert/strict');
var Core = require('../src/core.js');
var Critic = require('../src/critic-markup.js');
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
  assert.equal(text('It is {==cheap ==}.\n'), 'It is cheap[The reviewer highlighted the words before this]{.marginnote} .\n');
  var all = read('{~~a~>b~~} {++c++} {--d--} {>>e<<} {==f==}');
  assert.deepEqual([all.changes, all.comments, all.plain], [3, 2, 0]);
  assert.equal(Read.found(all), true);
});

test('what is not a mark in balance is text, exactly as typed', function () {
  [
    '', 'Plain.\r\n', '{a || >b} and {~~gone~~}.\n', '{ + + }\n', '{++++} {>><<}',
    'In 1990{--}1995 and 2000{--}2005.', 'a {==} b {==} c', 'x {++} y {++} z {>>} w {~~} v {~~}', '{{-- a template --}}',
    'An {++ open mark.\n', 'closed ++} --} ~~} <<} ==}', 'A {-- b {++ c {>> e'
  ].forEach(function (md) {
    var r = read(md);
    assert.equal(r.text, md);
    assert.equal(r.marked, md);
    assert.equal(Read.found(r), false, md);
  });
  assert.equal(read(null).text, '');
  ['A {++ b {-- c ++} d', 'A {-- b {++ c --} d {>> e', 'a \uE010 b {++c++}'].forEach(function (md) {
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
  assert.equal(text('{--see `--}` here--} now'), '{~~see `--}` here~~} now', 'a closer in code closes nothing');
  assert.equal(text('{--a\n\n```\n--}\n```\n\nb'), '{--a\n\n```\n--}\n```\n\nb');
  [['`{++a++}`', 0], ['```\n{++a++}\n```', 0], ['\\{++a++}', 0], ['$$\n{--a--}\n$$', 1], ['$x = {~~2~>3~~}$', 1], ['$x^{++}$', 0], ['Body.\n\n<!-- overflow -->\n\n{++a card++}\n', 1],
    ['Body.\n\n<!-- overflow-notes -->\n\n{>>a card<<}\n', 1]].forEach(function (c) {
    assert.equal(read(c[0]).plain, c[1], 'in code it is no mark; in maths and the Overflow it is one, counted: ' + c[0]);
  });
});

test('a space that belongs to one wording only is settled with it', function () {
  assert.equal(text('A{++ very++} big plan.'), '{A || >A very} big plan.');
  assert.equal(text('ropes{~~,~> and~~} nets'), '{ropes, || >ropes and} nets');
  assert.equal(text('(a){~~,~> and~~} b'), '(a){~~,~~}{~~ and~~}[The reviewer added the ghosted words before this]{.marginnote} b', 'no word beside it to take in');
  [
    ['A{++ very++} big plan.', 'A big plan.', 'A very big plan.'],
    ['A {++very++} big plan.', 'A  big plan.', 'A very big plan.'],
    ['Il dit {++bien++}: oui', 'Il dit : oui', 'Il dit bien: oui'],
    ['use {++the++}.NET', 'use .NET', 'use the.NET'],
    ['_u_{--_u_--}', '_u__u_', '_u_'],
    ['**a**{++**b**++} {a||b}  c', '**a** {a||b}  c', '**a****b** {a||b}  c'],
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
  assert.equal(text('{~~gone~>~~}{~~~>come~~}'), '{~~gone~~}{ || >come}');
});

test('what a take can\'t hold is ghosted with a note, and settled as the rest are', function () {
  var add = read('Say {++a || b++} now.');
  assert.equal(add.text, 'Say {~~a || b~~}[The reviewer added the ghosted words before this]{.marginnote} now.');
  assert.deepEqual([add.changes, add.ghosted, add.plain], [1, 1, 0]);
  assert.equal(settled('Say {++a || b++} now.', true), 'Say a || b now.');
  assert.equal(settled('Say {++a || b++} now.', false), 'Say  now.');
  assert.equal(settled('Say {~~a } b~>c } d~~} now.', true), 'Say c } d now.');
  assert.equal(settled('Say {~~a } b~>c } d~~} now.', false), 'Say a } b now.');
  assert.equal(settled('{~~#g:a~>b~~} c', false), '#g:a c', 'not taken for a linked take');
});

test('a mark that can\'t be read, or holds others, is left as typed and counted, never in silence', function () {
  [
    ['{--Before.\n\n---\n\nAfter.--}', 1], ['{~~| a |\n|---|~>Words.~~}', 1], ['{++\n```\ncode\n```\n++}', 1],
    ['{++# ++}Costs this year', 1], ['{~~# ~>## ~~}Head', 1], ['{--> --}Quoted', 1], ['{--# --}Title', 1], ['{++- ++}item', 1], ['{~~- ~>1. ~~}item', 1],
    ['{++    ++}- item', 1], ['a\n{++b++}\nc', 1], ['So {~~one.\n\nTwo.~>three.~~}', 1],
    ['{++\n```\n{--code--}\n```++}', 1], ['{==\n```\ncode\n```\n==}', 1],
    ['End.{++\n\nNew.\n\n++}Next', 1], ['one{--\n\n--}two', 1],
    ['{++a {--b--} c++}', 2], ['{--a {>>b<<} c {++d++}--}', 3],
    ['{a || {++b++}} x', 1], ['^[n {++b++}] {>>c<<}', 1], ['{~~gone {++x++}~~}', 1], ['{>> <<} a', 1], ['A line\\{--\nand more--} b', 1], ['## {++New++}', 1]
  ].forEach(function (c) {
    var r = read(c[0]);
    assert.equal(r.plain, c[1], c[0]);
    assert.equal(r.text.indexOf(c[0].replace(/ \{>>c<<\}$/, '')), 0, 'as typed: ' + r.text);
  });
  var lit = read('It is {==some {++new++} text==}{>>c<<}.');
  assert.equal(lit.text, 'It is some { || >new} text[c]{.marginnote}.', 'marks in a highlight are read');
  assert.deepEqual([lit.changes, lit.comments, lit.plain], [1, 1, 0]);
  assert.equal(settled('[l {++b++}](http://x.y)', true), '[l b](http://x.y)', 'part of a link');
  var after = read('One {++1++}.\n\n{++```js\ncode\n```++}\n\nTwo {--2--}.');
  assert.equal(after.text, 'One { || >1}.\n\n{++```js\ncode\n```++}\n\nTwo {--2--}.', 'typed so, the code runs on: what is before it is read, the rest counted');
  assert.deepEqual([after.changes, after.plain], [1, 2]);
  assert.equal(read('```\na\n```\n\n{++```++} {++b++}').plain, 1);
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

test('a comment or a highlight never costs a block its kind: one that would is left as typed, and counted', function () {
  ['3.\n{>>c<<}', '-\n{==b==}', '{>>c<<}# Title', '{>>c<<}- item', '{>>c<<}> quote', '---{>>c<<}', '{==# ==}Title', '#{>>c<<} Title', '{>>c<<}\n| a | b |\n|---|---|\n| c | d |', '{>>c<<}```js\nx\n```', '```\nx\n```{>>c<<}',
    'a\n{>>c<<}\nb', '1. a\n\n{>>c<<}\n\n2. b', ':::ghost\n{>>c<<}\n:::', 'Said {quick || {>>c<<}fast}.', '| a | b |\n|---|---|\n| c{>>x | y<<} | d |', '[Some {>>c<<}words]{.newthought} here'].forEach(function (md) {
    assert.deepEqual([read(md).text, read(md).plain, read(md).comments], [md, 1, 0]);
  });
  var all = read('{>>All of it<<}\n\n# {>>a<<}Title{>>b<<}\n\n- {>>c<<}item\n> q{==w==}\n\n{>>d<<}\n```\nx\n```\n');
  assert.deepEqual([all.comments, all.plain], [6, 0]);
  assert.deepEqual(blocksOf(all.text).map(function (b) { return b.type; }), ['p', 'h1', 'ul', 'quote', 'p', 'code'], 'one that can stand where it is, a paragraph of its own before code, is read');
});

test('marks round a code block and straight after one are read, or counted', function () {
  [
    ['A\n\n{++\n```js\ncode\n```\n++}\n\n{--y--}', 'A\n\n{++\n```js\ncode\n```\n++}\n\n{~~y~~}', 1],
    ['```\nx\n```{++\n\nNew paragraph.++}', '```\nx\n```\n\n{ || >New paragraph.}', 0],
    ['```\nx\n```{>>why<<}\n\nB {--b--}', '```\nx\n```{>>why<<}\n\nB {--b--}', 2],
    ['{++a++}```\nx\n```\n\nB {--b--}\n\n```\ny\n```', '{++a++}```\nx\n```\n\nB {--b--}\n\n```\ny\n```', 2],
    ['{++a++}```\nx\n```{++```\ny\n```++}', '{++a++}```\nx\n```{++```\ny\n```++}', 2],
    ['Never closed\n\n```\nx {++a++}', 'Never closed\n\n```\nx {++a++}', 1]
  ].forEach(function (c) {
    assert.deepEqual([text(c[0]), read(c[0]).plain], [c[1], c[2]]);
  });
});

test('a mark in the app\'s own take, ghost or note is left to the letter', function () {
  ['{quick||{==fast==}}', '{quick || >{==fast==} car}', '{~~gone {>>c<<}~~} x', '^[a {==b==}] c', '{~~a w{++b~~} c {~~d++}e~~}'].forEach(function (md) {
    assert.deepEqual([read(md).text, read(md).plain, Read.found(read(md))], [md, 1, true]);
  });
  assert.equal(text('{=={a || >b}==} c'), '{a || >b}[The reviewer highlighted the words before this]{.marginnote} c', 'one round them is read');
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
  assert.deepEqual(left('{++- a } b++}\n- b', false), ['ul:b'], 'nor when it is ghosted');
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
    var kept = r.text.replace(/\[The reviewer [^\]]*\]\{\.marginnote\}/g, '').replace(/\{\.marginnote\}/g, '');
    ['a', 'b', 'c'].forEach(function (c) { assert.ok(kept.split(c).length >= given.split(c).length, given + ' → ' + r.text); });
    settled(given, true);
  }
});

test('a long text of marks that never close is read at once, and so is one of many that do', function () {
  var from = Date.now();
  var md = new Array(30000).join('{++ {-- {>> ') + new Array(30000).join('~~} ');
  assert.equal(text(md), md);
  assert.equal(read(new Array(500).join('One {++two++} three.\n\n')).changes, 499);
  var long = read(new Array(5001).join('one {++two++} three '));
  assert.equal(long.changes, 5000, 'in one paragraph');
  var blocks = blocksOf(long.text);
  var held = Marks.claim(blocks, blocksOf(long.marked), Core);
  assert.equal(Marks.count(Marks.follow(held, [Object.assign({}, blocks[0], { variants: ['x' + blocks[0].variants[0]] })], Core)), 5000, 'and followed');
  var never = read('{++```js\ncode\n```++}\n\n' + new Array(501).join('One {++two++} three.\n\n'));
  assert.deepEqual([never.changes, never.plain], [0, 501], 'swallowed by code left open');
  assert.equal(read('{++a' + new Array(50001).join(' ') + 'b++}' + new Array(50001).join(' ') + '{--c--}').changes, 2);
  assert.equal(read('{++ ' + new Array(20001).join('` \\ $ ')).plain, 0);
  assert.ok(Date.now() - from < 8000);
});

test('it is said in plain words', function () {
  function said(changes, comments, ghosted, left) { return Read.words({ changes: changes, comments: comments, ghosted: ghosted, plain: left }); }
  assert.equal(said(1, 0, 0, 0), 'A reviewer’s marks are in this draft: 1 change. Each change is a take or ghosted words: click one to choose.');
  assert.equal(said(0, 2, 0, 1), 'A reviewer’s marks are in this draft: 2 comments. Comments are margin notes; delete them before you publish. 1 mark couldn’t be read, so it is in the text as typed.');
  assert.equal(said(2, 0, 1, 2), 'A reviewer’s marks are in this draft: 2 changes. Each change is a take or ghosted words: click one to choose. 1 addition no take can hold is ghosted, with a note beside. 2 marks couldn’t be read, so they are in the text as typed.');
  assert.match(said(2, 0, 2, 0), /2 additions no take can hold are ghosted/);
  assert.match(Read.words({ changes: 3, comments: 0, ghosted: 0, plain: 0 }, 1), /click one to choose\. 1 can’t be told from your own marks now, so Take all and Refuse all leave it for you to choose\.$/);
  assert.match(Read.words({ changes: 3, comments: 0, ghosted: 0, plain: 0 }, 2), / 2 can’t .* leave them for you/);
  assert.equal(Read.settledWords(3, true, 0), 'Took 3 changes');
  assert.equal(Read.settledWords(1, false, 2), 'Refused 1 change; 2 changes are left for you to choose');
  assert.equal(Read.settledWords(0, true, 1), '1 change is left for you to choose');
  assert.equal(Read.settledWords(0, true, 0), 'No changes are left to choose');
});
