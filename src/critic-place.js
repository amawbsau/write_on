/*
 * Where a reviewer's mark that can't be read is left (stream #259, slice K7: EN-05; docs/adr/0079): as
 * typed, where it was, unless that would cost the writer another block, or the mark its own letters
 * once saved. A comment on the line above a table would make the table words; a mark straight after a
 * fence would make the rest of the draft code, and one on its opening line be lost. Then the writer's words stay as they were, and the mark's own text
 * goes on lines of its own beside them, every letter of it; in a code block of its own when it would
 * itself leave code open. Pure: Core is passed in.
 */
(function (root) {
  'use strict';

  var CriticMarks = root.WriteOnCriticMarks || require('./critic-marks.js');
  var Formats = root.WriteOnFormats || require('./md-formats.js');

  var PROBE = '\n\nwords after';
  var FENCES = /`{3}|~{3}|:::/;
  var EDGES = /\{(?:\+\+|--|~~|==|>>)|(?:\+\+|--|~~|==|<<)\}|~>/g;
  var HALF = /\{(?:\+\+|--|~~|==|>>)|(?:\+\+|--|~~|==|<<)\}/;
  var NO_WORDS = /^(?:[#>*+=-]*|\d+[.)])$/; // a block of nothing, or of its own mark with its words gone
  var HANGS_ON = /\||^\s*(?:-+|=+)\s*$/; // a line that is a table's, or underlines the one above
  var NEAR = 1200; // how much of the text beside a mark is looked at first
  var MOST_PLACES = 24;
  var MOST_READ = 8e6; // letters parsed to place marks one by one in a text; what is left then is only looked at together

  function lineStart(src, at) {
    return src.lastIndexOf('\n', at - 1) + 1;
  }

  function lineEnd(src, at) {
    var end = src.indexOf('\n', at);
    return end === -1 ? src.length : end;
  }

  function parsed(s, text) {
    s.spent.letters += text.length;
    return s.Core.parseWorkingMarkdown(text).blocks;
  }

  function blocksOf(s, text) {
    return parsed(s, text + PROBE);
  }

  function oldOf(src, u) {
    return u.marks.map(function (m) { return CriticMarks.without(src, m); }).join('');
  }

  /** The units that reach into the text from `lo` to `hi`: they are in order, and none is over another. */
  function unitsIn(s, lo, hi) {
    var from = 0;
    var to = s.units.length;
    while (from < to) {
      var mid = Math.floor((from + to) / 2);
      if (s.units[mid].end < lo) from = mid + 1;
      else to = mid;
    }
    while (to < s.units.length && s.units[to].start <= hi) to += 1;
    return s.units.slice(from, to);
  }

  /** Whether two units have a line in common: together they may cut the same fence. */
  function shareLine(src, a, b) {
    var first = a.start < b.start ? a : b;
    var second = first === a ? b : a;
    return second.start <= lineEnd(src, first.end);
  }

  /** A unit beside `u`, as it now stands: { from, to, text }, or null for one left as typed. With `s.apart`, one on its line is looked at as gone. */
  function beside(s, u, other) {
    if (other.read && !other.plain) return { from: other.read.from, to: other.read.to, text: other.read[s.side] };
    return other.left || !other.plain || (s.apart && shareLine(s.src, u, other)) ? { from: other.start, to: other.end, text: oldOf(s.src, other) } : null;
  }

  /** The text from `lo` to `hi` with the marks that are read or moved refused, and those left as typed there. `u` itself is refused, or `typed`. */
  function writers(s, u, lo, hi, typed) {
    var out = '';
    unitsIn(s, lo, hi).forEach(function (other) {
      if (other.start < lo || other.end > hi) return;
      var as = other !== u ? beside(s, u, other) : typed ? null : { from: u.start, to: u.end, text: oldOf(s.src, u) };
      if (!as) return;
      out += s.src.slice(lo, as.from) + as.text;
      lo = as.to;
    });
    return out + s.src.slice(lo, hi);
  }

  /** The whole lines a unit is on, and those of the units that share one with it: { from, to }. */
  function linesOf(s, u) {
    var span = { from: lineStart(s.src, u.start), to: lineEnd(s.src, u.end) };
    for (var grown = true; grown;) {
      var beside = unitsIn(s, span.from, span.to);
      var from = beside.length ? Math.min(span.from, lineStart(s.src, beside[0].start)) : span.from;
      var to = beside.length ? Math.max(span.to, lineEnd(s.src, beside[beside.length - 1].end)) : span.to;
      grown = from !== span.from || to !== span.to;
      span = { from: from, to: to };
    }
    return span;
  }

  /**
   * Whether a mark left here could change another block, or be changed itself: only one of several
   * lines, on a line with a fence (cut by a mark beside it too), or above a table or an underline.
   */
  function mayHurt(s, u) {
    var span = linesOf(s, u);
    var below = s.src.slice(span.to + 1, lineEnd(s.src, span.to + 1));
    if (HANGS_ON.test(below) || s.src.slice(u.start, u.end).indexOf('\n') !== -1 || FENCES.test(s.src.slice(span.from, span.to))) return true;
    return FENCES.test(writers(Object.assign({}, s, { apart: true }), u, span.from, span.to));
  }

  /** Whether the words after are still a paragraph of their own. */
  function endsWell(blocks) {
    var last = blocks[blocks.length - 1];
    return last.variants[0] === PROBE.trim() && frameOf(last) === frameOf({ variants: [''] });
  }

  /** Whether something is so of the writer's side of the text, or of the reviewer's: the marks that are read are refused, then taken. */
  function onSides(s, how, test) {
    return ['old', 'now'][how](function (side) { return test(Object.assign({}, s, { side: side })); });
  }

  /** Whether the unit, left where it is, costs the writer a block, before it or after, or isn't there to the letter once saved. */
  function hurts(all, u, lo, hi) {
    return onSides(all, 'some', function (s) {
      var now = blocksOf(s, writers(s, u, lo, hi, true));
      return !allThere(s, blocksOf(s, writers(s, u, lo, hi)), now) || !isSaved(s, u, now);
    });
  }

  /** Whether the blocks are all there in `now`, in order, with more only at one place. `loosely`: whatever their level and number. */
  function keeps(was, now, loosely) {
    function plain(b) {
      return JSON.stringify(Object.assign({}, b, { id: '' }, loosely ? { indent: 0, start: 1 } : {}));
    }
    var a = was.map(plain);
    var b = now.map(plain);
    var head = 0;
    while (head < a.length && a[head] === b[head]) head += 1;
    var tail = 0;
    while (tail < a.length && a[a.length - 1 - tail] === b[b.length - 1 - tail]) tail += 1;
    return b.length > a.length && head + tail >= a.length;
  }

  /** The places a unit's text could go: before its first line, then after each line from its last. None is inside another unit. */
  function placesFor(s, u, lo, hi) {
    var places = [Math.max(lo, lineStart(s.src, u.start))];
    for (var at = lineEnd(s.src, u.end); at < hi && places.length < MOST_PLACES; at = lineEnd(s.src, at + 1)) places.push(at);
    return places.concat(hi).filter(function (p) {
      return !unitsIn(s, p, p).some(function (other) { return other.start < p && p < other.end; });
    });
  }

  /** The unit's text on lines of its own, where every block of the writer's stays as it was: { at, text }, or null. */
  function moved(all, u, lo, hi) {
    var typed = all.src.slice(u.start, u.end);
    var places = placesFor(all, u, lo, hi);
    function fits(at, lines, loosely) {
      return onSides(all, 'every', function (s) {
        var now = blocksOf(s, writers(s, u, lo, at) + lines + writers(s, u, at, hi));
        return isSaved(s, u, now) && keeps(blocksOf(s, writers(s, u, lo, hi)), now, loosely);
      });
    }
    var found = null;
    [false, true].some(function (loosely) {
      return [typed, Formats.fence(typed)].some(function (text) {
        return places.some(function (at) {
          var lines = '\n\n' + text + '\n\n';
          if (fits(at, lines, loosely)) found = { at: at, text: lines };
          return Boolean(found);
        });
      });
    });
    return found;
  }

  /** `at`, or the edge of the code it is in. */
  function outOfCode(s, at, side) {
    var fence = s.fences.filter(function (f) { return f[0] < at && at < f[1]; })[0];
    return fence ? fence[side] : at;
  }

  /**
   * How a unit is left in the stretch from `lo` to `hi`: null, as typed where it is, or { at, text, old },
   * the writer's words in its place and its text at `at`. `s` is { src, units, fences, Core }, the units as they
   * now stand (src/critic-read.js), `closely` when every one is looked at, `spent` what was parsed so far, and `apart`, whether units on one line are looked at each alone.
   */
  function place(s, u, lo, hi) {
    if (s.spent.letters > MOST_READ || !(s.closely || mayHurt(s, u))) return null;
    var near = [
      hi - lo < 2 * NEAR ? lo : Math.max(lo, outOfCode(s, lineStart(s.src, Math.max(lo, u.start - NEAR)), 0)),
      hi - lo < 2 * NEAR ? hi : Math.min(hi, outOfCode(s, lineEnd(s.src, Math.min(hi, u.end + NEAR)), 1))
    ];
    if (!hurts(s, u, near[0], near[1])) return null;
    var to = moved(s, u, near[0], near[1]) || moved(s, u, lo, hi);
    return to && Object.assign(to, { old: oldOf(s.src, u) });
  }

  /** Whether the blocks are all in `now`, one after another, with others between them. */
  function inOrder(blocks, now) {
    function plain(b) { return JSON.stringify([b.type, Boolean(b.ghosted), Boolean(b.fullwidth), b.variants]); }
    var want = blocks.filter(function (b) { return b.type !== 'p' || b.variants.join(''); }).map(plain);
    var at = 0;
    now.forEach(function (b) { if (at < want.length && plain(b) === want[at]) at += 1; });
    return at === want.length;
  }

  /** What a ::: fence round a block makes of it: ghosted, full width. */
  function wrapped(b) {
    return Boolean(b.ghosted) + ' ' + Boolean(b.fullwidth);
  }

  /** Text with its spaces and line ends out: where a paragraph's lines break is the app's to choose. */
  function letters(text) {
    return text.replace(/\s+/g, '');
  }

  /** Whether the unit is in the blocks to the letter as they are saved. */
  function isSaved(s, u, blocks) {
    return letters(s.Core.writeBlocks(blocks)).indexOf(letters(s.src.slice(u.start, u.end))) !== -1;
  }

  /** A block a mark is in: `words`, a take of the paragraph each, has the marks in it refused. */
  function holding(b) {
    var words = b.variants.map(function (v) { return CriticMarks.refusedIn(v).replace(EDGES, ''); });
    return { type: b.type, frame: frameOf(b), words: words, runsOn: !isWhole(b) && words.some(function (w) { return /[^\\]\n/.test(w); }) };
  }

  function isWhole(b) {
    return b.type === 'code' || b.type === 'table';
  }

  /** What stands round a block's words: a ::: fence, and how many takes the paragraph has. */
  function frameOf(b) {
    return wrapped(b) + ' ' + b.variants.length;
  }

  /** Whether `other`, which a mark is in, still has the writer's block `b`: as the kind it was, or as a paragraph when the mark stands at the block's own. */
  function has(other, b) {
    if (other.frame !== frameOf(b) || other.runsOn) return false;
    var whole = isWhole(b);
    if (other.type !== b.type && (whole || other.type !== 'p')) return false;
    return b.variants.every(function (v, i) {
      var text = letters(v.replace(EDGES, ''));
      return whole ? letters(other.words[i]) === text : (text !== '' || other.type === b.type) && letters(other.words[i]).indexOf(text) !== -1;
    });
  }

  /** Whether the block is there in pieces, one after another, a mark at its start or in it: a quote whose first line a mark makes a paragraph. */
  function inPieces(b, now, seen) {
    var text = letters(b.variants[0]);
    return seen.some(function (first, i) {
      if (!first || first.frame !== frameOf(b) || first.runsOn || (first.type !== 'p' && first.type !== b.type)) return false;
      var next = now[i + 1];
      return Boolean(next) && next.type === b.type && frameOf(next) === first.frame && letters(first.words[0] + next.variants[0]).indexOf(text) !== -1;
    });
  }

  /** Whether each of the writer's blocks is there in `now`: as it was, whatever its level and number, or with a mark in it. */
  function allThere(s, blocks, now) {
    function plain(b) { return JSON.stringify([b.type, wrapped(b), b.variants]); }
    var there = {};
    now.forEach(function (b) { there[plain(b)] = true; });
    var held = null;
    var seen = null;
    return blocks.every(function (b) {
      if (there[plain(b)] || (!isWhole(b) && b.type !== 'hr' && NO_WORDS.test(b.variants.join('').trim()))) return true;
      seen = seen || now.map(function (n) { return HALF.test(n.variants.join('\n')) ? holding(n) : null; });
      held = held || seen.filter(Boolean);
      return held.some(function (other) { return has(other, b); }) || (!isWhole(b) && inPieces(b, now, seen));
    });
  }

  /** The units that aren't there to the letter once the whole is saved. */
  function notSaved(s, units, blocks) {
    var text = letters(s.Core.writeBlocks(blocks));
    var at = 0;
    return units.filter(function (u) {
      var typed = letters(s.src.slice(u.start, u.end));
      var next = text.indexOf(typed, at);
      if (next === -1) return text.indexOf(typed) === -1;
      at = next;
      return false;
    });
  }

  /**
   * Whether every block of the writer's is still there with these units left as they are, those moved
   * among them: `text` gives a side of the whole as it now is. Marks that cut the same fence in several
   * places can get past place(), which looks at one at a time. Units not there to the letter are moved here.
   */
  function allKept(all, units, text) {
    var left = units.filter(function (u) { return !u.read || u.plain; });
    if (!left.length) return true;
    outOfTheWay(all, notSaved(all, left, parsed(all, text('old'))));
    return onSides(all, 'every', function (s) {
      var stay = parsed(s, writers(s, null, 0, s.src.length));
      return inOrder(stay, parsed(s, text(s.side))) && allThere(s, parsed(s, refusedAll(s, units)), stay);
    });
  }

  function refusedAll(s, units) {
    var out = '';
    var lo = 0;
    units.forEach(function (u) {
      var as = u.read && !u.plain ? { from: u.read.from, to: u.read.to, text: u.read[s.side] } : { from: u.start, to: u.end, text: oldOf(s.src, u) };
      out += s.src.slice(lo, as.from) + as.text;
      lo = as.to;
    });
    return out + s.src.slice(lo);
  }

  /** These units' text at the end of the draft, each in a code block of its own, where nothing is left for it to change; at its start when the writer's own code never closes. */
  function outOfTheWay(s, units) {
    if (!units.length) return;
    var ends = onSides(s, 'every', function (side) { return endsWell(blocksOf(side, refusedAll(side, s.units))); });
    var at = ends ? s.src.length : 0;
    units.forEach(function (u) {
      u.left = { at: at, text: '\n\n' + Formats.fence(s.src.slice(u.start, u.end)) + '\n\n', old: oldOf(s.src, u) };
    });
  }

  var WriteOnCriticPlace = { allKept: allKept, mayHurt: mayHurt, outOfTheWay: outOfTheWay, place: place };

  root.WriteOnCriticPlace = WriteOnCriticPlace;
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = WriteOnCriticPlace;
  }
})(typeof globalThis !== 'undefined' ? globalThis : this);
