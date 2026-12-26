'use strict';

// Writing help, item 14 (issue #22): Tufte side notes. The working .md keeps Pandoc Markdown's
// syntax: ^[note] is a numbered side note, [text]{.marginnote} an unnumbered margin note,
// [words]{.newthought} a paragraph's opening words and ::: {.fullwidth} … ::: a full-width block.
// These tests hold the syntax, the round trip of the working file and each export of notes.
var test = require('node:test');
var assert = require('node:assert/strict');
var Notes = require('../src/notes.js');
var Core = require('../src/core.js');
var Latex = require('../src/latex.js');
var Docx = require('../src/docx.js');
var Publish = require('../src/publishing.js');

var OLDER_FILE = [
  '<!-- title: A field guide -->',
  '',
  '# Field notes',
  '',
  'The plan is {quick || >fast} and {~~very~~} cheap.',
  '',
  ':::alt [2]',
  'First take.',
  '---',
  'Second take.',
  ':::',
  '',
  ':::ghost',
  'A ghosted paragraph.',
  ':::',
  '',
  '- one',
  '',
  '- two',
  '',
  '1. first',
  '',
  '> A quotation [with brackets] and {braces}.',
  '',
  '---',
  '',
  'A [link](https://example.com) and ![an image](wo-img://x1) and $x^2$.',
  '',
  '<!-- overflow -->',
  '',
  'A spare card.',
  ''
].join('\n');

var NOTED_FILE = [
  '# Margins',
  '',
  '[In the beginning]{.newthought} the margin held^[A side note with *emphasis*.] the notes.',
  '',
  'Some words.[A margin note.]{.marginnote} More words.',
  '',
  '::: {.fullwidth}',
  'A wide paragraph^[Its note.].',
  '',
  ':::ghost',
  'A wide ghost.',
  ':::',
  ':::',
  '',
  'After.',
  ''
].join('\n');

test('readAt finds a side note, a margin note and a new thought, and nothing else', function () {
  assert.deepEqual(Notes.readAt('a^[one [two] three]b', 1), { token: { kind: 'note', style: 'side', text: 'one [two] three' }, end: 19 });
  assert.deepEqual(Notes.readAt('[A note]{.marginnote}', 0), { token: { kind: 'note', style: 'margin', text: 'A note' }, end: 21 });
  assert.deepEqual(Notes.readAt('[Once]{.newthought} upon', 0), { token: { kind: 'newthought', text: 'Once' }, end: 19 });
  assert.equal(Notes.readAt('[a link](https://x)', 0), null);
  assert.equal(Notes.readAt('[unclosed {.marginnote}', 0), null);
  assert.equal(Notes.readAt('^[unclosed', 0), null);
  assert.equal(Notes.readAt('x^2', 1), null);
  assert.equal(Notes.readAt('plain', 0), null);
  assert.deepEqual(Notes.readAt('^[a \\] b]', 0).token.text, 'a \\] b');
});

test('serialize writes each token back as Pandoc Markdown, and markup wraps words as a note', function () {
  assert.equal(Notes.serialize({ kind: 'note', style: 'side', text: 'x' }), '^[x]');
  assert.equal(Notes.serialize({ kind: 'note', style: 'margin', text: 'y' }), '[y]{.marginnote}');
  assert.equal(Notes.serialize({ kind: 'newthought', text: 'Once' }), '[Once]{.newthought}');
  assert.equal(Notes.markup('side', 'z'), '^[z]');
  assert.equal(Notes.markup('margin', ''), '[]{.marginnote}');
});

test('split cuts text into words and notes', function () {
  assert.deepEqual(Notes.split('a^[b]c[d]{.marginnote}'), [
    { kind: 'text', value: 'a' },
    { kind: 'note', style: 'side', text: 'b' },
    { kind: 'text', value: 'c' },
    { kind: 'note', style: 'margin', text: 'd' }
  ]);
  assert.deepEqual(Notes.split(''), []);
});

test('the inline parser reads notes before alternatives, and the clean text leaves them out', function () {
  var tokens = Core.parseInlineTokens('Fast^[{not || an alt}] and [wide]{.marginnote} {a || >b}.');
  assert.deepEqual(tokens.map(function (t) { return t.kind; }), ['text', 'note', 'text', 'note', 'text', 'alt', 'text']);
  assert.equal(tokens[1].text, '{not || an alt}');
  assert.equal(tokens[1].start, 4);
  assert.equal(tokens[1].end, 22);
  assert.equal(Core.serializeInlineTokens(tokens), 'Fast^[{not || an alt}] and [wide]{.marginnote} {a || >b}.');
  assert.equal(Core.resolveInlineClean('Fast^[a note] and [Then]{.newthought} b [m]{.marginnote}.'), 'Fast and Then b.');
  assert.equal(
    Core.resolveInlineClean('Fast^[a note] and [Then]{.newthought} {a || >b}.', { keepNotes: true }),
    'Fast^[a note] and [Then]{.newthought} b.'
  );
});

test('an older file without notes reads as before, and is written as before but for its one card\'s marker (ADR 0074)', function () {
  var doc = Core.parseWorkingMarkdown(OLDER_FILE);
  doc.blocks.forEach(function (b) { assert.equal('fullwidth' in b, false); });
  var again = Core.serializeWorkingMarkdown(doc);
  assert.equal(Core.serializeWorkingMarkdown(Core.parseWorkingMarkdown(again)), again);
  var before = [
    '<!-- title: A field guide -->', '', '# Field notes', '', 'The plan is {quick || >fast} and {~~very~~} cheap.', '',
    ':::alt [2]', 'First take.', '---', 'Second take.', ':::', '', ':::ghost', 'A ghosted paragraph.', ':::', '',
    '- one', '', '- two', '', '1. first', '', '> A quotation [with brackets] and {braces}.', '', '---', '',
    'A [link](https://example.com) and ![an image](wo-img://x1) and $x^2$.', '', '<!-- overflow -->', '', 'A spare card.', ''
  ].join('\n');
  assert.equal(again, before.replace('A spare card.', '<!-- card -->\n\nA spare card.'));
  assert.equal(Core.serializeWorkingMarkdown(doc, { forComparing: true }), before);
});

test('a file with notes and a full-width block round-trips through the page model', function () {
  var doc = Core.parseWorkingMarkdown(NOTED_FILE);
  assert.deepEqual(doc.blocks.map(function (b) { return [b.type, Boolean(b.fullwidth), Boolean(b.ghosted)]; }), [
    ['h1', false, false], ['p', false, false], ['p', false, false], ['p', true, false], ['p', true, true], ['p', false, false]
  ]);
  assert.equal(Core.serializeWorkingMarkdown(doc), NOTED_FILE);
});

test('an unclosed full-width fence takes the rest of the file', function () {
  var doc = Core.parseWorkingMarkdown('::: {.fullwidth}\nWide.\n\nWider.');
  assert.deepEqual(doc.blocks.map(function (b) { return b.fullwidth; }), [true, true]);
  assert.equal(Core.parseWorkingMarkdown('::: {.fullwidth}\n:::').blocks[0].fullwidth, true);
});

test('the clean blocks, the stats and the Lab leave note text out', function () {
  var doc = Core.parseWorkingMarkdown(NOTED_FILE);
  var texts = Core.resolveCleanBlocks(doc).map(function (b) { return b.text; });
  assert.deepEqual(texts, ['Margins', 'In the beginning the margin held the notes.', 'Some words. More words.', 'A wide paragraph.', 'After.']);
  assert.equal(Core.resolveCleanBlocks(doc, { keepNotes: true })[3].fullwidth, true);
  assert.equal(Core.computeDocumentStats(doc).activeWords, Core.countWords(texts.join(' ')));
});

test('Markdown export keeps the Pandoc syntax and the full-width fence', function () {
  var md = Core.serializeCleanMarkdown(Core.parseWorkingMarkdown(NOTED_FILE + '\n- a^[n]\n- b\n'));
  assert.equal(md, [
    '# Margins', '', '[In the beginning]{.newthought} the margin held^[A side note with *emphasis*.] the notes.', '',
    'Some words.[A margin note.]{.marginnote} More words.', '', '::: {.fullwidth}', 'A wide paragraph^[Its note.].', ':::', '',
    'After.', '', '- a^[n]', '- b', ''
  ].join('\n'));
});

test('the Tufte handout maps headings, notes, new thoughts and full-width blocks', function () {
  var doc = Core.parseWorkingMarkdown('# Margins\n\n# Top\n\n## Part\n\n### Bit\n\n' + NOTED_FILE.split('\n').slice(2).join('\n') + '\n- a\n\n1. b\n\n> q\n\n---\n\n$x^2$ & co\n');
  var tex = Notes.tufteLatex(doc, Core, 'handout');
  assert.match(tex, /^\\documentclass\{tufte-handout\}/);
  assert.match(tex, /\\usepackage\{amsmath,amssymb\}/);
  assert.match(tex, /\\title\{Margins\}/);
  assert.match(tex, /\\maketitle/);
  assert.doesNotMatch(tex, /\\section\{Margins\}/);
  assert.match(tex, /\\section\{Top\}\n/);
  assert.match(tex, /\\subsection\{Part\}\n/);
  assert.match(tex, /\\paragraph\{Bit\}\n/);
  assert.match(tex, /\\newthought\{In the beginning\} the margin held\\sidenote\{A side note with \\emph\{emphasis\}.\} the notes\./);
  assert.match(tex, /Some words\.\\marginnote\{A margin note\.\} More words\./);
  assert.match(tex, /\\begin\{fullwidth\}\nA wide paragraph \{\\footnotesize \(Its note\.\)\}\.\n\n\\end\{fullwidth\}/, 'a wide block has no margin, so its notes sit inline');
  assert.match(tex, /\\begin\{itemize\}\n {2}\\item a\n\\end\{itemize\}/);
  assert.match(tex, /\\begin\{enumerate\}\n {2}\\item b\n\\end\{enumerate\}/);
  assert.match(tex, /\\begin\{quote\}\nq\n\\end\{quote\}/);
  assert.match(tex, /\$x\^2\$ \\& co/);
  assert.doesNotMatch(tex, /wide ghost/);
  assert.match(tex, /\\end\{document\}$/);
});

test('the Tufte book uses chapters, and a draft without a title or math has neither', function () {
  var tex = Notes.tufteLatex(Core.parseWorkingMarkdown('# One\n\nLead.\n\n# Again\n\n## Two\n\n### Three\n\n::: {.fullwidth}\nWide.\n:::'), Core, 'book');
  assert.match(tex, /^\\documentclass\{tufte-book\}/);
  assert.match(tex, /\\title\{One\}/);
  assert.doesNotMatch(tex, /\\chapter\{One\}/);
  assert.match(tex, /\\chapter\{Again\}/);
  assert.match(tex, /\\section\{Two\}/);
  assert.match(tex, /\\subsection\{Three\}/);
  assert.match(tex, /\\begin\{fullwidth\}\nWide\.\n\n\\end\{fullwidth\}\n\n\\end\{document\}/);
  var bare = Notes.tufteLatex(Core.parseWorkingMarkdown('Lead.\n\n## Two'), Core, 'book');
  assert.doesNotMatch(bare, /\\title|\\maketitle|amsmath/);
  assert.equal(Notes.tufteLatex(null, Core, 'book').indexOf('\\begin{document}') > 0, true);
});

test('the article LaTeX keeps its output for a draft without notes and makes notes footnotes', function () {
  var plain = Core.parseWorkingMarkdown('# T\n\nWords {a || >b}.');
  assert.equal(Latex.exportLatex(plain).indexOf('\\footnote'), -1);
  var tex = Latex.exportLatex(Core.parseWorkingMarkdown('# T\n\n[Then]{.newthought} words^[side] and[m]{.marginnote}.'));
  assert.match(tex, /\\textsc\{Then\} words\\footnote\{side\} and\\marginpar\{\\footnotesize m\}\./);
});

test('HTML export shows side notes, margin notes, new thoughts and full-width blocks', function () {
  var doc = Core.parseWorkingMarkdown('# Margins & more\n\n' + NOTED_FILE.split('\n').slice(2).join('\n') + '\n- a\n- b\n\n1. c\n\n> q\n\n---\n\nAn ![x](wo-img://i1) image.');
  doc.meta.images = { i1: { dataUri: 'data:image/png;base64,AAAA' } };
  var html = Notes.html(doc, Core, Publish.renderHtmlRuns);
  assert.match(html, /^<!DOCTYPE html>/);
  assert.match(html, /<title>Margins &amp; more<\/title>/);
  assert.match(html, /<h1>Margins &amp; more<\/h1>/);
  assert.match(html, /<span class="newthought">In the beginning<\/span> the margin held<label for="sn-1" class="margin-toggle sidenote-number"><\/label><input type="checkbox" id="sn-1" class="margin-toggle"\/><span class="sidenote">A side note with <em>emphasis<\/em>.<\/span> the notes\./);
  assert.match(html, /<label for="mn-2" class="margin-toggle">&#8853;<\/label><input type="checkbox" id="mn-2" class="margin-toggle"\/><span class="marginnote">A margin note\.<\/span>/);
  assert.match(html, /<div class="fullwidth">\n<p>A wide paragraph <span class="inline-note">\(Its note\.\)<\/span>\.<\/p>/);
  assert.match(html, /<ul>\n<li>a<\/li>\n<li>b<\/li>\n<\/ul>/);
  assert.match(html, /<ol>\n<li>c<\/li>\n<\/ol>/);
  assert.match(html, /<blockquote><p>q<\/p><\/blockquote>/);
  assert.match(html, /<hr \/>/);
  assert.match(html, /src="data:image\/png;base64,AAAA"/);
  assert.match(html, /\.sidenote/);
  assert.doesNotMatch(html, /<script|https?:/);
  assert.match(Notes.html(Core.parseWorkingMarkdown('Just words.'), Core, Publish.renderHtmlRuns), /<title>Untitled<\/title>/);
});

test('the article alone, as a published page takes it: its title and the body the HTML export wraps', function () {
  var doc = Core.parseWorkingMarkdown('# Margins & more\n\n' + NOTED_FILE.split('\n').slice(2).join('\n'));
  var article = Notes.article(doc, Core, Publish.renderHtmlRuns);
  assert.equal(article.title, 'Margins & more');
  assert.match(article.html, /^<h1>Margins &amp; more<\/h1>/);
  assert.match(article.html, /<span class="sidenote">/);
  assert.doesNotMatch(article.html, /<html|<head|<style|<article/);
  assert.ok(Notes.html(doc, Core, Publish.renderHtmlRuns).indexOf('<article>\n' + article.html + '\n</article>') !== -1);
  assert.equal(Notes.article(Core.parseWorkingMarkdown('Just words.'), Core, Publish.renderHtmlRuns).title, '');
});

test('Word export turns notes into real footnotes, and leaves a draft without notes as it was', function () {
  var footnotes = [];
  var runs = Notes.docxRuns('a^[b]c[Then]{.newthought}[m]{.marginnote}', function (t) { return '<r>' + t + '</r>'; }, footnotes);
  assert.equal(runs, '<r>a</r><w:r><w:rPr><w:vertAlign w:val="superscript"/></w:rPr><w:footnoteReference w:id="1"/></w:r><r>c</r><r>Then</r><w:r><w:rPr><w:vertAlign w:val="superscript"/></w:rPr><w:footnoteReference w:id="2"/></w:r>');
  assert.deepEqual(footnotes, ['<r>b</r>', '<r>m</r>']);
  var xml = Notes.docxFootnotesXml(footnotes);
  assert.match(xml, /<w:footnote w:type="separator" w:id="-1">/);
  assert.match(xml, /<w:footnote w:id="2"><w:p>.*<w:footnoteRef\/>.*<r>m<\/r><\/w:p><\/w:footnote>/);

  function zipText(bytes) { return Buffer.from(bytes).toString('latin1'); }
  var plain = zipText(Docx.exportDocxBytes(Core.parseWorkingMarkdown('# T\n\nWords.')));
  assert.equal(plain.indexOf('footnotes'), -1);
  var noted = zipText(Docx.exportDocxBytes(Core.parseWorkingMarkdown('# T\n\nWords^[A note.] here.\n\n- item[m]{.marginnote}')));
  assert.match(noted, /word\/footnotes\.xml/);
  assert.match(noted, /<w:footnoteReference w:id="1"\/>/);
  assert.match(noted, /<w:footnoteReference w:id="2"\/>/);
  assert.match(noted, /relationships\/footnotes" Target="footnotes.xml"/);
  assert.match(noted, /wordprocessingml\.footnotes\+xml/);
  assert.match(noted, /A note\./);
});

test('kept notes survive copy-as-Markdown style resolution of a block', function () {
  assert.equal(Core.resolveInlineClean('a ^[x]  b', { keepNotes: true }), 'a ^[x]  b');
});

test('clean keeps a note on one line and its brackets balanced, so the syntax stays whole', function () {
  assert.equal(Notes.clean('  one\n two  '), 'one two');
  assert.equal(Notes.clean('a [b] c'), 'a [b] c');
  assert.equal(Notes.clean('a] b [c'), 'a) b (c');
  assert.equal(Notes.readAt(Notes.markup('side', Notes.clean('x ] y')), 0).end, 8);
});
