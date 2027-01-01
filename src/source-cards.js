/*
 * Write_On source cards
 * Stream #293, slice C1 (docs/adr/0069). Passages from a writer's reading, collected for one essay.
 * They are one field of the draft's meta, stored with the draft and synced as meta:
 *   meta.sourceCards: {
 *     sources: [{ id, title, author, year, url, key?, readwise? }]   author as BibTeX writes it ("Solnit, Rebecca and …");
 *                                                   key: its reference's citation key, once a card of it is in the essay (C2);
 *                                                   readwise: Readwise's id for it, once a card of it was imported (C3b)
 *     cards:   [{ id, sourceId, excerpt, page, note, createdAt, from? }]
 *   }                                               from: { kind: 'readwise', id, url } when imported
 * absent when the draft has no cards. They are not in the working .md, so no export or count holds
 * them. A card reaches the essay as a quotation with its citation (slice C2): quote() gives the words
 * and makes the source a reference entry (ADR 0055); whether a card is in the essay is found in the
 * text, not stored (inEssay). Pure: src/source-cards-ui.js draws the panel and does the storing.
 */
(function (root) {
  'use strict';

  var Bibtex = root.WriteOnBibtex || require('./bibtex.js');
  var Citations = root.WriteOnCitations || require('./citations.js');
  var References = root.WriteOnReferences || require('./references.js');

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

  /** A source's four details, as they are kept. */
  function details(given) {
    return SOURCE_FIELDS.reduce(function (made, name) {
      made[name] = clean(given[name], LIMITS.field);
      return made;
    }, {});
  }

  function typed(input) {
    var given = isRecord(input) ? input : {};
    var out = details(given);
    var readwise = clean(given.readwise, 40);
    if (readwise) out.readwise = readwise; // only an imported card's source says which of Readwise's it is
    return out;
  }

  function same(a, b) {
    return ['title', 'author', 'year'].every(function (name) {
      return clean(a[name], LIMITS.field).toLowerCase() === b[name].toLowerCase();
    });
  }

  /**
   * The source an imported card belongs to (C3b): the one with Readwise's own id, whatever the writer
   * has since made of its details; else one of the writer's own with the same title and authors
   * (Readwise gives no year, and writes names its own way), which keeps the id from then on.
   */
  function imported(sources, want) {
    var known = sources.filter(function (source) { return source.readwise === want.readwise; })[0];
    if (known) return known;
    var title = fold(want.title);
    var match = sources.filter(function (source) {
      return !source.readwise && Boolean(title) && fold(source.title) === title && fold(who(source)) === fold(who(want));
    })[0];
    if (match) match.readwise = want.readwise;
    return match || null;
  }

  function matching(sources, want) {
    if (want.readwise) return imported(sources, want);
    return sources.filter(function (source) { return same(source, want); })[0] || null;
  }

  /** The source a card names: the one with `sourceId`, one the same as what was typed, or a new one. */
  function sourceFor(sources, input, newId) {
    var known = byId(sources, input.sourceId);
    if (known) return known;
    var want = typed(input.source);
    var match = matching(sources, want);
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
    var joint = year ? ' ' : ', '; // "Wanderlust (2000), p. 14"; with no year, "Wanderlust, p. 14"
    return { who: who(s), title: s.title || '', rest: (after && (who(s) || s.title) ? joint : '') + after };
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

  /* Into the essay (slice C2) ------------------------------------------------------------------ */

  var OPENING = 60; // how much of an excerpt is looked for in the essay's quotations
  var ARTICLES = { the: true, a: true, an: true };

  function digits(text) {
    return (/\d{4}/.exec(text || '') || [''])[0];
  }

  /** Text as a key may hold it: its letters and digits, accents taken off, in lower case. */
  function fold(text) {
    return String(text || '').normalize('NFD').replace(/[^A-Za-z0-9]/g, '').toLowerCase();
  }

  function firstWord(title) {
    return String(title || '').split(/\s+/).filter(function (word) { return fold(word) && !ARTICLES[word.toLowerCase()]; })[0];
  }

  /** "solnit2000": the first author's family name, or the title's first word, and the year. */
  function keyStem(source) {
    var first = Bibtex.names(source.author || '').filter(function (p) { return !p.others; })[0];
    return (fold(first ? first.family : firstWord(source.title)) || 'source') + digits(source.year);
  }

  /** A key no entry has: the one kept on the source, or the stem, then the stem with b, c, … after it. */
  function freeKey(source, idx) {
    var stem = Citations.cleanKey(source.key) || keyStem(source);
    var key = stem;
    for (var n = 98; idx.has(key); n += 1) key = stem + String.fromCharCode(n);
    return key;
  }

  function sameWork(entry, source) {
    var title = fold(source.title);
    return Boolean(title) && fold(entry.fields.title) === title && digits(entry.year) === digits(source.year);
  }

  /** The reference the writer already has for a source: the one with its kept key, or the same title and year. */
  function entryOf(source, idx) {
    return idx.entry(source.key || '') || idx.entries.filter(function (entry) { return sameWork(entry, source); })[0] || null;
  }

  function balanced(text) {
    var depth = 0;
    for (var i = 0; i < text.length && depth >= 0; i += 1) depth += text[i] === '{' ? 1 : text[i] === '}' ? -1 : 0;
    return depth === 0;
  }

  /** A field's words as a BibTeX value: no backslash, and braces only while they pair. */
  function bibValue(text) {
    var plain = text.replace(/\\/g, '');
    return balanced(plain) ? plain : plain.replace(/[{}]/g, '');
  }

  /** An address BibTeX reads back as it was written: its ~ and -- are marks there. */
  function bibUrl(url) {
    return bibValue(url).replace(/~/g, '%7E').replace(/--/g, '-%2D');
  }

  function bibtex(source, key) {
    var fields = SOURCE_FIELDS.filter(function (name) { return source[name]; }).map(function (name) {
      return '  ' + name + ' = {' + (name === 'url' ? bibUrl(source.url) : bibValue(source[name])) + '}';
    });
    return '@misc{' + key + ',\n' + fields.join(',\n') + '\n}';
  }

  function named(source) {
    return isRecord(source) && SOURCE_FIELDS.some(function (name) { return clean(source[name], LIMITS.field); });
  }

  /** The source's reference, made when the draft has none: { key, made, before, after } (the draft's BibTeX). */
  function cite(doc, source) {
    var before = doc.meta.references;
    var entry = entryOf(source, References.of(doc));
    source.key = entry ? entry.key : freeKey(source, References.of(doc));
    if (!entry) doc.meta.references = (clean(before, Infinity) ? clean(before, Infinity) + '\n\n' : '') + bibtex(source, source.key);
    return { key: source.key, made: !entry, before: before, after: doc.meta.references };
  }

  /**
   * The reference made from a source, after the source was edited (C1b): 'rewritten' in its place
   * while it is still exactly the entry the app wrote for the source as it was (`was`); 'kept' when
   * the writer has changed it, or it was theirs before; 'none' when the draft has no entry for it.
   */
  function rewrite(doc, source, was) {
    if (!source.key || !References.of(doc).entry(source.key)) return 'none';
    var at = doc.meta.references.indexOf(was);
    if (at === -1 || !named(source)) return 'kept';
    doc.meta.references = doc.meta.references.slice(0, at) + bibtex(source, source.key) + doc.meta.references.slice(at + was.length);
    return 'rewritten';
  }

  /**
   * Change a source's title, author, year and address: { source, changed, reference } (see rewrite),
   * or null when it is not here. Its id, its key and Readwise's id for it stay, so its cards, their
   * citations and a later import still find it.
   */
  function updateSource(doc, sourceId, input) {
    var source = byId(read(doc).sources, sourceId);
    if (!source) return null;
    var want = details(isRecord(input) ? input : {});
    var changed = SOURCE_FIELDS.some(function (name) { return clean(source[name], LIMITS.field) !== want[name]; });
    var was = bibtex(source, source.key);
    Object.assign(source, want);
    return { source: source, changed: changed, reference: changed ? rewrite(doc, source, was) : 'none' };
  }

  /** A source's title, author, year and address as one string, to tell whether they have changed; '' for a source not here. */
  function detailsKey(doc, sourceId) {
    var source = byId(read(doc).sources, sourceId);
    return source ? JSON.stringify(SOURCE_FIELDS.map(function (name) { return clean(source[name], LIMITS.field); })) : '';
  }

  /** A source with its title, author, year and address as `was` has them: one `was` lacks is no member. */
  function detailsFrom(source, was) {
    var back = Object.assign({}, source);
    SOURCE_FIELDS.forEach(function (name) {
      if (name in was) back[name] = was[name];
      else delete back[name];
    });
    return back;
  }

  /**
   * `doc` with the details the sources `ids` had in `older`, for the page's Undo of an edit to them
   * (decision 14 as amended): their id, key and Readwise's id, every other source and every card
   * are as `doc` has them. A source either lacks is left. Neither draft is changed; `doc` itself
   * comes back when nothing is put back.
   */
  function withDetailsOf(doc, older, ids) {
    var held = doc.meta && doc.meta.sourceCards;
    if (!isRecord(held) || !Array.isArray(held.sources)) return doc;
    var were = read(older).sources;
    var found = false;
    var sources = held.sources.map(function (source) {
      var was = isSource(source) && ids.indexOf(source.id) !== -1 && byId(were, source.id);
      if (!was) return source;
      found = true;
      return detailsFrom(source, was);
    });
    if (!found) return doc;
    return Object.assign({}, doc, { meta: Object.assign({}, doc.meta, { sourceCards: Object.assign({}, held, { sources: sources }) }) });
  }

  /** Words as Markdown that shows them as they are. */
  function plainMarkdown(text) {
    return text.replace(/\s+/g, ' ').replace(/([\\*_[\]<>$`~^|])/g, '\\$1');
  }

  /**
   * A card for the essay: { quote, citation, key, made }, the quotation's words and its citation as
   * Markdown ('' for a card with no named source). The source becomes a reference entry of the draft
   * when it is not one already (made), and keeps its key. Null when the card is not here.
   */
  function quote(doc, cardId) {
    var held = read(doc);
    var card = byId(held.cards, cardId);
    if (!card) return null;
    var source = byId(held.sources, card.sourceId);
    var ref = named(source) ? cite(doc, source) : { key: '', made: false };
    var citation = ref.key ? Citations.write(Citations.make(ref.key, card.page || '')) : '';
    return Object.assign(ref, { quote: plainMarkdown(card.excerpt), citation: citation });
  }

  /** Undo of quote(): the reference it made goes, while the draft's references are as it left them. */
  function unquote(doc, made) {
    if (!made.made || doc.meta.references !== made.after) return;
    if (made.before === undefined) delete doc.meta.references;
    else doc.meta.references = made.before;
  }

  /** Words as they are compared: no Markdown marks, one space between them, in lower case. */
  function compared(text) {
    return String(text || '').replace(/[\\*_~^]/g, '').replace(/\s+/g, ' ').trim().toLowerCase();
  }

  /** The cards in the essay, { id: true }: those whose opening words one of its quotations (their Markdown) holds. */
  function inEssay(doc, quotes) {
    var texts = quotes.map(compared);
    return read(doc).cards.reduce(function (out, card) {
      var opening = compared(card.excerpt).slice(0, OPENING);
      if (texts.some(function (text) { return text.indexOf(opening) !== -1; })) out[card.id] = true;
      return out;
    }, {});
  }

  function isItem(block) {
    return block.type === 'ul' || block.type === 'ol';
  }

  /** Where a quotation goes in the draft's blocks: after the block the caret was in (after its whole list), else at the end. */
  function placeAfter(blocks, blockId) {
    var at = blocks.map(function (block) { return block.id; }).indexOf(blockId);
    if (at === -1) return blocks.length;
    while (isItem(blocks[at]) && blocks[at + 1] && isItem(blocks[at + 1])) at += 1;
    return at + 1;
  }

  /* Back in from a backup (slice C1b) ----------------------------------------------------------- */

  var MOST = { text: 2000000, items: 2000 }; // a file from outside: its characters, and its cards or sources

  function parsed(text) {
    try { return JSON.parse(text); } catch (err) { return null; }
  }

  /** Each named member is text, or is not there. */
  function textOrNone(item, names) {
    return names.every(function (name) { return item[name] === undefined || typeof item[name] === 'string'; });
  }

  function storedSource(source) {
    return isSource(source) && textOrNone(source, SOURCE_FIELDS.concat('key', 'readwise'));
  }

  function storedCard(card) {
    return isCard(card) && typeof card.sourceId === 'string' && textOrNone(card, ['page', 'note']) && (card.from === undefined || isRecord(card.from));
  }

  function listed(list, test) {
    return Array.isArray(list) && list.length <= MOST.items && list.every(test);
  }

  /**
   * The cards of a backup's <name>.sources.json, { sources, cards }, or null for anything that is not
   * the field as the app writes it: the file is from outside, so its size, its counts and every
   * member read are checked, and restoreFrom() holds each text to the cards' lengths.
   */
  function fromBackup(text) {
    if (typeof text !== 'string' || text.length > MOST.text) return null;
    var held = parsed(text);
    if (!isRecord(held) || !listed(held.sources, storedSource) || !listed(held.cards, storedCard) || !held.cards.length) return null;
    return { sources: held.sources, cards: held.cards };
  }

  function stamp(card, now) {
    return typeof card.createdAt === 'number' && isFinite(card.createdAt) ? card.createdAt : now;
  }

  /**
   * A backup's cards added to a draft, as add() makes them: each joins the source the draft has (by
   * Readwise's id, or the same details) or brings its own, with the reference key it had; a passage
   * that is already a card here is left. How many were added.
   */
  function restoreFrom(doc, backup, now, newId) {
    return backup.cards.filter(function (card) {
      var excerpt = clean(card.excerpt, LIMITS.excerpt);
      if (read(doc).cards.some(function (has) { return has.excerpt === excerpt; })) return false;
      var from = byId(backup.sources, card.sourceId) || {};
      var made = add(doc, { excerpt: excerpt, page: card.page, note: card.note, from: card.from, source: from }, stamp(card, now), newId);
      var source = made && byId(read(doc).sources, made.sourceId);
      if (source && !source.key && from.key && Citations.cleanKey(from.key) === from.key) source.key = from.key.slice(0, LIMITS.field);
      return Boolean(made);
    }).length;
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
    updateSource: updateSource,
    withDetailsOf: withDetailsOf,
    detailsKey: detailsKey,
    fromBackup: fromBackup,
    restoreFrom: restoreFrom,
    heading: heading,
    line: line,
    groups: groups,
    quote: quote,
    unquote: unquote,
    inEssay: inEssay,
    placeAfter: placeAfter
  };

  root.WriteOnSourceCards = WriteOnSourceCards;
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = WriteOnSourceCards;
  }
})(typeof globalThis !== 'undefined' ? globalThis : this);
