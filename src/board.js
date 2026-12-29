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
 *
 * Slice G4 added: a card "not written yet" (the writer's own, on the canvas only, until Apply makes
 * it an empty paragraph whose note is the card's line; the canvas reports it as a place of kind
 * 'new' with its words); the board as a list, for the keyboard and a screen reader (`columns`,
 * `shift`, `seatWords`); and the look of the one moved card while its move waits (`dressed`).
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
  // A card of the writer's that is no paragraph yet: its id on the canvas starts with NEW.
  var NEW = 'wo-board-new-';
  var NEW_TAG = 'new · not written yet';
  // Said once when a board opens without something it held (docs/adr/0084).
  var LEFT_OUT = 'This board held another page, or a picture that is not in the draft. drafti.ng loads neither, so it is left out here. The stored board stays as it was until you change it.';
  var WHERE = 'The Board opens in the desktop app, the hosted app and the iPad home-screen app. In this copy of drafti.ng, Tools › Outline & reorder moves paragraphs; a board made elsewhere stays with the draft as it is.';

  function heading(id, text, title) {
    return { id: id, kind: 'heading', text: text, title: title, lead: Outline.lead(title), faded: false };
  }

  /** A card's first line: its number, then what is to be said of it. */
  function tag(item, moved) {
    var parts = ['¶ ' + item.number].concat(moved || []);
    if (item.planned) parts.push('not written yet');
    if (item.faded) parts.push('ghosted');
    return parts.join(' · ');
  }

  /** A paragraph's card. An empty paragraph kept for its note is `planned`: its words are the note. */
  function card(row, ghosted) {
    var planned = Boolean(row.planned);
    var item = {
      id: row.blockId, kind: 'card', number: row.number, name: '¶ ' + row.number, words: planned ? row.note : row.job,
      lead: row.lead, faded: Boolean(ghosted), planned: planned
    };
    item.text = tag(item) + '\n' + item.words;
    return item;
  }

  /** The line a new card's words hold: all but its tag, as a note is stored. */
  function intent(text) {
    var lines = String(text || '').split('\n');
    if (lines[0].trim() === NEW_TAG) lines.shift();
    return Outline.cleanNote(lines.join(' '));
  }

  function newText(line) {
    return NEW_TAG + '\n' + line;
  }

  function newItem(p) {
    return { id: p.id, kind: 'card', name: 'New card', words: intent(p.text), text: p.text, lead: '', faded: false, planned: true, fresh: true };
  }

  /**
   * What the board shows of a draft, in the draft's order. `blocks` are the draft's blocks as
   * [{ id, type, text (no markup), ghosted }]. A heading is a column ({ id, kind: 'heading', text,
   * title, lead }), a paragraph with words a card ({ id, kind: 'card', text, number, name, words,
   * lead, faded, planned }). An empty paragraph that has one of `notes` (the draft's paragraph
   * notes) is a card too, "not written yet".
   */
  function items(blocks, notes) {
    var ghosted = {};
    blocks.forEach(function (b) { ghosted[b.id] = Boolean(b.ghosted); });
    var out = [];
    var columns = 0;
    Outline.build(blocks, notes || []).rows.forEach(function (row) {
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
   * An order's cards by column, of the ids `both` has: { cols: { column id: [card ids] }, lost:
   * { column id: true } where an id the other lacks was }. `heads` says which ids are columns.
   */
  function columnsOf(order, heads, both) {
    var cols = {};
    var lost = {};
    var own = TOP;
    order.forEach(function (id) {
      if (heads[id]) { own = id; cols[own] = []; } else if (both[id]) (cols[own] = cols[own] || []).push(id);
      else lost[own] = true;
    });
    return { cols: cols, lost: lost };
  }

  /**
   * The columns whose cards are as they were when the board was stored (`was`: the draft's order
   * then): { column id: whether }. A paragraph written since changes no order (its card is new);
   * what has gone since gives its column back to the draft, as a heading that went takes its
   * cards elsewhere. None when the headings are not in the order they had.
   */
  function keptColumns(list, was) {
    var heads = {};
    var here = {};
    var then = {};
    var now = realIds(list);
    list.forEach(function (item) { here[item.id] = true; if (isHeading(item)) heads[item.id] = true; });
    was.forEach(function (id) { then[id] = true; });
    function isHead(id) { return heads[id]; }
    if (!same(now.filter(isHead), was.filter(isHead))) return {};
    var before = columnsOf(was, heads, here);
    var after = columnsOf(now, heads, then).cols;
    var kept = {};
    Object.keys(after).forEach(function (col) { kept[col] = !before.lost[col] && same(before.cols[col] || [], after[col]); });
    return kept;
  }

  /**
   * The board for this draft: { items, order (the draft's headings and cards by id), renames (a
   * stored card's old block id to its new one), inStep (the draft's order is what it was when the
   * board was stored, so the writer's arrangement is kept as it is), kept (the columns whose cards
   * the draft has left in the order they had then: { column id: true }, for `arrange`) }.
   */
  function plan(blocks, stored, notes) {
    var list = items(blocks, notes);
    var order = realIds(list);
    if (!stored) return { items: list, order: order, renames: {}, inStep: false, kept: {} };
    var renames = renamesFor(list, stored);
    var was = stored.order.map(function (id) { return renames[id] || id; });
    return { items: list, order: order, renames: renames, inStep: same(was, order), kept: keptColumns(list, was) };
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

  function isHeading(item) {
    return item.kind === 'heading';
  }

  /** Where a column ends in the list: the index after its last card. */
  function footOf(list, col) {
    var i = list.findIndex(function (item) { return item.id === col; }) + 1;
    while (i < list.length && !isHeading(list[i])) i += 1;
    return i;
  }

  /**
   * The draft's items with the canvas's new cards (places of kind 'new'), each at the foot of the
   * column it is nearest. With no heading at all they get the "Opening" column.
   */
  function withNew(list, places) {
    var has = {};
    list.forEach(function (item) { has[item.id] = true; });
    var fresh = places.filter(function (p) { return p.kind === 'new' && !has[p.id]; }).sort(function (a, b) { return a.y - b.y || a.x - b.x; });
    if (!fresh.length) return list;
    var out = list.some(isHeading) ? list.slice() : [heading(TOP, 'Opening', '')].concat(list);
    var at = {};
    places.forEach(function (p) { at[p.id] = p; });
    var columns = out.filter(function (item) { return isHeading(item) && at[item.id]; })
      .map(function (item) { return { id: item.id, x: centre(at[item.id]).x }; });
    var last = out.filter(isHeading).pop().id;
    fresh.forEach(function (p) {
      var col = columns.length ? nearest(columns, centre(p).x).id : last;
      out.splice(footOf(out, col), 0, newItem(p));
    });
    return out;
  }

  /** The order the board gives the draft: each heading where it is in the draft, then its column's cards, top to bottom. */
  function readOrder(list, places) {
    var seats = seated(list, places, true);
    var order = [];
    list.forEach(function (item) {
      if (!isHeading(item)) return;
      if (item.id !== TOP) order.push(item.id);
      order.push.apply(order, seats[item.id]);
    });
    return order;
  }

  /**
   * The board as a list, for the keyboard and a screen reader: [{ id, title, head, cards }], each
   * column's cards (the new ones too) as they sit, top to bottom.
   */
  function columns(list, places) {
    var full = withNew(list, places);
    var seats = seated(full, places, true);
    var byId = {};
    full.forEach(function (item) { byId[item.id] = item; });
    return full.filter(isHeading).map(function (head) {
      return { id: head.id, title: head.text, head: head, cards: seats[head.id].map(function (id) { return byId[id]; }) };
    });
  }

  function seatIn(cols, id) {
    var found = null;
    cols.forEach(function (col) {
      var at = col.cards.findIndex(function (item) { return item.id === id; });
      if (at !== -1) found = { col: col, at: at };
    });
    return found;
  }

  /** A card taken from where it is and put at `to` in `dest`; false when that is where it is. */
  function reseat(seat, dest, to) {
    if (!dest || to < 0 || to >= dest.cards.length + (dest === seat.col ? 0 : 1)) return false;
    var moving = seat.col.cards.splice(seat.at, 1)[0];
    dest.cards.splice(to, 0, moving);
    return true;
  }

  /**
   * The items as they would be with card `id` moved in the list: `to` is 'up', 'down', or a column's
   * id (to its foot). Null when it cannot go there. `arrange` then says where the canvas puts it.
   */
  function shift(list, places, id, to) {
    var cols = columns(list, places);
    var seat = seatIn(cols, id);
    if (!seat) return null;
    var step = { up: -1, down: 1 }[to];
    var dest = step ? seat.col : cols.filter(function (col) { return col.id === to && col !== seat.col; })[0];
    if (!reseat(seat, dest, step ? seat.at + step : dest ? dest.cards.length : 0)) return null;
    return cols.reduce(function (out, col) { return out.concat([col.head], col.cards); }, []);
  }

  /** Where a card is in the list, in words: "¶ 3 is 2 of 2 under “What we tried”." */
  function seatWords(list, places, id) {
    var seat = seatIn(columns(list, places), id);
    if (!seat) return '';
    var name = seat.col.cards[seat.at].name;
    return name + ' is ' + (seat.at + 1) + ' of ' + seat.col.cards.length + ' under “' + (seat.col.head.title || seat.col.head.text) + '”.';
  }

  /** A new card for the canvas: { text, x, y }, at the foot of the last column. */
  function newCard(list, places) {
    var cols = columns(list, places);
    var at = {};
    places.forEach(function (p) { at[p.id] = p; });
    var col = cols[cols.length - 1];
    var head = col && at[col.id];
    if (!head) return { text: newText(''), x: 0, y: 0 };
    var foot = col.cards.map(function (item) { return at[item.id]; }).filter(Boolean)
      .reduce(function (y, p) { return Math.max(y, p.y + p.height); }, head.y + head.height);
    return { text: newText(''), x: head.x, y: foot + GAP_Y };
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
   * The columns to stack again: one with a card just made, or whose cards (those the draft has)
   * sit in another order than the draft's, unless it is `held` as the writer arranged it.
   */
  function toStack(cols, at, seats, held) {
    return Object.keys(cols.whole).filter(function (col) {
      if (!at[col]) return false;
      if (cols.whole[col].length !== cols.wanted[col].length) return true;
      return !held[col] && !same((seats[col] || []).filter(function (id) { return cols.known[id]; }), cols.wanted[col]);
    });
  }

  /** The column each card sits in on the canvas: { card id: column id }. */
  function seatsById(seats) {
    var at = {};
    Object.keys(seats).forEach(function (col) { seats[col].forEach(function (id) { at[id] = col; }); });
    return at;
  }

  /**
   * What is stacked under each column stacked again: the draft's cards for it, less one whose move to
   * a column left as it is still waits (it stays where the writer put it), then what sits there that
   * the draft does not have there: a new card, or a card whose move waits and whose own column is
   * left as it is. Those go at the column's foot, clear of the others.
   */
  function stackOf(seats, cols, again, held) {
    var own = {};
    var sits = seatsById(seats);
    Object.keys(cols.whole).forEach(function (col) { cols.whole[col].forEach(function (id) { own[id] = col; }); });
    function left(col) { return again.indexOf(col) === -1; }
    function away(id, col) { return Boolean(held[col]) && sits[id] !== undefined && sits[id] !== col && left(sits[id]); }
    return function (col) {
      var mine = cols.whole[col].filter(function (id) { return !away(id, col); });
      var guests = (seats[col] || []).filter(function (id) { return own[id] !== col && (left(own[id]) || away(id, own[id])); });
      return mine.concat(guests);
    };
  }

  /**
   * Where things must go for the board to agree with the draft: [{ id, x, y }]. `places` are the
   * canvas's cards and headings ([{ id, kind, x, y, width, height, fresh }], fresh when just made).
   * New headings go to the right; a column whose cards are not in the draft's order, or that has a
   * card just made, is stacked again under its heading, what else sits there (a card not written
   * yet, a card whose move waits) at its foot. With `keep` true (the draft's order is as it was)
   * and nothing new, nothing moves: the writer's arrangement stays, applied or not. `keep` may be
   * the columns to leave so ({ column id: true }, `plan().kept`) when the draft changed in others.
   */
  function arrange(list, places, keep) {
    var at = {};
    var fresh = {};
    places.forEach(function (p) { at[p.id] = p; if (p.fresh) fresh[p.id] = true; });
    if (keep === true && !Object.keys(fresh).length) return [];
    var moves = [];
    placeHeadings(list, at, moves);
    var settled = places.filter(function (p) { return !fresh[p.id] || p.kind === 'heading'; })
      .map(function (p) { return at[p.id]; });
    var seats = seated(withNew(list, settled), settled, false);
    var cols = { wanted: draftColumns(list, fresh), whole: draftColumns(list, {}), known: {} };
    list.forEach(function (item) { cols.known[item.id] = true; });
    var held = keep && keep !== true ? keep : {};
    var again = toStack(cols, at, seats, held);
    var under = stackOf(seats, cols, again, held);
    again.forEach(function (col) { stack(at[col], under(col), at, moves); });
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

  /** What is said of the paragraphs that moved: { moved, title, detail, one (the one card that moved, if one did) }. */
  function moveWords(list, order) {
    var was = realIds(list);
    if (same(was, order)) return { moved: 0, title: '', detail: '', one: null };
    var moved = order.length - keptInOrder(was, order);
    var one = moved === 1 && was.filter(function (id) { return same(without(was, id), without(order, id)); })
      .filter(function (id) { return list.some(function (item) { return item.id === id && item.kind === 'card'; }); })[0];
    return {
      moved: moved,
      title: moved + (moved === 1 ? ' paragraph moved' : ' paragraphs moved'),
      detail: one ? whereNow(list, order, one) : 'The draft’s paragraphs will take the order of the cards.',
      one: one || null
    };
  }

  /** What is said of the cards not written yet. */
  function freshWords(fresh) {
    if (!fresh.length) return { freshTitle: '', freshDetail: '' };
    var title = fresh.length + (fresh.length === 1 ? ' card' : ' cards') + ' not written yet';
    if (fresh.length > 1) return { freshTitle: title, freshDetail: 'Each becomes an empty paragraph with its line as the paragraph’s note.' };
    var line = fresh[0].words;
    return { freshTitle: title, freshDetail: line ? '“' + line + '” becomes an empty paragraph with that note.' : 'It becomes an empty paragraph.' };
  }

  /**
   * What the board would change in the draft: null when its cards are in the draft's order and none
   * is new, else { order (new cards' ids among the draft's), moved (how many paragraphs), title,
   * detail, one, fresh (the new cards), freshTitle, freshDetail }.
   */
  function pending(list, places) {
    var full = withNew(list, places);
    var order = readOrder(full, places);
    var fresh = full.filter(function (item) { return item.fresh; });
    var isNew = {};
    fresh.forEach(function (item) { isNew[item.id] = true; });
    var words = moveWords(list, order.filter(function (id) { return !isNew[id]; }));
    if (!words.moved && !fresh.length) return null;
    return Object.assign(words, freshWords(fresh), { order: order, fresh: fresh });
  }

  /**
   * The items as the canvas shows them while a change waits: the one moved card is marked `moved`
   * and says the number it will have and the one it has. With no move, or several, the items as given.
   */
  function dressed(list, waiting) {
    if (!waiting || !waiting.one) return list;
    var cards = {};
    list.forEach(function (item) { if (item.kind === 'card') cards[item.id] = true; });
    var now = waiting.order.filter(function (id) { return cards[id]; }).indexOf(waiting.one) + 1;
    return list.map(function (item) {
      if (item.id !== waiting.one) return item;
      var said = now === item.number ? 'moved' : 'moved from ' + item.number;
      return Object.assign({}, item, { moved: true, text: tag(Object.assign({}, item, { number: now }), [said]) + '\n' + item.words });
    });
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

  /**
   * What Apply does to the draft: { blocks (in the cards' order, each new card an empty paragraph
   * made by `makeBlock` at its place), notes (the paragraph notes, with each new card's line as its
   * paragraph's), adopted ([{ from (the new card), block (its paragraph's id), line }]) }. Null when
   * the order cannot be applied. Nothing given is changed.
   */
  function applied(blocks, notes, waiting, makeBlock) {
    var made = waiting.fresh.map(function () { return makeBlock(); });
    var adopted = waiting.fresh.map(function (item, i) { return { from: item.id, block: made[i].id, line: item.words }; });
    var renamed = {};
    adopted.forEach(function (a) { renamed[a.from] = a.block; });
    var next = reorder(blocks.concat(made), waiting.order.map(function (id) { return renamed[id] || id; }));
    if (!next) return null;
    var out = adopted.reduce(function (all, a) { return Outline.setNote(all, { blockId: a.block, lead: '' }, a.line); }, notes || []);
    return { blocks: next, notes: out, adopted: adopted };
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

  function placeTitle(docTitle) {
    return 'Board · “' + (docTitle || 'Untitled') + '”';
  }

  var WriteOnBoard = {
    TOP: TOP,
    GAP_X: GAP_X,
    GAP_Y: GAP_Y,
    WHERE: WHERE,
    LEFT_OUT: LEFT_OUT,
    NEW: NEW,
    NEW_TAG: NEW_TAG,
    intent: intent,
    newText: newText,
    columns: columns,
    shift: shift,
    seatWords: seatWords,
    newCard: newCard,
    dressed: dressed,
    applied: applied,
    items: items,
    plan: plan,
    readOrder: readOrder,
    arrange: arrange,
    pending: pending,
    reorder: reorder,
    record: record,
    stored: stored,
    tooLarge: tooLarge,
    sizeWords: sizeWords,
    placeTitle: placeTitle
  };

  root.WriteOnBoard = WriteOnBoard;
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = WriteOnBoard;
  }
})(typeof globalThis !== 'undefined' ? globalThis : this);
