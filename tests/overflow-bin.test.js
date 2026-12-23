'use strict';

// Overflow's recently deleted cards (stream #259, ED-02 C; ADR 0043): a deleted card waits in the
// draft's meta for 30 days, comes back where it was or at the top, and is then gone for good.
var test = require('node:test');
var assert = require('node:assert/strict');
var Bin = require('../src/overflow-bin.js');
var Drafts = require('../src/drafts.js');
var Core = require('../src/core.js');

var DAY = 24 * 60 * 60 * 1000;
var NOW = new Date(2026, 11, 23, 10, 0).getTime();

function draft() {
  return {
    overflow: [
      { id: 'ov-a', text: 'Gulls on the wall.', createdAt: 1 },
      { id: 'ov-b', text: 'The tide was out.', createdAt: 2 },
      { id: 'ov-c', text: 'Nets drying.', createdAt: 3 }
    ],
    meta: {}
  };
}

function ids(cards) {
  return cards.map(function (c) { return c.id; });
}

test('a deleted card leaves Overflow and waits in the draft\'s meta, newest first, with when it was deleted', function () {
  var doc = draft();
  assert.equal(Bin.remove(doc, 'ov-b', NOW), 1, 'says where it was');
  assert.deepEqual(ids(doc.overflow), ['ov-a', 'ov-c']);
  assert.deepEqual(doc.meta.deletedCards, [{ id: 'ov-b', text: 'The tide was out.', createdAt: 2, deletedAt: NOW }]);
  Bin.remove(doc, 'ov-a', NOW + 5);
  assert.deepEqual(ids(Bin.list(doc)), ['ov-a', 'ov-b']);
  assert.equal(Bin.remove(doc, 'ov-zzz', NOW), -1, 'a card that is not there: nothing happens');
  assert.equal(Bin.list(doc).length, 2);
});

test('a draft with no meta or no cards has an empty list, and can still take one', function () {
  assert.deepEqual(Bin.list(null), []);
  assert.deepEqual(Bin.list({}), []);
  var bare = { overflow: [{ id: 'ov-a', text: 'One.', createdAt: 1 }] };
  assert.equal(Bin.remove(bare, 'ov-a', NOW), 0);
  assert.equal(bare.meta.deletedCards.length, 1);
  assert.equal(Bin.remove({}, 'ov-a', NOW), -1);
});

test('Undo puts the card back where it was; Restore puts it at the top', function () {
  var doc = draft();
  var at = Bin.remove(doc, 'ov-b', NOW);
  assert.equal(Bin.restore(doc, 'ov-b', at), true);
  assert.deepEqual(doc.overflow, draft().overflow, 'whole, without its deleted date');
  assert.equal('deletedCards' in doc.meta, false, 'an empty list is not kept');

  Bin.remove(doc, 'ov-c', NOW);
  assert.equal(Bin.restore(doc, 'ov-c'), true);
  assert.deepEqual(ids(doc.overflow), ['ov-c', 'ov-a', 'ov-b']);
  assert.equal(Bin.restore(doc, 'ov-c'), false, 'nothing to restore twice');
});

test('a restored card joins a draft whose Overflow is missing, and a place past the end is the end', function () {
  var doc = { meta: { deletedCards: [{ id: 'ov-a', text: 'One.', createdAt: 1, deletedAt: NOW }] } };
  assert.equal(Bin.restore(doc, 'ov-a', 7), true);
  assert.deepEqual(ids(doc.overflow), ['ov-a']);
});

test('Delete now removes one card for good', function () {
  var doc = draft();
  Bin.remove(doc, 'ov-a', NOW);
  Bin.remove(doc, 'ov-b', NOW);
  assert.equal(Bin.deleteNow(doc, 'ov-a'), true);
  assert.deepEqual(ids(Bin.list(doc)), ['ov-b']);
  assert.equal(Bin.deleteNow(doc, 'ov-a'), false);
  assert.equal(Bin.deleteNow(doc, 'ov-b'), true);
  assert.equal('deletedCards' in doc.meta, false);
});

test('after 30 days a deleted card is gone for good', function () {
  var doc = draft();
  Bin.remove(doc, 'ov-a', NOW - 30 * DAY);
  Bin.remove(doc, 'ov-b', NOW - 29 * DAY);
  assert.equal(Bin.purge(doc, NOW), true);
  assert.deepEqual(ids(Bin.list(doc)), ['ov-b']);
  assert.equal(Bin.purge(doc, NOW), false, 'nothing more to drop');
  assert.equal(Bin.purge({ meta: {} }, NOW), false);
});

test('each row says how long the card has left, as a deleted draft does', function () {
  var doc = draft();
  Bin.remove(doc, 'ov-a', NOW);
  Bin.remove(doc, 'ov-b', NOW - 29 * DAY);
  assert.deepEqual(Bin.list(doc).map(function (c) { return Bin.goneIn(c, NOW); }), ['Gone for good in 1 day', 'Gone for good in 30 days']);
});

test('a deleted card is named by its first seven words', function () {
  assert.equal(Bin.name('Gulls on the wall.'), 'Gulls on the wall.');
  assert.equal(Bin.name('  The boats came home late tonight and nobody waited.  '), 'The boats came home late tonight and…');
  assert.equal(Bin.name(null), '');
});

test('what is stored is tidied: only cards with words and a deletion date are listed', function () {
  var doc = { meta: { deletedCards: [null, { id: 'x', text: '', deletedAt: NOW }, { id: 'y', text: 'Kept.' }, { id: 'z', text: 'Good.', deletedAt: NOW }] } };
  assert.deepEqual(ids(Bin.list(doc)), ['z']);
  assert.deepEqual(Bin.list({ meta: { deletedCards: 'nonsense' } }), []);
});

test('the list is one of the draft\'s meta fields, kept through Source (ADR 0035)', function () {
  var doc = draft();
  Bin.remove(doc, 'ov-a', NOW);
  assert.deepEqual(Bin.metaFields(doc.meta), { deletedCards: doc.meta.deletedCards });
  assert.deepEqual(Bin.metaFields({}), {});
  assert.deepEqual(Bin.metaFields(null), {});
  assert.deepEqual(Drafts.keptThroughSource(doc.meta, {}).deletedCards, doc.meta.deletedCards);
  assert.equal('deletedCards' in Drafts.copiedToSibling(doc.meta), false, 'a channel copy starts with none');
});

test('deleted cards are in no export and no count: the working .md and the stats leave them out', function () {
  var doc = Core.parseWorkingMarkdown('# Harbour\n\nBoats.\n\n<!-- overflow -->\n\nGulls on the wall.\n\n<!-- card -->\n\nNets drying.');
  Bin.remove(doc, doc.overflow[0].id, NOW);
  var md = Core.serializeWorkingMarkdown(doc);
  assert.equal(md.indexOf('Gulls'), -1);
  assert.match(md, /Nets drying\./);
  assert.equal(Core.computeDocumentStats(doc).overflowCount, 1);
});
