/*
 * The writer's own pieces found again in a CriticMarkup file (stream #259, slice K8; docs/adr/0092). The
 * export puts a tag after each take, ghost and note of the writer's (src/critic-tags.js). restore() puts
 * each piece whose tag agrees with it back as the working .md has it, so that what is read next is what the
 * reviewer would have marked up in the draft itself: the piece is the writer's there, and no mark. A
 * tag that doesn't agree is left as it is. Whether the whole is then the writer's draft is asked by
 * src/critic-tagged.js, and nothing here is used unless it is. strip() takes the tags out of a file that is read
 * without them. Pure: Core is passed in; text in, text out.
 */
(function (root) {
  'use strict';

  var CriticMarks = root.WriteOnCriticMarks || require('./critic-marks.js');
  var CriticTags = root.WriteOnCriticTags || require('./critic-tags.js');
  var Plain = root.WriteOnCriticPlain || require('./critic-plain.js');
  var MdSections = root.WriteOnMdSections || require('./md-sections.js');

  var APART = '\uE017'; // cuts what only looks like a mark in the writer's words, while a reviewer's are read
  var NOTED = '\uE018'; // where a paragraph's note of the outline was
  var STANDS_IN = /[\uE010-\uE018]/;
  var GHOSTS = /\{~~((?:(?!~~\})[^])*)~~\}/g;
  var MARKLIKE = /\{(?=\+\+|--|~~|>>|==)|~(?=>)|\+(?=\+\})|-(?=-\})|~(?=~\})|<(?=<\})|=(?==\})/g;
  var MARKLIKE_IN_LINE = new RegExp(MARKLIKE.source + '|`(?=``)|~(?=~~)', 'g'); // and a code block's fence
  var LINE_MARK = /^[ \t]*(?:#{1,6}|>|[-*+]|\d{1,9}[.)])[ \t]+/;
  var EDGES = /\{(?:\+\+|--|~~|==)|(?:\+\+|--|~~|==)\}/g;
  var OTHERS = /^(?:Another take|Other takes): ([^]*)$/;
  var MOST_BETWEEN = 4; // a reviewer's marks between a piece and its tag
  var MOST_LINES = 200; // the same for a table or a code block, a line each
  var MOST_STARTS = 24; // places a piece could start at that are tried

  /* The marks a tag is of ---------------------------------------------------------------------- */

  /** Where `what` last starts at or before `at`, no further back than the tag before; -1 when it isn't there. */
  function lastOf(s, what, at) {
    var found = at < s.floor ? -1 : s.src.slice(s.floor, at + what.length).lastIndexOf(what);
    return found === -1 ? -1 : s.floor + found;
  }

  /** Where the line a place is on starts. Places are asked of from the end on, so one line is looked for once. */
  function lineStart(s, at) {
    if (at < s.lineAt || at > s.knownTo) s.lineAt = s.src.lastIndexOf('\n', at - 1) + 1;
    s.knownTo = at;
    return s.lineAt;
  }

  /** The places a piece could end that has its tag, or its next part, at `at`: there, or before a reviewer's comments or additions put between. */
  function endsAt(s, at) {
    var ends = [at];
    while (ends.length <= MOST_BETWEEN) {
      var close = s.src.slice(at - 3, at);
      var from = close === '<<}' ? lastOf(s, '{>>', at - 3) : close === '++}' ? lastOf(s, '{++', at - 3) : -1;
      if (from === -1) break;
      ends.push(from);
      at = from;
    }
    return ends;
  }

  /** The places one of `openers` stands before `end`, the nearest first. */
  function startsOf(s, opener, end) {
    var starts = [];
    for (var at = lastOf(s, opener, end - 6); at !== -1 && starts.length < MOST_STARTS; at = lastOf(s, opener, at - 1)) starts.push(at);
    return starts;
  }

  /** A mark's words as the draft would have them: a quote's own marks out of its lines, a line only wrapped one again. */
  function wordsOf(text) {
    return text.replace(/\n[ \t]*>[ \t]?/g, '\n').replace(/([^\\\n])[ \t]*\n(?!\n)[ \t]*/g, '$1 ');
  }

  /** A text with letters of no meaning where these marks are, each place as it was. */
  function without(text, marks) {
    return marks.reduce(function (out, m) { return out.slice(0, m.start) + APART.repeat(m.end - m.start) + out.slice(m.end); }, text);
  }

  /** The two sides of a replacement, cut at its own ~>, not one in a mark inside it; null when it has none. */
  function sidesOf(inner) {
    var arrow = without(inner, CriticMarks.refusedPlaces(inner).marks).indexOf('~>');
    return arrow === -1 ? null : [inner.slice(0, arrow), inner.slice(arrow + 2)];
  }

  function alone(inner) { return [inner]; }

  /** How a mark that ends so gives a take's first other wording and the one that shows. */
  var CHANGES = {
    '~~}': ['{~~', sidesOf],
    '++}': ['{++', function (inner) { return ['', inner]; }],
    '--}': ['{--', function (inner) { return [inner, '']; }]
  };

  /** The mark each other kind of piece is written as. */
  var MARKS = {
    ghost: ['{--', '--}'], ghosted: ['{--', '--}'], side: ['{>>', '<<}'], margin: ['{>>', '<<}'], outline: ['{>>', '<<}'],
    thought: ['{==', '==}'], text: ['{==', '==}']
  };

  /** Each way the mark that ends at one of `ends` can be read, until `test`(words, start, end) says one is right. */
  function someMark(s, ends, howOf, test) {
    return ends.some(function (end) {
      var how = howOf(s.src.slice(end - 3, end));
      return Boolean(how) && startsOf(s, how[0], end).some(function (start) {
        var words = how[1](s.src.slice(start + 3, end - 3));
        return Boolean(words) && test(words.map(wordsOf), start, end);
      });
    });
  }

  /** A take of the writer's: its change, with the comment that has its third wording and on after it. */
  function someTake(s, tag, test) {
    function change(end, rest, between) {
      return someMark(s, endsAt(s, end), function (close) { return CHANGES[close]; }, function (words, start, to) {
        return test(words.concat(rest), start, s.src.slice(to, end) + between);
      });
    }
    if (tag.of < 3) return change(tag.start, [], '');
    return endsAt(s, tag.start).some(function (end) {
      var start = s.src.slice(end - 3, end) === '<<}' ? lastOf(s, '{>>', end - 3) : -1;
      var others = start === -1 ? null : OTHERS.exec(wordsOf(s.src.slice(start + 3, end - 3)));
      var rest = others ? others[1].split(' | ') : [];
      return rest.length === tag.of - 2 && change(start, rest, s.src.slice(end, tag.start));
    });
  }

  /**
   * A text read once with the marks in it refused, for each of the places in it that its lines start at: what gives the rest of
   * the text from there as it would be with only that read; null where a mark is over the place, which may then read otherwise.
   * Places are asked of from the end on.
   */
  function refusedFrom(text) {
    var seen = CriticMarks.refusedPlaces(text);
    var n = seen.marks.length;
    return function (at) {
      while (n && seen.marks[n - 1].start >= at) n -= 1;
      var before = seen.marks[n - 1];
      if (!before) return seen.text.slice(at);
      return before.end > at ? null : seen.text.slice(before.old.end + at - before.end);
    };
  }

  /** Whether a block with other tags in it, from `start` to `end`, could be a tag's: by how it starts, as typed and with a reviewer's marks refused. The text from `top` on is read once for all of them. */
  function mayHold(s, tag, top, end) {
    var refused = null;
    return function (start) {
      if (CriticTags.mayBeBlock(tag, s.src.slice(start, end))) return true;
      refused = refused || refusedFrom(s.src.slice(top, end));
      var plain = refused(start - top);
      return plain === null || CriticTags.mayBeBlock(tag, plain);
    };
  }

  /** Where the lines above `end` start, the nearest first. */
  function linesAbove(s, end) {
    var starts = [];
    for (var at = end; at > 0 && starts.length < MOST_LINES;) {
      at = s.src.lastIndexOf('\n', at - 1);
      starts.push(at + 1);
    }
    return starts;
  }

  /**
   * The block above a tag on a line of its own: from each line that starts one, the nearest first, then from any line of the paragraph above.
   * Past the tag before, each line would be looked at again for every tag under it: there only one a block could start at is.
   */
  function someBlock(s, tag, test) {
    return endsAt(s, tag.start).some(function (end) {
      if (s.src.slice(end - 2, end) !== '\n\n') return false;
      var starts = linesAbove(s, end - 2);
      var may = mayHold(s, tag, starts[starts.length - 1], end - 2);
      return starts.some(function (start) {
        return (start >= s.floor || may(start)) && test([s.src.slice(start, end - 2)], start, s.src.slice(end, tag.start));
      });
    });
  }

  /** The ways the marks before a tag could be its piece. */
  function someWay(s, tag, test) {
    if (tag.kind === 'take' || tag.kind === 'takes') return someTake(s, tag, test);
    if (tag.kind === 'block') return someBlock(s, tag, test);
    if (!MARKS[tag.kind]) return test([], tag.start, '');
    return someMark(s, endsAt(s, tag.start), function (close) {
      return close === MARKS[tag.kind][1] ? [MARKS[tag.kind][0], alone] : null;
    }, function (words, start, end) { return test(words, start, s.src.slice(end, tag.start)); });
  }

  /** The piece a tag is of: { words, start, between, text, marked }, `between` what a reviewer put before the tag; null when none agrees with it. */
  function pieceOf(s, tag) {
    var found = null;
    someWay(s, tag, function (words, start, between) {
      var is = start >= s.floor || tag.kind === 'block' ? CriticTags.piece(tag, words) : null; // a code block may have tags in it
      if (is) found = Object.assign(is, { words: words, start: start, between: between });
      return Boolean(found);
    });
    return found;
  }

  /* Putting a piece back ----------------------------------------------------------------------- */

  /** What only looks like a mark in the writer's words cut apart, so that no reading takes it for one; a ghost's own marks stay whole. */
  function shield(text, ofLines) {
    var lo = 0;
    function cut(words) { return words.replace(ofLines ? MARKLIKE : MARKLIKE_IN_LINE, '$&' + APART); }
    return Array.from(text.matchAll(GHOSTS)).map(function (m) {
      var before = cut(text.slice(lo, m.index));
      lo = m.index + m[0].length;
      return before + '{~~' + m[1].replace(MARKLIKE_IN_LINE, '$&' + APART).replace(/^\}|\{$/g, function (brace) { return brace === '{' ? brace + APART : APART + brace; }) + '~~}';
    }).join('') + cut(text.slice(lo));
  }

  /** Each token of a text, its kind and its words, a reviewer's marks in them refused. */
  function shapeOf(text, Core) {
    function plain(words) { return CriticMarks.refusedPlaces(words).text; }
    return JSON.stringify(Core.parseInlineTokens(text).map(function (tok) {
      return [tok.kind, tok.active, tok.chordGroup, tok.options ? tok.options.map(plain) : plain(tok.value || tok.text)];
    }));
  }

  function blocksShape(text, Core) {
    return JSON.stringify(Core.readBlocks(text).map(function (b) {
      return Object.assign({}, b, { id: '', variants: b.variants.map(function (v) { return CriticMarks.refusedPlaces(v).text; }) });
    }));
  }

  /** The piece as `put` (text → text) writes it in its place, a reviewer's marks in it, where `shape` is then the same but for them; null where it can't hold them. */
  function putBack(s, piece, ofLines, put, shape) {
    var text = put(piece.text);
    var safe = shield(text, ofLines);
    if (piece.marked === piece.text) return safe;
    var marked = piece.marked === null || safe !== text ? null : put(piece.marked);
    return marked !== null && shape(marked, s.Core) === shape(text, s.Core) ? marked : null;
  }

  /**
   * The start of the line a place is on, and what stands before it there: a block's own mark, `prefix`, and
   * a reviewer's marks, `before`. null when words of the writer's do, or one of those marks is on the block's own.
   */
  function lineOf(s, at) {
    var start = lineStart(s, at);
    var head = s.src.slice(Math.max(start, s.floor), at);
    var seen = CriticMarks.refusedPlaces(head);
    var plain = seen.text.replace(EDGES, '');
    var mark = (LINE_MARK.exec(plain) || [''])[0];
    var from = without(head, seen.marks).replace(EDGES, APART.repeat(3)).indexOf(mark);
    if (plain.slice(mark.length).trim() || from === -1) return null;
    return { start: at - head.length, prefix: mark, before: head.slice(0, from) + head.slice(from + mark.length) };
  }

  /** The same for a block that is whole in its tag: all that is before it on the line, another block's words and mark maybe, stays that. */
  function headOf(s, at) {
    var start = Math.min(at, Math.max(lineStart(s, at), s.floor)); // a code block may have tags in it, the last one read so far among them
    return { start: start, prefix: '', before: s.src.slice(start, at) };
  }

  function isWhole(tag) { return tag.kind === 'block' || tag.kind === 'hidden'; }

  /** A quote's lines each with its mark. */
  function quoted(text, prefix) {
    return prefix.trim() === '>' ? text.replace(/\n/g, '\n> ') : text;
  }

  /** The text of a paragraph's takes, or of a ghosted one, as the working .md has the block. */
  function blockText(tag, prefix, text) {
    var takes = tag.of > 1 ? text.split(CriticTags.BETWEEN) : [text];
    var lines = takes.map(function (words) {
      return prefix + (prefix || !/^#{1,6}$/.test(words) ? quoted(words, prefix) : '\\' + words);
    }).join(CriticTags.BETWEEN);
    if (tag.of > 1) lines = ':::alt' + (tag.at > 1 ? ' [' + tag.at + ']' : '') + '\n' + lines + '\n:::';
    return tag.kind === 'ghosted' ? ':::ghost\n' + lines + '\n:::' : lines;
  }

  /** Text put before what is read so far, which is `s.line`, the rest of its first line, and the lines after it, `s.after`, the last first. */
  function put(s, text) {
    var end = text.indexOf('\n');
    if (end === -1) {
      s.line = text + s.line;
      return;
    }
    s.after.push(text.slice(end) + s.line);
    s.line = text.slice(0, end);
  }

  /** A block whose note of the outline is in it again, at the end of the words that show. */
  function withNote(text, Core) {
    var blocks = Core.readBlocks(text);
    var last = blocks[blocks.length - 1];
    last.variants[last.activeVariant] += NOTED;
    return Core.writeBlocks(blocks);
  }

  /** A block put back on lines of its own; what a reviewer put on its line is a paragraph before it or after. Where it starts; -1 when it can't be. */
  function putBlock(s, tag, piece) {
    var place = isWhole(tag) ? headOf(s, piece.start) : lineOf(s, piece.start);
    var text = place && putBack(s, piece, true, isWhole(tag) ? String : blockText.bind(null, tag, place.prefix), blocksShape);
    if (!text) return -1;
    if (s.line[0] === NOTED) {
      text = withNote(text, s.Core);
      s.line = s.line.slice(1);
    }
    put(s, piece.between);
    if (s.line.trim()) put(s, '\n\n');
    put(s, (place.before.trim() ? place.before + '\n\n' : place.start ? '\n' : '') + text + '\n');
    return place.start;
  }

  /** A paragraph's note of the outline kept apart, the space before it gone. A comment holds no marks: one with some in it isn't the note. */
  function putNoted(s, piece) {
    if (piece.marked !== piece.text) return -1;
    s.notes.unshift(piece.text);
    put(s, NOTED + piece.between);
    return piece.start - (s.src[piece.start - 1] === ' ' ? 1 : 0);
  }

  /** The mark of the quote a piece is in, '' in none: as its own lines say, or, on one line, that line. */
  function quoteOf(s, tag, piece) {
    var own = /\n[ \t]*(>?)/.exec(s.src.slice(piece.start, tag.end));
    return own ? own[1] : /^[ \t]*(>?)/.exec(s.src.slice(lineStart(s, piece.start), piece.start))[1];
  }

  function putWords(s, tag, piece) {
    var prefix = quoteOf(s, tag, piece);
    var text = putBack(s, piece, false, function (text) { return quoted(text, prefix); }, shapeOf);
    if (text === null) return -1;
    put(s, (s.src[piece.start - 1] === '\\' ? APART : '') + text + piece.between); // to the app a ghost after a backslash is one all the same
    return piece.start;
  }

  /** One tag read, where its piece is there: the text from the piece on is then in `s`. */
  function readTag(s, tag) {
    if (tag.end > s.from) return; // in a block put back whole
    put(s, s.src.slice(tag.end, s.from));
    s.from = tag.end;
    var piece = pieceOf(s, tag);
    if (!piece) return;
    var start = tag.kind === 'outline' ? putNoted(s, piece) : CriticTags.OF_LINES[tag.kind] ? putBlock(s, tag, piece) : putWords(s, tag, piece);
    if (start === -1) return;
    s.from = start;
    s.count += 1;
  }

  /** The body of a file with Windows' line ends made plain, its last tag, and what is under the body: { body, all, tail }. */
  function parts(given) {
    var text = given.replace(/\r\n?/g, '\n');
    var body = MdSections.sections(text).body;
    return { body: body, all: CriticTags.findAll(body), tail: text.slice(body.length) };
  }

  /** The body without its last tag, and the blank line before that. */
  function withoutLast(is) {
    return is.all ? is.body.slice(0, is.all.start).replace(/\n+$/, '') + is.body.slice(is.all.end) : is.body;
  }

  /**
   * A file with each tagged piece of the writer's that is there as the working .md has it: { text, print, notes, count }; null for one
   * with no last tag, or with sections under the body. `text` still has the letters that stand in it while a reviewer's marks are read, which
   * tidy() takes out; `print` is what the last tag says of the draft, for printOf(); `notes`, those of the outline, in the order of the letters noted() finds.
   */
  function restore(given, Core) {
    var is = parts(given);
    if (!is.all || is.tail.trim() || STANDS_IN.test(given)) return null; // no export has anything under its body
    return Object.assign(putPieces(withoutLast(is), Core), { print: is.all.print });
  }

  /** The pieces in a text put back: { text, notes, count }, `count` how many. */
  function putPieces(body, Core) {
    var tags = CriticTags.find(body);
    var s = { src: body, Core: Core, from: body.length, floor: 0, lineAt: Infinity, knownTo: 0, line: '', after: [], notes: [], count: 0 };
    for (var i = tags.length - 1; i >= 0; i -= 1) {
      s.floor = i ? tags[i - 1].end : 0;
      readTag(s, tags[i]);
    }
    return { text: s.src.slice(0, s.from) + s.line + s.after.reverse().join(''), notes: s.notes, count: s.count };
  }

  /* Without the tags --------------------------------------------------------------------------- */

  /** What the export wrote for a piece among words before there were tags: read between two letters, so that its own spaces stay. */
  function plainWords(s, tag, piece) {
    var made = Plain.block({ type: 'p', variants: ['x' + piece.text + 'x'] }, s.Core, {}).text;
    return inCell(s, piece.start, quoted(made.slice(1, -1), quoteOf(s, tag, piece)));
  }

  /** Words as a table's cell has them: a bar in a mark is one, and in plain words has a backslash. */
  function inCell(s, at, text) {
    var end = s.src.indexOf('\n', at);
    var row = s.src.slice(lineStart(s, at), end === -1 ? s.src.length : end);
    return /^\|[^]*\|$/.test(row) && text[0] !== '{' ? text.replace(/\\?\|/g, '\\|') : text;
  }

  /** The same for a whole block: its lines, or its words alone where the line's own mark is before them. */
  function plainBlock(s, tag, piece) {
    var prefix = isWhole(tag) ? '' : (lineOf(s, piece.start) || { prefix: '' }).prefix;
    var text = isWhole(tag) ? piece.text : blockText(tag, prefix, piece.text);
    var made = Plain.block(s.Core.readBlocks(text)[0], s.Core, {});
    if (!made) return '';
    return isWhole(tag) ? s.Core.cleanMarkdownOf([made]).trim() : quoted(made.text, prefix);
  }

  function plainly(s, tag, piece) {
    if (tag.kind === 'outline') return '{>>' + Plain.safe(piece.text) + '<<}';
    return CriticTags.OF_LINES[tag.kind] ? plainBlock(s, tag, piece) : plainWords(s, tag, piece);
  }

  /** A piece with a reviewer's marks in it: as it stands, but for a highlight, which is the tag's as the tag is. */
  function markedPlainly(s, tag, piece) {
    var shown = s.src.slice(piece.start, tag.start - piece.between.length);
    return MARKS[tag.kind] && MARKS[tag.kind][0] === '{==' ? shown.slice(3, -3) : shown;
  }

  /** The place of a tag that has nothing to show for it: where it is all there is of its block, the fence or the blank lines that would be left with nothing in them too. */
  function placeOfNothing(s, tag) {
    var fence = '::: {.fullwidth}\n';
    var isAll = s.src.endsWith(fence, tag.start) && s.src.startsWith('\n:::', tag.end);
    var start = isAll ? tag.start - fence.length : tag.start;
    var end = isAll ? tag.end + 4 : tag.end;
    if (start && !s.src.endsWith('\n\n', start)) return { start: start, end: end };
    return { start: start, end: end + /^\n*/.exec(s.src.slice(end, end + 2))[0].length };
  }

  /** Where the highlight that ends at `end` starts, one inside it passed over; -1 when it isn't there. */
  function lightStart(s, end) {
    var depth = 0;
    var edges = Array.from(s.src.slice(s.floor, end).matchAll(/\{==|==\}/g)).reverse();
    var open = edges.find(function (m) {
      depth += m[0] === '==}' ? 1 : -1;
      return !depth;
    });
    return open ? s.floor + open.index : -1;
  }

  /** A tag that its words, typed over, don't fit: it goes, and the highlight the export put before it, and what stands there stays. */
  function withoutTag(s, tag) {
    var end = MARKS[tag.kind] && MARKS[tag.kind][0] === '{==' ? endsAt(s, tag.start).find(function (at) { return s.src.slice(at - 3, at) === '==}'; }) : 0;
    var start = end ? lightStart(s, end) : -1;
    if (start === -1) return Object.assign(placeOfNothing(s, tag), { text: '' });
    return { start: start, end: tag.end, text: s.src.slice(start + 3, end - 3) + s.src.slice(end, tag.start) };
  }

  /** What a tag and its piece were in the file before there were tags, as far as that can be told: { start, end, text }. */
  function beforeTags(s, tag) {
    var piece = tag.kind === 'hidden' || tag.kind === 'bare' ? null : pieceOf(s, tag);
    if (!piece) return withoutTag(s, tag);
    if (piece.start < s.floor) return { start: tag.start, end: tag.end, text: '' }; // a code block with tags in it
    var text = piece.marked === piece.text ? plainly(s, tag, piece) : markedPlainly(s, tag, piece);
    if (tag.kind === 'block' && piece.between) text = text.trimEnd() + '\n\n';
    return { start: piece.start, end: tag.end, text: text + piece.between };
  }

  /** Whether there is a tag of the export's in a text, outside its code blocks; or it ends in an export's last tag, where a fence was typed or lost above. */
  function isTagged(given) {
    if (given.indexOf('{>>wo:') === -1) return false;
    var is = parts(given);
    return Boolean(is.all && !is.body.slice(is.all.end).trim()) || tagsOutside(is).length > 0;
  }

  /** Those of these tags that are in none of the body's code blocks. */
  function outside(is, tags) {
    var fences = CriticMarks.fencesIn(is.body);
    return tags.filter(function (tag) {
      return !fences.some(function (f) { return f[0] <= tag.start && tag.end <= f[1]; });
    });
  }

  function tagsOutside(is) {
    return outside(is, CriticTags.find(is.body).concat(is.all || []));
  }

  /**
   * A file as it was written before there were tags, as far as that can be told. Every tag outside a code block goes. Where its piece is
   * beside it, that is put as the export wrote it then: a new thought its words alone, a ghosted table left out. Where
   * it isn't, or was typed over, what stands there stays, and what only the tag has is gone, as it never was in such a file.
   */
  function strip(given, Core) {
    var is = parts(given);
    var tags = outside(is, CriticTags.find(is.body).concat(CriticTags.findEnds(is.body))).sort(function (a, b) { return b.start - a.start; });
    var isLast = function (tag) { return Boolean(is.all) && tag.start === is.all.start; };
    var hasLast = tags.some(isLast);
    var to = is.body.length;
    var kept = [];
    var s = { src: is.body, Core: Core, floor: 0, lineAt: Infinity, knownTo: 0 };
    tags.forEach(function (tag, i) {
      s.floor = i + 1 < tags.length ? tags[i + 1].end : 0;
      if (isLast(tag) || tag.end > to) return;
      var was = beforeTags(s, tag);
      kept.push(was.text + is.body.slice(Math.min(was.end, to), to));
      to = was.start;
    });
    kept.push(is.body.slice(0, to));
    var body = kept.reverse().join('');
    return (hasLast ? withoutLast({ body: body, all: CriticTags.findAll(body) }) : body) + is.tail;
  }

  /* What a draft is ---------------------------------------------------------------------------- */

  /** What tells one draft from any other: its blocks as they are stored, but for their ids, and the notes of its outline, `text` with a letter where each is. */
  function printOf(text, notes, Core) {
    var blocks = Core.readBlocks(text);
    var stored = Core.readBlocks(tidy(text)).map(function (b) { return Object.assign({}, b, { id: '' }); });
    return CriticTags.check([JSON.stringify(stored), JSON.stringify(noted(blocks, notes))]);
  }

  /** The working .md of a draft's blocks with a letter where each of its outline's notes is: { text, notes }, `byId` those by their block. */
  function withNotes(blocks, byId, Core) {
    var notes = [];
    return {
      text: Core.writeBlocks(blocks.map(function (b) {
        if (!byId[b.id]) return b;
        notes.push(byId[b.id]);
        return Object.assign({}, b, { variants: b.variants.map(function (v, i) {
          return i === (b.activeVariant || 0) ? v.replace(/^#{1,6}$/, '\\$&') + NOTED : v; // a paragraph of one sign is written so
        }) });
      })),
      notes: notes
    };
  }

  /** A text without the letters that stood in it. */
  function tidy(text) {
    return text.replace(/[\uE017\uE018]/g, '');
  }

  /** The outline's notes with the paragraphs they are of: { block, note } each, `block` which of these blocks it is. */
  function noted(blocks, notes) {
    var places = [];
    blocks.forEach(function (b, i) {
      for (var n = b.variants.join('').split(NOTED).length - 1; n > 0; n -= 1) places.push(i);
    });
    return notes.slice(0, places.length).map(function (note, k) { return { block: places[k], note: note }; });
  }

  var WriteOnCriticOwn = { isTag: CriticTags.isTag, isTagged: isTagged, noted: noted, printOf: printOf, putPieces: putPieces, restore: restore, strip: strip, tidy: tidy, withNotes: withNotes };

  root.WriteOnCriticOwn = WriteOnCriticOwn;
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = WriteOnCriticOwn;
  }
})(typeof globalThis !== 'undefined' ? globalThis : this);
