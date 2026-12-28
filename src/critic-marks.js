/*
 * Where the CriticMarkup marks of a text are (stream #259, slice K7: EN-05; docs/adr/0079): each mark
 * that opens and closes, with those inside it. Found as the reviewer meant them, so a fence is whole
 * where a mark stands straight after it ("```++}"), though the app, reading it as typed, would let the
 * code run on. Code and escapes are passed over; marks in maths are only counted. What they become is
 * src/critic-read.js. Pure: text in.
 */
(function (root) {
  'use strict';

  var Formats = root.WriteOnFormats || require('./md-formats.js');

  var CLOSES = { '{++': '++}', '{--': '--}', '{~~': '~~}', '{>>': '<<}', '{==': '==}' };
  // {--} (a dash in TeX) and the like, which are text; an opener; a closer.
  var EDGE = /\{(?:\+\+|--|~~|>>|==)\}|(\{(?:\+\+|--|~~|>>|==))|(\+\+|--|~~|<<|==)\}/y;
  // Read whole: an escape (not the backslash of a hard break, its line end in a mark), a code span, maths (in one paragraph).
  var ATOM = /\\(?!\{(?:\+\+|--|~~|==)\n)[\s\S]|(`+)(?!`)[^\n]*?[^`\n]\1(?!`)|`+|\$\$(?:(?!\n[ \t]*\n)[\s\S])+?\$\$|\$(?!\s)(?:\\.|[^$\\\n])+?(?<!\s|\\)\$(?!\d)/y;
  var OPENS = /\{(?:\+\+|--|~~|>>|==)/;
  var HALF = /\{(?:\+\+|--|~~|>>|==)|(?:\+\+|--|~~|<<|==)\}/;
  var DASH = /\{(?:\+\+|--|~~|>>|==)\}/g;
  // What may stand before a fence on its line, once whole comments are out: edges and spaces.
  var COMMENT = /\{>>[^\n]*?<<\}/g;
  var ONLY_EDGES = /^(?:\{(?:\+\+|--|~~|>>|==)|(?:\+\+|--|~~|<<|==)\}|[ \t])*$/;
  var AFTER_FENCE = /^( {0,3}(`{3,}|~{3,})[ \t]*)(?:\{(?:\+\+|--|~~|>>|==)|(?:\+\+|--|~~|<<|==)\}|~>)/;
  var BLANK = /\n[ \t]*(?=\n)/y;

  function lineEnd(src, at) {
    var end = src.indexOf('\n', at);
    return end === -1 ? src.length : end;
  }

  /** Whether only marks stand before `at` on its line, which starts at `line`. */
  function atLineStart(src, at, line) {
    return line === at || (at - line < 400 && ONLY_EDGES.test(src.slice(line, at).replace(COMMENT, '')));
  }

  /** Where some words next stand from a place on: src.indexOf, but not searched for again while going through the text. */
  function finder(src) {
    var known = {};
    return function (words, at) {
      var k = known[words];
      if (!k || at < k.from || (k.at !== -1 && at > k.at)) k = known[words] = { from: at, at: src.indexOf(words, at) };
      return k.at;
    };
  }

  /** How long the closing fence at `at` is, when the line closes `open`: up to a mark straight after it. */
  function closingFence(open, line) {
    var before = AFTER_FENCE.exec(line);
    var fence = before && Formats.closesFence(open, before[2]) ? before[1] : line;
    return Formats.closesFence(open, fence) ? fence.length : 0;
  }

  /** A fenced code block that starts at `at`, whole; '' when none starts, or when it never closes: marks after it are the reviewer's all the same. */
  function fenceAt(src, at, line) {
    if (!/[`~ ]/.test(src[at]) || !atLineStart(src, at, line)) return '';
    var end = lineEnd(src, at);
    var first = src.slice(at, end);
    var open = AFTER_FENCE.test(first) ? null : Formats.fenceOpen(first);
    if (!open) return '';
    while (end < src.length) {
      var from = end + 1;
      end = lineEnd(src, from);
      var closed = closingFence(open, src.slice(from, end));
      if (closed) return src.slice(at, from + closed);
    }
    return '';
  }

  /** Code, maths or an escape at `at`; '' when there is none. Maths on a line can't hold half a mark: two prices are not maths. */
  function atomAt(src, at, line) {
    var fence = fenceAt(src, at, line);
    if (fence && !holdsHalf(fence.slice(fence.indexOf('\n')))) return fence;
    var stray = /[`~]/.test(src[at]) && at - line < 4 ? AFTER_FENCE.exec(src.slice(line, line + 40)) : null;
    if (stray) return stray[2];
    ATOM.lastIndex = at;
    var m = ATOM.exec(src);
    if (!m) return '';
    return /^\$(?!\$)/.test(m[0]) && holdsHalf(m[0].replace(/\$/g, ' ')) ? '' : m[0];
  }

  /**
   * Whether the code (or escape) from `at` hides the closer of the mark that is open, and so is no code
   * to the reviewer: the only closer, one with another mark after it, or a comment's, whose words are no code.
   */
  function hidesCloser(src, next, at, end, opener) {
    var closer = CLOSES[opener];
    var here = next(closer, at);
    if (here === -1 || here >= end) return false;
    if (opener === '{>>' || OPENS.test(src.slice(here, end))) return true;
    var later = next(closer, end);
    var another = next(opener, end);
    return later === -1 || (another !== -1 && another < later);
  }

  /** An opener or a closer at `at`; {{-- so --}} is a template's comment, and text. */
  function edgeAt(src, at, next) {
    EDGE.lastIndex = at;
    var m = EDGE.exec(src);
    if (!m || m[1] !== '{--' || src[at - 1] !== '{' || /\S/.test(src[at + 3] || '')) return m;
    var close = next('--}', at + 3);
    return close === -1 || src[close + 3] === '}' ? [m[0]] : m;
  }

  /** The app's own ghosted words, {~~so~~}, are no reviewer's: no ~> of their own. */
  function isOwn(src, mark) {
    if (mark.open !== '{~~') return false;
    var at = mark.start + 3;
    var said = mark.inside.map(function (m) {
      var before = src.slice(at, m.start);
      at = m.end;
      return before;
    }).join(' ') + ' ' + src.slice(at, mark.end - 3);
    return said.indexOf('~>') === -1;
  }

  /** How many of the reviewer's marks these are, those inside them counted. */
  function count(marks) {
    return marks.reduce(function (n, m) { return n + (m.own ? 0 : 1) + count(m.inside); }, 0);
  }

  /** The mark the closer `close` at `end` closes; one opened inside it and never closed makes it `crossed`. null when it closes none, or one with nothing in it, or a ghost of the writer's a mark starts in. */
  function closeOne(src, open, close, end) {
    var i = open.length - 1;
    if (!open.waiting[close]) return null;
    while (CLOSES[open[i].open] !== close) i -= 1;
    if (i < open.length - 1 && close === '~~}' && src.slice(open[i].start, end).indexOf('~>') === -1) {
      open.waiting[close] -= 1;
      open.splice(i, 1);
      return null;
    }
    open.slice(i).forEach(function (m) { open.waiting[CLOSES[m.open]] -= 1; });
    var mark = Object.assign(open[i], { end: end, crossed: i < open.length - 1 });
    open.length = i;
    return end > mark.start + 6 ? mark : null;
  }

  /** Whether half a mark is in some code or maths, its other half outside it: then that is no code to the reviewer. */
  function holdsHalf(code) {
    if (!HALF.test(code)) return false;
    var at = 0;
    var rest = find(code).marks.map(function (m) {
      var before = code.slice(at, m.start);
      at = m.end;
      return before;
    }).join(' ') + ' ' + code.slice(at);
    return HALF.test(rest.replace(DASH, ''));
  }

  /**
   * Every mark that opens and closes, the outermost ones, in order: { marks, breaks, passed }. A mark is
   * { open, start, end, inside, own, crossed }; `breaks` are the places of the blank lines outside code,
   * `passed` counts the marks in maths, and `codes` are the code blocks with marks in them, { text, count }.
   */
  function find(src) {
    var open = Object.assign([], { waiting: {} }); // the marks not closed yet, and how many wait for each closer
    var next = finder(src);
    var line = 0; // where the line `at` is on starts
    var found = { marks: [], breaks: [], passed: 0, codes: [] };
    var at = 0;

    function top() { return open[open.length - 1]; }

    function closed(mark) {
      var marks = found.marks;
      while (marks.length && marks[marks.length - 1].start > mark.start) mark.inside.unshift(marks.pop());
      mark.own = isOwn(src, mark);
      marks.push(mark);
    }

    /** An edge read, unless it is a word in a comment. How far it goes. */
    function edge(m) {
      var inComment = Boolean(top()) && top().open === '{>>';
      if (m[1] && !inComment) {
        open.push({ open: m[1], start: at, inside: [] });
        open.waiting[CLOSES[m[1]]] = (open.waiting[CLOSES[m[1]]] || 0) + 1;
      }
      var mark = m[2] && (!inComment || m[2] === '<<') ? closeOne(src, open, m[0], at + 3) : null;
      if (mark) closed(mark);
      return m[0].length;
    }

    function passOver(atom) {
      if (atom[0] === '$') found.passed += count(find(atom.replace(/\$/g, ' ')).marks);
      if (atom.indexOf('\n') === -1 || !/^ {0,3}[`~]/.test(atom)) return;
      var text = atom.slice(atom.indexOf('\n') + 1, atom.lastIndexOf('\n'));
      var n = count(find(text).marks);
      if (n) found.codes.push({ text: text, count: n });
    }

    function step() {
      var m = edgeAt(src, at, next);
      if (m && top() && m[0].slice(1) === CLOSES[top().open] && next(CLOSES[top().open], at + 4) === -1) return 1; // words that end in a brace, then their closer
      if (m) return edge(m);
      var atom = atomAt(src, at, line);
      if (atom && !(top() && hidesCloser(src, next, at, at + atom.length, top().open))) {
        passOver(atom);
        return atom.length;
      }
      BLANK.lastIndex = at;
      if (BLANK.test(src)) found.breaks.push(at);
      return 1;
    }

    while (at < src.length) {
      var end = at + step();
      var last = src.slice(at, end).lastIndexOf('\n');
      if (last !== -1) line = at + last + 1;
      at = end;
    }
    return found;
  }

  var WriteOnCriticMarks = { find: find, count: count };

  root.WriteOnCriticMarks = WriteOnCriticMarks;
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = WriteOnCriticMarks;
  }
})(typeof globalThis !== 'undefined' ? globalThis : this);
