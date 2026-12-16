'use strict';

// Bold and italic nested as CommonMark nests them (src/emphasis.js), and the runs the page, the
// exports and the published pages are made from (Core.parseInlineRuns). Files the editor has
// already written keep reading as they did.
var test = require('node:test');
var assert = require('node:assert/strict');
var Emphasis = require('../src/emphasis.js');
var Core = require('../src/core.js');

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

test('exports: the blog HTML and the clean .md carry nested emphasis', function () {
  var md = '# T\n\nA **bold and *italic* word** here.';
  var doc = Core.parseWorkingMarkdown(md);
  var html = Core.buildGhostPostHtml(doc, {});
  assert.match(html, /<strong>bold and <\/strong><strong><em>italic<\/em><\/strong><strong> word<\/strong>/);
  assert.equal(Core.serializeCleanMarkdown(doc).trim(), md);
});
