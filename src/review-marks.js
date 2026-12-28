/*
 * Which takes and ghosted words of a draft are a reviewer's (stream #259, slice K5; docs/adr/0079).
 * They are known by where they are, never by what they say: the writer may have ghosted the same
 * word. claim() notes them as they are read in, follow() keeps hold of them from one state of the
 * draft to the next, and settle() takes or refuses them all. A change of a paragraph that held one of
 * the writer's own alike, or that may have moved one, leaves it unsure which is the reviewer's: none
 * is then, and `unsure` counts them. Nothing is stored: what is known is a
 * value the page holds (src/review-ui.js). Pure: Core is passed in.
 */
(function (root) {
  'use strict';

  // Stand before a piece while a text is being read (src/critic-read.js), and never reach a draft:
  // a take or struck words, and words the reviewer added that no take can hold, so they are ghosted.
  var MARK = '\uE010';
  var ADDED = '\uE011';
  var ROLES = { '\uE010': 'theirs', '\uE011': 'added' };
  var UNHELD = 'The reviewer added the ghosted words before this';
  var NOTE = '\uE012'; // on each side of a note made of the reviewer's comment, or of the app's own words
  var END = '\u0000'; // between a paragraph's takes, and between paragraphs

  function isPiece(tok) {
    return tok.kind === 'alt' || tok.kind === 'ghost';
  }

  /** Where the brace that closes the one at `at` ends. */
  function braceEnd(md, at) {
    for (var depth = 0; at < md.length; at += 1) {
      if (md[at] === '{') depth += 1;
      else if (md[at] === '}' && (depth -= 1) === 0) break;
    }
    return at + 1;
  }

  /** A text's tokens, each with the letters it is written in (`raw`): together they are the text, to the letter. */
  function tokensOf(md, Core) {
    var at = 0;
    return Core.parseInlineTokens(md).map(function (tok) {
      var from = at;
      if (tok.kind === 'text') at += tok.value.length;
      else if (tok.kind === 'ghost') at += tok.text.length + 6;
      else at = tok.kind === 'alt' ? braceEnd(md, at) : tok.end;
      return Object.assign(tok, { raw: md.slice(from, at) });
    });
  }

  /** A text as letters and pieces, { key, role } each: a role only where a mark stands before it. */
  function symbolsOf(md, Core) {
    var out = [];
    tokensOf(md, Core).forEach(function (tok) {
      var mark = ROLES[out[out.length - 1]] || '';
      if (mark && isPiece(tok)) out.pop();
      if (isPiece(tok)) out.push({ key: JSON.stringify(tok.kind === 'ghost' ? tok.text : tok.options), role: mark });
      else out = out.concat(tok.raw.split(''));
    });
    return out;
  }

  /** A block as it is now: { id, text, symbols }. */
  function lookAt(block, Core) {
    var symbols = (block.type === 'code' ? [] : block.variants).reduce(function (all, md) { return all.concat(symbolsOf(md, Core), END); }, []);
    return { id: block.id, text: JSON.stringify(block.variants), symbols: symbols };
  }

  function pieces(entries) {
    return entries.reduce(function (all, entry) {
      return all.concat(entry.symbols.filter(function (s) { return typeof s !== 'string'; }));
    }, []);
  }

  function look(blocks, Core) {
    return blocks.map(function (b) { return lookAt(b, Core); });
  }

  function clear(entries) {
    pieces(entries).forEach(function (p) { p.role = ''; });
    return entries;
  }

  /** How many of the entries' pieces are the reviewer's. */
  function count(entries) {
    return pieces(entries).filter(function (p) { return p.role; }).length;
  }

  function sameKeys(a, b) {
    return a.length === b.length && a.every(function (p, i) { return p.key === b[i].key; });
  }

  function giveRoles(from, to) {
    to.forEach(function (p, i) { p.role = from[i].role; });
  }

  /** The reviewer's pieces in `blocks`, which were read from the same text as `marked`, whose marks are still in it. */
  function claim(blocks, marked, Core) {
    var now = look(blocks, Core);
    var from = pieces(look(marked, Core));
    if (sameKeys(from, pieces(now))) giveRoles(from, pieces(now));
    return now;
  }

  function same(a, b) {
    return typeof a === 'string' || typeof b === 'string' ? a === b : a.key === b.key;
  }

  function join(entries) {
    return entries.reduce(function (all, e) { return all.concat(e.symbols); }, []);
  }

  /** How many symbols are the same at the start of two texts, or at the end, `most` at the most. */
  function alikeFrom(a, b, most, atEnd) {
    var n = 0;
    while (n < most && (atEnd ? same(a[a.length - 1 - n], b[b.length - 1 - n]) : same(a[n], b[n]))) n += 1;
    return n;
  }

  function onlyPieces(symbols) {
    return symbols.filter(function (s) { return typeof s !== 'string'; });
  }

  /** The keys that are both a piece of the reviewer's and one of the writer's. */
  function sharedKeys(symbols) {
    var ours = {};
    var theirs = {};
    onlyPieces(symbols).forEach(function (p) { (p.role ? theirs : ours)[p.key] = true; });
    return Object.keys(theirs).filter(function (key) { return ours[key]; });
  }

  /**
   * The roles of the text `was` given to `now`, as it stands after one change. What changed is found
   * twice, as much as can be being the same before it, then after it: a piece is the reviewer's only
   * where both say so, and where none of the writer's own was alike.
   */
  function carry(was, now) {
    var most = Math.min(was.length, now.length);
    var shared = sharedKeys(was);
    var shift = was.length - now.length;
    var start = alikeFrom(was, now, most, false);
    var end = alikeFrom(was, now, most, true);
    function role(i) {
      var head = i < start ? was[i].role : i >= now.length - Math.min(end, most - start) ? was[i + shift].role : '';
      var tail = i >= now.length - end ? was[i + shift].role : i < Math.min(start, most - end) ? was[i].role : '';
      return head === tail ? head : '';
    }
    now.forEach(function (s, i) {
      if (typeof s !== 'string') s.role = shared.indexOf(s.key) === -1 ? role(i) : '';
    });
  }

  /** How many of the reviewer's pieces in `was` are not known in `now`, though ones alike are there. One that is nowhere was settled by hand. */
  function lostIn(was, now) {
    function tally(symbols, known) {
      return onlyPieces(symbols).reduce(function (n, p) {
        if (Boolean(p.role) === known) n[p.key] = (n[p.key] || 0) + 1;
        return n;
      }, {});
    }
    var had = tally(was, true);
    var has = tally(now, true);
    var open = tally(now, false);
    return Object.keys(had).reduce(function (n, key) {
      return n + Math.min(had[key] - (has[key] || 0), open[key] || 0);
    }, 0);
  }

  function ids(entries) {
    return entries.map(function (e) { return e.id; }).sort().join('\n');
  }

  /** The reviewer's pieces after a change of the draft: `held` as it was before, and the blocks as they are now. */
  function follow(held, blocks, Core) {
    var was = {};
    held.forEach(function (e) { was[e.id] = e; });
    var stayed = {};
    var now = blocks.map(function (b) {
      var e = was[b.id];
      if (!e || e.text !== JSON.stringify(b.variants)) return lookAt(b, Core);
      stayed[b.id] = true;
      return e;
    });
    var changed = function (e) { return !stayed[e.id]; };
    var old = held.filter(changed);
    var fresh = now.filter(changed);
    // The same paragraphs, each changed: each by itself. Else one was split, joined, made or lost: all as one text.
    if (ids(old) === ids(fresh)) fresh.forEach(function (e) { carry(was[e.id].symbols, e.symbols); });
    else carry(join(old), join(fresh));
    now.unsure = unsure(held) + lostIn(join(old), join(fresh));
    return now;
  }

  /** How many of the reviewer's pieces can't be told from the writer's own any more. */
  function unsure(held) {
    return held.unsure || 0;
  }

  /**
   * The reviewer's pieces after a paste: `before` and `blocks` are the draft before it and after, and
   * `marked` is what was pasted, its marks still in it. The place is found by the difference; where
   * it could be more than one, since what was pasted repeats the words beside it, none is claimed.
   */
  function claimPasted(before, blocks, marked, Core) {
    var now = clear(look(blocks, Core));
    var a = join(look(before, Core));
    var b = join(now);
    var pasted = pieces(look(marked, Core));
    var from = alikeFrom(a, b, Math.min(a.length, b.length), false);
    var to = b.length - alikeFrom(a, b, Math.min(a.length, b.length) - from, true);
    var places = [];
    for (;;) {
      var here = onlyPieces(b.slice(from, to));
      if (sameKeys(pasted, here) && (!places.length || places[0][0] !== here[0])) places.unshift(here);
      if (from === 0 || !same(b[from - 1], b[to - 1])) break;
      from -= 1;
      to -= 1;
    }
    if (places.length === 1) giveRoles(pasted, places[0]);
    else now.unsure = pasted.filter(function (p) { return p.role; }).length;
    return now;
  }

  /* Settling them ------------------------------------------------------------------------------ */

  /** The words a piece leaves: the reviewer's when `taken`, else the writer's. */
  function left(tok, role, taken) {
    if (tok.kind === 'alt') return tok.options[taken ? 1 : 0];
    return taken === (role === 'added') ? tok.text : '';
  }

  function hasWords(block) {
    return block.variants.join('').trim() !== '';
  }

  /**
   * The blocks with every piece of the reviewer's settled, their words when `taken` and the writer's
   * when not: { blocks, count }. All else is as it was, to the letter: no gap is closed, as the marks
   * themselves would leave it. A paragraph left with no words goes. `held` is what claim or follow gave
   * for these blocks.
   */
  function settle(blocks, held, taken, Core) {
    function settled(md, next) {
      var after = '';
      return tokensOf(md, Core).map(function (tok) {
        var role = isPiece(tok) ? next.next().value.role : '';
        var stale = after === 'added' && tok.kind === 'note' && tok.text === UNHELD;
        after = role;
        if (stale) return '';
        return role ? left(tok, role, taken) : tok.raw;
      }).join('').trim();
    }
    var out = blocks.map(function (b, i) {
      if (!count([held[i]])) return b;
      var next = pieces([held[i]]).values();
      return Object.assign({}, b, { variants: b.variants.map(function (md) { return settled(md, next); }) });
    }).filter(function (b, i) { return hasWords(b) || !hasWords(blocks[i]); });
    return { blocks: out.length ? out : [Core.createBlock('p', [''])], count: count(held) };
  }

  /** The text without the marks that stand in it while it is read. */
  function strip(text) {
    return text.replace(/[\uE010-\uE012]/g, '');
  }

  var WriteOnReviewMarks = {
    MARK: MARK, ADDED: ADDED, NOTE: NOTE, UNHELD: UNHELD,
    claim: claim, claimPasted: claimPasted, count: count, follow: follow, settle: settle, strip: strip, unsure: unsure
  };

  root.WriteOnReviewMarks = WriteOnReviewMarks;
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = WriteOnReviewMarks;
  }
})(typeof globalThis !== 'undefined' ? globalThis : this);
