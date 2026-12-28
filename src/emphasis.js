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
    return { mark: mark, count: count, length: count, open: can.open, close: can.close, live: true, usedLeft: 0, usedRight: 0 };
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
      out.push(Object.assign(delimiter(m[0][0], m[0].length, text.charAt(start - 1), text.charAt(end)), { start: start }));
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
      out.push({ atom: m[0], start: m.index });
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
      nodes[o].usedRight += used;
      closer.count -= used;
      closer.usedLeft += used;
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

  /**
   * Where the marks are that the page does not show (slice M3): each run of * or _ that became
   * bold or italic, as { start, end } in the line (an opener's inner end, a closer's outer start),
   * and each atom as { start, end, atom }, in order.
   */
  function marks(text, atoms) {
    var nodes = scan(String(text == null ? '' : text), atoms);
    pairUp(nodes);
    var out = [];
    nodes.forEach(function (n) {
      if (n.atom !== undefined) out.push({ start: n.start, end: n.start + n.atom.length, atom: n.atom });
      if (n.usedLeft) out.push({ start: n.start, end: n.start + n.usedLeft });
      if (n.usedRight) out.push({ start: n.start + n.length - n.usedRight, end: n.start + n.length });
    });
    return out;
  }

  /** The line as pieces (read, without whether it doubles). */
  function spans(text, atoms) {
    return read(text, atoms).pieces;
  }

  /** How many * and _ a reading of a line leaves showing as words (code, equations, images and links aside). */
  function strayMarks(runs) {
    return runs.reduce(function (n, r) {
      if (r.code || r.math || r.image || r.link || r.escaped) return n;
      return n + (String(r.text).match(/[*_]/g) || []).length;
    }, 0);
  }

  /* ------------------------------------------------------------------------------------------
   * Writing: pieces of a line, each words ({ text }) or Markdown kept whole ({ md }: a link, code,
   * an escape), with bold and italic, back to Markdown nested the standard way (slice M3).
   * ----------------------------------------------------------------------------------------*/

  var MARKS = { b: '**', i: '*' };
  var PLAIN = { b: false, i: false };

  function styleOf(p) {
    return { b: Boolean(p.bold), i: Boolean(p.italic) };
  }

  /** A piece cut into its leading space, its words and its trailing space; Markdown kept whole is all words, a hard break (slice M4) all space. */
  function pushBits(bits, p) {
    if (p.md === '\\\n') {
      bits.push({ s: p.md });
      return;
    }
    if (p.md !== undefined) {
      bits.push({ s: p.md, st: styleOf(p), words: true });
      return;
    }
    var m = /^(\s*)([\s\S]*?)(\s*)$/.exec(String(p.text));
    if (m[1]) bits.push({ s: m[1] });
    if (m[2]) bits.push({ s: m[2], st: styleOf(p), words: true });
    if (m[3]) bits.push({ s: m[3] });
  }

  /** The style of the nearest words from k in dir, or plain at the line's end. */
  function nearest(bits, k, dir) {
    for (var j = k + dir; j >= 0 && j < bits.length; j += dir) {
      if (bits[j].words) return bits[j].st;
    }
    return PLAIN;
  }

  function sameSt(a, b) {
    return a.b === b.b && a.i === b.i;
  }

  /** The line's bits, each space styled only as both its neighbours are, so marks never open or close beside a space; neighbours alike joined. */
  function settle(pieces) {
    var bits = [];
    pieces.forEach(function (p) { pushBits(bits, p); });
    bits.forEach(function (bit, k) {
      if (bit.words) return;
      var before = nearest(bits, k, -1);
      var after = nearest(bits, k, 1);
      bit.st = { b: before.b && after.b, i: before.i && after.i };
    });
    return bits.reduce(function (out, bit) {
      var last = out[out.length - 1];
      if (last && sameSt(last.st, bit.st)) last.s += bit.s;
      else out.push({ s: bit.s, st: bit.st });
      return out;
    }, []);
  }

  /** How many parts from k on keep the mark. */
  function reach(parts, k, mark) {
    var n = 0;
    while (k + n < parts.length && parts[k + n].st[mark]) n += 1;
    return n;
  }

  /** The marks part k opens, the one that lasts longer first, so it is outside. */
  function toOpen(parts, k, open) {
    return ['b', 'i']
      .filter(function (m) { return parts[k].st[m] && open.indexOf(m) === -1; })
      .sort(function (x, y) { return reach(parts, k, y) - reach(parts, k, x); });
  }

  function closing(marks) {
    return marks.reverse().map(function (m) { return MARKS[m]; }).join('');
  }

  function emit(parts) {
    var out = '';
    var open = [];
    parts.forEach(function (p, k) {
      var keep = 0;
      while (keep < open.length && p.st[open[keep]]) keep += 1;
      out += closing(open.splice(keep));
      toOpen(parts, k, open).forEach(function (m) {
        out += MARKS[m];
        open.push(m);
      });
      out += p.s;
    });
    return out + closing(open);
  }

  /** A line's looks: its strings, each with bold and italic, neighbours alike joined. */
  function looks(list) {
    return list.reduce(function (out, x) {
      var last = out[out.length - 1];
      if (last && last[1] === x[1] && last[2] === x[2]) last[0] += x[0];
      else out.push(x.slice());
      return out;
    }, []);
  }

  /**
   * The pieces as Markdown, bold and italic nested as CommonMark nests them, spaces outside the
   * marks. null when reading the Markdown back (with `atoms`, as `read` does) would not give the same
   * words in the same styles, so the caller can keep what it would have written.
   */
  function write(pieces, atoms) {
    var parts = settle(pieces);
    var md = emit(parts);
    return readsAs(parts, md, atoms) ? md : null;
  }

  /** Whether the Markdown reads as the settled pieces: the same words in the same styles. */
  function readsAs(parts, md, atoms) {
    var wanted = looks(parts.map(function (p) { return [p.s, p.st.b, p.st.i]; }));
    var got = looks(read(md, atoms).pieces.map(function (p) {
      return [p.atom !== undefined ? p.atom : p.text, Boolean(p.bold), Boolean(p.italic)];
    }));
    return JSON.stringify(got) === JSON.stringify(wanted);
  }

  /** Whether the piece is a typed mark, written as itself (\\*). */
  function isTypedMark(p) { return /^\\.$/.test(p.md || ''); }

  /** The piece's outermost sign, last or first in it: a letter of its words, or a typed mark; '' for none. */
  function edgeSign(p, last) {
    var ch = p.md === undefined ? p.text.charAt(last ? p.text.length - 1 : 0) : isTypedMark(p) ? p.md : '';
    return ch && sort(ch.charAt(0)) === 'punct' ? ch : '';
  }

  function meetsWord(p, first) {
    return Boolean(p) && p.text !== undefined && sort(p.text.charAt(first ? 0 : p.text.length - 1)) === 'word';
  }

  /** The piece in two, where a sign at that edge of it touches a word in less: the sign is only as bold and italic as the word is. */
  function letGo(p, beside, last) {
    var sign = meetsWord(beside, last) ? edgeSign(p, last) : '';
    if (!sign) return [p];
    var rest = Object.assign({}, p);
    var own = Object.assign({}, p, { bold: Boolean(p.bold && beside.bold), italic: Boolean(p.italic && beside.italic) });
    if (p.md !== undefined) return [own];
    rest.text = last ? p.text.slice(0, -1) : p.text.slice(1);
    own.text = sign;
    return last ? [rest, own] : [own, rest];
  }

  /**
   * What to keep when `write` gives null: `md`, unless a typed mark is among the pieces. Marks can't close between a sign
   * and a letter ("**Stop!**Plain"), nor open there; the app's older reading (src/inline-runs.js) takes them so all the same,
   * but shows the backslash of a typed mark. So then the pieces with that sign left out of the marks, when that reads right.
   */
  function writeNear(pieces, atoms, md) {
    if (!pieces.some(isTypedMark) || readsAs(settle(pieces), md, atoms)) return md;
    function side(list, last) {
      return list.reduce(function (out, p, i) { return out.concat(letGo(p, list[last ? i + 1 : i - 1], last)); }, []);
    }
    var eased = write(side(side(pieces, true), false), atoms);
    return eased === null ? md : eased;
  }

  var api = { marks: marks, read: read, spans: spans, strayMarks: strayMarks, write: write, writeNear: writeNear };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.WriteOnEmphasis = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
