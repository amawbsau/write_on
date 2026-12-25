/*
 * Write_On Markdown sections (stream #188, code-markers)
 * The working .md cut at its marker comments: the body, then the Overflow cards, the overflow notes,
 * the references and the images. A marker is a line of its own. The same line in a code block, or
 * as all of a ghosted, full-width or take paragraph, is the writer's words. Where the file can't
 * tell the two apart, the marker is real, so a draft's Overflow and pictures never vanish into a
 * code fence left open by hand. Pure: text in, text out.
 */
(function (root) {
  'use strict';

  var Formats = root.WriteOnFormats || require('./md-formats.js');
  var Notes = root.WriteOnNotes || require('./notes.js');

  var SECTION = /^[^\S\n]*<!--\s*(overflow|overflow-notes|references|writeon-images)\s*-->[^\S\n]*$/gm;
  var CARD = /^[^\S\n]*<!--\s*(card)\s*-->[^\S\n]*$/gm;
  var WRAPPER_OPEN = /^:::\s*\S/;

  function trimmed(lines, i) {
    return (lines[i] || '').trim();
  }

  /** Every line (or lines) of `text` that is a marker: its name, where it starts and ends, its first and last line. */
  function markersIn(text, marker) {
    return Array.from(text.matchAll(marker), function (m) {
      var line = text.slice(0, m.index).split('\n').length - 1;
      return { name: m[1], start: m.index, end: m.index + m[0].length, line: line, last: line + m[0].split('\n').length - 1 };
    });
  }

  /** Whether a blank line, or the file's edge, is on both sides of a marker, as the app writes a real one. */
  function standsAlone(lines, mark) {
    return trimmed(lines, mark.line - 1) === '' && trimmed(lines, mark.last + 1) === '';
  }

  /** Whether a marker outside code is a paragraph's words: after a hard break, or all of a wrapped paragraph or a take. */
  function isWords(lines, mark) {
    var above = trimmed(lines, mark.line - 1);
    var below = trimmed(lines, mark.last + 1);
    return /\\$/.test(above) || WRAPPER_OPEN.test(above) || below === ':::' || (above === '---' && below === '---');
  }

  /**
   * Whether the fence from `open` to `close` is surely one code block, and not two left open with a
   * real marker between them: the app writes "```" typed as a paragraph with a blank line under it,
   * and a card that starts with a fence with one above it, and closes code with the mark that opened it.
   */
  function surelyCode(lines, open, close) {
    if (Formats.fenceOpen(lines[open]).mark !== trimmed(lines, close)) return false;
    return !Notes.UNDER_CODE_BLOCK.test(trimmed(lines, open + 1)) && trimmed(lines, close - 1) !== '';
  }

  /**
   * The markers that cut the text. `inBody`: it starts with the draft's blocks, whose code the app
   * always closes, as it does the references'; cards and overflow notes are kept as they were typed.
   */
  function realMarkers(text, marker, inBody) {
    var lines = text.split('\n');
    var marks = markersIn(text, marker);
    if (!marks.length) return marks;
    var real = [];
    var held = []; // standing alone, taken to be code unless a fence further down never closes

    function appCloses() {
      return real.length ? real[real.length - 1].name === 'references' : inBody;
    }

    /** The markers from the next one to line `close`, when the fence from `open` holds them all as code; else null. */
    function heldBy(open, close) {
      var inside = marks.filter(function (m) { return m.line > open && m.line < close; });
      var alone = inside.filter(function (m) { return standsAlone(lines, m); });
      if (inside.length && !Notes.UNDER_CODE_BLOCK.test(trimmed(lines, close + 1))) return null;
      if (alone.length && !(appCloses() && surelyCode(lines, open, close))) return null;
      return { count: inside.length, alone: alone };
    }

    /** Past the code whose fence opens at line i; past a fence left open, to the next marker. */
    function pastFence(i) {
      var close = Notes.codeEnd(lines, i, /(?:)/);
      var code = close === -1 ? null : heldBy(i, close);
      if (code) {
        marks.splice(0, code.count);
        held = held.concat(code.alone);
        return close + 1;
      }
      if (close === -1) real = real.concat(held.splice(0));
      return marks.length ? marks[0].line : lines.length;
    }

    var i = 0;
    while (i < lines.length) {
      if (marks.length && i === marks[0].line) {
        var mark = marks.shift();
        if (!isWords(lines, mark)) real.push(mark);
        i = mark.last + 1;
      } else {
        i = Formats.fenceOpen(lines[i]) ? pastFence(i) : i + 1;
      }
    }
    return real.sort(function (a, b) { return a.start - b.start; });
  }

  /** A working .md's parts, as written; `references` is null when the file has no such section. */
  function sections(text) {
    var marks = realMarkers(text, SECTION, true);
    var end = text.length;
    /** What follows the first marker of this name in what is left, which then ends there; null when there is none. */
    function cut(name) {
      var mark = marks.find(function (m) { return m.name === name && m.start < end; });
      if (!mark) return null;
      var after = text.slice(mark.end, end);
      end = mark.start;
      return after;
    }
    var images = cut('writeon-images') || '';
    var references = cut('references');
    var notes = cut('overflow-notes') || '';
    var overflow = cut('overflow') || '';
    return { body: text.slice(0, end), overflow: overflow, overflowNotes: notes, references: references, images: images };
  }

  /** The Overflow section cut at its card markers, or, in a file with none, at its blank lines. */
  function cards(text) {
    var marks = realMarkers(text, CARD, false);
    if (!marks.length) return text.split(/\n{2,}/);
    return marks.concat({ start: text.length }).map(function (m, k) {
      return text.slice(k ? marks[k - 1].end : 0, m.start);
    });
  }

  var WriteOnMdSections = { sections: sections, cards: cards };

  root.WriteOnMdSections = WriteOnMdSections;
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = WriteOnMdSections;
  }
})(typeof globalThis !== 'undefined' ? globalThis : this);
