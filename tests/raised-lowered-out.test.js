'use strict';

// Superscript and subscript in every other way out (stream #420, brief S2; ADR 0096): Word, the three .tex
// exports, the HTML page, Copy as HTML, Copy for LinkedIn and the text of a finished piece, CriticMarkup and
// clean Markdown.
var test = require('node:test');
var assert = require('node:assert/strict');
var fs = require('node:fs');
var path = require('node:path');
var Core = require('../src/core.js');
var Critic = require('../src/critic-plain.js');
var Docx = require('../src/docx.js');
var Latex = require('../src/latex.js');
var Notes = require('../src/notes.js');
var Publish = require('../src/publishing.js');
var Runs = require('../src/inline-runs.js');
var draft = require('./helpers/marked-draft.js');

var FIXTURE = path.join(__dirname, '..', 'server', 'test', 'fixtures', 'latex', 'raised-lowered.tex');

function doc(md) {
  return Core.parseWorkingMarkdown(md === undefined ? draft.MD : md);
}

/** One stored entry of a zip, by name. */
function part(bytes, name) {
  var buf = Buffer.from(bytes);
  for (var i = 0; i + 30 < buf.length; i += 1) {
    if (buf.readUInt32LE(i) !== 0x04034b50) continue;
    var size = buf.readUInt32LE(i + 18);
    var from = i + 30 + buf.readUInt16LE(i + 26) + buf.readUInt16LE(i + 28);
    if (buf.slice(i + 30, i + 30 + buf.readUInt16LE(i + 26)).toString() === name) return buf.slice(from, from + size).toString('utf8');
  }
  return '';
}

/** Word's runs as [words, rPr] pairs. */
function wordRuns(xml) {
  return (xml.match(/<w:r>[\s\S]*?<\/w:r>/g) || []).map(function (run) {
    var text = /<w:t[^>]*>([^<]*)<\/w:t>/.exec(run);
    var props = /<w:rPr>([\s\S]*?)<\/w:rPr>/.exec(run);
    return [text ? text[1] : '', props ? props[1] : ''];
  });
}

var SUP = '<w:vertAlign w:val="superscript"/>';
var SUB = '<w:vertAlign w:val="subscript"/>';

function count(text, piece) {
  return text.split(piece).length - 1;
}

test('Word: every raised and lowered word is a run of its own, in prose, bold, italic, a heading, a list, a quotation, a take, a link and a table', function () {
  var runs = wordRuns(part(Docx.exportDocxBytes(doc()), 'word/document.xml'));
  var raised = runs.filter(function (r) { return r[1].indexOf(SUP) !== -1 && r[0] !== ''; });
  var lowered = runs.filter(function (r) { return r[1].indexOf(SUB) !== -1; });
  assert.deepEqual(raised.map(function (r) { return r[0]; }), draft.RAISED);
  assert.deepEqual(lowered.map(function (r) { return r[0]; }), draft.LOWERED);
  assert.ok(runs.some(function (r) { return r[0] === '2' && r[1] === '<w:b/>' + SUP; }), 'bold, then raised');
  assert.ok(runs.some(function (r) { return r[0] === '2' && r[1] === '<w:i/>' + SUB; }), 'italic, then lowered');
  assert.ok(runs.some(function (r) { return r[0] === '2' && r[1] === '<w:rStyle w:val="Hyperlink"/>' + SUB; }), 'the link\'s style first');
  assert.ok(runs.some(function (r) { return r[0] === '~~H~2~O~~'; }), 'struck with a lowered word: as typed');
});

test('Word: vertAlign comes last in w:rPr, a side note keeps its marks, and code, equations and struck words can be raised', function () {
  var notes = part(Docx.exportDocxBytes(doc()), 'word/footnotes.xml');
  assert.ok(wordRuns(notes).some(function (r) { return r[0] === '2' && r[1] === SUP; }), 'the note\'s m²');
  var runs = wordRuns(part(Docx.exportDocxBytes(doc('a ^**`b`**^ c ^$x$^ d ~~m^2^~~ e ^g[f](https://e.org/)^.')), 'word/document.xml'));
  var props = {};
  runs.forEach(function (r) { props[r[0]] = r[1]; });
  assert.match(props.b, /^<w:rFonts [^>]*\/><w:shd [^>]*\/><w:vertAlign w:val="superscript"\/>$/);
  assert.equal(props.x, '<w:rFonts w:ascii="Cambria Math" w:hAnsi="Cambria Math"/><w:i/>' + SUP);
  assert.equal(props['2'], '<w:strike/>' + SUP);
  assert.equal(props.f, '<w:rStyle w:val="Hyperlink"/>' + SUP, 'a whole link raised');
});

var TEX = {
  article: function (d) { return Latex.exportLatex(d); },
  book: function (d) { return Notes.tufteLatex(d, Core, 'book'); },
  handout: function (d) { return Notes.tufteLatex(d, Core, 'handout'); }
};

Object.keys(TEX).forEach(function (kind) {
  test('LaTeX ' + kind + ': \\textsuperscript and \\textsubscript everywhere, the title taken from the heading too', function () {
    var tex = TEX[kind](doc());
    assert.match(tex, /\\title\{CO\\textsubscript\{2\} at 15 kWh\/m\\textsuperscript\{2\}a\}/);
    assert.equal(count(tex, '\\textsuperscript{'), draft.RAISED.length + 1, 'and the side note\'s');
    assert.equal(count(tex, '\\textsubscript{'), draft.LOWERED.length);
    assert.ok(tex.indexOf('\\textsuperscript{\\textbf{2}}') !== -1 && tex.indexOf('\\textsubscript{\\emph{2}}') !== -1, 'bold and italic');
    assert.ok(tex.indexOf('\\textsuperscript{st}') !== -1);
    assert.ok(tex.indexOf('\\href{https://e.org/a}{link to CO\\textsubscript{2}}') !== -1);
    assert.ok(tex.indexOf('\\textasciitilde{}\\textasciitilde{}H\\textasciitilde{}2\\textasciitilde{}O\\textasciitilde{}\\textasciitilde{}') !== -1, 'as typed');
  });
});

test('LaTeX: a raised equation, whole link and struck word, and a heading\'s title without its note', function () {
  var tex = Latex.exportLatex(doc('^$x$^ ^b[a](https://e.org/)^ ~~m^2^~~'));
  assert.ok(tex.indexOf('\\textsuperscript{$x$}') !== -1);
  assert.ok(tex.indexOf('\\textsuperscript{b}\\textsuperscript{\\href{https://e.org/}{a}}') !== -1);
  assert.ok(tex.indexOf('\\sout{m}\\sout{\\textsuperscript{2}}') !== -1);
  assert.match(Latex.exportLatex(doc('# A *fine* [m^2^](https://e.org/)\n\nx')), /\\title\{A \\emph\{fine\} \\href\{https:\/\/e\.org\/\}\{m\\textsuperscript\{2\}\}\}/);
  assert.match(Notes.tufteLatex(doc('# The m^2^^[Said.]\n\nx'), Core, 'book'), /\\title\{The m\\textsuperscript\{2\}\}/);
});

test('the server compiles the fixture that is the article export of a marked draft (server/test/latex-run.test.js, deploy/smoke.sh)', function () {
  assert.equal(fs.readFileSync(FIXTURE, 'utf8'), Latex.exportLatex(doc()));
});

test('HTML page: <sup> and <sub>, the title too, and lines no taller for them', function () {
  var html = Notes.html(doc(), Core, Publish.renderHtmlRuns);
  assert.ok(html.indexOf('<h1>CO<sub>2</sub> at 15 kWh/m<sup>2</sup>a</h1>') !== -1);
  assert.ok(html.indexOf('<title>CO2 at 15 kWh/m2a</title>') !== -1, 'the tab\'s name takes no tags');
  assert.equal(count(html, '<sup>'), draft.RAISED.length + 1);
  assert.equal(count(html, '<sub>'), draft.LOWERED.length);
  assert.ok(html.indexOf('<sup><strong>2</strong></sup>') !== -1 && html.indexOf('<sub><em>2</em></sub>') !== -1);
  assert.ok(html.indexOf('sup,sub{font-size:.7em;line-height:0}\nsup{vertical-align:.5em}\nsub{vertical-align:-.25em}') !== -1);
  assert.equal(Notes.html(doc('No marks.^[A note.]'), Core, Publish.renderHtmlRuns).indexOf('line-height:0'), -1, 'none without a mark');
  var copied = Notes.plainHtml(doc(), Core, Publish.renderHtmlRuns);
  assert.equal(count(copied, '<sub>'), draft.LOWERED.length - 1, 'all but the title\'s: the blog asks for that apart');
  assert.ok(copied.indexOf('15 kWh/m<sup>2</sup>a') !== -1);
});

test('digits and signs have characters of their own; a mark with any other letter has none', function () {
  assert.equal(Runs.charactersFor('sup', '0123456789+-\u2212=()'), '\u2070\u00b9\u00b2\u00b3\u2074\u2075\u2076\u2077\u2078\u2079\u207a\u207b\u207b\u207c\u207d\u207e');
  assert.equal(Runs.charactersFor('sub', '0123456789+-\u2212=()'), '\u2080\u2081\u2082\u2083\u2084\u2085\u2086\u2087\u2088\u2089\u208a\u208b\u208b\u208c\u208d\u208e');
  ['st', '2a', 'n', '*', ''].forEach(function (words) {
    assert.equal(Runs.charactersFor('sup', words), null, words);
    assert.equal(Runs.charactersFor('sub', words), null, words);
  });
});

function linkedin(md) {
  return Publish.formatDraftForLinkedin(doc(md)).text;
}

test('Copy for LinkedIn: m\u00b2, CO\u2082 and 10\u207b\u00b3 everywhere, and the .md is left as it was', function () {
  var piece = doc();
  var before = Core.serializeWorkingMarkdown(piece);
  assert.equal(Publish.formatDraftForLinkedin(piece).text, draft.LINKEDIN);
  assert.equal(Core.serializeWorkingMarkdown(piece), before);
});

test('Copy for LinkedIn: a whole mark goes flat when one letter of it has no character, and struck lowered words show as typed', function () {
  assert.equal(linkedin('x^2n^ and x^**2**n^, 1^st^, a~1,2~.'), 'x2n and x2n, 1st, a1,2.');
  assert.equal(linkedin('10^**1**0^ and ^1[2](https://e.org/)^'), '10\u00b9\u2070 and \u00b9\u00b2 (https://e.org/)');
  assert.equal(linkedin('~~H~2~O~~ and ~~m^2^~~'), '~~H~2~O~~ and m\u00b2');
});

test('clean Markdown and CriticMarkup for review carry the marks as they are', function () {
  [Core.serializeCleanMarkdown(doc()), Critic.markdown(doc(), Core)].forEach(function (md) {
    ['15 kWh/m^2^a', 'CO~2~', '10^-3^', '1^st^', '**Bold m^2^**', '~~H~2~O~~'].forEach(function (words) {
      assert.ok(md.indexOf(words) !== -1, words);
    });
    assert.ok(!/[\u00b2\u00b3\u00b9\u2070-\u209f]/.test(md), 'no characters written');
  });
});
