/*
 * Write_On Find
 * Find and replace on the working Markdown (docs/reviews/2026-12-11-ui-slices.md, slice 6). Each
 * block's takes are read as the working format writes them: the words that show, the other takes
 * of an inline alternative ({a || >b}) and ghosted words ({~~c~~}). Other paragraph takes and
 * ghosted paragraphs come from the block itself. Matches never cross that markup, so a replace
 * cannot break it.
 */
(function (root) {
  'use strict';

  var WORD = '[\\p{L}\\p{N}_]';

  function segment(start, end, where) {
    return { start: start, end: end, where: where };
  }

  /** The end of the brace that opens at i, counting nested braces; -1 when it never closes. */
  function closingBrace(text, i) {
    var depth = 0;
    for (var j = i; j < text.length; j += 1) {
      if (text[j] === '{') depth += 1;
      else if (text[j] === '}' && (depth -= 1) === 0) return j;
    }
    return -1;
  }

  /** The parts of an alternative's inside between top-level '||', as [start, end) in the text. */
  function pipeParts(text, from, to) {
    var parts = [];
    var depth = 0;
    var start = from;
    for (var i = from; i < to; i += 1) {
      if (text[i] === '{') depth += 1;
      else if (text[i] === '}') depth = Math.max(0, depth - 1);
      else if (depth === 0 && text[i] === '|' && text[i + 1] === '|') {
        parts.push([start, i]);
        start = i + 2;
        i += 1;
      }
    }
    parts.push([start, to]);
    return parts;
  }

  /** One take of an alternative, trimmed, without its '>' mark: [start, end, chosen]. */
  function option(text, part, idx) {
    var s = part[0];
    var e = part[1];
    while (s < e && /\s/.test(text[s])) s += 1;
    while (e > s && /\s/.test(text[e - 1])) e -= 1;
    var chosen = idx > 0 && text[s] === '>';
    if (chosen) {
      s += 1;
      while (s < e && /\s/.test(text[s])) s += 1;
    }
    return [s, e, chosen];
  }

  /** The takes of the alternative in text[open..close], or null when it is no alternative. */
  function alternative(text, open, close) {
    var from = open + 1;
    var chord = /^#[A-Za-z0-9_-]+:/.exec(text.slice(from, close));
    if (chord) from += chord[0].length;
    var parts = pipeParts(text, from, close);
    if (parts.length < 2) return null;
    var opts = parts.map(function (p, idx) { return option(text, p, idx); });
    var active = opts.reduce(function (a, o, idx) { return o[2] ? idx : a; }, 0);
    return opts.map(function (o, idx) { return segment(o[0], o[1], idx === active ? 'text' : 'alternative'); });
  }

  /** The inline markup that opens at i: its segments and where it ends, or null. */
  function markupAt(text, i) {
    if (text.startsWith('{~~', i)) {
      var ghostEnd = text.indexOf('~~}', i + 3);
      return ghostEnd === -1 ? null : { parts: [segment(i + 3, ghostEnd, 'ghost')], end: ghostEnd + 3 };
    }
    var close = closingBrace(text, i);
    var parts = close === -1 ? null : alternative(text, i, close);
    return parts ? { parts: parts, end: close + 1 } : null;
  }

  /** A take, split into the searchable runs between its markup, each marked text, alternative or ghost. */
  function segments(text) {
    var out = [];
    var plainFrom = 0;
    var i = 0;
    while (i < text.length) {
      var markup = text[i] === '{' ? markupAt(text, i) : null;
      if (!markup) {
        i += 1;
        continue;
      }
      if (i > plainFrom) out.push(segment(plainFrom, i, 'text'));
      out.push.apply(out, markup.parts);
      i = plainFrom = markup.end;
    }
    if (text.length > plainFrom) out.push(segment(plainFrom, text.length, 'text'));
    return out;
  }

  /** The query as a global regular expression, or null for an empty query. */
  function pattern(query, opts) {
    if (!query) return null;
    var body = query.replace(/[.*+?^${}()|[\]\\/]/g, '\\$&');
    if (opts.wholeWord) body = '(?<!' + WORD + ')' + body + '(?!' + WORD + ')';
    return new RegExp(body, opts.caseSensitive ? 'gu' : 'giu');
  }

  function wanted(where, opts) {
    return where === 'text' || (where === 'alternative' && Boolean(opts.alternatives)) || (where === 'ghost' && Boolean(opts.ghosts));
  }

  function matchesIn(text, re, seg) {
    var found = [];
    var part = text.slice(seg.start, seg.end);
    var m;
    re.lastIndex = 0;
    while ((m = re.exec(part)) !== null) {
      found.push({ start: seg.start + m.index, end: seg.start + m.index + m[0].length, where: seg.where });
    }
    return found;
  }

  /** The matches of a query in one take, in order, each with where it is. */
  function findInText(text, query, opts) {
    var o = opts || {};
    var re = pattern(query, o);
    if (!re) return [];
    return segments(String(text)).filter(function (s) { return wanted(s.where, o); }).reduce(function (all, s) {
      return all.concat(matchesIn(text, re, s));
    }, []);
  }

  /** Which of a block's takes are searched: the one that shows, and the others when asked. */
  function takesOf(b, opts) {
    if (b.type === 'hr' || (b.ghosted && !opts.ghosts)) return [];
    return (b.variants || []).map(function (v, n) { return n; }).filter(function (n) {
      return n === (b.activeVariant || 0) || Boolean(opts.alternatives);
    });
  }

  function blockWhere(b, n, where) {
    if (b.ghosted) return 'ghost';
    return n === (b.activeVariant || 0) ? where : 'alternative';
  }

  /** Every match in the draft's blocks, in reading order. */
  function find(blocks, query, opts) {
    var o = opts || {};
    var out = [];
    (blocks || []).forEach(function (b, blockIndex) {
      takesOf(b, o).forEach(function (n) {
        findInText(b.variants[n], query, o).forEach(function (m) {
          out.push({ blockIndex: blockIndex, blockId: b.id, variant: n, start: m.start, end: m.end, where: blockWhere(b, n, m.where) });
        });
      });
    });
    return out;
  }

  /** New blocks with the given matches replaced; the blocks passed in are not changed. */
  function replace(blocks, matches, replacement) {
    var out = blocks.slice();
    matches.slice().sort(function (a, b) { return b.start - a.start; }).forEach(function (m) {
      var b = out[m.blockIndex];
      if (b === blocks[m.blockIndex]) out[m.blockIndex] = b = Object.assign({}, b, { variants: b.variants.slice() });
      var v = b.variants[m.variant];
      b.variants[m.variant] = v.slice(0, m.start) + replacement + v.slice(m.end);
    });
    return out;
  }

  function compare(a, b) {
    return a.blockIndex - b.blockIndex || a.variant - b.variant || a.start - b.start;
  }

  /** The first match after a replace, past the words put in; wraps to 0, -1 when none are left. */
  function indexAfter(matches, replaced, length) {
    if (!matches.length) return -1;
    var past = Object.assign({}, replaced, { start: replaced.start + length });
    var i = matches.findIndex(function (m) { return compare(m, past) >= 0; });
    return i === -1 ? 0 : i;
  }

  /** The next match after Next (+1) or Previous (-1), wrapping; -1 when there is none. */
  function step(index, delta, count) {
    if (!count) return -1;
    return (index + delta + count) % count;
  }

  var WHERE_LABEL = { text: '', alternative: ' · in an alternative', ghost: ' · ghosted' };

  /** "2 of 5", with where the match is; "No matches"; nothing while the query is empty. */
  function countLabel(query, matches, index) {
    if (!query) return '';
    if (!matches.length) return 'No matches';
    return (index + 1) + ' of ' + matches.length + WHERE_LABEL[matches[index].where];
  }

  var WriteOnFind = {
    segments: segments,
    pattern: pattern,
    findInText: findInText,
    find: find,
    replace: replace,
    indexAfter: indexAfter,
    step: step,
    countLabel: countLabel
  };

  root.WriteOnFind = WriteOnFind;
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = WriteOnFind;
  }
})(typeof globalThis !== 'undefined' ? globalThis : this);
