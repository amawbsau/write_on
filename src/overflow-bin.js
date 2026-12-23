/*
 * Write_On Overflow's recently deleted cards
 * Stream #259, finding ED-02 (owner's choice C, 23 December 2026; docs/adr/0045). A card deleted
 * from Overflow waits 30 days before it is gone for good, as a deleted draft does (ADR 0012). The
 * waiting cards are one field of the draft's meta, stored with the draft and synced as meta:
 *   meta.deletedCards: [{ id, text, createdAt, deletedAt }], newest first (absent when empty)
 * They are not in the working .md, so no export, backup, file or count holds them.
 * Pure: src/app.js draws the list and does the storing.
 */
(function (root) {
  'use strict';

  var DraftLists = root.WriteOnDraftLists || (typeof require === 'function' ? require('./draft-lists.js') : null);

  var DAY = 24 * 60 * 60 * 1000;
  var NAME_WORDS = 7;

  function isCard(card) {
    return Boolean(card) && typeof card.text === 'string' && card.text !== '' && card.deletedAt > 0;
  }

  /** The deleted cards a draft holds, newest first; only what reads as one. */
  function list(doc) {
    var held = doc && doc.meta && doc.meta.deletedCards;
    return Array.isArray(held) ? held.filter(isCard) : [];
  }

  /** Keep `cards` as the draft's deleted cards; an empty list is not stored. */
  function keep(doc, cards) {
    if (cards.length) doc.meta.deletedCards = cards;
    else delete doc.meta.deletedCards;
  }

  function indexOfId(cards, cardId) {
    for (var i = 0; i < cards.length; i += 1) {
      if (cards[i].id === cardId) return i;
    }
    return -1;
  }

  /** Delete a card from Overflow: it waits among the deleted. Where it was in Overflow, or -1 if it wasn't there. */
  function remove(doc, cardId, now) {
    var at = indexOfId(doc.overflow || [], cardId);
    if (at === -1) return -1;
    var card = doc.overflow.splice(at, 1)[0];
    if (!doc.meta) doc.meta = {};
    keep(doc, [Object.assign({}, card, { deletedAt: now })].concat(list(doc)));
    return at;
  }

  /** Take a deleted card off the list; the card, or null. */
  function take(doc, cardId) {
    var cards = list(doc);
    var at = indexOfId(cards, cardId);
    if (at === -1) return null;
    var card = cards.splice(at, 1)[0];
    keep(doc, cards);
    return card;
  }

  /** Undo or Restore: back in Overflow as it was, at place `at` (Undo) or at the top. False if it isn't waiting. */
  function restore(doc, cardId, at) {
    var card = take(doc, cardId);
    if (!card) return false;
    delete card.deletedAt;
    if (!Array.isArray(doc.overflow)) doc.overflow = [];
    doc.overflow.splice(at > 0 ? at : 0, 0, card);
    return true;
  }

  /** Delete now: gone for good. False if it isn't waiting. */
  function deleteNow(doc, cardId) {
    return Boolean(take(doc, cardId));
  }

  /** Cards deleted 30 days ago or more go for good. True if any went. */
  function purge(doc, now) {
    var cards = list(doc);
    var kept = cards.filter(function (card) {
      return now - card.deletedAt < DraftLists.KEEP_DAYS * DAY;
    });
    if (kept.length === cards.length) return false;
    keep(doc, kept);
    return true;
  }

  /** "Gone for good in 12 days", in a deleted draft's words. */
  function goneIn(card, now) {
    return DraftLists.goneIn({ meta: { deletedAt: card.deletedAt } }, now);
  }

  /** What a deleted card's buttons call it: its first words, "…" when there are more. `plain` is its text without markup. */
  function name(plain) {
    var words = String(plain || '').trim().split(/\s+/);
    return words.length > NAME_WORDS ? words.slice(0, NAME_WORDS).join(' ') + '…' : words.join(' ');
  }

  /** The field, as the draft keeps it (its metaFields: kept through Source, ADR 0035). */
  function metaFields(meta) {
    var cards = list({ meta: meta });
    return cards.length ? { deletedCards: cards } : {};
  }

  var WriteOnOverflowBin = {
    list: list,
    remove: remove,
    restore: restore,
    deleteNow: deleteNow,
    purge: purge,
    goneIn: goneIn,
    name: name,
    metaFields: metaFields
  };

  root.WriteOnOverflowBin = WriteOnOverflowBin;
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = WriteOnOverflowBin;
  }
})(typeof globalThis !== 'undefined' ? globalThis : this);
