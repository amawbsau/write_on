'use strict';

// One tolerant reader for a stored draft and one shown variant (stream #188, slice 3,
// stored-draft): a draft is read once where it enters (Core.storedDraft), and a block's shown
// words have one rule (Core.shownVariant).
var test = require('node:test');
var assert = require('node:assert/strict');

var Core = require('../src/core.js');
var Policy = require('../src/storage-policy.js');
var Snapshots = require('../src/snapshots.js');
var TodaysInk = require('../src/todays-ink.js');

function block(variants, activeVariant) {
  return { id: 'b1', type: 'p', ghosted: false, variants: variants, activeVariant: activeVariant };
}

test('shownVariant is the chosen variant', function () {
  assert.equal(Core.shownVariant(block(['one', 'two', 'three'], 1)), 'two');
  assert.equal(Core.shownVariant(block(['one', 'two'], 0)), 'one');
});

test('shownVariant reads an out-of-range or missing choice as the nearest variant', function () {
  assert.equal(Core.shownVariant(block(['one', 'two'], 5)), 'two');
  assert.equal(Core.shownVariant(block(['one', 'two'], -1)), 'one');
  assert.equal(Core.shownVariant(block(['one', 'two'])), 'one');
  assert.equal(Core.shownVariant(block(['one', 'two'], null)), 'one');
});

test('shownVariant is empty for a block with no words', function () {
  assert.equal(Core.shownVariant(block([], 0)), '');
  assert.equal(Core.shownVariant(block([null], 0)), '');
  assert.equal(Core.shownVariant({ type: 'hr' }), '');
  assert.equal(Core.shownVariant(null), '');
});

test("Time-Lapse and Today's Ink read an out-of-range choice as the page shows it", function () {
  assert.equal(Snapshots.shownText(block(['old', 'kept'], 9)), 'kept');
  assert.deepEqual(TodaysInk.changedBlocks([block(['old', 'kept'], 1)], [block(['old', 'kept'], 9)]), {});
});

function metaDefaults() {
  return {
    targetWords: 0,
    botOptions: {},
    overflowNotes: '',
    images: {},
    sessionStats: { drafted: 0, ghosted: 0, settled: 0 },
    historySnapshots: []
  };
}

test('storedDraft gives a draft stored without meta the meta every draft has', function () {
  var doc = Core.storedDraft({ id: 'd1', title: 'Old', updatedAt: 5, blocks: [block(['Hi'], 0)] });
  assert.deepEqual(doc.meta, metaDefaults());
  assert.equal(doc.id, 'd1');
  assert.equal(doc.title, 'Old');
});

test('storedDraft replaces meta stored as something other than an object', function () {
  assert.deepEqual(Core.storedDraft({ id: 'd', meta: null }).meta, metaDefaults());
  assert.deepEqual(Core.storedDraft({ id: 'd', meta: 'x' }).meta, metaDefaults());
});

test('storedDraft fills each missing or mistyped field and keeps the rest as stored', function () {
  var stored = {
    id: 'd',
    meta: {
      targetWords: '800',
      botOptions: null,
      overflowNotes: 3,
      images: { img1: { alt: 'a' } },
      sessionStats: { drafted: 4, ghosted: 1, settled: 2 },
      historySnapshots: {},
      ghostPost: { id: 'g' },
      tags: ['x']
    }
  };
  var meta = Core.storedDraft(stored).meta;
  assert.equal(meta.targetWords, 0);
  assert.deepEqual(meta.botOptions, {});
  assert.equal(meta.overflowNotes, '');
  assert.deepEqual(meta.images, { img1: { alt: 'a' } });
  assert.deepEqual(meta.sessionStats, { drafted: 4, ghosted: 1, settled: 2 });
  assert.deepEqual(meta.historySnapshots, []);
  assert.deepEqual(meta.ghostPost, { id: 'g' });
  assert.deepEqual(meta.tags, ['x']);
});

test('storedDraft adds no field a draft stored today lacks, so it stores and sends the same bytes', function () {
  var today = Core.createDocument({ id: 'd', title: 'T', updatedAt: 1, blocks: [block(['Hi'], 0)] });
  today.meta.tags = ['x'];
  var raw = JSON.stringify(today);
  assert.equal(JSON.stringify(Core.storedDraft(JSON.parse(raw))), raw);
  var noGhostPost = JSON.parse(raw);
  delete noGhostPost.meta.ghostPost;
  assert.equal('ghostPost' in Core.storedDraft(noGhostPost).meta, false);
});

test('storedDraft fills in the order a draft opened before it was stored', function () {
  var meta = Core.storedDraft({ id: 'd', meta: { tags: ['x'] } }).meta;
  assert.deepEqual(Object.keys(meta), ['tags', 'targetWords', 'botOptions', 'overflowNotes', 'images', 'sessionStats', 'historySnapshots']);
});

test('storedDraft leaves what it was given alone, and passes on what is not a draft', function () {
  var stored = { id: 'd', meta: { tags: ['x'] } };
  Core.storedDraft(stored);
  assert.deepEqual(stored, { id: 'd', meta: { tags: ['x'] } });
  assert.equal(Core.storedDraft(null), null);
});

test('parseDocsPayload reads each stored draft through storedDraft', function () {
  var raw = JSON.stringify({ activeDocId: 'a', docs: [{ id: 'a', updatedAt: 1, blocks: [] }, { id: 'b', blocks: [], meta: null }] });
  var parsed = Policy.parseDocsPayload(raw);
  assert.deepEqual(parsed.docs[0].meta, metaDefaults());
  assert.deepEqual(parsed.docs[1].meta, metaDefaults());
});
