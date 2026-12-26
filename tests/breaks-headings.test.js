'use strict';

// Slice M4 (issue #21, ADR 0032): headings 4 to 6, hard line breaks in a paragraph or a quote, and
// spaced rules (- - -), read, written and carried through every export.
var test = require('node:test');
var assert = require('node:assert/strict');
var zlib = require('node:zlib');
var Core = require('../src/core.js');
var Latex = require('../src/latex.js');
var Docx = require('../src/docx.js');
var Publish = require('../src/publishing.js');
var Notes = require('../src/notes.js');
var Outline = require('../src/outline.js');

function shapes(md) {
  return Core.parseWorkingMarkdown(md).blocks.map(function (b) { return [b.type, b.variants[0]]; });
}

function body(doc) {
  return Core.serializeWorkingMarkdown(doc).replace(/^<!--[^\n]*-->\n\n/, '');
}

/** The text of a part of a .docx (stored or deflated), word/document.xml unless named. */
function docxXml(bytes, part) {
  var buf = Buffer.from(bytes);
  for (var i = 0; i + 30 < buf.length; i += 1) {
    if (buf.readUInt32LE(i) !== 0x04034b50) continue;
    var method = buf.readUInt16LE(i + 8);
    var size = buf.readUInt32LE(i + 18);
    var nameLen = buf.readUInt16LE(i + 26);
    var extraLen = buf.readUInt16LE(i + 28);
    var name = buf.slice(i + 30, i + 30 + nameLen).toString();
    var data = buf.slice(i + 30 + nameLen + extraLen, i + 30 + nameLen + extraLen + size);
    if (name === (part || 'word/document.xml')) return (method === 8 ? zlib.inflateRawSync(data) : data).toString();
  }
  return '';
}

// ---------------------------------------------------------------------------------------------
// Headings 4 to 6

var SIX = '# One\n\n## Two\n\n### Three\n\n#### Four\n\n##### Five\n\n###### Six\n\n####### Seven';

test('headings 4 to 6 are read and written with their #s; seven #s are words', function () {
  assert.deepEqual(shapes(SIX), [
    ['h1', 'One'], ['h2', 'Two'], ['h3', 'Three'], ['h4', 'Four'], ['h5', 'Five'], ['h6', 'Six'], ['p', '####### Seven']
  ]);
  assert.equal(body(Core.parseWorkingMarkdown(SIX)).trim(), SIX);
  assert.deepEqual(shapes('Text.\n#### Four'), [['p', 'Text.'], ['h4', 'Four']], 'a heading ends the paragraph above');
});

test('headings 4 to 6 in every export: HTML, Word, LaTeX and the outline', function () {
  var doc = Core.parseWorkingMarkdown(SIX.replace('\n\n####### Seven', ''));
  var html = Publish.buildGhostPostHtml(doc, { title: 'Nothing' });
  assert.match(html, /<h4>Four<\/h4>[\s\S]*<h5>Five<\/h5>[\s\S]*<h6>Six<\/h6>/);
  var xml = docxXml(Docx.exportDocxBytes(doc));
  assert.match(xml, /<w:pStyle w:val="Heading4"\/><\/w:pPr><w:r>[\s\S]*?Four/);
  assert.match(xml, /<w:pStyle w:val="Heading6"\/>/);
  var tex = Latex.exportLatex(doc);
  assert.match(tex, /\\paragraph\*\{Four\}/);
  assert.match(tex, /\\subparagraph\*\{Five\}/);
  assert.match(tex, /\\subparagraph\*\{Six\}/);
  var rows = Outline.build(Core.resolveCleanBlocks(doc), {}).rows;
  assert.deepEqual(rows.filter(function (r) { return r.kind === 'heading'; }).map(function (h) { return h.level; }), [1, 2, 3, 4, 5, 6]);
  var article = Notes.html(doc, Core, Publish.renderHtmlRuns);
  assert.match(article, /<h4>Four<\/h4>[\s\S]*<h5>Five<\/h5>[\s\S]*<h6>Six<\/h6>/);
  assert.match(docxXml(Docx.exportDocxBytes(doc), 'word/styles.xml'), /w:styleId="Heading4"[\s\S]*w:styleId="Heading5"[\s\S]*w:styleId="Heading6"/);
});

// ---------------------------------------------------------------------------------------------
// Hard line breaks: a backslash at a line's end (or two spaces), kept as `\` + newline

test('a line ending in a backslash or two spaces breaks the paragraph there; written with a backslash', function () {
  var doc = Core.parseWorkingMarkdown('Roses are red,\\\nviolets blue.\nSugar is sweet  \nand so are you.');
  assert.deepEqual(doc.blocks.map(function (b) { return b.variants[0]; }), ['Roses are red,\\\nviolets blue. Sugar is sweet\\\nand so are you.']);
  assert.equal(body(doc), 'Roses are red,\\\nviolets blue. Sugar is sweet\\\nand so are you.\n');
  assert.deepEqual(shapes(body(doc)), shapes(body(Core.parseWorkingMarkdown(body(doc)))), 'written, then read: the same');
});

test('a break in a quote keeps the quote; each line is written with its >', function () {
  var doc = Core.parseWorkingMarkdown('> First line\\\n> second line.');
  assert.deepEqual(shapes(body(doc)), [['quote', 'First line\\\nsecond line.']]);
  assert.equal(body(doc), '> First line\\\n> second line.\n');
});

test('a break is its own run, never words, and shows as a line in the clean text', function () {
  assert.deepEqual(Core.parseInlineRuns('a\\\nb'), [{ text: 'a' }, { text: '\n', hardBreak: true }, { text: 'b' }]);
  assert.deepEqual(Core.parseInlineRuns('**a\\\nb**'), [
    { text: 'a', bold: true },
    { text: '\n', hardBreak: true, bold: true },
    { text: 'b', bold: true }
  ]);
  assert.deepEqual(Core.parseInlineRuns('**old **way\\\nnext'), [
    { text: 'old ', bold: true },
    { text: 'way' },
    { text: '\n', hardBreak: true },
    { text: 'next' }
  ], 'a line read the old flat way breaks too');
  assert.equal(Core.stripMarkdownFormatting('a\\\nb'), 'a\nb');
  assert.equal(Core.resolveInlineClean('One line,\\\n and the next.'), 'One line,\\\n and the next.', 'as written');
  assert.equal(Core.resolveInlineClean('Ends\\\n, oddly'), 'Ends\\\n, oddly', 'a break is never tidied into the punctuation after it');
});

test('a break in every export: HTML, Word, LaTeX, LinkedIn and the clean .md', function () {
  var doc = Core.parseWorkingMarkdown('# T\n\nRoses are red,\\\nviolets *blue*.\n\n> One\\\n> two');
  assert.match(Publish.buildGhostPostHtml(doc, {}), /<p>Roses are red,<br \/>violets <em>blue<\/em>\.<\/p>/);
  assert.match(Publish.buildGhostPostHtml(doc, {}), /One<br \/>two/);
  assert.match(docxXml(Docx.exportDocxBytes(doc)), /Roses are red,<\/w:t><\/w:r><w:r><w:br\/><\/w:r><w:r><w:t[^>]*>violets/);
  assert.match(Latex.exportLatex(doc), /Roses are red,\\\\\nviolets \\emph\{blue\}\./);
  assert.match(Publish.formatDraftForLinkedin(doc).text, /Roses are red,\nviolets blue\./);
  assert.match(Core.serializeCleanMarkdown(doc), /Roses are red,\\\nviolets \*blue\*\.\n\n> One\\\n> two/);
});

test('Find skips a break and places the words after it as the page shows them', function () {
  var Find = require('../src/find.js');
  var text = 'Roses are red,\\\nviolets blue.';
  var found = Find.findInText(text, 'violets', {});
  assert.equal(found.length, 1);
  assert.deepEqual(Find.pagePlace(text, found[0]), { markup: 0, inMarkup: false, start: 14, end: 21 });
  assert.equal(Find.findInText(text, 'red, violets', {}).length, 0, 'a match never crosses a break');
});

// ---------------------------------------------------------------------------------------------
// Spaced rules

test('spaced rules (- - -, * * *, _ _ _) are rules, not bullet items', function () {
  assert.deepEqual(shapes('A.\n\n- - -\n\nB.\n\n* * *\n\n_ _ _\n\n-  -  -  -'), [
    ['p', 'A.'], ['hr', '---'], ['p', 'B.'], ['hr', '---'], ['hr', '---'], ['hr', '---']
  ]);
  assert.deepEqual(shapes('Text.\n- - -'), [['p', 'Text.'], ['hr', '---']]);
  assert.deepEqual(shapes('- - x'), [['ul', '- x']], 'a bullet whose text starts with a dash stays a bullet');
});

test('a LinkedIn post keeps the line break beside a picture it leaves out', function () {
  var doc = Core.parseWorkingMarkdown('# T\n\nRoses ![r](https://a.test/r.png)\\\n![v](https://a.test/v.png) violets ![v](https://a.test/v.png) blue.');
  assert.match(Publish.formatDraftForLinkedin(doc).text, /Roses\nviolets blue\./);
});
