/*
 * Where the CriticMarkup marks of a text are (stream #259, slice K7: EN-05; docs/adr/0079): each mark
 * that opens and closes, with those inside it, whatever it stands in; and where code and maths are,
 * since a mark in either, or that cuts it, is never read. Code is found as the reviewer meant it: a
 * fence is whole where a mark stands straight after it ("```++}"). What the marks become is
 * src/critic-read.js. Pure: text in.
 */
(function (root) {
  'use strict';

  var Formats = root.WriteOnFormats || require('./md-formats.js');

  var CLOSES = { '{++': '++}', '{--': '--}', '{~~': '~~}', '{>>': '<<}', '{==': '==}' };
  // A backslash before a brace or another; {--} (a dash in TeX) and the like, which are text; an opener; a closer.
  // The backslash of a hard break, its line end in a mark, is none of these.
  var EDGE = /\\(?!\{(?:\+\+|--|~~|==)\n)[\\{]|\{(?:\+\+|--|~~|>>|==)\}|(\{(?:\+\+|--|~~|>>|==))|(\+\+|--|~~|<<|==)\}/g;
  var LONGEST_TAKE = 2000; // letters looked through for a take that starts as a comment does
  var COMMENT = /\{>>(?!\})(?:(?!\n[ \t]*\n|<<\}|\{>>)[^])*<<\}/y;
  var COMMENTS = /\{>>[^\n]*?<<\}/g;
  var CODE_SPAN = /\\`|(`+)(?!`)(?:(?!\n[ \t]*\n)[^])*?[^`]\1(?!`)|`+/g;
  var MATHS = /\\[^]|\$\$(?:(?!\n[ \t]*\n)[^])+?\$\$|\$(?!\s)(?:\\.|[^$\\\n])+?(?<!\s|\\)\$(?!\d)/g;
  var ONLY_EDGES = /^(?:\{(?:\+\+|--|~~|>>|==)|(?:\+\+|--|~~|<<|==)\}|~>|[ \t])*$/;
  var FENCE = /(?:`{3,}|~{3,}(?!\}))/;
  var AFTER_FENCE = /^( {0,3}(`{3,}|~{3,}(?!\}))[ \t]*)(?:\{(?:\+\+|--|~~|>>|==)|(?:\+\+|--|~~|<<|==)\}|~>)/;

  var DEEPEST = 20; // highlights in highlights, past which all of it is left as typed

  /* Code and maths --------------------------------------------------------------------------- */

  /** The fence a line opens, once only marks stand before it: { open, at }, `at` where it is on the line. null when none does. */
  function openingFence(line) {
    var m = FENCE.exec(line);
    if (!m || !ONLY_EDGES.test(line.slice(0, m.index).replace(COMMENTS, '')) || AFTER_FENCE.test(line.slice(m.index))) return null;
    var open = Formats.fenceOpen(line.slice(m.index));
    return open ? { open: open, at: m.index } : null;
  }

  /** How much of a line closes the fence `open`: up to a mark straight after it. 0 when it doesn't. */
  function closingFence(open, line) {
    var before = AFTER_FENCE.exec(line);
    var fence = before && Formats.closesFence(open, before[2]) ? before[1] : line;
    return Formats.closesFence(open, fence) ? fence.length : 0;
  }

  /** The fenced code blocks, [from, to] each; one that never closes runs to the end. */
  function fencesIn(src) {
    var fences = [];
    var open = null;
    var at = 0;
    src.split('\n').forEach(function (line) {
      if (open) {
        var closed = closingFence(open, line);
        if (closed) {
          fences[fences.length - 1][1] = at + closed;
          open = null;
        }
      } else {
        var found = openingFence(line);
        if (found) {
          open = found.open;
          fences.push([at + found.at, src.length]);
        }
      }
      at += line.length + 1;
    });
    return fences;
  }

  function blank(src, from, to) {
    return src.slice(0, from) + src.slice(from, to).replace(/[^\n]/g, '.') + src.slice(to);
  }

  /** Where code and maths are: { fences, spans, maths }, [from, to] each. What stands in a comment is no code of the text's. */
  function codeIn(src, comments) {
    var fences = fencesIn(src);
    var rest = '';
    var at = 0;
    fences.concat(comments).sort(function (a, b) { return a[0] - b[0]; }).forEach(function (r) {
      if (r[1] <= at) return;
      rest += src.slice(at, Math.max(at, r[0])) + blank(src.slice(Math.max(at, r[0]), r[1]), 0, r[1]);
      at = r[1];
    });
    rest += src.slice(at);
    function all(pattern, letter) {
      return Array.from(rest.matchAll(pattern)).filter(function (m) { return m[0][0] === letter && !/^`+$/.test(m[0]); })
        .map(function (m) { return [m.index, m.index + m[0].length]; });
    }
    return { fences: fences, spans: all(CODE_SPAN, '`'), maths: all(MATHS, '$') };
  }

  /** The first of the places that ends after `at`; they are in order, and none is over another. */
  function firstAfter(places, at) {
    var lo = 0;
    var hi = places.length;
    while (lo < hi) {
      var mid = Math.floor((lo + hi) / 2);
      if (places[mid][1] > at) hi = mid;
      else lo = mid + 1;
    }
    return lo;
  }

  /** Whether the mark is in one of these, or cuts one: it reaches into it and isn't all round it. */
  function cuts(places, m) {
    for (var i = firstAfter(places, m.start); i < places.length && places[i][0] < m.end; i += 1) {
      if (places[i][0] < m.start || places[i][1] > m.end) return true;
    }
    return false;
  }

  /** Whether a stretch, which may be empty, starts or ends inside one of the places and isn't all round it. */
  function touches(places, stretch) {
    for (var i = firstAfter(places, stretch.start); i < places.length && places[i][0] < stretch.end + 1; i += 1) {
      var from = places[i][0];
      var to = places[i][1];
      var starts = from < stretch.start && stretch.start < to;
      if (starts || (from < stretch.end && stretch.end < to)) return true;
    }
    return false;
  }

  function isIn(places, m) {
    var first = places[firstAfter(places, m.start)];
    return Boolean(first) && first[0] <= m.start && first[1] >= m.end;
  }

  /* The marks -------------------------------------------------------------------------------- */

  /** What a mark says: the words before it and after it, or a comment. */
  function meaning(src, m) {
    var inner = src.slice(m.start + 3, m.end - 3);
    if (m.open === '{>>') return { old: '', now: '', comment: inner };
    if (m.open === '{++') return { old: '', now: inner };
    if (m.open === '{--') return { old: inner, now: '' };
    var arrow = inner.indexOf('~>');
    return { old: inner.slice(0, arrow), now: inner.slice(arrow + 2) };
  }

  /** The app's own ghosted words, {~~so~~}, are no reviewer's: no ~> of their own, outside the marks `inside` them. */
  function isOwn(src, mark, inside) {
    if (mark.open !== '{~~') return false;
    var at = mark.start + 3;
    var said = inside.map(function (m) {
      var before = src.slice(at, m.start);
      at = m.end;
      return before;
    }).join(' ') + ' ' + src.slice(at, mark.end - 3);
    return said.indexOf('~>') === -1;
  }

  /** How many of the reviewer's marks these are, those inside them counted. */
  function count(marks) {
    return marks.reduce(function (n, m) { return n + (m.own ? 0 : 1) + m.within; }, 0);
  }

  /** The marks opened and not closed yet, innermost last. */
  function pile(src) {
    var open = [];
    var waiting = {}; // how many wait for each closer

    function drop(from, n) {
      open.splice(from, n).forEach(function (m) { waiting[CLOSES[m.open]] -= 1; });
    }

    return {
      open: function (opener, at) {
        open.push({ open: opener, start: at });
        waiting[CLOSES[opener]] = (waiting[CLOSES[opener]] || 0) + 1;
      },
      /** Where the marks still open start. */
      left: function () { return open.map(function (m) { return m.start; }); },
      /** Whether these letters at `at` are a brace of the words' and the only closer of the innermost mark. */
      endsInBrace: function (text, at) {
        var top = open[open.length - 1];
        return Boolean(top) && text.slice(1) === CLOSES[top.open] && src.indexOf(CLOSES[top.open], at + 4) === -1;
      },
      /**
       * The mark the closer `close` at `end` closes; one opened inside it and never closed makes it
       * `crossed`. null when it closes none, or one with nothing in it, or a ghost of the writer's a mark starts in.
       */
      close: function (close, end) {
        if (!waiting[close]) return null;
        var i = open.length - 1;
        while (CLOSES[open[i].open] !== close) i -= 1;
        var mark = Object.assign(open[i], { end: end, crossed: i < open.length - 1 });
        if (mark.crossed && close === '~~}' && src.slice(mark.start, end).indexOf('~>') === -1) {
          drop(i, 1);
          return null;
        }
        drop(i, open.length);
        return end > mark.start + 6 ? mark : null;
      }
    };
  }

  /** Whether the opener at `at` is a template's comment, {{-- so --}}. */
  function isTemplates(src, at) {
    if (src.slice(at - 1, at + 3) !== '{{--' || /\S/.test(src[at + 3] || '')) return false;
    var close = src.indexOf('--}', at + 3);
    return close === -1 || src[close + 3] === '}';
  }

  /** Every mark that opens and closes, the outermost ones, in order, the comments among them, and the places of comments never closed: { marks, comments, unclosed }. */
  function pair(src) {
    var open = pile(src);
    var found = { marks: [], comments: [], unclosed: [] };
    var bars = -1; // the next || in the text

    function closed(mark) {
      if (!mark) return;
      var first = found.marks.length;
      while (first && found.marks[first - 1].start > mark.start) first -= 1;
      var inside = found.marks.splice(first);
      mark.within = count(inside);
      mark.own = isOwn(src, mark, inside);
      mark.depth = 1 + inside.reduce(function (n, m) { return Math.max(n, m.depth); }, 0);
      if (mark.depth > DEEPEST) mark.crossed = true;
      mark.inside = (mark.own || mark.open === '{==') && !mark.crossed ? inside : [];
      found.marks.push(mark);
    }

    /**
     * Whether the {>> at `at` opens a take of the writer's whose first wording starts with >>, not a
     * comment: a || stands in its braces, and they don't close as a comment does.
     */
    function isTake(at) {
      if (bars < at) bars = (src.indexOf('||', at) + 1 || Infinity) - 1;
      var most = Math.min(src.length, at + LONGEST_TAKE);
      if (bars >= most) return false;
      var end = braceEnd(at, most);
      return bars < end && src.slice(end - 2, end) !== '<<' && !/<<\}|\n[ \t]*\n/.test(src.slice(at, bars));
    }

    /** Where the brace at `at` closes, before `most`; -1 when it doesn't. */
    function braceEnd(at, most) {
      var depth = 0;
      for (var i = at; i < most; i += 1) {
        if (src[i] === '{') depth += 1;
        else if (src[i] === '}') depth -= 1;
        if (!depth) return i;
      }
      return -1;
    }

    /** A comment is one paragraph's, and holds no other: its words are read whole. Where it ends. */
    function comment(at) {
      if (isTake(at)) return at + 3;
      COMMENT.lastIndex = at;
      var m = COMMENT.exec(src);
      if (!m) {
        found.unclosed.push(at);
        return at + 3;
      }
      if (m[0].length > 6) {
        closed({ open: '{>>', start: at, end: at + m[0].length, crossed: false });
        found.comments.push([at, at + m[0].length]);
      }
      return at + m[0].length;
    }

    function edge(m) {
      var at = m.index;
      if (m[1] === '{>>') return comment(at);
      if (m[1]) {
        if (!isTemplates(src, at)) open.open(m[1], at);
        return at + 3;
      }
      if (m[2]) closed(open.close(m[0], at + 3));
      else if (m[0][0] === '{' && open.endsInBrace(m[0], at)) return at + 1;
      return at + m[0].length;
    }

    EDGE.lastIndex = 0;
    for (var m = EDGE.exec(src); m; m = EDGE.exec(src)) EDGE.lastIndex = edge(m);
    found.open = open.left();
    return found;
  }

  /** The lines of a text a fence is on, each [from, to]. */
  function fenceLines(text) {
    return Array.from(text.matchAll(/^.*(?:`{3}|~{3}|:::).*$/gm), function (m) { return [m.index, m.index + m[0].length]; });
  }

  /** Where the ghosts of the writer's that close on their line open in the text, by place. */
  function ghostsIn(text) {
    var found = {};
    var open = [];
    Array.from(text.matchAll(/\{~~|~~\}|~>|\n/g)).forEach(function (m) {
      if (m[0] === '{~~') {
        open.push(m.index);
        return;
      }
      if (m[0] === '~~}') open.forEach(function (at) { found[at] = true; });
      open = [];
    });
    return found;
  }

  /** What is at a place outside the marks, on one side of the text: a fence's line, or a ghost of the writer's. */
  function sideOf(marks, places, side, text) {
    var lines = fenceLines(text);
    var ghosts = ghostsIn(text);
    function there(at) {
      var last = marks[firstAfter(places, at) - 1];
      return last ? last[side].end + at - last.end : at;
    }
    return {
      isGhost: function (at) { return Boolean(ghosts[there(at)]); },
      isFence: function (at) { return isIn(lines, { start: there(at), end: there(at) + 3 }); }
    };
  }

  /**
   * The marks never closed that must be kept to the letter, each to its line's end or the next mark:
   * a comment, and any other on a fence's line, where the app would take its words for no words.
   */
  function neverClosed(src, found, old, now) {
    var fenced = fenceLines(src);
    var places = found.marks.map(function (m) { return [m.start, m.end]; });
    var writers = sideOf(found.marks, places, 'old', old);
    var theirs = sideOf(found.marks, places, 'now', now);
    var starts = found.unclosed.concat(found.open.filter(function (at) {
      return !writers.isGhost(at) && (isIn(fenced, { start: at, end: at + 3 }) || writers.isFence(at) || theirs.isFence(at));
    })).sort(function (a, b) { return a - b; });
    return starts.map(function (at, i) {
      var next = found.marks[firstAfter(places, at)];
      var end = Math.min(lineEnd(src, at), i + 1 < starts.length ? starts[i + 1] : src.length, next ? Math.max(next.start, at) : src.length);
      return { open: src.slice(at, at + 3), start: at, end: end, inside: [], within: 0, own: false, crossed: false, unclosed: true, held: Boolean(next) && next.start < at };
    });
  }

  function lineEnd(src, at) {
    var end = src.indexOf('\n', at);
    return end === -1 ? src.length : end;
  }

  function inCode(code, place) {
    return touches(code.fences, place) || touches(code.spans, place) || touches(code.maths, place);
  }

  /** One side of the text, 'old' or 'now', and noted in each mark where its words are in that. */
  function settledPlaces(src, marks, side) {
    var out = [];
    var length = 0;
    function put(words) {
      out.push(words);
      length += words.length;
    }
    (function each(list, lo, hi) {
      list.forEach(function (m) {
        put(src.slice(lo, m.start));
        var start = length;
        if (m.own) put('{~~');
        if (m.own || m.open === '{==') each(m.inside, m.start + 3, m.end - 3);
        else put(meaning(src, m)[side]);
        if (m.own) put('~~}');
        m[side] = { start: start, end: length };
        lo = m.end;
      });
      put(src.slice(lo, hi));
    })(marks, 0, src.length);
    return out.join('');
  }

  /**
   * What is in the text, as typed and as each side of it has it: { marks, breaks, fences, unclosed }. A mark is { open, start, end, inside, within,
   * own, crossed, code }: `inside` the marks in a highlight or a ghost, `within` how many of the reviewer's any holds, `code` when it is in code or maths or cuts code; `breaks` are the blank lines
   * outside code; `unclosed` are the marks that never close and are counted, `held` when in another.
   */
  function find(src) {
    var found = pair(src);
    var code = codeIn(src, found.comments);
    var old = settledPlaces(src, found.marks, 'old');
    var now = settledPlaces(src, found.marks, 'now');
    var writersCode = codeIn(old, []);
    var theirCode = codeIn(now, []);
    (function each(marks) {
      marks.forEach(function (m) {
        m.code = cuts(code.fences, m) || cuts(code.spans, m) || isIn(code.maths, m) ||
          inCode(writersCode, m.old) || inCode(theirCode, m.now);
        each(m.inside);
      });
    })(found.marks);
    var breaks = Array.from(src.matchAll(/\n[ \t]*(?=\n)/g), function (m) { return m.index; });
    var beforeIt = 0; // how many of the marks end before the place asked of, which only goes on
    function outside(at) {
      while (beforeIt < found.marks.length && found.marks[beforeIt].end <= at) beforeIt += 1;
      var last = found.marks[beforeIt - 1];
      var there = last ? last.old.end + at - last.end : at;
      return !isIn(code.fences, { start: at, end: at + 1 }) && !isIn(writersCode.fences, { start: there, end: there + 1 });
    }
    return {
      marks: found.marks, fences: code.fences, breaks: breaks.filter(outside),
      unclosed: neverClosed(src, found, old, now)
    };
  }

  /** The text from `lo` to `hi` with the marks between them refused. */
  function refused(src, lo, hi, marks) {
    var out = '';
    marks.forEach(function (m) {
      if (m.own && !m.inside.length) return;
      out += src.slice(lo, m.start) + without(src, m);
      lo = m.end;
    });
    return out + src.slice(lo, hi);
  }

  /** The writer's words where a mark is. */
  function without(src, m) {
    if (m.unclosed) return '';
    return m.open === '{==' ? refused(src, m.start + 3, m.end - 3, m.inside) : m.own ? '{~~' + refused(src, m.start + 3, m.end - 3, m.inside) + '~~}' : meaning(src, m).old;
  }

  /** A piece of text with the marks in it refused. */
  function refusedIn(text) {
    return refused(text, 0, text.length, pair(text).marks);
  }

  /** The same, with where each mark's words then are: { text, marks }, `old` in each of those, the outermost ones. */
  function refusedPlaces(text) {
    var marks = pair(text).marks.filter(function (m) { return !m.own || m.inside.length; });
    return { text: settledPlaces(text, marks, 'old'), marks: marks };
  }

  var WriteOnCriticMarks = { find: find, fencesIn: fencesIn, count: count, meaning: meaning, refusedIn: refusedIn, refusedPlaces: refusedPlaces, without: without };

  root.WriteOnCriticMarks = WriteOnCriticMarks;
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = WriteOnCriticMarks;
  }
})(typeof globalThis !== 'undefined' ? globalThis : this);
