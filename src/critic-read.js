/*
 * Write_On reads a reviewer's CriticMarkup (stream #259, slice K7: EN-05; docs/adr/0079). The marks
 * become what the app already has, so nothing new is stored: words added are a take with nothing as
 * its other ({ || >added}), words replaced a take of the two ({old || >new}), words struck ghosted
 * ({~~struck~~}), a comment a margin note, a highlight its words with a margin note. src/critic-markup.js
 * writes the same marks out; src/critic-marks.js finds them, and src/critic-place.js says where one is left. A mark is read only where it comes out
 * exactly: refused, it must leave the writer's text, and taken, the reviewer's, to the letter and in the
 * same kinds of paragraph, nothing set aside but the notes made (src/review-marks.js). It is asked of
 * each stretch between blank lines, then of the whole text, and a mark that fails is left as typed and
 * counted. Pure: Core is passed in; text in, text out.
 */
(function (root) {
  'use strict';

  var CriticMarks = root.WriteOnCriticMarks || require('./critic-marks.js');
  var CriticOwn = root.WriteOnCriticOwn || require('./critic-own.js');
  var CriticPlace = root.WriteOnCriticPlace || require('./critic-place.js');
  var Marks = root.WriteOnReviewMarks || require('./review-marks.js');
  var MdSections = root.WriteOnMdSections || require('./md-sections.js');
  var Notes = root.WriteOnNotes || require('./notes.js');
  var Tables = root.WriteOnTables || require('./tables.js');

  var OPENER = /\{(?:\+\+|--|~~|>>|==)/;
  var STANDS_IN = /[\uE010-\uE015]/;
  var HELD = '\uE015'; // in the place of a mark, while what the app's own notation holds is looked for
  var PREFIX = /^([ \t]*(?:(?:#{1,6}|>|[-*+]|\d{1,9}[.)])[ \t]+)+)(.*)$/;
  var NEXT_ITEM = /^\s*(?:\{(?:\+\+|--|~~|==)\s*)*(?:[-*+]|\d{1,9}[.)])[ \t]/;
  var LAST_WORD = /[^\s{}|[\]()*_~`$\\]{1,60}$/;
  var NEXT_WORD = /^[^\s{}|[\]()*_~`$\\]{1,60}/;
  var MARKED = 'The words before this were highlighted';
  var WORDINGS = /\{>>(?:Another take|Other takes): /; // how the export writes a take's third wording and on
  var MOST_IN_ONE = 12; // marks looked for one by one in a stretch that doesn't come out, then the rest is left
  var LONG = 40000; // letters in a stretch where only one is looked for
  var MOST_STRETCHES = 8; // the same for stretches, in the text
  var NOTES = /\uE012[^\uE012]*\uE012/g; // a note made for the reviewer, with the marks round it
  var MOST_LEFT = 4; // stretches left one by one when the whole, looked at last, isn't what it should be

  /* Making the pieces ---------------------------------------------------------------------- */

  /** What a group of marks is made into, as it is made: its text, and what is in it. `before` is the text it stands after. */
  function making(before, loose, Core) {
    return { before: before, loose: loose, Core: Core, out: '', made: 0, comments: 0, notes: 0, uneven: false, fails: false };
  }

  /** A take of `options` with the second showing, as Markdown; null when a take can't hold them. */
  function takeOf(options, Core) {
    var md = Core.serializeInlineTokens([{ kind: 'alt', options: options, active: 1 }]);
    var read = Core.parseInlineTokens(md);
    var same = read.length === 1 && read[0].kind === 'alt' && read[0].active === 1 && !read[0].chordGroup &&
      JSON.stringify(read[0].options) === JSON.stringify(options);
    return same ? md : null;
  }

  function spaced(words) {
    var core = words.trim();
    var lead = words.length - words.trimStart().length;
    return { lead: words.slice(0, lead), core: core, trail: words.slice(lead + core.length) };
  }

  function noteOf(text) {
    return Marks.NOTE + Notes.markup('margin', text) + Marks.NOTE;
  }

  function putNote(s, text) {
    s.notes += 1;
    s.out += noteOf(text);
  }

  function putTake(s, md, whole) {
    s.made += 1;
    s.out += (whole ? Marks.MARK_WHOLE : Marks.MARK) + md;
  }

  function strike(s, words, whole) {
    s.made += 1;
    s.out += (whole ? Marks.MARK_WHOLE : Marks.MARK) + '{~~' + words + '~~}';
  }

  function add(s, words, whole) {
    var options = ['', words];
    var md = takeOf(options, s.Core);
    if (md) {
      putTake(s, md, whole);
      return;
    }
    s.fails = true;
  }

  /** One take of the two; ghosted words and an addition where one can't hold them, or (`s.loose`) where only one has a space at its edge. */
  function replace(s, old, now, whole) {
    var a = spaced(old);
    var b = spaced(now);
    var even = a.lead === b.lead && a.trail === b.trail;
    if (!even) s.uneven = true;
    var md = even ? takeOf([a.core, b.core], s.Core) : null;
    if (!md) {
      strike(s, old, whole);
      add(s, now, whole);
      return;
    }
    s.out += a.lead;
    putTake(s, md, whole);
    s.out += a.trail;
  }

  /* A mark over lines ------------------------------------------------------------------------ */

  function joinSoft(above, line) {
    var hard = /(?:\\| {2,})$/.test(above);
    return above.trimEnd().replace(/\\$/, '') + (hard ? '\\\n' : ' ') + line.trim();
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
    return /(?:^|\n)[ \t]*$/.test((s.before + s.out).slice(-40));
  }

  function eachPiece(s, inner, put) {
    var read = piecesOf(inner, atLineStart(s));
    read.pieces.forEach(function (p) {
      s.out += p.gap + p.prefix;
      put(s, p.words, Boolean(p.prefix));
    });
    s.out += read.tail;
  }

  function putReplaced(s, old, now) {
    var atStart = atLineStart(s);
    var a = piecesOf(old, atStart).pieces;
    var b = piecesOf(now, atStart).pieces;
    if (a.length === 1 && b.length === 1 && a[0].prefix === b[0].prefix) {
      s.out += a[0].gap + a[0].prefix;
      replace(s, a[0].words, b[0].words, Boolean(a[0].prefix));
      return;
    }
    eachPiece(s, old, strike);
    s.out += atStart ? '\n\n' : ' ';
    eachPiece(s, now, add);
  }

  /** A comment as a margin note, whatever it says. False when it says nothing, so that there is none to make. */
  function putComment(s, text) {
    var note = Notes.clean(text);
    if (!note) return false;
    putNote(s, note);
    s.comments += 1;
    return true;
  }

  /* Marks that touch, read together ---------------------------------------------------------- */

  /** The words of touching marks on one side: 'old', the writer's, or 'now', the reviewer's. */
  function joined(said, side) {
    return said.map(function (w) { return w[side]; }).join('');
  }

  /** Each mark as a piece of its own. False when one of them can't be. */
  function apart(s, said) {
    return said.every(function (w) {
      if (w.comment !== undefined) return putComment(s, w.comment);
      if ([w.old, w.now].some(function (side) { return side && !side.trim(); })) return false;
      if (!w.old) eachPiece(s, w.now, add);
      else if (!w.now) eachPiece(s, w.old, strike);
      else putReplaced(s, w.old, w.now);
      return !s.fails && (s.loose || !s.uneven);
    });
  }

  /** The marks as one take, with the word they touch before it (`front`) and after it (`back`) in both wordings. */
  function together(s, said, front, back) {
    var options = ['old', 'now'].map(function (side) { return (front + joined(said, side) + back).replace(/[ \t]*\n[ \t]*/g, ' '); });
    var md = options[0] === options[1] ? null : takeOf(options, s.Core);
    if (!md) return false;
    putTake(s, md, false);
    return said.every(function (w) { return w.comment === undefined || putComment(s, w.comment); });
  }

  /* What the marks stand for in the text -------------------------------------------------------- */

  /**
   * A unit is what is read or left as one: marks that touch (`said`), or a highlight with the units in
   * it. { start, end } is where its marks are, { from, to } what it covers once made, a word beside it
   * taken in; `read` its text and the two sides, or null while it is left. `left` is null while it is
   * left as typed where it is, or { at, text, old }, on lines of its own (src/critic-place.js). One that
   * is `kept` is never tried.
   */
  function unitOf(m, kept, inside) {
    return {
      marks: [m], start: m.start, end: m.end, kept: kept, plain: kept, inside: inside, read: null, waits: false, left: null,
      joins: m.open !== '{==' && !kept
    };
  }

  function isRead(u) {
    return Boolean(u.read) && !u.plain && !u.waits;
  }

  /** The text from `lo` to `hi`, its units as they are read, or left: `side` is 'out', 'old' or 'now'. */
  function textOf(s, lo, hi, units, side) {
    var parts = [];
    units.forEach(function (u) {
      if (isRead(u)) return void parts.push({ from: u.read.from, to: u.read.to, text: u.read[side] });
      if (u.left) parts.push({ from: u.left.at, to: u.left.at, text: u.left.text }, { from: u.start, to: u.end, text: u.left.old });
    });
    parts.sort(function (a, b) { return a.from - b.from || a.to - b.to; });
    return parts.map(function (part) {
      var before = s.src.slice(lo, part.from);
      lo = part.to;
      return before + part.text;
    }).join('') + s.src.slice(lo, hi);
  }

  /** How many there are of `what` in the units that are read. */
  function tally(units, what) {
    return units.reduce(function (n, u) { return n + (isRead(u) ? u.read[what] : 0); }, 0);
  }

  function blocksOf(text, Core) {
    return Core.parseWorkingMarkdown(text).blocks;
  }

  /** Whether a table's own cells hold every piece and note of the block, none cut in two by a pipe, in each of its takes. */
  function cellsHold(block, Core) {
    function held(md) { return Core.parseInlineTokens(md).filter(function (tok) { return tok.kind !== 'text'; }).length; }
    return block.type !== 'table' || block.variants.every(function (md) {
      var cells = Tables.parse(md).rows.reduce(function (all, row) { return all.concat(row); }, []);
      return cells.reduce(function (n, cell) { return n + held(cell); }, 0) === held(md);
    });
  }

  /** Whether no note of the reviewer's is a cell of its own, after a row's last pipe, nor in the dashes that make it a table, in any take: `block` still has the marks round those. */
  function rowsHold(block) {
    return block.type !== 'table' || block.variants.every(function (md) {
      if (md.indexOf(Marks.NOTE) === -1) return true;
      return Tables.isTable(Marks.strip(md)) === Tables.isTable(md.replace(NOTES, '')) && md.split('\n').every(function (line) {
        return (Tables.rowCells(line) || []).length === (Tables.rowCells(line.replace(NOTES, '')) || []).length;
      });
    });
  }

  /** Whether the marks that stand in `marked` leave it, once taken out, the text it is with them, block for block, each a block that is read again as it is. */
  function readsAlike(blocks, marked) {
    return blocks.length === marked.length && blocks.every(function (b, i) {
      var held = JSON.stringify(marked[i].variants) !== JSON.stringify(b.variants);
      return b.type === marked[i].type && !(held && Marks.turnsInto(b)) && b.variants.every(function (v, k) { return v === Marks.strip(marked[i].variants[k] || ''); });
    });
  }

  /**
   * Whether `marked`, with `made` pieces and `notes` notes of the reviewer's in it, is exactly what the
   * marks say: settled each way, the blocks each side comes to, to the letter, but for those notes; and
   * whether, those notes in it, it is read again as it is once saved.
   */
  function comesOut(asRead, sidesRead, made, notes, Core) {
    // As the draft will have it: the letters that keep the writer's own pieces apart meanwhile are no part of that.
    var marked = CriticOwn.tidy(asRead);
    var sides = sidesRead.map(CriticOwn.tidy);
    var theirs = blocksOf(marked, Core);
    var blocks = blocksOf(Marks.strip(marked), Core);
    var held = Marks.claim(blocks, theirs, Core);
    var flags = Marks.notesIn(theirs, Core);
    var noted = flags.reduce(function (n, list) { return n + list.filter(Boolean).length; }, 0);
    if (Marks.count(held) !== made || noted !== notes || !readsAlike(blocks, theirs)) return false;
    var meant = sides.map(function (side) { return blocksOf(side, Core); });
    // Only text that is itself read again as it is once saved can be asked to stay so.
    var steady = meant.map(function (side) { return Marks.reloads(side, Core); });
    return theirs.every(rowsHold) && blocks.every(function (b) { return cellsHold(b, Core); }) && (!steady[0] || !steady[1] || Marks.reloads(blocks, Core)) && [false, true].every(function (taken, i) {
      return Marks.bare(blocks, held, flags, taken, Core).join('\n') === Marks.storedAs(meant[i]).join('\n') &&
        (!steady[i] || Marks.reloads(Marks.settle(blocks, held, taken, Core).blocks, Core));
    });
  }

  /** The same of the text from `lo` to `hi`, its units as they are now. */
  function standsUp(s, lo, hi, units) {
    var made = tally(units, 'made');
    var notes = tally(units, 'notes');
    if (!units.some(isRead)) return true;
    var side = function (name) { return textOf(s, lo, hi, units, name); };
    return comesOut(side('out'), [side('old'), side('now')], made, notes, s.Core);
  }

  /** The text a unit stands in, a line or so of it: a letter stands where it is cut. */
  function around(s, from, to) {
    var para = s.src.slice(Math.max(0, from - 120), from);
    para = para.slice(para.lastIndexOf('\n\n') + 1);
    var before = /[^{}[\]`]*$/.exec(para)[0];
    var after = /^[^{}[\]`$]*/.exec(s.src.slice(to, to + 60))[0];
    var cut = from > before.length && (before.length < para.length || para.length === 120);
    return { before: (cut ? 'x' : '') + before, after: after + (to + after.length < s.src.length ? 'x' : '') };
  }

  /** Whether a reading stands up where it is. */
  function fits(s, read) {
    var place = around(s, read.from, read.to);
    var sides = ['old', 'now'].map(function (side) { return place.before + read[side] + place.after; });
    return comesOut(place.before + read.out + place.after, sides, read.made, read.notes, s.Core);
  }

  /**
   * The pipe a table's row ends in, with the spaces round it, where `u` stands after it at its line's
   * end: what is said there goes in the last cell, before that. `text` is the end of the line up to it.
   */
  function lastPipe(s, u, text) {
    if (text.split('|').length < 3 || !/^[ \t]*(?:\n|$)/.test(s.src.slice(u.end, u.end + 60))) return '';
    return /(?:[ \t]*\|[ \t]*)?$/.exec(text)[0];
  }

  /** The text of the line a place is on, up to it, from `lo` on. */
  function lineTo(src, at, lo) {
    return src.slice(Math.max(lo, src.lastIndexOf('\n', at - 1) + 1), at);
  }

  /** The ways touching marks could be read, the plainest first: each gives a reading, or null. `lo` and `hi` are where the units beside it end. */
  function waysOf(s, u, lo, hi) {
    var said = u.marks.map(function (m) { return CriticMarks.meaning(s.src, m); });
    var front = (LAST_WORD.exec(s.src.slice(Math.max(lo, u.start - 60), u.start)) || [''])[0];
    var back = (NEXT_WORD.exec(s.src.slice(u.end, Math.min(hi, u.end + 60))) || [''])[0];
    function way(a, b, make, loose) {
      return function () {
        var from = u.start - a.length;
        var m = making(s.src.slice(Math.max(0, from - 40), from), loose, s.Core);
        if (!make(m)) return null;
        return Object.assign(m, { from: from, to: u.end + b.length, old: a + joined(said, 'old') + b, now: a + joined(said, 'now') + b });
      };
    }
    function alone(m) { return apart(m, said); }
    var isSaid = said.every(function (w) { return w.comment !== undefined; });
    var pipe = isSaid ? lastPipe(s, u, lineTo(s.src, u.start, lo)) : '';
    function inCell(m) {
      if (!pipe || !alone(m)) return false;
      m.out += pipe;
      return true;
    }
    return [way(pipe, '', inCell, false), way('', '', alone, false)].concat([['', ''], [front, ''], ['', back], [front, back]].map(function (beside) {
      return way(beside[0], beside[1], function (m) { return together(m, said, beside[0], beside[1]); }, false);
    }), way('', '', alone, true));
  }

  /** A highlight's words with their own units read, and what is said of them after them: the comments, or, with none, that they were highlighted. null when one says nothing. */
  function lightRead(s, u) {
    var end = u.marks[0].end - 3;
    var side = function (name) { return textOf(s, u.start + 3, end, u.inside, name); };
    var said = making('', false, s.Core);
    var comments = u.marks.slice(1);
    if (!comments.every(function (m) { return putComment(said, CriticMarks.meaning(s.src, m).comment); })) return null;
    if (!comments.length) putComment(said, MARKED);
    var words = side('out');
    var core = comments.length ? words : words.trimEnd();
    var line = core.slice(core.lastIndexOf('\n') + 1);
    core = core.slice(0, Math.max(0, core.length - lastPipe(s, u, (line === core ? lineTo(s.src, u.start, 0) : '') + line).length));
    var read = { from: u.start, to: u.end, old: side('old'), now: side('now'), out: core + said.out + words.slice(core.length) };
    ['made', 'comments', 'notes'].forEach(function (what) { read[what] = tally(u.inside, what) + said[what]; });
    return read;
  }

  /** A highlight read with the marks in it, or left with them all when one can't be. */
  function readLight(s, u, closely) {
    readUnits(s, u.inside, u.start + 3, u.marks[0].end - 3, closely);
    u.read = lightRead(s, u);
    u.plain = !u.read || !u.inside.every(isRead);
    if (!u.plain && closely && !u.inside.length) u.plain = !fits(s, u.read);
  }

  /**
   * Each unit read the first way that can be made; with `closely`, the first that stands up where it
   * is, or left as typed when none does.
   */
  function readUnits(s, units, lo, hi, closely) {
    units.forEach(function (u, i) {
      if (u.plain) return;
      if (u.marks[0].open === '{==') {
        readLight(s, u, closely);
        return;
      }
      u.read = null;
      var from = i && units[i - 1].read ? units[i - 1].read.to : i ? units[i - 1].end : lo;
      waysOf(s, u, from, i + 1 < units.length ? units[i + 1].start : hi).some(function (way) {
        var read = way();
        if (read && (!closely || fits(s, read))) u.read = read;
        return Boolean(u.read);
      });
      u.plain = !u.read;
    });
  }

  /* Leaving out what doesn't come out ------------------------------------------------------------ */

  /**
   * The groups of units that stop `judge` from saying yes left as typed: the first is looked for by
   * halves, `most` times at the most, and then every one from there on. `settle` is told each time.
   */
  function weed(groups, judge, settle, most) {
    var good = 0;
    function upTo(n) {
      groups.forEach(function (units, i) { units.forEach(function (u) { u.waits = i >= n; }); });
      return judge();
    }
    function leave(units) {
      units.forEach(function (u) { u.plain = true; });
    }
    while (!upTo(groups.length) && good < groups.length) {
      var bad = groups.length;
      while (bad - good > 1) {
        var half = Math.floor((good + bad) / 2);
        if (upTo(half)) good = half;
        else bad = half;
      }
      if (most > 0) leave(groups[good]);
      else groups.slice(good).forEach(leave);
      settle(good, most > 0 ? good + 1 : groups.length);
      good += 1;
      most -= 1;
    }
  }

  /** Where each unit of the stretch that isn't read is left, looked at again until none moves: one can hang on another. First each by itself, since two may cut a fence together. */
  function placeIn(s, stretch) {
    for (var round = 0, again = true; again && round < 6; round += 1) {
      s.apart = round === 0;
      var before = JSON.stringify(stretch.units.map(function (u) { return u.left; }));
      stretch.units.forEach(function (u) {
        u.waits = false;
        u.left = isRead(u) ? null : CriticPlace.place(s, u, stretch.lo, stretch.hi);
      });
      again = JSON.stringify(stretch.units.map(function (u) { return u.left; })) !== before;
    }
    s.apart = false;
    if (again) CriticPlace.outOfTheWay(s, stretch.units.filter(function (u) { return !isRead(u) && CriticPlace.mayHurt(s, u); }));
  }

  /** One stretch of the text read: as it comes, or, where that doesn't come out, each unit looked at where it stands. */
  function readStretch(s, stretch) {
    var units = stretch.units;
    function judge() { return standsUp(s, stretch.lo, stretch.hi, units); }
    function place() { placeIn(s, stretch); }
    readUnits(s, units, stretch.lo, stretch.hi, false);
    place();
    if (judge()) return;
    units.forEach(function (u) { u.plain = u.kept; });
    readUnits(s, units, stretch.lo, stretch.hi, true);
    place();
    weed(units.map(function (u) { return [u]; }), judge, place, stretch.hi - stretch.lo > LONG ? 1 : MOST_IN_ONE);
  }

  /* Going through the text ------------------------------------------------------------------- */

  /**
   * Which marks the app's own notation holds: a take, a ghost or a note round them. Each paragraph is
   * read once with a letter in the place of each mark, or of each edge of a highlight.
   */
  function heldByOwn(src, marks, Core) {
    var bare = '';
    var at = 0;
    (function each(list) {
      list.forEach(function (m) {
        var light = m.open === '{==';
        bare += src.slice(at, m.start) + HELD;
        at = light ? m.start + 3 : m.end;
        if (!light) return;
        each(m.inside);
        bare += src.slice(at, m.end - 3) + HELD;
        at = m.end;
      });
    })(marks);
    bare += src.slice(at);
    var held = [];
    bare.split(/\n[ \t]*\n/).forEach(function (para) {
      if (para.indexOf(HELD) === -1) return;
      Core.parseInlineTokens(CriticOwn.tidy(para)).forEach(function (tok) {
        for (var n = JSON.stringify(tok).split(HELD).length - 1; n > 0; n -= 1) held.push(tok.kind !== 'text');
      });
    });
    return held.values();
  }

  /** A mark that holds others, that closed over an open one, that is in code or cuts it, or that the app's own notation holds, is left as typed. */
  function isKept(m, inOwn) {
    return Boolean(inOwn || m.code || m.crossed || m.own || (m.open !== '{==' && m.within));
  }

  /** A highlight as a unit: held by the app's own notation where either of its edges is. */
  function lightOf(src, m, held, inOwn) {
    var inside = unitsOf(src, m.inside, held);
    return unitOf(m, isKept(m, held.next().value || inOwn), inside);
  }

  /** Whether a mark is a tag of the export's that agrees with nothing beside it (src/critic-own.js): no comment of a reviewer's. */
  function isLoneTag(src, m) {
    return m.open === '{>>' && CriticOwn.isTag(src.slice(m.start, m.end));
  }

  /** Whether a mark is a comment said of the highlight it touches: they are read or left as one. */
  function isSaidOf(light, unit) {
    return !light.kept && !unit.kept && light.marks[0].open === '{==' && unit.marks[0].open === '{>>';
  }

  /** The marks as units, those that touch as one. `held` says of each, in order, whether the app's own notation holds it. */
  function unitsOf(src, marks, held) {
    var units = [];
    marks.forEach(function (m) {
      var inOwn = held.next().value;
      if (m.own && !m.within) return;
      var unit = m.open === '{==' ? lightOf(src, m, held, inOwn) : unitOf(m, isKept(m, inOwn) || isLoneTag(src, m), []);
      var last = units[units.length - 1];
      var touches = Boolean(last) && last.end === m.start;
      if (touches && (last.joins ? unit.joins : isSaidOf(last, unit))) {
        last.marks.push(m);
        last.end = m.end;
      } else units.push(unit);
    });
    return units;
  }

  /** The text cut at its blank lines, less those in a unit or before a list's item, whose number and level hang on the ones above: the stretches with units in them, { lo, hi, units }. */
  function stretchesOf(src, blanks, units) {
    var breaks = blanks.filter(function (at) { return !NEXT_ITEM.test(src.slice(at, at + 200)); });
    var stretches = [];
    var lo = 0;
    var k = 0;
    units.forEach(function (u, i) {
      while (k < breaks.length && breaks[k] < u.start) lo = breaks[k++];
      var last = stretches[stretches.length - 1];
      if (last && last.lo === lo) last.units.push(u);
      else stretches.push({ lo: lo, hi: src.length, units: [u] });
      while (k < breaks.length && breaks[k] < u.end) k += 1;
      var next = units[i + 1];
      if (k < breaks.length && (!next || breaks[k] < next.start)) stretches[stretches.length - 1].hi = breaks[k];
    });
    return stretches;
  }

  /** Whether the sections under the body are where they were, with the body read and with each side of it. */
  function endsAlike(s, tail, units) {
    return !tail || ['out', 'old', 'now'].every(function (side) {
      var body = textOf(s, 0, s.src.length, units, side);
      return MdSections.sections(body + tail).body === body;
    });
  }

  /** How many marks are left as typed, those in a highlight that is read too. */
  function leftIn(units) {
    return units.reduce(function (n, u) { return n + (isRead(u) ? leftIn(u.inside) : CriticMarks.count(u.marks)); }, 0);
  }

  /** How many marks are on lines of their own, away from where they were typed. */
  function movedIn(s, units) {
    return units.reduce(function (n, u) { return n + (!isRead(u) && u.left ? CriticMarks.count(u.marks) : 0); }, 0);
  }

  /** Where every unit that isn't read is left, and, when a block of the writer's is still not what it was, those that could do it out of the way; then all. Whether every block is then what it was. */
  function placeAll(s, place) {
    place(0, Infinity);
    s.closely = !CriticPlace.allKept(s, s.units, sideOf);
    if (s.closely) place(0, Infinity);
    s.closely = false;
    function sideOf(name) { return textOf(s, 0, s.src.length, s.units, name); }
    [function (u) { return CriticPlace.mayHurt(s, u); }, Boolean].forEach(function (which) {
      if (!CriticPlace.allKept(s, s.units, sideOf)) CriticPlace.outOfTheWay(s, s.units.filter(function (u) { return !isRead(u) && which(u); }));
    });
    return CriticPlace.allKept(s, s.units, sideOf);
  }

  /** Where the marks that were moved out of the way went, the 'end' of the draft or its 'start'; '' when none were. */
  function farOf(units) {
    var far = units.filter(function (u) { return !isRead(u) && u.left && u.left.far; })[0];
    return far ? far.left.far : '';
  }

  /**
   * The whole looked at once more, as it will be stored. Where `holds` says no, the marks of the
   * stretches it fails at are left, each looked for by halves; then every mark is; and where even that
   * doesn't hold, nothing is touched. How far it fell back: '', 'some', 'none' read, or 'typed'.
   */
  function fallBack(stretches, holds) {
    if (holds()) return '';
    var was = stretches.map(function (stretch) { return stretch.units.map(function (u) { return u.plain; }); });
    var left = {};
    /** Whether it holds with only the first `n` stretches read, less those left. */
    function upTo(n) {
      stretches.forEach(function (stretch, i) {
        stretch.units.forEach(function (u, k) { u.plain = was[i][k] || i >= n || Boolean(left[i]); });
      });
      return holds();
    }
    if (!upTo(0)) return 'typed';
    for (var good = 0, most = MOST_LEFT; most > 0 && good < stretches.length; most -= 1) {
      var bad = stretches.length;
      while (bad - good > 1) {
        var half = Math.floor((good + bad) / 2);
        if (upTo(half)) good = half;
        else bad = half;
      }
      left[good] = true;
      good += 1;
      if (upTo(stretches.length)) return 'some';
    }
    upTo(0);
    return 'none';
  }

  /** The body read: { out, made, comments, plain, moved, far, fell }. */
  function readBody(body, tail, Core, once) {
    var found = CriticMarks.find(body);
    var s = { src: body, units: [], apart: false, side: 'old', closely: false, once: once, spent: { letters: 0 }, fences: found.fences, Core: Core };
    var open = found.unclosed.filter(function (m) { return !m.held; });
    var units = s.units = unitsOf(body, found.marks, heldByOwn(body, found.marks, Core))
      .concat(open.map(function (m) { return unitOf(m, true, []); })).sort(function (a, b) { return a.start - b.start; });
    var stretches = stretchesOf(body, found.breaks, units);
    function judge() { return standsUp(s, 0, body.length, units) && endsAlike(s, tail, units); }
    function place(from, to) { stretches.slice(from, to).forEach(function (stretch) { placeIn(s, stretch); }); }
    stretches.forEach(function (stretch) { readStretch(s, stretch); });
    weed(stretches.map(function (stretch) { return stretch.units; }), judge, place, MOST_STRETCHES);
    var fell = fallBack(stretches, function () { return placeAll(s, place) && judge(); });
    var plain = found.unclosed.length - open.length + leftIn(units);
    if (fell === 'typed') return { out: body, moved: 0, far: '', made: 0, comments: 0, plain: plain, fell: fell };
    return {
      out: textOf(s, 0, body.length, units, 'out'), moved: movedIn(s, units), far: farOf(units), plain: plain, fell: fell,
      made: tally(units, 'made'), comments: tally(units, 'comments')
    };
  }

  function marksIn(text) {
    var found = CriticMarks.find(text);
    return CriticMarks.count(found.marks) + found.unclosed.length;
  }

  /** A text with a reviewer's marks as the working .md has them, as read() gives it, the writer's own pieces already in it as that has them. */
  function readMarks(raw, Core, tagged) {
    var as = { text: raw, marked: raw, changes: 0, comments: 0, plain: 0, moved: 0, far: '', unsafe: false, fell: '', wordings: WORDINGS.test(raw) };
    if (!OPENER.test(raw)) return as;
    var given = raw.replace(/\r\n?/g, '\n');
    if (STANDS_IN.test(given)) return Object.assign(as, { plain: marksIn(given) });
    var parts = MdSections.sections(given);
    var tail = given.slice(parts.body.length);
    var s = readBody(parts.body, tail, Core, tagged);
    Object.assign(as, { changes: s.made, comments: s.comments, moved: s.moved, far: s.far, unsafe: s.fell === 'typed', fell: s.fell, plain: s.plain + marksIn(parts.overflow) + marksIn(parts.overflowNotes) });
    return s.out === parts.body ? as : Object.assign(as, { text: Marks.strip(s.out) + tail, marked: s.out + tail });
  }

  /**
   * A text with a reviewer's marks as the working .md has them: { text, marked, changes, comments,
   * plain, moved, far, wordings, unsafe, tags, loose, notes, sent, tally, told }. `marked` is the text with each piece marked for src/review-marks.js, never for
   * a draft; `plain`, marks left as they were typed,
   * those in the Overflow under the draft too, and `moved` those of them now on lines of their own. Text with no marks comes back as it was.
   * `tags` says the export tagged the writer's own pieces (src/critic-own.js): those are the writer's again, and no change; `loose` is how
   * many of the tags agreed with none; `notes`, the outline's, { block, note } each; `sent`, how many of the marks moved were in a piece of the writer's; `tally`, what is amiss with the
   * tags as a whole; `told`, that they say of every piece of the writer's that it is one. Pasted (`pasted`), those are comments.
   */
  function read(text, Core, pasted) {
    var own = CriticOwn.restore(String(text == null ? '' : text), Core, pasted);
    var as = Object.assign(readMarks(own.text, Core, own.read > 0), {
      tags: own.tags, loose: own.tags - own.read, notes: [], sent: 0, remade: own.remade, tally: own.tally, told: own.tags > 0 && !own.tally && !own.untagged
    });
    if (!own.read) return as;
    if (own.notes.length) as.notes = CriticOwn.noted(blocksOf(as.text, Core), own.notes);
    as.sent = own.sent.reduce(function (n, one) { return n + one.marks; }, 0);
    if (as.sent) Object.assign(as, { plain: as.plain + as.sent, moved: as.moved + as.sent, far: as.far || 'end' });
    ['text', 'marked'].forEach(function (name) { as[name] = CriticOwn.putSent(CriticOwn.tidy(as[name]), own.sent, Core); });
    return as;
  }

  /** Whether a reading found a reviewer's marks, or some of the writer's own gone: what is to be said. */
  function found(review) {
    return review.changes + review.comments + review.plain > 0 || Boolean(review.tally || review.remade);
  }

  /* In words ----------------------------------------------------------------------------------- */

  function plural(n, one) {
    return n + ' ' + one + (n === 1 ? '' : 's');
  }

  function unsureWords(n) {
    return n ? ' ' + n + ' can’t be told from your own marks now, so Take all and Refuse all leave ' + (n === 1 ? 'it' : 'them') + ' for you to choose.' : '';
  }

  /** How many marks were moved, `n` of the `of` left as typed. */
  function movedWords(n, of, far) {
    if (!n) return '';
    var which = of === 1 ? 'It was' : n === of ? 'They were' : n === 1 ? '1 of them was' : n + ' of them were';
    return ' ' + which + ' moved to lines of ' + (n === 1 ? 'its' : 'their') + ' own' + (far ? ', at the ' + far + ' of the draft where marks were too many or too tangled to stay near' : '') + ', so that what is around stays as it was.';
  }

  /**
   * What the changes are and what the two buttons do to them. A file with no tags in it (docs/adr/0092) may be an older export of the
   * writer's own, and then holds the writer's takes and ghosts as changes too.
   */
  function changeWords(review, unsure) {
    if (!review.changes) return '';
    return ' Each change is a take or ghosted words: click one to choose.' +
      ' Take all and Refuse all settle every change here' + (review.told ? '' : ', your own takes and ghosted words too if this came from your export') + '.' + unsureWords(unsure);
  }

  /** How many of the marks left are tags of the export's that fit nothing beside them any more: what they were on is read as a reviewer's. */
  function looseWords(n) {
    if (!n) return '';
    return ' ' + (n === 1 ? '1 of those is a tag (“wo:…”) your export put after a take, ghosted words or a note of yours: it' : n + ' of those are tags (“wo:…”) your export put after takes, ghosted words or notes of yours: they') +
      ' no longer fit' + (n === 1 ? 's' : '') + ' what stands there, so that counts as the reviewer’s.';
  }

  /** The notice's first words where there is no change or comment to count. */
  function startWords(review, pasted) {
    var is = review.plain || !(review.tally || review.remade) ? ' has a reviewer’s kind of marks in it.' :
      review.tally && review.tally.wrote === null ? ' is part of an export of yours.' : ' is an export of yours, changed since.';
    return (pasted ? 'What you pasted' : 'This file') + is;
  }

  function sentWords(n) {
    if (!n) return '';
    return n === 1 ? ' One that was inside a piece of your own is there with the words it stood in.' : ' ' + n + ' that were inside pieces of your own are there with the words they stood in.';
  }

  /** Said of tables and code blocks that were put back from their tags. */
  function remadeWords(n) {
    if (!n) return '';
    return ' ' + (n === 1 ? '1 table or code block of yours didn’t fit its tag any more: it is' : n + ' tables or code blocks of yours didn’t fit their tags any more: they are') +
      ' as you had ' + (n === 1 ? 'it' : 'them') + ', and what stood there, if anything did, is in a code block at the end.';
  }

  /** Said where the tags of the writer's own pieces don't add up to those the export wrote: none is ever missing, or there twice, in silence. */
  function tallyWords(tally) {
    if (!tally) return '';
    var gone = tally.missing;
    var lost = [
      gone.hidden && plural(gone.hidden, 'ghosted code block, table or rule').replace(/(block|table|rule)s$/, '$1'),
      gone.block && 'the other takes of ' + plural(gone.block, 'table or code block')
    ].filter(Boolean).join(' and ');
    var said = tally.wrote === null ? ' The last line of your export, which says how many pieces of your own it has, is not here' :
      ' Your export tagged ' + tally.wrote + ' pieces of your own, and ' + (tally.has === tally.wrote ? 'not the same ones are' : tally.has + (tally.has === 1 ? ' tag is' : ' tags are')) + ' here';
    return said + ', so some may be missing, there twice, or counted as changes.' + (lost ? ' Not here: ' + lost + '.' : '');
  }

  /** Said as the notice is hidden, `n` changes still open. */
  function hiddenWords(n) {
    return plural(n, 'change') + ' left to choose. The command “Reviewer’s marks” brings this back';
  }

  function commentWords(review) {
    if (!review.comments) return '';
    return ' Comments are margin notes, which are published with the draft.' +
      (review.wordings ? ' One that starts “Another take” or “Other takes” holds more wordings of the take before it.' : '');
  }

  /** The changes still to choose and the comments still there, of those there were: '' when there were none. */
  function countWords(review, now) {
    var left = now.changes < review.changes ? ' left' : '';
    var parts = [];
    if (review.changes) parts.push((now.changes ? plural(now.changes, 'change') : 'no changes') + left);
    if (now.comments) parts.push(plural(now.comments, 'comment'));
    return parts.join(' and ') || (review.comments ? 'no comments left' : '');
  }

  /**
   * What a reading brought in, for the writer, from a file or `pasted`, as the draft is `now`: { changes,
   * comments } still there, all of them where it isn't given. `unsure` of the changes can't be told from
   * the draft's own marks any more.
   */
  function words(review, unsure, pasted, now) {
    if (review.unsafe) return (pasted ? 'What you pasted' : 'This file') + ' has a reviewer’s kind of marks in it, but they could not be read safely, so it is exactly as typed: ' + plural(review.plain, 'mark') + '.';
    var is = Object.assign({}, review, now);
    var counts = countWords(review, is);
    var said = counts ? 'Marks in ' + (pasted ? 'what you pasted' : 'this file') + ': ' + counts + '.' : startWords(review, pasted);
    said += changeWords(is, unsure) + commentWords(is);
    if (review.plain) said += ' ' + plural(review.plain, 'mark') + ' couldn’t be read, so ' + (review.plain === 1 ? 'it is' : 'they are') + ' in the text as typed.';
    if (review.plain) said += looseWords(review.loose);
    return said + movedWords(review.moved, review.plain, review.far) + sentWords(review.sent) + remadeWords(review.remade) + tallyWords(review.tally);
  }

  function leftWords(which, n, why) {
    return n ? which + (n === 1 ? ' is' : ' are') + ' left' + why : '';
  }

  /** What Take all or Refuse all did, and how many changes it left: `unsure`, they can't be told from the writer's own marks; `byHand`, once saved they would make something else of the text; `unlooked`, there were too many of those to look at every one. */
  function settledWords(count, taken, unsure, byHand, unlooked) {
    var it = byHand === 1 ? 'it' : 'they';
    var left = [
      leftWords(plural(unsure || 0, 'change'), unsure, ' for you to choose'),
      leftWords(plural(byHand || 0, 'change'), byHand, ' for you to do by hand, since once saved ' + it + ' would change the text round ' + (it === 'it' ? 'it' : 'them')),
      leftWords(unlooked + ' more', unlooked, ' unchecked, since there were too many to check: choose ' + (unlooked === 1 ? 'it' : 'them') + ' by hand')
    ].filter(Boolean).join('; ');
    if (!count) return left || 'No changes are left to choose';
    return (taken ? 'Took ' : 'Refused ') + plural(count, 'change') + (left ? '; ' + left : '');
  }

  var WriteOnCriticRead = { read: read, found: found, words: words, hiddenWords: hiddenWords, settledWords: settledWords, fallBack: fallBack };

  root.WriteOnCriticRead = WriteOnCriticRead;
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = WriteOnCriticRead;
  }
})(typeof globalThis !== 'undefined' ? globalThis : this);
