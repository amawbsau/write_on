/*
 * Where a reviewer's mark that can't be read is left (stream #259, slice K7: EN-05; docs/adr/0079): as
 * typed, where it was, unless that would change the kind of a block of the writer's it isn't in. A
 * comment on the line above a table would make the table words; a mark straight after a fence would
 * make the rest of the draft code. Then the writer's words stay as they were, and the mark's own text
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
  var HANGS_ON = /\||^\s*(?:-+|=+)\s*$/; // a line that is a table's, or underlines the one above
  var NEAR = 1200; // how much of the text beside a mark is looked at first
  var MOST_PLACES = 24;

  function lineStart(src, at) {
    return src.lastIndexOf('\n', at - 1) + 1;
  }

  function lineEnd(src, at) {
    var end = src.indexOf('\n', at);
    return end === -1 ? src.length : end;
  }

  function blocksOf(text, Core) {
    return Core.parseWorkingMarkdown(text + PROBE).blocks;
  }

  function oldOf(src, u) {
    return u.marks.map(function (m) { return CriticMarks.without(src, m); }).join('');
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
    s.units.forEach(function (other) {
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
    s.units.forEach(function (other) {
      if (other.start <= span.to && other.end > span.to) span.to = lineEnd(s.src, other.end);
    });
    s.units.reduceRight(function (_, other) {
      if (other.start < span.from && other.end >= span.from) span.from = lineStart(s.src, other.start);
    }, null);
    return span;
  }

  /**
   * Whether a mark left here could change another block: only one on a line with a fence (cut by
   * a mark beside it too), or above a table or an underline.
   */
  function mayHurt(s, u) {
    var span = linesOf(s, u);
    var below = s.src.slice(span.to + 1, lineEnd(s.src, span.to + 1));
    if (HANGS_ON.test(below) || FENCES.test(s.src.slice(span.from, span.to))) return true;
    return FENCES.test(writers(Object.assign({}, s, { apart: true }), u, span.from, span.to));
  }

  /** Whether the words after are still a paragraph of their own. */
  function endsWell(blocks) {
    return blocks[blocks.length - 1].variants[0] === PROBE.trim();
  }

  /** Whether something is so of the writer's side of the text, or of the reviewer's: the marks that are read are refused, then taken. */
  function onSides(s, how, test) {
    return ['old', 'now'][how](function (side) { return test(Object.assign({}, s, { side: side })); });
  }

  /** Whether the unit, left where it is, changes the kind of a block that starts after its lines. */
  function hurts(all, u, lo, hi) {
    var end = Math.min(hi, linesOf(all, u).to);
    function kinds(blocks) { return blocks.map(function (b) { return b.type + wrapped(b); }).join(); }
    return onSides(all, 'some', function (s) {
      var above = s.Core.parseWorkingMarkdown(writers(s, u, lo, end)).blocks.filter(function (b) { return b.type !== 'p' || b.variants.join(''); });
      var was = blocksOf(writers(s, u, lo, hi), s.Core);
      var now = blocksOf(writers(s, u, lo, hi, true), s.Core);
      var after = was.length - above.length;
      return after > 0 && (kinds(was.slice(-after)) !== kinds(now.slice(-after)) || (endsWell(was) && !endsWell(now)));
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
      return !s.units.some(function (other) { return other.start < p && p < other.end; });
    });
  }

  /** The unit's text on lines of its own, where every block of the writer's stays as it was: { at, text }, or null. */
  function moved(all, u, lo, hi) {
    var typed = all.src.slice(u.start, u.end);
    var places = placesFor(all, u, lo, hi);
    function fits(at, lines, loosely) {
      return onSides(all, 'every', function (s) {
        return keeps(blocksOf(writers(s, u, lo, hi), s.Core), blocksOf(writers(s, u, lo, at) + lines + writers(s, u, at, hi), s.Core), loosely);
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
   * now stand (src/critic-read.js), and `apart`, whether units on one line are looked at each alone.
   */
  function place(s, u, lo, hi) {
    if (!mayHurt(s, u)) return null;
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

  function isFixed(b) {
    return /^(?:code|table|h\d)$/.test(b.type);
  }

  /** Whether the writer's block `b` is there in `now`: as it was, or as a mark left in it, or against a heading, has it. */
  function isThere(b, now) {
    var text = b.variants.join('\n');
    return now.some(function (other) {
      if (other.wrapped !== wrapped(b)) return false;
      if (other.type === b.type) return other.variants.join('\n') === text || other.bare === text.replace(EDGES, '');
      return other.type === 'p' && b.type[0] === 'h' && text !== '' && other.holds && !/[^\\]\n/.test(other.bare) && other.bare.indexOf(text) !== -1;
    });
  }

  /**
   * Whether every heading, table and code block of the writer's is still there with these units
   * left as they are, and every other block round the ones moved: `text` gives a side of the whole as it
   * now is. Marks that cut the same fence in several places can get past place(), which looks at one at a time.
   */
  function allKept(all, units, text) {
    var left = units.filter(function (u) { return !u.read || u.plain; });
    if (!left.some(function (u) { return mayHurt(all, u); })) return true;
    var typed = left.filter(function (u) { return !u.left; }).map(function (u) { return [all.src.slice(u.start, u.end), oldOf(all.src, u)]; });
    return onSides(all, 'every', function (s) {
      var stay = s.Core.parseWorkingMarkdown(writers(s, null, 0, s.src.length)).blocks;
      if (!inOrder(stay, s.Core.parseWorkingMarkdown(text(s.side)).blocks)) return false;
      var now = stay.map(function (b) {
        var text = b.variants.join('\n');
        var words = typed.reduce(function (t, pair) { return t.split(pair[0]).join(pair[1]); }, text);
        return { type: b.type, wrapped: wrapped(b), variants: b.variants, holds: words !== text, bare: words.replace(EDGES, '') };
      });
      return s.Core.parseWorkingMarkdown(refusedAll(s, units)).blocks.filter(isFixed).every(function (b) { return isThere(b, now); });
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
    var ends = onSides(s, 'every', function (side) { return endsWell(blocksOf(refusedAll(side, s.units), s.Core)); });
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
