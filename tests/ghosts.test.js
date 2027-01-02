'use strict';

// Ghosted words as Markdown (src/ghosts.js, ADR 0098): whatever letters are typed or pasted in them, the mark
// holds and they read back as those letters.
var test = require('node:test');
var assert = require('node:assert/strict');
var Core = require('../src/core.js');
var Ghosts = require('../src/ghosts.js');
var random = require('./helpers/made-up-paragraphs.js').random;

/** The one ghost some Markdown is, or null. */
function ghostIn(md) {
  var tokens = Core.parseInlineTokens(md);
  return tokens.length === 1 && tokens[0].kind === 'ghost' ? tokens[0].text : null;
}

/** What the words in a ghost show; null when they hold a take, a note or another ghost. */
function shows(md) {
  var tokens = Core.parseInlineTokens(md);
  if (tokens.some(function (tok) { return tok.kind !== 'text'; })) return null;
  return tokens.map(function (tok) { return Core.parseInlineRuns(tok.value).map(function (r) { return r.text + (r.develop || ''); }).join(''); }).join('');
}

test('letters that would end the mark, make it a substitution, or begin a take or a note, read back as typed', function () {
  ['~~}', 'a ~~} b', '~~~}', '{', '}', '|', '||', '|||', '~', '{a || b}', '{~~b~~}', '~>', 'old~>new', '~~>', '^[a note]', '[x]{.marginnote}', '[x]{.newthought}', '`a || b`', '`~~}`',
    '[? find ~~} it]', '$a || b$', '\\', 'a\\', '{#x:a || b}', '{~~a~>b~~}', ' ~~}', '~~} ', '{{||}}', ':::', '~^[~', '^[^[~'].forEach(function (letters) {
    var md = Ghosts.write(Ghosts.typed(letters));
    var inside = ghostIn(md);
    assert.notEqual(inside, null, letters + ' is one ghost: ' + md);
    assert.equal(shows(inside), letters, md);
  });
});

test('whatever signs are typed, in any order, the mark holds', function () {
  var r = random(4200000);
  var SIGNS = ['a', 'b ', '~', '~', '}', '{', '|', '>', '^', '[', ']', '?', ' ', '`', '.', 'x', '$', '\\'];
  for (var i = 0; i < 20000; i += 1) {
    var letters = '';
    for (var n = 1 + r.int(9); n > 0; n -= 1) letters += r.pick(SIGNS);
    if (Ghosts.isBlank(letters)) continue;
    var md = Ghosts.write(Ghosts.typed(letters));
    var inside = ghostIn(md);
    assert.notEqual(inside, null, JSON.stringify(letters) + ' is one ghost: ' + md);
    assert.notEqual(shows(inside), null, JSON.stringify(letters) + ' makes no take and no note: ' + md);
    // Where a paragraph shows them as they are, so does a ghost: but a backslash there is an escape already.
    if (letters.indexOf('\\') === -1 && !/[{}]/.test(letters) && shows(letters) === letters) assert.equal(shows(inside), letters, md);
  }
});

test('bold and the like typed as marks are marks, as in any paragraph', function () {
  assert.equal(Ghosts.typed('a **b** ~~c~~ m^2^ [? d]'), 'a **b** ~~c~~ m^2^ [? d]');
});

test('words with a line break read back from a saved file in one piece, whatever begins the line', function () {
  ['- b', '+ b', '* b', '# b', '> b', '```js', '~~~', '~', '---', '===', '1. b', '12) b', ':::', '| x | y |', '<!-- overflow -->', '**b**', '-5', '1.5', 'b'].forEach(function (line) {
    var md = 'a ' + Ghosts.write('x\\\n' + Ghosts.typed(line)) + ' c';
    var blocks = Core.parseWorkingMarkdown(md + '\n').blocks;
    assert.deepEqual([blocks.length, blocks[0].variants[0]], [1, md], line);
  });
});

test('no letters, no mark', function () {
  ['', '  ', '\u200B', ' \\\n'].forEach(function (md) { assert.equal(Ghosts.write(md), ''); });
  assert.equal(Ghosts.write('~~a~~}'), '{~~~~a~~\\}~~}', 'struck words before a }');
});

test('ghosted words that touch are one; any others stay as they are', function () {
  assert.equal(Ghosts.joined('a {~~b~~}', '{~~c~~} d'), 'a {~~bc~~} d');
  assert.equal(Ghosts.joined('{~~**b**~~}', '{~~**c**~~}'), '{~~**bc**~~}');
  assert.equal(Ghosts.joined('a {~~b~~} ', '{~~c~~} d'), 'a {~~b~~} {~~c~~} d');
  assert.equal(Ghosts.joined('a {~~b~~}', 'c'), 'a {~~b~~}c');
  assert.equal(Ghosts.joined('', '{~~c~~}'), '{~~c~~}');
});

test('a paragraph is asked whether it holds all its ghosts, in order', function () {
  assert.equal(Ghosts.hasAll('{~~a~~} x {~~b~~} {~~c~~}', ['{~~a~~}', '{~~c~~}']), true);
  assert.equal(Ghosts.hasAll('{~~a~~} x {~~b~~}', ['{~~b~~}', '{~~a~~}']), false);
  assert.equal(Ghosts.hasAll('{now || {~~b}~~}', ['{~~b}~~}']), false, 'the } typed in it closed a take');
  assert.equal(Ghosts.hasAll(Ghosts.unopened('{now || ') + '{~~b}~~}', ['{~~b}~~}']), true);
  assert.equal(Ghosts.unopened('\\{a ^[b'), '\\{a \\^\\[b', 'what is escaped is left');
});

test('a reading that shows a backslash nobody typed is found, and the letters written bare have none', function () {
  assert.equal(Ghosts.leaks('a*\\~\\>. *b', 'a*~>. *b'), true);
  assert.equal(Ghosts.leaks('a\\*\\~\\>. \\*b', 'a*~>. *b'), false);
  assert.equal(Ghosts.leaks('plain', 'plain'), false);
  assert.equal(Ghosts.leaks('{a || b} \\*', '*'), false, 'a take is no letters');
  assert.equal(Ghosts.bare('a* [? \\_'), 'a\\* \\[? \\_');
});

test('the page’s own words lose a ghost’s marks in ghosted words, and keep the rest', function () {
  assert.equal(Ghosts.ofWritten('a {~~b~~} **c** {d || e}'), 'a b **c** {d || e}');
  assert.equal(Ghosts.ofWritten('a ~> b'), null);
  assert.equal(Ghosts.wordsOf('{~~a **b**~~}'), 'a **b**');
});

test('paragraphs pasted in ghosted words are all ghosted', function () {
  function ghosted(md) {
    return Ghosts.pastedBlocks(Core.parseWorkingMarkdown(md).blocks).map(function (b) { return [b.type, b.ghosted, b.variants[0]]; });
  }
  assert.deepEqual(ghosted('one ~~} x\n\n- two\n\nthree'), [['p', false, '{~~one \\~\\~} x~~}'], ['ul', true, 'two'], ['p', false, '{~~three~~}']]);
  assert.deepEqual(ghosted('one\n\n---'), [['p', false, '{~~one~~}'], ['hr', true, '---']]);
});

test('a sign straight before an equation that holds it is a letter', function () {
  assert.equal(Ghosts.beforeMath('a^', 'x^2'), 'a\\^');
  assert.equal(Ghosts.beforeMath('a**', 'x**2'), 'a\\*\\*');
  assert.equal(Ghosts.beforeMath('a\\^', 'x^2'), 'a\\^', 'a letter already');
  assert.equal(Ghosts.beforeMath('a**', 'x^2'), 'a**');
  assert.equal(Ghosts.beforeMath('a', 'x^2'), 'a');
});

test('two ghosts that would show a backslash as one stay two', function () {
  assert.equal(Ghosts.joined('a {~~\\~\\> **b |**~~}', '{~~c~~} d'), 'a {~~\\~\\> **b |**~~}{~~c~~} d');
  assert.equal(Ghosts.joined('a {~~\\~\\> **b**~~}', '{~~ c~~} d'), 'a {~~\\~\\> **b** c~~} d');
});
