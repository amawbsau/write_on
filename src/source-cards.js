/*
 * Write_On source cards
 * Stream #293, slice C1 (docs/adr/0069). Passages from a writer's reading, collected for one essay.
 * They are one field of the draft's meta, stored with the draft and synced as meta:
 *   meta.sourceCards: {
 *     sources: [{ id, title, author, year, url }]   author as BibTeX writes it ("Solnit, Rebecca and …")
 *     cards:   [{ id, sourceId, excerpt, page, note, createdAt, from? }]
 *   }                                               from: { kind: 'readwise', id, url } when imported
 * absent when the draft has no cards. They are not in the working .md, so no export or count holds
 * them. Pure: src/source-cards-ui.js draws the panel and does the storing.
 */
(function (root) {
  'use strict';

  var Bibtex = root.WriteOnBibtex || require('./bibtex.js');

  var LIMITS = { excerpt: 5000, note: 1000, field: 300 };
  var SOURCE_FIELDS = ['title', 'author', 'year', 'url'];

  function isRecord(value) {
    return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
  }

  function clean(text, max) {
    return (typeof text === 'string' ? text : '').trim().slice(0, max);
  }

  function isCard(card) {
    return isRecord(card) && typeof card.id === 'string' && typeof card.excerpt === 'string' && card.excerpt !== '';
  }

  function isSource(source) {
    return isRecord(source) && typeof source.id === 'string';
  }

  function listOf(held, name, test) {
    return isRecord(held) && Array.isArray(held[name]) ? held[name].filter(test) : [];
  }

  /** The draft's sources and cards, in the order kept; only what reads as one. */
  function read(doc) {
    var held = doc && doc.meta && doc.meta.sourceCards;
    return { sources: listOf(held, 'sources', isSource), cards: listOf(held, 'cards', isCard) };
  }

  function count(doc) {
    return read(doc).cards.length;
  }

  /** Keep the cards, and the sources a card names; a draft with no cards keeps no field. */
  function keep(doc, sources, cards) {
    if (!cards.length) return void delete doc.meta.sourceCards;
    var held = isRecord(doc.meta.sourceCards) ? doc.meta.sourceCards : {};
    held.sources = sources.filter(function (source) {
      return cards.some(function (card) { return card.sourceId === source.id; });
    });
    held.cards = cards;
    doc.meta.sourceCards = held;
  }

  function byId(list, id) {
    return list.filter(function (item) { return item.id === id; })[0] || null;
  }

  function find(doc, cardId) {
    return byId(read(doc).cards, cardId);
  }

  function typed(input) {
    var given = isRecord(input) ? input : {};
    return SOURCE_FIELDS.reduce(function (out, name) {
      out[name] = clean(given[name], LIMITS.field);
      return out;
    }, {});
  }

  function same(a, b) {
    return ['title', 'author', 'year'].every(function (name) {
      return clean(a[name], LIMITS.field).toLowerCase() === b[name].toLowerCase();
    });
  }

  /** The source a card names: the one with `sourceId`, one the same as what was typed, or a new one. */
  function sourceFor(sources, input, newId) {
    var known = byId(sources, input.sourceId);
    if (known) return known;
    var want = typed(input.source);
    var match = sources.filter(function (source) { return same(source, want); })[0];
    if (match) return match;
    sources.push(Object.assign({ id: newId('src') }, want));
    return sources[sources.length - 1];
  }

  /** Where a card came from, when it was not made by hand (C3: Readwise's highlight and link back). */
  function origin(from) {
    if (!isRecord(from) || !clean(from.kind, 40)) return null;
    return { kind: clean(from.kind, 40), id: clean(String(from.id || ''), LIMITS.field), url: clean(from.url, LIMITS.field) };
  }

  function write(card, input, source) {
    card.sourceId = source.id;
    card.excerpt = clean(input.excerpt, LIMITS.excerpt);
    card.page = clean(input.page, LIMITS.field);
    card.note = clean(input.note, LIMITS.note);
    return card;
  }

  function hasExcerpt(input) {
    return isRecord(input) && clean(input.excerpt, LIMITS.excerpt) !== '';
  }

  /** A new card, last in the draft: null when there is no excerpt. `newId(prefix)` makes the ids. */
  function add(doc, input, now, newId) {
    if (!hasExcerpt(input)) return null;
    var held = read(doc);
    var source = sourceFor(held.sources, input, newId);
    var card = write({ id: newId('sc') }, input, source);
    card.createdAt = now;
    var from = origin(input.from);
    if (from) card.from = from;
    keep(doc, held.sources, held.cards.concat(card));
    return card;
  }

  /** Edit a card; the card, or null when it is not here or would have no excerpt. */
  function update(doc, cardId, input, newId) {
    var held = read(doc);
    var card = byId(held.cards, cardId);
    if (!card || !hasExcerpt(input)) return null;
    write(card, input, sourceFor(held.sources, input, newId));
    keep(doc, held.sources, held.cards);
    return card;
  }

  /** Take a card out; what restore() needs to put it back, or null. */
  function remove(doc, cardId) {
    var held = read(doc);
    var card = byId(held.cards, cardId);
    if (!card) return null;
    var at = held.cards.indexOf(card);
    held.cards.splice(at, 1);
    var taken = { card: card, source: byId(held.sources, card.sourceId), at: at };
    keep(doc, held.sources, held.cards);
    return taken;
  }

  function restore(doc, taken) {
    var held = read(doc);
    if (taken.source && !byId(held.sources, taken.source.id)) held.sources.push(taken.source);
    held.cards.splice(taken.at, 0, taken.card);
    keep(doc, held.sources, held.cards);
  }

  /** Who a source is by, short: one family name, two joined by &, or the first and "et al.". */
  function who(source) {
    var people = Bibtex.names(source.author || '').filter(function (p) { return !p.others; });
    if (!people.length) return '';
    if (people.length === 2) return people[0].family + ' & ' + people[1].family;
    return people[0].family + (people.length > 1 ? ' et al.' : '');
  }

  /** A group's heading: "Solnit, Wanderlust". */
  function heading(source) {
    if (!isRecord(source)) return 'No source';
    return [who(source), source.title].filter(Boolean).join(', ') || 'No source';
  }

  /** The line under a card's excerpt, in three parts so the title can be set in italics. */
  function line(source, card) {
    var s = isRecord(source) ? source : {};
    var year = s.year ? '(' + s.year + ')' : '';
    var after = [year, card.page].filter(Boolean).join(', ');
    return { who: who(s), title: s.title || '', rest: (after && (who(s) || s.title) ? ' ' : '') + after };
  }

  /** The cards grouped by source, sources in the order kept; cards whose source is gone come last. */
  function groups(doc) {
    var held = read(doc);
    var stray = held.cards.filter(function (card) { return !byId(held.sources, card.sourceId); });
    var out = held.sources.map(function (source) {
      return { source: source, heading: heading(source), cards: held.cards.filter(function (card) { return card.sourceId === source.id; }) };
    });
    if (stray.length) out.push({ source: null, heading: heading(null), cards: stray });
    return out.filter(function (group) { return group.cards.length; });
  }

  /** The field, as the draft keeps it (kept whole through Source, ADR 0035). */
  function metaFields(meta) {
    return isRecord(meta.sourceCards) ? { sourceCards: meta.sourceCards } : {};
  }

  var WriteOnSourceCards = {
    LIMITS: LIMITS,
    read: read,
    count: count,
    find: find,
    add: add,
    update: update,
    remove: remove,
    restore: restore,
    heading: heading,
    line: line,
    groups: groups,
    metaFields: metaFields
  };

  root.WriteOnSourceCards = WriteOnSourceCards;
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = WriteOnSourceCards;
  }
})(typeof globalThis !== 'undefined' ? globalThis : this);
