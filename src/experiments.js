/*
 * Write_On Experiments
 * Experiment cards (issue #147, slice TS2, option H3): for each assumption a plan rests on and
 * hasn't tested, a small card: what you believe, the smallest test, what you'll measure, the
 * result that would change your mind (set before you look), and what happened. Kept in the
 * draft's own record (doc.meta.experiments, the owner's decision of 15 December 2026), only the
 * cards that say something. Pure: this module normalises the cards and asks its questions;
 * src/app.js draws them in the Lab's Plan section and stores them.
 */
(function (root) {
  'use strict';

  var FIELDS = [
    { id: 'belief', label: 'Belief', hint: 'What you believe and haven’t tested' },
    { id: 'test', label: 'Test', hint: 'The smallest test that would tell you' },
    { id: 'measure', label: 'Measure', hint: 'What you’ll count or watch' },
    { id: 'decide', label: 'Decide', hint: 'The result that would change your mind, set before you look' },
    { id: 'result', label: 'Result', hint: 'What happened' }
  ];
  var MAX_TEXT = 400;
  var MAX_CARDS = 30;

  function isRecord(value) {
    return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
  }

  function text(value) {
    if (typeof value !== 'string' && typeof value !== 'number') return '';
    return String(value).trim().slice(0, MAX_TEXT);
  }

  /** A card as stored: its id and every field a trimmed string. */
  function normalize(value) {
    var v = isRecord(value) ? value : {};
    var out = { id: text(v.id).slice(0, 24) };
    FIELDS.forEach(function (f) { out[f.id] = text(v[f.id]); });
    return out;
  }

  function isEmpty(card) {
    return FIELDS.every(function (f) { return card[f.id] === ''; });
  }

  function nextId(used) {
    var n = used.length + 1;
    while (used.indexOf('x' + n) !== -1) n += 1;
    return 'x' + n;
  }

  /** Give a card without an id, or with one already taken, the next free one. */
  function withIds(cards) {
    var used = [];
    return cards.map(function (c) {
      if (!c.id || used.indexOf(c.id) !== -1) c.id = nextId(used);
      used.push(c.id);
      return c;
    });
  }

  /** Cards as kept: records only, the empty ones dropped, at most MAX_CARDS, each with its own id. */
  function list(value) {
    if (!Array.isArray(value)) return [];
    var cards = value.filter(isRecord).map(normalize).filter(function (c) { return !isEmpty(c); });
    return withIds(cards.slice(0, MAX_CARDS));
  }

  /** The list being written: the kept cards and any empty one the author has just added. */
  function editing(value) {
    if (!Array.isArray(value)) return [];
    return withIds(value.filter(isRecord).map(normalize).slice(0, MAX_CARDS));
  }

  /** A new empty card at the end, unless one is already open. */
  function add(value) {
    var cards = editing(value);
    if (cards.some(isEmpty) || cards.length >= MAX_CARDS) return cards;
    var made = normalize({});
    made.id = nextId(cards.map(function (c) { return c.id; }));
    return cards.concat([made]);
  }

  /** One field of one card changed; an unknown card or field leaves the list as it was. */
  function change(value, id, field, newText) {
    var known = FIELDS.some(function (f) { return f.id === field; });
    return editing(value).map(function (c) {
      if (known && c.id === id) c[field] = text(newText);
      return c;
    });
  }

  function remove(value, id) {
    return editing(value).filter(function (c) { return c.id !== id; });
  }

  function isTested(card) {
    return normalize(card).result !== '';
  }

  /** How many of the cards that say something have no result yet. */
  function untested(value) {
    return list(value).filter(function (c) { return !isTested(c); }).length;
  }

  /** The Plan section's count: "2 untested", "All tested", or nothing without cards. */
  function untestedLabel(count, total) {
    if (!total) return '';
    return count ? count + ' untested' : 'All tested';
  }

  /** What a card asks of the author, as questions: never wording to use. */
  function questions(value) {
    var c = normalize(value);
    if (isEmpty(c)) return [];
    if (c.result && !c.decide) return ['A result with no decision rule set first: would any result have changed your mind?'];
    var out = [];
    if (!c.test) out.push('What’s the smallest test that would tell you?');
    if (!c.decide) out.push('What result would change your mind? Set it before you look.');
    return out;
  }

  /** What the draft stores: the cards only when there are some. */
  function metaFields(meta) {
    var cards = list(isRecord(meta) ? meta.experiments : null);
    return cards.length ? { experiments: cards } : {};
  }

  var WriteOnExperiments = {
    FIELDS: FIELDS,
    MAX_TEXT: MAX_TEXT,
    MAX_CARDS: MAX_CARDS,
    normalize: normalize,
    list: list,
    editing: editing,
    add: add,
    change: change,
    remove: remove,
    isTested: isTested,
    untested: untested,
    untestedLabel: untestedLabel,
    questions: questions,
    metaFields: metaFields
  };

  root.WriteOnExperiments = WriteOnExperiments;
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = WriteOnExperiments;
  }
})(typeof globalThis !== 'undefined' ? globalThis : this);
