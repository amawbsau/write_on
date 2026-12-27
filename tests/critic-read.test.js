'use strict';

// A reviewer's CriticMarkup read back in (stream #259, slice K5: EN-05; ADR 0079): each mark as the
// take, ghost or margin note the app has for it, no words lost whatever the marks hold, all of them
// taken or refused at once, and the app's own export read back as the draft it was made from.
var test = require('node:test');
var assert = require('node:assert/strict');
var Core = require('../src/core.js');
var Critic = require('../src/critic-markup.js');
var Read = require('../src/critic-read.js');

function read(md) { return Read.read(md, Core); }
function text(md) { return read(md).text; }
function blocksOf(md) { return Core.parseWorkingMarkdown(md).blocks; }

/** The clean text once every mark is taken, or refused, with the margin notes left out. */
function settled(md, taken) {
  var review = read(md);
  var left = Read.settle(blocksOf(review.text), review.made, taken, Core);
  return left.blocks.map(function (b) { return Core.resolveInlineClean(b.variants[0]); }).join('\n');
}

test('each mark becomes what the app has for it', function () {
  assert.equal(text('The plan is {~~quick~>fast~~}.\n'), 'The plan is {quick || >fast}.\n');
  assert.equal(text('A {++very++} big plan.\n'), 'A { || >very} big plan.\n');
  assert.equal(text('It is {--very--} cheap.\n'), 'It is {~~very~~} cheap.\n');
  assert.equal(text('Cheap{>>Says who?<<}.\n'), 'Cheap[Says who?]{.marginnote}.\n');
  assert.equal(text('It is {==cheap==}{>>Is it?<<}.\n'), 'It is cheap[Is it?]{.marginnote}.\n');
  assert.equal(text('It is {==cheap==}.\n'), 'It is cheap[The reviewer highlighted the words before this]{.marginnote}.\n');
  var all = read('{~~a~>b~~} {++c++} {--d--} {>>e<<} {==f==}');
  assert.deepEqual([all.changes, all.comments, all.plain], [3, 2, 0]);
  assert.equal(Read.found(all), true);
});

test('text with no marks, and the app\'s own takes and ghosts, come back as they were', function () {
  ['', 'Plain.\r\n', '{a || >b} and {~~gone~~}.\n', 'An {++ open mark.\n', 'A {++ b {++ c.\n', '{ + + }\n'].forEach(function (md) {
    var r = read(md);
    assert.equal(r.text, md);
    assert.equal(Read.found(r), false);
  });
  assert.equal(read(null).text, '');
  assert.equal(text('{~~gone~~} then {~~a~>b~~}'), '{~~gone~~} then {a || >b}', 'a ghost beside a replacement');
});

test('code, maths, escapes and what is under the draft are not read', function () {
  ['`{++a++}`', '``{--a`b--}``', '```\n{++a++}\n```', '```js\n{--a--}', '~~~\n{>>a<<}\n~~~\n', '$x^{++}$ and $y^{++}$', '$$\n{--a--}\n$$', '\\{++a++}',
    'Body.\n\n<!-- overflow -->\n\n{++a card++}\n'].forEach(function (md) {
    assert.equal(text(md), md);
  });
  assert.equal(text('```\n{++a++}\n```\n{++b++}\n\n<!-- overflow -->\n\n{++c++}\n'), '```\n{++a++}\n```\n{ || >b}\n\n<!-- overflow -->\n\n{++c++}\n');
  assert.equal(text('It costs {~~$5~>$6~~} or `x` ```.'), 'It costs {$5 || >$6} or `x` ```.');
});

test('spaces inside a mark stay between the words', function () {
  assert.equal(text('A{++ very++} big plan.'), 'A { || >very} big plan.');
  assert.equal(settled('A{++ very++} big plan.', true), 'A very big plan.');
  assert.equal(settled('A{++ very++} big plan.', false), 'A big plan.');
  assert.equal(text('ropes{~~,~> and~~} nets'), '{ropes, || >ropes and} nets', 'the word before goes with a space only one has');
  assert.equal(text('(a){~~,~> and~~} b'), '(a) {, || >and} b', 'no word to take: the space stays outside');
  assert.equal(text('in{-- --}to and{++ ++}so'), 'in to and so', 'a space alone is nothing to choose between');
});

test('a mark over several paragraphs is one in each, inside its heading, item or quote', function () {
  assert.equal(text('{--One.\n\n## Two\n\n- three\n- four--}\n'), '{~~One.~~}\n\n## {~~Two~~}\n\n- {~~three~~}\n- {~~four~~}\n');
  assert.equal(text('End.{++\n\nNew one.\n\n> Quoted\n++}Next.'), 'End.\n\n{ || >New one.}\n\n> { || >Quoted}\nNext.');
  assert.equal(text('{--wrapped\nline--} and {--hard\\\nbreak--}, {--two  \nspaces--}'), '{~~wrapped line~~} and {~~hard\\\nbreak~~}, {~~two\\\nspaces~~}');
  assert.equal(text('{~~## Old~>## New~~}'), '## {Old || >New}');
  assert.equal(text('{~~One.\n\nTwo.~>Three.~~}'), '{~~One.~~}\n\n{~~Two.~~}\n\n{ || >Three.}');
  assert.equal(text('So {~~one.\n\nTwo.~>three.~~}'), 'So {~~one.~~}\n\n{~~Two.~~} { || >three.}');
  assert.equal(text('{~~gone~>~~}{~~~>come~~}'), '{~~gone~~}{ || >come}');
});

test('what a take can\'t hold stays as words, is counted, and is never misread', function () {
  var add = read('Say {++a || b++} now.');
  assert.equal(add.text, 'Say a || b[The reviewer added the words before this]{.marginnote} now.');
  assert.deepEqual([add.changes, add.plain], [0, 1]);
  var swap = read('Say {~~a } b~>c } d~~} now.');
  assert.equal(swap.text, 'Say {~~a } b~~}c } d[The reviewer added the words before this]{.marginnote} now.');
  assert.deepEqual([swap.changes, swap.plain], [1, 1]);
  assert.equal(text('{~~#g:a~>b~~}'), '{~~#g:a~~}{ || >b}', 'not taken for a linked take');
  var code = read('{--Before.\n\n```\ncode\n```--}\n');
  assert.equal(code.text, 'Before.\n\n```\ncode\n```\n');
  assert.equal(code.plain, 1);
  assert.equal(text('{~~| a |\n|---|~>Words.~~}'), '| a |\n|---|\n\n{ || >Words.}');
  assert.equal(text('{>><<}{>>two\nlines ] here<<}'), '[two lines ) here]{.marginnote}');
});

test('all at once: the reviewer\'s words, or the writer\'s, and nobody else\'s takes touched', function () {
  var md = '# {~~Old~>New~~} title\n\nA {++very++} big{--, slow--} plan{>>why?<<}.\n\n{--Gone.--}\n\n{++Come.++}\n';
  assert.equal(settled(md, true), 'New title\nA very big plan.\nCome.');
  assert.equal(settled(md, false), 'Old title\nA big, slow plan.\nGone.');
  var review = read('{~~a~>b~~} c');
  var blocks = blocksOf(review.text + ' {x || y} {~~z~~}\n\n```\n{a || >b}\n```\n\n| {a \\|\\| >b} |\n|---|\n\n| {a || >b} | k |\n|---|---|\n');
  blocks.push(Core.createBlock('p', ['']));
  var one = Read.settle(blocks, review.made, true, Core);
  assert.equal(one.blocks[0].variants[0], 'b c {x || y} {~~z~~}');
  assert.equal(one.blocks[1].variants[0], '{a || >b}', 'code is code');
  assert.equal(one.blocks[3].type, 'table');
  assert.match(one.blocks[3].variants[0], /\| b +\| k/);
  assert.equal(one.blocks.length, blocks.length, 'an empty paragraph of the writer\'s stays');
  assert.equal(blocks[0].variants[0], '{a || >b} c {x || y} {~~z~~}', 'the blocks given are not changed');
  // One already flipped by hand is still the reviewer's.
  assert.equal(Read.settle(blocksOf('{a || b} c'), review.made, true, Core).blocks[0].variants[0], 'b c');
  assert.equal(Read.settle(blocksOf('None here.'), review.made, true, Core).count, 0);
  var gone = read('{--All of it.--}');
  assert.deepEqual(Read.settle(blocksOf(gone.text), gone.made, true, Core).blocks.map(function (b) { return b.variants[0]; }), [''], 'a draft keeps a paragraph');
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

test('no words are lost, taken or refused, however the marks fall (made-up drafts)', function () {
  var seed = 7;
  function pick(list) {
    seed = (seed * 1103515245 + 12345) % 2147483648;
    return list[Math.floor(seed / 65536) % list.length];
  }
  var n = 0;
  function word() { n += 1; return pick(['', '', '', '*', '**', '`']) + 'w' + n + pick(['', '', ',', '.']); }
  function plain() { return word().replace(/[*`]/g, ''); }
  for (var i = 0; i < 400; i += 1) {
    var given = '';
    var yours = [];
    var theirs = [];
    n = 0;
    for (var k = 0; k < 8; k += 1) {
      var a = plain() + pick(['', ' ' + plain(), '\n\n' + plain(), '\n- ' + plain(), ' || ' + plain(), ' } ' + plain()]);
      var b = plain() + pick(['', ' ' + plain(), '\n\n' + plain()]);
      var kind = pick(['', '+', '-', '~', '>', '=']);
      var made = { '': a, '+': '{++' + a + '++}', '-': '{--' + a + '--}', '~': '{~~' + a + '~>' + b + '~~}', '>': '{>>' + a + '<<}', '=': '{==' + a + '==}' }[kind];
      given += made + pick([' ', ' ', '\n\n']);
      var inA = a.match(/w\d+/g);
      if (kind !== '>' && kind !== '+') yours = yours.concat(inA);
      if (kind !== '>' && kind !== '-') theirs = theirs.concat(kind === '~' ? b.match(/w\d+/g) : inA);
    }
    var all = given.match(/w\d+/g);
    all.forEach(function (w) { assert.match(text(given), new RegExp(w + '(?!\\d)'), w + ' lost from ' + given); });
    var review = read(given);
    if (review.plain) continue; // words a take can't hold are in the text either way
    assert.deepEqual(settled(given, true).match(/w\d+/g) || [], theirs, given);
    assert.deepEqual(settled(given, false).match(/w\d+/g) || [], yours, given);
  }
});

test('a long text of marks that never close is read at once', function () {
  var md = new Array(60000).join('{++ {-- {>> ');
  var from = Date.now();
  assert.equal(text(md), md);
  assert.ok(Date.now() - from < 2000);
});

test('it is said in plain words', function () {
  assert.equal(Read.words({ changes: 1, comments: 0, plain: 0 }), 'A reviewer’s marks are in this draft: 1 change. Each change is a take or ghosted words: click one to choose.');
  assert.equal(Read.words({ changes: 0, comments: 2, plain: 1 }), 'A reviewer’s marks are in this draft: 2 comments. Comments are margin notes; delete them before you publish. 1 change couldn’t be a take, so its words are in the text.');
  assert.equal(Read.words({ changes: 0, comments: 0, plain: 2 }), 'A reviewer’s marks are in this draft. 2 changes couldn’t be a take, so their words are in the text.');
  assert.equal(Read.settledWords(3, true), 'Took 3 changes');
  assert.equal(Read.settledWords(1, false), 'Refused 1 change');
});
