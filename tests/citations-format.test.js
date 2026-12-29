'use strict';

// Citations in the working .md and in every export (review of 23 December 2026, EN-04 C; ADR 0055):
// Pandoc's syntax kept in the text, the BibTeX in a section of the .md and in the draft's meta,
// (Author, year) and a reference list where an export has no citations of its own.
var test = require('node:test');
var assert = require('node:assert/strict');
var Core = require('../src/core.js');
var Lab = require('../src/lab.js');
var Docx = require('../src/docx.js');
var Latex = require('../src/latex.js');
var Notes = require('../src/notes.js');
var Publish = require('../src/publishing.js');
var Critic = require('../src/critic-markup.js');

var BIB = '@article{smith2020,\n  author = {Smith, Jane and Jones, Bob},\n  title = {The Big Question},\n  journal = {Journal of Things},\n  year = 2020\n}\n\n' +
  '@book{doe2019,\n  author = {Doe, John},\n  title = {A Book},\n  publisher = {Press},\n  year = 2019\n}\n\n' +
  '@book{unused1999, author = {Never, Cited}, title = {Unused}, year = 1999}';
var BODY = '# Study\n\nIt is settled [@smith2020, p. 12]. As @doe2019 says, not quite [see @doe2019; @nobody].';
var SECTION = '\n\n<!-- overflow-notes -->\n\n<!-- references -->\n\n```bibtex\n' + BIB + '\n```\n';
var PIECE = BODY + SECTION;

function parse(md, opts) {
  return Core.parseWorkingMarkdown(md, Object.assign({ title: 'Study' }, opts));
}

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

test('the references are read from their section into the draft, and the citations stay in the text as written', function () {
  var doc = parse(PIECE);
  assert.equal(doc.meta.references, BIB);
  assert.equal(doc.meta.overflowNotes, '');
  assert.deepEqual(doc.blocks.map(function (b) { return b.type; }), ['h1', 'p']);
  assert.equal(doc.blocks[1].variants[0], 'It is settled [@smith2020, p. 12]. As @doe2019 says, not quite [see @doe2019; @nobody].');
});

test('the working .md is written back byte for byte, the references after the overflow notes and before the images', function () {
  assert.equal(Core.serializeWorkingMarkdown(parse(PIECE)), PIECE);
  var full = BODY + '\n\n<!-- overflow -->\n\n<!-- card -->\n\nA card.\n\n<!-- overflow-notes -->\n\nSome notes.\n\n<!-- references -->\n\n```bibtex\n' + BIB + '\n```\n';
  var doc = parse(full);
  assert.equal(doc.meta.overflowNotes, 'Some notes.');
  assert.equal(doc.overflow.length, 1);
  assert.equal(Core.serializeWorkingMarkdown(doc), full);
});

test('a draft with no references is written exactly as before', function () {
  var plain = '# T\n\nWords [@smith2020] and @doe2019.\n';
  assert.equal(Core.serializeWorkingMarkdown(Core.parseWorkingMarkdown(plain)), plain);
  assert.equal(Core.parseWorkingMarkdown(plain).meta.references, undefined);
});

test('an older Write_On shows the BibTeX at the foot of its overflow notes, and what it saves is read back whole', function () {
  // An older copy splits at the markers it knows: everything after <!-- overflow-notes --> is its notes.
  var olderNotes = PIECE.split('<!-- overflow-notes -->')[1].trim();
  assert.match(olderNotes, /^<!-- references -->\n\n```bibtex\n@article\{smith2020/);
  var savedByOlder = BODY + '\n\n<!-- overflow-notes -->\n\n' + olderNotes + '\n';
  assert.equal(parse(savedByOlder).meta.references, BIB);
});

test('the references in the file win over the ones a draft already had; a file without the section keeps the draft\'s', function () {
  assert.equal(parse(PIECE, { meta: { references: '@book{old, title = {Old}}' } }).meta.references, BIB);
  assert.equal(parse(BODY + '\n', { meta: { references: '@book{old, title = {Old}}' } }).meta.references, '@book{old, title = {Old}}');
});

test('a section without its fence is read too (one typed by hand)', function () {
  assert.equal(parse(BODY + '\n\n<!-- references -->\n\n@book{a, title = {T}}\n').meta.references, '@book{a, title = {T}}');
});

test('the citation\'s words are not the draft\'s: a bracketed one is not counted, one in running text counts as its author', function () {
  var doc = parse(PIECE);
  var clean = Core.resolveCleanBlocks(doc);
  assert.equal(clean[1].text, 'It is settled. As Doe says, not quite.');
  assert.equal(Core.computeDocumentStats(doc).activeWords, 9);
  assert.equal(Core.computeDocumentStats(doc).sentences, 3);
});

test('the Lab does not read a citation', function () {
  var long = 'The committee wrote the report and the board then read it with care and the chair at last signed it after a very long wait and';
  var doc = parse('# T\n\nShort one [@smith2020, see the long discussion of this in chapter four and in chapter five and again in chapter six and seven and eight and nine and ten].\n' + SECTION);
  assert.equal(Lab.analyzeLab(doc).findings.length, 0);
  assert.ok(Lab.analyzeLab(parse('# T\n\n' + long + ' more.\n')).findings.length > 0);
});

test('with the citations as text: (Author, year) in the words and a reference list at the end', function () {
  var blocks = Core.resolveCleanBlocks(parse(PIECE), { citations: 'text' });
  assert.equal(blocks[1].text, 'It is settled (Smith & Jones, 2020, p. 12). As Doe (2019) says, not quite (see Doe, 2019; nobody?).');
  assert.deepEqual(blocks.slice(2).map(function (b) { return b.type; }), ['h2', 'p', 'p']);
  assert.equal(blocks[2].text, 'References');
  assert.equal(blocks[3].text, 'Doe, J. (2019). *A Book*. Press.');
  assert.equal(blocks[4].text, 'Smith, J., & Jones, B. (2020). The Big Question. *Journal of Things*.');
});

test('a draft that cites nothing it has gets no list; code keeps what looks like a citation', function () {
  var doc = parse('# T\n\nCode `[@smith2020]` and [@nobody].\n\n```\n[@smith2020]\n```\n' + SECTION);
  var blocks = Core.resolveCleanBlocks(doc, { citations: 'text' });
  assert.deepEqual(blocks.map(function (b) { return b.text; }), ['T', 'Code `[@smith2020]` and (nobody?).', '[@smith2020]']);
});

test('a citation in a table cell, in a take and in a note is read where it is', function () {
  var doc = parse('| Claim | Source |\n|---|---|\n| Big | [@doe2019] |\n\nA {first [@doe2019] || >second [@smith2020]} take^[see @doe2019].\n' + SECTION);
  var blocks = Core.resolveCleanBlocks(doc, { citations: 'text', keepNotes: true });
  assert.equal(blocks[0].text, '| Claim | Source |\n|---|---|\n| Big | (Doe, 2019) |');
  assert.equal(blocks[1].text, 'A second (Smith & Jones, 2020) take^[see Doe (2019)].');
  assert.equal(blocks.length, 5);
  assert.deepEqual(Core.citedKeys(doc), { found: ['doe2019', 'smith2020'], missing: [] });
});

test('the keys a draft cites: those with a reference and those without, ghosted words left out', function () {
  var doc = parse(PIECE.replace('It is settled', 'It {~~[@ghosted]~~} is settled'));
  assert.deepEqual(Core.citedKeys(doc), { found: ['smith2020', 'doe2019'], missing: ['nobody'] });
  assert.deepEqual(Core.citedKeys(null), { found: [], missing: [] });
});

test('a line as it will read, for a place that shows one (a table\'s cell)', function () {
  var doc = parse(PIECE);
  assert.equal(Core.citationsAsText('Big [@doe2019]', doc), 'Big (Doe, 2019)');
  assert.equal(Core.citationsAsText('No citation', doc), 'No citation');
});

test('clean Markdown keeps Pandoc\'s syntax and carries the BibTeX in its section; without citations, no section', function () {
  var md = Core.serializeCleanMarkdown(parse(PIECE));
  assert.equal(md, BODY + '\n\n<!-- references -->\n\n```bibtex\n' + BIB + '\n```\n');
  assert.equal(parse(md).meta.references, BIB, 'and it opens again with its references');
  assert.equal(Core.serializeCleanMarkdown(parse('# T\n\nNo citations here.\n' + SECTION)), '# T\n\nNo citations here.\n');
});

test('CriticMarkup keeps the syntax', function () {
  var doc = parse('A {first || >second} take [@smith2020, p. 12] and @doe2019.\n' + SECTION);
  assert.equal(Critic.markdown(doc, Core), 'A {~~first~>second~~}{>>wo:take 2/2 6a77xv<<} take [@smith2020, p. 12] and @doe2019.\n\n{>>wo:all take 1 baump2 e9iczq<<}\n');
});

test('LaTeX: natbib\'s commands and a bibliography from references.bib', function () {
  var tex = Latex.exportLatex(parse(PIECE));
  assert.ok(tex.indexOf('It is settled \\citep[p. 12]{smith2020}. As \\citet{doe2019} says, not quite \\citetext{see \\citealp{doe2019}; \\citealp{nobody}}.') !== -1, tex);
  assert.match(tex, /\\usepackage\{natbib\}/);
  assert.ok(tex.indexOf('\\bibliographystyle{plainnat}\n\\bibliography{references}\n\n\\end{document}') !== -1, tex);
  var none = Latex.exportLatex(parse('# T\n\nNo citations, though @doe2019x is written.\n' + SECTION));
  assert.doesNotMatch(none, /natbib|bibliography/);
});

test('both Tufte exports: the same commands and bibliography (the classes load natbib themselves)', function () {
  ['handout', 'book'].forEach(function (kind) {
    var tex = Notes.tufteLatex(parse(PIECE), Core, kind);
    assert.ok(tex.indexOf('\\citep[p. 12]{smith2020}. As \\citet{doe2019} says') !== -1, tex);
    assert.ok(tex.indexOf('\\bibliographystyle{plainnat}\n\\bibliography{references}\n\n\\end{document}') !== -1, tex);
    assert.doesNotMatch(tex, /usepackage\{natbib\}/);
  });
});

test('LaTeX for a PDF made from the .tex alone: the bibliography written into it', function () {
  var tex = Latex.exportLatex(parse(PIECE), { bibliography: 'inline' });
  assert.ok(tex.indexOf('\\begin{thebibliography}{99}\n\\bibitem[Doe(2019)]{doe2019} Doe, J. (2019). \\emph{A Book}. Press.\n' +
    '\\bibitem[Smith \\& Jones(2020)]{smith2020} Smith, J., \\& Jones, B. (2020). The Big Question. \\emph{Journal of Things}.\n\\end{thebibliography}') !== -1, tex);
  assert.doesNotMatch(tex, /\\bibliography\{/);
  assert.match(Notes.tufteLatex(parse(PIECE), Core, 'handout', { bibliography: 'inline' }), /\\begin\{thebibliography\}/);
});

test('LaTeX: a citation in a table cell and in a note', function () {
  var doc = parse('| Claim | Source |\n|---|---|\n| Big | [@doe2019] |\n\nA note^[see @doe2019].\n' + SECTION);
  var tex = Latex.exportLatex(doc);
  assert.ok(tex.indexOf('Big & \\citep{doe2019} \\\\') !== -1, tex);
  assert.ok(tex.indexOf('\\footnote{see \\citet{doe2019}}') !== -1, tex);
});

test('Word: (Author, year) in the text and the reference list as its last paragraphs', function () {
  var xml = part(Docx.exportDocxBytes(parse(PIECE)), 'word/document.xml');
  assert.match(xml, /It is settled \(Smith &amp; Jones, 2020, p\. 12\)\. As Doe \(2019\) says/);
  assert.match(xml, /<w:pStyle w:val="Heading2"\/>.*?References/);
  assert.match(xml, /Doe, J\. \(2019\)\. <\/w:t><\/w:r><w:r><w:rPr><w:i\/><\/w:rPr><w:t xml:space="preserve">A Book<\/w:t>/);
  assert.equal(xml.indexOf('@smith2020'), -1);
});

test('HTML with margin notes and a published page: the same, the list in plain paragraphs', function () {
  var page = Notes.html(parse(PIECE), Core, Publish.renderHtmlRuns);
  assert.ok(page.indexOf('<p>It is settled (Smith &amp; Jones, 2020, p. 12). As Doe (2019) says, not quite (see Doe, 2019; nobody?).</p>') !== -1, page);
  assert.ok(page.indexOf('<h2>References</h2>\n<p>Doe, J. (2019). <em>A Book</em>. Press.</p>') !== -1, page);
  var article = Notes.article(parse(PIECE), Core, Publish.renderHtmlRuns, { keepImageRefs: true }).html;
  assert.ok(article.indexOf('<h2>References</h2>') !== -1);
  assert.doesNotMatch(article, /<[^>]+\s(?:id|style|class)=/, 'nothing the published page\'s allowlist would have to learn');
});

test('Ghost and LinkedIn: (Author, year) and the list', function () {
  var doc = parse(PIECE);
  var html = Publish.buildGhostPostHtml(doc, { title: 'Study' });
  assert.ok(html.indexOf('(Smith &amp; Jones, 2020, p. 12)') !== -1, html);
  assert.ok(html.indexOf('<h2>References</h2>') !== -1, html);
  assert.ok(html.indexOf('<p>Doe, J. (2019). <em>A Book</em>. Press.</p>') !== -1, html);
  var post = Publish.formatDraftForLinkedin(doc).text;
  assert.ok(post.indexOf('It is settled (Smith & Jones, 2020, p. 12). As Doe (2019) says') !== -1, post);
  assert.ok(post.indexOf('Doe, J. (2019). A Book. Press.') !== -1, post);
  assert.equal(post.indexOf('@doe2019'), -1);
});

test('a reference with a DOI is a link in HTML', function () {
  var doc = parse('See [@a].\n\n<!-- references -->\n\n@article{a, author = {Ay, Bee}, title = {T_1 *x*}, journal = {J}, year = 2001, doi = {10.1/x_y}}\n');
  var page = Notes.html(doc, Core, Publish.renderHtmlRuns);
  assert.match(page, /<p>Ay, B\. \(2001\)\. T_1 \*x\*\. <em>J<\/em>\. <a href="https:\/\/doi\.org\/10\.1\/x_y"[^>]*>https:\/\/doi\.org\/10\.1\/x_y<\/a><\/p>/);
});
