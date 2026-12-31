/*
 * Write_On's LaTeX (.tex) export (stream #187, core-split; ADR 0039): a draft's clean text as an
 * article, side notes as footnotes and margin notes in \marginpar. Pure: it reads the draft through
 * core.js's document model and returns text. The Tufte book and handout are src/notes.js's, and use
 * this module's run, list and code helpers.
 */
(function (root) {
  'use strict';

  var Core = sibling('WriteOnCore', './core.js');
  var Notes = sibling('WriteOnNotes', './notes.js');
  var Links = sibling('WriteOnLinks', './links.js');
  var Formats = sibling('WriteOnFormats', './md-formats.js');
  var Tables = sibling('WriteOnTables', './tables.js');
  var Citations = sibling('WriteOnCitations', './citations.js');
  var References = sibling('WriteOnReferences', './references.js');

  /** A module the page loads before this one, or, in Node, required. */
  function sibling(name, file) {
    return root[name] || require(file);
  }

  // Headings 4 to 6 (slice M4): LaTeX's two run-in levels below \subsubsection.
  var MINOR_HEADINGS = { h4: '\\paragraph*', h5: '\\subparagraph*', h6: '\\subparagraph*' };
  var ESCAPES = {
    '\\': '\\textbackslash{}', '{': '\\{', '}': '\\}', '$': '\\$', '&': '\\&', '#': '\\#',
    '^': '\\textasciicircum{}', '_': '\\_', '%': '\\%', '~': '\\textasciitilde{}',
    '\u2014': '---', '\u2013': '--'
  };
  var HEAD_COMMANDS = { h1: '\\section*', h2: '\\subsection*', h3: '\\subsubsection*' };
  var ENUM_COUNTERS = ['enumi', 'enumii', 'enumiii'];

  function escapeLatex(text) {
    var str = String(text == null ? '' : text);
    var out = '';
    for (var i = 0; i < str.length; i += 1) {
      out += Object.prototype.hasOwnProperty.call(ESCAPES, str[i]) ? ESCAPES[str[i]] : str[i];
    }
    return out;
  }

  /** An image: \\includegraphics when the export's zip holds its file (images maps src to it), else its placeholder. */
  function latexImage(r, images) {
    var file = images && images[r.src];
    if (file) return '\\includegraphics[width=\\linewidth,height=0.75\\textheight,keepaspectratio]{' + file + '}';
    return r.alt ? ('\\emph{[Image: ' + escapeLatex(r.alt) + ']}') : '\\emph{[Image]}';
  }

  /** One inline run in LaTeX. `known` says which keys the draft has a reference for (ADR 0055). */
  function latexRun(r, images, known) {
    if (r.math) return latexScripted(r.script, r.display ? ('\\[' + r.text.trim() + '\\]') : ('$' + r.text + '$'));
    if (r.image) return latexImage(r, images);
    if (r.link) return latexLink(r);
    if (r.hardBreak) return '\\\\\n';
    if (r.code || r.escaped) return latexStyled(r, escapeLatex(r.text));
    return Citations.split(r.text, known).map(function (seg) {
      return seg.kind === 'cite' ? Citations.latex(seg, escapeLatex) : latexStyled(r, escapeLatex(seg.value));
    }).join('');
  }

  function formatLatexRuns(text, images, known) {
    return Core.parseInlineRuns(text)
      .map(function (r) { return latexRun(r, images, known); })
      .join('');
  }

  /**
   * The draft's bibliography for a LaTeX export (ADR 0055): { known, natbib, lines }. `lines` close
   * the document: \\bibliography{references} for the .bib that goes beside the .tex, or, for
   * opts.bibliography 'inline' (a PDF made from the .tex alone), the cited works written out. Empty
   * when the draft cites nothing it has a reference for.
   */
  function bibliography(doc, opts) {
    var index = References.of(doc);
    var cited = Core.citedKeys(doc);
    var out = { known: index.has, natbib: cited.found.length + cited.missing.length > 0, lines: [] };
    if (!cited.found.length) return out;
    if (!opts || opts.bibliography !== 'inline') {
      out.lines = ['\\bibliographystyle{plainnat}', '\\bibliography{references}', ''];
      return out;
    }
    var items = References.bibitems(cited.found, index).map(function (item) {
      return '\\bibitem[' + escapeLatex(item.label) + ']{' + item.key + '} ' + formatLatexRuns(item.text, {});
    });
    out.lines = ['\\begin{thebibliography}{99}'].concat(items, ['\\end{thebibliography}', '']);
    return out;
  }

  var SCRIPT_COMMANDS = { sup: '\\textsuperscript', sub: '\\textsubscript' };

  /** LaTeX raised ('sup') or lowered ('sub'), as it is when neither (ADR 0096). */
  function latexScripted(script, tex) {
    return script ? SCRIPT_COMMANDS[script] + '{' + tex + '}' : tex;
  }

  /** A run's escaped words in its style: code, bold, italic or both, raised or lowered, struck through (ulem's \\sout) or not. */
  function latexStyled(r, esc) {
    if (r.strike) return '\\sout{' + latexStyled(Object.assign({}, r, { strike: false }), esc) + '}';
    if (r.script) return latexScripted(r.script, latexStyled(Object.assign({}, r, { script: '' }), esc));
    if (r.code) return '\\texttt{' + esc.replace(/ {2,}/g, function (run) { return '\\ '.repeat(run.length); }) + '}'; // TeX makes one of plain spaces
    if (r.bold && r.italic) return '\\textbf{\\emph{' + esc + '}}';
    if (r.bold) return '\\textbf{' + esc + '}';
    if (r.italic) return '\\emph{' + esc + '}';
    return esc;
  }

  /** A link run in LaTeX: \\href to a safe address (its \\, %, # and braces escaped), else its words. */
  function latexLink(r) {
    var words = Core.linkRuns(r).map(function (w) { return latexStyled(w, escapeLatex(w.text)); }).join('');
    if (r.bold) words = '\\textbf{' + words + '}';
    if (r.italic) words = '\\emph{' + words + '}';
    if (r.strike) words = '\\sout{' + words + '}';
    var href = Links.safeHref(r.href);
    if (href) words = '\\href{' + href.replace(/([\\%#{}])/g, '\\$1') + '}{' + words + '}';
    return latexScripted(r.script, words); // a whole link raised or lowered
  }

  /**
   * The run of list items from blocks[i] as nested itemize and enumerate environments, a
   * numbered list's start set on its counter (slice M2): { lines, next }. `run` renders an
   * item's words.
   */
  function latexList(blocks, i, run) {
    var out = Formats.renderList(blocks, i, {
      joiner: '\n',
      list: function (type, start, level, inner, path) {
        var pad = new Array(2 * level + 1).join(' ');
        var env = type === 'ul' ? 'itemize' : 'enumerate';
        var depth = path.filter(function (t) { return t === 'ol'; }).length;
        var counter = type === 'ol' && start !== 1 ? [pad + '\\setcounter{' + ENUM_COUNTERS[depth] + '}{' + (start - 1) + '}'] : [];
        return [pad + '\\begin{' + env + '}'].concat(counter, inner ? [inner] : [], [pad + '\\end{' + env + '}']).join('\n');
      },
      item: function (b, children, level) {
        return new Array(2 * level + 3).join(' ') + '\\item ' + run(b.text) + (children ? '\n' + children : '');
      }
    });
    return { lines: out.text.split('\n').concat(''), next: out.next };
  }

  /** A code block in LaTeX, as it is. */
  function latexCode(b) {
    return ['\\begin{verbatim}', b.text, '\\end{verbatim}', ''];
  }

  /** Whether any shown block has a run that `has` says yes to. */
  function anyRun(blocks, has) {
    return blocks.some(function (b) {
      return b.type !== 'hr' && b.type !== 'code' && Core.parseInlineRuns(b.text).some(has);
    });
  }

  /** Whether any shown words are struck through, so the LaTeX needs ulem. */
  function usesStrike(blocks) {
    return anyRun(blocks, function (r) { return Boolean(r.strike); });
  }

  function usesMath(blocks) {
    return anyRun(blocks, function (r) { return Boolean(r.math); });
  }

  /** The article's title: the draft's, or else its leading heading when the draft is untitled. */
  function titleOf(doc, blocks) {
    var title = (doc && doc.title ? doc.title : '').trim();
    var leading = blocks.length > 0 && blocks[0].type === 'h1';
    if ((!title || title === 'Untitled') && leading) return Core.stripMarkdownFormatting(blocks[0].text);
    return title;
  }

  /** The preamble up to \\begin{document}: only the packages the draft uses. `title` is LaTeX. */
  function preamble(blocks, images, title, natbib) {
    var lines = [
      '\\documentclass[11pt]{article}',
      '\\usepackage[utf8]{inputenc}',
      '\\usepackage[T1]{fontenc}',
      '\\usepackage{lmodern}',
      '\\usepackage[margin=1.15in]{geometry}',
      '\\usepackage{parskip}',
      '\\usepackage{microtype}',
      '\\usepackage[hidelinks]{hyperref}'
    ];
    if (usesMath(blocks)) lines.splice(4, 0, '\\usepackage{amsmath,amssymb}');
    if (usesStrike(blocks)) lines.push('\\usepackage[normalem]{ulem}');
    if (Object.keys(images).length) lines.push('\\usepackage{graphicx}');
    if (usesTables(blocks)) lines.push('\\usepackage{booktabs}');
    if (natbib) lines.push('\\usepackage{natbib}');
    lines.push('');
    if (title) lines.push('\\title{' + title + '}', '\\date{}', '');
    lines.push('\\begin{document}');
    if (title) lines.push('\\maketitle');
    lines.push('');
    return lines;
  }

  function usesTables(blocks) {
    return blocks.some(function (b) { return b.type === 'table'; });
  }

  /** A table (ADR 0053): a tabular with booktabs' rules, each cell's words as LaTeX. */
  function latexTable(b, words) {
    return Tables.latex(Tables.parse(b.text), words);
  }

  /** One non-list, non-code block's lines. `run` renders its words. */
  function blockLines(b, run) {
    if (b.type === 'table') return latexTable(b, run);
    if (b.type === 'hr') return ['\\bigskip\\hrule\\bigskip', ''];
    if (b.type === 'quote') return ['\\begin{quote}', run(b.text), '\\end{quote}', ''];
    var command = HEAD_COMMANDS[b.type] || MINOR_HEADINGS[b.type];
    return [command ? command + '{' + run(b.text) + '}' : run(b.text), ''];
  }

  /** The body: every block from `from`, a list as one run of items. */
  function bodyLines(blocks, from, run) {
    var lines = [];
    var i = from;
    while (i < blocks.length) {
      var b = blocks[i];
      var isList = b.type === 'ul' || b.type === 'ol';
      var list = isList ? latexList(blocks, i, run) : null;
      lines = lines.concat(list ? list.lines : b.type === 'code' ? latexCode(b) : blockLines(b, run));
      i = list ? list.next : i + 1;
    }
    return lines;
  }

  /** The \\title's LaTeX: the title's letters, or, taken from a `heading` with raised or lowered words, the heading's. */
  function latexTitle(title, heading, images, known) {
    var marked = Notes.markedTitle(heading);
    return marked ? formatLatexRuns(marked, images, known) : escapeLatex(title);
  }

  /**
   * The article's LaTeX: side notes as footnotes, margin notes in \\marginpar. opts.images maps an
   * image's src to its file in the export's zip (src/latex-bundle.js); without it, images stay placeholders.
   */
  function exportLatex(doc, opts) {
    var images = (opts && opts.images) || {};
    var blocks = Core.resolveCleanBlocks(doc, { keepNotes: true, citations: 'keep' });
    var bib = bibliography(doc, opts);
    var run = function (t) { return Notes.latex(t, function (w) { return formatLatexRuns(w, images, bib.known); }); };
    var raw = titleOf(doc, blocks);
    var title = raw && raw !== 'Untitled' ? raw : '';
    // A leading H1 that exactly matches the \title is skipped as redundant.
    var skip = blocks.length > 0 && blocks[0].type === 'h1' && title && Core.stripMarkdownFormatting(blocks[0].text).trim() === title.trim();
    var titleTex = latexTitle(title, skip ? blocks[0].text : '', images, bib.known);
    var lines = preamble(blocks, images, titleTex, bib.natbib).concat(bodyLines(blocks, skip ? 1 : 0, run), bib.lines);
    lines.push('\\end{document}');
    return lines.join('\n');
  }

  var WriteOnLatex = {
    exportLatex: exportLatex,
    escapeLatex: escapeLatex,
    formatLatexRuns: formatLatexRuns,
    bibliography: bibliography,
    latexList: latexList,
    latexCode: latexCode,
    latexTable: latexTable,
    usesTables: usesTables,
    usesStrike: usesStrike
  };

  root.WriteOnLatex = WriteOnLatex;
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = WriteOnLatex;
  }
})(typeof globalThis !== 'undefined' ? globalThis : this);
