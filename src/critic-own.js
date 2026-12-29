/*
 * The writer's own pieces found again in a CriticMarkup file (stream #259, slice K8; docs/adr/0092). The
 * export puts a tag after each take, ghost and note of the writer's (src/critic-tags.js). Before a file
 * is read for a reviewer's marks (src/critic-read.js), each piece whose tag agrees with it is put back
 * as the working .md has it, so what is read next is what the reviewer would have marked up in the
 * draft itself: the piece is the writer's there, and no mark. A tag that doesn't agree, changed or moved or
 * by itself, is left as it is, and so are the marks beside it: a change like any other. A reviewer's
 * mark inside a piece stays where it was typed when the piece holds it there, and goes to the end of the text in a code
 * block, every letter of it, when it can't. Pure: Core is passed in; text in, text out.
 */
(function (root) {
  'use strict';

  var CriticMarks = root.WriteOnCriticMarks || require('./critic-marks.js');
  var CriticTags = root.WriteOnCriticTags || require('./critic-tags.js');
  var Formats = root.WriteOnFormats || require('./md-formats.js');
  var Tables = root.WriteOnTables || require('./tables.js');
  var MdSections = root.WriteOnMdSections || require('./md-sections.js');

  var APART = '\uE017'; // cuts what only looks like a mark in the writer's words, while a reviewer's are read
  var NOTED = '\uE018'; // where a paragraph's note of the outline was
  var TAG_AT = '\uE019'; // round a tag's number, while the writer's code is looked for
  var WHOLE = '\uE01A'; // round a block put back, whose own code is no concern of what is after it
  var WHOLE_ONES = /\uE01A[^\uE01A]*\uE01A/g;
  var NUMBERED = /\uE019(\d+)\uE019/g;
  var HAS_NOTE = /^(?:\uE019\d+\uE019)?\uE018/;
  var STANDS_IN = /[\uE010-\uE01A]/;
  var GHOSTS = /\{~~((?:(?!~~\})[^])*)~~\}/g;
  var MARKLIKE = /\{(?=\+\+|--|~~|>>|==)|~(?=>)|\+(?=\+\})|-(?=-\})|~(?=~\})|<(?=<\})|=(?==\})/g;
  var MARKLIKE_IN_LINE = new RegExp(MARKLIKE.source + '|`(?=``)|~(?=~~)', 'g'); // and a code block's fence
  var LINE_MARK = /^[ \t]*(?:#{1,6}|>|[-*+]|\d{1,9}[.)])[ \t]+/;
  var EDGES = /\{(?:\+\+|--|~~|==)|(?:\+\+|--|~~|==)\}/g;
  var MARK_ENDS = { // the rest of a mark round a piece, after its tag, by how it opened
    '{--': /^(?:\uE019\d+\uE019)?--\}/, '{==': /^(?:\uE019\d+\uE019)?==\}/, '{++': /^(?:\uE019\d+\uE019)?\+\+\}/,
    '{~~': /^(?:\uE019\d+\uE019)?~>(?:(?!~~\}|\{)[^])*~~\}/
  };
  var OTHERS = /^(?:Another take|Other takes): ([^]*)$/;
  var MOST_BETWEEN = 4; // a reviewer's marks between a piece and its tag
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

  /** The ways the marks before a tag could be its piece. */
  function someWay(s, tag, test) {
    if (tag.kind === 'take' || tag.kind === 'takes') return someTake(s, tag, test);
    if (!MARKS[tag.kind]) return test([], tag.start, '');
    return someMark(s, endsAt(s, tag.start), function (close) {
      return close === MARKS[tag.kind][1] ? [MARKS[tag.kind][0], alone] : null;
    }, function (words, start, end) { return test(words, start, s.src.slice(end, tag.start)); });
  }

  /** The piece a tag is of: { words, start, between, text, marked }, `between` what a reviewer put before the tag; null when none agrees with it. */
  function pieceOf(s, tag) {
    var found = null;
    someWay(s, tag, function (words, start, between) {
      var is = start >= s.floor ? CriticTags.piece(tag, words) : null;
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

  /** The last few words of the writer's before a place, on its line. */
  function wordsBefore(s, at) {
    var head = s.src.slice(Math.max(lineStart(s, at), at - 400), at);
    return /(?:[^ \n]+ +){0,6}[^ \n]*$/.exec(CriticMarks.refusedPlaces(head).text)[0];
  }

  /** A piece with a reviewer's marks in it, as it stood in the file, sent to the end of the text (`s.sent`), after the words before it, so that the writer can find the place. */
  function sendAway(s, piece) {
    s.sent.unshift({
      text: wordsBefore(s, piece.start) + s.src.slice(piece.start, s.end - piece.between.length),
      marks: piece.words.reduce(function (n, words) { return n + CriticMarks.count(CriticMarks.refusedPlaces(words).marks); }, 0)
    });
  }

  /** The piece as `put` (text → text) writes it in its place, a reviewer's marks in it where `shape` is then the same but for them, else sent away. */
  function putBack(s, piece, ofLines, put, shape) {
    var text = put(piece.text);
    var safe = shield(text, ofLines);
    if (piece.marked === piece.text) return safe;
    var marked = piece.marked === null || safe !== text ? null : put(piece.marked);
    if (marked !== null && shape(marked, s.Core) === shape(text, s.Core)) return marked;
    sendAway(s, piece);
    return safe;
  }

  /**
   * The start of the line a place is on, and what stands before it there: a block's own mark, `prefix`, and
   * a reviewer's marks, `before`; `cut`, how many marks there are when one of them is on that mark, which is still the writer's:
   * they then go to the end. null when words of the writer's stand there: a block of the draft's has a line of its own.
   */
  function lineOf(s, at) {
    var start = lineStart(s, at);
    var head = s.src.slice(Math.max(start, s.floor), at);
    var seen = CriticMarks.refusedPlaces(head);
    var plain = seen.text.replace(EDGES, '');
    var mark = (LINE_MARK.exec(plain) || [''])[0];
    if (plain.slice(mark.length).trim()) return null;
    var from = without(head, seen.marks).replace(EDGES, APART.repeat(3)).indexOf(mark);
    var place = { start: at - head.length, prefix: mark, before: '', cut: 0, head: head };
    if (from === -1) place.cut = CriticMarks.count(seen.marks) + (seen.text.match(EDGES) || []).length;
    else place.before = head.slice(0, from) + head.slice(from + mark.length);
    return place;
  }

  /** A text with letters of no meaning where these marks are, each place as it was. */
  function without(text, marks) {
    return marks.reduce(function (out, m) { return out.slice(0, m.start) + APART.repeat(m.end - m.start) + out.slice(m.end); }, text);
  }

  /** The same for a block that is whole in its tag: all that is before it on the line, another block's words and mark maybe, stays that. */
  function headOf(s, at) {
    var start = Math.max(lineStart(s, at), s.floor);
    return { start: start, prefix: '', before: s.src.slice(start, at), cut: 0 };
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

  /** The end of a mark that opened in a line's own mark, where it is straight after the tag: taken off the line, so that the mark goes whole. */
  function restOfMark(s, head) {
    var open = (CriticMarks.refusedPlaces(head).text.match(EDGES) || []).pop();
    var end = open && MARK_ENDS[open] ? MARK_ENDS[open].exec(s.line) : null;
    if (!end) return '';
    s.line = s.line.slice(end[0].length);
    return end[0].replace(NUMBERED, '');
  }

  /** A block put back on lines of its own; what a reviewer put on its line is a paragraph before it or after. */
  function putBlock(s, tag, piece) {
    var place = isWhole(tag) ? headOf(s, piece.start) : lineOf(s, piece.start);
    var text = putBack(s, piece, true, isWhole(tag) ? String : blockText.bind(null, tag, place.prefix), blocksShape);
    if (place.cut) s.sent.unshift({ text: place.head + s.src.slice(piece.start, s.end - piece.between.length) + restOfMark(s, place.head), marks: place.cut });
    if (HAS_NOTE.test(s.line)) {
      text = withNote(text, s.Core);
      s.line = s.line.replace(NOTED, '');
    }
    put(s, piece.between);
    if (s.line.replace(NUMBERED, '').trim()) put(s, '\n\n');
    put(s, (place.before.trim() ? place.before + '\n\n' : place.start ? '\n' : '') + WHOLE + text + WHOLE + '\n');
    return place.start;
  }

  /* A block that is shown and has a tag with all of it ------------------------------------------ */

  /** A block's text as the export shows it above its tag: its wording that shows, a table's cells as they settle. */
  function shownOf(b, Core) {
    var raw = b.variants[Math.max(0, Math.min(b.activeVariant || 0, b.variants.length - 1))];
    var text = b.type === 'table' ? Tables.map(raw, function (cell) { return Core.resolveInlineClean(cell); }) : raw;
    return Core.formatBlockWithPrefix(b.type, text, null, b);
  }

  /** What the block in a tag shows, or null for a tag that has none. */
  function shownIn(tag, Core) {
    var is = tag.kind === 'block' ? CriticTags.piece(tag, []) : null;
    return is && shownOf(Core.readBlocks(is.text)[0], Core);
  }

  /** Every place `block` stands in a text, whole, on lines of its own but for a reviewer's marks. */
  function placesOf(body, block) {
    var places = [];
    for (var at = body.indexOf(block); at !== -1; at = body.indexOf(block, at + 1)) {
      if (!/[^\n}+\-~=]$/.test(body.slice(0, at)) && !/^[^\n{+\-~=]/.test(body.slice(at + block.length, at + block.length + 1))) places.push(at);
    }
    return places;
  }

  /** Where the block of each such tag ends that has it elsewhere than straight above it: { tag, at } each. */
  function strays(body, Core) {
    var taken = {};
    return CriticTags.find(body).reduce(function (all, tag) {
      var block = shownIn(tag, Core);
      if (!block) return all;
      var over = tag.start - 2 - block.length;
      if (body.slice(over < 0 ? tag.start : over, tag.start) === block + '\n\n') {
        taken[over] = true;
        return all;
      }
      var free = placesOf(body, block).filter(function (at) { return !taken[at] && (at > tag.end || at + block.length <= tag.start); });
      var at = free.filter(function (at) { return at < tag.start; }).pop();
      if (at === undefined) at = free[0];
      if (at === undefined) return all;
      taken[at] = true;
      return all.concat({ tag: tag, at: at + block.length });
    }, []);
  }

  /** Each tag of a block put straight after that, where it stands as it was shown but the tag isn't there: what a reviewer put between them comes after both. */
  function together(body, Core) {
    var changes = [];
    strays(body, Core).forEach(function (one) {
      changes.push({ at: one.at, to: one.at, text: '\n\n' + body.slice(one.tag.start, one.tag.end) + (body[one.at] === undefined ? '' : '\n\n') });
      changes.push({ at: one.tag.start, to: one.tag.end, text: '' });
    });
    var lo = 0;
    return changes.sort(function (a, b) { return a.at - b.at; }).map(function (change) {
      var before = body.slice(lo, change.at);
      lo = change.to;
      return before + change.text;
    }).join('') + body.slice(lo);
  }

  /** The lines of a block that say something. */
  function saying(text) {
    return text.split('\n').map(function (line) { return line.trim(); }).filter(function (line) { return /[\p{L}\p{N}]/u.test(line); });
  }

  /** What a reviewer made of a block, at the end of this text: as many paragraphs as that has, from the first with a line of it in; '' where fewer than a third of its lines are there. */
  function copyAt(text, block) {
    var lines = saying(block);
    function has(part) { return lines.filter(function (line) { return part.indexOf(line) !== -1; }).length; }
    var parts = text.split(/(?<=\n[ \t]*\n)/).slice(-block.split(/\n[ \t]*\n/).length);
    while (parts.length && !has(parts[0])) parts.shift();
    var from = text.length - parts.join('').length;
    var fence = CriticMarks.fencesIn(text).filter(function (f) { return f[0] < from && from < f[1]; })[0]; // never half a code block
    var copy = text.slice(fence ? text.lastIndexOf('\n', fence[0] - 1) + 1 : from);
    return copy && has(copy) * 3 >= lines.length ? copy : '';
  }

  /** The block a tag is of, as it stands above it: { start, words }, with a reviewer's marks in it, or changed by hand; or, where there is none, the tag's own place and no words. */
  function blockOver(s, tag, block) {
    var above = s.src.slice(s.floor, tag.start).replace(/\s+$/, '');
    var words = above.slice(-block.length) === block ? block : refusedTo(above, block) || copyAt(above, block);
    return words ? { start: s.floor + above.length - words.length, words: words } : { start: tag.start, words: '' };
  }

  /** The end of a text, from the start of a line, that is this block once a reviewer's marks in it are refused; '' when none is. */
  function refusedTo(text, block) {
    var tries = 0;
    for (var at = text.length - block.length; at >= 0 && tries < MOST_STARTS; tries += 1) {
      var from = text.lastIndexOf('\n', at - 1) + 1;
      if (CriticMarks.refusedPlaces(text.slice(from)).text === block) return text.slice(from);
      at = from - 1;
    }
    return '';
  }

  /**
   * A block that is shown put back from its tag, which has it whole. As it was shown, or with marks it can hold,
   * it is there with those; else the writer's is put there, and what stood there goes to the end.
   */
  function putShown(s, tag, piece) {
    var block = shownIn(tag, s.Core);
    var over = blockOver(s, tag, block);
    if (over.words !== block) {
      piece.marked = CriticTags.round(over.words, block, piece.text);
      piece.words = [over.words];
    }
    if (over.words !== block && CriticMarks.refusedPlaces(over.words).text !== block) {
      piece.marked = piece.text;
      s.remade += 1;
      if (over.words) s.sent.unshift({ text: over.words, marks: CriticMarks.count(CriticMarks.refusedPlaces(over.words).marks) });
    }
    piece.start = over.start;
    piece.between = over.words ? '\n\n' : '';
    return putBlock(s, tag, piece);
  }

  /** A paragraph's note of the outline kept apart, the space before it gone; pasted, the comment it was. */
  function putNoted(s, piece) {
    if (s.pasted) {
      put(s, s.src.slice(piece.start, s.end));
      return piece.start;
    }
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
    var escaped = s.src[piece.start - 1] === '\\' ? APART : ''; // to the app a ghost after a backslash is one all the same
    put(s, escaped + putBack(s, piece, false, function (text) { return quoted(text, prefix); }, shapeOf) + piece.between);
    return piece.start;
  }

  /** One tag numbered, and read, where its piece is there: the text from the piece on is then in `s`. */
  function readTag(s, tag, i) {
    if (tag.end > s.from) return;
    put(s, TAG_AT + i + TAG_AT + s.src.slice(tag.end, s.from));
    s.from = tag.end;
    var piece = pieceOf(s, tag);
    if (!piece || (CriticTags.OF_LINES[tag.kind] && !isWhole(tag) && !lineOf(s, piece.start))) return;
    s.end = tag.start;
    s.from = tag.kind === 'outline' ? putNoted(s, piece) : tag.kind === 'block' ? putShown(s, tag, piece) : CriticTags.OF_LINES[tag.kind] ? putBlock(s, tag, piece) : putWords(s, tag, piece);
    s.read += 1;
  }

  /** The body with these tags read: { out, read, sent, notes }, each one numbered in `out`. */
  function readTags(body, tags, Core, pasted) {
    var s = { src: body, Core: Core, pasted: pasted, from: body.length, floor: 0, lineAt: Infinity, knownTo: 0, line: '', after: [], sent: [], notes: [], read: 0, remade: 0 };
    for (var i = tags.length - 1; i >= 0; i -= 1) {
      s.floor = i ? tags[i - 1].end : 0;
      readTag(s, tags[i], i);
    }
    return Object.assign(s, { out: s.src.slice(0, s.from) + s.line + s.after.reverse().join('') });
  }

  /** Which of a text's numbered tags are in a code block. */
  function inCode(text) {
    var found = {};
    CriticMarks.fencesIn(text).forEach(function (f) {
      Array.from(text.slice(f[0], f[1]).matchAll(NUMBERED)).forEach(function (m) { found[m[1]] = true; });
    });
    return found;
  }

  /** Which numbered tags turned out to be in the writer's code: with a reviewer's marks refused, since one can cut a fence, and as they stand. */
  function codeTags(read) {
    var out = read.replace(WHOLE_ONES, '');
    var typed = inCode(out);
    var refused = Object.keys(typed).length ? inCode(CriticMarks.refusedPlaces(out).text) : {};
    return Object.keys(typed).reduce(function (both, i) {
      both[i] = refused[i];
      return both;
    }, {});
  }

  /** Whether the last code block of a text is closed. */
  function isClosed(text) {
    var last = CriticMarks.fencesIn(text).pop();
    return Boolean(last) && (last[1] < text.length || /\n {0,3}(?:`{3,}|~{3,})[ \t]*$/.test(text));
  }

  /** The body with its last tag, and the blank line before that, gone: a number in its place. */
  function withoutLast(body, all, number) {
    return all ? body.slice(0, all.start).replace(/\n\n+$/, all.end < body.length ? '\n' : '') + TAG_AT + number + TAG_AT + body.slice(all.end).replace(/^\n$/, '') : body;
  }

  /** The body's tags read, and the last, `all`; those in the writer's code are left out, and it is read again without them. */
  function readBody(body, Core, pasted) {
    var all = CriticTags.findAll(body);
    var tags = CriticTags.find(body);
    var cut = withoutLast(body, all, tags.length);
    var found = CriticTags.find(cut);
    var s = readTags(cut, found, Core, pasted);
    var code = codeTags(s.out);
    // Where every tag is there, those in code are there because a reviewer's words broke a fence; but a whole export in a code block is code.
    if (all && !CriticTags.amiss(all, found) && !(code[tags.length] && isClosed(s.out))) code = {};
    var outside = found.filter(function (_, i) { return !code[i]; });
    if (code[tags.length]) {
      all = null;
      outside = tags.filter(function (_, i) { return !code[i]; });
    }
    if (outside.length < tags.length) s = readTags(all ? cut : body, outside, Core, pasted);
    return Object.assign(s, { all: all, tags: outside });
  }

  /** What doesn't add up between the tags a file has and those it was written with: null when all is well. With no last tag, as in part of a file pasted, nothing can be said to. */
  function tallyOf(all, tags) {
    if (all) return CriticTags.amiss(all, tags);
    return tags.length ? { wrote: null, has: tags.length, missing: {} } : null;
  }

  /**
   * A file with every tagged piece of the writer's as the working .md has it: { text, tags, read, sent, notes, tally, untagged }.
   * `text` still has the letters that stand in it while a reviewer's marks are read, which tidy() takes
   * out; `tags` is how many there were and `read` how many of them agreed with a piece; `sent`, a reviewer's marks
   * no piece could hold, for putSent(); `notes`, those of the outline, in the order of the letters noted() finds. `pasted`, those are left as comments.
   * `remade`, how many shown blocks were put back from their tags since what stood there was no longer them;
   * `tally` says what doesn't add up, and `untagged` how many blocks were written with no tags.
   */
  function restore(given, Core, pasted) {
    var as = { text: given, tags: 0, read: 0, sent: [], notes: [], tally: null, untagged: 0, remade: 0 };
    if (given.indexOf('{>>wo:') === -1 || STANDS_IN.test(given)) return as;
    var text = given.replace(/\r\n?/g, '\n');
    var body = MdSections.sections(text).body;
    var s = readBody(together(body, Core), Core, pasted);
    var tally = tallyOf(s.all, s.tags);
    if (!s.all && !s.read) return Object.assign(as, { tags: s.tags.length, tally: tally });
    return {
      text: s.out.replace(NUMBERED, '').split(WHOLE).join('') + text.slice(body.length), tags: s.tags.length, read: s.read, sent: s.sent, notes: s.notes, remade: s.remade,
      tally: tally, untagged: (s.all && s.all.counts.untagged) || 0
    };
  }

  /** The marks no piece could hold put under the text, each in a code block of its own; above it where the text's own code never closes. */
  function putSent(text, sent, Core) {
    if (!sent.length) return text;
    var body = MdSections.sections(text).body;
    var blocks = sent.map(function (one) { return Formats.fence(one.text); }).join('\n\n');
    var under = body.replace(/\n+$/, '') + '\n\n' + blocks + '\n';
    var last = Core.parseWorkingMarkdown(under).blocks.pop();
    return (last.variants[0] === sent[sent.length - 1].text ? under : blocks + '\n\n' + body) + text.slice(body.length);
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

  var WriteOnCriticOwn = { isTag: CriticTags.isTag, restore: restore, putSent: putSent, shownOf: shownOf, tidy: tidy, noted: noted };

  root.WriteOnCriticOwn = WriteOnCriticOwn;
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = WriteOnCriticOwn;
  }
})(typeof globalThis !== 'undefined' ? globalThis : this);
