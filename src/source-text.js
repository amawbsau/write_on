/*
 * Write_On Source text
 * A draft brought up to date from its text: edited in Source view, or loaded from its file, changed
 * outside (stream #188, source-keeps; ADR 0035's amendments), or from the server (`takeIn`). The working .md says a draft's title,
 * paragraphs, Overflow cards, overflow notes, references and pictures, and nothing else, so only
 * those are replaced, and only where the text changed. The rest of the draft stays: a paragraph or
 * card whose text is the same is the same one, id and all, and one edited in place keeps its id.
 * Pure: drafts and text in; `replace` changes the draft it is given.
 */
(function (root) {
  'use strict';

  var Core = root.WriteOnCore || require('./core.js');
  var Drafts = root.WriteOnDrafts || require('./drafts.js');
  var History = root.WriteOnHistory || require('./history.js');

  function cardsIn(cards) {
    return Core.parseWorkingMarkdown(Core.serializeWorkingMarkdown({ blocks: [], overflow: cards })).overflow;
  }

  /** What the text says of a paragraph and of a card, and how a list of each reads back from it. */
  var BLOCKS = {
    says: ['type', 'ghosted', 'variants', 'activeVariant', 'fullwidth', 'indent', 'start', 'lang'],
    read: function (blocks) { return Core.readBlocks(Core.writeBlocks(blocks)); }
  };
  var CARDS = { says: ['text'], read: cardsIn };

  /** What the text says of an item, as one line: equal for equal text. */
  function keyOf(item, kind) {
    return JSON.stringify(kind.says.map(function (field) { return item[field]; }));
  }

  function keysOf(items, kind) {
    return items.map(function (item) { return keyOf(item, kind); });
  }

  /**
   * How each of a draft's items reads back from the text: a list of keys each, none for an empty
   * paragraph, more than one for a paragraph the text splits. Read together, so that a list item has
   * its place in its list; one by one where, together, they don't add up.
   */
  function readingsOf(items, kind) {
    var alone = items.map(function (item) { return keysOf(kind.read([item]), kind); });
    var together = keysOf(kind.read(items), kind);
    var count = alone.reduce(function (sum, keys) { return sum + keys.length; }, 0);
    if (count !== together.length) return alone;
    return alone.map(function (keys) { return together.splice(0, keys.length); });
  }

  /** Where each old line is among the new ones, by position; -1 for one that is gone or changed. */
  function linesUp(before, after) {
    var out = [];
    var at = 0;
    History.diff(before.join('\n'), after.join('\n')).forEach(function (op) {
      if (op.type !== 'add') out.push(op.type === 'same' ? at : -1);
      if (op.type !== 'del') at += 1;
    });
    return out;
  }

  /** Whether an item is all there and in one piece, given where each of its lines is. */
  function whole(places) {
    return places.length > 0 && places[0] !== -1 && places.every(function (p, i) { return p === places[0] + i; });
  }

  /** The items that are in the text as they were, where they were or moved: each given its place `at`, its lines taken. */
  function placeUnchanged(rows, keys, taken) {
    var up = linesUp([].concat.apply([], rows.map(function (row) { return row.keys; })), keys);
    rows.forEach(function (row) {
      var places = up.splice(0, row.keys.length);
      if (!whole(places)) return;
      row.at = places[0];
      row.anchor = true;
      places.forEach(function (p) { taken[p] = true; });
    });
    rows.forEach(function (row) {
      if (row.at !== undefined || row.keys.length !== 1) return;
      var p = keys.findIndex(function (key, i) { return !taken[i] && key === row.keys[0]; });
      if (p === -1) return;
      row.at = p;
      taken[p] = true;
    });
  }

  function isWritten(row) {
    return row.keys.length > 0;
  }

  /**
   * Between two unchanged items, the old ones left and the new text left: as many of each are the
   * same ones, edited. Otherwise only an empty paragraph can be told: the new text was written in it.
   */
  function pairGap(rows, free) {
    var left = rows.filter(function (row) { return row.at === undefined && !row.unseen; });
    var written = left.filter(isWritten);
    var same = [written, left].filter(function (list) { return list.length === free.length; })[0];
    (same || left.filter(function (row) { return !isWritten(row); })).slice(0, free.length).forEach(function (row, i) {
      row.at = free[i];
      row.edited = true;
    });
  }

  function pairEdited(rows, count, taken) {
    var gap = [];
    var from = 0;
    function close(upTo) {
      var free = [];
      for (var p = from; p < upTo; p += 1) if (!taken[p]) free.push(p);
      pairGap(gap, free);
      gap = [];
    }
    rows.forEach(function (row) {
      if (!row.anchor) return void gap.push(row);
      close(row.at);
      from = row.at + row.keys.length;
    });
    close(count);
  }

  /** The old item with what the text now says of it, and all else it held. */
  function withText(old, fresh, kind) {
    var kept = Object.assign({}, old);
    kind.says.forEach(function (field) {
      if (field in fresh) kept[field] = fresh[field];
      else delete kept[field];
    });
    return kept;
  }

  /** The new list: the text's items in order, the old ones in their places, and after its neighbour each the text doesn't show. */
  function assemble(rows, fresh, taken, kind) {
    var out = fresh.map(function (item, p) { return taken[p] ? [] : [item]; });
    var after = [];
    var here = after;
    rows.forEach(function (row) {
      if (row.at !== undefined) {
        here = out[row.at + Math.max(row.keys.length, 1) - 1];
        if (row.edited) out[row.at] = here = [withText(row.item, fresh[row.at], kind)];
        else here.unshift(row.item);
      } else if (row.unseen || !isWritten(row)) {
        here.push(row.item);
      }
    });
    return [].concat.apply(after, out);
  }

  /**
   * A draft's items brought up to date with the text's: `was`, as the text last showed them (`ids`
   * the draft's then), and `now`. An item added to the draft since, which the text never showed, stays.
   */
  function broughtUpToDate(items, was, now, ids, kind) {
    var keys = keysOf(now, kind);
    var before = keysOf(was, kind);
    if (before.join('\n') === keys.join('\n')) return items;
    var readings = readingsOf(items, kind);
    var rows = items.map(function (item, i) {
      var seen = ids[item.id] || readings[i].every(function (key) { return before.indexOf(key) !== -1; });
      return { item: item, keys: readings[i], unseen: !seen };
    });
    var taken = [];
    placeUnchanged(rows, keys, taken);
    pairEdited(rows, keys.length, taken);
    return assemble(rows, now, taken, kind);
  }

  /** What Source shows of a draft, kept while it is open: the draft's id, the text, and the ids of what is in it. */
  function shown(doc, text) {
    var ids = {};
    doc.blocks.concat(doc.overflow || []).forEach(function (item) { ids[item.id] = true; });
    return { docId: doc.id, text: text, ids: ids };
  }

  /** The draft's text as Source shows it: its pictures' data left out. */
  function textOf(doc) {
    return Core.serializeWorkingMarkdown(doc, { omitImagePayloads: true });
  }

  /** The draft (changed in place) with the words of `parsed`, a text read, that replace those of `before` (see `shown`). */
  function replace(doc, before, parsed) {
    var was = Core.parseWorkingMarkdown(before.text);
    if (parsed.title !== was.title) doc.title = parsed.title;
    doc.blocks = broughtUpToDate(doc.blocks, was.blocks, parsed.blocks, before.ids, BLOCKS);
    doc.overflow = broughtUpToDate(doc.overflow || [], was.overflow, parsed.overflow, before.ids, CARDS);
    doc.meta = Drafts.keptThroughSource(doc.meta, parsed.meta, was.meta);
    return doc;
  }

  /**
   * The draft (changed in place) with the title, words and meta of `fresh`, the same draft read from the server
   * (stream #188, sync-keeps). What the server doesn't say stays: ids, its creation date, its file.
   */
  function takeIn(doc, fresh) {
    replace(doc, shown(doc, textOf(doc)), fresh);
    doc.title = fresh.title;
    doc.meta = fresh.meta;
    return doc;
  }

  var WriteOnSourceText = {
    shown: shown,
    textOf: textOf,
    replace: replace,
    takeIn: takeIn
  };

  root.WriteOnSourceText = WriteOnSourceText;
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = WriteOnSourceText;
  }
})(typeof globalThis !== 'undefined' ? globalThis : this);
