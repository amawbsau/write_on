/*
 * Write_On reads a reviewer's CriticMarkup (stream #259, slice K5: EN-05; docs/adr/0079). The marks
 * become what the app already has, so nothing new is stored: words added are a take with nothing as
 * its other ({ || >added}), words replaced a take of the two ({old || >new}), words struck ghosted
 * ({~~struck~~}), a comment a margin note, a highlight its words with a margin note. src/critic-markup.js
 * writes the same marks out. Only marks that open and close in balance are read; anything else is text,
 * as typed. Each is tried where it stands: taken, it must leave the reviewer's words, and refused, the
 * writer's (src/review-marks.js settles them). One that can't, or that holds marks of its own, is left
 * as typed and counted. Code, maths and the sections under the draft's body are left as they are.
 * Pure: Core is passed in; text in, text out.
 */
(function (root) {
  'use strict';

  var Formats = root.WriteOnFormats || require('./md-formats.js');
  var Marks = root.WriteOnReviewMarks || require('./review-marks.js');
  var MdSections = root.WriteOnMdSections || require('./md-sections.js');
  var Notes = root.WriteOnNotes || require('./notes.js');
  var Tables = root.WriteOnTables || require('./tables.js');

  var CLOSES = { '{++': '++}', '{--': '--}', '{~~': '~~}', '{>>': '<<}', '{==': '==}' };
  var OPENER = /\{(?:\+\+|--|~~|>>|==)/;
  var STANDS_IN = /[\uE010\uE011]/;
  // An opener or a closer. One followed straight by a brace, or after one, is text: {--} is a dash in TeX, {{-- a template's.
  var EDGE = /\{(?:\+\+|--|~~|>>|==)\}|(?<!\{)(\{(?:\+\+|--|~~|>>|==))|(\+\+|--|~~|<<|==)\}/y;
  // Read whole, so that a mark in one is not a reviewer's: an escape, a code span, maths.
  var ATOM = /\\[\s\S]|(`+)(?!`)[^\n]*?[^`\n]\1(?!`)|`+|\$\$[\s\S]+?\$\$|\$(?!\s)(?:\\.|[^$\\\n])+?(?<!\s|\\)\$(?!\d)/y;
  var PREFIX = /^([ \t]*(?:(?:#{1,6}|>|[-*+]|\d{1,9}[.)])[ \t]+)+)(.*)$/;
  // A line no take or ghost can stand round: code, a table's row, a ::: fence, a rule.
  var WHOLE = /^ {0,3}(?:`{3}|~{3}|\||:::|([-*_])(?:[ \t]*\1){2,}[ \t]*$)/;
  var MORE_TAKES = /^(?:Another take|Other takes): ([\s\S]+)$/; // as the export writes a take's others
  var LAST_WORD = /[^\s{}|[\]()*_~`$\\\uE010\uE011]{1,60}$/;
  var NEXT_WORD = /^[^\s{}|[\]()*_~`$\\]{1,60}/;
  var MARKED = 'The reviewer highlighted the words before this';

  /* Finding the marks ------------------------------------------------------------------------ */

  /** A fenced code block that starts at `at`, whole; '' when none does. */
  function fenceAt(src, at) {
    if (at > 0 && src[at - 1] !== '\n') return '';
    var end = src.indexOf('\n', at);
    var open = Formats.fenceOpen(src.slice(at, end === -1 ? undefined : end));
    if (!open) return '';
    while (end !== -1) {
      var from = end + 1;
      end = src.indexOf('\n', from);
      if (Formats.closesFence(open, src.slice(from, end === -1 ? undefined : end))) break;
    }
    return src.slice(at, end === -1 ? undefined : end);
  }

  /** Code, maths or an escape at `at`; '' when there is none. Maths on a line can't hold half a mark: two prices are not maths. */
  function atomAt(src, at) {
    ATOM.lastIndex = at;
    var m = ATOM.exec(src);
    if (!m) return '';
    var halves = /^\$(?!\$)/.test(m[0]) && /\{(?:\+\+|--|~~|>>|==)|(?:\+\+|--|~~|<<|==)\}/.test(m[0].replace(/\{(?:\+\+|--|~~|>>|==)\}/g, ''));
    return halves ? '' : m[0];
  }

  function edgeAt(src, at) {
    EDGE.lastIndex = at;
    return EDGE.exec(src);
  }

  /** The closer `close` met with the marks in `open`: the innermost one closed; with another left open inside it, all of that is text. */
  function closeOne(open, close, end) {
    if (!open.some(function (m) { return CLOSES[m.open] === close; })) return null;
    for (var i = open.length - 1; i >= 0; i -= 1) {
      if (CLOSES[open[i].open] === close) {
        var mark = i === open.length - 1 && end > open[i].start + 6 ? Object.assign(open[i], { end: end }) : null;
        open.length = i;
        return mark;
      }
    }
    return null;
  }

  /** Every mark that opens and closes in balance, outermost only, in order: { open, start, end, nested }. */
  function marksIn(src) {
    var open = [];
    var marks = [];
    var at = 0;
    function edge(m) {
      var top = open[open.length - 1];
      var inComment = Boolean(top) && top.open === '{>>';
      if (m[1] && !inComment) open.push({ open: m[1], start: at, nested: 0 });
      if (!m[2] || (inComment && m[2] !== '<<')) return;
      var mark = closeOne(open, m[0], at + 3);
      if (!mark) return;
      while (marks.length && marks[marks.length - 1].start > mark.start) mark.nested += marks.pop().nested + 1;
      marks.push(mark);
    }
    while (at < src.length) {
      var m = edgeAt(src, at);
      if (m) edge(m);
      at += m ? m[0].length : (fenceAt(src, at) || atomAt(src, at) || src[at]).length;
    }
    return marks;
  }

  /** A highlight that can come off its words: they end in nothing that would change what stands after them. */
  function comesOff(src, m) {
    return m.open === '{==' && /[^\s{\\`$]\s*==\}$/.test(src.slice(m.start + 3, m.end));
  }

  /** Highlights taken off their words, a comment left in the place of one that has none: { src, marks }. */
  function withoutHighlights(src) {
    var marks = marksIn(src);
    while (marks.some(function (m) { return comesOff(src, m); })) {
      src = marks.reduceRight(function (text, m) {
        if (!comesOff(src, m)) return text;
        var said = text.slice(m.end, m.end + 3) === '{>>' ? '' : '{>>' + MARKED + '<<}';
        var words = text.slice(m.start + 3, m.end - 3);
        var core = words.replace(/\s+$/, '');
        return text.slice(0, m.start) + core + said + words.slice(core.length) + text.slice(m.end);
      }, src);
      marks = marksIn(src);
    }
    return { src: src, marks: marks };
  }

  /** Whether the app's own notation holds the mark: a take, a note or a link's address round it. Such a mark is left. */
  function heldByOwn(src, mark, others) {
    var from = src.lastIndexOf('\n\n', mark.start) + 1;
    var to = src.indexOf('\n\n', mark.end);
    var line = src.slice(from, to === -1 ? src.length : to);
    others.forEach(function (m) {
      if (m.end <= from || m.start >= from + line.length) return;
      var a = Math.max(0, m.start - from);
      line = line.slice(0, a) + 'x'.repeat(m.end - from - a) + line.slice(m.end - from);
    });
    var at = mark.start - from;
    var bare = line.slice(0, at) + '\uE012' + line.slice(at + 1);
    return bare.indexOf('{') !== -1 || bare.indexOf('[') !== -1 ? bare : '';
  }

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
    s.made += 1;
    s.out += Marks.MARK + md;
    s.lastTake = { end: s.out.length, options: options };
  }

  function strike(s, words) {
    var w = spaced(words);
    s.made += 1;
    s.out += w.lead + Marks.MARK + '{~~' + w.core + '~~}' + w.trail;
  }

  function add(s, words) {
    var w = spaced(words);
    var options = ['', w.core];
    var md = takeOf(options, s.Core);
    s.out += w.lead;
    if (md) putTake(s, options, md);
    else {
      s.made += 1;
      s.ghosted += 1;
      s.out += Marks.ADDED + '{~~' + w.core + '~~}';
      putNote(s, Marks.UNHELD);
    }
    s.out += w.trail;
  }

  /** One take of the two; ghosted words and an addition where no take can hold them, or (`s.loose`) where only one has a space at its edge. */
  function replace(s, old, now) {
    var a = spaced(old);
    var b = spaced(now);
    var even = a.lead === b.lead && a.trail === b.trail;
    if (!even) s.uneven = true;
    var md = even ? takeOf([a.core, b.core], s.Core) : null;
    if (!md) {
      strike(s, old);
      add(s, now);
      return;
    }
    s.out += a.lead;
    putTake(s, [a.core, b.core], md);
    s.out += a.trail;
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

  /** Whether code, a table's row, a fence or a rule is among the words: no piece can stand round one. */
  function holdsWhole(inner, atStart) {
    return inner.split('\n').some(function (line, i) { return (i > 0 || atStart) && WHOLE.test(line); });
  }

  function eachPiece(s, inner, put) {
    var read = piecesOf(inner, atLineStart(s));
    read.pieces.forEach(function (p) {
      s.out += p.gap + p.prefix;
      put(s, p.words);
    });
    s.out += read.tail;
  }

  function putReplaced(s, old, now) {
    var atStart = atLineStart(s);
    var a = piecesOf(old, atStart).pieces;
    var b = piecesOf(now, atStart).pieces;
    if (a.length === 1 && b.length === 1 && a[0].prefix === b[0].prefix) {
      s.out += a[0].gap + a[0].prefix;
      replace(s, a[0].words, b[0].words);
      return;
    }
    eachPiece(s, old, strike);
    s.out += atStart ? '\n\n' : ' ';
    eachPiece(s, now, add);
  }

  /** "Another take: …" straight after a take, as the export writes one with more than two: they are its takes again. */
  function moreTakes(s, text) {
    var m = MORE_TAKES.exec(text);
    if (!m || !s.lastTake || s.lastTake.end !== s.out.length) return false;
    var was = s.lastTake.options;
    var options = was.concat(m[1].split(' | '));
    var md = takeOf(options, s.Core);
    if (!md) return false;
    s.out = s.out.slice(0, -takeOf(was, s.Core).length) + md;
    s.lastTake = { end: s.out.length, options: options };
    return true;
  }

  function putComment(s, text) {
    if (moreTakes(s, text)) return;
    putNote(s, text);
    s.comments += 1;
  }

  /* Marks that touch, read together ---------------------------------------------------------- */

  /** What a mark says: the words before it and after it, or a comment. */
  function meaning(src, m) {
    var inner = src.slice(m.start + 3, m.end - 3);
    if (m.open === '{>>') return { old: '', now: '', comment: inner };
    if (m.open === '{++') return { old: '', now: inner };
    if (m.open === '{--') return { old: inner, now: '' };
    var arrow = inner.indexOf('~>');
    return { old: inner.slice(0, arrow), now: inner.slice(arrow + 2) };
  }

  /** The words of touching marks on one side: 'old', the writer's, or 'now', the reviewer's. */
  function joined(said, side) {
    return said.map(function (w) { return w[side]; }).join('');
  }

  /** Each mark as a piece of its own. False when one of them can't be. */
  function apart(s, said) {
    return said.every(function (w) {
      if (w.comment !== undefined) {
        putComment(s, w.comment);
        return true;
      }
      var sides = [w.old, w.now].filter(Boolean);
      var atStart = atLineStart(s);
      if (sides.some(function (side) { return !side.trim() || holdsWhole(side, atStart); })) return false;
      if (!w.old) eachPiece(s, w.now, add);
      else if (!w.now) eachPiece(s, w.old, strike);
      else putReplaced(s, w.old, w.now);
      return s.loose || !s.uneven;
    });
  }

  /** The marks as one take, with the word they touch before it (`front`) and after it (`back`) in both wordings. */
  function together(s, said, front, back) {
    var all = function (side) { return joined(said, side); };
    var options = [front + all('old') + back, front + all('now') + back].map(function (words) { return words.replace(/[ \t]*\n[ \t]*/g, ' '); });
    var blocks = ['old', 'now'].some(function (side) { return /\n[ \t]*\n/.test(all(side)) || holdsWhole(all(side), !front && atLineStart(s)); });
    var md = blocks ? null : takeOf(options, s.Core);
    if (!md) return false;
    if (front) s.out = s.out.slice(0, -front.length);
    putTake(s, options, md);
    said.forEach(function (w) { if (w.comment !== undefined) putComment(s, w.comment); });
    return true;
  }

  /** The words of some blocks, their marks and the space a gap leaves before a stop aside, to compare. */
  function wordsOf(blocks, Core) {
    return blocks.map(function (b) {
      return Core.stripMarkdownFormatting(b.variants.map(function (v) {
        return b.type === 'table' ? Tables.plain(v, Core.resolveInlineClean) : Core.resolveInlineClean(v);
      }).join(' ')).trim();
    }).filter(function (t) { return !/^(?:#{1,6}|>|[-*+]|\d{1,9}[.)])?$/.test(t); }).join(' ')
      .replace(/[*_`]/g, '').replace(/\s+/g, ' ').replace(/ (?=[,.;:?!)])/g, '').trim();
  }

  /** Whether `text`, settled each way, has the words a reader of the marks would come to. */
  function comesOut(text, sides, Core) {
    var marked = Core.parseWorkingMarkdown(text).blocks;
    var blocks = Core.parseWorkingMarkdown(Marks.strip(text)).blocks;
    var held = Marks.claim(blocks, marked, Core);
    if (Marks.count(held) !== text.length - Marks.strip(text).length) return false;
    return [false, true].every(function (taken, i) {
      return wordsOf(Marks.settle(blocks, held, taken, Core).blocks, Core) === wordsOf(Core.parseWorkingMarkdown(sides[i]).blocks, Core);
    });
  }

  /** The words a group of marks stands between: the end of its line so far, and the start of what follows. */
  function around(s, end) {
    var line = s.out.slice(s.out.lastIndexOf('\n') + 1);
    var tail = /[^{}[\]]{0,80}$/.exec(line)[0];
    var next = /^[^{}[\]`$]{0,40}/.exec(s.src.slice(end, end + 40))[0];
    return { tail: tail, lead: tail.length < line.length ? 'x' : '', next: next, more: end + next.length < s.src.length ? 'x' : '' };
  }

  var KEPT = ['out', 'made', 'ghosted', 'comments', 'lastTake'];

  /** The group tried as `make` puts it. Whether it stands; when not, all is as it was. */
  function attempt(s, said, place, make) {
    var was = KEPT.map(function (k) { return s[k]; });
    var base = s.out.length - place.tail.length;
    s.taken = '';
    s.uneven = false;
    if (make()) {
      var text = place.lead + s.out.slice(base) + place.next.slice(s.taken.length) + place.more;
      var sides = ['old', 'now'].map(function (side) {
        return place.lead + place.tail + joined(said, side) + place.next + place.more;
      });
      if (comesOut(text, sides, s.Core)) return true;
    }
    KEPT.forEach(function (k, i) { s[k] = was[i]; });
    s.taken = '';
    return false;
  }

  /** The marks from `first` to `last` read, or left as typed; where reading goes on. */
  function readGroup(s, group, end) {
    var said = group.map(function (m) { return meaning(s.src, m); });
    var place = around(s, end);
    var front = (LAST_WORD.exec(place.tail) || [''])[0];
    var back = (NEXT_WORD.exec(place.next) || [''])[0];
    var ways = [function () { return apart(s, said); }].concat([['', ''], [front, ''], ['', back], [front, back]].map(function (pair) {
      return function () {
        s.taken = pair[1];
        return together(s, said, pair[0], pair[1]);
      };
    }), function () {
      s.loose = true;
      return apart(s, said);
    });
    s.loose = false;
    if (ways.some(function (make) { return attempt(s, said, place, make); })) {
      put(s, group[0].start, joined(said, 'old') + s.taken, joined(said, 'now') + s.taken);
      return end + s.taken.length;
    }
    return leave(s, group, end);
  }

  function marksOf(group) {
    return group.reduce(function (n, m) { return n + 1 + m.nested; }, 0);
  }

  /** What each side has of the text up to a group at `start`, and of the group itself. */
  function put(s, start, old, now) {
    s.sides[0] += s.src.slice(s.at, start) + old;
    s.sides[1] += s.src.slice(s.at, start) + now;
  }

  /** Marks left as they were typed, and counted. */
  function leave(s, group, end) {
    var typed = s.src.slice(group[0].start, end);
    s.plain += marksOf(group);
    s.out += typed;
    put(s, group[0].start, typed, typed);
    return end;
  }

  /* Going through the text ------------------------------------------------------------------- */

  /** The app's own ghosted words, {~~so~~}, are no reviewer's. */
  function isOwnGhost(src, m) {
    return m.open === '{~~' && src.slice(m.start, m.end).indexOf('~>') === -1;
  }

  function isInOwn(s, m, marks) {
    var bare = heldByOwn(s.src, m, marks);
    return Boolean(bare) && s.Core.parseInlineTokens(bare).some(function (tok) {
      return tok.kind !== 'text' && tok.kind !== 'newthought' && JSON.stringify(tok).indexOf('\uE012') !== -1;
    });
  }

  /** The marks in runs that touch, each read as one: a mark holding others, or held by the app's own notation, stands alone. */
  function groupsOf(s, marks) {
    var groups = [];
    marks.forEach(function (m) {
      var last = groups[groups.length - 1];
      var kept = m.nested > 0 || m.open === '{==' || isInOwn(s, m, marks);
      if (last && last.end === m.start && !last.kept && !kept) {
        last.marks.push(m);
        last.end = m.end;
      } else {
        groups.push({ marks: [m], end: m.end, kept: kept });
      }
    });
    return groups;
  }

  function readBody(s, body) {
    var found = withoutHighlights(body);
    s.src = found.src;
    var marks = found.marks.filter(function (m) { return m.nested || !isOwnGhost(s.src, m); });
    groupsOf(s, marks).forEach(function (g) {
      s.out += s.src.slice(s.at, g.marks[0].start);
      s.at = g.kept ? leave(s, g.marks, g.end) : readGroup(s, g.marks, g.end);
    });
    var rest = s.src.slice(s.at);
    s.out += rest;
    if (!s.made || comesOut(s.out, [s.sides[0] + rest, s.sides[1] + rest], s.Core)) return;
    // Together they don't come out as each did alone: none is read.
    Object.assign(s, { out: body, made: 0, ghosted: 0, comments: 0, plain: marksOf(marks) });
  }

  /**
   * A text with a reviewer's marks as the working .md has them: { text, marked, changes, comments,
   * ghosted, plain }. `marked` is the text with each piece marked for src/review-marks.js, never for
   * a draft; `ghosted` counts additions no take could hold; `plain`, marks left as they were typed.
   * Text with no marks comes back as it was.
   */
  function read(text, Core) {
    var raw = String(text == null ? '' : text);
    var s = { src: '', out: '', made: 0, ghosted: 0, comments: 0, plain: 0, at: 0, sides: ['', ''], lastTake: null, taken: '', Core: Core };
    var given = raw.replace(/\r\n?/g, '\n');
    var body = OPENER.test(given) && !STANDS_IN.test(given) ? MdSections.sections(given).body : '';
    readBody(s, body);
    var changed = s.out !== body;
    var marked = changed ? s.out + given.slice(body.length) : raw;
    return { text: changed ? Marks.strip(marked) : raw, marked: marked, changes: s.made, comments: s.comments, ghosted: s.ghosted, plain: s.plain };
  }

  /** Whether a reading found a reviewer's marks. */
  function found(review) {
    return review.changes + review.comments + review.plain > 0;
  }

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
    if (review.ghosted) said += ' ' + plural(review.ghosted, 'addition') + ' no take can hold ' + (review.ghosted === 1 ? 'is' : 'are') + ' ghosted, with a note beside.';
    if (review.comments) said += ' Comments are margin notes; delete them before you publish.';
    if (review.plain) said += ' ' + plural(review.plain, 'mark') + ' couldn’t be read, so ' + (review.plain === 1 ? 'it is' : 'they are') + ' in the text as typed.';
    return said;
  }

  function settledWords(count, taken) {
    return (taken ? 'Took ' : 'Refused ') + plural(count, 'change');
  }

  var WriteOnCriticRead = { read: read, found: found, words: words, settledWords: settledWords };

  root.WriteOnCriticRead = WriteOnCriticRead;
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = WriteOnCriticRead;
  }
})(typeof globalThis !== 'undefined' ? globalThis : this);
