'use strict';

// The pure rules behind leaving the Drafts list (writing help WH17, owner decisions of
// 14 December 2026): which shelf a draft is on (Drafts, Finished, Recently deleted), deleting
// and restoring, marking finished and moving back, purging after 30 days, and the placeholder
// title of an untitled draft.
var test = require('node:test');
var assert = require('node:assert/strict');
var DraftLists = require('../src/draft-lists.js');

var DAY = 24 * 60 * 60 * 1000;
var NOW = Date.UTC(2026, 11, 14, 12, 0, 0);

function draft(id, meta) {
  return { id: id, title: id, meta: meta || {} };
}

test('a draft is on Drafts, Finished or Recently deleted; deleted wins over finished', function () {
  assert.equal(DraftLists.listOf(draft('a')), 'drafts');
  assert.equal(DraftLists.listOf({ id: 'no-meta' }), 'drafts');
  assert.equal(DraftLists.listOf(draft('b', { finished: true })), 'finished');
  assert.equal(DraftLists.listOf(draft('c', { deletedAt: NOW })), 'deleted');
  assert.equal(DraftLists.listOf(draft('d', { finished: true, deletedAt: NOW })), 'deleted');
  assert.equal(DraftLists.listOf(draft('e', { finished: 'yes', deletedAt: 'soon' })), 'drafts', 'only a true flag and a time count');
});

test('on() keeps each shelf\'s drafts in order; live() is every draft not deleted', function () {
  var docs = [draft('a'), draft('b', { finished: true }), draft('c', { deletedAt: NOW }), draft('d')];
  assert.deepEqual(DraftLists.on(docs, 'drafts').map(function (d) { return d.id; }), ['a', 'd']);
  assert.deepEqual(DraftLists.on(docs, 'finished').map(function (d) { return d.id; }), ['b']);
  assert.deepEqual(DraftLists.on(docs, 'deleted').map(function (d) { return d.id; }), ['c']);
  assert.deepEqual(DraftLists.live(docs).map(function (d) { return d.id; }), ['a', 'b', 'd']);
  assert.deepEqual(DraftLists.counts(docs), { drafts: 2, finished: 1, deleted: 1 });
});

test('the last draft that is not deleted cannot be deleted', function () {
  var docs = [draft('a'), draft('b', { deletedAt: NOW })];
  assert.equal(DraftLists.canDelete(docs, 'a'), false);
  docs.push(draft('c', { finished: true }));
  assert.equal(DraftLists.canDelete(docs, 'a'), true);
  assert.equal(DraftLists.canDelete(docs, 'b'), false, 'one already deleted is not deleted again');
  assert.equal(DraftLists.canDelete(docs, 'nope'), false);
});

test('delete, restore, finish and move back set and clear the two stored fields', function () {
  var d = draft('a');
  DraftLists.markDeleted(d, NOW);
  assert.equal(d.meta.deletedAt, NOW);
  DraftLists.restore(d);
  assert.equal('deletedAt' in d.meta, false);
  DraftLists.markFinished(d);
  assert.equal(d.meta.finished, true);
  DraftLists.moveBack(d);
  assert.equal('finished' in d.meta, false);
  var bare = { id: 'x' };
  DraftLists.markFinished(bare);
  assert.equal(bare.meta.finished, true, 'a draft without meta gets one');
  DraftLists.restore({ id: 'y' });
  DraftLists.moveBack({ id: 'z' });
});

test('a deleted draft is kept 30 days, then purged; the days left are counted down', function () {
  var fresh = draft('fresh', { deletedAt: NOW - DAY });
  var old = draft('old', { deletedAt: NOW - 30 * DAY });
  var kept = draft('kept');
  assert.equal(DraftLists.expired(fresh, NOW), false);
  assert.equal(DraftLists.expired(old, NOW), true);
  assert.equal(DraftLists.expired(kept, NOW), false);
  var out = DraftLists.purge([kept, fresh, old], NOW);
  assert.deepEqual(out.docs.map(function (d) { return d.id; }), ['kept', 'fresh']);
  assert.deepEqual(out.gone, ['old']);
  assert.equal(DraftLists.daysLeft(fresh, NOW), 29);
  assert.equal(DraftLists.daysLeft(draft('now', { deletedAt: NOW }), NOW), 30);
  assert.equal(DraftLists.daysLeft(draft('last', { deletedAt: NOW - 29.5 * DAY }), NOW), 1);
  assert.equal(DraftLists.daysLeft(old, NOW), 0);
  assert.equal(DraftLists.goneIn(fresh, NOW), 'Gone for good in 29 days');
  assert.equal(DraftLists.goneIn(draft('last', { deletedAt: NOW - 29.5 * DAY }), NOW), 'Gone for good in 1 day');
  assert.equal(DraftLists.goneIn(old, NOW), 'Gone for good today');
});

test('the draft to show instead: the first on Drafts, else the first not deleted, else none', function () {
  var docs = [draft('f', { finished: true }), draft('a'), draft('x', { deletedAt: NOW })];
  assert.equal(DraftLists.fallback(docs, 'x'), 'a');
  assert.equal(DraftLists.fallback(docs, 'a'), 'a', 'a draft not deleted stays shown');
  assert.equal(DraftLists.fallback([draft('f', { finished: true }), draft('x', { deletedAt: NOW })], 'x'), 'f');
  assert.equal(DraftLists.fallback([draft('x', { deletedAt: NOW })], 'x'), null);
  assert.equal(DraftLists.fallback(docs, 'gone'), 'a', 'an id no longer here');
});

test('what a draft keeps of the two fields through a Source round trip', function () {
  assert.deepEqual(DraftLists.metaFields({ finished: true, deletedAt: NOW, other: 1 }), { finished: true, deletedAt: NOW });
  assert.deepEqual(DraftLists.metaFields({ finished: false }), {});
  assert.deepEqual(DraftLists.metaFields(undefined), {});
});

test('an untitled draft is called "Untitled draft"; the old literal "Untitled Draft" and the .md’s "Untitled" count as untitled', function () {
  assert.equal(DraftLists.UNTITLED, 'Untitled draft');
  assert.equal(DraftLists.title(''), 'Untitled draft');
  assert.equal(DraftLists.title(undefined), 'Untitled draft');
  assert.equal(DraftLists.title('   '), 'Untitled draft');
  assert.equal(DraftLists.title('Untitled Draft'), 'Untitled draft');
  assert.equal(DraftLists.title('Untitled'), 'Untitled draft', 'the working .md\'s own word for no title');
  assert.equal(DraftLists.title('Harbour'), 'Harbour');
  assert.equal(DraftLists.isUntitled('Untitled Draft'), true);
  assert.equal(DraftLists.isUntitled('Untitled draft notes'), false);
});

test('an old draft titled "Untitled Draft" is shown as an empty title with the placeholder', function () {
  var doc = {
    title: 'Untitled Draft',
    blocks: [{ type: 'h1', variants: ['Untitled Draft'], activeVariant: 0 }, { type: 'p', variants: ['Hi'], activeVariant: 0 }]
  };
  assert.equal(DraftLists.untitle(doc), true);
  assert.equal(doc.title, '');
  assert.equal(doc.blocks[0].variants[0], '');
  assert.equal(DraftLists.untitle(doc), false, 'once is enough');
  var named = { title: 'Untitled Draft', blocks: [{ type: 'h1', variants: ['Something else'], activeVariant: 0 }] };
  assert.equal(DraftLists.untitle(named), true);
  assert.equal(named.title, '');
  assert.equal(named.blocks[0].variants[0], 'Something else', 'a heading with other words is left alone');
  var noBlocks = { title: 'Untitled Draft' };
  assert.equal(DraftLists.untitle(noBlocks), true);
  assert.equal(DraftLists.untitle({ title: 'Harbour', blocks: [] }), false);
  assert.equal(DraftLists.untitle(null), false);
});

test('the tab and the window are named by the draft, then the app (DR10, finding 10)', function () {
  assert.equal(DraftLists.windowTitle('Roads and the council'), 'Roads and the council — Write_On');
  assert.equal(DraftLists.windowTitle('  Spaced  '), 'Spaced — Write_On');
  assert.equal(DraftLists.windowTitle(''), 'Untitled draft — Write_On');
  assert.equal(DraftLists.windowTitle(undefined), 'Untitled draft — Write_On');
  assert.equal(DraftLists.windowTitle('Untitled Draft'), 'Untitled draft — Write_On');
});
