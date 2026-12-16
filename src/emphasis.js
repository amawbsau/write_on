/*
 * Write_On emphasis
 * Bold and italic in a line of Markdown, nested as CommonMark nests them: **bold *and italic*
 * words**. Pure: finds the runs of * and _, pairs them by CommonMark's rules (which runs can open
 * or close, and the rule of three), and says which words are bold, italic or both. Code,
 * equations, images, links and struck words are atoms: the caller's pattern finds them, they take
 * the emphasis around them, and nothing inside them is read here.
 */
(function (root) {
  'use strict';

  var RUN = /\*+|_+/g;
  var SPACE = /\s/;
  var PUNCTUATION = /[\p{P}\p{S}]/u;

  /** What a character beside a run is, for flanking: the start or end of the line counts as space. */
  function sort(ch) {
    if (ch === '' || SPACE.test(ch)) return 'space';
    return PUNCTUATION.test(ch) ? 'punct' : 'word';
  }

  /** Whether a run between these characters can open and close: * by flanking alone, _ not inside a word. */
  function sides(mark, b, a) {
    var left = a !== 'space' && (a === 'word' || b !== 'word');
    var right = b !== 'space' && (b === 'word' || a !== 'word');
    if (mark === '*') return { open: left, close: right };
    return { open: left && (!right || b === 'punct'), close: right && (!left || a === 'punct') };
  }

  /** A run of one mark, and whether it can open or close emphasis (CommonMark, "delimiter run"). */
  function delimiter(mark, count, before, after) {
    var can = sides(mark, sort(before), sort(after));
    return { mark: mark, count: count, length: count, open: can.open, close: can.close, live: true };
  }

  /** The words and runs of marks in text[from..to); flanking looks at the whole line. */
  function pushWords(out, text, from, to) {
    var at = from;
    var part = text.slice(from, to);
    RUN.lastIndex = 0;
    for (var m = RUN.exec(part); m; m = RUN.exec(part)) {
      var start = from + m.index;
      var end = start + m[0].length;
      if (start > at) out.push({ text: text.slice(at, start) });
      out.push(delimiter(m[0][0], m[0].length, text.charAt(start - 1), text.charAt(end)));
      at = end;
    }
    if (to > at) out.push({ text: text.slice(at, to) });
  }

  /** The line as words, runs of marks and atoms, in order. */
  function scan(text, atoms) {
    var out = [];
    var at = 0;
    var pattern = new RegExp(atoms.source, 'g');
    for (var m = pattern.exec(text); m; m = pattern.exec(text)) {
      pushWords(out, text, at, m.index);
      out.push({ atom: m[0] });
      at = pattern.lastIndex;
    }
    pushWords(out, text, at, text.length);
    return out;
  }

  /** CommonMark's rule of three: a run that can both open and close skips a partner when their lengths add to a multiple of three. */
  function ruleOfThree(o, c) {
    var either = (o.open && o.close) || (c.open && c.close);
    var sum = (o.length + c.length) % 3 === 0;
    return either && sum && (o.length % 3 !== 0 || c.length % 3 !== 0);
  }

  function canPair(o, c) {
    return Boolean(o.mark) && o.live && o.open && o.count > 0 && o.mark === c.mark && !ruleOfThree(o, c);
  }

  /** The nearest run before the closer at c that it can close, or -1. */
  function opener(nodes, c) {
    for (var o = c - 1; o >= 0; o -= 1) {
      if (canPair(nodes[o], nodes[c])) return o;
    }
    return -1;
  }

  /** Close everything the closer at c can: strong while both sides have two marks, then emphasis. */
  function closeAt(nodes, c, pairs) {
    var closer = nodes[c];
    for (var o = opener(nodes, c); o >= 0 && closer.count > 0; o = opener(nodes, c)) {
      var strong = nodes[o].count >= 2 && closer.count >= 2;
      var used = strong ? 2 : 1;
      pairs.push({ from: o, to: c, strong: strong });
      nodes[o].count -= used;
      closer.count -= used;
      for (var k = o + 1; k < c; k += 1) {
        if (nodes[k].mark) nodes[k].live = false;
      }
    }
  }

  function pairUp(nodes) {
    var pairs = [];
    for (var c = 0; c < nodes.length; c += 1) {
      if (nodes[c].mark && nodes[c].close) closeAt(nodes, c, pairs);
    }
    return pairs;
  }

  /** A piece of the line in its style: words, the marks left showing, or an atom. */
  function piece(node, style) {
    var out = node.atom !== undefined ? { atom: node.atom } : { text: node.mark ? node.mark.repeat(node.count) : node.text };
    if (style.bold) out.bold = true;
    if (style.italic) out.italic = true;
    return out;
  }

  function sameStyle(a, b) {
    return Boolean(a.bold) === Boolean(b.bold) && Boolean(a.italic) === Boolean(b.italic);
  }

  /** Words next to words in the same style are one piece. */
  function pushPiece(out, p) {
    var last = out[out.length - 1];
    if (p.text === '') return;
    if (last && p.text !== undefined && last.text !== undefined && sameStyle(last, p)) {
      last.text += p.text;
    } else {
      out.push(p);
    }
  }

  /**
   * The line as pieces, each { text } or { atom }, with bold and italic where they apply, and
   * whether any words sit in bold inside bold or italic inside italic (doubled), which looks no
   * different and which only runs of marks written side by side make.
   * `atoms` is a pattern for what is read whole (code, equations, images, links, struck words).
   */
  function read(text, atoms) {
    var nodes = scan(String(text == null ? '' : text), atoms);
    var styles = nodes.map(function () { return { bold: 0, italic: 0 }; });
    pairUp(nodes).forEach(function (p) {
      for (var i = p.from + 1; i < p.to; i += 1) styles[i][p.strong ? 'bold' : 'italic'] += 1;
    });
    var pieces = [];
    nodes.forEach(function (node, i) { pushPiece(pieces, piece(node, styles[i])); });
    var doubled = styles.some(function (st) { return st.bold > 1 || st.italic > 1; });
    return { pieces: pieces, doubled: doubled };
  }

  /** The line as pieces (read, without whether it doubles). */
  function spans(text, atoms) {
    return read(text, atoms).pieces;
  }

  /** How many * and _ a reading of a line leaves showing as words (code, equations, images and links aside). */
  function strayMarks(runs) {
    return runs.reduce(function (n, r) {
      if (r.code || r.math || r.image || r.link) return n;
      return n + (String(r.text).match(/[*_]/g) || []).length;
    }, 0);
  }

  var api = { read: read, spans: spans, strayMarks: strayMarks };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.WriteOnEmphasis = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
