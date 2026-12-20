/*
 * Write_On Core Engine
 * Pure, dependency-free document model, working .md parser/serializer,
 * live stats, offline Lab & Trim engine, OOXML (.docx) & LaTeX (.tex) exporters,
 * offline ?? dictionary, and BYOK AI provider adapters.
 */
(function (root) {
  'use strict';

  var Guides = root.WriteOnGuides || (typeof require === 'function' ? require('./style-guides.js') : null);
  var Publish = root.WriteOnPublish || (typeof require === 'function' ? require('./publishing.js') : null);
  var Notes = sibling('WriteOnNotes', './notes.js');
  var Links = sibling('WriteOnLinks', './links.js');
  var Formats = sibling('WriteOnFormats', './md-formats.js');
  var Emphasis = sibling('WriteOnEmphasis', './emphasis.js');
  var MdImport = sibling('WriteOnMdImport', './md-import.js');
  var Thesaurus = sibling('WriteOnThesaurus', './thesaurus.js');
  var Azure = sibling('WriteOnAzureOpenAI', './azure-openai.js');

  /** A module the page loads before this one, or, in Node, required. */
  function sibling(name, file) {
    return root[name] || require(file);
  }

  var ID_SEQ = 0;
  function nextId(prefix) {
    ID_SEQ += 1;
    return (prefix || 'id') + '_' + Date.now().toString(36) + '_' + ID_SEQ.toString(36);
  }

  function clone(obj) {
    return JSON.parse(JSON.stringify(obj));
  }

  /* --------------------------------------------------------------------------
   * Inline Tokens: text, inline alternatives {a || >b}, inline ghosts {~~c~~}
   * ------------------------------------------------------------------------*/

  /**
   * Parse an inline variant string into tokens:
   *   { kind: 'text', value: string }
   *   { kind: 'alt', id: string, options: string[], active: number }
   *   { kind: 'ghost', id: string, text: string }
   */
  function parseInlineTokens(input) {
    var str = String(input == null ? '' : input);
    var tokens = [];
    var len = str.length;
    var i = 0;
    var textBuf = '';

    function flushText() {
      if (textBuf.length > 0) {
        tokens.push({ kind: 'text', value: textBuf });
        textBuf = '';
      }
    }

    while (i < len) {
      if (str.startsWith('{~~', i)) {
        var ghostEnd = str.indexOf('~~}', i + 3);
        if (ghostEnd !== -1) {
          flushText();
          tokens.push({
            kind: 'ghost',
            id: nextId('g'),
            text: str.slice(i + 3, ghostEnd)
          });
          i = ghostEnd + 3;
          continue;
        }
      }

      var noteHit = Notes.readAt(str, i);
      if (noteHit) {
        flushText();
        tokens.push(Object.assign({ start: i, end: noteHit.end }, noteHit.token));
        i = noteHit.end;
        continue;
      }

      if (str[i] === '{') {
        var depth = 0;
        var j = i;
        var foundClose = -1;
        while (j < len) {
          if (str[j] === '{') {
            depth += 1;
          } else if (str[j] === '}') {
            depth -= 1;
            if (depth === 0) {
              foundClose = j;
              break;
            }
          }
          j += 1;
        }
        if (foundClose !== -1) {
          var inner = str.slice(i + 1, foundClose);
          var rawInner = inner;
          var chordGroup = null;
          var chordMatch = rawInner.match(/^#([A-Za-z0-9_-]+):([\s\S]+)$/);
          if (chordMatch) {
            chordGroup = chordMatch[1];
            rawInner = chordMatch[2];
          }
          if (rawInner.indexOf('||') !== -1 && !rawInner.startsWith('~~')) {
            var parts = splitTopLevelPipes(rawInner);
            if (parts.length >= 2) {
              var active = 0;
              var options = parts.map(function (raw, idx) {
                var trimmed = raw.trim();
                if (idx > 0 && trimmed.startsWith('>')) {
                  active = idx;
                  trimmed = trimmed.slice(1).trimStart();
                }
                return trimmed;
              });
              flushText();
              var altObj = {
                kind: 'alt',
                id: nextId('alt'),
                options: options,
                active: active
              };
              if (chordGroup) altObj.chordGroup = chordGroup;
              tokens.push(altObj);
              i = foundClose + 1;
              continue;
            }
          }
        }
      }

      textBuf += str[i];
      i += 1;
    }

    flushText();
    return tokens;
  }

  function splitTopLevelPipes(str) {
    var parts = [];
    var depth = 0;
    var start = 0;
    for (var i = 0; i < str.length; i += 1) {
      if (str[i] === '{') depth += 1;
      else if (str[i] === '}') depth = Math.max(0, depth - 1);
      else if (depth === 0 && str[i] === '|' && str[i + 1] === '|') {
        parts.push(str.slice(start, i));
        start = i + 2;
        i += 1;
      }
    }
    parts.push(str.slice(start));
    return parts;
  }

  function joinMarkdownSegments(left, right) {
    var a = String(left == null ? '' : left);
    var b = String(right == null ? '' : right);
    if (!a) return b;
    if (!b) return a;

    // Only merge touching closed runs of the exact same delimiter level
    if (/\*\*\*[^*]+\*\*\*$/.test(a) && /^\*\*\*[^*]+\*\*\*/.test(b)) {
      return a.slice(0, -3) + b.slice(3);
    }
    if (/(?:^|[^*])\*\*[^*]+\*\*$/.test(a) && /^\*\*[^*]+\*\*(?:[^*]|$)/.test(b)) {
      return a.slice(0, -2) + b.slice(2);
    }
    if (/(?:^|[^*])\*[^*\n]+\*$/.test(a) && /^\*[^*\n]+\*(?:[^*]|$)/.test(b)) {
      return a.slice(0, -1) + b.slice(1);
    }
    if (/`[^`]+`$/.test(a) && /^`[^`]+`/.test(b)) {
      return a.slice(0, -1) + b.slice(1);
    }
    if (/(?<!\w)__[^_]+__$/.test(a) && /^__[^_]+__(?!\w)/.test(b)) {
      return a.slice(0, -2) + b.slice(2);
    }
    if (/(?<!\w)_[^_\n]+_$/.test(a) && /^_[^_\n]+_(?!\w)/.test(b)) {
      return a.slice(0, -1) + b.slice(1);
    }
    return a + b;
  }

  function mergeAdjacentTextTokens(tokens) {
    if (!Array.isArray(tokens)) return [];
    var merged = [];
    for (var i = 0; i < tokens.length; i += 1) {
      var tok = tokens[i];
      if (!tok) continue;
      if (tok.kind === 'text') {
        if (!tok.value) continue;
        var prev = merged.length ? merged[merged.length - 1] : null;
        if (prev && prev.kind === 'text') {
          prev.value = joinMarkdownSegments(prev.value, tok.value);
        } else {
          merged.push({ kind: 'text', value: tok.value });
        }
      } else {
        merged.push(tok);
      }
    }
    return merged;
  }

  function serializeAltToken(tok) {
    var active = Math.max(0, Math.min(tok.active || 0, tok.options.length - 1));
    var inner = tok.options
      .map(function (opt, idx) {
        return idx > 0 && idx === active ? '>' + opt : opt;
      })
      .join(' || ');
    var prefix = tok.chordGroup ? '#' + tok.chordGroup + ':' : '';
    return '{' + prefix + inner + '}';
  }

  function serializeInlineTokens(tokens) {
    if (!Array.isArray(tokens)) return '';
    return mergeAdjacentTextTokens(tokens)
      .map(function (tok) {
        if (tok.kind === 'text') return tok.value;
        if (tok.kind === 'ghost') return '{~~' + tok.text + '~~}';
        if (tok.kind === 'note' || tok.kind === 'newthought') return Notes.serialize(tok);
        if (tok.kind === 'alt') return serializeAltToken(tok);
        return '';
      })
      .join('');
  }

  /**
   * Resolve a raw inline variant string to settled clean Markdown text:
   * - picks only the active option from inline alternatives
   * - strips ghosted spans cleanly without leaving doubled spaces or stray space before punctuation
   * - leaves side and margin notes out, and keeps a new thought's words (opts.keepNotes keeps both
   *   in their Pandoc syntax, for the exports that show notes)
   */
  function resolveNoteToken(tok, keepNotes) {
    if (keepNotes) return Notes.serialize(tok);
    return tok.kind === 'newthought' ? tok.text : '';
  }

  function resolveInlineClean(rawVariantStr, opts) {
    var keepNotes = Boolean(opts && opts.keepNotes);
    var tokens = parseInlineTokens(rawVariantStr);
    var out = '';
    for (var i = 0; i < tokens.length; i += 1) {
      var tok = tokens[i];
      if (tok.kind === 'note' || tok.kind === 'newthought') {
        out = joinMarkdownSegments(out, resolveNoteToken(tok, keepNotes));
      } else if (tok.kind === 'text') {
        out = joinMarkdownSegments(out, tok.value);
      } else if (tok.kind === 'alt') {
        var idx = Math.max(0, Math.min(tok.active || 0, tok.options.length - 1));
        var chosen = tok.options[idx] != null ? tok.options[idx] : '';
        out = joinMarkdownSegments(out, chosen);
      } else if (tok.kind === 'ghost') {
        // Omit ghosted span completely
      }
    }
    out = moveSpacesOutOfMarks(out)
      .replace(/[ \t]{2,}/g, ' ')
      .replace(/\n[ \t]+/g, '\n')
      .replace(/[ \t]+([,.;:!?])/g, '$1')
      .replace(/\([ \t]+/g, '(')
      .replace(/[ \t]+\)/g, ')')
      .trim();
    return out;
  }

  /**
   * `**very **words` as `**very** words`: the editor wrote a selection's spaces inside its marks,
   * which only the old flat reading takes as bold. CommonMark's reading never has them there.
   */
  function moveSpacesOutOfMarks(text) {
    if (!readInline(text).flat) return text;
    return text.replace(createInlineRunRegex(), function (match) {
      var delim = getInlineRunDelimiter(match);
      if (!delim) return match;
      var inner = match.slice(delim.length, match.length - delim.length);
      if (inner.trim() === inner) return match;
      if (!inner.trim()) return inner;
      var leadMatch = inner.match(/^[ \t]+/);
      var trailMatch = inner.match(/[ \t]+$/);
      var lead = leadMatch ? leadMatch[0] : '';
      var trail = trailMatch ? trailMatch[0] : '';
      var core = inner.slice(lead.length, inner.length - trail.length);
      return lead + delim + core + delim + trail;
    });
  }

  /**
   * Extract only ghosted words inside an inline string (for ghosted word counts).
   */
  function extractInlineGhostText(rawVariantStr) {
    var tokens = parseInlineTokens(rawVariantStr);
    var parts = [];
    for (var i = 0; i < tokens.length; i += 1) {
      if (tokens[i].kind === 'ghost') {
        parts.push(tokens[i].text);
      }
    }
    return parts.join(' ').trim();
  }

  /* --------------------------------------------------------------------------
   * Inline Markdown Formatting Runs (**bold**, *italic*, ***both***, `code`)
   * ------------------------------------------------------------------------*/

  function createInlineRunRegex() {
    return /(`[^`]+`|\$\$[\s\S]+?\$\$|(?<!\\)\$(?!\s)(?:\\.|[^$\\\n])+?(?<!\s|\\)\$(?!\d)|!\[[^\]\n]*\]\([^)\n]+\)|(?<!\\)\[(?:\\.|[^\]\\\n[])+\]\([^()\s]+\)|(?<!\{)~~[^~\n]+~~(?!\})|\*\*\*[^*]+\*\*\*|\*\*[^*]+\*\*|\*[^*\n]+\*|(?<!\w)__[^_]+__(?!\w)|(?<!\w)_[^_\n]+_(?!\w))/g;
  }

  function getInlineRunDelimiter(token) {
    if (!token) return '';
    if (token.startsWith('`') && token.endsWith('`')) return '`';
    if (token.startsWith('$$') && token.endsWith('$$')) return '';
    if (token.startsWith('$') && token.endsWith('$')) return '';
    if (token.startsWith('![') || token.startsWith('[')) return '';
    if (token.startsWith('~~') && token.endsWith('~~')) return '~~';
    if (token.startsWith('***') && token.endsWith('***')) return '***';
    if (token.startsWith('**') && token.endsWith('**')) return '**';
    if (token.startsWith('__') && token.endsWith('__')) return '__';
    if (token.startsWith('*') && token.endsWith('*')) return '*';
    if (token.startsWith('_') && token.endsWith('_')) return '_';
    return '';
  }

  var STRUCK = /(?<!\{)~~([^~\n]+)~~(?!\})/g;

  /** Push a run, cut at its struck words (slice M2) and its links, each piece keeping the run's bold or italic. */
  function pushLinkedRuns(runs, run) {
    var at = 0;
    var str = run.text;
    STRUCK.lastIndex = 0;
    for (var m = STRUCK.exec(str); m; m = STRUCK.exec(str)) {
      if (m.index > at) pushLinkParts(runs, Object.assign({}, run, { text: str.slice(at, m.index) }));
      pushLinkParts(runs, Object.assign({}, run, { text: m[1], strike: true }));
      at = STRUCK.lastIndex;
    }
    if (at < str.length) pushLinkParts(runs, Object.assign({}, run, { text: str.slice(at) }));
  }

  /** Push a run cut at its links: each link a run of its own words with link and href. */
  function pushLinkParts(runs, run) {
    Links.split(run.text).forEach(function (part) {
      var piece = Object.assign({}, run, { text: part.text });
      if (part.href) {
        piece.link = true;
        piece.href = part.href;
      }
      runs.push(piece);
    });
  }

  // What is read whole inside a line: a backslash escape, code (any number of backticks), equations,
  // images, links (and <address> links) and struck words. Bold and italic around them are paired by
  // src/emphasis.js. Group 1 is a code span's backticks.
  var INLINE_ATOMS = /\\\n|\\[!-/:-@[-`{-~]|(?<!`)(`+)(?!`)(?:[^`\n]|[^`\n][^\n]*?[^`\n])\1(?!`)|\$\$[\s\S]+?\$\$|(?<!\\)\$(?!\s)(?:\\.|[^$\\\n])+?(?<!\s|\\)\$(?!\d)|!\[[^\]\n]*\]\([^)\n]+\)|(?<!\\)\[(?:\\.|[^\]\\\n[])+\]\([^()\s]+\)|<(?:https?:\/\/|mailto:)[^\s<>]+>|(?<!\{)~~[^~\n]+~~(?!\})/;

  /** A code, equation or image token as its run, or null for any other token. */
  function atomRun(token) {
    if (token[0] === '`') return codeRun(token);
    if (token.startsWith('$$')) return { text: token.slice(2, -2), math: true, display: true };
    if (token[0] === '$') return { text: token.slice(1, -1), math: true, display: false };
    return token.startsWith('![') ? imageRun(token) : null;
  }

  /** A code span's run: inside its fences, one space taken off each side when both have one (CommonMark). */
  function codeRun(token) {
    var n = /^`+/.exec(token)[0].length;
    var inner = token.slice(n, -n);
    var padded = /^ [\s\S]* $/.test(inner) && inner.trim() !== '';
    return { text: padded ? inner.slice(1, -1) : inner, code: true };
  }

  function imageRun(token) {
    var imgM = token.match(/^!\[([^\]\n]*)\]\(([^)\n]+)\)$/);
    return imgM ? { text: imgM[1], image: true, alt: imgM[1], src: imgM[2].trim() } : { text: token };
  }

  /** The run with the bold and italic of the emphasis around it added. */
  function withEmphasis(run, style) {
    if (style.bold) run.bold = true;
    if (style.italic) run.italic = true;
    return run;
  }

  /** Push an atom's runs: a link or struck words take the emphasis around them; code, equations and images keep their own look. */
  function pushAtomRuns(runs, token, style) {
    var own = atomRun(token);
    if (own) {
      runs.push(own);
    } else if (token === '\\\n') {
      runs.push(withEmphasis({ text: '\n', hardBreak: true }, style));
    } else if (token[0] === '\\') {
      runs.push(withEmphasis({ text: token[1], escaped: true }, style));
    } else if (token[0] === '<') {
      var address = token.slice(1, -1);
      runs.push(withEmphasis({ text: address, link: true, href: address }, style));
    } else if (token.startsWith('[')) {
      pushLinkedRuns(runs, withEmphasis({ text: token }, style));
    } else {
      parseInlineRuns(token.slice(2, -2)).forEach(function (r) {
        runs.push(withEmphasis(Object.assign(r, { strike: true }), style));
      });
    }
  }

  /** The line read as CommonMark reads it, bold and italic nested, and whether it doubles them. */
  function parseNestedRuns(str) {
    var runs = [];
    var reading = Emphasis.read(str, INLINE_ATOMS);
    reading.pieces.forEach(function (p) {
      if (p.atom !== undefined) {
        pushAtomRuns(runs, p.atom, p);
      } else {
        runs.push(withEmphasis({ text: p.text }, p));
      }
    });
    return { runs: runs, doubled: reading.doubled };
  }

  /**
   * The line's runs: words, bold, italic, both, code, equations, images, links and struck words.
   * Read as CommonMark nests emphasis, except where the editor's own writing shows: the reading the
   * app always made is kept when it leaves fewer * and _ showing (a space inside the marks,
   * `**very **words`, or runs side by side, `*a**b*`), or no more of them where CommonMark's would
   * put bold inside bold (a word un-bolded in a bold phrase, `**very **bold** phrase**`). So files
   * already written look as they did.
   */
  function parseInlineRuns(text) {
    return readInline(String(text == null ? '' : text)).runs;
  }

  /** The line's runs, and whether they are the app's old reading (flat) rather than CommonMark's. */
  function readInline(str) {
    var nested = parseNestedRuns(str);
    var stray = Emphasis.strayMarks(nested.runs);
    if (stray === 0 && !nested.doubled) return { runs: nested.runs, flat: false };
    var flat = parseFlatRuns(str);
    var flatStray = Emphasis.strayMarks(flat);
    var useFlat = flatStray < stray || (nested.doubled && flatStray === stray);
    return useFlat ? { runs: flat, flat: true } : { runs: nested.runs, flat: false };
  }

  /** The line as the app always read it: one run of marks at a time, leftmost first, none inside another. */
  function parseFlatRuns(str) {
    var runs = [];
    var pattern = createInlineRunRegex();
    var lastIdx = 0;
    var match;

    while ((match = pattern.exec(str)) !== null) {
      if (match.index > lastIdx) {
        runs.push({ text: str.slice(lastIdx, match.index) });
      }
      var token = match[0];
      var own = atomRun(token);
      if (own) {
        runs.push(own);
      } else if (token.startsWith('[')) {
        pushLinkedRuns(runs, { text: token });
      } else if (token.startsWith('~~')) {
        parseInlineRuns(token.slice(2, -2)).forEach(function (r) { runs.push(Object.assign(r, { strike: true })); });
      } else {
        pushLinkedRuns(runs, emphasisRun(token));
      }
      lastIdx = pattern.lastIndex;
    }

    if (lastIdx < str.length) {
      runs.push({ text: str.slice(lastIdx) });
    }
    return runs.reduce(splitBreaks, []);
  }

  /** A run of words cut at its hard line breaks (slice M4), each break a run of its own; others as they are. */
  function splitBreaks(out, run) {
    if (run.code || run.math || run.image || run.link || String(run.text).indexOf('\\\n') === -1) {
      out.push(run);
      return out;
    }
    run.text.split('\\\n').forEach(function (part, k) {
      if (k > 0) out.push(Object.assign({}, run, { text: '\n', hardBreak: true }));
      if (part) out.push(Object.assign({}, run, { text: part }));
    });
    return out;
  }

  /** A run of marked words, ***both***, **bold** or __bold__, *italic* or _italic_, as its run. */
  function emphasisRun(token) {
    var d = getInlineRunDelimiter(token);
    var inner = token.slice(d.length, token.length - d.length);
    if (d === '***') return { text: inner, bold: true, italic: true };
    if (d.length === 2) return { text: inner, bold: true };
    return { text: inner, italic: true };
  }

  function stripMarkdownFormatting(text) {
    return parseInlineRuns(text)
      .map(function (r) {
        if (r.image) return r.alt || '';
        if (r.link) return stripMarkdownFormatting(r.text);
        return r.text;
      })
      .join('');
  }

  /* --------------------------------------------------------------------------
   * Working .md Parser & Serializer
   * ------------------------------------------------------------------------*/

  // A rule: three or more -, * or _, spaces allowed between them (CommonMark; spaced ones, slice M4).
  var RULE_LINE = /^([-*_])(?:[ \t]*\1){2,}[ \t]*$/;

  function stripBlockPrefix(rawLine) {
    var raw = String(rawLine == null ? '' : rawLine);
    var lines = raw.split('\n');
    if (Formats.fenceOpen(lines[0])) {
      var code = Formats.collectFence(lines, 0);
      return { type: 'code', text: code.text, lang: code.lang };
    }
    var line = raw.trim();
    var heading = /^(#{2,6})\s+/.exec(line) || /^#(\s+|$)/.exec(line);
    if (heading) return { type: 'h' + (heading[1] && heading[1][0] === '#' ? heading[1].length : 1), text: line.slice(heading[0].length) };
    if (/^>\s?/.test(line)) return { type: 'quote', text: line.replace(/^>\s?/, '') };
    if (/^[-*+]\s+/.test(line)) return { type: 'ul', text: line.replace(/^[-*+]\s+/, '') };
    if (/^\d+\.\s+/.test(line)) return { type: 'ol', text: line.replace(/^\d+\.\s+/, '') };
    if (RULE_LINE.test(line)) return { type: 'hr', text: '---' };
    return { type: 'p', text: line };
  }

  /** A block's line in the .md; `b` gives a list item's level and a code block's language (slice M2). */
  // Headings 4 to 6 in the LaTeX export (slice M4): LaTeX's two run-in levels below \subsubsection.
  var LATEX_MINOR_HEADINGS = { h4: '\\paragraph*', h5: '\\subparagraph*', h6: '\\subparagraph*' };

  function formatBlockWithPrefix(type, inlineText, olNum, b) {
    var content = String(inlineText == null ? '' : inlineText);
    var pad = b ? Formats.indentText(Formats.levelOf(b)) : '';
    switch (type) {
      case 'h1':
        return '# ' + content;
      case 'h2':
        return '## ' + content;
      case 'h3':
      case 'h4':
      case 'h5':
      case 'h6':
        return '#'.repeat(Number(type[1])) + ' ' + content;
      case 'quote':
        return '> ' + content.replace(/\n/g, '\n> ');
      case 'ul':
        return pad + '- ' + content;
      case 'ol':
        return pad + (olNum == null ? 1 : olNum) + '. ' + content;
      case 'code':
        return Formats.fence(content, b && b.lang);
      case 'hr':
        return '---';
      default:
        return content;
    }
  }

  function createBlock(type, variants, activeVariant, ghosted) {
    var list = Array.isArray(variants) && variants.length > 0 ? variants.slice() : [''];
    var active = Math.max(0, Math.min(activeVariant || 0, list.length - 1));
    return {
      id: nextId('blk'),
      type: type || 'p',
      ghosted: Boolean(ghosted),
      variants: list,
      activeVariant: active
    };
  }

  function createDocument(opts) {
    var options = opts || {};
    var baseMeta = {
      targetWords: 0,
      botOptions: {},
      overflowNotes: '',
      images: {},
      ghostPost: null,
      sessionStats: { drafted: 0, ghosted: 0, settled: 0 },
      historySnapshots: []
    };
    if (options.meta && typeof options.meta === 'object') {
      Object.assign(baseMeta, options.meta);
      if (!baseMeta.images || typeof baseMeta.images !== 'object') baseMeta.images = {};
    }
    return {
      id: options.id || nextId('doc'),
      title: options.title || 'Untitled',
      updatedAt: options.updatedAt || Date.now(),
      filePath: options.filePath || null,
      blocks: Array.isArray(options.blocks) && options.blocks.length > 0 ? options.blocks : [createBlock('p', [''])],
      overflow: Array.isArray(options.overflow) ? options.overflow : [],
      meta: baseMeta
    };
  }

  function parseAltInnerLines(lines, active1Based, ctx) {
    var variantsRaw = [];
    var current = [];
    var inCode = null;
    for (var i = 0; i < lines.length; i += 1) {
      inCode = codeFenceState(inCode, lines[i]);
      if (!inCode && lines[i].trim() === '---') {
        variantsRaw.push(current.join('\n').trim());
        current = [];
      } else {
        current.push(lines[i]);
      }
    }
    variantsRaw.push(current.join('\n').trim());

    var first = null;
    var variants = variantsRaw.map(function (v, idx) {
      var stripped = stripBlockPrefix(v);
      if (idx === 0) first = stripped;
      return stripped.text;
    });
    var active = 0;
    if (typeof active1Based === 'number' && !isNaN(active1Based)) {
      active = Math.max(0, Math.min(active1Based - 1, variants.length - 1));
    }
    var block = createBlock(first.type, variants, active, false);
    if (first.lang) block.lang = first.lang;
    listShape(block, Formats.listItem(lines.filter(function (l) { return l.trim(); })[0]), ctx);
    return block;
  }

  /** Inside a code fence or not, after this line: the open fence, or null. */
  function codeFenceState(open, line) {
    if (!open) return Formats.fenceOpen(line);
    return Formats.closesFence(open, line) ? null : open;
  }

  /** A list item's level (from its indent and the items above it) and a numbered one's start (slice M2). */
  function listShape(block, item, ctx) {
    if (!item || (block.type !== 'ul' && block.type !== 'ol')) {
      if (block.type !== 'ul' && block.type !== 'ol') ctx.stack.length = 0;
      return block;
    }
    var level = Formats.levelFor(ctx.stack, item.lead);
    if (level > 0) block.indent = level;
    if (block.type === 'ol' && item.number !== 1) block.start = item.number;
    return block;
  }

  function parseBodyBlocks(bodyText, listCtx) {
    var lines = bodyText.replace(/\r\n/g, '\n').split('\n');
    var blocks = [];
    var i = 0;
    var explicitTitle = null;
    var ctx = listCtx || { stack: [] };

    while (i < lines.length) {
      var line = lines[i];
      var trimmed = line.trim();

      if (trimmed === '') {
        i += 1;
        continue;
      }

      // Fenced code (slice M2): kept line for line, nothing in it read as Markdown
      if (Formats.fenceOpen(line)) {
        var code = Formats.collectFence(lines, i);
        var codeBlock = createBlock('code', [code.text], 0, false);
        if (code.lang) codeBlock.lang = code.lang;
        blocks.push(listShape(codeBlock, null, ctx));
        i = code.next;
        continue;
      }

      var titleMatch = trimmed.match(/^<!--\s*title:\s*(.*?)\s*-->$/);
      if (titleMatch) {
        explicitTitle = titleMatch[1];
        i += 1;
        continue;
      }

      // Full-width blocks ::: {.fullwidth} ... ::: (Pandoc's fenced div, for Tufte layouts)
      if (Notes.isFenceOpen(trimmed)) {
        var fence = Notes.collectFence(lines, i);
        var wide = parseBodyBlocks(fence.inner.join('\n'), ctx).blocks;
        if (wide.length === 0) wide = [createBlock('p', [''])];
        wide.forEach(function (wb) { wb.fullwidth = true; blocks.push(wb); });
        i = fence.next;
        continue;
      }

      // Full-block ghost :::ghost ... :::
      if (/^:::ghost\s*$/.test(trimmed)) {
        i += 1;
        var ghostLines = [];
        var altDepth = 0;
        while (i < lines.length) {
          var gTrim = lines[i].trim();
          if (/^:::alt(?:\s+\[\d+\])?\s*$/.test(gTrim)) {
            altDepth += 1;
            ghostLines.push(lines[i]);
            i += 1;
            continue;
          }
          if (gTrim === ':::') {
            if (altDepth > 0) {
              altDepth -= 1;
              ghostLines.push(lines[i]);
              i += 1;
              continue;
            }
            i += 1;
            break;
          }
          ghostLines.push(lines[i]);
          i += 1;
        }
        var innerBlocks = parseBodyBlocks(ghostLines.join('\n'), ctx).blocks;
        if (innerBlocks.length === 0) {
          blocks.push(createBlock('p', [''], 0, true));
        } else {
          for (var gb = 0; gb < innerBlocks.length; gb += 1) {
            innerBlocks[gb].ghosted = true;
            blocks.push(innerBlocks[gb]);
          }
        }
        continue;
      }

      // Paragraph alternatives :::alt [N] ... :::
      var altMatch = trimmed.match(/^:::alt(?:\s+\[(\d+)\])?\s*$/);
      if (altMatch) {
        var activeNum = altMatch[1] ? parseInt(altMatch[1], 10) : 1;
        i += 1;
        var altLines = [];
        while (i < lines.length && lines[i].trim() !== ':::') {
          altLines.push(lines[i]);
          i += 1;
        }
        if (i < lines.length && lines[i].trim() === ':::') {
          i += 1;
        }
        blocks.push(parseAltInnerLines(altLines, activeNum, ctx));
        continue;
      }

      // List items, nested by their indent (slice M2)
      var item = RULE_LINE.test(trimmed) ? null : Formats.listItem(line);
      if (item) {
        blocks.push(listShape(createBlock(item.type, [item.text.trim()], 0, false), item, ctx));
        i += 1;
        continue;
      }
      ctx.stack.length = 0;

      // Headings (a lone # is an empty title line, WH17)
      if (/^(#{1,6}\s+|#$)/.test(trimmed)) {
        var hParsed = stripBlockPrefix(trimmed);
        blocks.push(createBlock(hParsed.type, [hParsed.text], 0, false));
        i += 1;
        continue;
      }

      // Horizontal rule
      if (RULE_LINE.test(trimmed)) {
        blocks.push(createBlock('hr', ['---'], 0, false));
        i += 1;
        continue;
      }

      // Blockquote (consecutive > lines; a blank > line starts its next paragraph, slice M3)
      var read = /^>\s?/.test(trimmed) ? readQuotes(lines, i) : readParagraph(lines, i);
      read.blocks.forEach(function (b) { blocks.push(b); });
      i = read.next;
    }

    return { blocks: blocks, explicitTitle: explicitTitle };
  }

  /** Consecutive > lines from i: a quote block for each paragraph, split at blank > lines. */
  function readQuotes(lines, i) {
    var paras = [[]];
    while (i < lines.length && /^>\s?/.test(lines[i].trim())) {
      var text = lines[i].replace(/^\s*>\s?/, '');
      if (text.trim()) paras[paras.length - 1].push(text);
      else paras.push([]);
      i += 1;
    }
    var blocks = paras.filter(function (p) { return p.length; }).map(function (p) {
      return createBlock('quote', [joinLines(p)], 0, false);
    });
    return { blocks: blocks, next: i };
  }

  /** Whether a line ends the paragraph above it: blank, or the start of another block. */
  function endsParagraph(line) {
    var t = line.trim();
    return (
      t === '' ||
      /^:::/.test(t) ||
      /^(#{1,6}\s+|#$|>)/.test(t) ||
      RULE_LINE.test(t) ||
      Formats.listItem(t) !== null ||
      Formats.fenceOpen(line)
    );
  }

  /**
   * A paragraph from i, its wrapped lines joined until a blank line or another block; with a line
   * of = or - under it (an underlined heading, slice M3), heading 1 or 2.
   */
  function readParagraph(lines, i) {
    var pLines = [lines[i]];
    for (i += 1; i < lines.length; i += 1) {
      var under = /^(=+|-+)\s*$/.exec(lines[i].trim());
      if (under) {
        var heading = createBlock(under[1][0] === '=' ? 'h1' : 'h2', [joinLines(pLines).replace(/\\\n/g, ' ')], 0, false);
        return { blocks: [heading], next: i + 1 };
      }
      if (endsParagraph(lines[i])) break;
      pLines.push(lines[i]);
    }
    return { blocks: [createBlock('p', [joinLines(pLines)], 0, false)], next: i };
  }

  /**
   * A paragraph's (or a quote's) lines as its text: joined by a space, or by a hard line break
   * (`\` and a newline, slice M4) where the line above ends in a backslash or two spaces.
   */
  function joinLines(lines) {
    return lines.reduce(function (out, line, k) {
      var text = k === lines.length - 1 ? line.trim() : line.replace(/^\s+/, '');
      if (k === 0) return text;
      var hard = endsInBreak(lines[k - 1]);
      return hard ? out.replace(/(\\| +)$/, '') + '\\\n' + text : out.replace(/\s+$/, '') + ' ' + text;
    }, '');
  }

  /** Whether a line ends in a hard break: two spaces or more, or a backslash that isn't itself escaped. */
  function endsInBreak(line) {
    if (/ {2,}$/.test(line)) return true;
    var slashes = /\\+$/.exec(line);
    return Boolean(slashes) && slashes[0].length % 2 === 1;
  }

  function parseOverflowSection(overflowText) {
    var trimmed = String(overflowText || '').trim();
    if (!trimmed) return [];
    var hasCardMarker = /<!--\s*card\s*-->/.test(trimmed);
    var rawCards = hasCardMarker
      ? trimmed.split(/\n*<!--\s*card\s*-->\n*/)
      : trimmed.split(/\n{2,}/);
    var cards = [];
    for (var i = 0; i < rawCards.length; i += 1) {
      var text = rawCards[i].trim();
      if (text) {
        cards.push({
          id: nextId('ov'),
          text: text,
          createdAt: Date.now() + i
        });
      }
    }
    return cards;
  }

  function inferTitleFromBlocks(blocks) {
    for (var i = 0; i < blocks.length; i += 1) {
      if (blocks[i].type === 'h1' && !blocks[i].ghosted) {
        var clean = stripMarkdownFormatting(resolveInlineClean(blocks[i].variants[blocks[i].activeVariant]));
        if (clean) return clean;
      }
    }
    return 'Untitled';
  }

  function parseWorkingImagesSection(imagesText) {
    var out = {};
    var str = String(imagesText || '').trim();
    if (!str) return out;
    var re = /<!--\s*img:([A-Za-z0-9_-]+)\s+(\{[^\n]*?\})\s*-->\s*\n([^\n\s]+)/g;
    var m;
    while ((m = re.exec(str)) !== null) {
      var id = m[1];
      var metaObj = {};
      try {
        metaObj = JSON.parse(m[2]) || {};
      } catch (_) {
        metaObj = {};
      }
      out[id] = Object.assign({ id: id, dataUri: m[3].trim() }, metaObj);
    }
    return out;
  }

  function parseWorkingMarkdown(mdText, opts) {
    var raw = String(mdText == null ? '' : mdText).replace(/\r\n/g, '\n');
    var imagesMarker = /<!--\s*writeon-images\s*-->/;
    var imagesMatch = imagesMarker.exec(raw);
    var withoutImages = imagesMatch ? raw.slice(0, imagesMatch.index) : raw;
    var imagesPart = imagesMatch ? raw.slice(imagesMatch.index + imagesMatch[0].length) : '';
    var parsedImages = parseWorkingImagesSection(imagesPart);

    var notesMarker = /<!--\s*overflow-notes\s*-->/;
    var notesMatch = notesMarker.exec(withoutImages);
    var mainAndCards = notesMatch ? withoutImages.slice(0, notesMatch.index) : withoutImages;
    var overflowNotes = notesMatch ? withoutImages.slice(notesMatch.index + notesMatch[0].length).trim() : '';

    var overflowMarker = /<!--\s*overflow\s*-->/;
    var markerMatch = overflowMarker.exec(mainAndCards);
    var bodyPart = markerMatch ? mainAndCards.slice(0, markerMatch.index) : mainAndCards;
    var overflowPart = markerMatch ? mainAndCards.slice(markerMatch.index + markerMatch[0].length) : '';

    var parsedBody = parseBodyBlocks(MdImport.resolveReferences(bodyPart));
    var blocks = parsedBody.blocks.length > 0 ? Formats.settleStarts(parsedBody.blocks) : [createBlock('p', [''])];
    var inferredTitle = parsedBody.explicitTitle || (opts && opts.title) || inferTitleFromBlocks(blocks);
    var existingImages = opts && opts.meta && opts.meta.images ? clone(opts.meta.images) : {};
    var mergedImages = Object.assign(existingImages, parsedImages);

    return createDocument({
      id: opts && opts.id,
      title: inferredTitle,
      filePath: (opts && opts.filePath) || null,
      blocks: blocks,
      overflow: parseOverflowSection(overflowPart),
      meta: Object.assign({ overflowNotes: overflowNotes }, (opts && opts.meta) || {}, { images: mergedImages })
    });
  }

  function serializeBlockWorking(block, olCounter) {
    var inner;
    if (block.variants.length > 1) {
      var header = block.activeVariant > 0 ? ':::alt [' + (block.activeVariant + 1) + ']' : ':::alt';
      var body = block.variants
        .map(function (v) {
          return formatBlockWithPrefix(block.type, v, olCounter, block);
        })
        .join('\n---\n');
      inner = header + '\n' + body + '\n:::';
    } else {
      inner = formatBlockWithPrefix(block.type, block.variants[0] || '', olCounter, block);
    }

    if (block.ghosted) {
      return ':::ghost\n' + inner + '\n:::';
    }
    return inner;
  }

  function isGhosted(b) {
    return Boolean(b.ghosted);
  }

  function collectReferencedImageIds(doc) {
    var used = {};
    var re = /wo-img:\/\/([A-Za-z0-9_-]+)/g;
    function scanStr(s) {
      re.lastIndex = 0;
      var m;
      while ((m = re.exec(String(s || ''))) !== null) {
        used[m[1]] = true;
      }
    }
    (doc.blocks || []).forEach(function (b) {
      (b.variants || []).forEach(scanStr);
    });
    (doc.overflow || []).forEach(function (c) {
      scanStr(c.text);
    });
    if (doc.meta && doc.meta.ghostPost && doc.meta.ghostPost.featureImageRef) {
      scanStr(doc.meta.ghostPost.featureImageRef);
    }
    return Object.keys(used);
  }

  function serializeWorkingMarkdown(doc, opts) {
    var o = opts || {};
    var chunks = [];
    var inferredTitle = inferTitleFromBlocks(doc.blocks);
    var docTitle = (doc.title || '').trim();
    if (docTitle && docTitle !== 'Untitled' && docTitle !== inferredTitle) {
      chunks.push({ text: '<!-- title: ' + docTitle + ' -->' });
    }

    var nums = Formats.numbers(doc.blocks, isGhosted);
    for (var i = 0; i < doc.blocks.length; i += 1) {
      var b = doc.blocks[i];
      chunks.push({ text: serializeBlockWorking(b, nums[i]), fullwidth: Boolean(b.fullwidth) });
    }

    var out = Notes.joinFenced(chunks);
    if (Array.isArray(doc.overflow) && doc.overflow.length > 0) {
      var cardsText = doc.overflow
        .map(function (card) {
          return (card.text || '').trim();
        })
        .filter(Boolean)
        .join('\n\n<!-- card -->\n\n');
      if (cardsText) {
        out += '\n\n<!-- overflow -->\n\n' + cardsText;
      }
    }
    if (doc.meta && doc.meta.overflowNotes && String(doc.meta.overflowNotes).trim()) {
      out += '\n\n<!-- overflow-notes -->\n\n' + String(doc.meta.overflowNotes).trim();
    }
    if (!o.omitImagePayloads && doc.meta && doc.meta.images) {
      var refIds = collectReferencedImageIds(doc).filter(function (imgId) {
        return doc.meta.images[imgId] && doc.meta.images[imgId].dataUri;
      });
      if (refIds.length > 0) {
        var imgChunks = refIds.map(function (imgId) {
          var info = doc.meta.images[imgId];
          var headerMeta = {
            filename: info.filename || imgId + '.png',
            mimeType: info.mimeType || 'image/png',
            cardWidth: info.cardWidth || 'regular'
          };
          return '<!-- img:' + imgId + ' ' + JSON.stringify(headerMeta) + ' -->\n' + info.dataUri;
        });
        out += '\n\n<!-- writeon-images -->\n\n' + imgChunks.join('\n\n');
      }
    }
    return out + '\n';
  }

  /* --------------------------------------------------------------------------
   * Clean Settled Resolution & Document Stats
   * ------------------------------------------------------------------------*/

  /** A shown block's clean text ({ id, type, text }, and fullwidth when it is wide), or null when it has none. */
  function cleanBlockOf(b, opts) {
    var text = '---';
    if (b.type !== 'hr') {
      var idx = Math.max(0, Math.min(b.activeVariant || 0, b.variants.length - 1));
      text = b.type === 'code' ? String(b.variants[idx] || '') : resolveInlineClean(b.variants[idx] || '', opts);
    }
    if (text.length === 0) return null;
    var cb = { id: b.id, type: b.type || 'p', text: text };
    ['fullwidth', 'indent', 'start', 'lang'].forEach(function (key) {
      if (b[key] || b[key] === 0) cb[key] = b[key];
    });
    return cb;
  }

  function resolveCleanBlocks(doc, opts) {
    var clean = [];
    if (!doc || !Array.isArray(doc.blocks)) return clean;

    for (var i = 0; i < doc.blocks.length; i += 1) {
      var cb = doc.blocks[i].ghosted ? null : cleanBlockOf(doc.blocks[i], opts);
      if (cb) clean.push(cb);
    }
    return clean;
  }

  /** True when b is the next item of the same list as prev: both items, both wide or both not, and the same kind unless one is nested. */
  function continuesList(prev, b) {
    if (!Formats.isItem(prev) || !Formats.isItem(b) || Boolean(prev.fullwidth) !== Boolean(b.fullwidth)) return false;
    return prev.type === b.type || Formats.levelOf(prev) > 0 || Formats.levelOf(b) > 0;
  }

  /** Blocks as clean Markdown: lists tight, nested four spaces a level, numbered from their own start. */
  function cleanMarkdownOf(cleanBlocks) {
    var lines = [];
    var nums = Formats.numbers(cleanBlocks);
    for (var i = 0; i < cleanBlocks.length; i += 1) {
      var b = cleanBlocks[i];
      var formatted = formatBlockWithPrefix(b.type, b.text, nums[i], b);
      // Group consecutive ul or ol items with single newlines
      if (continuesList(i > 0 ? cleanBlocks[i - 1] : null, b)) {
        lines[lines.length - 1].text += '\n' + formatted;
      } else {
        lines.push({ text: formatted, fullwidth: Boolean(b.fullwidth) });
      }
    }
    return Notes.joinFenced(lines) + (lines.length ? '\n' : '');
  }

  function serializeCleanMarkdown(doc) {
    return cleanMarkdownOf(resolveCleanBlocks(doc, { keepNotes: true }));
  }

  function countWords(text) {
    var plain = stripMarkdownFormatting(text || '').trim();
    if (!plain) return 0;
    var words = plain.match(/[A-Za-z0-9\u00C0-\u024F'\u2019]+(?:[-_][A-Za-z0-9\u00C0-\u024F'\u2019]+)*/g);
    return words ? words.length : 0;
  }

  function splitSentences(plainText) {
    var cleaned = String(plainText || '').trim();
    if (!cleaned) return [];
    // Split on terminal punctuation followed by whitespace or end
    var parts = cleaned.split(/(?<=[.!?])\s+(?=[A-Z0-9"'\u201C\u2018(])|(?<=[.!?])$/);
    return parts
      .map(function (s) {
        return s.trim();
      })
      .filter(Boolean);
  }

  function computeDocumentStats(doc) {
    var cleanBlocks = resolveCleanBlocks(doc);
    var activeWords = 0;
    var activeChars = 0;
    var sentences = 0;

    for (var i = 0; i < cleanBlocks.length; i += 1) {
      if (cleanBlocks[i].type === 'hr') continue;
      var plain = stripMarkdownFormatting(cleanBlocks[i].text);
      activeWords += countWords(plain);
      activeChars += plain.length;
      sentences += splitSentences(plain).length || (plain.trim() ? 1 : 0);
    }

    var ghostedWords = 0;
    var alternativeCount = 0;
    if (doc && Array.isArray(doc.blocks)) {
      for (var j = 0; j < doc.blocks.length; j += 1) {
        var blk = doc.blocks[j];
        if (blk.variants.length > 1) {
          alternativeCount += 1;
        }
        var activeRaw = blk.variants[Math.max(0, Math.min(blk.activeVariant || 0, blk.variants.length - 1))] || '';
        var tokens = parseInlineTokens(activeRaw);
        for (var k = 0; k < tokens.length; k += 1) {
          if (tokens[k].kind === 'alt') alternativeCount += 1;
          if (tokens[k].kind === 'ghost' && !blk.ghosted) {
            ghostedWords += countWords(tokens[k].text);
          }
        }
        if (blk.ghosted && blk.type !== 'hr') {
          ghostedWords += countWords(resolveInlineClean(activeRaw)) + countWords(extractInlineGhostText(activeRaw));
        }
      }
    }

    var readingTimeMinutes = activeWords === 0 ? 0 : Math.max(1, Math.ceil(activeWords / 225));
    var overflowCount = doc && Array.isArray(doc.overflow) ? doc.overflow.length : 0;

    return {
      activeWords: activeWords,
      activeChars: activeChars,
      sentences: sentences,
      readingTimeMinutes: readingTimeMinutes,
      ghostedWords: ghostedWords,
      alternativeCount: alternativeCount,
      overflowCount: overflowCount
    };
  }

  /* --------------------------------------------------------------------------
   * Zero-Dependency ZIP (STORE) + Genuine OOXML Microsoft Word (.docx)
   * ------------------------------------------------------------------------*/

  var CRC_TABLE = (function () {
    var table = new Uint32Array(256);
    for (var n = 0; n < 256; n += 1) {
      var c = n;
      for (var k = 0; k < 8; k += 1) {
        c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
      }
      table[n] = c >>> 0;
    }
    return table;
  })();

  function crc32(bytes) {
    var crc = 0xffffffff;
    for (var i = 0; i < bytes.length; i += 1) {
      crc = CRC_TABLE[(crc ^ bytes[i]) & 0xff] ^ (crc >>> 8);
    }
    return (crc ^ 0xffffffff) >>> 0;
  }

  function utf8Bytes(str) {
    if (typeof TextEncoder !== 'undefined') {
      return new TextEncoder().encode(str);
    }
    var utf8 = unescape(encodeURIComponent(String(str == null ? '' : str)));
    var bytes = new Uint8Array(utf8.length);
    for (var i = 0; i < utf8.length; i += 1) {
      bytes[i] = utf8.charCodeAt(i);
    }
    return bytes;
  }

  function buildStoredZip(files) {
    var entries = files.map(function (f) {
      var nameBytes = utf8Bytes(f.name);
      var dataBytes = typeof f.data === 'string' ? utf8Bytes(f.data) : f.data;
      return {
        nameBytes: nameBytes,
        dataBytes: dataBytes,
        crc: crc32(dataBytes),
        offset: 0
      };
    });

    var localTotal = 0;
    var cdTotal = 0;
    for (var i = 0; i < entries.length; i += 1) {
      entries[i].offset = localTotal;
      localTotal += 30 + entries[i].nameBytes.length + entries[i].dataBytes.length;
      cdTotal += 46 + entries[i].nameBytes.length;
    }

    var totalSize = localTotal + cdTotal + 22;
    var out = new Uint8Array(totalSize);
    var view = new DataView(out.buffer);
    var pos = 0;

    // DOS date/time (2026-12-09 12:00:00)
    var dosTime = 0x6000;
    var dosDate = 0x5d89;

    // Write Local File Headers + Payloads
    for (var j = 0; j < entries.length; j += 1) {
      var e = entries[j];
      view.setUint32(pos, 0x04034b50, true);
      view.setUint16(pos + 4, 20, true);
      view.setUint16(pos + 6, 0x0800, true); // UTF-8 flag
      view.setUint16(pos + 8, 0, true); // STORE method
      view.setUint16(pos + 10, dosTime, true);
      view.setUint16(pos + 12, dosDate, true);
      view.setUint32(pos + 14, e.crc, true);
      view.setUint32(pos + 18, e.dataBytes.length, true);
      view.setUint32(pos + 22, e.dataBytes.length, true);
      view.setUint16(pos + 26, e.nameBytes.length, true);
      view.setUint16(pos + 28, 0, true);
      pos += 30;
      out.set(e.nameBytes, pos);
      pos += e.nameBytes.length;
      out.set(e.dataBytes, pos);
      pos += e.dataBytes.length;
    }

    // Write Central Directory Headers
    var cdStart = pos;
    for (var k = 0; k < entries.length; k += 1) {
      var c = entries[k];
      view.setUint32(pos, 0x02014b50, true);
      view.setUint16(pos + 4, 20, true);
      view.setUint16(pos + 6, 20, true);
      view.setUint16(pos + 8, 0x0800, true);
      view.setUint16(pos + 10, 0, true);
      view.setUint16(pos + 12, dosTime, true);
      view.setUint16(pos + 14, dosDate, true);
      view.setUint32(pos + 16, c.crc, true);
      view.setUint32(pos + 20, c.dataBytes.length, true);
      view.setUint32(pos + 24, c.dataBytes.length, true);
      view.setUint16(pos + 28, c.nameBytes.length, true);
      view.setUint16(pos + 30, 0, true);
      view.setUint16(pos + 32, 0, true);
      view.setUint16(pos + 34, 0, true);
      view.setUint16(pos + 36, 0, true);
      view.setUint32(pos + 38, 0, true);
      view.setUint32(pos + 42, c.offset, true);
      pos += 46;
      out.set(c.nameBytes, pos);
      pos += c.nameBytes.length;
    }

    // End of Central Directory Record
    view.setUint32(pos, 0x06054b50, true);
    view.setUint16(pos + 4, 0, true);
    view.setUint16(pos + 6, 0, true);
    view.setUint16(pos + 8, entries.length, true);
    view.setUint16(pos + 10, entries.length, true);
    view.setUint32(pos + 12, cdTotal, true);
    view.setUint32(pos + 16, cdStart, true);
    view.setUint16(pos + 20, 0, true);

    return out;
  }

  function escapeXml(str) {
    return String(str == null ? '' : str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&apos;');
  }

  function readImagePixelSize(mimeType, bytes) {
    if (!bytes || bytes.length < 24) return { width: 640, height: 420 };
    if (mimeType === 'image/png' && bytes[0] === 0x89 && bytes[1] === 0x50) {
      var pw = ((bytes[16] << 24) | (bytes[17] << 16) | (bytes[18] << 8) | bytes[19]) >>> 0;
      var ph = ((bytes[20] << 24) | (bytes[21] << 16) | (bytes[22] << 8) | bytes[23]) >>> 0;
      if (pw > 0 && ph > 0) return { width: pw, height: ph };
    }
    if (mimeType === 'image/jpeg' && bytes[0] === 0xff && bytes[1] === 0xd8) {
      var pos = 2;
      while (pos + 9 < bytes.length) {
        if (bytes[pos] !== 0xff) break;
        var marker = bytes[pos + 1];
        var segLen = (bytes[pos + 2] << 8) | bytes[pos + 3];
        if ((marker >= 0xc0 && marker <= 0xc3) && segLen >= 7) {
          var jh = (bytes[pos + 5] << 8) | bytes[pos + 6];
          var jw = (bytes[pos + 7] << 8) | bytes[pos + 8];
          if (jw > 0 && jh > 0) return { width: jw, height: jh };
          break;
        }
        if (segLen < 2) break;
        pos += 2 + segLen;
      }
    }
    return { width: 640, height: 420 };
  }

  function decodeBase64BytesInline(b64) {
    var clean = String(b64 || '').replace(/\s+/g, '');
    if (typeof Buffer !== 'undefined' && typeof atob !== 'function') {
      return new Uint8Array(Buffer.from(clean, 'base64'));
    }
    var bin = atob(clean);
    var out = new Uint8Array(bin.length);
    for (var i = 0; i < bin.length; i += 1) out[i] = bin.charCodeAt(i);
    return out;
  }

  function buildDocxDrawingXml(docPrId, rId, altText, cxEmu, cyEmu, picName) {
    return (
      '<w:r><w:drawing>' +
      '<wp:inline distT="0" distB="0" distL="0" distR="0">' +
      '<wp:extent cx="' + cxEmu + '" cy="' + cyEmu + '"/>' +
      '<wp:docPr id="' + docPrId + '" name="' + escapeXml(picName) + '" descr="' + escapeXml(altText || picName) + '"/>' +
      '<a:graphic xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main">' +
      '<a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/picture">' +
      '<pic:pic xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture">' +
      '<pic:nvPicPr><pic:cNvPr id="' + docPrId + '" name="' + escapeXml(picName) + '"/><pic:cNvPicPr/></pic:nvPicPr>' +
      '<pic:blipFill><a:blip r:embed="' + rId + '"/><a:stretch><a:fillRect/></a:stretch></pic:blipFill>' +
      '<pic:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="' + cxEmu + '" cy="' + cyEmu + '"/></a:xfrm>' +
      '<a:prstGeom prst="rect"><a:avLst/></a:prstGeom></pic:spPr>' +
      '</pic:pic></a:graphicData></a:graphic>' +
      '</wp:inline></w:drawing></w:r>'
    );
  }

  function renderDocxRuns(text, mediaCollector, docImagesMap) {
    var runs = parseInlineRuns(text);
    if (runs.length === 0) return '<w:r><w:t xml:space="preserve"></w:t></w:r>';
    return runs
      .map(function (r) {
        if (r.hardBreak) return '<w:r><w:br/></w:r>';
        if (r.image && mediaCollector) {
          var src = r.src || '';
          var dataUri = src;
          var filename = '';
          if (src.indexOf('wo-img://') === 0 && docImagesMap) {
            var idKey = src.slice('wo-img://'.length);
            if (docImagesMap[idKey] && docImagesMap[idKey].dataUri) {
              dataUri = docImagesMap[idKey].dataUri;
              filename = docImagesMap[idKey].filename || '';
            }
          }
          var m = String(dataUri).match(/^data:image\/(png|jpeg|jpg);base64,([\s\S]+)$/i);
          if (m) {
            var rawExt = m[1].toLowerCase() === 'jpg' ? 'jpeg' : m[1].toLowerCase();
            var bytes = decodeBase64BytesInline(m[2]);
            var dims = readImagePixelSize('image/' + rawExt, bytes);
            var idx = mediaCollector.items.length + 1;
            var rId = 'rId' + (2 + idx);
            var mediaName = 'media/image' + idx + '.' + rawExt;
            mediaCollector.exts[rawExt] = rawExt === 'png' ? 'image/png' : 'image/jpeg';
            mediaCollector.items.push({ rId: rId, path: 'word/' + mediaName, target: mediaName, data: bytes });
            var maxCx = 5300000;
            var cx = Math.min(maxCx, Math.max(1200000, dims.width * 9525));
            var cy = Math.round(cx * (dims.height / Math.max(1, dims.width)));
            return buildDocxDrawingXml(idx, rId, r.alt || filename || 'Image', cx, cy, filename || 'image' + idx + '.' + rawExt);
          }
          var fallbackLabel = r.alt ? '[Image: ' + r.alt + ']' : '[Image]';
          return '<w:r><w:rPr><w:i/></w:rPr><w:t xml:space="preserve">' + escapeXml(fallbackLabel) + '</w:t></w:r>';
        }
        if (r.math) {
          return (
            '<w:r><w:rPr><w:rFonts w:ascii="Cambria Math" w:hAnsi="Cambria Math"/><w:i/></w:rPr>' +
            '<w:t xml:space="preserve">' +
            escapeXml(r.text) +
            '</w:t></w:r>'
          );
        }
        var linkRel = mediaCollector ? docxLinkRel(mediaCollector, r) : '';
        var rPr = '';
        if (r.bold || r.italic || r.strike || r.code || linkRel) {
          rPr += '<w:rPr>';
          if (linkRel) rPr += '<w:rStyle w:val="Hyperlink"/>';
          if (r.bold) rPr += '<w:b/>';
          if (r.italic) rPr += '<w:i/>';
          if (r.strike) rPr += '<w:strike/>';
          if (r.code) {
            rPr += '<w:rFonts w:ascii="Consolas" w:hAnsi="Consolas"/>';
            rPr += '<w:shd w:val="clear" w:color="auto" w:fill="F2EFE9"/>';
          }
          rPr += '</w:rPr>';
        }
        var runXml = '<w:r>' + rPr + '<w:t xml:space="preserve">' + escapeXml(r.link ? stripMarkdownFormatting(r.text) : r.text) + '</w:t></w:r>';
        return linkRel ? '<w:hyperlink r:id="' + linkRel + '" w:history="1">' + runXml + '</w:hyperlink>' : runXml;
      })
      .join('');
  }

  /** A link run's relationship id in the Word file (its address kept for the relationships part), or '' when it isn't a safe link. */
  function docxLinkRel(mediaCollector, r) {
    var href = r.link ? Links.safeHref(r.href) : '';
    if (!href) return '';
    if (!mediaCollector.links) mediaCollector.links = [];
    mediaCollector.links.push(href);
    return 'rIdLink' + mediaCollector.links.length;
  }

  /** The Word relationships for the links collected while writing the body. */
  function docxLinkRels(links) {
    return (links || []).map(function (href, i) {
      return '<Relationship Id="rIdLink' + (i + 1) + '" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/hyperlink" Target="' +
        escapeXml(href) + '" TargetMode="External"/>';
    }).join('');
  }

  /** A list's three levels in Word's numbering, each indented further (slice M2). */
  function docxListLevels(format, texts) {
    return texts.map(function (text, level) {
      return '<w:lvl w:ilvl="' + level + '"><w:start w:val="1"/><w:numFmt w:val="' + format + '"/><w:lvlText w:val="' + text +
        '"/><w:lvlJc w:val="left"/><w:pPr><w:ind w:left="' + (540 + 360 * level) + '" w:hanging="270"/></w:pPr></w:lvl>';
    }).join('');
  }

  /** A code block in Word: one paragraph in the Code style, its lines kept by line breaks. */
  function docxCodeParagraph(text) {
    var lines = String(text).split('\n').map(function (line) {
      return '<w:t xml:space="preserve">' + escapeXml(line) + '</w:t>';
    });
    return '<w:p><w:pPr><w:pStyle w:val="Code"/></w:pPr><w:r>' + lines.join('<w:br/>') + '</w:r></w:p>';
  }

  function exportDocxBytes(doc) {
    var cleanBlocks = resolveCleanBlocks(doc, { keepNotes: true });
    var docImagesMap = (doc && doc.meta && doc.meta.images) || {};
    var mediaCollector = { items: [], exts: {} };
    var footnotes = [];
    function runsFor(text) {
      return Notes.docxRuns(text, function (t) { return renderDocxRuns(t, mediaCollector, docImagesMap); }, footnotes);
    }
    var bodyParagraphs = [];
    var nums = Formats.numbering(cleanBlocks);
    var olNumAt = [];
    var extraOlNums = [];

    for (var i = 0; i < cleanBlocks.length; i += 1) {
      var b = cleanBlocks[i];
      var level = Formats.levelOf(b);

      if (b.type === 'code') {
        bodyParagraphs.push(docxCodeParagraph(b.text));
        continue;
      }

      if (b.type === 'hr') {
        bodyParagraphs.push(
          '<w:p><w:pPr><w:pBdr><w:bottom w:val="single" w:sz="6" w:space="8" w:color="D5CFC5"/></w:pBdr>' +
            '<w:spacing w:before="180" w:after="180"/></w:pPr></w:p>'
        );
        continue;
      }

      if (/^h[1-6]$/.test(b.type)) {
        var styleId = 'Heading' + b.type[1];
        bodyParagraphs.push(
          '<w:p><w:pPr><w:pStyle w:val="' + styleId + '"/></w:pPr>' + runsFor(b.text) + '</w:p>'
        );
        continue;
      }

      if (b.type === 'quote') {
        bodyParagraphs.push(
          '<w:p><w:pPr><w:pStyle w:val="Quote"/></w:pPr>' + runsFor(b.text) + '</w:p>'
        );
        continue;
      }

      if (b.type === 'ul' || b.type === 'ol') {
        // Each numbered list gets its own numbering, from its own start (slice M2)
        if (b.type === 'ol' && (nums[i].first || !olNumAt[level])) {
          extraOlNums.push({ id: 2 + extraOlNums.length, level: level, start: nums[i].n });
          olNumAt[level] = extraOlNums[extraOlNums.length - 1].id;
        }
        var numId = b.type === 'ul' ? 1 : olNumAt[level];
        bodyParagraphs.push(
          '<w:p><w:pPr><w:pStyle w:val="ListParagraph"/><w:numPr><w:ilvl w:val="' + level + '"/><w:numId w:val="' +
            numId +
            '"/></w:numPr></w:pPr>' +
            runsFor(b.text) +
            '</w:p>'
        );
        continue;
      }

      bodyParagraphs.push('<w:p><w:pPr><w:pStyle w:val="Normal"/></w:pPr>' + runsFor(b.text) + '</w:p>');
    }

    if (bodyParagraphs.length === 0) {
      bodyParagraphs.push('<w:p><w:pPr><w:pStyle w:val="Normal"/></w:pPr></w:p>');
    }

    var extraContentTypes = Object.keys(mediaCollector.exts)
      .map(function (ext) {
        return '<Default Extension="' + ext + '" ContentType="' + mediaCollector.exts[ext] + '"/>';
      })
      .join('');

    var contentTypesXml =
      '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
      '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">' +
      '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>' +
      '<Default Extension="xml" ContentType="application/xml"/>' +
      extraContentTypes +
      '<Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>' +
      '<Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/>' +
      '<Override PartName="/word/numbering.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.numbering+xml"/>' +
      (footnotes.length ? Notes.DOCX_PART.contentType : '') +
      '</Types>';

    var rootRelsXml =
      '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
      '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
      '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/>' +
      '</Relationships>';

    var imageRels = mediaCollector.items
      .map(function (mItem) {
        return (
          '<Relationship Id="' +
          mItem.rId +
          '" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="' +
          mItem.target +
          '"/>'
        );
      })
      .join('');

    var docRelsXml =
      '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
      '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
      '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>' +
      '<Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/numbering" Target="numbering.xml"/>' +
      imageRels +
      docxLinkRels(mediaCollector.links) +
      (footnotes.length ? Notes.DOCX_PART.relationship : '') +
      '</Relationships>';

    var stylesXml =
      '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
      '<w:styles xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">' +
      '<w:docDefaults>' +
      '<w:rPrDefault><w:rPr><w:rFonts w:ascii="Georgia" w:hAnsi="Georgia" w:cs="Georgia"/><w:color w:val="1C1B18"/><w:sz w:val="23"/><w:szCs w:val="23"/></w:rPr></w:rPrDefault>' +
      '<w:pPrDefault><w:pPr><w:spacing w:after="180" w:line="336" w:lineRule="auto"/></w:pPr></w:pPrDefault>' +
      '</w:docDefaults>' +
      '<w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/></w:style>' +
      '<w:style w:type="paragraph" w:styleId="Heading1"><w:name w:val="heading 1"/><w:basedOn w:val="Normal"/><w:next w:val="Normal"/>' +
      '<w:pPr><w:keepNext/><w:spacing w:before="280" w:after="160" w:line="276" w:lineRule="auto"/></w:pPr>' +
      '<w:rPr><w:b/><w:sz w:val="44"/><w:szCs w:val="44"/></w:rPr></w:style>' +
      '<w:style w:type="paragraph" w:styleId="Heading2"><w:name w:val="heading 2"/><w:basedOn w:val="Normal"/><w:next w:val="Normal"/>' +
      '<w:pPr><w:keepNext/><w:spacing w:before="240" w:after="120" w:line="288" w:lineRule="auto"/></w:pPr>' +
      '<w:rPr><w:b/><w:sz w:val="32"/><w:szCs w:val="32"/></w:rPr></w:style>' +
      '<w:style w:type="paragraph" w:styleId="Heading3"><w:name w:val="heading 3"/><w:basedOn w:val="Normal"/><w:next w:val="Normal"/>' +
      '<w:pPr><w:keepNext/><w:spacing w:before="200" w:after="100" w:line="300" w:lineRule="auto"/></w:pPr>' +
      '<w:rPr><w:b/><w:sz w:val="26"/><w:szCs w:val="26"/></w:rPr></w:style>' +
      '<w:style w:type="paragraph" w:styleId="Heading4"><w:name w:val="heading 4"/><w:basedOn w:val="Normal"/><w:next w:val="Normal"/>' +
      '<w:pPr><w:keepNext/><w:spacing w:before="180" w:after="80"/></w:pPr><w:rPr><w:b/><w:i/><w:sz w:val="24"/><w:szCs w:val="24"/></w:rPr></w:style>' +
      '<w:style w:type="paragraph" w:styleId="Heading5"><w:name w:val="heading 5"/><w:basedOn w:val="Normal"/><w:next w:val="Normal"/>' +
      '<w:pPr><w:keepNext/><w:spacing w:before="160" w:after="80"/></w:pPr><w:rPr><w:b/><w:sz w:val="23"/><w:szCs w:val="23"/></w:rPr></w:style>' +
      '<w:style w:type="paragraph" w:styleId="Heading6"><w:name w:val="heading 6"/><w:basedOn w:val="Normal"/><w:next w:val="Normal"/>' +
      '<w:pPr><w:keepNext/><w:spacing w:before="160" w:after="80"/></w:pPr><w:rPr><w:i/><w:sz w:val="23"/><w:szCs w:val="23"/></w:rPr></w:style>' +
      '<w:style w:type="paragraph" w:styleId="Quote"><w:name w:val="Quote"/><w:basedOn w:val="Normal"/><w:next w:val="Normal"/>' +
      '<w:pPr><w:pBdr><w:left w:val="single" w:sz="18" w:space="12" w:color="C86D1F"/></w:pBdr><w:ind w:left="720"/><w:spacing w:before="140" w:after="180" w:line="336" w:lineRule="auto"/></w:pPr>' +
      '<w:rPr><w:i/><w:color w:val="4A4741"/></w:rPr></w:style>' +
      '<w:style w:type="paragraph" w:styleId="Code"><w:name w:val="Code"/><w:basedOn w:val="Normal"/><w:next w:val="Normal"/>' +
      '<w:pPr><w:shd w:val="clear" w:color="auto" w:fill="F2EFE9"/><w:spacing w:before="120" w:after="180" w:line="260" w:lineRule="auto"/></w:pPr>' +
      '<w:rPr><w:rFonts w:ascii="Consolas" w:hAnsi="Consolas" w:cs="Consolas"/><w:sz w:val="19"/><w:szCs w:val="19"/></w:rPr></w:style>' +
      '<w:style w:type="paragraph" w:styleId="ListParagraph"><w:name w:val="List Paragraph"/><w:basedOn w:val="Normal"/>' +
      '<w:pPr><w:ind w:left="540" w:hanging="270"/><w:spacing w:after="100" w:line="320" w:lineRule="auto"/></w:pPr></w:style>' +
      '<w:style w:type="character" w:styleId="Hyperlink"><w:name w:val="Hyperlink"/><w:rPr><w:color w:val="1F5F99"/><w:u w:val="single"/></w:rPr></w:style>' +
      '</w:styles>';

    var olNumDefs = (extraOlNums.length > 0 ? extraOlNums : [{ id: 2, level: 0, start: 1 }])
      .map(function (num) {
        return (
          '<w:num w:numId="' +
          num.id +
          '"><w:abstractNumId w:val="1"/><w:lvlOverride w:ilvl="' + num.level + '"><w:startOverride w:val="' + num.start + '"/></w:lvlOverride></w:num>'
        );
      })
      .join('');

    var numberingXml =
      '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
      '<w:numbering xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">' +
      '<w:abstractNum w:abstractNumId="0">' + docxListLevels('bullet', ['\u2022', '\u25e6', '\u25aa']) + '</w:abstractNum>' +
      '<w:abstractNum w:abstractNumId="1">' + docxListLevels('decimal', ['%1.', '%2.', '%3.']) + '</w:abstractNum>' +
      '<w:num w:numId="1"><w:abstractNumId w:val="0"/></w:num>' +
      olNumDefs +
      '</w:numbering>';

    var documentXml =
      '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
      '<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" ' +
      'xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" ' +
      'xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing">' +
      '<w:body>' +
      bodyParagraphs.join('') +
      '<w:sectPr><w:pgSz w:w="12240" w:h="15840"/><w:pgMar w:top="1440" w:right="1440" w:bottom="1440" w:left="1440"/></w:sectPr>' +
      '</w:body></w:document>';

    var zipEntries = [
      { name: '[Content_Types].xml', data: contentTypesXml },
      { name: '_rels/.rels', data: rootRelsXml },
      { name: 'word/_rels/document.xml.rels', data: docRelsXml },
      { name: 'word/styles.xml', data: stylesXml },
      { name: 'word/numbering.xml', data: numberingXml },
      { name: 'word/document.xml', data: documentXml }
    ];
    mediaCollector.items.forEach(function (mItem) {
      zipEntries.push({ name: mItem.path, data: mItem.data });
    });
    if (footnotes.length) zipEntries.push({ name: Notes.DOCX_PART.path, data: Notes.docxFootnotesXml(footnotes) });

    return buildStoredZip(zipEntries);
  }

  /* --------------------------------------------------------------------------
   * LaTeX (.tex) Exporter
   * ------------------------------------------------------------------------*/

  function escapeLatex(text) {
    var str = String(text == null ? '' : text);
    var out = '';
    for (var i = 0; i < str.length; i += 1) {
      var ch = str[i];
      if (ch === '\\') out += '\\textbackslash{}';
      else if (ch === '{') out += '\\{';
      else if (ch === '}') out += '\\}';
      else if (ch === '$') out += '\\$';
      else if (ch === '&') out += '\\&';
      else if (ch === '#') out += '\\#';
      else if (ch === '^') out += '\\textasciicircum{}';
      else if (ch === '_') out += '\\_';
      else if (ch === '%') out += '\\%';
      else if (ch === '~') out += '\\textasciitilde{}';
      else if (ch === '\u2014') out += '---';
      else if (ch === '\u2013') out += '--';
      else out += ch;
    }
    return out;
  }

  /** An image: \\includegraphics when the export's zip holds its file (images maps src to it), else its placeholder. */
  function latexImage(r, images) {
    var file = images && images[r.src];
    if (file) return '\\includegraphics[width=\\linewidth,height=0.75\\textheight,keepaspectratio]{' + file + '}';
    return r.alt ? ('\\emph{[Image: ' + escapeLatex(r.alt) + ']}') : '\\emph{[Image]}';
  }

  function formatLatexRuns(text, images) {
    var runs = parseInlineRuns(text);
    return runs
      .map(function (r) {
        if (r.math) {
          return r.display ? ('\\[' + r.text.trim() + '\\]') : ('$' + r.text + '$');
        }
        if (r.image) return latexImage(r, images);
        if (r.link) return latexLink(r);
        if (r.hardBreak) return '\\\\\n';
        return latexStyled(r, escapeLatex(r.text));
      })
      .join('');
  }

  /** A run's escaped words in its style: code, bold, italic or both, struck through (ulem's \\sout) or not. */
  function latexStyled(r, esc) {
    if (r.strike) return '\\sout{' + latexStyled(Object.assign({}, r, { strike: false }), esc) + '}';
    if (r.code) return '\\texttt{' + esc + '}';
    if (r.bold && r.italic) return '\\textbf{\\emph{' + esc + '}}';
    if (r.bold) return '\\textbf{' + esc + '}';
    if (r.italic) return '\\emph{' + esc + '}';
    return esc;
  }

  /** A link run in LaTeX: \\href to a safe address (its \\, %, # and braces escaped), else its words. */
  function latexLink(r) {
    var words = escapeLatex(stripMarkdownFormatting(r.text));
    if (r.bold) words = '\\textbf{' + words + '}';
    if (r.italic) words = '\\emph{' + words + '}';
    if (r.strike) words = '\\sout{' + words + '}';
    var href = Links.safeHref(r.href);
    if (!href) return words;
    return '\\href{' + href.replace(/([\\%#{}])/g, '\\$1') + '}{' + words + '}';
  }

  var ENUM_COUNTERS = ['enumi', 'enumii', 'enumiii'];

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

  /** Whether any shown words are struck through, so the LaTeX needs ulem. */
  function usesStrike(blocks) {
    return blocks.some(function (b) {
      return b.type !== 'hr' && b.type !== 'code' && parseInlineRuns(b.text).some(function (r) { return Boolean(r.strike); });
    });
  }

  /**
   * The article's LaTeX: side notes as footnotes, margin notes in \\marginpar. opts.images maps an
   * image's src to its file in the export's zip (src/latex-bundle.js); without it, images stay placeholders.
   */
  function exportLatex(doc, opts) {
    var images = (opts && opts.images) || {};
    var cleanBlocks = resolveCleanBlocks(doc, { keepNotes: true });
    var words = function (t) { return formatLatexRuns(t, images); };
    var formatLatexWithNotes = function (t) { return Notes.latex(t, words); };
    var titleText = (doc && doc.title ? doc.title : '').trim();
    var hasLeadingH1 = cleanBlocks.length > 0 && cleanBlocks[0].type === 'h1';
    if (!titleText || titleText === 'Untitled') {
      if (hasLeadingH1) {
        titleText = stripMarkdownFormatting(cleanBlocks[0].text);
      }
    }

    var usesMath = cleanBlocks.some(function (b) {
      return b.type !== 'hr' && b.type !== 'code' && parseInlineRuns(b.text).some(function (r) { return Boolean(r.math); });
    });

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
    if (usesMath) {
      lines.splice(4, 0, '\\usepackage{amsmath,amssymb}');
    }
    if (usesStrike(cleanBlocks)) lines.push('\\usepackage[normalem]{ulem}');
    if (Object.keys(images).length) lines.push('\\usepackage{graphicx}');
    lines.push('');

    if (titleText && titleText !== 'Untitled') {
      lines.push('\\title{' + escapeLatex(titleText) + '}');
      lines.push('\\date{}');
      lines.push('');
    }

    lines.push('\\begin{document}');
    if (titleText && titleText !== 'Untitled') {
      lines.push('\\maketitle');
    }
    lines.push('');

    var i = 0;
    // Skip redundant leading H1 if it exactly matches the \title
    if (
      hasLeadingH1 &&
      titleText &&
      stripMarkdownFormatting(cleanBlocks[0].text).trim() === titleText.trim()
    ) {
      i = 1;
    }

    while (i < cleanBlocks.length) {
      var b = cleanBlocks[i];

      if (b.type === 'ul' || b.type === 'ol') {
        var list = latexList(cleanBlocks, i, formatLatexWithNotes);
        lines = lines.concat(list.lines);
        i = list.next;
        continue;
      }

      if (b.type === 'code') {
        lines = lines.concat(latexCode(b));
        i += 1;
        continue;
      }

      if (b.type === 'hr') {
        lines.push('\\bigskip\\hrule\\bigskip');
        lines.push('');
      } else if (b.type === 'h1') {
        lines.push('\\section*{' + formatLatexWithNotes(b.text) + '}');
        lines.push('');
      } else if (b.type === 'h2') {
        lines.push('\\subsection*{' + formatLatexWithNotes(b.text) + '}');
        lines.push('');
      } else if (b.type === 'h3') {
        lines.push('\\subsubsection*{' + formatLatexWithNotes(b.text) + '}');
        lines.push('');
      } else if (LATEX_MINOR_HEADINGS[b.type]) {
        lines.push(LATEX_MINOR_HEADINGS[b.type] + '{' + formatLatexWithNotes(b.text) + '}');
        lines.push('');
      } else if (b.type === 'quote') {
        lines.push('\\begin{quote}');
        lines.push(formatLatexWithNotes(b.text));
        lines.push('\\end{quote}');
        lines.push('');
      } else {
        lines.push(formatLatexWithNotes(b.text));
        lines.push('');
      }
      i += 1;
    }

    lines.push('\\end{document}');
    return lines.join('\n');
  }

  /* --------------------------------------------------------------------------
   * The Lab: Offline Prose Diagnostics & Deterministic Trim Proposals
   * ------------------------------------------------------------------------*/

  var FILLER_PHRASES = [
    'in order to',
    'due to the fact that',
    'for all intents and purposes',
    'at the end of the day',
    'it is important to note that',
    'needless to say',
    'in the event that',
    'as a matter of fact',
    'at this point in time',
    'in my opinion',
    'to be honest',
    'kind of',
    'sort of',
    'more or less',
    'just',
    'really',
    'very',
    'actually',
    'basically',
    'literally',
    'simply',
    'quite',
    'perhaps',
    'somewhat',
    'totally',
    'definitely',
    'certainly',
    'honestly',
    'clearly',
    'obviously',
    'essentially',
    'virtually',
    'extremely',
    'incredible',
    'rather',
    'generally',
    'practically',
    'seemingly',
    'apparently',
    'currently',
    'probably',
    'possibly',
    'maybe',
    'hopefully',
    'various'
  ];

  var NON_ADVERB_LY = {
    only: true,
    early: true,
    family: true,
    likely: true,
    friendly: true,
    daily: true,
    weekly: true,
    monthly: true,
    yearly: true,
    lively: true,
    lovely: true,
    lonely: true,
    reply: true,
    supply: true,
    apply: true,
    rely: true,
    fly: true,
    july: true,
    ally: true,
    rally: true,
    belly: true,
    jelly: true,
    fully: true,
    holy: true,
    ugly: true,
    silly: true,
    costly: true,
    timely: true,
    elderly: true,
    orderly: true,
    scholarly: true,
    manly: true,
    womanly: true,
    assembly: true,
    monopoly: true
  };

  /**
   * Adverbs a stronger verb can't replace (DR7, issue #21): the frequency adverbs. Only the -ly
   * ones can reach the check; the rest are listed so the rule reads as decided.
   */
  var FREQUENCY_ADVERBS = {
    usually: true, often: true, rarely: true, sometimes: true, always: true, never: true,
    frequently: true, occasionally: true
  };

  /** Whether text[index] starts a sentence: the block's start, or after . ! or ?, past any opening quote or bracket. */
  function opensSentence(text, index) {
    return /(^|[.!?]["'\u201d\u2019)\]]*\s)[\s"'\u201c\u2018([]*$/.test(text.slice(0, index));
  }

  /** Whether an -ly word is an adverb a stronger verb could do the work of. */
  function adverbToFlag(word, text, index) {
    var lower = word.toLowerCase();
    if (NON_ADVERB_LY[lower] || FILLER_PHRASES.indexOf(lower) !== -1) return false;
    return !FREQUENCY_ADVERBS[lower] && !opensSentence(text, index);
  }

  var PASSIVE_RE = /\b(am|is|are|was|were|be|been|being)\s+([a-z]+ed|written|made|built|done|seen|known|given|taken|shown|found|held|kept|left|meant|put|read|run|said|sent|set|spoken|spent|thought|told|understood|won|chosen|driven|eaten|fallen|forgotten|forgiven|frozen|gotten|hidden|ridden|risen|shaken|stolen|sworn|thrown|woken|worn)\b/gi;

  function analyzeLab(doc) {
    var cleanBlocks = resolveCleanBlocks(doc);
    var findings = [];
    var counts = {
      longSentences: 0,
      veryLongSentences: 0,
      filler: 0,
      passive: 0,
      echo: 0,
      adverbs: 0
    };

    var fillerRegexes = FILLER_PHRASES.map(function (phrase) {
      var esc = phrase.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/\s+/g, '\\s+');
      return { phrase: phrase, re: new RegExp('\\b' + esc + '\\b', 'gi') };
    });

    for (var i = 0; i < cleanBlocks.length; i += 1) {
      var b = cleanBlocks[i];
      if (b.type === 'hr') continue;
      var plain = stripMarkdownFormatting(b.text);

      // Long & winding sentences
      var sents = splitSentences(plain);
      for (var s = 0; s < sents.length; s += 1) {
        var wc = countWords(sents[s]);
        if (wc >= 35) {
          counts.veryLongSentences += 1;
          findings.push({
            id: nextId('lab'),
            blockId: b.id,
            kind: 'veryLongSentence',
            severity: 'high',
            match: sents[s],
            wordCount: wc,
            message: 'Very long sentence (' + wc + ' words) — consider splitting or tightening.'
          });
        } else if (wc >= 25) {
          counts.longSentences += 1;
          findings.push({
            id: nextId('lab'),
            blockId: b.id,
            kind: 'longSentence',
            severity: 'warn',
            match: sents[s],
            wordCount: wc,
            message: 'Winding sentence (' + wc + ' words) — check rhythm.'
          });
        }
      }

      // Filler words & phrases, passive voice and repeated words, never inside a quotation
      for (var f = 0; f < fillerRegexes.length; f += 1) {
        Guides.unquotedMatches(fillerRegexes[f].re, plain).forEach(function (hit) {
          counts.filler += 1;
          findings.push({
            id: nextId('lab'),
            blockId: b.id,
            kind: 'filler',
            severity: 'info',
            match: hit.text,
            message: 'Filler / hedge "' + hit.text + '" — test if cutting sharpens it.'
          });
        });
      }

      Guides.unquotedMatches(PASSIVE_RE, plain).forEach(function (hit) {
        counts.passive += 1;
        findings.push({
          id: nextId('lab'),
          blockId: b.id,
          kind: 'passive',
          severity: 'info',
          match: hit.text,
          message: 'Passive construction "' + hit.text + '" — try an active verb.'
        });
      });

      Guides.unquotedMatches(/\b([A-Za-z']+)\s+\1\b/gi, plain).forEach(function (hit) {
        counts.echo += 1;
        findings.push({
          id: nextId('lab'),
          blockId: b.id,
          kind: 'echo',
          severity: 'warn',
          match: hit.text,
          message: 'Repeated word "' + hit.text + '".'
        });
      });

      // Heavy -ly adverbs: not filler (counted already), frequency or sentence-opening ones
      Guides.unquotedMatches(/\b([A-Za-z]{4,}ly)\b/gi, plain).forEach(function (hit) {
        if (!adverbToFlag(hit.groups[1], plain, hit.index)) return;
        counts.adverbs += 1;
        findings.push({
          id: nextId('lab'),
          blockId: b.id,
          kind: 'adverb',
          severity: 'info',
          match: hit.text,
          message: 'Adverb "' + hit.text + '" — check if a stronger verb works.'
        });
      });
    }

    var totalFindings = findings.length;
    return {
      findings: findings,
      counts: counts,
      summary: {
        totalFindings: totalFindings
      }
    };
  }

  var TRIM_REPLACEMENTS = [
    { re: /\bdue to the fact that\b/gi, replacement: 'because', reason: 'Wordy connector' },
    { re: /\bin order to\b/gi, replacement: 'to', reason: 'Wordy infinitive' },
    { re: /\bat this point in time\b/gi, replacement: 'now', reason: 'Wordy time phrase' },
    { re: /\bin the event that\b/gi, replacement: 'if', reason: 'Wordy conditional' },
    { re: /\bfor all intents and purposes\b/gi, replacement: '', reason: 'Cliché padding' },
    { re: /\bat the end of the day\b,?\s*/gi, replacement: '', reason: 'Cliché padding' },
    { re: /\bit is important to note that\b\s*/gi, replacement: '', reason: 'Throat-clearing opener' },
    { re: /\bneedless to say\b,?\s*/gi, replacement: '', reason: 'Throat-clearing opener' },
    { re: /\bas a matter of fact\b,?\s*/gi, replacement: '', reason: 'Throat-clearing opener' },
    { re: /\bto be honest\b,?\s*/gi, replacement: '', reason: 'Throat-clearing opener' },
    { re: /\bin my opinion\b,?\s*/gi, replacement: '', reason: 'Hedging opener' },
    { re: /\b(?:kind of|sort of)\b\s*/gi, replacement: '', reason: 'Vague qualifier' },
    {
      re: /\b(?:just|really|very|actually|basically|literally|simply|quite|somewhat|perhaps|essentially|virtually|definitely|certainly|clearly|obviously)\b\s*/gi,
      replacement: '',
      reason: 'Filler modifier'
    },
    { re: /\s*\([^)]{10,80}\)/g, replacement: '', reason: 'Parenthetical aside' },
    { re: /,\s+which\s+[^,.!?]{8,70}(?=[,.!?])/gi, replacement: '', reason: 'Non-essential clause' }
  ];

  function getTrimSafeProseSegments(text) {
    return parseInlineRuns(text).filter(function (run) {
      return !run.image && !run.math && !run.code;
    }).map(function (run) {
      return run.text || '';
    }).filter(Boolean);
  }

  function proposeOfflineTrims(doc, targetPercent) {
    var pct = Math.max(5, Math.min(80, Number(targetPercent) || 20));
    var stats = computeDocumentStats(doc);
    var targetWordsToCut = Math.max(1, Math.round((stats.activeWords * pct) / 100));
    var candidates = [];

    if (!doc || !Array.isArray(doc.blocks)) return [];

    for (var i = 0; i < doc.blocks.length; i += 1) {
      var b = doc.blocks[i];
      if (b.ghosted || b.type === 'hr' || b.type === 'h1') continue;
      var raw = b.variants[Math.max(0, Math.min(b.activeVariant || 0, b.variants.length - 1))] || '';
      var tokens = parseInlineTokens(raw);

      // Only propose cuts inside plain text tokens so existing alts/ghosts are untouched
      for (var t = 0; t < tokens.length; t += 1) {
        if (tokens[t].kind !== 'text') continue;
        var proseSegments = getTrimSafeProseSegments(tokens[t].value);
        for (var ps = 0; ps < proseSegments.length; ps += 1) {
          var seg = proseSegments[ps];

          for (var r = 0; r < TRIM_REPLACEMENTS.length; r += 1) {
            var rule = TRIM_REPLACEMENTS[r];
            rule.re.lastIndex = 0;
            var m;
            while ((m = rule.re.exec(seg)) !== null) {
              var phrase = m[0];
              var saved = Math.max(1, countWords(phrase) - countWords(rule.replacement));
              if (saved > 0) {
                candidates.push({
                  priority: rule.replacement ? 1 : 2,
                  blockId: b.id,
                  phrase: phrase.trim(),
                  rawMatch: phrase,
                  replacement: rule.replacement,
                  wordsSaved: saved,
                  reason: rule.reason
                });
              }
            }
          }

          // At 30% or 50% trim targets, also propose trimming trailing/low-signal prose sentences.
          if (pct >= 30 && b.type === 'p') {
            var cleanSeg = seg.trim();
            var sents = splitSentences(cleanSeg);
            if (sents.length >= 2) {
              var lastSent = sents[sents.length - 1];
              var sw = countWords(lastSent);
              if (sw >= 5) {
                candidates.push({
                  priority: 3,
                  blockId: b.id,
                  phrase: lastSent,
                  rawMatch: lastSent,
                  replacement: '',
                  wordsSaved: sw,
                  reason: 'Aggressive ' + pct + '% cut candidate'
                });
              }
            }
          }
        }
      }
    }

    // Deduplicate identical blockId+phrase pairs and sort by priority
    var seen = {};
    var unique = [];
    candidates.sort(function (a, b) {
      return a.priority - b.priority;
    });
    for (var c = 0; c < candidates.length; c += 1) {
      var key = candidates[c].blockId + '::' + candidates[c].phrase.toLowerCase();
      if (seen[key]) continue;
      seen[key] = true;
      unique.push(candidates[c]);
    }

    var selected = [];
    var accumulated = 0;
    for (var s = 0; s < unique.length; s += 1) {
      selected.push({
        id: nextId('trim'),
        blockId: unique[s].blockId,
        phrase: unique[s].phrase,
        rawMatch: unique[s].rawMatch,
        replacement: unique[s].replacement,
        wordsSaved: unique[s].wordsSaved,
        reason: unique[s].reason
      });
      accumulated += unique[s].wordsSaved;
      if (accumulated >= targetWordsToCut) break;
    }

    return selected;
  }

  function applyTrimToVariant(rawVariant, proposal) {
    var tokens = parseInlineTokens(rawVariant);
    var applied = false;
    var updated = tokens.map(function (tok) {
      if (applied || tok.kind !== 'text') return tok;
      var idx = tok.value.indexOf(proposal.phrase);
      if (idx === -1) return tok;
      applied = true;
      var nested = trimInPieces(tok.value, proposal);
      if (nested !== null) return { kind: 'text', value: nested };

      var runRegex = createInlineRunRegex();
      var match;
      var enclosing = null;
      while ((match = runRegex.exec(tok.value)) !== null) {
        var mStart = match.index;
        var mEnd = mStart + match[0].length;
        var delim = getInlineRunDelimiter(match[0]);
        var dLen = delim ? delim.length : 0;
        if (dLen > 0 && idx >= mStart + dLen && idx + proposal.phrase.length <= mEnd - dLen) {
          enclosing = { mStart: mStart, mEnd: mEnd, delim: delim, dLen: dLen };
          break;
        }
      }

      if (enclosing) {
        var d = enclosing.delim;
        var beforeCore = tok.value.slice(enclosing.mStart + enclosing.dLen, idx);
        var afterCore = tok.value.slice(idx + proposal.phrase.length, enclosing.mEnd - enclosing.dLen);
        var beforePart = beforeCore ? d + beforeCore + d : '';
        var ghostPart = '{~~' + d + proposal.phrase + d + '~~}';
        var afterPart = afterCore ? d + afterCore + d : '';
        var replTrimmed = proposal.replacement ? proposal.replacement.trim() : '';
        var tailPart = replTrimmed
          ? ' ' + (afterPart ? joinMarkdownSegments(d + replTrimmed + d, afterPart) : d + replTrimmed + d)
          : afterPart;
        return {
          kind: 'text',
          value:
            tok.value.slice(0, enclosing.mStart) +
            beforePart +
            ghostPart +
            tailPart +
            tok.value.slice(enclosing.mEnd)
        };
      }

      var before = tok.value.slice(0, idx);
      var after = tok.value.slice(idx + proposal.phrase.length);
      var replacementPart = proposal.replacement ? proposal.replacement + ' ' : '';
      return {
        kind: 'text',
        value: before + '{~~' + proposal.phrase + '~~}' + (replacementPart ? ' ' + replacementPart.trim() : '') + after
      };
    });
    return { text: serializeInlineTokens(updated), applied: applied };
  }

  function piecesToWrite(pieces) {
    return pieces.map(function (x) {
      return x.atom !== undefined ? { md: x.atom, bold: x.bold, italic: x.italic } : x;
    });
  }

  /**
   * A trim in bold or italic words of a line read the CommonMark way (slice M3): the words before,
   * the phrase ghosted in its own style, then the replacement in that style joined to the words
   * after, each written whole so the ghost can't split a mark. null to trim the old way: the line
   * reads the old flat way, the phrase isn't inside one styled run, or it can't be written.
   */
  function trimInPieces(value, proposal) {
    if (readInline(value).flat) return null;
    var pieces = Emphasis.read(value, INLINE_ATOMS).pieces;
    var k = pieces.findIndex(function (p) { return p.text !== undefined && p.text.indexOf(proposal.phrase) !== -1; });
    var p = pieces[k];
    if (!p || !(p.bold || p.italic)) return null;
    var styled = function (text) { return { text: text, bold: p.bold, italic: p.italic }; };
    var at = p.text.indexOf(proposal.phrase);
    var repl = proposal.replacement ? proposal.replacement.trim() : '';
    var after = [styled(p.text.slice(at + proposal.phrase.length))].concat(piecesToWrite(pieces.slice(k + 1)));
    var parts = [
      Emphasis.write(piecesToWrite(pieces.slice(0, k)).concat([styled(p.text.slice(0, at))]), INLINE_ATOMS),
      Emphasis.write([styled(proposal.phrase)], INLINE_ATOMS),
      Emphasis.write(repl ? [styled(repl)].concat(after) : after, INLINE_ATOMS)
    ];
    if (parts.indexOf(null) !== -1) return null;
    return parts[0] + '{~~' + parts[1] + '~~}' + (repl ? ' ' : '') + parts[2];
  }

  /* --------------------------------------------------------------------------
   * Offline ?? Dictionary (with src/thesaurus.js) + BYOK AI Adapters
   * ------------------------------------------------------------------------*/

  var OFFLINE_ALT_DICT = {
    good: ['sharp', 'solid', 'clear'],
    great: ['remarkable', 'vivid', 'decisive'],
    bad: ['clumsy', 'flat', 'weak'],
    big: ['sweeping', 'substantial', 'weighty'],
    small: ['modest', 'lean', 'compact'],
    fast: ['brisk', 'snappy', 'immediate'],
    slow: ['unhurried', 'deliberate', 'sluggish'],
    important: ['vital', 'essential', 'pivotal'],
    interesting: ['compelling', 'curious', 'telling'],
    thing: ['detail', 'piece', 'element'],
    things: ['details', 'pieces', 'parts'],
    make: ['craft', 'build', 'shape'],
    makes: ['shapes', 'turns', 'keeps'],
    use: ['lean on', 'reach for', 'apply'],
    used: ['relied on', 'chosen', 'applied'],
    help: ['serve', 'steady', 'unlock'],
    show: ['reveal', 'surface', 'prove'],
    shows: ['reveals', 'signals', 'proves'],
    think: ['reckon', 'sense', 'believe'],
    feel: ['sense', 'notice', 'suspect'],
    want: ['aim for', 'crave', 'seek'],
    need: ['require', 'call for', 'depend on'],
    work: ['hold up', 'land', 'click'],
    write: ['draft', 'sketch', 'put down'],
    writing: ['drafting', 'prose', 'shaping words'],
    change: ['shift', 'reshape', 'swap'],
    better: ['cleaner', 'truer', 'sharper'],
    best: ['truest', 'cleanest', 'sharpest'],
    hard: ['stubborn', 'knotty', 'demanding'],
    easy: ['effortless', 'light', 'direct'],
    simple: ['clean', 'plain', 'uncluttered'],
    clear: ['crisp', 'plain', 'unmistakable'],
    right: ['exact', 'fitting', 'true'],
    wrong: ['off-key', 'forced', 'clumsy'],
    start: ['open', 'begin', 'kick off'],
    stop: ['pause', 'drop', 'cut'],
    keep: ['hold onto', 'preserve', 'save'],
    remove: ['strip out', 'cut', 'drop'],
    delete: ['cut', 'sweep away', 'drop'],
    hide: ['tuck away', 'dim', 'set aside'],
    idea: ['notion', 'thread', 'angle'],
    ideas: ['threads', 'hunches', 'angles'],
    tool: ['instrument', 'workbench', 'system'],
    tools: ['instruments', 'utilities', 'systems'],
    feature: ['affordance', 'capability', 'control'],
    features: ['affordances', 'controls', 'places'],
    really: ['genuinely', 'truly', 'plainly'],
    actually: ['in truth', 'quietly', 'honestly'],
    just: ['merely', 'simply', 'only'],
    very: ['remarkably', 'deeply', 'keenly'],
    many: ['dozens of', 'plenty of', 'a handful of'],
    often: ['routinely', 'regularly', 'time and again'],
    always: ['invariably', 'consistently', 'at every turn'],
    never: ['rarely', 'at no point', 'not once'],
    problem: ['snag', 'friction', 'knot'],
    solution: ['answer', 'way through', 'fix'],
    place: ['spot', 'room', 'corner'],
    places: ['spots', 'corners', 'rooms'],
    way: ['path', 'manner', 'habit'],
    process: ['rhythm', 'workflow', 'routine'],
    moment: ['beat', 'breath', 'instant'],
    draft: ['sketch', 'pass', 'cut'],
    version: ['take', 'cut', 'pass'],
    versions: ['takes', 'cuts', 'variations'],
    alternative: ['take', 'option', 'angle'],
    alternatives: ['takes', 'variations', 'options'],
    sentence: ['line', 'clause', 'phrasing'],
    paragraph: ['passage', 'block', 'section'],
    word: ['term', 'phrase', 'note'],
    words: ['phrasing', 'language', 'lines'],
    dim: ['fade', 'quiet', 'ghost'],
    quiet: ['calm', 'muted', 'still'],
    loud: ['blunt', 'heavy', 'insistent'],
    focus: ['attention', 'clarity', 'sightline'],
    try: ['test', 'sample', 'attempt'],
    play: ['experiment', 'tinker', 'explore'],
    settle: ['land', 'lock in', 'arrive'],
    settled: ['chosen', 'locked in', 'final'],
    rough: ['raw', 'unpolished', 'early'],
    polish: ['sharpen', 'tighten', 'refine'],
    cut: ['trim', 'prune', 'pare back'],
    story: ['arc', 'thread', 'narrative'],
    reader: ['audience', 'person on the other side', 'listener'],
    readers: ['audience', 'folks reading', 'subscribers'],
    people: ['folks', 'writers', 'readers'],
    time: ['space', 'stretch', 'afternoon'],
    new: ['fresh', 'untried', 'latest'],
    old: ['earlier', 'stale', 'worn'],
    clutter: ['noise', 'distraction', 'excess'],
    noise: ['static', 'chatter', 'din'],
    unique: ['distinctive', 'singular', 'original'],
    honest: ['candid', 'frank', 'forthright'],
    unusual: ['uncommon', 'unexpected', 'striking'],
    vintage: ['classic', 'timeworn', 'prior'],
    earlier: ['prior', 'previous', 'older'],
    older: ['earlier', 'prior', 'former'],
    previous: ['prior', 'earlier', 'preceding'],
    linear: ['straight-line', 'sequential', 'tidy'],
    beat: ['cadence', 'pulse', 'moment'],
    note: ['tone', 'chord', 'phrase'],
    take: ['angle', 'cut', 'pass'],
    stays: ['lingers', 'holds', 'endures'],
    rings: ['resonates', 'lands', 'echoes'],
    calm: ['quiet', 'unhurried', 'steady'],
    spare: ['extra', 'stray', 'unused'],
    safe: ['secure', 'quiet', 'protected'],
    pocket: ['corner', 'drawer', 'alcove'],
    nearby: ['close at hand', 'within reach', 'beside you'],
    page: ['canvas', 'sheet', 'draft'],
    prose: ['writing', 'copy', 'text'],
    lines: ['sentences', 'phrases', 'passages'],
    line: ['sentence', 'phrase', 'clause'],
    system: ['workbench', 'tool', 'setup'],
    momentum: ['pace', 'rhythm', 'flow'],
    hesitate: ['pause', 'linger', 'waver'],
    winding: ['rambling', 'meandering', 'sprawling'],
    wander: ['drift', 'stray', 'meander'],
    haste: ['a rush', 'hurry', 'speed'],
    strong: ['firm', 'solid', 'decisive'],
    sharp: ['keen', 'crisp', 'pointed'],
    clean: ['trim', 'lean', 'uncluttered'],
    brief: ['short', 'tight', 'spare'],
    short: ['tight', 'terse', 'concise'],
    long: ['wordy', 'sprawling', 'extended'],
    deep: ['thorough', 'quiet', 'settled'],
    true: ['honest', 'exact', 'fitting'],
    open: ['begin', 'unlock', 'start'],
    close: ['finish', 'wrap up', 'seal'],
    move: ['shift', 'push', 'carry'],
    turn: ['shift', 'bend', 'twist'],
    build: ['shape', 'craft', 'frame'],
    find: ['spot', 'uncover', 'catch'],
    give: ['offer', 'lend', 'hand'],
    look: ['glimpse', 'view', 'glance'],
    seem: ['feel', 'sound', 'appear'],
    point: ['claim', 'thread', 'idea'],
    part: ['piece', 'section', 'bit'],
    space: ['room', 'margin', 'stretch'],
    room: ['space', 'margin', 'breathing room'],
    voice: ['tone', 'cadence', 'register'],
    tone: ['register', 'mood', 'edge'],
    style: ['grain', 'manner', 'voice'],
    choice: ['pick', 'option', 'selection'],
    sense: ['feel', 'intuition', 'grasp'],
    thought: ['hunch', 'notion', 'idea'],
    chapter: ['part', 'section', 'act'],
    section: ['part', 'passage', 'beat'],
    opening: ['lead', 'start', 'entry'],
    ending: ['close', 'finish', 'sign-off']
  };

  function matchCase(source, replacement) {
    if (!source) return replacement;
    if (source === source.toUpperCase() && source.length > 1) return replacement.toUpperCase();
    if (source[0] === source[0].toUpperCase() && source[0] !== source[0].toLowerCase()) {
      return replacement.charAt(0).toUpperCase() + replacement.slice(1);
    }
    return replacement;
  }

  function unwrapTrivialAltDecorator(raw) {
    var s = stripMarkdownFormatting(String(raw || '')).trim();
    var prev;
    do {
      prev = s;
      if (s.length >= 4 && s.slice(0, 2) === '<<' && s.slice(-2) === '>>') {
        s = s.slice(2, -2).trim();
      }
      s = s
        .replace(/^(?:["']|\u201c|\u2018)([\s\S]*)(?:["']|\u201d|\u2019)$/, '$1')
        .replace(/^(?:take(?:\s*\([^)]*\))?|alt(?:ernative)?(?:\s*\d*)?|option\s*\d*|suggestion\s*\d*|variant\s*\d*|choice\s*\d*)\s*[:\-\u2013\u2014]\s*/i, '')
        .replace(/\s*(?:\((?:alt(?:ernative)?|option\s*\d*|take\s*\d*|\d+)\)|\[(?:alt(?:ernative)?|option\s*\d*|take\s*\d*|\d+)\]|(?:\u2014|--|-)\s*put more plainly\.?)\s*$/i, '')
        .trim();
    } while (s !== prev);
    return s;
  }

  function normalizeAltComparisonKey(raw) {
    var s = stripMarkdownFormatting(String(raw || '')).trim();
    if (s.length >= 4 && s.slice(0, 2) === '<<' && s.slice(-2) === '>>') {
      s = s.slice(2, -2).trim();
    }
    s = s.replace(/^\s*(?:[-*\u2022\u2726]|\d+[.)])\s*/, '');
    s = s.replace(/^(?:["']|\u201c|\u2018)([\s\S]*)(?:["']|\u201d|\u2019)$/, '$1');
    s = s.replace(/^[.,!?;:'"\u201c\u201d\u2018\u2019()[\]{}<>]+|[.,!?;:'"\u201c\u201d\u2018\u2019()[\]{}<>]+$/g, '');
    return s.replace(/\s+/g, ' ').trim().toLowerCase();
  }

  function isFakeDecoratorTemplate(raw) {
    var s = stripMarkdownFormatting(String(raw || '')).trim();
    if (!s || /^[[\]{}]+$/.test(s)) return true;
    if (/\((?:alt|alternative)\)\s*$/i.test(s)) return true;
    if (/^\[(?:tighter|bolder|quieter)\s+take\]$/i.test(s)) return true;
    if (/^take(?:\s*\([^)]*\))?\s*:/i.test(s)) return true;
    if (/^(?:here\s+are|sure[,!]?\s+here|alternatives?\s*:|suggestions?\s*:|options?\s*:)/i.test(s)) return true;
    return false;
  }

  function isReplicaAlternative(candidate, forbiddenList) {
    if (candidate == null) return true;
    var raw = String(candidate).trim();
    if (!raw || isFakeDecoratorTemplate(raw)) return true;
    var candKey = normalizeAltComparisonKey(raw);
    var unwrappedKey = normalizeAltComparisonKey(unwrapTrivialAltDecorator(raw));
    if (!candKey || !unwrappedKey) return true;
    var list = Array.isArray(forbiddenList) ? forbiddenList : (forbiddenList ? [forbiddenList] : []);
    for (var i = 0; i < list.length; i += 1) {
      var f = list[i];
      if (f == null) continue;
      var fKey = normalizeAltComparisonKey(f);
      var fUnwrappedKey = normalizeAltComparisonKey(unwrapTrivialAltDecorator(f));
      if (fKey && (candKey === fKey || unwrappedKey === fKey)) return true;
      if (fUnwrappedKey && (candKey === fUnwrappedKey || unwrappedKey === fUnwrappedKey)) return true;
    }
    return false;
  }

  function sanitizeAlternativeCandidate(raw, targetText) {
    var str = typeof raw === 'string'
      ? raw
      : (raw && typeof raw === 'object' ? (raw.text || raw.option || raw.alternative || '') : '');
    var s = String(str || '').trim();
    if (!s) return '';
    var targetStr = String(targetText || '').trim();
    if (targetStr.indexOf('<<') === -1 && s.length >= 4 && s.slice(0, 2) === '<<' && s.slice(-2) === '>>') {
      s = s.slice(2, -2).trim();
    }
    if (!/^\s*(?:[-*\u2022\u2726]|\d+[.)])\s+/.test(targetStr)) {
      s = s.replace(/^\s*(?:[-\u2022\u2726]|\d+[.)])\s+|^\s*\*\s+/, '').trim();
    }
    if (!/^["'\u201c\u2018]/.test(targetStr) && !/["'\u201d\u2019]$/.test(targetStr)) {
      if (
        (s.length >= 2 && s[0] === '"' && s[s.length - 1] === '"') ||
        (s.length >= 2 && s[0] === '\u201c' && s[s.length - 1] === '\u201d') ||
        (s.length >= 3 && s[0] === "'" && s[s.length - 1] === "'" && s.slice(1, -1).indexOf("'") === -1)
      ) {
        s = s.slice(1, -1).trim();
      }
    }
    return s;
  }

  function filterDistinctAlternatives(candidates, targetText, existingOptions, maxCount) {
    var forbidden = [];
    if (targetText) forbidden.push(targetText);
    if (Array.isArray(existingOptions)) {
      for (var i = 0; i < existingOptions.length; i += 1) {
        if (existingOptions[i]) forbidden.push(existingOptions[i]);
      }
    }
    var seenKeys = {};
    for (var j = 0; j < forbidden.length; j += 1) {
      var fk = normalizeAltComparisonKey(forbidden[j]);
      var fuk = normalizeAltComparisonKey(unwrapTrivialAltDecorator(forbidden[j]));
      if (fk) seenKeys[fk] = true;
      if (fuk) seenKeys[fuk] = true;
    }
    var limit = typeof maxCount === 'number' && maxCount > 0 ? maxCount : 3;
    var list = Array.isArray(candidates) ? candidates : [];
    var out = [];
    for (var k = 0; k < list.length && out.length < limit; k += 1) {
      var cleaned = sanitizeAlternativeCandidate(list[k], targetText);
      if (!cleaned || isReplicaAlternative(cleaned, forbidden)) continue;
      var key = normalizeAltComparisonKey(cleaned);
      var unwrappedKey = normalizeAltComparisonKey(unwrapTrivialAltDecorator(cleaned));
      if (!key || seenKeys[key] || (unwrappedKey && seenKeys[unwrappedKey])) continue;
      seenKeys[key] = true;
      if (unwrappedKey) seenKeys[unwrappedKey] = true;
      out.push(cleaned);
    }
    return out;
  }

  function lookupOfflineWordSynonyms(lowerWord) {
    if (!lowerWord) return null;
    if (OFFLINE_ALT_DICT[lowerWord]) return OFFLINE_ALT_DICT[lowerWord];

    if (lowerWord.length > 4 && /ies$/.test(lowerWord)) {
      var singularY = lowerWord.slice(0, -3) + 'y';
      if (OFFLINE_ALT_DICT[singularY]) {
        return OFFLINE_ALT_DICT[singularY].map(function (w) {
          if (w.indexOf(' ') !== -1) return w;
          if (/[^aeiou]y$/.test(w)) return w.slice(0, -1) + 'ies';
          if (/(?:s|sh|ch|x|z)$/.test(w)) return w + 'es';
          return w + 's';
        });
      }
    }

    if (lowerWord.length > 3 && /s$/.test(lowerWord) && !/ss$/.test(lowerWord)) {
      var baseEs = /es$/.test(lowerWord) ? lowerWord.slice(0, -2) : '';
      var baseS = lowerWord.slice(0, -1);
      var matchedPluralBase = OFFLINE_ALT_DICT[baseS] ? baseS : (baseEs && OFFLINE_ALT_DICT[baseEs] ? baseEs : '');
      if (matchedPluralBase) {
        return OFFLINE_ALT_DICT[matchedPluralBase].map(function (w) {
          if (w.indexOf(' ') !== -1) return w;
          if (/(?:s|sh|ch|x|z)$/.test(w)) return w + 'es';
          return w + 's';
        });
      }
    }

    if (lowerWord.length > 5 && /ly$/.test(lowerWord)) {
      var adjBase = lowerWord.slice(0, -2);
      if (!OFFLINE_ALT_DICT[adjBase] && OFFLINE_ALT_DICT[adjBase + 'e']) adjBase = adjBase + 'e';
      if (OFFLINE_ALT_DICT[adjBase]) {
        return OFFLINE_ALT_DICT[adjBase]
          .filter(function (w) { return w.indexOf(' ') === -1; })
          .map(function (w) {
            if (/y$/.test(w)) return w.slice(0, -1) + 'ily';
            if (/le$/.test(w)) return w.slice(0, -1) + 'y';
            return w + 'ly';
          });
      }
    }

    if (lowerWord.length > 5 && /ed$/.test(lowerWord)) {
      var edBase = OFFLINE_ALT_DICT[lowerWord.slice(0, -1)]
        ? lowerWord.slice(0, -1)
        : (OFFLINE_ALT_DICT[lowerWord.slice(0, -2)] ? lowerWord.slice(0, -2) : '');
      if (edBase) {
        return OFFLINE_ALT_DICT[edBase]
          .filter(function (w) { return w.indexOf(' ') === -1 && /^[a-z]+$/i.test(w); })
          .map(function (w) {
            return /e$/.test(w) ? w + 'd' : w + 'ed';
          });
      }
    }

    return null;
  }

  function suggestOfflineAlternatives(targetText, contextText, steer, existingOptions) {
    var clean = stripMarkdownFormatting(String(targetText || '').trim());
    if (!clean) {
      return { alternatives: [], source: 'offline' };
    }

    var words = clean.split(/\s+/);
    var lower = clean.toLowerCase().replace(/^[^a-z0-9]+|[^a-z0-9]+$/gi, '');
    var punctTailMatch = clean.match(/([.,!?;:]+)$/);
    var punctTail = punctTailMatch ? punctTailMatch[1] : '';

    // 1. Single word: the hand-written list, then the word's other takes, then Open English
    // WordNet, its part of speech hinted by the word before it (issue #21, U11b; zero replicas)
    if (words.length === 1) {
      var hint = Thesaurus.posHint(lower, contextText);
      var dictHits = Thesaurus.shared().pool(lower, existingOptions, hint, lookupOfflineWordSynonyms);
      if (!dictHits || !dictHits.length) {
        return { alternatives: [], source: 'offline' };
      }
      var alts = dictHits.map(function (w) {
        return matchCase(clean, w) + punctTail;
      });
      return {
        alternatives: filterDistinctAlternatives(alts, clean, existingOptions, 3),
        source: 'offline'
      };
    }

    // 2. Multi-word phrase / sentence tightening variations (strictly genuine edits only)
    var tightened = clean
      .replace(/\b(?:in order to)\b/gi, 'to')
      .replace(/\b(?:due to the fact that)\b/gi, 'because')
      .replace(/\b(?:just|really|very|actually|basically|literally|simply|quite)\b\s*/gi, '')
      .replace(/\s{2,}/g, ' ')
      .trim();

    var swapped = clean.replace(/\b([A-Za-z]+)\b/g, function (w) {
      var hits = lookupOfflineWordSynonyms(w.toLowerCase());
      if (hits && hits.length) {
        return matchCase(w, hits[0]);
      }
      return w;
    });

    var secondaryUsed = false;
    var swappedSecondary = clean.replace(/\b([A-Za-z]+)\b/g, function (w) {
      var hits = lookupOfflineWordSynonyms(w.toLowerCase());
      if (hits && hits.length > 1) {
        if (!secondaryUsed) {
          secondaryUsed = true;
          return matchCase(w, hits[1]);
        }
        return matchCase(w, hits[0]);
      }
      return w;
    });

    var direct = clean
      .replace(/^It is (?:worth noting|important to note) that\s+/i, '')
      .replace(/^There (?:is|are)\s+/i, '')
      .replace(/^(?:Maybe|Perhaps|I think)\s+/i, '');
    if (direct && direct !== clean) {
      direct = direct.charAt(0).toUpperCase() + direct.slice(1);
    }

    var pool = [tightened, direct, swapped, swappedSecondary];
    if (words.length >= 4 && !steer) {
      var half = Math.ceil(words.length * 0.72);
      var shorter = words.slice(0, half).join(' ').replace(/[,;:\s]+$/, '') + (punctTail || '.');
      pool.push(shorter);
    }

    return {
      alternatives: filterDistinctAlternatives(pool, clean, existingOptions, 3),
      source: 'offline'
    };
  }

  /**
   * Echo Radar's "+ Take" chips (issue #21, slice DR11): the hand-written list for the word, then
   * only the first sense of its part of speech in its sentence (contextText marks the word with
   * <<…>>), in the word's case; none when nothing fits. ?? keeps every sense.
   */
  function suggestEchoTakes(word, contextText) {
    var clean = String(word || '').trim();
    var lower = clean.toLowerCase();
    if (!clean) return [];
    var hint = Thesaurus.posHint(lower, contextText);
    var found = (lookupOfflineWordSynonyms(lower) || []).concat(Thesaurus.shared().firstSense(lower, hint));
    var alts = found.map(function (w) { return matchCase(clean, w); });
    return filterDistinctAlternatives(alts, clean, [], 3);
  }

  function parseJsonArrayFromLlm(rawText) {
    var str = String(rawText || '').trim();
    var fence = str.match(/```(?:json)?\s*([\s\S]*?)```/);
    if (fence) str = fence[1].trim();
    try {
      var parsed = JSON.parse(str);
      if (Array.isArray(parsed)) return parsed;
    } catch (_) {
      var arrMatch = str.match(/\[[\s\S]*\]/);
      if (arrMatch) {
        try {
          var sub = JSON.parse(arrMatch[0]);
          if (Array.isArray(sub)) return sub;
        } catch (__) {
          // fall through
        }
      }
    }
    return str
      .split('\n')
      .map(function (line) {
        return line.replace(/^\s*(?:[-*]|\d+[.)])\s*/, '').replace(/^["']|["']$/g, '').trim();
      })
      .filter(function (line) {
        if (!line || /^[[\]{},]+$/.test(line)) return false;
        if (/^(?:here\s+are|sure\b|alternatives?|suggestions?|options?)\b.*:\s*$/i.test(line)) return false;
        return true;
      })
      .slice(0, 10);
  }

  var PROVIDER_MODEL_PRESETS = {
    anthropic: [
      { id: 'claude-sonnet-4-6', label: 'Claude Sonnet 4.6 (Recommended)' },
      { id: 'claude-opus-4-6', label: 'Claude Opus 4.6' },
      { id: 'claude-haiku-4-5', label: 'Claude Haiku 4.5 (Fast)' },
      { id: 'claude-sonnet-4-5', label: 'Claude Sonnet 4.5' },
      { id: 'claude-opus-4-5', label: 'Claude Opus 4.5' }
    ],
    openai: [
      { id: 'gpt-4o-mini', label: 'GPT-4o mini (Recommended)' },
      { id: 'gpt-4o', label: 'GPT-4o' },
      { id: 'gpt-4.1-mini', label: 'GPT-4.1 mini' },
      { id: 'gpt-4.1', label: 'GPT-4.1' }
    ],
    gemini: [
      { id: 'gemini-2.5-flash', label: 'Gemini 2.5 Flash (Recommended)' },
      { id: 'gemini-2.5-pro', label: 'Gemini 2.5 Pro' }
    ],
    ollama: [
      { id: 'llama3.2', label: 'Llama 3.2' },
      { id: 'llama3.1', label: 'Llama 3.1' },
      { id: 'mistral', label: 'Mistral' }
    ]
  };

  var ANTHROPIC_STATIC_FALLBACKS = {
    opus: ['claude-opus-4-5', 'claude-opus-4-1-20250805', 'claude-opus-4-20250514'],
    sonnet: ['claude-sonnet-4-5', 'claude-sonnet-4-20250514'],
    haiku: ['claude-3-5-haiku-20241022']
  };

  var MODEL_RECOVERY_CACHE = {};

  function normalizeModelAlias(provider, rawModel) {
    var raw = String(rawModel == null ? '' : rawModel).trim();
    var lower = raw.toLowerCase().replace(/[\s_]+/g, '-');

    if (provider === 'anthropic') {
      if (!raw || lower === 'default' || lower === 'sonnet' || lower === 'claude-sonnet' || lower === 'sonnet-4') {
        return 'claude-sonnet-4-6';
      }
      if (lower === 'opus' || lower === 'claude-opus' || lower === 'opus-4') {
        return 'claude-opus-4-6';
      }
      if (lower === 'haiku' || lower === 'claude-haiku' || lower === 'haiku-4') {
        return 'claude-haiku-4-5';
      }
      return raw;
    }

    if (provider === 'openai') {
      if (!raw || lower === 'default' || lower === 'mini' || lower === '4o-mini') {
        return 'gpt-4o-mini';
      }
      if (lower === '4o' || lower === 'gpt4o') {
        return 'gpt-4o';
      }
      return raw;
    }

    if (provider === 'gemini') {
      if (!raw || lower === 'default' || lower === 'flash') {
        return 'gemini-2.5-flash';
      }
      if (lower === 'pro') {
        return 'gemini-2.5-pro';
      }
      return raw;
    }

    if (provider === 'ollama') {
      if (!raw || lower === 'default') {
        return 'llama3.2';
      }
      return raw;
    }

    return raw;
  }

  async function fetchProviderModels(cfg, transportFn) {
    var p = cfg || {};
    var provider = p.provider || 'none';
    var apiKey = p.apiKey || '';
    var baseUrl = p.baseUrl || 'http://localhost:11434';
    var transport = transportFn || defaultTransport;

    var url = '';
    var options = { method: 'GET', headers: {} };

    if (provider === 'anthropic') {
      url = 'https://api.anthropic.com/v1/models';
      options.headers = {
        'x-api-key': apiKey,
        'anthropic-version': '2023-06-01',
        'anthropic-dangerous-direct-browser-access': 'true'
      };
    } else if (provider === 'openai') {
      url = 'https://api.openai.com/v1/models';
      options.headers = { authorization: 'Bearer ' + apiKey };
    } else if (provider === 'gemini') {
      url =
        'https://generativelanguage.googleapis.com/v1beta/models?key=' +
        encodeURIComponent(apiKey);
    } else if (provider === 'azure') {
      return fetchAzureDeployments(p, transport);
    } else if (provider === 'ollama') {
      url = baseUrl.replace(/\/+$/, '') + '/api/tags';
    } else {
      return [];
    }

    var res = await transport(url, options);
    if (!res || !res.ok) {
      throw new Error(
        'Could not load models (' + (res ? res.status : 'network') + ')' +
          (res && res.text ? ': ' + res.text.slice(0, 140) : '')
      );
    }

    var json = JSON.parse(res.text);

    if (provider === 'anthropic') {
      var anthData = Array.isArray(json.data) ? json.data : [];
      return anthData.map(function (m) {
        return {
          id: m.id,
          label: m.display_name ? m.display_name + ' (' + m.id + ')' : m.id
        };
      });
    }

    if (provider === 'openai') {
      var oaData = Array.isArray(json.data) ? json.data : [];
      return oaData
        .filter(function (m) {
          return (
            m &&
            typeof m.id === 'string' &&
            /^(gpt-|o1|o3|o4|chatgpt-)/i.test(m.id) &&
            !/(tts|whisper|dall-e|embedding|moderation|realtime|audio|transcribe)/i.test(m.id)
          );
        })
        .sort(function (a, b) {
          return a.id.localeCompare(b.id);
        })
        .map(function (m) {
          return { id: m.id, label: m.id };
        });
    }

    if (provider === 'gemini') {
      var gemModels = Array.isArray(json.models) ? json.models : [];
      return gemModels
        .filter(function (m) {
          return (
            m &&
            Array.isArray(m.supportedGenerationMethods) &&
            m.supportedGenerationMethods.indexOf('generateContent') !== -1
          );
        })
        .map(function (m) {
          var cleanId = String(m.name || '').replace(/^models\//, '');
          return {
            id: cleanId,
            label: m.displayName ? m.displayName + ' (' + cleanId + ')' : cleanId
          };
        });
    }

    if (provider === 'ollama') {
      var tags = Array.isArray(json.models) ? json.models : [];
      return tags.map(function (m) {
        return { id: m.name, label: m.name };
      });
    }

    return [];
  }

  /**
   * Azure OpenAI's deployments (W15), for Load models: listed where the resource's API version
   * still offers the list; otherwise the writer types the deployment's name, and the error says so.
   */
  async function fetchAzureDeployments(p, transport) {
    var url = Azure.modelsUrl(p.azure);
    var res = await transport(url, { method: 'GET', headers: Azure.headers(p.apiKey || '') });
    if (!res || !res.ok) {
      throw new Error(
        'Azure didn’t list your deployments (' + (res ? res.status : 'network') + '). Type your deployment’s name instead.'
      );
    }
    return Azure.deployments(JSON.parse(res.text));
  }

  /*
   * Reading a provider's reply (WH12b). A current Claude model may send `thinking` blocks before
   * its text, and a Gemini model may send thought parts: the answer is the first text block or part
   * that isn't thinking. A reply that stopped at its token limit is cut off: its text is unfinished.
   */
  function isClaudeText(block) {
    return typeof block.text === 'string' && (!block.type || block.type === 'text');
  }

  function isGeminiAnswer(part) {
    return typeof part.text === 'string' && !part.thought;
  }

  function firstText(blocks, isAnswer) {
    var hit = (Array.isArray(blocks) ? blocks : []).filter(function (b) { return b && isAnswer(b); })[0];
    return hit ? hit.text : '';
  }

  function firstChoice(json) {
    return json && Array.isArray(json.choices) ? json.choices[0] : null;
  }

  function firstCandidate(json) {
    return json && Array.isArray(json.candidates) ? json.candidates[0] : null;
  }

  /** OpenAI's chat completion, as OpenAI and Azure OpenAI both take it: the URL and key header differ. */
  function openAiChatCall(url, keyHeaders, model, systemPrompt, userPrompt) {
    return {
      resolvedModel: model,
      url: url,
      options: {
        method: 'POST',
        headers: Object.assign({ 'content-type': 'application/json' }, keyHeaders),
        body: JSON.stringify({
          model: model,
          temperature: 0.7,
          messages: [
            { role: 'system', content: systemPrompt },
            { role: 'user', content: userPrompt }
          ]
        })
      },
      extractText: function (json) {
        var choice = firstChoice(json);
        return choice && choice.message ? choice.message.content : '';
      },
      cutOff: function (json) {
        var choice = firstChoice(json);
        return Boolean(choice) && choice.finish_reason === 'length';
      }
    };
  }

  function buildProviderHttpCall(cfg, systemPrompt, userPrompt) {
    var provider = (cfg && cfg.provider) || 'none';
    var apiKey = (cfg && cfg.apiKey) || '';
    var model = normalizeModelAlias(provider, (cfg && cfg.model) || '');
    var baseUrl = (cfg && cfg.baseUrl) || '';

    if (provider === 'anthropic') {
      return {
        resolvedModel: model,
        url: 'https://api.anthropic.com/v1/messages',
        options: {
          method: 'POST',
          headers: {
            'content-type': 'application/json',
            'x-api-key': apiKey,
            'anthropic-version': '2023-06-01',
            'anthropic-dangerous-direct-browser-access': 'true'
          },
          body: JSON.stringify({
            model: model,
            max_tokens: (cfg && cfg.maxTokens) || 512,
            system: systemPrompt,
            messages: [{ role: 'user', content: userPrompt }]
          })
        },
        extractText: function (json) {
          return firstText(json && json.content, isClaudeText);
        },
        cutOff: function (json) {
          return Boolean(json) && json.stop_reason === 'max_tokens';
        }
      };
    }

    if (provider === 'openai') {
      return openAiChatCall('https://api.openai.com/v1/chat/completions', { authorization: 'Bearer ' + apiKey }, model, systemPrompt, userPrompt);
    }

    if (provider === 'azure') {
      // OpenAI's request and reply at the writer's own resource (W15): the model is the deployment.
      var url = Azure.chatUrl(cfg.azure, model);
      return openAiChatCall(url, Azure.headers(apiKey), Azure.deployment(model), systemPrompt, userPrompt);
    }

    if (provider === 'gemini') {
      return {
        resolvedModel: model,
        url:
          'https://generativelanguage.googleapis.com/v1beta/models/' +
          encodeURIComponent(model) +
          ':generateContent?key=' +
          encodeURIComponent(apiKey),
        options: {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({
            systemInstruction: { parts: [{ text: systemPrompt }] },
            contents: [{ role: 'user', parts: [{ text: userPrompt }] }]
          })
        },
        extractText: function (json) {
          var cand = firstCandidate(json);
          return firstText(cand && cand.content && cand.content.parts, isGeminiAnswer);
        },
        cutOff: function (json) {
          var cand = firstCandidate(json);
          return Boolean(cand) && cand.finishReason === 'MAX_TOKENS';
        }
      };
    }

    if (provider === 'ollama') {
      var endpoint = (baseUrl || 'http://localhost:11434').replace(/\/+$/, '') + '/api/chat';
      return {
        resolvedModel: model,
        url: endpoint,
        options: {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({
            model: model,
            stream: false,
            messages: [
              { role: 'system', content: systemPrompt },
              { role: 'user', content: userPrompt }
            ]
          })
        },
        extractText: function (json) {
          return json && json.message ? json.message.content : '';
        },
        cutOff: function (json) {
          return Boolean(json) && json.done_reason === 'length';
        }
      };
    }

    return null;
  }

  function pickRecoveredModelCandidates(provider, requestedModel, attemptedModel, liveModels) {
    var hint = String(requestedModel || attemptedModel || '').toLowerCase();
    var candidates = [];
    var keyword = '';

    if (provider === 'anthropic') {
      if (hint.indexOf('opus') !== -1) keyword = 'opus';
      else if (hint.indexOf('haiku') !== -1) keyword = 'haiku';
      else if (hint.indexOf('sonnet') !== -1) keyword = 'sonnet';
    } else if (provider === 'gemini') {
      if (hint.indexOf('pro') !== -1) keyword = 'pro';
      else if (hint.indexOf('flash') !== -1) keyword = 'flash';
    } else if (provider === 'openai') {
      if (hint.indexOf('mini') !== -1) keyword = 'mini';
      else if (hint.indexOf('4o') !== -1) keyword = '4o';
    }

    if (Array.isArray(liveModels) && liveModels.length > 0) {
      var matched = null;
      if (keyword) {
        matched = liveModels.find(function (m) {
          return m.id !== attemptedModel && m.id.toLowerCase().indexOf(keyword) !== -1;
        });
      }
      if (!matched && hint) {
        matched = liveModels.find(function (m) {
          return m.id !== attemptedModel && m.id.toLowerCase().indexOf(hint) !== -1;
        });
      }
      if (!matched) {
        matched = liveModels.find(function (m) {
          return m.id !== attemptedModel;
        });
      }
      if (matched) candidates.push(matched.id);
    }

    if (provider === 'anthropic' && (!liveModels || liveModels.length === 0)) {
      var staticList = ANTHROPIC_STATIC_FALLBACKS[keyword] || [];
      staticList.forEach(function (id) {
        if (id !== attemptedModel && candidates.indexOf(id) === -1) candidates.push(id);
      });
    }

    return candidates;
  }

  /** A provider's reply as the callers read it: its JSON, its text, the model, whether it was cut off. */
  function readReply(spec, text) {
    var json = JSON.parse(text);
    return {
      parsedJson: json,
      contentText: spec.extractText(json),
      usedModel: spec.resolvedModel,
      cutOff: spec.cutOff(json)
    };
  }

  async function executeProviderCall(params, systemPrompt, userPrompt, transportFn) {
    var p = params || {};
    var provider = p.provider || 'none';
    var keySuffix = p.apiKey ? String(p.apiKey).slice(-6) : '';
    var rawRequested = String(p.model || '').trim();
    var cacheKey = provider + '::' + keySuffix + '::' + rawRequested.toLowerCase();

    var initialModel = MODEL_RECOVERY_CACHE[cacheKey] || normalizeModelAlias(provider, rawRequested);
    var reqSpec = buildProviderHttpCall(Object.assign({}, p, { model: initialModel }), systemPrompt, userPrompt);
    if (!reqSpec) return null;

    var transport = transportFn || defaultTransport;
    var res = await transport(reqSpec.url, reqSpec.options);

    if (res && res.ok) return readReply(reqSpec, res.text);

    // A deployment Azure can't find isn't swapped for another of the writer's: they chose it (W15).
    if (res && res.status === 404 && provider !== 'azure') {
      var liveModels = [];
      try {
        liveModels = await fetchProviderModels(p, transport);
      } catch (_) {
        liveModels = [];
      }

      var candidates = pickRecoveredModelCandidates(provider, rawRequested, reqSpec.resolvedModel, liveModels);
      for (var c = 0; c < candidates.length; c += 1) {
        var retrySpec = buildProviderHttpCall(
          Object.assign({}, p, { model: candidates[c] }),
          systemPrompt,
          userPrompt
        );
        var retryRes = await transport(retrySpec.url, retrySpec.options);
        if (retryRes && retryRes.ok) {
          MODEL_RECOVERY_CACHE[cacheKey] = retrySpec.resolvedModel;
          return readReply(retrySpec, retryRes.text);
        }
      }

      throw new Error(
        'Model "' +
          reqSpec.resolvedModel +
          '" was not found for ' +
          provider +
          '. Click "Load models" in Settings to pick an available model.'
      );
    }

    throw new Error(
      'AI provider error (' +
        (res ? res.status : 'network') +
        '): ' +
        (res && res.text ? res.text.slice(0, 180) : 'No response')
    );
  }

  async function defaultTransport(url, options) {
    if (
      typeof window !== 'undefined' &&
      window.electronAPI &&
      typeof window.electronAPI.aiRequest === 'function'
    ) {
      return window.electronAPI.aiRequest(url, options);
    }
    var res = await fetch(url, options);
    var text = await res.text();
    return { ok: res.ok, status: res.status, text: text };
  }

  function inferAlternativeLevel(targetText, mode) {
    if (mode === 'block') return 'paragraph';
    var clean = stripMarkdownFormatting(String(targetText || '').trim());
    var words = countWords(clean);
    if (words <= 1) return 'word';
    if (words > 6 || /[.!?]["')\]]*$/.test(clean)) return 'sentence';
    return 'phrase';
  }

  function markInlineTokenContextText(tokens, tokenIndex, cleanTarget) {
    if (!Array.isArray(tokens)) return '';
    var beforeOut = '';
    var afterOut = '';
    for (var i = 0; i < tokens.length; i += 1) {
      var tok = tokens[i];
      if (!tok || tok.kind === 'ghost') continue;
      if (i === tokenIndex) continue;
      var seg = '';
      if (tok.kind === 'text') {
        seg = tok.value || '';
      } else if (tok.kind === 'alt') {
        var idx = Math.max(0, Math.min(tok.active || 0, (tok.options || []).length - 1));
        seg = tok.options && tok.options[idx] != null ? tok.options[idx] : '';
      }
      if (i < tokenIndex) beforeOut = joinMarkdownSegments(beforeOut, seg);
      else afterOut = joinMarkdownSegments(afterOut, seg);
    }
    var marker = '<<' + String(cleanTarget || '').trim() + '>>';
    var combined = joinMarkdownSegments(stripMarkdownFormatting(beforeOut), marker);
    combined = joinMarkdownSegments(combined, stripMarkdownFormatting(afterOut));
    return combined
      .replace(/[ \t]{2,}/g, ' ')
      .replace(/\s+([,.;:!?])/g, '$1')
      .trim();
  }

  function buildAlternativeContext(doc, opts) {
    var o = opts || {};
    // Privacy invariant: strictly build from active non-ghosted prose blocks, never Overflow or ghosted spans/blocks
    var cleanBlocks = resolveCleanBlocks({
      title: doc && doc.title ? doc.title : '',
      blocks: doc && Array.isArray(doc.blocks) ? doc.blocks : [],
      overflow: []
    }).filter(function (b) {
      return b.type !== 'hr';
    });

    var cleanTarget = stripMarkdownFormatting(String(o.targetText || '').trim());
    var targetIdx = -1;
    for (var i = 0; i < cleanBlocks.length; i += 1) {
      if (o.blockId && cleanBlocks[i].id === o.blockId) {
        targetIdx = i;
        break;
      }
    }

    var markedTargetBlock = '';
    if (o.mode === 'inline' && Array.isArray(o.tokens) && typeof o.tokenIndex === 'number' && o.tokenIndex >= 0) {
      markedTargetBlock = markInlineTokenContextText(o.tokens, o.tokenIndex, cleanTarget);
    } else if (targetIdx !== -1) {
      var baseText = stripMarkdownFormatting(cleanBlocks[targetIdx].text);
      if (o.mode === 'inline' && cleanTarget && baseText.indexOf(cleanTarget) !== -1) {
        var pos = baseText.indexOf(cleanTarget);
        markedTargetBlock =
          baseText.slice(0, pos) + '<<' + cleanTarget + '>>' + baseText.slice(pos + cleanTarget.length);
      } else {
        markedTargetBlock = '<<' + baseText + '>>';
      }
    } else if (cleanTarget) {
      markedTargetBlock = '<<' + cleanTarget + '>>';
    }

    if (targetIdx === -1) {
      return markedTargetBlock;
    }

    var start = Math.max(0, targetIdx - 2);
    var end = Math.min(cleanBlocks.length - 1, targetIdx + 2);
    var parts = [];
    for (var j = start; j <= end; j += 1) {
      if (j === targetIdx) {
        parts.push(markedTargetBlock);
      } else {
        parts.push(stripMarkdownFormatting(cleanBlocks[j].text));
      }
    }

    var titleClean = doc && doc.title ? stripMarkdownFormatting(String(doc.title).trim()) : '';
    if (titleClean) {
      var firstClean = cleanBlocks[start] ? stripMarkdownFormatting(cleanBlocks[start].text).trim() : '';
      if (titleClean !== firstClean && parts[0] !== '<<' + titleClean + '>>') {
        parts.unshift('Title: ' + titleClean);
      }
    }

    var joined = parts.filter(Boolean).join('\n\n');
    if (joined.length <= 1400) return joined;

    var markPos = joined.indexOf('<<');
    if (markPos === -1) return joined.slice(0, 1400);
    var sliceStart = Math.max(0, markPos - 550);
    var sliceEnd = Math.min(joined.length, sliceStart + 1400);
    if (sliceEnd === joined.length) sliceStart = Math.max(0, sliceEnd - 1400);
    return joined.slice(sliceStart, sliceEnd).trim();
  }

  async function requestAiAlternatives(params, transportFn) {
    var p = params || {};
    if (!p.provider || p.provider === 'none' || (!p.apiKey && p.provider !== 'ollama')) {
      return suggestOfflineAlternatives(p.targetText, p.surroundingText, p.steer, p.existingOptions);
    }

    var lvl = p.level || inferAlternativeLevel(p.targetText, 'inline');
    var cleanTarget = stripMarkdownFormatting(String(p.targetText || '').trim());
    var avoidSeen = {};
    var avoidList = [];
    function pushAvoid(val) {
      var c = stripMarkdownFormatting(String(val || '').trim());
      var key = normalizeAltComparisonKey(c);
      if (c && key && !avoidSeen[key]) {
        avoidSeen[key] = true;
        avoidList.push(c);
      }
    }
    pushAvoid(cleanTarget);
    if (Array.isArray(p.existingOptions)) {
      for (var i = 0; i < p.existingOptions.length; i += 1) {
        pushAvoid(p.existingOptions[i]);
      }
    }

    var levelGuidance =
      lvl === 'word'
        ? 'Provide drop-in replacement words (or tight 1-2 word equivalents) that fit the grammar, tense, part of speech, and tone at the <<...>> position.'
        : (lvl === 'sentence'
          ? 'Provide alternative sentence rephrasings that carry distinct rhythm or framing while fitting the surrounding paragraphs.'
          : (lvl === 'paragraph'
            ? 'Provide distinct paragraph-level rewrites that vary cadence, opening, or structure while advancing the same section.'
            : 'Provide tight, natural phrase replacements that drop cleanly into the <<...>> slot.'));

    var systemPrompt =
      'You are an editorial assistant inside Write_On. ' +
      'Study the surrounding prose and section context carefully (where <<...>> marks the target inside its sentence and neighboring paragraphs). ' +
      levelGuidance + ' ' +
      'Every suggestion MUST be genuinely different from the current text and every existing option listed. ' +
      'NEVER repeat or echo the current word/phrase (even with changed capitalization, punctuation, quotes, or wrapper labels such as "(alt)" or "Take:"), and never include duplicates. ' +
      'Return ONLY a JSON array of 3 distinct strings matching how they should read in place.';

    var surrounding = String(p.surroundingText || '').trim() || cleanTarget;
    var userPrompt =
      'Level: ' + lvl +
      (p.blockType ? '\nBlock type: ' + p.blockType : '') +
      '\nCurrent target to replace: "' + cleanTarget + '"' +
      (avoidList.length > 1
        ? '\nExisting options already in stack (do NOT repeat any of these): ' + JSON.stringify(avoidList)
        : '\nDo NOT repeat "' + cleanTarget + '" or trivial variations of it.') +
      '\nSurrounding active document context (with <<...>> marking target position):\n"""\n' +
      surrounding +
      '\n"""' +
      (p.steer ? '\nAuthor direction: ' + p.steer : '') +
      '\nReturn ONLY a JSON array of 3 genuinely different replacement strings.';

    var execRes = await executeProviderCall(p, systemPrompt, userPrompt, transportFn);
    if (!execRes) {
      return suggestOfflineAlternatives(p.targetText, p.surroundingText, p.steer, p.existingOptions);
    }

    var items = filterDistinctAlternatives(
      parseJsonArrayFromLlm(execRes.contentText),
      p.targetText,
      p.existingOptions,
      3
    );

    return { alternatives: items, source: p.provider, model: execRes.usedModel };
  }

  /**
   * The provider's text for a system and a user prompt, for callers that build and read their own
   * (the starter's "Ask AI for three more", K6b). With no provider or key, nothing is sent: ''.
   */
  async function requestAiText(params, systemPrompt, userPrompt, transportFn) {
    return (await requestAiReply(params, systemPrompt, userPrompt, transportFn)).text;
  }

  /**
   * The provider's reply as { text, cutOff } (WH12b): `cutOff` when it stopped at its token limit,
   * so its text is unfinished. With no provider or key, nothing is sent: { text: '', cutOff: false }.
   */
  async function requestAiReply(params, systemPrompt, userPrompt, transportFn) {
    var p = params || {};
    var none = { text: '', cutOff: false };
    if (!p.provider || p.provider === 'none' || (!p.apiKey && p.provider !== 'ollama')) return none;
    var execRes = await executeProviderCall(p, systemPrompt, userPrompt, transportFn);
    return execRes ? { text: String(execRes.contentText || ''), cutOff: execRes.cutOff } : none;
  }

  async function requestAiTrims(params, transportFn) {
    var p = params || {};
    // Privacy invariant: strictly build from active resolved blocks, never overflow or ghosted blocks
    var activeDoc = { blocks: Array.isArray(p.blocks) ? p.blocks : [], overflow: [] };
    var cleanBlocks = resolveCleanBlocks(activeDoc);

    if (!p.provider || p.provider === 'none' || (!p.apiKey && p.provider !== 'ollama')) {
      return { proposals: proposeOfflineTrims(activeDoc, p.targetPercent), source: 'offline' };
    }

    var systemPrompt =
      'You are an editor inside Write_On Lab. Identify specific substrings in the active prose to trim or tighten by roughly ' +
      (p.targetPercent || 20) +
      '%. Return ONLY a JSON array of objects: [{"blockId":"...","phrase":"exact substring","replacement":"","reason":"short reason"}].';

    var numbered = cleanBlocks
      .filter(function (b) {
        return b.type !== 'hr';
      })
      .map(function (b) {
        return '[' + b.id + '] ' + b.text;
      })
      .join('\n\n');

    var execRes = await executeProviderCall(p, systemPrompt, 'Active blocks:\n\n' + numbered, transportFn);
    var rawItems = parseJsonArrayFromLlm(execRes.contentText);
    var proposals = [];
    for (var i = 0; i < rawItems.length; i += 1) {
      var item = rawItems[i];
      if (!item || typeof item !== 'object' || !item.phrase || !item.blockId) continue;
      var saved = Math.max(1, countWords(item.phrase) - countWords(item.replacement || ''));
      proposals.push({
        id: nextId('trim'),
        blockId: String(item.blockId),
        phrase: String(item.phrase),
        rawMatch: String(item.phrase),
        replacement: item.replacement ? String(item.replacement) : '',
        wordsSaved: saved,
        reason: item.reason ? String(item.reason) : 'AI tighten'
      });
    }

    return { proposals: proposals, source: p.provider, model: execRes.usedModel };
  }

  /* --------------------------------------------------------------------------
   * Preloaded Welcome Document
   * ------------------------------------------------------------------------*/

  function createWelcomeDocument() {
    var md = [
      '# Settling Into the Right Words',
      '',
      'Most writing software treats a draft like code: you overwrite a line, save a copy, and hope the {older || >earlier || previous} version is buried somewhere in undo history. Writing rarely feels {like that || >so linear || that tidy}.',
      '',
      'Usually you hesitate over a single {word || >turn of phrase || beat}, test two openings side by side, or dim a sentence until you know whether the piece truly needs it.',
      '',
      ':::alt',
      'In Edits, click a dotted phrase above—or press Alt+[ and Alt+]—to hear how each take lands inside the sentence without leaving your place.',
      '---',
      'Press Alt+[ or Alt+] on any underlined phrase to swap options right inside the rhythm of the page, then hit Ctrl+Enter when one finally settles.',
      ':::',
      '',
      '## Places to Think Without Clutter',
      '',
      'Write_On separates the page into calm places. Keep active prose up front, {~~fade doubtful lines into the background with Ghosting instead of deleting them outright,~~} and sweep spare paragraphs into **Overflow** whenever they deserve a safe pocket nearby.',
      '',
      'In order to actually keep your momentum going, it is important to note that you should really open **The Lab** to inspect winding sentences that wander past twenty-five or thirty-five words with extra filler words and passive phrasing that was written in haste.',
      '',
      '<!-- overflow -->',
      '',
      'Spare opening: What if editing felt more like laying cards on a wooden desk than committing files to a repository?',
      '',
      '<!-- card -->',
      '',
      'Note to self: Try reading the middle paragraph aloud once before exporting clean Markdown, Microsoft Word (.docx), or LaTeX (.tex).'
    ].join('\n');

    return parseWorkingMarkdown(md, { title: 'Settling Into the Right Words' });
  }

  var WriteOnCore = {
    nextId: nextId,
    clone: clone,
    createBlock: createBlock,
    createDocument: createDocument,
    createWelcomeDocument: createWelcomeDocument,
    parseInlineTokens: parseInlineTokens,
    joinMarkdownSegments: joinMarkdownSegments,
    mergeAdjacentTextTokens: mergeAdjacentTextTokens,
    serializeInlineTokens: serializeInlineTokens,
    resolveInlineClean: resolveInlineClean,
    parseInlineRuns: parseInlineRuns,
    createInlineRunRegex: createInlineRunRegex,
    INLINE_ATOMS: INLINE_ATOMS,
    readsFlat: function (text) { return readInline(String(text == null ? '' : text)).flat; },
    stripMarkdownFormatting: stripMarkdownFormatting,
    stripBlockPrefix: stripBlockPrefix,
    formatBlockWithPrefix: formatBlockWithPrefix,
    parseWorkingMarkdown: parseWorkingMarkdown,
    serializeWorkingMarkdown: serializeWorkingMarkdown,
    resolveCleanBlocks: resolveCleanBlocks,
    serializeCleanMarkdown: serializeCleanMarkdown,
    latexList: latexList,
    latexCode: latexCode,
    usesStrike: usesStrike,
    cleanMarkdownOf: cleanMarkdownOf,
    countWords: countWords,
    splitSentences: splitSentences,
    computeDocumentStats: computeDocumentStats,
    crc32: crc32,
    buildStoredZip: buildStoredZip,
    exportDocxBytes: exportDocxBytes,
    exportLatex: exportLatex,
    escapeLatex: escapeLatex,
    formatLatexRuns: formatLatexRuns,
    analyzeLab: analyzeLab,
    proposeOfflineTrims: proposeOfflineTrims,
    applyTrimToVariant: applyTrimToVariant,
    unwrapTrivialAltDecorator: unwrapTrivialAltDecorator,
    normalizeAltComparisonKey: normalizeAltComparisonKey,
    isReplicaAlternative: isReplicaAlternative,
    filterDistinctAlternatives: filterDistinctAlternatives,
    inferAlternativeLevel: inferAlternativeLevel,
    buildAlternativeContext: buildAlternativeContext,
    suggestOfflineAlternatives: suggestOfflineAlternatives,
    suggestEchoTakes: suggestEchoTakes,
    PROVIDER_MODEL_PRESETS: PROVIDER_MODEL_PRESETS,
    normalizeModelAlias: normalizeModelAlias,
    fetchProviderModels: fetchProviderModels,
    buildProviderHttpCall: buildProviderHttpCall,
    requestAiAlternatives: requestAiAlternatives,
    requestAiTrims: requestAiTrims,
    requestAiText: requestAiText,
    requestAiReply: requestAiReply,
    LAB_GUIDE_LENSES: Guides ? Guides.LAB_GUIDE_LENSES : [],
    STYLE_GUIDES: Guides ? Guides.STYLE_GUIDES : [],
    needsIndefiniteAn: function (phrase) {
      return Guides ? Guides.needsIndefiniteAn(phrase) : false;
    },
    getArticleReplacement: function (orig, target) {
      return Guides ? Guides.getArticleReplacement(orig, target) : orig;
    },
    syncArticlesInTokens: function (tokens, changedIdx) {
      return Guides ? Guides.syncArticlesInTokens(tokens, changedIdx) : { tokens: tokens, changed: false };
    },
    adaptOptionCaseForContext: function (tokens, altIdx, opt) {
      return Guides ? Guides.adaptOptionCaseForContext(tokens, altIdx, opt) : opt;
    },
    analyzeLabGuideLenses: function (doc, enabledIds) {
      return Guides ? Guides.analyzeLabGuideLenses(doc, enabledIds, WriteOnCore) : { findings: [], countsByLens: {} };
    },
    analyzeStyleGuides: function (doc, activeIds) {
      return Guides ? Guides.analyzeStyleGuides(doc, activeIds, WriteOnCore) : { findings: [], scorecard: {} };
    },
    requestAiStyleReview: function (params, transportFn) {
      return Guides
        ? Guides.requestAiStyleReview(params, transportFn, {
            resolveCleanBlocks: resolveCleanBlocks,
            resolveInlineClean: resolveInlineClean,
            executeProviderCall: executeProviderCall,
            parseJsonArrayFromLlm: parseJsonArrayFromLlm
          })
        : Promise.resolve({ findings: [], scorecard: {}, source: 'offline' });
    },
    analyzeCadence: function (doc) {
      return Guides ? Guides.analyzeCadence(doc, WriteOnCore) : { blocks: [], monotonousBlocks: 0 };
    },
    buildEarScript: function (doc) {
      return Guides ? Guides.buildEarScript(doc, WriteOnCore) : [];
    },
    analyzeEchoRadar: function (doc, winWords) {
      return Guides ? Guides.analyzeEchoRadar(doc, winWords, WriteOnCore) : [];
    },
    unquotedIndexOf: function (text, phrase) {
      return Guides.unquotedIndexOf(text, phrase);
    },
    analyzeAbstraction: function (doc) {
      return Guides ? Guides.analyzeAbstraction(doc, WriteOnCore) : [];
    },
    proposeBudgetTrims: function (doc, targetWords) {
      return Guides ? Guides.proposeBudgetTrims(doc, targetWords, WriteOnCore) : [];
    },
    applySmartTypography: function (text) {
      return Publish ? Publish.applySmartTypography(text) : String(text == null ? '' : text);
    },
    renderLatex: function (tex, displayMode) {
      return Publish ? Publish.renderLatex(tex, displayMode) : String(tex == null ? '' : tex);
    },
    dataUriToBinary: function (uri) {
      return Publish ? Publish.dataUriToBinary(uri) : null;
    },
    createGhostAdminJwt: function (adminApiKey, nowSec) {
      return Publish ? Publish.createGhostAdminJwt(adminApiKey, nowSec) : Promise.reject(new Error('Publish module unavailable'));
    },
    testGhostConnection: function (params, transportFn) {
      return Publish ? Publish.testGhostConnection(params, transportFn) : Promise.reject(new Error('Publish module unavailable'));
    },
    buildGhostPostHtml: function (doc, opts) {
      return Publish ? Publish.buildGhostPostHtml(doc, WriteOnCore, opts) : '';
    },
    publishToGhost: function (params, transportFn) {
      return Publish ? Publish.publishToGhost(params, WriteOnCore, transportFn) : Promise.reject(new Error('Publish module unavailable'));
    },
    getGhostCorsConfigSnippet: function (origin) {
      return Publish ? Publish.getGhostCorsConfigSnippet(origin) : '';
    },
    ghostBlogName: function (siteUrl) {
      return Publish ? Publish.ghostBlogName(siteUrl) : 'your blog';
    },
    escapeLinkedinCommentary: function (text) {
      return Publish ? Publish.escapeLinkedinCommentary(text) : String(text == null ? '' : text);
    },
    stripLinkedinMentionsForClipboard: function (text) {
      return Publish ? Publish.stripLinkedinMentionsForClipboard(text) : String(text == null ? '' : text);
    },
    formatDraftForLinkedin: function (doc) {
      return Publish ? Publish.formatDraftForLinkedin(doc, WriteOnCore) : { text: '', firstImageRef: '' };
    },
    buildLinkedinOAuthUrl: function (opts) {
      return Publish ? Publish.buildLinkedinOAuthUrl(opts) : '';
    },
    exchangeLinkedinAuthCode: function (params, transportFn) {
      return Publish ? Publish.exchangeLinkedinAuthCode(params, transportFn) : Promise.reject(new Error('Publish module unavailable'));
    },
    fetchLinkedinMemberProfile: function (params, transportFn) {
      return Publish ? Publish.fetchLinkedinMemberProfile(params, transportFn) : Promise.reject(new Error('Publish module unavailable'));
    },
    publishToLinkedin: function (params, transportFn) {
      return Publish ? Publish.publishToLinkedin(params, WriteOnCore, transportFn) : Promise.reject(new Error('Publish module unavailable'));
    }
  };

  root.WriteOnCore = WriteOnCore;
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = WriteOnCore;
  }
})(typeof globalThis !== 'undefined' ? globalThis : this);
