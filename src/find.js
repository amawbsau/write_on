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
  var Emphasis = root.WriteOnEmphasis || require('./emphasis.js');
  var InlineRuns = root.WriteOnInlineRuns || require('./inline-runs.js');

  /** The core, loaded before this module on the page; required in Node only when first used. */
  function core() {
    return root.WriteOnCore || require('./core.js');
  }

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

  /** The next place to look from at i: past a substitution, which is typed text (src/inline-runs.js), or null. */
  function typedEnd(text, i) {
    var end = InlineRuns.substitutionEnd(text, i);
    return end === -1 ? null : end;
  }

  /** A take, split into the searchable runs between its markup, each marked text, alternative or ghost. */
  function segments(text) {
    var out = [];
    var plainFrom = 0;
    var i = 0;
    while (i < text.length) {
      var typed = typedEnd(text, i);
      if (typed !== null) {
        i = typed;
        continue;
      }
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

  // The inline runs the editor renders, as src/inline-runs.js has them: code, equations, images,
  // links, bold and italic.
  var INLINE_RUNS = InlineRuns.createInlineRunRegex().source;

  // Side and margin notes (^[note], [note]{.marginnote}) show in the margin, not in the run, and
  // a new thought ([words]{.newthought}) shows its words without its marks (writing help 14).
  var NOTE_RUNS = /\^\[[^\]\n]*\]|\[[^\]\n]*\]\{\.(?:marginnote|newthought)\}/.source;
  var NEW_THOUGHT_END = ']{.newthought}';

  /** How many characters of mark a run's token has at each end; -1 for an equation, image or note, which shows no words. */
  function markLength(token) {
    if ('$!^['.indexOf(token[0]) !== -1) return -1;
    if (token[0] === '`') return fenceLength(token);
    return /^(\*\*\*|\*\*|\*|__|_|~~)/.exec(token)[0].length;
  }

  /** A code span's fence, and the space inside it the page leaves out when both ends have one. */
  function fenceLength(token) {
    var n = /^`+/.exec(token)[0].length;
    var inner = token.slice(n, -n);
    return n + (/^ [\s\S]* $/.test(inner) && inner.trim() !== '' ? 1 : 0);
  }

  // A link's words show; its [ is a mark and its ](address) is never searched, so Replace all can't break it.
  var LINK_TAIL = /\]\([^()\s]+\)$/;

  function hiddenRun(s, e, token) {
    if (token.endsWith(NEW_THOUGHT_END)) return [{ start: s, end: s + 1 }, { start: e - NEW_THOUGHT_END.length, end: e }];
    if (token.startsWith('{~~')) return []; // a substitution shows every mark
    if (token === '\\\n') return [{ start: s, end: e, atom: true }];
    if (token[0] === '\\') return [{ start: s, end: s + 1 }];
    if (token[0] === '<') return [{ start: s, end: s + 1 }, { start: e - 1, end: e }];
    var tail = token[0] === '[' ? LINK_TAIL.exec(token) : null;
    if (tail) return [{ start: s, end: s + 1 }, { start: e - tail[0].length, end: e, atom: true }];
    var d = markLength(token);
    if (d < 0) return [{ start: s, end: e, atom: true }];
    return [{ start: s, end: s + d }, { start: e - d, end: e }];
  }

  /**
   * What the page does not show as words in text[from..to): equations, images and notes (atoms,
   * which are not searched) and the marks around code, bold, italic and a new thought.
   */
  function hiddenIn(text, from, to) {
    var Core = core();
    var part = text.slice(from, to);
    if (Core.readsFlat(part)) return flatHidden(text, from, to);
    var atoms = new RegExp(NOTE_RUNS + '|' + Core.INLINE_ATOMS.source);
    return Emphasis.marks(part, atoms).reduce(function (out, h) {
      var s = from + h.start;
      var e = from + h.end;
      return out.concat(h.atom !== undefined ? hiddenRun(s, e, h.atom) : [{ start: s, end: e }]);
    }, []);
  }

  /** As hiddenIn, for a line the page reads the old flat way (src/core.js, readsFlat). */
  function flatHidden(text, from, to) {
    var re = new RegExp(NOTE_RUNS + '|' + INLINE_RUNS, 'g');
    var part = text.slice(from, to);
    var out = [];
    var m;
    while ((m = re.exec(part)) !== null) {
      var s = from + m.index;
      out = out.concat(hiddenRun(s, s + m[0].length, m[0]));
    }
    return out;
  }

  /** A searchable run, split round its equations and images. */
  function withoutAtoms(text, seg) {
    var out = [];
    var from = seg.start;
    hiddenIn(text, seg.start, seg.end).forEach(function (h) {
      if (!h.atom) return;
      if (h.start > from) out.push(segment(from, h.start, seg.where));
      from = h.end;
    });
    if (seg.end > from) out.push(segment(from, seg.end, seg.where));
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
    var str = String(text);
    return segments(str).filter(function (s) { return wanted(s.where, o); }).reduce(function (all, s) {
      return withoutAtoms(str, s).reduce(function (acc, part) { return acc.concat(matchesIn(str, re, part)); }, all);
    }, []);
  }

  function run(markup, inMarkup, start, end) {
    return { markup: markup, inMarkup: inMarkup, start: start, end: end };
  }

  function shownTake(n, markup) {
    var take = markup.parts.filter(function (p) { return p.where === 'text'; })[0];
    return run(n, true, take.start, take.end);
  }

  /**
   * The run of words on the page that holds text[at]: the words after the n-th alternative or
   * ghost (inMarkup false), or the n-th alternative's shown take (inMarkup true).
   */
  function runOf(text, at) {
    var n = 0;
    var from = 0;
    for (var i = 0; i < text.length; i += 1) {
      var markup = text[i] === '{' ? markupAt(text, i) : null;
      if (!markup) continue;
      if (at < i) return run(n, false, from, i);
      if (at < markup.end) return shownTake(n, markup);
      n += 1;
      from = markup.end;
      i = from - 1;
    }
    return run(n, false, from, text.length);
  }

  /** How many of the words shown in a run come before text[at]. */
  function shownBefore(hidden, from, at) {
    return hidden.reduce(function (n, h) { return n - Math.max(0, Math.min(at, h.end) - Math.max(from, h.start)); }, at - from);
  }

  /**
   * Where a match in the words that show sits on the page: its run (runOf) and its start and end
   * in that run's shown words, which leave out formatting marks, equations and images. null for
   * a match in another take or in ghosted words, which the page does not show as such.
   */
  function pagePlace(text, match) {
    if (match.where !== 'text') return null;
    var str = String(text);
    var place = runOf(str, match.start);
    var hidden = hiddenIn(str, place.start, place.end);
    place.start = shownBefore(hidden, place.start, match.start);
    place.end = place.start + shownBefore(hidden, match.start, match.end);
    return place;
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

  /** Whether text[at] is in a take of an inline alternative. */
  function inTake(text, at) {
    for (var i = 0; i <= at; i += 1) {
      var markup = text[i] === '{' ? markupAt(text, i) : null;
      if (!markup) continue;
      if (at < markup.end) return markup.parts.length > 1; // a ghost has one part
      i = markup.end - 1;
    }
    return false;
  }

  var SPOT = '\uE003'; // stands for the replaced words while the take is found

  /** Whether the take that text[m.start..m.end) is in can't hold the replacement (Core.takeHolds). */
  function breaksTake(text, m, replacement) {
    if (!inTake(text, m.start)) return false;
    var Core = core();
    var before = text.slice(0, m.start);
    var after = text.slice(m.end);
    var place = -1;
    var tokens = Core.parseInlineTokens(before + SPOT + after);
    var at = tokens.findIndex(function (t) {
      place = t.kind === 'alt' ? t.options.findIndex(function (o) { return o.indexOf(SPOT) !== -1; }) : -1;
      return place !== -1;
    });
    if (at === -1) return true;
    var words = tokens[at].options[place].split(SPOT).join(replacement).trim();
    if (!Core.takeHolds(tokens, at, place, words)) return true;
    tokens[at].options[place] = words;
    // The takes may be written closer together than the app writes them ({a||b}): read them as they are.
    return Core.serializeInlineTokens(Core.parseInlineTokens(before + replacement + after)) !== Core.serializeInlineTokens(tokens);
  }

  /**
   * New blocks with the given matches replaced, but for those in a take that can't hold the new
   * words, which are `left`; the blocks passed in are not changed.
   */
  function replacing(blocks, matches, replacement) {
    var out = blocks.slice();
    var left = [];
    matches.slice().sort(function (a, b) { return b.start - a.start; }).forEach(function (m) {
      var b = out[m.blockIndex];
      if (b === blocks[m.blockIndex]) out[m.blockIndex] = b = Object.assign({}, b, { variants: b.variants.slice() });
      var v = b.variants[m.variant];
      if (breaksTake(v, m, replacement)) left.push(m);
      else b.variants[m.variant] = v.slice(0, m.start) + replacement + v.slice(m.end);
    });
    return { blocks: out, left: left };
  }

  function replace(blocks, matches, replacement) {
    return replacing(blocks, matches, replacement).blocks;
  }

  /** What Replace all did: "Replaced 3 matches", and how many a take couldn't take. */
  function replacedLabel(done, left) {
    var label = 'Replaced ' + done + (done === 1 ? ' match' : ' matches');
    if (!left) return label;
    return label + (left === 1 ? '; 1 is in a take that' : '; ' + left + ' are in takes that') + ' can’t hold the new words';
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

  /**
   * Which match is current after the page changes under an open search: the one nearest the
   * previous current match in its paragraph and take, else the next after it (wrapping to the
   * first); 0 with no previous match, -1 when none are left.
   */
  function keep(matches, previous) {
    if (!matches.length) return -1;
    if (!previous) return 0;
    var best = -1;
    matches.forEach(function (m, i) {
      if (m.blockId !== previous.blockId || m.variant !== previous.variant) return;
      if (best === -1 || Math.abs(m.start - previous.start) < Math.abs(matches[best].start - previous.start)) best = i;
    });
    return best !== -1 ? best : indexAfter(matches, previous, 0);
  }

  /** The next match after Next (+1) or Previous (-1), wrapping; -1 when there is none. */
  function step(index, delta, count) {
    if (!count) return -1;
    return (index + delta + count) % count;
  }

  var WHERE_LABEL = { text: '', alternative: ' · in a take', ghost: ' · ghosted' };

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
    replacing: replacing,
    replacedLabel: replacedLabel,
    indexAfter: indexAfter,
    keep: keep,
    step: step,
    countLabel: countLabel,
    pagePlace: pagePlace,
    INLINE_RUNS: INLINE_RUNS
  };

  root.WriteOnFind = WriteOnFind;
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = WriteOnFind;
  }
})(typeof globalThis !== 'undefined' ? globalThis : this);
