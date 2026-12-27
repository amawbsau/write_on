/*
 * Write_On reads a reviewer's CriticMarkup (stream #259, slice K5: EN-05; docs/adr/0079). The marks
 * become what the app already has, so nothing new is stored: words added are a take with nothing as
 * its other ({ || >added}), words replaced a take of the two ({old || >new}), words struck ghosted
 * ({~~struck~~}), a comment a margin note, a highlight its words with a margin note. src/critic-markup.js
 * writes the same marks out. A mark over several paragraphs is one in each. What a take can't hold (a
 * brace, ||, code, a table) stays in the text as words, and is counted. Code, maths and the sections
 * under the draft's body are left as they are. settle() takes or refuses all that a reading made.
 * Pure: Core is passed in; text and blocks in, text and blocks out.
 */
(function (root) {
  'use strict';

  var Formats = root.WriteOnFormats || require('./md-formats.js');
  var MdSections = root.WriteOnMdSections || require('./md-sections.js');
  var Notes = root.WriteOnNotes || require('./notes.js');
  var Tables = root.WriteOnTables || require('./tables.js');

  var CLOSES = { '{++': '++}', '{--': '--}', '{~~': '~~}', '{>>': '<<}', '{==': '==}' };
  var OPENER = /\{(?:\+\+|--|~~|>>|==)/;
  // Read whole, so that a mark in one is not a reviewer's: an escape, a code span, maths.
  var ATOM = /\\[\s\S]|(`+)(?!`)[^\n]*?[^`\n]\1(?!`)|`+|\$\$[\s\S]+?\$\$|\$(?!\s)(?:\\.|[^$\\\n])+?(?<!\s|\\)\$(?!\d)/y;
  var PREFIX = /^([ \t]*(?:(?:#{1,6}|>|[-*+]|\d{1,9}[.)])[ \t]+)+)(.*)$/;
  // A line no take or ghost can stand round: code, a table's row, a ::: fence, a rule.
  var WHOLE = /^ {0,3}(?:`{3}|~{3}|\||:::|([-*_])(?:[ \t]*\1){2,}[ \t]*$)/;
  var MORE_TAKES = /^(?:Another take|Other takes): ([\s\S]+)$/; // as the export writes a take's others
  var LAST_WORD = /[^\s{}|[\]()*_~`$\\]+$/;
  var UNHELD = 'The reviewer added the words before this';
  var MARKED = 'The reviewer highlighted the words before this';

  /* Making the pieces ---------------------------------------------------------------------- */

  /** A take of `options` with the second showing, as Markdown; null when a take can't hold them. */
  function takeOf(options, Core) {
    var md = Core.serializeInlineTokens([{ kind: 'alt', options: options, active: 1 }]);
    var read = Core.parseInlineTokens(md);
    var same = read.length === 1 && read[0].kind === 'alt' && read[0].active === 1 && !read[0].chordGroup &&
      JSON.stringify(read[0].options) === JSON.stringify(options);
    return same ? md : null;
  }

  function spaced(words) {
    var m = /^(\s*)([\s\S]*?)(\s*)$/.exec(words);
    return { lead: m[1], core: m[2], trail: m[3] };
  }

  function putNote(s, text) {
    var note = Notes.clean(text);
    if (note) s.out += Notes.markup('margin', note);
  }

  function putTake(s, options, md) {
    s.made.push({ kind: 'alt', options: options });
    s.changes += 1;
    s.out += md;
    s.lastTake = s.out.length; // where it ends, for "Another take: …" straight after
  }

  function strike(s, words) {
    var w = spaced(words);
    s.made.push({ kind: 'ghost', text: w.core });
    s.changes += 1;
    s.out += w.lead + '{~~' + w.core + '~~}' + w.trail;
  }

  function add(s, words) {
    var w = spaced(words);
    var options = ['', w.core];
    var md = takeOf(options, s.Core);
    s.out += w.lead;
    if (md) putTake(s, options, md);
    else {
      s.out += w.core;
      putNote(s, UNHELD);
      s.plain += 1;
    }
    s.out += w.trail;
  }

  /** The two wordings of a replacement: a space only one starts with is kept in it, with the word before. */
  function wordings(s, old, now) {
    var a = spaced(old);
    var b = spaced(now);
    var word = a.lead === b.lead ? null : LAST_WORD.exec(s.out);
    if (!word) {
      s.out += a.lead || b.lead;
      return { options: [a.core, b.core], trail: b.trail };
    }
    s.out = s.out.slice(0, -word[0].length);
    return { options: [word[0] + a.lead + a.core, word[0] + b.lead + b.core], trail: b.trail };
  }

  function replace(s, old, now) {
    var before = s.out;
    var two = wordings(s, old, now);
    var md = takeOf(two.options, s.Core);
    if (md) {
      putTake(s, two.options, md);
      s.out += two.trail;
      return;
    }
    s.out = before;
    strike(s, old);
    add(s, now);
  }

  /* A mark over lines ------------------------------------------------------------------------ */

  function joinSoft(above, line) {
    var hard = /(?:\\| {2,})$/.test(above);
    return above.replace(/(?:\\|\s+)$/, '') + (hard ? '\\\n' : ' ') + line.trim();
  }

  /** The words of a mark, a piece for each paragraph, heading or item: { gap, prefix, words }, and the line ends after the last. */
  function piecesOf(inner, atStart) {
    var pieces = [];
    var gap = '';
    var open = null;
    inner.split('\n').forEach(function (line, i) {
      var said = (i > 0 || atStart ? PREFIX.exec(line) : null) || ['', '', line];
      if (open && line.trim() && !said[1]) {
        open.words = joinSoft(open.words, line);
        return;
      }
      if (i) gap += '\n';
      open = null;
      if (!line.trim()) return;
      open = { gap: gap, prefix: said[1], words: said[2] };
      pieces.push(open);
      gap = '';
    });
    return { pieces: pieces, tail: gap };
  }

  function atLineStart(s) {
    return /(?:^|\n)[ \t]*$/.test(s.out.slice(-40));
  }

  function hasWhole(inner, atStart) {
    return inner.split('\n').some(function (line, i) { return (i > 0 || atStart) && WHOLE.test(line); });
  }

  /** The words of a mark put in, `put` to each piece of them; whole and as words where a piece holds code or a table. */
  function eachPiece(s, inner, put) {
    var atStart = atLineStart(s);
    if (!inner.trim()) {
      s.out += inner; // a space or a line end alone: nothing to choose between
    } else if (hasWhole(inner, atStart)) {
      s.out += inner;
      s.plain += 1;
    } else {
      var read = piecesOf(inner, atStart);
      read.pieces.forEach(function (p) {
        s.out += p.gap + p.prefix;
        put(s, p.words);
      });
      s.out += read.tail;
    }
  }

  function readReplaced(s, inner) {
    var arrow = inner.indexOf('~>');
    var old = inner.slice(0, arrow);
    var now = inner.slice(arrow + 2);
    var atStart = atLineStart(s);
    var one = [old, now].map(function (side) { return hasWhole(side, atStart) ? { pieces: [] } : piecesOf(side, atStart); });
    var a = one[0].pieces;
    var b = one[1].pieces;
    if (a.length === 1 && b.length === 1 && a[0].prefix === b[0].prefix) {
      s.out += a[0].gap + a[0].prefix;
      replace(s, a[0].words, b[0].words);
      return;
    }
    eachPiece(s, old, strike);
    if (old.trim() && now.trim()) s.out += atStart ? '\n\n' : ' ';
    eachPiece(s, now, add);
  }

  /** "Another take: …" straight after a take, as the export writes one with more than two: they are its takes again. */
  function moreTakes(s, text) {
    var m = MORE_TAKES.exec(text);
    if (!m || s.lastTake !== s.out.length) return false;
    var last = s.made[s.made.length - 1];
    var options = last.options.concat(m[1].split(' | '));
    var md = takeOf(options, s.Core);
    if (!md) return false;
    s.out = s.out.slice(0, -takeOf(last.options, s.Core).length) + md;
    last.options = options;
    return true;
  }

  var READ = {
    '{++': function (s, inner) { eachPiece(s, inner, add); },
    '{--': function (s, inner) { eachPiece(s, inner, strike); },
    '{~~': readReplaced,
    '{>>': function (s, inner) {
      if (moreTakes(s, inner)) return;
      putNote(s, inner);
      s.comments += 1;
    },
    '{==': function (s, inner, next) {
      var w = spaced(inner);
      s.out += w.lead + w.core;
      if (next.slice(0, 3) !== '{>>') {
        putNote(s, MARKED);
        s.comments += 1;
      }
      s.out += w.trail;
    }
  };

  /* Going through the text ------------------------------------------------------------------- */

  /** A fenced code block that starts at `at`, whole; '' when none does. */
  function fenceAt(s, at) {
    if (at > 0 && s.src[at - 1] !== '\n') return '';
    var end = s.src.indexOf('\n', at);
    var open = Formats.fenceOpen(s.src.slice(at, end === -1 ? undefined : end));
    if (!open) return '';
    var from = at;
    while (end !== -1) {
      from = end + 1;
      end = s.src.indexOf('\n', from);
      if (Formats.closesFence(open, s.src.slice(from, end === -1 ? undefined : end))) break;
    }
    return s.src.slice(at, end === -1 ? undefined : end);
  }

  /** The reviewer's mark at `at`: { open, inner, end }; null when none is there, or it never closes. */
  function markAt(s, at) {
    var open = s.src.slice(at, at + 3);
    if (!Object.prototype.hasOwnProperty.call(CLOSES, open) || s.unclosed[open]) return null;
    var close = s.src.indexOf(CLOSES[open], at + 3);
    if (close === -1) {
      s.unclosed[open] = true;
      return null;
    }
    var inner = s.src.slice(at + 3, close);
    return inner.indexOf(open) === -1 ? { open: open, inner: inner, end: close + 3 } : null;
  }

  function atomAt(s, at) {
    ATOM.lastIndex = at;
    var m = ATOM.exec(s.src);
    return m ? m[0] : s.src[at];
  }

  /** What is at `at` read or copied; where reading goes on. */
  function step(s, at) {
    var mark = markAt(s, at);
    if (!mark) {
      var kept = fenceAt(s, at) || atomAt(s, at);
      s.out += kept;
      return at + kept.length;
    }
    if (mark.open === '{~~' && mark.inner.indexOf('~>') === -1) s.out += s.src.slice(at, mark.end); // the app's own ghosted words
    else READ[mark.open](s, mark.inner, s.src.slice(mark.end, mark.end + 3));
    return mark.end;
  }

  /**
   * A text with a reviewer's marks as the working .md has them: { text, made, changes, comments,
   * plain }. `made` is each take and ghost it made, for settle(); `plain` counts what is in the text
   * as words, because a take couldn't hold it. Text with no marks comes back as it was.
   */
  function read(text, Core) {
    var raw = String(text == null ? '' : text);
    var s = { src: '', out: '', made: [], changes: 0, comments: 0, plain: 0, lastTake: -1, unclosed: {}, Core: Core };
    var given = raw.replace(/\r\n?/g, '\n');
    if (OPENER.test(given)) s.src = MdSections.sections(given).body;
    var at = 0;
    while (at < s.src.length) at = step(s, at);
    return { text: s.out !== s.src ? s.out + given.slice(s.src.length) : raw, made: s.made, changes: s.changes, comments: s.comments, plain: s.plain };
  }

  /** Whether a reading found a reviewer's marks. */
  function found(review) {
    return review.changes + review.comments + review.plain > 0;
  }

  /* All at once ------------------------------------------------------------------------------- */

  function keyOf(piece) {
    return JSON.stringify(piece.kind === 'ghost' ? piece.text : piece.options);
  }

  /** The words a piece leaves: the reviewer's when `taken`, else the writer's. */
  function left(tok, taken) {
    if (tok.kind === 'ghost') return taken ? '' : tok.text;
    return tok.options[taken ? 1 : 0];
  }

  /**
   * The draft's blocks with every take and ghost in `made` that is still there settled: the
   * reviewer's words when `taken`, the writer's when not: { blocks, count }. All else is as it was;
   * a paragraph left with no words goes.
   */
  function settle(blocks, made, taken, Core) {
    var ours = {};
    var count = 0;
    made.forEach(function (piece) { ours[keyOf(piece)] = true; });

    function isOurs(tok) {
      return (tok.kind === 'ghost' || tok.kind === 'alt') && Boolean(ours[keyOf(tok)]);
    }
    function settled(md) {
      var tokens = Core.parseInlineTokens(md);
      var n = tokens.filter(isOurs).length;
      count += n;
      if (!n) return md;
      return Core.joinPieces(tokens.map(function (tok) { return isOurs(tok) ? left(tok, taken) : Core.serializeInlineTokens([tok]); }));
    }
    function inBlock(b) {
      if (b.type === 'code') return b;
      var variants = b.variants.map(function (md) {
        if (b.type !== 'table') return settled(md);
        return OPENS_PIECE.test(md) ? Tables.map(md, settled) : md;
      });
      return Object.assign({}, b, { variants: variants });
    }
    var out = blocks.map(inBlock).filter(function (b, i) {
      return b.variants.join('').trim() !== '' || blocks[i].variants.join('').trim() === '';
    });
    return { blocks: out.length ? out : [Core.createBlock('p', [''])], count: count };
  }

  var OPENS_PIECE = /\{(?:~~|[^}]*\|\|)/;

  /* In words ----------------------------------------------------------------------------------- */

  function plural(n, one) {
    return n + ' ' + one + (n === 1 ? '' : 's');
  }

  /** What a reading brought in, for the writer. */
  function words(review) {
    var parts = [];
    if (review.changes) parts.push(plural(review.changes, 'change'));
    if (review.comments) parts.push(plural(review.comments, 'comment'));
    var said = 'A reviewer’s marks are in this draft' + (parts.length ? ': ' + parts.join(' and ') + '.' : '.');
    if (review.changes) said += ' Each change is a take or ghosted words: click one to choose.';
    if (review.comments) said += ' Comments are margin notes; delete them before you publish.';
    if (review.plain) said += ' ' + plural(review.plain, 'change') + ' couldn’t be a take, so ' + (review.plain === 1 ? 'its' : 'their') + ' words are in the text.';
    return said;
  }

  function settledWords(count, taken) {
    return (taken ? 'Took ' : 'Refused ') + plural(count, 'change');
  }

  var WriteOnCriticRead = { read: read, found: found, settle: settle, words: words, settledWords: settledWords };

  root.WriteOnCriticRead = WriteOnCriticRead;
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = WriteOnCriticRead;
  }
})(typeof globalThis !== 'undefined' ? globalThis : this);
