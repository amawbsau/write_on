'use strict';

// Stream #187, core-split: the LaTeX export is its own module, src/latex.js.
var test = require('node:test');
var assert = require('node:assert/strict');
var Core = require('../src/core.js');
var Latex = require('../src/latex.js');

function tex(md, opts) { return Latex.exportLatex(Core.parseWorkingMarkdown(md), opts); }
function body(out) { return out.split('\\begin{document}\n')[1].replace(/\n\\end\{document\}$/, ''); }

test('escapeLatex escapes LaTeX’s special characters and turns dashes into LaTeX dashes', function () {
  assert.equal(Latex.escapeLatex('\\{}$&#^_%~'), '\\textbackslash{}\\{\\}\\$\\&\\#\\textasciicircum{}\\_\\%\\textasciitilde{}');
  assert.equal(Latex.escapeLatex('a\u2014b\u2013c'), 'a---b--c');
  assert.equal(Latex.escapeLatex(null), '');
  assert.equal(Latex.escapeLatex('toString constructor'), 'toString constructor');
});

test('formatLatexRuns styles bold, italic, both, code and struck words', function () {
  assert.equal(Latex.formatLatexRuns('**b** *i* ***bi*** `c_d` ~~s~~'), '\\textbf{b} \\emph{i} \\textbf{\\emph{bi}} \\texttt{c\\_d} \\sout{s}');
});

test('formatLatexRuns sets inline math as $…$, display math as \\[…\\], and a hard break as \\\\', function () {
  assert.equal(Latex.formatLatexRuns('so $a^2$ ok'), 'so $a^2$ ok');
  assert.equal(Latex.formatLatexRuns('$$ x = 1 $$'), '\\[x = 1\\]');
  assert.equal(Latex.formatLatexRuns('one\\\ntwo'), 'one\\\\\ntwo');
});

test('a link is an \\href to its safe address with the special characters escaped, else its words', function () {
  assert.equal(Latex.formatLatexRuns('[**the** 50%](https://a.b/c#d%20e)'), '\\href{https://a.b/c\\#d\\%20e}{the 50\\%}');
  assert.equal(Latex.formatLatexRuns('[words](ftp://a.b/c)'), 'words');
  assert.equal(Latex.formatLatexRuns('**[w](https://a.b)**'), '\\href{https://a.b}{\\textbf{w}}');
  assert.equal(Latex.formatLatexRuns('*[w](ftp://a.b)*'), '\\emph{w}');
  assert.equal(Latex.formatLatexRuns('~~[w](ftp://a.b)~~'), '\\sout{w}');
});

test('an image is \\includegraphics when its file is in the zip, else a placeholder with its alt text', function () {
  var graphic = '\\includegraphics[width=\\linewidth,height=0.75\\textheight,keepaspectratio]{img/a.png}';
  assert.equal(Latex.formatLatexRuns('![A](wo-img://a)', { 'wo-img://a': 'img/a.png' }), graphic);
  assert.equal(Latex.formatLatexRuns('![A](wo-img://a)'), '\\emph{[Image: A]}');
  assert.equal(Latex.formatLatexRuns('![](wo-img://a)'), '\\emph{[Image]}');
});

test('a list is nested itemize and enumerate, a numbered list’s start set on its counter', function () {
  var blocks = Core.resolveCleanBlocks(Core.parseWorkingMarkdown('3. c\n4. d\n   - e'));
  var out = Latex.latexList(blocks, 0, function (t) { return t; });
  assert.deepEqual(out.lines, [
    '\\begin{enumerate}',
    '\\setcounter{enumi}{2}',
    '  \\item c',
    '  \\item d',
    '  \\begin{itemize}',
    '    \\item e',
    '  \\end{itemize}',
    '\\end{enumerate}',
    ''
  ]);
  assert.equal(out.next, blocks.length);
});

test('a code block is verbatim, as it is', function () {
  assert.deepEqual(Latex.latexCode({ text: 'a_b %' }), ['\\begin{verbatim}', 'a_b %', '\\end{verbatim}', '']);
});

test('usesStrike is true only when shown words are struck, and code is ignored', function () {
  function blocks(md) { return Core.resolveCleanBlocks(Core.parseWorkingMarkdown(md)); }
  assert.equal(Latex.usesStrike(blocks('a ~~b~~')), true);
  assert.equal(Latex.usesStrike(blocks('a b')), false);
  assert.equal(Latex.usesStrike(blocks('```\n~~b~~\n```')), false);
});

test('an article is its preamble, title, body and \\end{document}, byte for byte', function () {
  assert.equal(tex('# Paper\n\nHello *world*.\n\n## Part\n\n> Quoted.\n\n---\n\n- one\n\n```\ncode\n```'), [
    '\\documentclass[11pt]{article}',
    '\\usepackage[utf8]{inputenc}',
    '\\usepackage[T1]{fontenc}',
    '\\usepackage{lmodern}',
    '\\usepackage[margin=1.15in]{geometry}',
    '\\usepackage{parskip}',
    '\\usepackage{microtype}',
    '\\usepackage[hidelinks]{hyperref}',
    '',
    '\\title{Paper}',
    '\\date{}',
    '',
    '\\begin{document}',
    '\\maketitle',
    '',
    'Hello \\emph{world}.',
    '',
    '\\subsection*{Part}',
    '',
    '\\begin{quote}',
    'Quoted.',
    '\\end{quote}',
    '',
    '\\bigskip\\hrule\\bigskip',
    '',
    '\\begin{itemize}',
    '  \\item one',
    '\\end{itemize}',
    '',
    '\\begin{verbatim}',
    'code',
    '\\end{verbatim}',
    '',
    '\\end{document}'
  ].join('\n'));
});

test('the draft’s own title wins, and a leading heading that repeats it is not set twice', function () {
  var doc = Core.parseWorkingMarkdown('# Same\n\nText.');
  doc.title = 'Same';
  assert.equal(body(Latex.exportLatex(doc)), '\\maketitle\n\nText.\n');
  doc.title = 'Other';
  assert.match(body(Latex.exportLatex(doc)), /^\\maketitle\n\n\\section\*\{Same\}\n\nText\.\n$/);
});

test('an untitled draft takes its title from a leading heading, and has none without one', function () {
  var doc = Core.parseWorkingMarkdown('# **Bold** name\n\nText.');
  doc.title = 'Untitled';
  assert.match(Latex.exportLatex(doc), /\\title\{Bold name\}/);
  doc.title = '';
  assert.equal(body(tex('Just text.')), '\nJust text.\n');
  assert.doesNotMatch(tex('Just text.'), /\\title|\\maketitle/);
});

test('headings one to six map to \\section* down to \\subparagraph*', function () {
  var out = body(tex('Intro\n\n# a\n\n## b\n\n### c\n\n#### d\n\n##### e\n\n###### f'));
  assert.deepEqual(out.split('\n').filter(function (l) { return l && l[0] === '\\' && l !== '\\maketitle'; }),
    ['\\section*{a}', '\\subsection*{b}', '\\subsubsection*{c}', '\\paragraph*{d}', '\\subparagraph*{e}', '\\subparagraph*{f}']);
});

test('the packages follow the draft: amsmath for math, ulem for strike, graphicx for images', function () {

  assert.equal(tex('$x$').split('\n')[4], '\\usepackage{amsmath,amssymb}');
  assert.match(tex('~~x~~'), /\\usepackage\[normalem\]\{ulem\}/);
  assert.doesNotMatch(tex('x'), /ulem|amsmath|graphicx/);
  assert.match(tex('![A](wo-img://a)', { images: { 'wo-img://a': 'a.png' } }), /\\usepackage\{graphicx\}/);
  assert.doesNotMatch(tex('![A](wo-img://a)', { images: {} }), /graphicx/);
});

test('side notes are footnotes and ghosts and Overflow never reach the file', function () {
  var out = tex('Words^[A side note.] here.\n\n{~~secret~~}');
  assert.match(out, /Words\\footnote\{A side note\.\} here\./);
  assert.doesNotMatch(out, /secret/);
});

test('Core.exportLatex still answers for app.js, with the same text', function () {
  var doc = Core.parseWorkingMarkdown('# T\n\nSome *words* & 100%.');
  assert.equal(Core.exportLatex(doc), Latex.exportLatex(doc));
  assert.equal(Core.exportLatex(doc, { images: {} }), Latex.exportLatex(doc, { images: {} }));
});
