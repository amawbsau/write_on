/*
 * Write_On's Board: the rules (stream #259 slice G3, finding DR-03, the owner's choice B;
 * docs/adr/0052). The Board is a free canvas for planning a piece: each heading of the draft is a
 * column, each paragraph a card under it, and the writer's arrows, sketches and notes sit around
 * them. The draft says which cards there are and what they say; the board says where they sit.
 * Cards are read column by column, top to bottom, and that order can be applied to the draft.
 * The board is one field of the draft's meta, never in the working .md, so no export, file or
 * count holds it:
 *   meta.board: { v: 1, scene: { elements, files, background }, order: [block ids], leads: { id: opening words } }
 * `order` is the draft's order when the board was stored (so a draft that has not changed keeps
 * the writer's arrangement, applied or not); `leads` finds a card again when its block's id is
 * new. Pure: blocks and places in, plans out; src/board-ui.js draws the place and stores.
 */
(function (root) {
  'use strict';

  var need = function (name, file) { return root[name] || (typeof require === 'function' ? require(file) : null); };
  var Outline = need('WriteOnOutline', './outline.js');
  var Bytes = need('WriteOnBytes', './bytes.js');

  // The column of paragraphs that come before the first heading: not a block of the draft.
  var TOP = 'wo-board-top';
  var GAP_X = 60;
  var GAP_Y = 16;
  var MAX_BYTES = 2 * 1024 * 1024;
  var WHERE = 'The Board opens in the desktop app, the hosted app and the iPad home-screen app. In this copy of Write_On, Tools › Outline & reorder moves paragraphs; a board made elsewhere stays with the draft as it is.';

  function heading(id, text, title) {
    return { id: id, kind: 'heading', text: text, title: title, lead: Outline.lead(title), faded: false };
  }

  function card(row, ghosted) {
    var label = '¶ ' + row.number + (ghosted ? ' · ghosted' : '');
    return { id: row.blockId, kind: 'card', text: label + '\n' + row.job, number: row.number, lead: row.lead, faded: ghosted };
  }

  /**
   * What the board shows of a draft, in the draft's order. `blocks` are the draft's blocks as
   * [{ id, type, text (no markup), ghosted }]. A heading is a column ({ id, kind: 'heading', text,
   * title, lead }), a paragraph with words a card ({ id, kind: 'card', text, number, lead, faded }).
   */
  function items(blocks) {
    var ghosted = {};
    blocks.forEach(function (b) { ghosted[b.id] = Boolean(b.ghosted); });
    var out = [];
    var columns = 0;
    Outline.build(blocks, []).rows.forEach(function (row) {
      if (row.kind === 'heading') {
        columns += 1;
        return out.push(heading(row.blockId, columns + ' · ' + row.text, row.text));
      }
      if (!out.length) out.push(heading(TOP, 'Opening', ''));
      out.push(card(row, ghosted[row.blockId]));
    });
    return out;
  }

  function realIds(list) {
    return list.filter(function (item) { return item.id !== TOP; }).map(function (item) { return item.id; });
  }

  /** Stored ids that the draft no longer has, each given the unclaimed item with the same opening words. */
  function renamesFor(list, stored) {
    var here = {};
    var known = {};
    list.forEach(function (item) { here[item.id] = true; });
    stored.order.forEach(function (id) { known[id] = true; });
    var free = list.filter(function (item) { return !known[item.id] && item.id !== TOP; });
    var renames = {};
    stored.order.forEach(function (old) {
      if (here[old]) return;
      var at = free.findIndex(function (item) { return item.lead !== '' && item.lead === stored.leads[old]; });
      if (at !== -1) renames[old] = free.splice(at, 1)[0].id;
    });
    return renames;
  }

  function same(a, b) {
    return a.length === b.length && a.every(function (x, i) { return x === b[i]; });
  }

  /**
   * The board for this draft: { items, order (the draft's headings and cards by id), renames (a
   * stored card's old block id to its new one), inStep (the draft's order is what it was when the
   * board was stored, so the writer's arrangement is kept as it is) }.
   */
  function plan(blocks, stored) {
    var list = items(blocks);
    var order = realIds(list);
    if (!stored) return { items: list, order: order, renames: {}, inStep: false };
    var renames = renamesFor(list, stored);
    var was = stored.order.map(function (id) { return renames[id] || id; });
    return { items: list, order: order, renames: renames, inStep: same(was, order) };
  }

  function centre(p) {
    return { x: p.x + p.width / 2, y: p.y + p.height / 2 };
  }

  function nearest(columns, x) {
    return columns.reduce(function (best, col) {
      return Math.abs(col.x - x) < Math.abs(best.x - x) ? col : best;
    });
  }

  function byPlace(a, b) {
    return a.y - b.y || a.x - b.x || a.at - b.at;
  }

  /** A card's column and centre: by its place; without one, the foot of its `own` column when `last`, else none. */
  function seatOf(p, columns, own, last) {
    if (p && columns.length) {
      var c = centre(p);
      return { col: nearest(columns, c.x).id, x: c.x, y: c.y };
    }
    return last ? { col: own, x: 0, y: Infinity } : null;
  }

  /**
   * The cards of each column by where they sit: { column id: [card ids, top to bottom] }. A card
   * belongs to the column whose heading is nearest across; one with no place (or `skip`ped) is
   * left out, unless `last` is set, which puts it at the foot of its own column in the draft.
   */
  function seated(list, places, last) {
    var at = {};
    places.forEach(function (p) { at[p.id] = p; });
    var columns = list.filter(function (item) { return item.kind === 'heading' && at[item.id]; })
      .map(function (item) { return { id: item.id, x: centre(at[item.id]).x }; });
    var seats = {};
    var own = TOP;
    list.forEach(function (item, i) {
      if (item.kind === 'heading') { own = item.id; seats[own] = seats[own] || []; return; }
      var seat = seatOf(at[item.id], columns, own, last);
      if (seat) (seats[seat.col] = seats[seat.col] || []).push({ id: item.id, x: seat.x, y: seat.y, at: i });
    });
    Object.keys(seats).forEach(function (id) {
      seats[id] = seats[id].sort(byPlace).map(function (seat) { return seat.id; });
    });
    return seats;
  }

  /** The order the board gives the draft: each heading where it is in the draft, then its column's cards, top to bottom. */
  function readOrder(list, places) {
    var seats = seated(list, places, true);
    var order = [];
    list.forEach(function (item) {
      if (item.kind !== 'heading') return;
      if (item.id !== TOP) order.push(item.id);
      order.push.apply(order, seats[item.id]);
    });
    return order;
  }

  /** The draft's own columns: { column id: [card ids] }, less the cards `skip` names. */
  function draftColumns(list, skip) {
    var cols = {};
    var own = TOP;
    list.forEach(function (item) {
      if (item.kind === 'heading') { own = item.id; cols[own] = []; } else if (!skip[item.id]) cols[own].push(item.id);
    });
    return cols;
  }

  /** New columns go to the right of those already placed, level with them. */
  function placeHeadings(list, at, moves) {
    var placed = list.filter(function (item) { return item.kind === 'heading' && at[item.id] && !at[item.id].fresh; })
      .map(function (item) { return at[item.id]; });
    var right = placed.length ? Math.max.apply(null, placed.map(function (p) { return p.x + p.width; })) + GAP_X : 0;
    var top = placed.length ? placed[0].y : 0;
    list.forEach(function (item) {
      var p = at[item.id];
      if (item.kind !== 'heading' || !p || !p.fresh) return;
      at[item.id] = Object.assign({}, p, { x: right, y: top, fresh: false });
      if (p.x !== right || p.y !== top) moves.push({ id: item.id, x: right, y: top });
      right += p.width + GAP_X;
    });
  }

  function stack(head, cards, at, moves) {
    var y = head.y + head.height + GAP_Y;
    cards.forEach(function (id) {
      var p = at[id];
      if (!p) return;
      if (p.x !== head.x || p.y !== y) moves.push({ id: id, x: head.x, y: y });
      y += p.height + GAP_Y;
    });
  }

  /**
   * Where things must go for the board to agree with the draft: [{ id, x, y }]. `places` are the
   * canvas's cards and headings ([{ id, kind, x, y, width, height, fresh }], fresh when just made).
   * New headings go to the right; a column whose cards are not in the draft's order, or that has a
   * new card, is stacked again under its heading. With `keep` (the draft's order is as it was) and
   * nothing new, nothing moves: the writer's arrangement stays, applied or not.
   */
  function arrange(list, places, keep) {
    var at = {};
    var fresh = {};
    places.forEach(function (p) { at[p.id] = p; if (p.fresh) fresh[p.id] = true; });
    if (keep && !Object.keys(fresh).length) return [];
    var moves = [];
    placeHeadings(list, at, moves);
    var settled = places.filter(function (p) { return !fresh[p.id] || p.kind === 'heading'; })
      .map(function (p) { return at[p.id]; });
    var seats = seated(list, settled, false);
    var wanted = draftColumns(list, fresh);
    var whole = draftColumns(list, {});
    Object.keys(whole).forEach(function (col) {
      var hasNew = whole[col].some(function (id) { return fresh[id]; });
      if (!at[col] || (!hasNew && same(seats[col] || [], wanted[col]))) return;
      stack(at[col], whole[col], at, moves);
    });
    return moves;
  }

  /** The length of the longest run of ids that keeps its order from `was` to `now`. */
  function keptInOrder(was, now) {
    var rank = {};
    was.forEach(function (id, i) { rank[id] = i; });
    var best = [];
    now.forEach(function (id, i) {
      best[i] = 1;
      for (var j = 0; j < i; j += 1) {
        if (rank[now[j]] < rank[id]) best[i] = Math.max(best[i], best[j] + 1);
      }
    });
    return Math.max.apply(null, [0].concat(best));
  }

  function without(order, id) {
    return order.filter(function (x) { return x !== id; });
  }

  /** Where the one moved card now comes, in words. */
  function whereNow(list, order, moved) {
    var byId = {};
    list.forEach(function (item) { byId[item.id] = item; });
    var before = byId[order[order.indexOf(moved) - 1]];
    var name = '¶ ' + byId[moved].number;
    if (!before) return name + ' now comes first, before the first heading.';
    if (before.kind === 'card') return name + ' now comes after ¶ ' + before.number + '.';
    return name + ' now comes first under “' + before.title + '”.';
  }

  /**
   * What the board would change in the draft: null when its cards are in the draft's order, else
   * { order, moved (how many paragraphs), title, detail }.
   */
  function pending(list, places) {
    var was = realIds(list);
    var order = readOrder(list, places);
    if (same(was, order)) return null;
    var moved = order.length - keptInOrder(was, order);
    var one = moved === 1 && was.filter(function (id) { return same(without(was, id), without(order, id)); })
      .filter(function (id) { return list.some(function (item) { return item.id === id && item.kind === 'card'; }); })[0];
    return {
      order: order,
      moved: moved,
      title: moved + (moved === 1 ? ' paragraph moved' : ' paragraphs moved'),
      detail: one ? whereNow(list, order, one) : 'The draft’s paragraphs will take the order of the cards.'
    };
  }

  /**
   * The draft's blocks in the board's order: each heading and card of `order` with the blocks that
   * follow it (a list under its paragraph, an empty line), and what came before the first of them
   * still first. Null when `order` names a block twice or one the draft lacks. `blocks` is not changed.
   */
  function reorder(blocks, order) {
    var named = {};
    order.forEach(function (id) { named[id] = (named[id] || 0) + 1; });
    var groups = {};
    var first = [];
    var open = first;
    blocks.forEach(function (block) {
      if (named[block.id]) open = groups[block.id] = [];
      open.push(block);
    });
    var whole = order.every(function (id) { return named[id] === 1 && groups[id]; });
    if (!whole) return null;
    return order.reduce(function (out, id) { return out.concat(groups[id]); }, first);
  }

  /** The board as a draft's meta keeps it: the canvas's scene, the draft's order now, and each item's opening words. */
  function record(scene, list) {
    var leads = {};
    list.forEach(function (item) { if (item.id !== TOP) leads[item.id] = item.lead; });
    return { v: 1, scene: scene, order: realIds(list), leads: leads };
  }

  function isRecord(board) {
    return Boolean(board) && board.v === 1 && Boolean(board.scene) && Array.isArray(board.scene.elements) && Array.isArray(board.order);
  }

  /** The board a draft's meta holds, or null when it holds none this copy can read. */
  function stored(meta) {
    var board = meta && meta.board;
    if (!isRecord(board)) return null;
    return Object.assign({}, board, { leads: board.leads || {} });
  }

  /** What a draft keeps through Source (ADR 0035): the board, whole. */
  function metaFields(meta) {
    return isRecord(meta.board) ? { board: meta.board } : {};
  }

  function bytesOf(board) {
    return Bytes.utf8(JSON.stringify(board)).length;
  }

  function tooLarge(board) {
    return bytesOf(board) > MAX_BYTES;
  }

  function sizeWords(board) {
    var mb = (bytesOf(board) / (1024 * 1024)).toFixed(1);
    return 'This board is ' + mb + ' MB, and a board can be up to 2 MB. It is not being stored: take a picture off it or clear some of it.';
  }

  /** A draft put back by the page's undo (`restored`) with the board the draft has now: undo is for the words. */
  function keepThroughUndo(restored, current) {
    if (!current || !current.meta || !restored.meta) return restored;
    if (current.meta.board) restored.meta.board = current.meta.board;
    else delete restored.meta.board;
    return restored;
  }

  function placeTitle(docTitle) {
    return 'Board · “' + (docTitle || 'Untitled') + '”';
  }

  var WriteOnBoard = {
    TOP: TOP,
    GAP_X: GAP_X,
    GAP_Y: GAP_Y,
    WHERE: WHERE,
    items: items,
    plan: plan,
    readOrder: readOrder,
    arrange: arrange,
    pending: pending,
    reorder: reorder,
    record: record,
    stored: stored,
    metaFields: metaFields,
    tooLarge: tooLarge,
    sizeWords: sizeWords,
    keepThroughUndo: keepThroughUndo,
    placeTitle: placeTitle
  };

  root.WriteOnBoard = WriteOnBoard;
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = WriteOnBoard;
  }
})(typeof globalThis !== 'undefined' ? globalThis : this);
