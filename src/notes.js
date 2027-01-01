/*
 * Write_On side notes (writing help, item 14, issue #22)
 * Tufte side notes in the working .md, in Pandoc Markdown's syntax so files stay portable:
 * ^[note] is a numbered side note, [text]{.marginnote} an unnumbered margin note,
 * [words]{.newthought} a paragraph's opening words and ::: {.fullwidth} … ::: a full-width block.
 * Pure: reads and writes that syntax, and writes the exports that know about notes (Tufte LaTeX,
 * HTML, Word footnotes). The draft's clean blocks and the inline formatters come in from
 * WriteOnCore and WriteOnPublish; nothing here touches the page.
 */
(function (root) {
  'use strict';

  var Formats = root.WriteOnFormats || require('./md-formats.js');
  var InlineRuns = root.WriteOnInlineRuns || require('./inline-runs.js');
  var SPAN = /^\{\.(marginnote|newthought)\}/;
  var FENCE_OPEN = /^:::\s*\{\.fullwidth\}\s*$/;
  var NESTED_OPEN = /^:::\s*\S/;
  // What the writer puts under a code block: a fence's end or a take's ---, or a blank line between full-width blocks.
  var UNDER_CODE = /^(:::|---)$/;
  var UNDER_WIDE_CODE = /^(:::|---)?$/;

  /** The index of the ] that closes the [ at open, or -1; a backslash escapes the next character. */
  function closingBracket(str, open) {
    var depth = 0;
    for (var i = open; i < str.length; i += 1) {
      var ch = str[i];
      if (ch === '\\') i += 1;
      else if (ch === '[') depth += 1;
      else if (ch === ']' && --depth === 0) return i;
    }
    return -1;
  }

  function readSideNote(str, i) {
    var close = closingBracket(str, i + 1);
    if (close === -1 || InlineRuns.endsRaised(str, i)) return null;
    return { token: { kind: 'note', style: 'side', text: str.slice(i + 2, close) }, end: close + 1 };
  }

  function readSpan(str, i) {
    var close = closingBracket(str, i);
    var attr = close === -1 ? null : SPAN.exec(str.slice(close + 1));
    if (!attr) return null;
    var text = str.slice(i + 1, close);
    var token = attr[1] === 'newthought' ? { kind: 'newthought', text: text } : { kind: 'note', style: 'margin', text: text };
    return { token: token, end: close + 1 + attr[0].length };
  }

  /** The note or new thought that starts at i, with the index after it; null if none starts there. */
  function readAt(str, i) {
    if (str[i] === '^' && str[i + 1] === '[') return readSideNote(str, i);
    if (str[i] === '[') return readSpan(str, i);
    return null;
  }

  /** A note's words on one line, its brackets turned to parentheses when they don't pair up. */
  function clean(text) {
    var one = String(text == null ? '' : text).replace(/\s+/g, ' ').trim();
    return closingBracket('[' + one + ']', 0) === one.length + 1 ? one : one.replace(/\[/g, '(').replace(/\]/g, ')');
  }

  /** Text with its new thoughts' words left in their place, for what can't hold one: a note, an equation. */
  function withoutThoughts(text) {
    return split(text).map(function (seg) {
      if (seg.kind === 'text') return seg.value;
      return seg.kind === 'newthought' ? seg.text : serialize(seg);
    }).join('');
  }

  function markup(style, text) {
    return style === 'margin' ? '[' + text + ']{.marginnote}' : '^[' + text + ']';
  }

  function serialize(token) {
    return token.kind === 'newthought' ? '[' + token.text + ']{.newthought}' : markup(token.style, token.text);
  }

  /** Text cut into { kind: 'text', value } runs and the notes and new thoughts between them. */
  function split(text) {
    var str = String(text == null ? '' : text);
    var out = [];
    var buf = '';
    var i = 0;
    while (i < str.length) {
      var hit = readAt(str, i);
      if (hit) {
        if (buf) out.push({ kind: 'text', value: buf });
        buf = '';
        out.push(hit.token);
        i = hit.end;
      } else {
        buf += str[i];
        i += 1;
      }
    }
    if (buf) out.push({ kind: 'text', value: buf });
    return out;
  }

  function isFenceOpen(trimmedLine) {
    return FENCE_OPEN.test(trimmedLine);
  }

  /**
   * The closing line of the code fence that opens at start, or -1 when it isn't surely whole: it
   * never closes, a fence as long opens before it does, or what is under it isn't what `under` allows.
   */
  function codeEnd(lines, start, under) {
    var open = Formats.fenceOpen(lines[start]);
    for (var i = start + 1; i < lines.length; i += 1) {
      if (Formats.closesFence(open, lines[i])) return under.test((lines[i + 1] || '').trim()) ? i : -1;
      var inner = Formats.fenceOpen(lines[i]);
      if (inner && Formats.closesFence(open, inner.mark)) return -1;
    }
    return -1;
  }

  /** The closing ::: of the fence that opens at start, or -1. Given `under`, it passes over code, and gives -1 when any isn't whole. */
  function fenceEnd(lines, start, nested, under) {
    var depth = 0;
    for (var i = start + 1; i < lines.length; i += 1) {
      var t = lines[i].trim();
      if (under && Formats.fenceOpen(lines[i])) {
        i = codeEnd(lines, i, under);
        if (i === -1) return -1;
      } else if (t === ':::') {
        if (depth === 0) return i;
        depth -= 1;
      } else if (nested.test(t)) {
        depth += 1;
      }
    }
    return -1;
  }

  /**
   * The lines inside the ::: fence (full width, :::ghost or :::alt) that opens at start, and the
   * index after its closing :::. Fences inside it that `nested` matches close with their own :::.
   * A ::: in a code block is code; but where the code or the fence round it isn't whole (a code
   * fence left open by hand), the first ::: ends it, so it can't take in the rest of the draft.
   */
  function collectFence(lines, start, nested) {
    var opens = nested || NESTED_OPEN;
    var end = fenceEnd(lines, start, opens, nested ? UNDER_CODE : UNDER_WIDE_CODE);
    if (end === -1 || !UNDER_WIDE_CODE.test((lines[end + 1] || '').trim())) end = fenceEnd(lines, start, opens, null);
    if (end === -1) end = lines.length;
    return { inner: lines.slice(start + 1, end), next: Math.min(end + 1, lines.length) };
  }

  /** Chunks ({ text, fullwidth }) joined by blank lines, each run of full-width ones in one fence. */
  function joinFenced(items) {
    var out = [];
    var run = null;
    items.forEach(function (item) {
      if (!item.fullwidth) {
        run = null;
        out.push(item.text);
      } else if (run) {
        run.push(item.text);
      } else {
        run = [item.text];
        out.push(run);
      }
    });
    return out.map(function (chunk) {
      return Array.isArray(chunk) ? '::: {.fullwidth}\n' + chunk.join('\n\n') + '\n:::' : chunk;
    }).join('\n\n');
  }

  /* LaTeX ------------------------------------------------------------------ */

  var ARTICLE = { side: 'footnote', margin: 'marginpar', newthought: 'textsc', marginPrefix: '\\footnotesize ' };
  var TUFTE = { side: 'sidenote', margin: 'marginnote', newthought: 'newthought', marginPrefix: '' };
  // A full-width block has no margin, so its notes are set inline, small and in brackets.
  var WIDE = { inline: true, newthought: 'newthought' };
  var HEADINGS = {
    book: { h1: 'chapter', h2: 'section', h3: 'subsection', h4: 'subsubsection', h5: 'paragraph', h6: 'subparagraph' },
    handout: { h1: 'section', h2: 'subsection', h3: 'paragraph', h4: 'subparagraph', h5: 'subparagraph', h6: 'subparagraph' }
  };

  /** LaTeX for text with notes in it: formatRuns does the words, commands name each note's macro. */
  function latex(text, formatRuns, commands) {
    var c = commands || ARTICLE;
    return split(text).map(function (seg) {
      if (seg.kind === 'text') return formatRuns(seg.value);
      if (seg.kind === 'newthought') return '\\' + c.newthought + '{' + formatRuns(seg.text) + '}';
      if (c.inline) return ' {\\footnotesize (' + formatRuns(seg.text) + ')}';
      var prefix = seg.style === 'margin' ? c.marginPrefix : '';
      return '\\' + c[seg.style] + '{' + prefix + formatRuns(seg.text) + '}';
    }).join('');
  }

  function latexBlock(b, run, headings) {
    if (b.type === 'hr') return ['\\bigskip', ''];
    if (b.type === 'table') return Latex().latexTable(b, run.formatRuns);
    if (b.fullwidth && b.type === 'p') return [latex(b.text, run.formatRuns, WIDE), ''];
    if (headings[b.type]) return ['\\' + headings[b.type] + '{' + run(b.text) + '}', ''];
    if (b.type === 'quote') return ['\\begin{quote}', run(b.text), '\\end{quote}', ''];
    return [run(b.text), ''];
  }

  function docTitle(doc, blocks, plain) {
    var title = String((doc && doc.title) || '').trim();
    if (title === 'Untitled') title = '';
    var skipLead = Boolean(title) && blocks.length > 0 && blocks[0].type === 'h1' && plain(blocks[0].text).trim() === title;
    return { text: title, start: skipLead ? 1 : 0 };
  }

  function usesMath(blocks, Core) {
    return blocks.some(function (b) {
      return b.type !== 'code' && Core.parseInlineRuns(b.text).some(function (r) { return Boolean(r.math); });
    });
  }

  /**
   * The words of the heading a title was taken from, its notes left out, when some are raised or lowered
   * (ADR 0096): the title is then set from them, not from its plain letters. '' otherwise.
   */
  function markedTitle(heading) {
    var words = split(heading).map(function (seg) {
      if (seg.kind === 'note') return '';
      return seg.kind === 'text' ? seg.value : seg.text;
    }).join('');
    return InlineRuns.hasScripts(words) ? words : '';
  }

  function latexPreamble(kind, title, uses) {
    var lines = ['\\documentclass{tufte-' + kind + '}', '\\usepackage[utf8]{inputenc}'];
    if (uses.math) lines.push('\\usepackage{amsmath,amssymb}');
    if (uses.strike) lines.push('\\usepackage[normalem]{ulem}');
    if (uses.graphics) lines.push('\\usepackage{graphicx}');
    if (uses.tables) lines.push('\\usepackage{booktabs}');
    lines.push('');
    if (title) lines.push('\\title{' + title + '}', '\\author{}', '\\date{}', '');
    lines.push('\\begin{document}');
    if (title) lines.push('\\maketitle');
    lines.push('');
    return lines;
  }

  /** Fence edges between i-1 and i: \begin{fullwidth} or \end{fullwidth} when the run starts or ends. */
  function fenceEdge(blocks, i, open, close) {
    var was = i > 0 && Boolean(blocks[i - 1].fullwidth);
    var is = i < blocks.length && Boolean(blocks[i].fullwidth);
    if (is && !was) return [open];
    if (was && !is) return [close, ''];
    return [];
  }

  /**
   * The draft as a Tufte LaTeX book or handout (kind 'book' or 'handout'), rules only. opts.images
   * maps an image's src to its file in the export's zip (src/latex-bundle.js).
   */
  /** The LaTeX exporter's helpers, looked up at call time: latex.js loads after core.js, which loads after this. */
  function Latex() {
    return root.WriteOnLatex || require('./latex.js');
  }

  function Tables() {
    return root.WriteOnTables || require('./tables.js');
  }

  function tufteLatex(doc, Core, kind, opts) {
    var images = (opts && opts.images) || {};
    var blocks = Core.resolveCleanBlocks(doc, { keepNotes: true, citations: 'keep' });
    var bib = Latex().bibliography(doc, opts); // the Tufte classes load natbib themselves
    var plain = function (t) { return Core.stripMarkdownFormatting(Core.resolveInlineClean(t)); };
    var title = docTitle(doc, blocks, plain);
    var marked = title.start ? markedTitle(blocks[0].text) : '';
    blocks = blocks.slice(title.start);
    var words = function (t) { return Latex().formatLatexRuns(t, images, bib.known); };
    var run = function (t) { return latex(t, words, TUFTE); };
    run.formatRuns = words;
    var headings = HEADINGS[kind] || HEADINGS.handout;
    var uses = { math: usesMath(blocks, Core), strike: Latex().usesStrike(blocks), graphics: Object.keys(images).length > 0,
      tables: Latex().usesTables(blocks) };
    var titleTex = marked ? words(marked) : Latex().escapeLatex(title.text);
    var lines = latexPreamble(HEADINGS[kind] ? kind : 'handout', titleTex, uses);
    var i = 0;
    while (i < blocks.length) {
      lines = lines.concat(fenceEdge(blocks, i, '\\begin{fullwidth}', '\\end{fullwidth}'));
      if (Formats.isItem(blocks[i])) {
        var list = Latex().latexList(blocks, i, run);
        lines = lines.concat(list.lines);
        i = list.next;
      } else {
        lines = lines.concat(blocks[i].type === 'code' ? Latex().latexCode(blocks[i]) : latexBlock(blocks[i], run, headings));
        i += 1;
      }
    }
    lines = lines.concat(fenceEdge(blocks, blocks.length, '', '\\end{fullwidth}'), bib.lines);
    lines.push('\\end{document}');
    return lines.join('\n');
  }

  /* HTML ------------------------------------------------------------------- */

  var CSS = [
    'body{margin:0;background:#fffff8;color:#111;font:1.2rem/1.6 Georgia,"Palatino Linotype",serif;counter-reset:sidenote}',
    'article{width:87.5%;max-width:1400px;margin:0 auto;padding:4rem 0}',
    'article>*:not(.fullwidth),.fullwidth>*{max-width:55%}',
    '.fullwidth,.fullwidth>*{max-width:none;width:90%}',
    'h1{font-weight:400;font-size:2.6rem;line-height:1.1}',
    'blockquote{margin-left:1.5rem;font-style:italic}',
    'img{max-width:100%}',
    ':not(pre)>code{white-space:pre-wrap}',
    '.table-scroll{overflow-x:auto}',
    'table{border-collapse:collapse;font-size:1.05rem;line-height:1.35;border-top:2px solid #111;border-bottom:2px solid #111}',
    'th,td{padding:.35rem .9rem .35rem 0;text-align:left;vertical-align:top}',
    'th{border-bottom:1px solid #111;font-weight:400;font-style:italic}',
    'th[align=center],td[align=center]{text-align:center}',
    'th[align=right],td[align=right]{text-align:right}',
    '.inline-note{font-size:.85em}',
    '.newthought{font-variant:small-caps;font-size:1.15em;letter-spacing:.03em}',
    '.sidenote,.marginnote{float:right;clear:right;margin-right:-60%;width:50%;margin-top:.3rem;margin-bottom:0;font-size:1rem;line-height:1.3;vertical-align:baseline;position:relative}',
    '.sidenote-number{counter-increment:sidenote}',
    '.sidenote-number:after,.sidenote:before{content:counter(sidenote);font-size:.8rem;position:relative;vertical-align:baseline;top:-.5rem;left:.1rem}',
    '.sidenote:before{content:counter(sidenote) " ";left:0}',
    'input.margin-toggle,label.margin-toggle:not(.sidenote-number){display:none}',
    '@media (max-width:760px){article{width:90%}article>*:not(.fullwidth){max-width:100%}',
    'label.margin-toggle:not(.sidenote-number){display:inline;cursor:pointer}',
    '.sidenote,.marginnote{display:none}',
    '.margin-toggle:checked+.sidenote,.margin-toggle:checked+.marginnote{display:block;float:left;clear:both;width:95%;margin:1rem 2.5%}}'
  ].join('\n');

  // Raised and lowered words (ADR 0096) with no height of their own, as the page draws them: the line they are
  // in is as tall as any other. Only in a page that has one, so that any other draft's page is as it was.
  var SCRIPT_CSS = [
    'sup,sub{font-size:.7em;line-height:0}',
    'sup{vertical-align:.5em}',
    'sub{vertical-align:-.25em}'
  ].join('\n');

  function escapeHtml(text) {
    return String(text).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }

  function htmlNote(seg, n, words) {
    if (seg.style === 'margin') {
      return '<label for="mn-' + n + '" class="margin-toggle">&#8853;</label><input type="checkbox" id="mn-' + n +
        '" class="margin-toggle"/><span class="marginnote">' + words + '</span>';
    }
    return '<label for="sn-' + n + '" class="margin-toggle sidenote-number"></label><input type="checkbox" id="sn-' + n +
      '" class="margin-toggle"/><span class="sidenote">' + words + '</span>';
  }

  function htmlInline(text, runs, counter, wide) {
    return split(text).map(function (seg) {
      if (seg.kind === 'text') return runs(seg.value);
      if (seg.kind === 'newthought') return '<span class="newthought">' + runs(seg.text) + '</span>';
      if (wide) return ' <span class="inline-note">(' + runs(seg.text) + ')</span>';
      counter.n += 1;
      return htmlNote(seg, counter.n, runs(seg.text));
    }).join('');
  }

  var HTML_TAGS = { h1: 'h1', h2: 'h2', h3: 'h3', h4: 'h4', h5: 'h5', h6: 'h6', p: 'p' };

  function htmlBlock(b, inline) {
    if (b.type === 'hr') return '<hr />';
    if (b.type === 'code') return Formats.htmlCode(b);
    if (b.type === 'table') return Tables().html(Tables().parse(b.text), function (cell) { return inline(cell, true); });
    if (b.fullwidth && b.type === 'p') return '<p>' + inline(b.text, true) + '</p>';
    if (b.type === 'quote') return '<blockquote><p>' + inline(b.text) + '</p></blockquote>';
    var tag = HTML_TAGS[b.type] || 'p';
    return '<' + tag + '>' + inline(b.text) + '</' + tag + '>';
  }

  function imageMap(doc) {
    var images = (doc && doc.meta && doc.meta.images) || {};
    var map = {};
    Object.keys(images).forEach(function (id) {
      if (images[id] && images[id].dataUri) map['wo-img://' + id] = images[id].dataUri;
    });
    return map;
  }

  /** The draft's clean blocks for HTML, apart from the title they open with: { title, blocks }. */
  function htmlParts(doc, Core) {
    var blocks = Core.resolveCleanBlocks(doc, { keepNotes: true, citations: 'text' });
    var plain = function (t) { return Core.stripMarkdownFormatting(Core.resolveInlineClean(t)); };
    var title = docTitle(doc, blocks, plain);
    var marked = title.start ? markedTitle(blocks[0].text) : '';
    return { title: title.text, marked: marked, blocks: blocks.slice(title.start) };
  }

  /** The words of a line as HTML, pictures as the addresses in `imageUrlMap`: (text) → { html, containsMath }. */
  function runsWith(Core, renderRuns, imageUrlMap) {
    var opts = { imageUrlMap: imageUrlMap, parseInlineRuns: Core.parseInlineRuns };
    return function (t) { return renderRuns(t, opts); };
  }

  /** Each block as HTML, a list as one: [{ from, html }]. `dress` sees each as soon as it is made. */
  function htmlPieces(blocks, inline, dress) {
    var out = [];
    var i = 0;
    while (i < blocks.length) {
      var list = Formats.isItem(blocks[i]) ? Formats.htmlList(blocks, i, inline, '\n') : null;
      var html = list ? list.text : htmlBlock(blocks[i], inline);
      out.push({ from: i, html: dress ? dress(html) : html });
      i = list ? list.next : i + 1;
    }
    return out;
  }

  /**
   * The draft's article with its notes in the margin: { title, html }, the title '' when it has none.
   * The HTML export wraps it in a page, its images embedded.
   */
  function article(doc, Core, renderRuns) {
    var parts = htmlParts(doc, Core);
    var blocks = parts.blocks;
    var render = runsWith(Core, renderRuns, imageMap(doc));
    var runs = function (t) { return render(t).html; };
    var counter = { n: 0 };
    var inline = function (t, wide) { return htmlInline(t, runs, counter, wide); };
    var heading = parts.marked ? runs(parts.marked) : escapeHtml(parts.title);
    var body = parts.title ? ['<h1>' + heading + '</h1>'] : [];
    htmlPieces(blocks, inline).forEach(function (piece) {
      body = body.concat(fenceEdge(blocks, piece.from, '<div class="fullwidth">', '</div>').filter(Boolean), piece.html);
    });
    body = body.concat(fenceEdge(blocks, blocks.length, '', '</div>').filter(Boolean));
    return { title: parts.title, html: body.join('\n') };
  }

  /** Ghost's editor drops maths from what is pasted unless it is marked as HTML to keep. */
  function kept(html) {
    return '<!--kg-card-begin: html-->\n' + html + '\n<!--kg-card-end: html-->';
  }

  /**
   * The draft's body as a blog editor takes it pasted (Copy as HTML): no page, styles or scripts, and
   * no title, which the blog asks for apart. Side and margin notes are numbered and listed at the end.
   */
  function plainHtml(doc, Core, renderRuns) {
    var render = runsWith(Core, renderRuns, imageMap(doc));
    var math = false;
    var runs = function (t) {
      var made = render(t);
      math = math || made.containsMath;
      return made.html;
    };
    var dress = function (html) {
      var out = math ? kept(html) : html;
      math = false;
      return out;
    };
    var notes = [];
    var inline = function (t) {
      return split(t).map(function (seg) {
        if (seg.kind === 'text') return runs(seg.value);
        if (seg.kind === 'newthought') return runs(seg.text);
        notes.push(seg.text);
        return '<sup>' + notes.length + '</sup>';
      }).join('');
    };
    var body = htmlPieces(htmlParts(doc, Core).blocks, inline, dress).map(function (piece) { return piece.html; });
    if (notes.length) {
      var items = notes.map(function (text) { return '<li>' + runs(text) + '</li>'; });
      body.push('<hr />', dress('<ol>\n' + items.join('\n') + '\n</ol>'));
    }
    return body.join('\n');
  }

  /**
   * The draft as one HTML page with its notes in the margin (inline, behind a toggle, on a narrow
   * screen). renderRuns is WriteOnPublish.renderHtmlRuns; the page loads nothing from the network.
   */
  function html(doc, Core, renderRuns) {
    var made = article(doc, Core, renderRuns);
    return '<!DOCTYPE html>\n<html lang="en">\n<head>\n<meta charset="utf-8" />\n' +
      '<meta name="viewport" content="width=device-width, initial-scale=1" />\n<title>' + escapeHtml(made.title || 'Untitled') +
      '</title>\n<style>\n' + CSS + (/<su[bp]>/.test(made.html) ? '\n' + SCRIPT_CSS : '') + '\n</style>\n</head>\n<body>\n<article>\n' + made.html + '\n</article>\n</body>\n</html>\n';
  }

  /* Word ------------------------------------------------------------------- */

  var W = 'xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"';
  var SUPER = '<w:rPr><w:vertAlign w:val="superscript"/></w:rPr>';

  /** Word runs for text with notes: each note becomes a footnote reference, its runs kept in footnotes. */
  function docxRuns(text, renderRuns, footnotes) {
    return split(text).map(function (seg) {
      if (seg.kind === 'text') return renderRuns(seg.value);
      if (seg.kind === 'newthought') return renderRuns(seg.text);
      footnotes.push(renderRuns(seg.text));
      return '<w:r>' + SUPER + '<w:footnoteReference w:id="' + footnotes.length + '"/></w:r>';
    }).join('');
  }

  function docxFootnotesXml(footnotes) {
    var notes = footnotes.map(function (runs, i) {
      return '<w:footnote w:id="' + (i + 1) + '"><w:p><w:r>' + SUPER + '<w:footnoteRef/></w:r>' +
        '<w:r><w:t xml:space="preserve"> </w:t></w:r>' + runs + '</w:p></w:footnote>';
    }).join('');
    return '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:footnotes ' + W + '>' +
      '<w:footnote w:type="separator" w:id="-1"><w:p><w:r><w:separator/></w:r></w:p></w:footnote>' +
      '<w:footnote w:type="continuationSeparator" w:id="0"><w:p><w:r><w:continuationSeparator/></w:r></w:p></w:footnote>' +
      notes + '</w:footnotes>';
  }

  var DOCX_PART = {
    path: 'word/footnotes.xml',
    contentType: '<Override PartName="/word/footnotes.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.footnotes+xml"/>',
    relationship: '<Relationship Id="rIdFootnotes" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/footnotes" Target="footnotes.xml"/>'
  };

  var WriteOnNotes = {
    readAt: readAt,
    serialize: serialize,
    markup: markup,
    clean: clean,
    split: split,
    withoutThoughts: withoutThoughts,
    isFenceOpen: isFenceOpen,
    collectFence: collectFence,
    codeEnd: codeEnd,
    UNDER_CODE_BLOCK: UNDER_WIDE_CODE,
    joinFenced: joinFenced,
    latex: latex,
    markedTitle: markedTitle,
    tufteLatex: tufteLatex,
    article: article,
    plainHtml: plainHtml,
    html: html,
    docxRuns: docxRuns,
    docxFootnotesXml: docxFootnotesXml,
    DOCX_PART: DOCX_PART
  };

  root.WriteOnNotes = WriteOnNotes;
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = WriteOnNotes;
  }
})(typeof globalThis !== 'undefined' ? globalThis : this);
