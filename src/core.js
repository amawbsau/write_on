/*
 * Write_On Core Engine
 * Pure, dependency-free document model, working .md parser/serializer,
 * live stats (the Lab is src/lab.js; the offline Trim and takes, src/offline-takes.js), LaTeX (.tex) exporter (src/latex.js; Word is src/docx.js, the Welcome draft src/welcome.js).
 * The BYOK AI provider adapters are src/ai-providers.js; the network, src/transport.js.
 */
(function (root) {
  'use strict';

  var Notes = sibling('WriteOnNotes', './notes.js');
  var Formats = sibling('WriteOnFormats', './md-formats.js');
  var MdImport = sibling('WriteOnMdImport', './md-import.js');
  var Words = sibling('WriteOnWords', './words.js');
  var InlineRuns = sibling('WriteOnInlineRuns', './inline-runs.js');
  var Bytes = sibling('WriteOnBytes', './bytes.js');

  /** A module the page loads before this one, or, in Node, required. */
  function sibling(name, file) {
    return root[name] || require(file);
  }

  /** The offline takes and trims, looked up at call time: they load after core.js, which they require. */
  function takes() {
    return sibling('WriteOnOfflineTakes', './offline-takes.js');
  }

  /** The AI provider adapters, looked up at call time: they load after core.js, which they require. */
  function ai() {
    return sibling('WriteOnAiProviders', './ai-providers.js');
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
      .replace(/[ \t]+([,.;:!?])(?!\[)/g, '$1') // `![` opens an image, not punctuation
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
   * Inline Markdown Formatting Runs (src/inline-runs.js) and plain text (src/words.js)
   * ------------------------------------------------------------------------*/

  var createInlineRunRegex = InlineRuns.createInlineRunRegex;
  var getInlineRunDelimiter = InlineRuns.getInlineRunDelimiter;
  var INLINE_ATOMS = InlineRuns.INLINE_ATOMS;
  var parseInlineRuns = InlineRuns.parseInlineRuns;
  var readInline = InlineRuns.readInline;
  var stripMarkdownFormatting = Words.plainText;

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

  /** The words a block shows: its chosen variant, or the nearest one when the choice is out of range. */
  function shownVariant(block) {
    var b = block || {};
    var variants = b.variants || [];
    var at = Math.max(0, Math.min(b.activeVariant || 0, variants.length - 1));
    return variants[at] || '';
  }

  /*
   * The meta fields every draft has, each with its test and its default: createDocument's, less
   * ghostPost (absent reads as null), in the order a draft read before slice 3 filled them in.
   */
  function isObject(v) { return Boolean(v) && typeof v === 'object'; }
  var STORED_META = [
    ['targetWords', function (v) { return typeof v === 'number'; }, function () { return 0; }],
    ['botOptions', isObject, function () { return {}; }],
    ['overflowNotes', function (v) { return typeof v === 'string'; }, function () { return ''; }],
    ['images', isObject, function () { return {}; }],
    ['sessionStats', isObject, function () { return { drafted: 0, ghosted: 0, settled: 0 }; }],
    ['historySnapshots', Array.isArray, function () { return []; }]
  ];

  /**
   * A draft as stored, read once where it enters (stream #188, slice 3): its meta gains each field
   * it lacks or holds of the wrong kind; what it holds already is kept, so a draft stored today
   * comes back byte for byte. What it is given is left alone; what isn't a draft passes through.
   */
  function storedDraft(raw) {
    if (!isObject(raw)) return raw;
    var meta = Object.assign({}, isObject(raw.meta) ? raw.meta : {});
    STORED_META.forEach(function (field) {
      if (!field[1](meta[field[0]])) meta[field[0]] = field[2]();
    });
    return Object.assign({}, raw, { meta: meta });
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
      var shown = shownVariant(b);
      text = b.type === 'code' ? String(shown) : resolveInlineClean(shown, opts);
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

  /** The words in a line of Markdown, as a reader sees them (src/words.js). */
  function countWords(text) {
    return Words.countWords(stripMarkdownFormatting(text || ''));
  }

  var splitSentences = Words.splitSentences;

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
        var activeRaw = shownVariant(blk);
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

    var readingTimeMinutes = Words.readingMinutes(activeWords);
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

  var WriteOnCore = {
    nextId: nextId,
    clone: clone,
    createBlock: createBlock,
    createDocument: createDocument,
    shownVariant: shownVariant,
    storedDraft: storedDraft,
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
    cleanMarkdownOf: cleanMarkdownOf,
    countWords: countWords,
    splitSentences: splitSentences,
    computeDocumentStats: computeDocumentStats,
    buildStoredZip: Bytes.buildStoredZip, // app.js's exports call it here
    // The offline takes and trims are src/offline-takes.js (stream #187, core-split); app.js still calls
    // these here, so they forward at call time (offline-takes.js loads after core.js, which it requires).
    proposeOfflineTrims: function (doc, targetPercent) { return takes().proposeOfflineTrims(doc, targetPercent); },
    applyTrimToVariant: function (rawVariant, proposal) { return takes().applyTrimToVariant(rawVariant, proposal); },
    filterDistinctAlternatives: function (candidates, targetText, existingOptions, maxCount) {
      return takes().filterDistinctAlternatives(candidates, targetText, existingOptions, maxCount);
    },
    inferAlternativeLevel: function (targetText, mode) { return takes().inferAlternativeLevel(targetText, mode); },
    buildAlternativeContext: function (doc, opts) { return takes().buildAlternativeContext(doc, opts); },
    suggestOfflineAlternatives: function (targetText, contextText, steer, existingOptions) {
      return takes().suggestOfflineAlternatives(targetText, contextText, steer, existingOptions);
    },
    // The AI provider adapters are src/ai-providers.js (stream #187, core-split); app.js and starter-ui.js
    // still call these here, so they forward at call time (ai-providers.js loads after core.js, which it requires).
    get PROVIDER_MODEL_PRESETS() { return ai().PROVIDER_MODEL_PRESETS; },
    normalizeModelAlias: function (provider, rawModel) { return ai().normalizeModelAlias(provider, rawModel); },
    fetchProviderModels: function (cfg, transportFn) { return ai().fetchProviderModels(cfg, transportFn); },
    requestAiAlternatives: function (params, transportFn) { return ai().requestAiAlternatives(params, transportFn); },
    requestAiTrims: function (params, transportFn) { return ai().requestAiTrims(params, transportFn); },
    requestAiText: function (params, system, user, transportFn) { return ai().requestAiText(params, system, user, transportFn); },
    requestAiReply: function (params, system, user, transportFn) { return ai().requestAiReply(params, system, user, transportFn); }
  };

  root.WriteOnCore = WriteOnCore;
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = WriteOnCore;
  }
})(typeof globalThis !== 'undefined' ? globalThis : this);
