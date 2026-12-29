'use strict';

// A table in the working .md and in every export (review of 23 December 2026, EN-04 C; ADR 0053):
// read as one block, written back as it was read, counted by its words, left out of the Lab's
// sentence checks, and made a real table by each export that has them.
var test = require('node:test');
var assert = require('node:assert/strict');
var Core = require('../src/core.js');
var Lab = require('../src/lab.js');
var Docx = require('../src/docx.js');
var Latex = require('../src/latex.js');
var Notes = require('../src/notes.js');
var Publish = require('../src/publishing.js');
var Critic = require('../src/critic-markup.js');

var TABLE = '| Name | Role | Start |\n|---|:--:|--:|\n| Ada | **Engineer** | 1843 |\n| Grace | Admiral | 1952 |';
var PIECE = '# Pioneers\n\nTwo of them.\n\n' + TABLE + '\n\nAnd more to come.\n';

/** A stored part of a zip, as text (the exporter stores, never deflates). */
function part(bytes, name) {
  var buf = Buffer.from(bytes);
  for (var i = 0; i + 30 < buf.length; i += 1) {
    if (buf.readUInt32LE(i) !== 0x04034b50) continue;
    var nameLen = buf.readUInt16LE(i + 26);
    if (buf.slice(i + 30, i + 30 + nameLen).toString() === name) {
      var from = i + 30 + nameLen + buf.readUInt16LE(i + 28);
      return buf.slice(from, from + buf.readUInt32LE(i + 18)).toString('latin1');
    }
  }
  return '';
}

function parse(md) {
  return Core.parseWorkingMarkdown(md, { title: 'Pioneers' });
}

function types(doc) {
  return doc.blocks.map(function (b) { return b.type; });
}

test('a pipe table is one block between its paragraphs', function () {
  var doc = parse(PIECE);
  assert.deepEqual(types(doc), ['h1', 'p', 'table', 'p']);
  assert.equal(doc.blocks[2].variants[0], TABLE);
});

test('an untouched table is written back byte for byte, however it was spaced', function () {
  var odd = '# T\n\n  Name   |  Role\n :---- | ----:\n Ada|Engineer\n\\| x | y\n\nAfter.\n';
  assert.equal(Core.serializeWorkingMarkdown(parse(PIECE)), PIECE);
  assert.equal(Core.serializeWorkingMarkdown(Core.parseWorkingMarkdown(odd)), odd);
});

test('Markdown that is nearly a table stays a paragraph', function () {
  assert.deepEqual(types(parse('| a | b |\n| 1 | 2 |\n')), ['p']);
  assert.deepEqual(types(parse('Either a | b\n\n---\n')), ['p', 'hr']);
  assert.deepEqual(types(parse('Words then\n| a | b |\n|---|---|\n')), ['p'], 'a table starts where a block starts, as in Pandoc');
});

test('a table inside a code fence is code', function () {
  assert.deepEqual(types(parse('```\n| a |\n|---|\n```\n')), ['code']);
});

test('an older Write_On, which reads no tables, still shows every word of one', function () {
  // What the parser did before this slice: a table's lines joined as a paragraph.
  var asParagraph = TABLE.split('\n').join(' ');
  ['Ada', 'Engineer', '1843', 'Grace', 'Admiral', '1952'].forEach(function (word) {
    assert.ok(asParagraph.indexOf(word) !== -1);
  });
  assert.equal(Core.formatBlockWithPrefix('table', TABLE), TABLE, 'and a stored table block is written as its own text');
});

test('a ghosted table and a table with takes round-trip', function () {
  var other = '| Name |\n|---|\n| Hedy |';
  var md = ':::ghost\n' + TABLE + '\n:::\n\n:::alt [2]\n' + TABLE + '\n---\n' + other + '\n:::\n';
  var doc = Core.parseWorkingMarkdown(md);
  assert.deepEqual(types(doc), ['table', 'table']);
  assert.equal(doc.blocks[0].ghosted, true);
  assert.deepEqual(doc.blocks[1].variants, [TABLE, other]);
  assert.equal(doc.blocks[1].activeVariant, 1);
  assert.equal(Core.serializeWorkingMarkdown(doc), md);
});

test('a wide table keeps its place in a full-width run', function () {
  var md = '::: {.fullwidth}\n' + TABLE + '\n:::\n';
  var doc = Core.parseWorkingMarkdown(md);
  assert.equal(doc.blocks[0].fullwidth, true);
  assert.equal(Core.serializeWorkingMarkdown(doc), md);
});

test('a table\'s words count; it adds no sentences; a ghosted table\'s words are ghosted words', function () {
  var doc = parse(PIECE);
  var without = parse(PIECE.replace(TABLE + '\n\n', ''));
  var stats = Core.computeDocumentStats(doc);
  assert.equal(stats.activeWords - Core.computeDocumentStats(without).activeWords, 9);
  assert.equal(stats.sentences, Core.computeDocumentStats(without).sentences);
  doc.blocks[2].ghosted = true;
  assert.equal(Core.computeDocumentStats(doc).ghostedWords, 9);
  assert.equal(Core.computeDocumentStats(doc).activeWords, Core.computeDocumentStats(without).activeWords);
});

test('the Lab reads no table: a long, passive cell is not a finding', function () {
  var long = 'The report was written by the committee and it was then reviewed by the board and it was at last approved by the chair after a very long wait indeed';
  var doc = parse('# T\n\n| Notes |\n|---|\n| ' + long + ' |\n');
  assert.equal(Lab.analyzeLab(doc).findings.length, 0);
  assert.ok(Lab.analyzeLab(parse('# T\n\n' + long + '.\n')).findings.length > 0);
});

test('clean Markdown: a pipe table, its cells\' takes settled and ghosts gone', function () {
  var doc = parse('| {Name || >Who} | Role |\n|---|--:|\n| Ada{~~ Lovelace~~} | Engineer^[a note] |\n');
  assert.equal(Core.serializeCleanMarkdown(doc), '| Who | Role |\n|---|--:|\n| Ada | Engineer |\n');
});

test('CriticMarkup: the table with each cell\'s takes marked; a ghosted table shows nothing but its tag', function () {
  var doc = parse('| {Name || >Who} | Role |\n|---|---|\n| Ada | Engineer |\n');
  assert.equal(Critic.markdown(doc, Core), '| {~~Name~>Who~~}{>>wo:take 2/2 1608k1<<} | Role |\n|---|---|\n| Ada | Engineer |\n\n{>>wo:all take 1 9nwz1n 4426fd<<}\n');
  doc.blocks[0].ghosted = true;
  assert.match(Critic.markdown(doc, Core), /^\{>>wo:hidden [0-9a-z]{6} 0:[^<{}|]*<<\}\n\n\{>>wo:all hidden 1 \w{6} \w{6}<<\}\n$/);
});

test('Word: a real table, its heading row marked, alignment kept, a paragraph after it', function () {
  var xml = part(Docx.exportDocxBytes(parse(PIECE)), 'word/document.xml');
  assert.equal(xml.split('<w:tbl>').length - 1, 1);
  assert.equal(xml.split('<w:tr>').length - 1, 3);
  assert.equal(xml.split('<w:tc>').length - 1, 9);
  assert.equal(xml.split('<w:gridCol w:w="3120"/>').length - 1, 3);
  assert.match(xml, /<w:tr><w:trPr><w:tblHeader\/><\/w:trPr><w:tc>.*?<w:pStyle w:val="TableHeading"\/>/);
  assert.match(xml, /<w:pStyle w:val="TableText"\/><w:jc w:val="right"\/><\/w:pPr><w:r><w:t xml:space="preserve">1843<\/w:t>/);
  assert.match(xml, /<w:rPr><w:b\/><\/w:rPr><w:t xml:space="preserve">Engineer<\/w:t>/);
  assert.match(xml, /<\/w:tbl><w:p>/);
  assert.equal(xml.indexOf('|---|'), -1);
});

test('LaTeX and both Tufte exports: a tabular with booktabs, its package asked for only when used', function () {
  var doc = parse(PIECE.replace('1843', '18 & 43'));
  var want = '\\begin{tabular}{lcr}\n\\toprule\nName & Role & Start \\\\\n\\midrule\nAda & \\textbf{Engineer} & 18 \\& 43 \\\\\nGrace & Admiral & 1952 \\\\\n\\bottomrule\n\\end{tabular}';
  [Latex.exportLatex(doc), Notes.tufteLatex(doc, Core, 'handout'), Notes.tufteLatex(doc, Core, 'book')].forEach(function (tex) {
    assert.ok(tex.indexOf(want) !== -1, tex);
    assert.match(tex, /\\usepackage\{booktabs\}/);
  });
  assert.doesNotMatch(Latex.exportLatex(parse('# T\n\nNo table.\n')), /booktabs/);
  assert.doesNotMatch(Notes.tufteLatex(parse('# T\n\nNo table.\n'), Core, 'book'), /booktabs/);
});

test('HTML with margin notes and a published page: a real table, styled, in a container that scrolls', function () {
  var page = Notes.html(parse(PIECE), Core, Publish.renderHtmlRuns);
  assert.ok(page.indexOf('<div class="table-scroll">\n<table>\n<thead>\n<tr><th>Name</th><th align="center">Role</th><th align="right">Start</th></tr>') !== -1, page);
  assert.ok(page.indexOf('<tr><td>Ada</td><td align="center"><strong>Engineer</strong></td><td align="right">1843</td></tr>') !== -1);
  assert.match(page, /\.table-scroll\{overflow-x:auto\}/);
  assert.ok(Notes.article(parse(PIECE), Core, Publish.renderHtmlRuns, { keepImageRefs: true }).html.indexOf('<table>') !== -1);
});

test('Ghost: the table as an HTML card; LinkedIn, which has no tables: a row a line', function () {
  var doc = parse(PIECE.replace('Admiral', '[Admiral](https://example.com/hopper)'));
  var html = Publish.buildGhostPostHtml(doc, { title: 'Pioneers' });
  assert.ok(html.indexOf('<!--kg-card-begin: html-->\n<div class="table-scroll">\n<table>') !== -1, html);
  assert.ok(html.indexOf('<td align="center"><a href="https://example.com/hopper">Admiral</a></td>') !== -1);
  assert.ok(html.indexOf('</table>\n</div>\n<!--kg-card-end: html-->') !== -1);
  var post = Publish.formatDraftForLinkedin(doc).text;
  assert.ok(post.indexOf('Two of them.\n\nName | Role | Start\nAda | Engineer | 1843\nGrace | Admiral (https://example.com/hopper) | 1952\n\nAnd more to come.') !== -1, post);
});
