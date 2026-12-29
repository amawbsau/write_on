/*
 * Where a reviewer's mark that can't be read is left (stream #259, slice K7: EN-05; docs/adr/0079): as
 * typed, where it was, only while this holds: the draft saved and read again, with the marks left in
 * it taken out, is the writer's own blocks, every one, its kind, its words and where it breaks. A comment on the line above a table would make the table words; a mark straight after a
 * fence would make the rest of the draft code, and one on its opening line be lost. Then the writer's words stay as they were, and the mark's own text
 * goes on lines of its own beside them, every letter of it; in a code block of its own when it would
 * itself leave code open. Pure: Core is passed in.
 */
(function (root) {
  'use strict';

  var CriticMarks = root.WriteOnCriticMarks || require('./critic-marks.js');
  var Marks = root.WriteOnReviewMarks || require('./review-marks.js');
  var Formats = root.WriteOnFormats || require('./md-formats.js');

  var AFTER = 'words after';
  var PROBE = '\n\n' + AFTER + '\n\n' + AFTER; // two paragraphs: one that never closes makes them one
  var GONE = '\uE016'; // where a mark was, while the rest is compared
  var FENCES = /`{3}|~{3}|:::/;
  var HANGS_ON = /\||^\s*(?:-+|=+)\s*$/; // a line that is a table's, or underlines the one above
  var AT_START = /^[^\p{L}\p{N}]*(?:\d+[.)]\s*)?$/u; // where a block's own mark stands, or could
  var NEAR = 1200; // how much of the text beside a mark is looked at first
  var MOST_PLACES = 24;
  var MOST_READ = 2e7; // letters parsed to place marks one by one in a text; past it, all are moved to its end at once

  function lineStart(src, at) {
    return src.lastIndexOf('\n', at - 1) + 1;
  }

  function lineEnd(src, at) {
    var end = src.indexOf('\n', at);
    return end === -1 ? src.length : end;
  }

  function parsed(s, text) {
    s.spent.letters += text.length * Math.max(1, text.length / 5000); // a long paragraph of braces costs more than its length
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
    var near = unitsIn(s, lo, hi);
    s.spent.letters += near.length * 100;
    near.forEach(function (other) {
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
   * Whether a mark left here could change a block, or be changed itself. One with words before it on
   * its line can't, unless it is of several lines, on a line with a fence (cut by a mark beside it
   * too), above a table or an underline, or at a line's hard break.
   */
  function mayHurt(s, u) {
    var span = linesOf(s, u);
    var below = s.src.slice(span.to + 1, lineEnd(s.src, span.to + 1));
    if (AT_START.test(s.src.slice(span.from, u.start)) || /(?: {2}|\\)$/.test(s.src.slice(span.from, u.start)) || HANGS_ON.test(below) || s.src.slice(u.start, u.end).indexOf('\n') !== -1 || FENCES.test(s.src.slice(span.from, span.to))) return true;
    return FENCES.test(writers(Object.assign({}, s, { apart: true }), u, span.from, span.to));
  }

  /** Whether the words after are still paragraphs of their own. */
  function endsWell(blocks) {
    return blocks.length > 1 && blocks.slice(-2).every(function (b) { return b.variants[0] === AFTER && !b.ghosted && !b.fullwidth; });
  }

  /** Whether something is so of the writer's side of the text, or of the reviewer's: the marks that are read are refused, then taken. */
  function onSides(s, how, test) {
    var sides = s.units.some(function (u) { return u.read && !u.plain; }) ? ['old', 'now'] : ['old'];
    return sides[how](function (side) { return test(Object.assign({}, s, { side: side })); });
  }

  /** Whether the unit, left where it is, costs the writer a block or a break, or isn't there to the letter once saved. */
  function hurts(all, u, lo, hi) {
    return onSides(all, 'some', function (s) {
      var before = writers(s, u, lo, u.start, true);
      var out = without(s, [u], s.Core.writeBlocks(blocksOf(s, writers(s, u, lo, hi, true))), before);
      return out === null || !sameBlocks(s, writers(s, u, lo, hi) + PROBE, out);
    });
  }

  /** Whether the blocks are all there in `now`, in order, each its level and number, with more only at one place. */
  function keeps(was, now) {
    function plain(b) {
      return JSON.stringify(Object.assign({}, b, { id: '' }));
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
    /** In a code block of its own (`fenced`) it is whole; as it is, it must also leave nothing behind once taken out. */
    function isClean(s, now, at, fenced) {
      if (fenced) return isSaved(s, u, now);
      var out = without(s, [u], s.Core.writeBlocks(now), writers(s, u, lo, at), true);
      return out !== null && sameBlocks(s, writers(s, u, lo, hi) + PROBE, out);
    }
    function fits(at, lines, fenced) {
      return onSides(all, 'every', function (s) {
        var now = blocksOf(s, writers(s, u, lo, at) + lines + writers(s, u, at, hi));
        return isClean(s, now, at, fenced) && keeps(blocksOf(s, writers(s, u, lo, hi)), now);
      });
    }
    var found = null;
    // With the writer's own pieces in the text, words left twice are never both the draft's: the second is in a code block.
    [all.once && oldOf(all.src, u).trim() ? null : typed, Formats.fence(typed)].some(function (text, i) {
      if (text === null) return false;
      return places.some(function (at) {
        var lines = '\n\n' + text + '\n\n';
        if (fits(at, lines, i === 1)) found = { at: at, text: lines, fenced: i === 1 };
        return Boolean(found);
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
    if (isSpent(s)) return u.left;
    if (!(s.closely || mayHurt(s, u))) return null;
    var near = [
      hi - lo < 2 * NEAR ? lo : Math.max(lo, outOfCode(s, lineStart(s.src, Math.max(lo, u.start - NEAR)), 0)),
      hi - lo < 2 * NEAR ? hi : Math.min(hi, outOfCode(s, lineEnd(s.src, Math.min(hi, u.end + NEAR)), 1))
    ];
    if (!hurts(s, u, near[0], near[1])) return null;
    var to = moved(s, u, near[0], near[1]) || moved(s, u, lo, hi);
    return to && Object.assign(to, { old: oldOf(s.src, u) });
  }

  /** Whether the blocks are all in `now`, one after another, with others between them, none an empty code block. */
  function inOrder(blocks, now) {
    function plain(b) { return JSON.stringify(Object.assign({}, b, { id: '' })); }
    var want = blocks.filter(function (b) { return b.type !== 'p' || b.variants.join(''); }).map(plain);
    var at = 0;
    var clean = now.every(function (b) {
      if (at < want.length && plain(b) === want[at]) at += 1;
      else return b.variants.join('').trim() !== '' || b.type !== 'code';
      return true;
    });
    return clean && at === want.length;
  }

  /** How long the words are at `at`, a space or a line end between each two; 0 when they aren't there. */
  function lengthAt(text, words, at) {
    var end = at;
    var there = words.every(function (word, i) {
      if (i) {
        var from = end;
        while (/\s/.test(text[end] || '')) end += 1;
        if (end === from) return false;
      }
      if (!text.startsWith(word, end)) return false;
      end += word.length;
      return true;
    });
    return there ? end - at : 0;
  }

  /**
   * Where a unit's own text next is in a saved draft, from `from`: { at, end }, or null. It is there to
   * the letter, but that a line end may be a space, since a paragraph's lines are the app's to join.
   */
  function findTyped(s, u, text, from) {
    var words = s.src.slice(u.start, u.end).trim().split(/\s+/);
    for (var at = text.indexOf(words[0], from); at !== -1; at = text.indexOf(words[0], at + 1)) {
      var length = lengthAt(text, words, at);
      if (length) return { at: at, end: at + length };
    }
    return null;
  }

  /** Whether the unit is in the blocks to the letter as they are saved. */
  function isSaved(s, u, blocks) {
    return findTyped(s, u, s.Core.writeBlocks(blocks), 0) !== null;
  }

  /** The saved text with these units' marks refused, in order; the first is after `before`; or `gone`, words and all. null when one isn't there to the letter. */
  function without(s, units, saved, before, gone) {
    var out = '';
    var at = 0;
    var missing = units.some(function (u, i) {
      var found = findTyped(s, u, saved, at);
      // others that say the same stand before it
      for (var other = i ? null : findTyped(s, u, before, 0); found && other; other = findTyped(s, u, before, other.end)) found = findTyped(s, u, saved, found.end);
      if (!found) return true;
      out += saved.slice(at, found.at) + (gone || u.marks[0].unclosed ? '' : CriticMarks.refusedIn(saved.slice(found.at, found.end)));
      at = found.end;
      return false;
    });
    return missing ? null : out + saved.slice(at);
  }

  /** Whether two texts are the same blocks, the first once it is saved as the second was: the kind, the words, the level and the number of each. */
  function sameBlocks(s, text, other) {
    function plain(blocks) {
      return blocks.map(function (b) { return JSON.stringify(Object.assign({}, b, { id: '' })); }).join('\n');
    }
    return plain(parsed(s, s.Core.writeBlocks(parsed(s, text)))) === plain(parsed(s, other));
  }

  /**
   * The saved text with every mark left taken out: one where it was refused, one moved gone with the
   * code block and the ::: fence made round it. null when one isn't there to the letter.
   */
  function allOut(s, left, saved) {
    var out = '';
    var at = 0;
    function place(u) { return u.left ? u.left.at : u.start; }
    var missing = left.slice().sort(function (a, b) { return place(a) - place(b) || (a.left ? 0 : 1) - (b.left ? 0 : 1); }).some(function (u) {
      var found = findTyped(s, u, saved, at);
      if (!found) return true;
      out += saved.slice(at, found.at) + (u.left ? GONE : u.marks[0].unclosed ? '' : CriticMarks.refusedIn(saved.slice(found.at, found.end)));
      at = found.end;
      return false;
    });
    if (missing) return null;
    return (out + saved.slice(at)).replace(/^(`{3,})\n\uE016\n\1$/gm, GONE)
      .replace(/^(?::::ghost|::: \{\.fullwidth\})\n[\uE016\s]*\uE016[\uE016\s]*\n:::$/gm, GONE)
      .replace(/\n\n\uE016(?=\n\n|$)/g, '').split(GONE).join('');
  }

  /**
   * Whether the whole, saved and read again, is what it is now, and with every mark left in it taken
   * out the writer's own blocks: `text` gives a side of it as it now is.
   */
  function allKept(all, units, text) {
    var left = units.filter(function (u) { return !u.read || u.plain; });
    return !left.length || onSides(all, 'every', function (s) {
      var real = parsed(s, text(s.side));
      var writer = refusedAll(s, units);
      var steady = Marks.reloads(parsed(s, writer), s.Core);
      var out = allOut(s, left, s.Core.writeBlocks(real));
      return out !== null && sameBlocks(s, writer, out) && (!steady || Marks.reloads(real, s.Core)) && inOrder(parsed(s, writers(s, null, 0, s.src.length)), real);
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
    var ends = onSides(s, 'every', function (side) { return endsWell(blocksOf(side, refusedAll(side, s.units))); });
    var at = ends ? s.src.length : 0;
    units.forEach(function (u) {
      u.left = { at: at, text: '\n\n' + Formats.fence(s.src.slice(u.start, u.end)) + '\n\n', fenced: true, far: ends ? 'end' : 'start', old: oldOf(s.src, u) };
    });
  }

  /** Whether so much was read to place marks one by one that the rest go together. */
  function isSpent(s) {
    return s.spent.letters > MOST_READ;
  }

  var WriteOnCriticPlace = { allKept: allKept, mayHurt: mayHurt, outOfTheWay: outOfTheWay, place: place };

  root.WriteOnCriticPlace = WriteOnCriticPlace;
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = WriteOnCriticPlace;
  }
})(typeof globalThis !== 'undefined' ? globalThis : this);
