/*
 * Which takes and ghosted words of a draft are a reviewer's (stream #259, slice K7; docs/adr/0079).
 * They are known by where they are, never by what they say: the writer may have ghosted the same
 * word. claim() notes them as they are read in, follow() keeps hold of them from one state of the
 * draft to the next, and settle() takes or refuses them all. A change of a paragraph that held one of
 * the writer's own alike, or that may have moved one, leaves it unsure which is the reviewer's: none
 * is then, and `unsure` counts them. bare() is what settling them leaves with the reviewer's notes
 * out, for src/critic-read.js to compare to the letter. Nothing is stored: what is known is a value
 * the page holds (src/review-ui.js). Pure: Core is passed in.
 */
(function (root) {
  'use strict';

  var Formats = root.WriteOnFormats || require('./md-formats.js');

  // Stand before a piece while a text is being read (src/critic-read.js), and never reach a draft:
  // a take or struck words;
  // the same where the heading's, item's or quote's own mark is in the reviewer's, and goes with the words.
  var MARK = '\uE010';
  var MARK_WHOLE = '\uE013';
  var ROLES = { '\uE010': 'theirs', '\uE013': 'theirs whole' };
  var NOTE = '\uE012'; // on each side of a note made of the reviewer's comment, or of the app's own words
  var MOST_BY_HAND = 20;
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

  /** A text as letters and pieces, { key, role } each, added to `out`: a role only where a mark stands before it. What its notes say goes to `notes`. */
  function symbolsOf(md, Core, out, notes) {
    tokensOf(md, Core).forEach(function (tok) {
      if (tok.kind === 'note') notes.push(tok.text);
      var mark = ROLES[out[out.length - 1]] || '';
      if (mark && isPiece(tok)) out.pop();
      if (isPiece(tok)) out.push({ key: keyOf(tok), role: mark });
      else for (var i = 0; i < tok.raw.length; i += 1) out.push(tok.raw[i]);
    });
    return out;
  }

  /** A block as it is now: { id, text, symbols, notes }, and `whole` once a piece of it that had the block's own mark was the reviewer's (follow). */
  function lookAt(block, Core) {
    var symbols = [];
    var notes = [];
    (block.type === 'code' ? [] : block.variants).forEach(function (md) { symbolsOf(md, Core, symbols, notes).push(END); });
    return { id: block.id, text: JSON.stringify(block.variants), symbols: symbols, notes: notes };
  }

  function pieces(entries) {
    return onlyPieces(join(entries));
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
    var all = [];
    entries.forEach(function (e) { e.symbols.forEach(function (s) { all.push(s); }); });
    return all;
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

  /** How many pieces there are of each key, those that are the reviewer's (`known`) or those that aren't. */
  function tally(symbols, known) {
    return onlyPieces(symbols).reduce(function (n, p) {
      if (Boolean(p.role) === known) n[p.key] = (n[p.key] || 0) + 1;
      return n;
    }, {});
  }

  /** The reviewer's pieces in `was` that are not known in `now`, though ones alike are there: how many of each key. One that is nowhere was settled by hand. */
  function lostIn(was, now) {
    var had = tally(was, true);
    var has = tally(now, true);
    var open = tally(now, false);
    Object.keys(had).forEach(function (key) { had[key] = Math.min(had[key] - (has[key] || 0), open[key] || 0); });
    return had;
  }

  /** Those that can't be told, `lost` and `more` of them, as many of each as `now` still has ones alike. */
  function stillLost(lost, more, now) {
    var all = Object.assign({}, lost);
    Object.keys(more).forEach(function (key) { if (more[key] > 0) all[key] = (all[key] || 0) + more[key]; });
    if (!Object.keys(all).length) return all;
    var has = tally(join(now), false);
    Object.keys(all).forEach(function (key) {
      all[key] = Math.min(all[key], has[key] || 0);
      if (!all[key]) delete all[key];
    });
    return all;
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
    fresh.forEach(function (e) { e.whole = Boolean(was[e.id]) && isWhole(was[e.id]); });
    now.lost = stillLost(held.lost, lostIn(join(old), join(fresh)), now);
    return now;
  }

  function keyOf(tok) {
    return JSON.stringify(tok.kind === 'ghost' ? tok.text : tok.options);
  }

  /** How many of the reviewer's pieces can't be told from the writer's own any more. */
  function unsure(held) {
    var lost = held.lost || {};
    return Object.keys(lost).reduce(function (n, key) { return n + lost[key]; }, 0);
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
    else now.lost = tally(pasted, true);
    return now;
  }

  /* Settling them ------------------------------------------------------------------------------ */

  /** The words a piece leaves: the reviewer's when `taken`, else the writer's. */
  function left(tok, taken) {
    if (tok.kind === 'alt') return tok.options[taken ? 1 : 0];
    return taken ? '' : tok.text;
  }

  /** A block's text settled, a take of the paragraph at a time: `next` gives the roles of its pieces, `drop` says which notes go too. */
  function settledText(block, md, next, taken, drop, Core) {
    var text = tokensOf(md, Core).map(function (tok) {
      var role = isPiece(tok) ? next.next().value.role : '';
      if (tok.kind === 'note' && drop(tok)) return '';
      return role ? left(tok, taken) : tok.raw;
    }).join('');
    return block.type === 'table' ? text : text.trim();
  }

  function settledTexts(block, entry, taken, drop, Core) {
    var next = pieces([entry]).values();
    return block.variants.map(function (md) { return settledText(block, md, next, taken, drop, Core); });
  }

  function never() { return false; }
  function always() { return true; }

  /** Whether a block left with no words goes: a paragraph or a quote does, and any other whose own mark is the reviewer's too. */
  function goesEmpty(block, entry) {
    return block.type === 'p' || block.type === 'quote' || isWhole(entry);
  }

  /** A block none of whose words are left: gone, or, with a note still in it, that note's paragraph. */
  function unmarked(block, made) {
    if (!made.variants.join('').trim()) return null;
    var left = Object.assign({}, made, block.type === 'quote' ? {} : { type: 'p' });
    delete left.indent;
    delete left.start;
    return left;
  }

  /** Whether a block's own mark is the reviewer's: one of its pieces says so, or did before it was chosen. */
  function isWhole(entry) {
    return Boolean(entry.whole) || pieces([entry]).some(function (p) { return / whole$/.test(p.role); });
  }

  /** The blocks that are left, each list's number where it now begins; never none. */
  function afterSettling(blocks, Core) {
    var out = Formats.settleStarts(blocks.map(function (b) { return b.start === undefined ? b : Object.assign({}, b); }));
    return out.length ? out : [Core.createBlock('p', [''])];
  }

  /** A block with the reviewer's pieces settled: null when it goes. A note left alone where a whole item went is a paragraph. */
  function settledBlock(block, entry, taken, Core) {
    if (!count([entry])) return block;
    var made = Object.assign({}, block, { variants: settledTexts(block, entry, taken, never, Core) });
    if (!goesEmpty(block, entry) || settledTexts(block, entry, taken, always, Core).join('')) return made;
    return unmarked(block, made);
  }

  /**
   * The blocks with every piece of the reviewer's settled, their words when `taken` and the writer's
   * when not: { blocks, count }. All else is as it was, to the letter: no gap is closed, as the marks
   * themselves would leave it. A paragraph left with no words goes, and a heading or item whose own mark
   * was the reviewer's; one whose mark is the writer's stays, empty. `held` is what claim or follow gave
   * for these blocks.
   */
  function settle(blocks, held, taken, Core) {
    var out = blocks.map(function (b, i) { return settledBlock(b, held[i], taken, Core); }).filter(Boolean);
    return { blocks: afterSettling(out, Core), count: count(held) };
  }

  /* Settling them safely ----------------------------------------------------------------------- */

  /** A text less what saving never keeps: the spaces at its edges, and those a line starts with; in a table, those at each row's edges. */
  function kept(type, md) {
    if (type === 'code') return md;
    return type === 'table' ? md.replace(/^[ \t]+|[ \t]+$/gm, '') : md.trim().replace(/\n[ \t]+/g, '\n');
  }

  /** Whether the blocks, saved and read again, are the same: kind, words, level, number. An empty paragraph is not saved, nor are the spaces at a block's edges. */
  function reloads(blocks, Core) {
    function plain(list) {
      return list.filter(function (b) { return b.type !== 'p' || b.ghosted || b.fullwidth || b.variants.join('').trim(); }).map(function (b) {
        return JSON.stringify([b.type, Boolean(b.ghosted), Boolean(b.fullwidth), b.variants.map(function (md) { return kept(b.type, md); }), b.activeVariant || 0, b.indent || 0, b.start === undefined ? 1 : b.start, b.lang || '']);
      }).join('\n');
    }
    var md = Core.writeBlocks(blocks);
    return plain(Core.parseWorkingMarkdown(md).blocks) === plain(blocks);
  }

  /** The same entries, each piece one of its own, to give a role to and take it back. */
  function copyOf(held) {
    return held.map(function (e) {
      return { id: e.id, text: e.text, whole: e.whole, symbols: e.symbols.map(function (x) { return typeof x === 'string' ? x : { key: x.key, role: x.role }; }) };
    });
  }

  /** The blocks round the `i`th that are read again as they are once saved, as many as may be: [from, to]; null when it isn't itself. */
  function steadyRound(blocks, i, Core) {
    return [[2, 3], [2, 1], [0, 3], [0, 1]].map(function (w) { return [Math.max(0, i - w[0]), i + w[1]]; })
      .filter(function (w) { return reloads(blocks.slice(w[0], w[1]), Core); })[0] || null;
  }

  /** Whether what is settled is read again as it is once saved; where the draft already isn't (`near` given), asked round each piece alone. */
  function isSafe(blocks, held, taken, Core, near) {
    if (!near) return reloads(settle(blocks, held, taken, Core).blocks, Core);
    return blocks.every(function (b, i) {
      var w = near[i];
      return !w || !count([held[i]]) || reloads(settle(blocks.slice(w[0], w[1]), held.slice(w[0], w[1]), taken, Core).blocks, Core);
    });
  }

  /**
   * settle(), but for the pieces that would make something else of the text once it is saved: those stay
   * as they are, `byHand` of them, looked for by halves. After MOST_BY_HAND the rest stay too, `unlooked` of them.
   */
  function settleSafely(blocks, given, taken, Core) {
    var held = copyOf(given);
    var near = reloads(blocks, Core) ? null : blocks.map(function (b, i) { return count([held[i]]) ? steadyRound(blocks, i, Core) : null; });
    var open = pieces(held).filter(function (p) { return p.role; });
    var roles = open.map(function (p) { return p.role; });
    var byHand = {};
    var unlooked = 0;
    var good = 0;
    function upTo(n) {
      open.forEach(function (p, i) { p.role = i < n && !byHand[i] ? roles[i] : ''; });
      return isSafe(blocks, held, taken, Core, near);
    }
    for (var most = MOST_BY_HAND; good < open.length && !upTo(open.length); most -= 1) {
      var bad = open.length;
      while (bad - good > 1) {
        var half = Math.floor((good + bad) / 2);
        if (upTo(half)) good = half;
        else bad = half;
      }
      if (!most) {
        unlooked = open.length - good;
        break;
      }
      byHand[good] = true;
      good += 1;
    }
    upTo(open.length - unlooked);
    var stayed = held.map(function (e) { return pieces([e]).map(function (p) { return !p.role; }); });
    return Object.assign(settle(blocks, held, taken, Core), { byHand: Object.keys(byHand).length, unlooked: unlooked, stayed: stayed });
  }

  /** What is held of the `blocks` a settling left, `held` before it: `stayed` says of each block's pieces, in order, which are still there. */
  function heldAfter(held, stayed, blocks, Core) {
    var was = {};
    held.forEach(function (e, i) { was[e.id] = { entry: e, pieces: pieces([e]).filter(function (p, k) { return stayed[i][k]; }) }; });
    var now = look(blocks, Core);
    now.forEach(function (e) {
      if (!was[e.id]) return;
      e.whole = isWhole(was[e.id].entry);
      if (sameKeys(was[e.id].pieces, pieces([e]))) giveRoles(was[e.id].pieces, pieces([e]));
    });
    now.lost = stillLost(held.lost, {}, now);
    return now;
  }

  /** Which of `tokens`, those of a block's `k`th take as it is being changed, are the reviewer's: `entry` is what is held of the block. */
  function theirs(entry, k, tokens) {
    var symbols = entry.symbols;
    for (; k > 0; k -= 1) symbols = symbols.slice(symbols.indexOf(END) + 1);
    var known = onlyPieces(symbols.slice(0, symbols.indexOf(END)));
    return tokens.map(function (tok) {
      var at = isPiece(tok) ? known.findIndex(function (p) { return p.key === keyOf(tok); }) : -1;
      return at !== -1 && Boolean(known.splice(0, at + 1)[at].role);
    });
  }

  /** A block a choice left with no words, as settledBlock would have it: null when it goes, a paragraph when a note is left of an item. */
  function emptied(block, entry, Core) {
    var words = block.variants.map(function (md) { return tokensOf(md, Core).map(function (tok) { return tok.kind === 'note' ? '' : tok.raw; }).join(''); });
    return words.join('').trim() || !goesEmpty(block, entry) ? block : unmarked(block, block);
  }

  /**
   * The blocks once the wording that shows of the `at`th has `text`, a piece of it kept or gone by hand:
   * where that is the reviewer's, as Refuse all or Take all would leave them, the block gone with its last
   * words when it was there only for those. null when the draft, read again as it is until then,
   * wouldn't be any more; one that only leaves a block empty is never held back.
   */
  function chosen(blocks, held, at, text, Core) {
    var after = blocks.slice();
    var block = after[at];
    after[at] = Object.assign({}, block, { variants: block.variants.map(function (v, i) { return i === (block.activeVariant || 0) ? text : v; }) });
    var isTheirs = count(follow(held, after, Core)) < count(held);
    if (!isTheirs && !isWhole(held[at])) return after;
    var left = emptied(after[at], held[at], Core);
    if (left !== after[at]) return afterSettling(after.slice(0, at).concat(left || [], after.slice(at + 1)), Core);
    return isTheirs && after[at].variants.join('').trim() && !reloads(after, Core) && reloads(blocks, Core) ? null : after;
  }

  /* Comparing what they leave ------------------------------------------------------------------- */

  /** Each block as it is stored, but for its id, with the number it shows: its kind, its level and its text, to the letter. */
  function storedAs(blocks) {
    var numbers = Formats.numbers(blocks, function (b) { return Boolean(b.ghosted); });
    return blocks.map(function (b, i) { return JSON.stringify(Object.assign({}, b, { id: '', number: numbers[i] })); });
  }

  /** For each block, whether each of its notes is one made for the reviewer: `marked` still has the marks round those. */
  function notesIn(marked, Core) {
    return marked.map(function (b) {
      var edges = 0;
      return b.type === 'code' ? [] : b.variants.reduce(function (all, md) {
        tokensOf(md, Core).forEach(function (tok) {
          if (tok.kind === 'text') edges += tok.raw.split(NOTE).length - 1;
          if (tok.kind === 'note') all.push(edges % 2 === 1);
        });
        return all;
      }, []);
    });
  }

  /**
   * How many of the reviewer's comments are in the draft: a function of what is held of it. `marked` is
   * what was read, its marks still in it, and `start` what was held of the draft with that first in it,
   * where any more that say the same are the writer's. One the writer has changed is the writer's too.
   */
  function commentsIn(marked, start, Core) {
    var flags = notesIn(marked, Core);
    var given = countEach(look(marked, Core).map(function (e, i) { return e.notes.filter(function (_, k) { return flags[i][k]; }); }));
    function notes(held) { return countEach(held.map(function (e) { return e.notes; })); }
    var first = notes(start);
    return function (held) {
      var now = notes(held);
      return Object.keys(given).reduce(function (n, words) {
        return n + Math.max(0, Math.min(given[words], (now[words] || 0) - (first[words] || 0) + given[words]));
      }, 0);
    };
  }

  function countEach(lists) {
    return [].concat.apply([], lists).reduce(function (n, words) {
      n[words] = (n[words] || 0) + 1;
      return n;
    }, Object.create(null));
  }

  /** Whether a paragraph would be saved with a block's mark first in it, as one of lines run together can ("3." and a note under it), and read again as that block. */
  function turnsInto(block) {
    return block.type === 'p' && block.variants.some(function (md) { return /^(?:#{1,6}|>|[-*+]|\d{1,9}[.)])[ \t]/.test(strip(md)); });
  }

  /**
   * What settling leaves, a string a block (storedAs), once the notes made for the reviewer are taken
   * out and nothing else is: `notes` is what notesIn gave. A paragraph of such notes alone goes, but for
   * one in a ::: fence, which would be left round nothing. One that would be read again as another
   * kind of block is said to be so, and is then like none.
   */
  function bare(blocks, held, notes, taken, Core) {
    var byId = {};
    blocks.forEach(function (b, i) { byId[b.id] = i; });
    var real = settle(blocks, held, taken, Core).blocks;
    var stored = storedAs(real);

    /** The block without its notes, where it had any of the reviewer's; '' when nothing else was in it. */
    function without(b, at, whole) {
      if (!notes[at].some(Boolean)) return whole;
      var flags = notes[at].values();
      var texts = settledTexts(blocks[at], held[at], taken, function () { return flags.next().value; }, Core);
      if (texts.join('') || (b.type === blocks[at].type && !goesEmpty(blocks[at], held[at]))) {
        return JSON.stringify(Object.assign(JSON.parse(whole), { variants: texts }));
      }
      return b.ghosted || b.fullwidth ? 'a note alone in a fence' : '';
    }

    var out = real.map(function (b, i) {
      var at = byId[b.id];
      if (at === undefined) return stored[i];
      return b !== blocks[at] && turnsInto(b) ? 'another kind of block' : without(b, at, stored[i]);
    }).filter(Boolean);
    return out.length ? out : storedAs([Core.createBlock('p', [''])]);
  }

  /** The text without the marks that stand in it while it is read. */
  function strip(text) {
    return text.replace(/[\uE010-\uE014]/g, '');
  }

  var WriteOnReviewMarks = {
    MARK: MARK, MARK_WHOLE: MARK_WHOLE, NOTE: NOTE,
    bare: bare, notesIn: notesIn, reloads: reloads, settleSafely: settleSafely, storedAs: storedAs,
    claim: claim, claimPasted: claimPasted, commentsIn: commentsIn, count: count, follow: follow, chosen: chosen, heldAfter: heldAfter, theirs: theirs, tokensOf: tokensOf, settle: settle, strip: strip, turnsInto: turnsInto, unsure: unsure
  };

  root.WriteOnReviewMarks = WriteOnReviewMarks;
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = WriteOnReviewMarks;
  }
})(typeof globalThis !== 'undefined' ? globalThis : this);
