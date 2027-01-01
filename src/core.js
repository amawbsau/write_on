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
  var FlowMarks = sibling('WriteOnFlowMarks', './flow-marks.js');
  var Links = sibling('WriteOnLinks', './links.js');
  var Tables = sibling('WriteOnTables', './tables.js');
  var Citations = sibling('WriteOnCitations', './citations.js');
  var References = sibling('WriteOnReferences', './references.js');
  var MdSections = sibling('WriteOnMdSections', './md-sections.js');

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
   * A note to develop and a term (ADR 0097) stay in the text, as typed; a note is passed over whole, so braces and
   * carets in it are its words.
   */
  function parseInlineTokens(input) {
    var str = String(input == null ? '' : input);
    var tokens = [];
    var len = str.length;
    var i = 0;
    var textBuf = '';
    var typedEnd = InlineRuns.typedEnds(str);

    function flushText() {
      if (textBuf.length > 0) {
        tokens.push({ kind: 'text', value: textBuf });
        textBuf = '';
      }
    }

    while (i < len) {
      var typed = typedEnd(i);
      if (typed !== -1) {
        textBuf += str.slice(i, typed);
        i = typed;
        continue;
      }
      var hit = readGhostAt(str, i) || readNoteAt(str, i) || readAltAt(str, i);
      if (hit) {
        flushText();
        tokens.push(hit.token);
        i = hit.end;
      } else {
        textBuf += str[i];
        i += 1;
      }
    }

    flushText();
    return tokens;
  }

  /**
   * The terms of a paragraph that hold a take, a ghost or a side note, as typed: the only ones that are in more than
   * one of its tokens, their brackets in the text on either side.
   */
  function termsAcross(raw) {
    var notes = InlineRuns.notesIn(raw);
    return InlineRuns.termsIn(raw).filter(function (at) {
      return !notes.some(function (note) { return note.start < at.start && at.end < note.end; });
    }).map(function (at) { return raw.slice(at.start, at.end); }).filter(function (term) {
      return parseInlineTokens(term).some(function (tok) { return tok.kind !== 'text'; });
    });
  }

  /** An inline ghost {~~ … ~~} starting at i: its token and where it ends, or null. */
  function readGhostAt(str, i) {
    if (!str.startsWith('{~~', i)) return null;
    var ghostEnd = str.indexOf('~~}', i + 3);
    if (ghostEnd === -1) return null;
    return { end: ghostEnd + 3, token: { kind: 'ghost', id: nextId('g'), text: str.slice(i + 3, ghostEnd) } };
  }

  /** A side or margin note, or a new thought, starting at i: its token and where it ends, or null. */
  function readNoteAt(str, i) {
    var noteHit = Notes.readAt(str, i);
    if (!noteHit) return null;
    return { end: noteHit.end, token: Object.assign({ start: i, end: noteHit.end }, noteHit.token) };
  }

  /** The index of the } that closes the { at i, or -1. */
  function closingBraceFrom(str, i) {
    var depth = 0;
    for (var j = i; j < str.length; j += 1) {
      if (str[j] === '{') depth += 1;
      else if (str[j] === '}') {
        depth -= 1;
        if (depth === 0) return j;
      }
    }
    return -1;
  }

  /** The options of an inline alternative, and which one a leading > marks as chosen. */
  function altOptions(parts) {
    var active = 0;
    var options = parts.map(function (raw, idx) {
      var trimmed = raw.trim();
      if (idx > 0 && trimmed.startsWith('>')) {
        active = idx;
        trimmed = trimmed.slice(1).trimStart();
      }
      return trimmed;
    });
    return { options: options, active: active };
  }

  /** An inline alternative {a || >b} (with an optional #group: prefix) starting at i: its token and end, or null. */
  function readAltAt(str, i) {
    if (str[i] !== '{' || str.indexOf('||', i) === -1) return null;
    var close = closingBraceFrom(str, i);
    if (close === -1) return null;
    var rawInner = str.slice(i + 1, close);
    var chordMatch = rawInner.match(/^#([A-Za-z0-9_-]+):([\s\S]+)$/);
    if (chordMatch) rawInner = chordMatch[2];
    if (rawInner.indexOf('||') === -1 || rawInner.startsWith('~~')) return null;
    var parts = splitTopLevelPipes(rawInner);
    if (parts.length < 2) return null;
    var chosen = altOptions(parts);
    var token = { kind: 'alt', id: nextId('alt'), options: chosen.options, active: chosen.active };
    if (chordMatch) token.chordGroup = chordMatch[1];
    return { end: close + 1, token: token };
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

  /** Closed runs of one delimiter level that touch and are merged: [ends the left, starts the right, delimiter length]. */
  var MERGEABLE_RUNS = [
    [/\*\*\*[^*]+\*\*\*$/, /^\*\*\*[^*]+\*\*\*/, 3],
    [/(?:^|[^*])\*\*[^*]+\*\*$/, /^\*\*[^*]+\*\*(?:[^*]|$)/, 2],
    [/(?:^|[^*])\*[^*\n]+\*$/, /^\*[^*\n]+\*(?:[^*]|$)/, 1],
    [/`[^`]+`$/, /^`[^`]+`/, 1],
    [/(?<!\w)__[^_]+__$/, /^__[^_]+__(?!\w)/, 2],
    [/(?<!\w)_[^_\n]+_$/, /^_[^_\n]+_(?!\w)/, 1]
  ];

  /** Struck, lowered or raised words that touch: ends the left, starts the right, delimiter length. What is inside joins too. */
  var HELD_RUNS = [
    [/(?<!\{)~~[^~\n]+~~$/, /^~~[^~\n]+~~(?!\})/, 2],
    [/(?<![\\~])~[^\s~]+~$/, /^~[^\s~]+~(?!~)/, 1],
    [/(?<!\\)\^[^\s^]+\^$/, /^\^(?!\[)[^\s^]+\^/, 1]
  ];

  /** The two halves of a link cut in two, touching again in the same marks, as the one link they were; null for anything else. */
  function joinLinks(a, b) {
    var ends = /\)([*~]*)$/.exec(a);
    var opens = /^([*~]*)\[/.exec(b);
    if (!ends || !opens || ends[1] !== opens[1].split('').reverse().join('')) return null;
    var before = a.slice(0, a.length - ends[1].length);
    var after = b.slice(opens[1].length);
    var left = Links.find(before).pop();
    var right = Links.find(after)[0];
    if (!left || !right || left.end !== before.length || right.start !== 0 || left.href !== right.href) return null;
    return joinMarkdownSegments(before.slice(0, -(left.href.length + 3)), after.slice(1));
  }

  /** The two halves of a run of struck, lowered or raised words, touching again; null for anything else. */
  function joinHeld(a, b) {
    var run = HELD_RUNS.find(function (r) { return r[0].test(a) && r[1].test(b); });
    return run ? joinMarkdownSegments(a.slice(0, -run[2]), b.slice(run[2])) : null;
  }

  /** Whether two halves joined read as they did apart, or with fewer of their marks showing: where marks inside them run into each other they would not. */
  function readsAs(a, b, one) {
    if (one === null || (/\*{4}/.test(one) && !/\*{4}/.test(a + ' ' + b))) return false;
    var apart = looksOf(a).concat(looksOf(b));
    var joined = looksOf(one);
    return stars(joined) < stars(apart) || JSON.stringify(joined) === JSON.stringify(apart);
  }

  function stars(looks) { return looks.filter(function (c) { return c[0] === '*'; }).length; }

  /** Each character the Markdown shows but its spaces, with its formats and its link's address. */
  function looksOf(md) {
    return parseInlineRuns(md).reduce(function (out, r) {
      return (r.link ? InlineRuns.linkRuns(r) : [r]).reduce(function (all, w) {
        var look = ['bold', 'italic', 'strike', 'code'].map(function (f) { return r[f] || w[f] ? 1 : 0; }).join('') + (r.script || w.script || '') + (r.href || '');
        return all.concat(String(w.text).replace(/\s/g, '').split('').map(function (c) { return c + look; }));
      }, out);
    }, []);
  }

  var THOUGHT_END = ']{.newthought}';

  /** `md` after `out`, the parts of a new thought cut in two made one again. */
  function joinThoughts(out, md) {
    var hit = out.slice(-THOUGHT_END.length) === THOUGHT_END ? Notes.readAt(md, 0) : null;
    if (!hit || hit.token.kind !== 'newthought') return out + md;
    var a = out.slice(0, -THOUGHT_END.length);
    var b = md.slice(1);
    var one = joinMarkdownSegments(a, b);
    return readsAs(a, b, one) ? one : out + md;
  }


  function joinMarkdownSegments(left, right) {
    var a = String(left == null ? '' : left);
    var b = String(right == null ? '' : right);
    if (!a) return b;
    if (!b) return a;

    // Only merge touching closed runs of the exact same delimiter level
    var one = joinLinks(a, b);
    if (one === null) one = joinHeld(a, b);
    if (readsAs(a, b, one)) return one;
    var thought = joinThoughts(a, b);
    if (thought !== a + b) return thought;
    var run = MERGEABLE_RUNS.filter(function (r) { return r[0].test(a) && r[1].test(b); })[0];
    return run ? a.slice(0, -run[2]) + b.slice(run[2]) : a + b;
  }

  /**
   * What is left of a paragraph when the piece between `before` and `after` goes: one space where it left
   * two, none where it began or ended a line, before the punctuation that touched it or after an opening
   * bracket, and no line it had to itself. All else stays as written.
   */
  function closeGap(before, after) {
    var began = /(?:^|\n)[ \t]*$/.test(before);
    var ended = /^[ \t]*(?:\\?\n|$)/.test(after);
    var left = ended ? before.replace(/[ \t]+$/, '') : before;
    var right = began ? after.replace(/^[ \t]+/, '').replace(HELD_SPACE, '$1') : closeSpaces(left, after);
    if (began && ended) right = right.replace(/^\\?\n/, '');
    if (!began && PUNCTUATED.test(after)) left = left.replace(/[ \t]+$/, '').replace(SPACED_RUN, '$1$2$1');
    if (!right) left = left.replace(/(?<!\\)((?:\\\\)*)(?:\\?\n[ \t]*)+$/, '$1').trimEnd();
    return joinMarkdownSegments(left, right);
  }

  /** Text that starts with closing punctuation, inside marks or not; `![` opens an image. */
  var PUNCTUATED = /^[*_]*(?:[,.;:?)]|!(?!\[))/;
  /** A closed run of bold or italic with spaces inside its end: its marks and its words. */
  var SPACED_RUN = /(?<![*_])([*_]{1,3})([^\s*_][^*_]*?)[ \t]+\1$/;

  /** A space, or an opening bracket, at the end of a text: inside the marks, link or new thought it ends in, or not. */
  var ENDS_SPACED = /(?:[ \t]|\()(?:[*_]|~~|\]\([^()\s]+\)|\]\{\.newthought\})*$/;
  /** The first spaces inside the link, struck words or new thought a text starts with, after its marks (group 1). */
  var HELD_SPACE = /^((?:[*_]|~~)*(?:\[(?=[^\]\n]*\](?:\(|\{\.newthought\}))|~~)(?:[*_]|~~)*)[ \t]+/;

  /** `after` without its first spaces, inside marks or not, when `before` already ends in one or in an opening bracket. */
  function closeSpaces(before, after) {
    return ENDS_SPACED.test(before) ? after.replace(HELD_SPACE, '$1').replace(/^([*_]*)[ \t]+/, '$1') : after;
  }

  /** Stands for the words still to come, while one gap of several is closed. */
  var MORE = '\uE004';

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
      .reduce(joinThoughts, '');
  }

  /** Stands where a take's words go, to see how the paragraph reads with a plain word there. */
  var PLAIN_WORD = '\uE002';

  /** How the paragraph reads back with `words` in one place of a take, and the take at `showing` showing. */
  function readBack(tokens, at, place, words, showing) {
    var options = tokens[at].options.slice();
    options[place] = words;
    var take = Object.assign({}, tokens[at], { options: options, active: showing });
    var md = serializeInlineTokens(tokens.slice(0, at).concat(take, tokens.slice(at + 1)));
    return parseInlineTokens(md).map(function (tok) {
      return tok.kind === 'alt' ? { group: tok.chordGroup, active: tok.active, options: tok.options } : serializeInlineTokens([tok]);
    });
  }

  /**
   * Whether the take at tokens[at] can hold `words` in its `place`. The takes syntax has no escape,
   * so the paragraph is written and parsed: it must read as it does with a plain word there, but for
   * the words, whichever take is showing.
   */
  function takeHolds(tokens, at, place, words) {
    var options = tokens[at].options;
    return options.every(function (_, showing) {
      var wanted = readBack(tokens, at, place, PLAIN_WORD, showing);
      var take = wanted.find(function (t) { return t.options && t.options.length === options.length && t.options[place] === PLAIN_WORD; });
      if (!take) return false;
      take.options[place] = String(words).trim();
      return JSON.stringify(readBack(tokens, at, place, words, showing)) === JSON.stringify(wanted);
    });
  }

  /** Whether each take just made in these tokens (it has no id: the parser gives one) holds all its words. */
  function newTakesHold(tokens) {
    return tokens.every(function (tok, at) {
      return tok.kind !== 'alt' || tok.id || tok.options.every(function (words, place) { return takeHolds(tokens, at, place, words); });
    });
  }

  /**
   * Whether the paragraph written before + ghosted `words` + after reads back so: the ghost's marks have no
   * escape either, so a ~~} in the words would end it early, and a {~~ before it begin it there.
   */
  function newGhostHolds(before, words, after) {
    function read(md) {
      return parseInlineTokens(md).map(function (tok) { return [tok.kind, serializeInlineTokens([tok])]; });
    }
    var ghost = serializeInlineTokens([{ kind: 'ghost', text: words }]);
    return JSON.stringify(read(before + ghost + after)) === JSON.stringify(read(before).concat([['ghost', ghost]], read(after)));
  }

  /**
   * Resolve a raw inline variant string to settled clean Markdown text:
   * - picks only the active option from inline alternatives
   * - strips ghosted spans cleanly without leaving doubled spaces or stray space before punctuation
   * - leaves side and margin notes out, and keeps a new thought's words (opts.keepNotes keeps both
   *   in their Pandoc syntax, for the exports that show notes)
   * - leaves notes to develop out and a term's brackets off (withoutMarks), unless opts.keepMarks: for a place in the
   *   app that shows them
   */
  function resolveNoteToken(tok, keepNotes) {
    if (keepNotes) return Notes.serialize(tok);
    return tok.kind === 'newthought' ? tok.text : '';
  }

  function resolveInlineClean(rawVariantStr, opts) {
    var o = opts || {};
    var raw = o.keepMarks ? rawVariantStr : withoutMarks(rawVariantStr);
    return moveSpacesOutOfMarks(joinPieces(parseInlineTokens(raw).map(function (tok) { return cleanToken(tok, Boolean(o.keepNotes)); }))).trim();
  }

  /** What stands close to the word before it: a side note's number, a closing quote or bracket. closeGap sees to the full stops. */
  var STANDS_CLOSE = /^(?:\^\[|[\]\u201d\u2019\u00bb\u2026"'])/;

  /** The pieces of a text, with '' where each note to develop was. */
  function openedAtNotes(text) {
    var at = 0;
    var pieces = InlineRuns.notesIn(text).reduce(function (out, note) {
      var before = text.slice(at, note.start);
      at = note.end;
      return out.concat(before || [], '');
    }, []);
    return pieces.concat(text.slice(at) || []);
  }

  /** The pieces with no space left where a note was, before what stands close to a word, or after a [. */
  function closeUp(pieces) {
    return pieces.map(function (piece, i) {
      var next = pieces[i + 1] === '' ? pieces.slice(i + 1).find(Boolean) : '';
      var words = STANDS_CLOSE.test(next || '') ? piece.replace(/[ \t]+$/, '') : piece;
      return pieces[i - 1] === '' && /\[$/.test(pieces[i - 2] || '') ? words.replace(/^[ \t]+/, '') : words;
    });
  }

  /** A text with its notes to develop taken out, wherever they are in it. */
  function withoutNotes(text) {
    var pieces = openedAtNotes(text);
    return pieces.indexOf('') !== -1 ? joinPieces(closeUp(pieces)) : text;
  }

  /** A token's Markdown with no note to develop in it, in pieces; a side note or new thought that was only one goes whole. */
  function piecesWithoutNotes(tok) {
    if (tok.kind === 'text') return openedAtNotes(tok.value);
    if (tok.kind === 'alt') return [serializeAltToken(Object.assign({}, tok, { options: tok.options.map(withoutNotes) }))];
    var words = withoutNotes(tok.text);
    return [tok.text && !words ? '' : serializeInlineTokens([Object.assign({}, tok, { text: words })])];
  }

  /**
   * A paragraph's Markdown as if its notes to develop had never been typed and its terms had been plain words
   * (ADR 0097): what the counts, the checks, every export and every request to an AI provider start from. The one
   * place the two marks are taken off. A text with neither comes back as it is.
   */
  function withoutMarks(raw) {
    var text = String(raw == null ? '' : raw);
    if (!FlowMarks.mayHold(text)) return text;
    return InlineRuns.withoutTerms(InlineRuns.notesIn(text).length ? withNotesOut(text) : text, joinMarkdownSegments);
  }

  /** A paragraph's Markdown with every note to develop in it taken out and the gaps closed; its terms stay as typed. */
  function withNotesOut(text) {
    return joinPieces(closeUp(parseInlineTokens(text).reduce(function (out, tok) { return out.concat(piecesWithoutNotes(tok)); }, [])));
  }

  /** Stands for a note to develop that stays, while another is taken out. */
  var STAYS = '\uE006';

  /**
   * A paragraph's Markdown with some of its notes to develop taken out for good, those whose place among them
   * `goes(i)` says, each gap closed as an export closes it. The other notes, and all else, stay as typed.
   */
  function withoutNotesAt(text, goes) {
    var kept = [];
    var at = 0;
    var held = InlineRuns.notesIn(text).reduce(function (out, note, i) {
      if (goes(i)) return out;
      kept.push(text.slice(note.start, note.end));
      var next = out + text.slice(at, note.start) + STAYS;
      at = note.end;
      return next;
    }, '') + text.slice(at);
    var left = withNotesOut(held);
    // A space left at the end of bold words would be read only as older drafts are (readInline): it goes outside the marks.
    return (readInline(held).flat ? left : moveSpacesOutOfMarks(left)).split(STAYS).reduce(function (out, part, i) { return out + kept[i - 1] + part; });
  }

  /** What an inline token leaves in the settled text: '' for one left out. */
  function cleanToken(tok, keepNotes) {
    if (tok.kind === 'text') return tok.value;
    if (tok.kind === 'alt') return keepNotes ? shownOption(tok) : Notes.withoutThoughts(shownOption(tok));
    return tok.kind === 'ghost' ? '' : resolveNoteToken(tok, keepNotes);
  }

  function shownOption(tok) {
    return tok.options[Math.max(0, Math.min(tok.active || 0, tok.options.length - 1))] || '';
  }

  /**
   * A paragraph's pieces as one text: the gap an empty piece leaves is closed (closeGap), and a line
   * break with nothing after it goes. All else is as written: double spaces and code included.
   * `join` puts two pieces that touch together, as Markdown unless given.
   */
  function joinPieces(pieces, join) {
    var joined = join || joinMarkdownSegments;
    var parts = pieces.reduce(function (kept, piece) {
      if (piece) kept[kept.length - 1] = joined(kept[kept.length - 1], piece);
      else kept.push('');
      return kept;
    }, ['']);
    var text = parts.reduce(function (before, part, i) {
      if (i === parts.length - 1) return closeGap(before, part);
      return closeGap(before, part + MORE).slice(0, -1); // the line goes on after this part
    });
    return closeGap(text, '');
  }

  /**
   * `**very **words` as `**very** words`: the editor wrote a selection's spaces inside its marks,
   * which only the old flat reading takes as bold. CommonMark's reading never has them there.
   */
  function moveSpacesOutOfMarks(text) {
    if (!readInline(text).flat) return text;
    return text.replace(createInlineRunRegex(), function (match) {
      var delim = getInlineRunDelimiter(match);
      if (!delim || delim === '`') return match; // code's spaces are its own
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
    var tokens = parseInlineTokens(withoutMarks(rawVariantStr));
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

  /** The prefixes that mark a line as a quote or a list item, and the block each makes. */
  var LINE_PREFIXES = [
    [/^>\s?/, 'quote'],
    [/^[-*+]\s+/, 'ul'],
    [/^\d+\.\s+/, 'ol']
  ];

  // A line that is a heading; its marks alone are one with no words, the space after them there or not (WH17).
  var HEADING_LINE = /^(#{1,6})(?:\s+|$)/;

  /**
   * A paragraph (or a take of one) that says only # to ###### is written \##, Markdown's own way of
   * saying a sign is only a sign, so that it isn't read back as a heading with no words.
   */
  function writeSigns(text) {
    return /^\s*#{1,6}\s*$/.test(text) ? '\\' + text.trim() : text;
  }

  function readSigns(text) {
    return /^\\#{1,6}$/.test(text) ? text.slice(1) : text;
  }

  function stripBlockPrefix(rawLine) {
    var raw = String(rawLine == null ? '' : rawLine);
    var lines = raw.split('\n');
    if (Formats.fenceOpen(lines[0])) {
      var code = Formats.collectFence(lines, 0);
      return { type: 'code', text: code.text, lang: code.lang };
    }
    if (Tables.isTable(raw)) return { type: 'table', text: raw };
    var line = raw.trim();
    var heading = /^(#{2,6})\s+/.exec(line);
    if (heading) return { type: 'h' + heading[1].length, text: line.slice(heading[0].length) };
    heading = /^#(\s+|$)/.exec(line);
    if (heading) return { type: 'h1', text: line.slice(heading[0].length) };
    var prefix = LINE_PREFIXES.filter(function (p) { return p[0].test(line); })[0];
    if (prefix) return { type: prefix[1], text: line.replace(prefix[0], '') };
    if (RULE_LINE.test(line)) return { type: 'hr', text: '---' };
    return { type: 'p', text: line };
  }

  /** How each non-heading block type is written in the .md: (content, indent, number, block) → its line. */
  var BLOCK_LINES = {
    quote: function (content) { return '> ' + content.replace(/\n/g, '\n> '); },
    ul: function (content, pad) { return pad + '- ' + content; },
    ol: function (content, pad, olNum) { return pad + (olNum == null ? 1 : olNum) + '. ' + content; },
    code: function (content, pad, olNum, b) { return Formats.fence(content, b && b.lang); },
    hr: function () { return '---'; }
  };

  /** A block's line in the .md; `b` gives a list item's level and a code block's language (slice M2). */
  function formatBlockWithPrefix(type, inlineText, olNum, b) {
    var content = String(inlineText == null ? '' : inlineText);
    if (/^h[1-6]$/.test(type)) return '#'.repeat(Number(type[1])) + ' ' + content;
    var line = Object.prototype.hasOwnProperty.call(BLOCK_LINES, type) ? BLOCK_LINES[type] : null;
    if (!line) return content;
    return line(content, b ? Formats.indentText(Formats.levelOf(b)) : '', olNum, b);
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

  /** A draft's meta: the defaults, then what it was given (its images always an object). */
  function documentMeta(given) {
    var meta = {
      targetWords: 0,
      botOptions: {},
      overflowNotes: '',
      images: {},
      ghostPost: null,
      sessionStats: { drafted: 0, ghosted: 0, settled: 0 },
      historySnapshots: []
    };
    if (!isObject(given)) return meta;
    Object.assign(meta, given);
    if (!isObject(meta.images)) meta.images = {};
    return meta;
  }

  function createDocument(opts) {
    var options = opts || {};
    return {
      id: options.id || nextId('doc'),
      title: options.title || 'Untitled',
      updatedAt: options.updatedAt || Date.now(),
      filePath: options.filePath || null,
      blocks: Array.isArray(options.blocks) && options.blocks.length > 0 ? options.blocks : [createBlock('p', [''])],
      overflow: Array.isArray(options.overflow) ? options.overflow : [],
      meta: documentMeta(options.meta)
    };
  }

  // What a heading's or a list item's line begins with, alone when it has no words.
  var TAKE_MARK = /^\s*(#{1,6}|[-*+]|\d+\.)(?=\s|$)/;
  var ITEM_LINE = /^\s*(?:[-*+]|\d+\.)[ \t]/;

  /**
   * The mark all these takes begin with, as the app writes a heading's or a list item's, or null: a
   * mark alone is then a take with no words. A - or 1. can be a paragraph's word, so a list's mark
   * counts only where the space after it is still there in one of the takes.
   */
  function sharedMark(takes) {
    var marks = takes.map(function (take) { return (TAKE_MARK.exec(take) || [])[1]; });
    if (!marks[0] || marks.some(function (mark) { return mark !== marks[0]; })) return null;
    return marks[0][0] === '#' || takes.some(function (take) { return ITEM_LINE.test(take); }) ? marks[0] : null;
  }

  /** A quotation's take: every line of it has a > of its own, as the app writes them, and what follows is the writer's. */
  function readQuoteTake(take) {
    return { type: 'quote', text: take.split('\n').map(function (line) { return line.replace(/^>\s?/, ''); }).join('\n') };
  }

  /** Each take's { type, text }, from its lines as they stand in the file. */
  function readTakes(takes) {
    if (takes.every(function (take) { return /^\s*>/.test(take); })) return takes.map(function (take) { return readQuoteTake(take.trim()); });
    var mark = sharedMark(takes);
    return takes.map(function (raw) {
      var take = raw.trim();
      if (take === mark) return { type: stripBlockPrefix(mark + ' x').type, text: '' };
      var stripped = stripBlockPrefix(take);
      return stripped.type === 'p' ? Object.assign(stripped, { text: readSigns(stripped.text) }) : stripped;
    });
  }

  /** Each take as 1.0.0 read it (`readBlocks`): its first line's mark goes, if words follow it. */
  function readTakesAsBefore(takes) {
    return takes.map(function (take) { return stripBlockPrefix(take.trim()); });
  }

  function parseAltInnerLines(lines, active1Based, ctx) {
    var variantsRaw = [];
    var current = [];
    var inCode = null;
    for (var i = 0; i < lines.length; i += 1) {
      inCode = codeFenceState(inCode, lines[i]);
      if (!inCode && lines[i].trim() === '---') {
        variantsRaw.push(current.join('\n'));
        current = [];
      } else {
        current.push(lines[i]);
      }
    }
    variantsRaw.push(current.join('\n'));

    var stripped = (ctx.asBefore ? readTakesAsBefore : readTakes)(variantsRaw);
    var first = stripped[0];
    var variants = stripped.map(function (take) { return take.text; });
    var active = 0;
    if (typeof active1Based === 'number' && !isNaN(active1Based)) {
      active = Math.max(0, Math.min(active1Based - 1, variants.length - 1));
    }
    var block = createBlock(first.type, variants, active, false);
    if (first.lang) block.lang = first.lang;
    listShape(block, Formats.listItem(lines.filter(function (l) { return l.trim(); })[0] + ' '), ctx); // a mark alone may have lost its space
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

  var TITLE_COMMENT = /^<!--\s*title:\s*(.*?)\s*-->$/;
  var GHOST_OPEN = /^:::ghost\s*$/;
  var ALT_OPEN = /^:::alt(?:\s+\[(\d+)\])?\s*$/;

  var NO_NESTING = /(?!)/; // a take holds no ::: fence of its own

  /** What a reader found at line i: its blocks, where reading goes on, and a title comment's text. */
  function found(blocks, next, title) {
    return { blocks: blocks, next: next, title: title };
  }

  /** A fenced code block (slice M2): kept line for line, nothing in it read as Markdown. */
  function readCodeFence(lines, i, ctx) {
    var code = Formats.collectFence(lines, i);
    var codeBlock = createBlock('code', [code.text], 0, false);
    if (code.lang) codeBlock.lang = code.lang;
    return found([listShape(codeBlock, null, ctx)], code.next);
  }

  /** A pipe table (ADR 0053): kept line for line, so one left alone is written back as it was read. */
  function readTable(table, ctx) {
    return found([listShape(createBlock('table', [table.text], 0, false), null, ctx)], table.next);
  }

  /** Full-width blocks ::: {.fullwidth} ... ::: (Pandoc's fenced div, for Tufte layouts). */
  function readFullwidth(lines, i, ctx) {
    var fence = Notes.collectFence(lines, i);
    var wide = parseBodyBlocks(fence.inner.join('\n'), ctx).blocks;
    if (wide.length === 0) wide = [createBlock('p', [''])];
    wide.forEach(function (wb) { wb.fullwidth = true; });
    return found(wide, fence.next);
  }

  /** Full-block ghost :::ghost ... ::: (alternatives nest) */
  function readGhostBlock(lines, i, ctx) {
    var ghost = Notes.collectFence(lines, i, ALT_OPEN);
    var inner = parseBodyBlocks(ghost.inner.join('\n'), ctx).blocks;
    if (inner.length === 0) return found([createBlock('p', [''], 0, true)], ghost.next);
    inner.forEach(function (b) { b.ghosted = true; });
    return found(inner, ghost.next);
  }

  /** Paragraph alternatives :::alt [N] ... ::: */
  function readAltBlock(lines, i, ctx, altMatch) {
    var activeNum = altMatch[1] ? parseInt(altMatch[1], 10) : 1;
    var fence = Notes.collectFence(lines, i, NO_NESTING);
    return found([parseAltInnerLines(fence.inner, activeNum, ctx)], fence.next);
  }

  /** A list item, a heading, a rule, a quote or a paragraph: what a line starts when no fence does. */
  function readPlainBlock(lines, i, ctx) {
    var line = lines[i];
    var trimmed = line.trim();
    // List items, nested by their indent (slice M2)
    var item = RULE_LINE.test(trimmed) ? null : Formats.listItem(line);
    if (item) {
      return found([listShape(createBlock(item.type, [item.text.trim()], 0, false), item, ctx)], i + 1);
    }
    ctx.stack.length = 0;

    var heading = HEADING_LINE.exec(trimmed);
    if (heading && ctx.asBefore && /^##+$/.test(trimmed)) heading = null;
    if (heading) return found([createBlock('h' + heading[1].length, [trimmed.slice(heading[0].length)], 0, false)], i + 1);
    if (RULE_LINE.test(trimmed)) return found([createBlock('hr', ['---'], 0, false)], i + 1);

    // Blockquote (consecutive > lines; a blank > line starts its next paragraph, slice M3)
    var read = /^>\s?/.test(trimmed) ? readQuotes(lines, i) : readParagraph(lines, i, ctx);
    return found(read.blocks, read.next);
  }

  /** What starts at line i: a blank line, a title comment, a fence, a ghost, alternatives or a plain block. */
  function readBodyBlock(lines, i, ctx) {
    var line = lines[i];
    var trimmed = line.trim();
    if (trimmed === '') return found([], i + 1);
    var titleMatch = ctx.titled ? null : TITLE_COMMENT.exec(trimmed);
    ctx.titled = true;
    if (Formats.fenceOpen(line)) return readCodeFence(lines, i, ctx);
    if (titleMatch) return found([], i + 1, titleMatch[1]);
    if (Notes.isFenceOpen(trimmed)) return readFullwidth(lines, i, ctx);
    if (GHOST_OPEN.test(trimmed)) return readGhostBlock(lines, i, ctx);
    var altMatch = ALT_OPEN.exec(trimmed);
    if (altMatch) return readAltBlock(lines, i, ctx, altMatch);
    var table = Tables.readAt(lines, i);
    return table ? readTable(table, ctx) : readPlainBlock(lines, i, ctx);
  }

  function parseBodyBlocks(bodyText, listCtx) {
    var lines = bodyText.replace(/\r\n/g, '\n').split('\n');
    var blocks = [];
    var i = 0;
    var explicitTitle = null;
    var ctx = listCtx || { stack: [], titled: false }; // a title comment names the draft only above its first block

    while (i < lines.length) {
      var read = readBodyBlock(lines, i, ctx);
      if (read.title !== undefined) explicitTitle = read.title;
      read.blocks.forEach(function (b) { blocks.push(b); });
      i = read.next;
    }

    return { blocks: blocks, explicitTitle: explicitTitle };
  }

  /**
   * Blocks read from a piece of a working .md that is no whole file (an Overflow card's): no title
   * comment, and a nested item first in it keeps its level, as if its list were above it. `asBefore`: as
   * 1.0.0 read them. A card kept whole is known by being what would be written for what it holds, so
   * how a card is written and read never changes (ADR 0074); one it can't hold so is kept as JSON.
   */
  function readBlocks(text, asBefore) {
    return Formats.settleStarts(parseBodyBlocks(text, { stack: [0, 4], titled: true, asBefore: asBefore }).blocks);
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
  function readParagraph(lines, i, ctx) {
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
    return { blocks: [createBlock('p', [ctx.asBefore ? joinLines(pLines) : readSigns(joinLines(pLines))], 0, false)], next: i };
  }

  /**
   * A paragraph's (or a quote's) lines as its text: joined by a space, or by a hard line break
   * (`\` and a newline, slice M4) where the line above ends in a backslash or two spaces.
   */
  function joinLines(lines) {
    return lines.map(function (line, k) {
      if (k === lines.length - 1) return line.trim();
      var text = line.trimStart();
      return endsInBreak(line) ? text.replace(/(\\| +)$/, '') + '\\\n' : text.trimEnd() + ' ';
    }).join('');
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
    var rawCards = MdSections.cards(trimmed);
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

  /** The references a file carries, as meta: the file's own win over a draft's; a file with no section changes nothing (ADR 0055). */
  function fileReferences(sections) {
    return sections.references === null ? {} : { references: References.fromSection(sections.references) };
  }

  /** A working .md as a draft. opts.asBefore reads it as 1.0.0 did, only to tell whether a draft kept then has the same words (ADR 0074). */
  function parseWorkingMarkdown(mdText, opts) {
    var o = opts || {};
    // A byte-order mark at the start (a paste can bring one) is not a word: with it, a first list would read as a paragraph.
    var sections = MdSections.sections(String(mdText == null ? '' : mdText).replace(/^\ufeff/, '').replace(/\r\n/g, '\n'));
    var parsedBody = parseBodyBlocks(MdImport.resolveReferences(sections.body), { stack: [], titled: false, asBefore: o.asBefore });
    var blocks = parsedBody.blocks.length > 0 ? Formats.settleStarts(parsedBody.blocks) : [createBlock('p', [''])];
    var inferredTitle = parsedBody.explicitTitle || o.title || inferTitleFromBlocks(blocks);
    var existingImages = o.meta && o.meta.images ? clone(o.meta.images) : {};
    var mergedImages = Object.assign(existingImages, parseWorkingImagesSection(sections.images));
    var meta = Object.assign({ overflowNotes: sections.overflowNotes.trim() }, o.meta || {}, { images: mergedImages }, fileReferences(sections));

    return createDocument({
      id: o.id,
      title: inferredTitle,
      filePath: o.filePath || null,
      blocks: blocks,
      overflow: parseOverflowSection(sections.overflow),
      meta: meta
    });
  }

  function serializeBlockWorking(block, olCounter, asBefore) {
    var inner;
    var asWritten = block.type === 'p' && !asBefore ? writeSigns : unchanged;
    if (block.variants.length > 1) {
      var header = block.activeVariant > 0 ? ':::alt [' + (block.activeVariant + 1) + ']' : ':::alt';
      var body = block.variants
        .map(function (v) {
          return formatBlockWithPrefix(block.type, asWritten(v), olCounter, block);
        })
        .join('\n---\n');
      inner = header + '\n' + body + '\n:::';
    } else {
      inner = formatBlockWithPrefix(block.type, asWritten(block.variants[0] || ''), olCounter, block);
    }

    if (block.ghosted) {
      return ':::ghost\n' + inner + '\n:::';
    }
    return inner;
  }

  function isGhosted(b) {
    return Boolean(b.ghosted);
  }

  function blockChunks(blocks, asBefore) {
    var nums = Formats.numbers(blocks, isGhosted);
    return blocks.map(function (b, i) { return { text: serializeBlockWorking(b, nums[i], asBefore), fullwidth: Boolean(b.fullwidth) }; });
  }

  /** Blocks as the working .md writes them, for a piece of one; `asBefore`, as an Overflow card holds them (see `readBlocks`). */
  function writeBlocks(blocks, asBefore) {
    return Notes.joinFenced(blockChunks(blocks, asBefore));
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

  var CARD_MARKER = '<!-- card -->\n\n';

  /**
   * The overflow cards as the working .md holds them, or '' when there are none. A single card has
   * a marker before it, so a blank line in it isn't read as the start of another (ADR 0074).
   */
  function overflowSection(doc, forComparing) {
    if (!Array.isArray(doc.overflow)) return '';
    var cards = doc.overflow
      .map(function (card) {
        return (card.text || '').trim();
      })
      .filter(Boolean);
    if (cards.length === 0) return '';
    return '\n\n<!-- overflow -->\n\n' + (cards.length === 1 && !forComparing ? CARD_MARKER : '') + cards.join('\n\n' + CARD_MARKER);
  }

  function overflowNotesSection(doc) {
    var notes = doc.meta && doc.meta.overflowNotes ? String(doc.meta.overflowNotes).trim() : '';
    return notes ? '\n\n<!-- overflow-notes -->\n\n' + notes : '';
  }

  /**
   * The draft's BibTeX in its section (ADR 0055), always below an overflow-notes marker: an older
   * Write_On, which splits at that marker and not at this one, then shows the BibTeX at the foot of
   * its overflow notes and writes it back where it was, and never reads it as cards or paragraphs.
   */
  function referencesSection(doc) {
    var section = References.section(doc.meta && doc.meta.references);
    if (!section) return '';
    return (overflowNotesSection(doc) ? '' : '\n\n<!-- overflow-notes -->') + '\n\n' + section;
  }

  function imageSection(doc) {
    if (!doc.meta || !doc.meta.images) return '';
    var refIds = collectReferencedImageIds(doc).filter(function (imgId) {
      return doc.meta.images[imgId] && doc.meta.images[imgId].dataUri;
    });
    if (refIds.length === 0) return '';
    var imgChunks = refIds.map(function (imgId) {
      var info = doc.meta.images[imgId];
      var headerMeta = {
        filename: info.filename || imgId + '.png',
        mimeType: info.mimeType || 'image/png',
        cardWidth: info.cardWidth || 'regular'
      };
      return '<!-- img:' + imgId + ' ' + JSON.stringify(headerMeta) + ' -->\n' + info.dataUri;
    });
    return '\n\n<!-- writeon-images -->\n\n' + imgChunks.join('\n\n');
  }

  /**
   * The draft as its working .md. opts.omitImagePayloads leaves the pictures' data out.
   * opts.forComparing is for text that is only compared or fingerprinted, never kept: it leaves out
   * a single card's marker and the backslash before a paragraph's lone ##, as older apps wrote them, so
   * a draft they stored isn't taken for changed (ADR 0074).
   */
  function serializeWorkingMarkdown(doc, opts) {
    var o = opts || {};
    var chunks = [];
    var inferredTitle = inferTitleFromBlocks(doc.blocks);
    var docTitle = (doc.title || '').trim();
    if (docTitle && docTitle !== 'Untitled' && docTitle !== inferredTitle) {
      chunks.push({ text: '<!-- title: ' + docTitle + ' -->' });
    }

    var images = o.omitImagePayloads ? '' : imageSection(doc);
    return Notes.joinFenced(chunks.concat(blockChunks(doc.blocks, o.forComparing))) + overflowSection(doc, o.forComparing) + overflowNotesSection(doc) + referencesSection(doc) + images + '\n';
  }

  /* --------------------------------------------------------------------------
   * Clean Settled Resolution & Document Stats
   * ------------------------------------------------------------------------*/

  function unchanged(text) {
    return text;
  }

  /** A table's settled text: each cell's takes chosen and ghosts gone, its citations as `cite` writes them. A cell's notes are left out of every export (ADR 0053). */
  function cleanTable(text, cite, opts) {
    var write = cite || unchanged;
    return Tables.map(text, function (cell) { return write(resolveInlineClean(cell, { keepMarks: Boolean(opts && opts.keepMarks) })); });
  }

  /** What each way of reading a draft makes of a citation (ADR 0055): (citation, index) → its words. */
  var CITED_AS = {
    // The counts, the Lab and the checks: a citation's words are not the draft's.
    prose: References.prose,
    // An export with no citations of its own: (Author, year), and a reference list after the last block.
    text: References.inText,
    // Markdown and LaTeX: Pandoc's syntax, as written.
    keep: function (cite) { return cite.raw; }
  };

  /**
   * How a draft's citations are read: `write` rewrites a line's citations, and `keys` gathers every
   * key it met. A line with no @ is passed straight through.
   */
  function citationReader(doc, mode) {
    var index = References.of(doc);
    var as = CITED_AS[Object.prototype.hasOwnProperty.call(CITED_AS, mode) ? mode : 'prose'];
    var keys = [];
    var opts = { known: index.has, atoms: INLINE_ATOMS };
    function write(text) {
      return Citations.replace(text, function (cite) {
        cite.items.forEach(function (it) { keys.push(it.key); });
        return as(cite, index);
      }, opts);
    }
    return { write: write, keys: keys, index: index };
  }

  /** How a block's shown text is settled when it isn't inline Markdown: (text) → clean text. */
  var CLEAN_TEXT = {
    hr: function () { return '---'; },
    code: String,
    table: cleanTable
  };

  /** A shown block's clean text ({ id, type, text }, and fullwidth when it is wide), or null when it has none. */
  function cleanBlockOf(b, opts, cite) {
    var settle = Object.prototype.hasOwnProperty.call(CLEAN_TEXT, b.type) ? CLEAN_TEXT[b.type] : null;
    var text = settle ? settle(shownVariant(b), cite || unchanged, opts) : (cite || unchanged)(resolveInlineClean(shownVariant(b), opts));
    if (text.length === 0) return null;
    var cb = { id: b.id, type: b.type || 'p', text: text };
    ['fullwidth', 'indent', 'start', 'lang'].forEach(function (key) {
      if (b[key] || b[key] === 0) cb[key] = b[key];
    });
    return cb;
  }

  /**
   * The draft's shown, unghosted blocks as clean text. opts.keepNotes keeps side and margin notes; opts.keepMarks,
   * the notes to develop and the terms as typed, which only a place in the app may ask for;
   * opts.citations says what a citation becomes (ADR 0055): left out of the words by default,
   * 'text' for (Author, year) with the reference list as the last blocks, 'keep' for Pandoc's syntax.
   */
  function resolveCleanBlocks(doc, opts) {
    var clean = [];
    if (!doc || !Array.isArray(doc.blocks)) return clean;
    var mode = opts && opts.citations;
    var reader = citationReader(doc, mode);

    for (var i = 0; i < doc.blocks.length; i += 1) {
      var cb = doc.blocks[i].ghosted ? null : cleanBlockOf(doc.blocks[i], opts, reader.write);
      if (cb) clean.push(cb);
    }
    return mode === 'text' ? clean.concat(References.listBlocks(reader.keys, reader.index)) : clean;
  }

  /** The keys the draft's shown words cite, each once: { found, missing } (missing: no reference has that key). */
  function citedKeys(doc) {
    var reader = citationReader(doc, 'keep');
    ((doc && doc.blocks) || []).forEach(function (b) {
      if (!b.ghosted) cleanBlockOf(b, { keepNotes: true }, reader.write);
    });
    return References.sort(reader.keys, reader.index);
  }

  /** A line with its citations as they will read, (Author, year), for a place that shows one line of a draft. */
  function citationsAsText(text, doc) {
    return citationReader(doc, 'text').write(text);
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

  /**
   * The draft as clean Markdown: citations in Pandoc's syntax and, when it cites anything, the
   * BibTeX in its section at the end (ADR 0055), so the one file opens again with its references.
   */
  function serializeCleanMarkdown(doc) {
    var md = cleanMarkdownOf(resolveCleanBlocks(doc, { keepNotes: true, citations: 'keep' }));
    var cited = citedKeys(doc);
    var section = cited.found.length + cited.missing.length ? References.section(doc.meta && doc.meta.references) : '';
    return section ? md.replace(/\n$/, '') + '\n\n' + section + '\n' : md;
  }

  /** The words in a line of Markdown, as a reader sees them (src/words.js). */
  function countWords(text) {
    return Words.countWords(stripMarkdownFormatting(text || ''));
  }

  var splitSentences = Words.splitSentences;

  /** A table's words as a reader sees them: its cells', without the pipes and dashes (ADR 0053). */
  function tableWords(text) {
    return Tables.plain(text, stripMarkdownFormatting);
  }

  /** The words, characters and sentences of the shown, unghosted text. A table's words count; it has no sentences. */
  function activeTotals(cleanBlocks) {
    var totals = { words: 0, chars: 0, sentences: 0 };
    cleanBlocks.forEach(function (cb) {
      if (cb.type === 'hr') return;
      var plain = cb.type === 'table' ? tableWords(cb.text) : stripMarkdownFormatting(cb.text);
      // Brackets still there were typed as such (in code, or after a backslash): read as Markdown again, they would go.
      totals.words += FlowMarks.mayHold(plain) ? Words.countWords(plain) : countWords(plain);
      totals.chars += plain.length;
      if (cb.type !== 'table') totals.sentences += splitSentences(plain).length || (plain.trim() ? 1 : 0);
    });
    return totals;
  }

  /** One block's ghosted words and its alternatives: the block's own, and those inline in its shown variant. */
  function blockGhostStats(blk) {
    var raw = shownVariant(blk);
    var stats = { ghostedWords: 0, alternatives: blk.variants.length > 1 ? 1 : 0 };
    parseInlineTokens(raw).forEach(function (tok) {
      if (tok.kind === 'alt') stats.alternatives += 1;
      if (tok.kind === 'ghost' && !blk.ghosted) stats.ghostedWords += countWords(tok.text);
    });
    if (blk.ghosted && blk.type === 'table') {
      stats.ghostedWords += countWords(tableWords(cleanTable(raw)));
    } else if (blk.ghosted && blk.type !== 'hr') {
      stats.ghostedWords += countWords(resolveInlineClean(raw)) + countWords(extractInlineGhostText(raw));
    }
    return stats;
  }

  function computeDocumentStats(doc) {
    var active = activeTotals(resolveCleanBlocks(doc));
    var ghostedWords = 0;
    var alternativeCount = 0;
    ((doc && Array.isArray(doc.blocks) && doc.blocks) || []).forEach(function (blk) {
      var s = blockGhostStats(blk);
      ghostedWords += s.ghostedWords;
      alternativeCount += s.alternatives;
    });

    return {
      activeWords: active.words,
      activeChars: active.chars,
      sentences: active.sentences,
      readingTimeMinutes: Words.readingMinutes(active.words),
      ghostedWords: ghostedWords,
      alternativeCount: alternativeCount,
      overflowCount: doc && Array.isArray(doc.overflow) ? doc.overflow.length : 0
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
    closeGap: closeGap,
    joinPieces: joinPieces,
    mergeAdjacentTextTokens: mergeAdjacentTextTokens,
    serializeInlineTokens: serializeInlineTokens,
    takeHolds: takeHolds,
    newTakesHold: newTakesHold,
    newGhostHolds: newGhostHolds,
    resolveInlineClean: resolveInlineClean,
    parseInlineRuns: parseInlineRuns,
    linkRuns: InlineRuns.linkRuns,
    createInlineRunRegex: createInlineRunRegex,
    INLINE_ATOMS: INLINE_ATOMS,
    readsFlat: function (text) { return readInline(String(text == null ? '' : text)).flat; },
    stripMarkdownFormatting: stripMarkdownFormatting,
    stripBlockPrefix: stripBlockPrefix,
    formatBlockWithPrefix: formatBlockWithPrefix,
    readBlocks: readBlocks,
    writeBlocks: writeBlocks,
    parseWorkingMarkdown: parseWorkingMarkdown,
    serializeWorkingMarkdown: serializeWorkingMarkdown,
    resolveCleanBlocks: resolveCleanBlocks,
    withoutMarks: withoutMarks,
    withoutNotesAt: withoutNotesAt,
    termsAcross: termsAcross,
    citedKeys: citedKeys,
    citationsAsText: citationsAsText,
    serializeCleanMarkdown: serializeCleanMarkdown,
    cleanMarkdownOf: cleanMarkdownOf,
    countWords: countWords,
    splitSentences: splitSentences,
    computeDocumentStats: computeDocumentStats
  };

  root.WriteOnCore = WriteOnCore;
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = WriteOnCore;
  }
})(typeof globalThis !== 'undefined' ? globalThis : this);
