'use strict';

// Bold and italic nested as CommonMark nests them (src/emphasis.js), and the runs the page, the
// exports and the published pages are made from (Core.parseInlineRuns). Files the editor has
// already written keep reading as they did.
var test = require('node:test');
var assert = require('node:assert/strict');
var Emphasis = require('../src/emphasis.js');
var Core = require('../src/core.js');
var OfflineTakes = require('../src/offline-takes.js');
var Publish = require('../src/publishing.js');
var Notes = require('../src/notes.js');

var ATOMS = /`[^`]+`|\[[^\]\n]+\]\([^()\s]+\)/;

function spans(text) {
  return Emphasis.spans(text, ATOMS);
}

test('plain words, and a single bold, italic or bold-italic run, with * or _', function () {
  assert.deepEqual(spans(''), []);
  assert.deepEqual(spans('plain words'), [{ text: 'plain words' }]);
  assert.deepEqual(spans('a *b* c'), [{ text: 'a ' }, { text: 'b', italic: true }, { text: ' c' }]);
  assert.deepEqual(spans('**b**'), [{ text: 'b', bold: true }]);
  assert.deepEqual(spans('***b***'), [{ text: 'b', bold: true, italic: true }]);
  assert.deepEqual(spans('_i_ and __b__'), [{ text: 'i', italic: true }, { text: ' and ' }, { text: 'b', bold: true }]);
  assert.deepEqual(spans('___both___'), [{ text: 'both', bold: true, italic: true }]);
});

test('italic inside bold, and bold inside italic, with either mark', function () {
  var boldOutside = [
    { text: 'bold and ', bold: true },
    { text: 'italic', bold: true, italic: true },
    { text: ' inside', bold: true }
  ];
  assert.deepEqual(spans('**bold and *italic* inside**'), boldOutside);
  assert.deepEqual(spans('__bold and _italic_ inside__'), boldOutside);
  assert.deepEqual(spans('**bold and _italic_ inside**'), boldOutside);
  assert.deepEqual(spans('__bold and *italic* inside__'), boldOutside);

  var italicOutside = [
    { text: 'italic and ', italic: true },
    { text: 'bold', bold: true, italic: true },
    { text: ' inside', italic: true }
  ];
  assert.deepEqual(spans('*italic and **bold** inside*'), italicOutside);
  assert.deepEqual(spans('_italic and __bold__ inside_'), italicOutside);
  assert.deepEqual(spans('*italic and __bold__ inside*'), italicOutside);
});

test('nested runs that end or start together share their marks', function () {
  assert.deepEqual(spans('**bold *bold-italic***'), [
    { text: 'bold ', bold: true },
    { text: 'bold-italic', bold: true, italic: true }
  ]);
  assert.deepEqual(spans('***bold-italic** italic*'), [
    { text: 'bold-italic', bold: true, italic: true },
    { text: ' italic', italic: true }
  ]);
  assert.deepEqual(spans('*a **b***'), [{ text: 'a ', italic: true }, { text: 'b', bold: true, italic: true }]);
});

test('CommonMark flanking: underscores inside words and marks between spaces stay as they are', function () {
  assert.deepEqual(spans('snake_case_name'), [{ text: 'snake_case_name' }]);
  assert.deepEqual(spans('un*frigging*believable'), [
    { text: 'un' },
    { text: 'frigging', italic: true },
    { text: 'believable' }
  ]);
  assert.deepEqual(spans('a * b * c'), [{ text: 'a * b * c' }]);
  assert.deepEqual(spans('**never closed'), [{ text: '**never closed' }]);
  assert.deepEqual(spans('*(quoted)*'), [{ text: '(quoted)', italic: true }]);
  assert.deepEqual(spans('a*"b"*c'), [{ text: 'a*"b"*c' }], 'punctuation inside a word does not flank');
  assert.deepEqual(spans('_(a)_b'), [{ text: '_(a)_b' }], 'an underscore before a letter does not close');
});

test('CommonMark rule of three: a run that could open or close skips a partner whose lengths add to three', function () {
  assert.deepEqual(spans('*foo**bar*'), [{ text: 'foo**bar', italic: true }]);
  assert.deepEqual(spans('***foo***bar'), [{ text: 'foo', bold: true, italic: true }, { text: 'bar' }]);
});

test('atoms take the emphasis around them, and nothing inside an atom is read', function () {
  assert.deepEqual(spans('**see `a*b*` here**'), [
    { text: 'see ', bold: true },
    { atom: '`a*b*`', bold: true },
    { text: ' here', bold: true }
  ]);
  assert.deepEqual(spans('*[a *link*](https://e.com)*'), [{ atom: '[a *link*](https://e.com)', italic: true }]);
  assert.deepEqual(spans('`*`x*'), [{ atom: '`*`' }, { text: 'x*' }]);
});

test('doubled: whether the reading puts bold inside bold or italic inside italic', function () {
  assert.equal(Emphasis.read('**a *b* c**', ATOMS).doubled, false);
  assert.equal(Emphasis.read('**very **bold** phrase**', ATOMS).doubled, true);
  assert.equal(Emphasis.read('*a *b* c*', ATOMS).doubled, true);
  assert.deepEqual(Emphasis.read('*a*', ATOMS).pieces, spans('*a*'));
});

test('stray marks: the * and _ a reading leaves showing as words', function () {
  assert.equal(Emphasis.strayMarks([]), 0);
  assert.equal(Emphasis.strayMarks([{ text: '**a' }, { text: 'b_c', bold: true }]), 3);
  assert.equal(Emphasis.strayMarks([{ text: '*', code: true }, { text: '*', math: true }, { text: '', image: true, alt: '*' }]), 0);
  assert.equal(Emphasis.strayMarks([{ text: 'a *b*', link: true, href: '#x' }]), 0, 'a link\'s words are read on their own');
});

// ---------------------------------------------------------------------------------------------
// Core.parseInlineRuns: what the page and every export are made from

test('runs: standard nested Markdown is read as bold and italic, nothing left showing', function () {
  assert.deepEqual(Core.parseInlineRuns('A **bold and *italic* word** here.'), [
    { text: 'A ' },
    { text: 'bold and ', bold: true },
    { text: 'italic', bold: true, italic: true },
    { text: ' word', bold: true },
    { text: ' here.' }
  ]);
  assert.deepEqual(Core.parseInlineRuns('**bold _italic_ bold**'), [
    { text: 'bold ', bold: true },
    { text: 'italic', bold: true, italic: true },
    { text: ' bold', bold: true }
  ]);
  assert.equal(Core.stripMarkdownFormatting('*it __bold__ it* and ___both___'), 'it bold it and both');
});

test('runs: code, equations, links and struck words keep their own meaning inside emphasis', function () {
  assert.deepEqual(Core.parseInlineRuns('**run `npm test` now**'), [
    { text: 'run ', bold: true },
    { text: 'npm test', code: true },
    { text: ' now', bold: true }
  ]);
  assert.deepEqual(Core.parseInlineRuns('*see $x^2$*'), [{ text: 'see ', italic: true }, { text: 'x^2', math: true, display: false }]);
  assert.deepEqual(Core.parseInlineRuns('**read [the *harbour*](https://e.com)**'), [
    { text: 'read ', bold: true },
    { text: 'the *harbour*', bold: true, link: true, href: 'https://e.com' }
  ]);
  assert.deepEqual(Core.parseInlineRuns('**a ~~gone *now*~~**'), [
    { text: 'a ', bold: true },
    { text: 'gone ', bold: true, strike: true },
    { text: 'now', bold: true, italic: true, strike: true }
  ]);
  assert.deepEqual(Core.parseInlineRuns('![a *b*](wo-img://x)'), [{ text: 'a *b*', image: true, alt: 'a *b*', src: 'wo-img://x' }]);
});

test('runs: what the editor has already written reads as it did', function () {
  // A selection bolded with its space inside, words formatted side by side, and a word italicised
  // inside a bold phrase (the editor writes the phrase as three bold pieces).
  assert.deepEqual(Core.parseInlineRuns('**very **phrase'), [{ text: 'very ', bold: true }, { text: 'phrase' }]);
  assert.deepEqual(Core.parseInlineRuns('*a**b*'), [{ text: 'a', italic: true }, { text: 'b', italic: true }]);
  assert.deepEqual(Core.parseInlineRuns('***very *****bold**'), [
    { text: 'very ', bold: true, italic: true },
    { text: 'bold', bold: true }
  ]);
  assert.deepEqual(Core.parseInlineRuns('A **truly *****bold***** phrase** here.'), [
    { text: 'A ' },
    { text: 'truly ', bold: true },
    { text: 'bold', bold: true, italic: true },
    { text: ' phrase', bold: true },
    { text: ' here.' }
  ]);
  // A word un-bolded inside a bold phrase: CommonMark would read bold inside bold.
  assert.deepEqual(Core.parseInlineRuns('A **very **bold** phrase** here.'), [
    { text: 'A ' },
    { text: 'very ', bold: true },
    { text: 'bold' },
    { text: ' phrase', bold: true },
    { text: ' here.' }
  ]);
  assert.deepEqual(Core.parseInlineRuns('3 * 4 * 5'), [{ text: '3 ' }, { text: ' 4 ', italic: true }, { text: ' 5' }]);
});

test('the clean text keeps nested marks as they are, and still moves a space out of the old kind', function () {
  assert.equal(Core.resolveInlineClean('A **bold and *italic* word** here.'), 'A **bold and *italic* word** here.');
  assert.equal(Core.resolveInlineClean('*italic and __bold__ inside*'), '*italic and __bold__ inside*');
  assert.equal(Core.resolveInlineClean('A **very **phrase'), 'A **very** phrase');
  assert.equal(Core.resolveInlineClean('{**sharp **|| >**keen **}edge'), '**keen** edge');
});

test('exports: the HTML and the clean .md carry nested emphasis', function () {
  var md = '# T\n\nA **bold and *italic* word** here.';
  var doc = Core.parseWorkingMarkdown(md);
  var html = Notes.html(doc, Core, Publish.renderHtmlRuns);
  assert.match(html, /<strong>bold and <\/strong><strong><em>italic<\/em><\/strong><strong> word<\/strong>/);
  assert.equal(Core.serializeCleanMarkdown(doc).trim(), md);
});

// ---------------------------------------------------------------------------------------------
// Slice M3: backslash escapes, <address> links, code spans of any number of backticks, and
// writing bold and italic back as standard nesting

test('a backslash before punctuation shows the mark itself, and it is never formatting', function () {
  assert.deepEqual(Core.parseInlineRuns('\\*not italic\\*'), [
    { text: '*', escaped: true },
    { text: 'not italic' },
    { text: '*', escaped: true }
  ]);
  assert.equal(Core.stripMarkdownFormatting('\\*a\\* and 5\\_6, \\[x\\](y) \\$5'), '*a* and 5_6, [x](y) $5');
  assert.deepEqual(Core.parseInlineRuns('**a \\* b**'), [
    { text: 'a ', bold: true },
    { text: '*', escaped: true, bold: true },
    { text: ' b', bold: true }
  ]);
  assert.deepEqual(Core.parseInlineRuns('C:\\Users'), [{ text: 'C:\\Users' }], 'a backslash before a letter stays');
  assert.deepEqual(Core.parseInlineRuns('`a\\*b`'), [{ text: 'a\\*b', code: true }], 'code is kept as written');
  var html = Notes.html(Core.parseWorkingMarkdown('# T\n\n\\*not italic\\* 3 \\< 4'), Core, Publish.renderHtmlRuns);
  assert.match(html, /<p>\*not italic\* 3 &lt; 4<\/p>/);
});

test('an address in angle brackets is a link to it', function () {
  assert.deepEqual(Core.parseInlineRuns('See <https://e.com/a?b=1>.'), [
    { text: 'See ' },
    { text: 'https://e.com/a?b=1', link: true, href: 'https://e.com/a?b=1' },
    { text: '.' }
  ]);
  assert.deepEqual(Core.parseInlineRuns('*<mailto:a@b.co>*'), [{ text: 'mailto:a@b.co', link: true, href: 'mailto:a@b.co', italic: true }]);
  assert.deepEqual(Core.parseInlineRuns('a <b> c'), [{ text: 'a <b> c' }], 'other angle brackets are words');
});

test('code spans of two or more backticks hold backticks, a space either side taken off', function () {
  assert.deepEqual(Core.parseInlineRuns('``a ` b``'), [{ text: 'a ` b', code: true }]);
  assert.deepEqual(Core.parseInlineRuns('`` `x` ``'), [{ text: '`x`', code: true }]);
  assert.deepEqual(Core.parseInlineRuns('`a` and ` b `'), [{ text: 'a', code: true }, { text: ' and ' }, { text: 'b', code: true }]);
  assert.deepEqual(Core.parseInlineRuns('`` ` ``'), [{ text: '`', code: true }]);
  assert.deepEqual(Core.parseInlineRuns('```'), [{ text: '```' }]);
});

test('a code span is written with enough backticks for what it holds', function () {
  var Formats = require('../src/md-formats.js');
  assert.equal(Formats.codeSpan('x'), '`x`');
  assert.equal(Formats.codeSpan('a ` b'), '``a ` b``');
  assert.equal(Formats.codeSpan('`x`'), '`` `x` ``');
  assert.equal(Formats.codeSpan('a `` b'), '`a `` b`');
});

test('escaping: punctuation the page shows as itself is written with a backslash before it', function () {
  var Formats = require('../src/md-formats.js');
  assert.equal(Formats.escapeMarks('*'), '\\*');
  assert.equal(Formats.escapeMarks('*a_'), '\\*a\\_');
  assert.equal(Formats.escapeMarks('é'), 'é');
  assert.equal(Formats.escapeMarks(null), '');
});

var WRITE_ATOMS = Core.INLINE_ATOMS;

function write(pieces) {
  return Emphasis.write(pieces, WRITE_ATOMS);
}

test('writing: bold and italic go back as standard nesting, spaces outside the marks', function () {
  assert.equal(write([{ text: 'plain' }]), 'plain');
  assert.equal(write([]), '');
  assert.equal(
    write([{ text: 'A ' }, { text: 'bold and ', bold: true }, { text: 'italic', bold: true, italic: true }, { text: ' word', bold: true }, { text: ' here.' }]),
    'A **bold and *italic* word** here.'
  );
  assert.equal(write([{ text: 'gently ', italic: true }, { text: 'italic', bold: true, italic: true }, { text: ' phrase', italic: true }]), '*gently **italic** phrase*');
  assert.equal(write([{ text: 'very ', bold: true }, { text: 'phrase' }]), '**very** phrase');
  assert.equal(write([{ text: 'very ', bold: true }, { text: 'bold' }, { text: ' phrase', bold: true }]), '**very** bold **phrase**');
  assert.equal(write([{ text: 'a', bold: true }, { text: 'b', bold: true }]), '**ab**');
  assert.equal(write([{ text: 'bold ', bold: true }, { text: 'both', bold: true, italic: true }]), '**bold *both***');
  assert.equal(write([{ text: 'both', bold: true, italic: true }, { text: ' italic', italic: true }]), '***both** italic*');
  assert.equal(write([{ text: 'both', bold: true, italic: true }]), '***both***');
  assert.equal(write([{ text: ' ', bold: true }, { text: 'x' }]), ' x', 'marks around nothing but space are dropped');
});

test('writing: links, code and escapes are kept whole inside the marks', function () {
  assert.equal(write([{ text: 'see ', bold: true }, { md: '[the *harbour*](https://e.com)', bold: true }]), '**see [the *harbour*](https://e.com)**');
  assert.equal(write([{ text: 'a ', italic: true }, { md: '\\*', italic: true }, { text: ' b', italic: true }]), '*a \\* b*');
  assert.equal(write([{ md: '`x`', bold: true }]), '**`x`**');
  assert.equal(write([{ text: 'a', bold: true }, { md: '\\\n', bold: true }, { text: 'b' }]), '**a**\\\nb', 'a break is like a space: marks close before it');
  assert.equal(write([{ text: 'a', bold: true }, { md: '\\\n', bold: true }, { text: 'b', bold: true }]), '**a\\\nb**');
});

test('writing: where CommonMark cannot say it, nothing is written (null), so the caller keeps its own', function () {
  assert.equal(write([{ text: '"q"', bold: true }, { text: 'word' }]), null);
  assert.equal(write([{ text: '**raw**' }]), null, 'typed marks are read as formatting, so not as these words');
});

test('trims inside nested emphasis ghost the phrase in its own style and keep the rest as it looks', function () {
  var trimmed = OfflineTakes.applyTrimToVariant('**A *very* really long phrase**', { phrase: 'really', replacement: '' });
  assert.equal(trimmed.applied, true);
  assert.equal(trimmed.text, '**A *very*** {~~**really**~~} **long phrase**');
  assert.equal(Core.stripMarkdownFormatting(Core.resolveInlineClean(trimmed.text)), 'A very long phrase');

  var swapped = OfflineTakes.applyTrimToVariant('*In order to **really** test*', { phrase: 'In order to', replacement: 'To' });
  assert.equal(swapped.text, '{~~*In order to*~~} *To **really** test*');
  assert.equal(Core.resolveInlineClean(swapped.text), '*To **really** test*');
});

test('writing: beside a typed mark, a sign that marks can’t stand against next to a word is left out of them (typing-fixes-3)', function () {
  function near(pieces, md) { return Emphasis.writeNear(pieces, Core.INLINE_ATOMS, md); }
  var STAR = { md: '\\*' };
  assert.equal(near([{ text: 'E.g. o, ', bold: true }, { md: '\\*', bold: true }, { text: 'Plain' }], '**E.g. o, \\***Plain'), '**E.g. o,** \\*Plain');
  assert.equal(near([STAR, { text: ' ' }, { text: 'Stop!', bold: true }, { text: 'Plain' }], '\\* **Stop!**Plain'), '\\* **Stop**!Plain');
  assert.equal(near([STAR, { text: ' Plain' }, { text: '(so) it', italic: true }], '\\* Plain*(so) it*'), '\\* Plain(*so) it*');
  assert.equal(near([STAR, { text: 'Stop!', bold: true, italic: true }, { text: 'or', bold: true }], '\\****Stop!*or**'), '\\****Stop*!or**', 'the sign keeps what the word has');
  assert.equal(near([STAR, { text: 'a', bold: true }, { text: 'b' }], '\\***a**b'), '\\***a**b', 'what reads right is kept');
  assert.equal(near([STAR, { md: '`x`', bold: true }, { text: 'b' }], '\\***`x`**b'), '\\***`x`**b', 'code, links and pictures are not cut');
  assert.equal(near([{ text: 'Stop!', bold: true }, { text: 'Plain' }], '**Stop!**Plain'), '**Stop!**Plain', 'with no typed mark the page shows it as it is');
});
