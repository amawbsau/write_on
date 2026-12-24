'use strict';

// Source cards (stream #293, slice C1; docs/adr/0069): the model kept in a draft's meta.
var test = require('node:test');
var assert = require('node:assert/strict');
var Cards = require('../src/source-cards.js');
var Drafts = require('../src/drafts.js');

var SOLNIT = { title: 'Wanderlust', author: 'Solnit, Rebecca', year: '2000', url: '' };

function ids() {
  var n = 0;
  return function (prefix) { n += 1; return prefix + n; };
}

function draft() {
  return { meta: {}, overflow: [] };
}

function seeded() {
  var doc = draft();
  var id = ids();
  Cards.add(doc, { excerpt: 'Walking keeps the body busy.', source: SOLNIT, page: 'p. 14' }, 100, id);
  Cards.add(doc, { excerpt: 'People thought of more while walking.', source: { title: 'Give Your Ideas Some Legs', author: 'Oppezzo, Marily and Schwartz, Daniel L.', year: '2014' }, note: 'For the ending' }, 200, id);
  return { doc: doc, id: id };
}

test('a card by hand is kept in the draft\'s meta with its source', function () {
  var doc = draft();
  var card = Cards.add(doc, { excerpt: '  Walking keeps the body busy.  ', source: SOLNIT, page: ' p. 14 ', note: '' }, 100, ids());
  assert.deepEqual(doc.meta.sourceCards, {
    sources: [{ id: 'src1', title: 'Wanderlust', author: 'Solnit, Rebecca', year: '2000', url: '' }],
    cards: [{ id: 'sc2', sourceId: 'src1', excerpt: 'Walking keeps the body busy.', page: 'p. 14', note: '', createdAt: 100 }]
  });
  assert.equal(card, doc.meta.sourceCards.cards[0]);
  assert.equal(Cards.count(doc), 1);
});

test('a card with no excerpt is not made, and a draft with no cards keeps no field', function () {
  var doc = draft();
  assert.equal(Cards.add(doc, { excerpt: '   ', source: SOLNIT }, 1, ids()), null);
  assert.equal(Cards.add(doc, {}, 1, ids()), null);
  assert.equal('sourceCards' in doc.meta, false);
  assert.equal(Cards.count(doc), 0);
  assert.equal(Cards.count(null), 0);
  assert.deepEqual(Cards.groups({ meta: { sourceCards: 'x' } }), []);
});

test('a second card names a source already here, by its id or by the same title, author and year', function () {
  var s = seeded();
  Cards.add(s.doc, { excerpt: 'A city walked through is a city read.', sourceId: 'src1', page: 'p. 171' }, 300, s.id);
  Cards.add(s.doc, { excerpt: 'Again.', source: { title: 'wanderlust', author: 'SOLNIT, Rebecca', year: '2000' } }, 400, s.id);
  assert.equal(Cards.read(s.doc).sources.length, 2);
  var groups = Cards.groups(s.doc);
  assert.deepEqual(groups.map(function (g) { return [g.heading, g.cards.length]; }), [['Solnit, Wanderlust', 3], ['Oppezzo & Schwartz, Give Your Ideas Some Legs', 1]]);
  assert.equal(Cards.add(s.doc, { excerpt: 'Lost.', sourceId: 'gone' }, 500, s.id).sourceId, s.doc.meta.sourceCards.sources[2].id, 'an unknown id makes a source of what was typed');
});

test('the heading and the line on a card say who, what, when and where', function () {
  assert.equal(Cards.heading(SOLNIT), 'Solnit, Wanderlust');
  assert.equal(Cards.heading({ title: 'A Field Guide', author: '' }), 'A Field Guide');
  assert.equal(Cards.heading({ title: '', author: 'Rebecca Solnit' }), 'Solnit');
  assert.equal(Cards.heading({ author: 'A, B and C, D and E, F', title: 'T' }), 'A et al., T');
  assert.equal(Cards.heading({}), 'No source');
  assert.equal(Cards.heading(null), 'No source');
  assert.deepEqual(Cards.line(SOLNIT, { page: 'p. 14' }), { who: 'Solnit', title: 'Wanderlust', rest: ' (2000), p. 14' });
  assert.deepEqual(Cards.line({ title: 'Notes' }, { page: '' }), { who: '', title: 'Notes', rest: '' });
  assert.deepEqual(Cards.line(null, { page: 'loc. 80' }), { who: '', title: '', rest: 'loc. 80' });
});

test('a card is edited: its excerpt, page, note and source; a source no card names goes', function () {
  var s = seeded();
  var card = Cards.update(s.doc, 'sc2', { excerpt: 'Walking frees the mind.', page: '', note: 'Opening', sourceId: 'src3' });
  assert.deepEqual([card.excerpt, card.page, card.note, card.sourceId, card.createdAt], ['Walking frees the mind.', '', 'Opening', 'src3', 100]);
  assert.deepEqual(Cards.read(s.doc).sources.map(function (x) { return x.id; }), ['src3']);
  assert.equal(Cards.update(s.doc, 'sc2', { excerpt: '' }), null, 'an edit to nothing is refused');
  assert.equal(Cards.update(s.doc, 'nope', { excerpt: 'x' }), null);
  assert.equal(Cards.find(s.doc, 'sc2').excerpt, 'Walking frees the mind.');
});

test('a card is removed, and put back where it was with its source', function () {
  var s = seeded();
  var taken = Cards.remove(s.doc, 'sc2');
  assert.equal(taken.card.id, 'sc2');
  assert.equal(Cards.count(s.doc), 1);
  assert.deepEqual(Cards.read(s.doc).sources.map(function (x) { return x.id; }), ['src3']);
  Cards.restore(s.doc, taken);
  assert.deepEqual(Cards.read(s.doc).cards.map(function (c) { return c.id; }), ['sc2', 'sc4']);
  assert.deepEqual(Cards.read(s.doc).sources.map(function (x) { return x.id; }).sort(), ['src1', 'src3']);
  assert.equal(Cards.remove(s.doc, 'nope'), null);
  Cards.remove(s.doc, 'sc2');
  Cards.remove(s.doc, 'sc4');
  assert.equal('sourceCards' in s.doc.meta, false);
});

test('where a card came from is carried: Readwise\'s highlight and its link back (for C3)', function () {
  var doc = draft();
  var from = { kind: 'readwise', id: '77', url: 'https://readwise.io/open/77' };
  var card = Cards.add(doc, { excerpt: 'Kept.', source: SOLNIT, from: from }, 1, ids());
  assert.deepEqual(card.from, from);
  assert.equal('from' in Cards.add(doc, { excerpt: 'By hand.', sourceId: card.sourceId, from: { kind: '' } }, 2, ids()), false);
});

test('text is held to a length, and what is not a card or a source is not read', function () {
  var doc = draft();
  var card = Cards.add(doc, { excerpt: 'x'.repeat(Cards.LIMITS.excerpt + 5), source: { title: 't'.repeat(900) }, note: 'n'.repeat(5000) }, 1, ids());
  assert.equal(card.excerpt.length, Cards.LIMITS.excerpt);
  assert.equal(card.note.length, Cards.LIMITS.note);
  assert.equal(Cards.read(doc).sources[0].title.length, Cards.LIMITS.field);
  doc.meta.sourceCards.cards.push(null, { id: 'bad' }, { id: 'c9', excerpt: 'Stray.', sourceId: 'gone' });
  doc.meta.sourceCards.sources.push(7);
  assert.equal(Cards.count(doc), 2);
  var groups = Cards.groups(doc);
  assert.equal(groups[1].heading, 'No source');
  assert.equal(groups[1].source, null);
});

test('the cards stay with the draft through Source view, whole, with what later slices add', function () {
  var s = seeded();
  s.doc.meta.sourceCards.cards[0].inEssay = true;
  var kept = Drafts.keptThroughSource(s.doc.meta, { title: 'T' });
  assert.deepEqual(kept.sourceCards, s.doc.meta.sourceCards);
  assert.deepEqual(Cards.metaFields({ sourceCards: [] }), {});
  assert.deepEqual(Cards.metaFields({}), {});
});
