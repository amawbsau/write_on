'use strict';

// Slice M1 (issue #21): every Markdown format Write_On supports, read from a .md file, written
// back to the working .md unchanged, and carried into the clean .md, Word, LaTeX and HTML exports.
var test = require('node:test');
var assert = require('node:assert/strict');
var Core = require('../src/core.js');

var FORMATS = [
  '# Harbour',
  '',
  '## Morning',
  '',
  '### Before dawn',
  '',
  'Plain words with **bold**, *italic*, ***both***, `code` and [a link](https://example.com/harbour).',
  '',
  '> The sea keeps no diary.',
  '',
  '- nets',
  '',
  '- floats',
  '',
  '1. cast off',
  '',
  '2. haul in',
  '',
  '3. come home',
  '',
  '---',
  '',
  'Euler wrote $e^{i\\pi} + 1 = 0$ once.',
  '',
  'A side note^[It was cold.] and a [margin note]{.marginnote}.'
].join('\n');

function runsOf(md) {
  return Core.parseInlineRuns(md);
}

test('every format opens as its own block type', function () {
  var doc = Core.parseWorkingMarkdown(FORMATS);
  assert.deepEqual(doc.blocks.map(function (b) { return b.type; }), ['h1', 'h2', 'h3', 'p', 'quote', 'ul', 'ul', 'ol', 'ol', 'ol', 'hr', 'p', 'p']);
});

test('opening a .md and saving it gives the same Markdown back', function () {
  var doc = Core.parseWorkingMarkdown(FORMATS);
  assert.equal(Core.serializeWorkingMarkdown(doc), FORMATS + '\n');
});

test('the clean .md export keeps every format, lists tight and numbered in order', function () {
  var clean = Core.serializeCleanMarkdown(Core.parseWorkingMarkdown(FORMATS));
  assert.match(clean, /\[a link\]\(https:\/\/example\.com\/harbour\)/);
  assert.match(clean, /\n- nets\n- floats\n/);
  assert.match(clean, /\n1\. cast off\n2\. haul in\n3\. come home\n/);
  assert.match(clean, /\n> The sea keeps no diary\.\n/);
  assert.match(clean, /\*\*\*both\*\*\*/);
  assert.equal(Core.serializeCleanMarkdown(Core.parseWorkingMarkdown(clean)), clean, 'and opening the export exports it unchanged');
});

test('an ordered list is renumbered from 1 wherever it starts, and a paragraph between restarts it', function () {
  var doc = Core.parseWorkingMarkdown('3. three\n\n7. seven\n\nBetween.\n\n5. again');
  assert.equal(Core.serializeWorkingMarkdown(doc), '1. three\n\n2. seven\n\nBetween.\n\n1. again\n');
});

test('a link is a run of its own words with its address, and keeps bold or italic around it', function () {
  assert.deepEqual(runsOf('see [the harbour](https://example.com) now'), [
    { text: 'see ' },
    { text: 'the harbour', link: true, href: 'https://example.com' },
    { text: ' now' }
  ]);
  assert.deepEqual(runsOf('**go [here](https://x.example)**'), [
    { text: 'go ', bold: true },
    { text: 'here', bold: true, link: true, href: 'https://x.example' }
  ]);
  assert.deepEqual(runsOf('[x_y_z](https://x.example/a_b_c)'), [{ text: 'x_y_z', link: true, href: 'https://x.example/a_b_c' }], 'underscores in a link are not italic');
  assert.equal(runsOf('![a cat](wo-img://c1)')[0].image, true, 'an image is still an image');
});

test('a link counts its words, not its address', function () {
  assert.equal(Core.stripMarkdownFormatting('see [the harbour](https://example.com/a/b)'), 'see the harbour');
  assert.equal(Core.countWords('see [the harbour](https://example.com/a/b)'), 3);
});

test('Word: a link is a hyperlink to its address', function () {
  var doc = Core.parseWorkingMarkdown('Read [the harbour](https://example.com/h?a=1&b=2) today.');
  var text = Buffer.from(Core.exportDocxBytes(doc)).toString('latin1');
  assert.match(text, /<w:hyperlink r:id="(rIdLink1)"[^>]*><w:r><w:rPr><w:rStyle w:val="Hyperlink"\/>/);
  assert.match(text, /<w:t xml:space="preserve">the harbour<\/w:t><\/w:r><\/w:hyperlink>/);
  assert.match(text, /<Relationship Id="rIdLink1" Type="http:\/\/schemas\.openxmlformats\.org\/officeDocument\/2006\/relationships\/hyperlink" Target="https:\/\/example\.com\/h\?a=1&amp;b=2" TargetMode="External"\/>/);
});

test('Word: a link to an unsafe address keeps its words and links nowhere', function () {
  var doc = Core.parseWorkingMarkdown('Click [me](javascript:alert%281%29) now.');
  var text = Buffer.from(Core.exportDocxBytes(doc)).toString('latin1');
  assert.doesNotMatch(text, /javascript/);
  assert.doesNotMatch(text, /w:hyperlink/);
  assert.match(text, />me</);
});

test('LaTeX: a link is \\href, its address escaped', function () {
  var tex = Core.exportLatex(Core.parseWorkingMarkdown('Read [the 50% harbour](https://example.com/a#b%20c) today.'));
  assert.match(tex, /\\href\{https:\/\/example\.com\/a\\#b\\%20c\}\{the 50\\% harbour\}/);
  assert.match(tex, /\\usepackage\[hidelinks\]\{hyperref\}/);
});

test('HTML for the blog: a link is an anchor; an unsafe one is its words alone', function () {
  var html = Core.buildGhostPostHtml(Core.parseWorkingMarkdown('# T\n\nRead [the harbour](https://example.com/?a=1&b="2") and [me](javascript:x).'), {});
  assert.match(html, /<a href="https:\/\/example\.com\/\?a=1&amp;b=&quot;2&quot;">the harbour<\/a>/);
  assert.match(html, /and me\./);
  assert.doesNotMatch(html, /javascript/);
});
