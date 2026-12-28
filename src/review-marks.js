/*
 * Which takes and ghosted words of a draft are a reviewer's (stream #259, slice K5; docs/adr/0079).
 * They are known by where they are, never by what they say: the writer may have ghosted the same
 * word. claim() notes them as they are read in, follow() keeps hold of them from one state of the
 * draft to the next, and settle() takes or refuses them all. Where a change leaves it unsure which of
 * two alike is the reviewer's, neither is, and it stays open. Nothing is stored: what is known is a
 * value the page holds (src/review-ui.js). Pure: Core is passed in.
 */
(function (root) {
  'use strict';

  var Tables = root.WriteOnTables || require('./tables.js');

  // Stand before a piece while a text is being read (src/critic-read.js), and never reach a draft:
  // a take or struck words, and words the reviewer added that no take can hold, so they are ghosted.
  var MARK = '\uE010';
  var ADDED = '\uE011';
  var ROLES = { '\uE010': 'theirs', '\uE011': 'added' };
  var UNHELD = 'The reviewer added the ghosted words before this';
  var END = '\u0000'; // between a paragraph's takes, a table's cells and paragraphs

  function isPiece(tok) {
    return tok.kind === 'alt' || tok.kind === 'ghost';
  }

  /** The texts a block holds, each read on its own: its takes, or its table's cells; none in code. */
  function textsOf(block) {
    if (block.type === 'code') return [];
    if (block.type !== 'table') return block.variants;
    return block.variants.reduce(function (all, md) {
      return all.concat.apply(all, Tables.parse(md).rows);
    }, []);
  }

  /** A text as letters and pieces, { key, role } each: a role only where a mark stands before it. */
  function symbolsOf(md, Core) {
    var out = [];
    Core.parseInlineTokens(md).forEach(function (tok) {
      var mark = ROLES[out[out.length - 1]] || '';
      if (mark && isPiece(tok)) out.pop();
      if (isPiece(tok)) out.push({ key: JSON.stringify(tok.kind === 'ghost' ? tok.text : tok.options), role: mark });
      else out = out.concat(Core.serializeInlineTokens([tok]).split(''));
    });
    return out;
  }

  /** A block as it is now: { id, text, symbols }. */
  function lookAt(block, Core) {
    var symbols = textsOf(block).reduce(function (all, md) { return all.concat(symbolsOf(md, Core), END); }, []);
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

  /** Where two texts differ: how many symbols are the same before that, and after it. */
  function difference(a, b) {
    var most = Math.min(a.length, b.length);
    var before = 0;
    while (before < most && same(a[before], b[before])) before += 1;
    var after = 0;
    while (after < most - before && same(a[a.length - 1 - after], b[b.length - 1 - after])) after += 1;
    return { before: before, after: after };
  }

  function byKey(list) {
    return list.filter(function (s) { return typeof s !== 'string'; }).reduce(function (all, p) {
      (all[p.key] = all[p.key] || []).push(p);
      return all;
    }, Object.create(null));
  }

  /** The roles in a part that changed: in order where as many alike are there as were, and where all alike were the reviewer's; else none. */
  function carryChanged(was, now) {
    var old = byKey(was);
    var fresh = byKey(now);
    Object.keys(fresh).forEach(function (key) {
      var a = old[key] || [];
      var b = fresh[key];
      var allTheirs = a.every(function (p) { return p.role; });
      if (a.length === b.length || (allTheirs && b.length < a.length)) giveRoles(a, b);
    });
  }

  /** The roles of the text `was` given to `now`, as it stands after one change. */
  function carry(was, now) {
    var d = difference(was, now);
    var shift = was.length - now.length;
    now.forEach(function (s, i) {
      if (typeof s === 'string') return;
      if (i < d.before) s.role = was[i].role;
      else if (i >= now.length - d.after) s.role = was[i + shift].role;
    });
    carryChanged(was.slice(d.before, was.length - d.after), now.slice(d.before, now.length - d.after));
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
    carry(join(held.filter(changed)), join(now.filter(changed)));
    return now;
  }

  /**
   * The reviewer's pieces after a paste: `before` and `blocks` are the draft before it and after, and
   * `marked` is what was pasted, its marks still in it. The place is found by the difference; where
   * what was pasted repeats the words beside it, by the pieces' order.
   */
  function claimPasted(before, blocks, marked, Core) {
    var now = clear(look(blocks, Core));
    var a = join(look(before, Core));
    var b = join(now);
    var pasted = pieces(look(marked, Core));
    var d = difference(a, b);
    var from = d.before;
    var to = b.length - d.after;
    for (;;) {
      var here = pieces([{ symbols: b.slice(from, to) }]);
      if (sameKeys(pasted, here)) {
        giveRoles(pasted, here);
        return now;
      }
      if (from === 0 || !same(b[from - 1], b[to - 1])) return now;
      from -= 1;
      to -= 1;
    }
  }

  /* Settling them ------------------------------------------------------------------------------ */

  /** The words a piece leaves: the reviewer's when `taken`, else the writer's. */
  function left(tok, role, taken) {
    if (tok.kind === 'alt') return tok.options[taken ? 1 : 0];
    return taken === (role === 'added') ? tok.text : '';
  }

  /** A block's texts put through `fn`, in textsOf's order. */
  function mapTexts(block, fn) {
    if (block.type === 'code') return block;
    return Object.assign({}, block, { variants: block.variants.map(function (md) { return block.type === 'table' ? Tables.map(md, fn) : fn(md); }) });
  }

  function hasWords(block) {
    return block.variants.join('').trim() !== '';
  }

  /**
   * The blocks with every piece of the reviewer's settled, their words when `taken` and the writer's
   * when not: { blocks, count }. All else is as it was; a paragraph left with no words goes. `held` is
   * what claim or follow gave for these blocks.
   */
  function settle(blocks, held, taken, Core) {
    var n = count(held);
    var next = pieces(held).values();
    function settled(md) {
      var after = '';
      var hit = false;
      var parts = Core.parseInlineTokens(md).map(function (tok) {
        var role = isPiece(tok) ? next.next().value.role : '';
        var stale = after === 'added' && tok.kind === 'note' && tok.text === UNHELD;
        after = role;
        hit = hit || Boolean(role);
        if (stale) return '';
        return role ? left(tok, role, taken) : Core.serializeInlineTokens([tok]);
      });
      return hit ? Core.joinPieces(parts) : md;
    }
    var out = blocks.map(function (b, i) {
      return count([held[i]]) ? mapTexts(b, settled) : skip(b, held[i]);
    }).filter(function (b, i) { return hasWords(b) || !hasWords(blocks[i]); });
    /** A block with none of the reviewer's: kept as it is, its own pieces passed over. */
    function skip(b, entry) {
      pieces([entry]).forEach(function () { next.next(); });
      return b;
    }
    return { blocks: out.length ? out : [Core.createBlock('p', [''])], count: n };
  }

  /** The text without the marks that stand in it while it is read. */
  function strip(text) {
    return text.replace(/[\uE010\uE011]/g, '');
  }

  var WriteOnReviewMarks = {
    MARK: MARK, ADDED: ADDED, UNHELD: UNHELD,
    claim: claim, claimPasted: claimPasted, count: count, follow: follow, settle: settle, strip: strip
  };

  root.WriteOnReviewMarks = WriteOnReviewMarks;
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = WriteOnReviewMarks;
  }
})(typeof globalThis !== 'undefined' ? globalThis : this);
