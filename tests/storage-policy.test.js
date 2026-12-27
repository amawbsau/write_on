'use strict';

// Which stored copy of the drafts the app boots from (docs/adr/0002-boot-from-the-newer-stored-copy.md).
var test = require('node:test');
var assert = require('node:assert/strict');

var Policy = require('../src/storage-policy.js');

// Each draft with paragraphs, as every stored draft has.
function payload(docs, activeDocId) {
  return JSON.stringify({ activeDocId: activeDocId || null, docs: docs.map(function (doc) { return Object.assign({ blocks: [] }, doc); }) });
}

var OLD = payload([{ id: 'a', updatedAt: 100, blocks: [] }], 'a');
var NEW = payload([{ id: 'a', updatedAt: 100 }, { id: 'b', updatedAt: 300, blocks: [] }], 'b');

test('parseDocsPayload accepts a payload with at least one draft', function () {
  var parsed = Policy.parseDocsPayload(OLD);
  assert.equal(parsed.activeDocId, 'a');
  assert.equal(parsed.docs.length, 1);
});

test('parseDocsPayload falls back to the first draft when the active id is missing', function () {
  var parsed = Policy.parseDocsPayload(payload([{ id: 'x' }]));
  assert.equal(parsed.activeDocId, 'x');
});

test('parseDocsPayload rejects empty, malformed and draftless payloads', function () {
  [null, undefined, '', 'not json', '42', 'null', payload([]), JSON.stringify({ docs: 'nope' })].forEach(function (raw) {
    assert.equal(Policy.parseDocsPayload(raw), null, String(raw));
  });
});

test('newestEdit is the latest updatedAt across drafts, ignoring missing or bad values', function () {
  assert.equal(Policy.newestEdit(Policy.parseDocsPayload(NEW)), 300);
  assert.equal(Policy.newestEdit({ docs: [{ id: 'a' }, { id: 'b', updatedAt: 'soon' }, null] }), 0);
  assert.equal(Policy.newestEdit(null), 0);
});

test('chooseDocsPayload keeps the local copy when it is the only one', function () {
  var choice = Policy.chooseDocsPayload(OLD, null);
  assert.equal(choice.source, 'local');
  assert.equal(choice.raw, OLD);
  assert.equal(choice.payload.activeDocId, 'a');
});

test('chooseDocsPayload recovers the recovery copy when local storage was lost', function () {
  var choice = Policy.chooseDocsPayload(null, NEW);
  assert.equal(choice.source, 'recovery');
  assert.equal(choice.raw, NEW);
});

test('chooseDocsPayload prefers the recovery copy when it holds newer edits (local storage was full)', function () {
  assert.equal(Policy.chooseDocsPayload(OLD, NEW).source, 'recovery');
});

test('chooseDocsPayload keeps the local copy when it is as new or newer', function () {
  assert.equal(Policy.chooseDocsPayload(NEW, OLD).source, 'local');
  assert.equal(Policy.chooseDocsPayload(NEW, NEW).source, 'local');
});

test('chooseDocsPayload reports none when neither copy holds a draft', function () {
  var choice = Policy.chooseDocsPayload('garbage', payload([]));
  assert.equal(choice.source, 'none');
  assert.equal(choice.payload, null);
  assert.equal(choice.raw, null);
});

// While the recovery copy can't be read (ADR 0080).

test('unreadable is a stored value that isn’t a payload of drafts, never nothing stored', function () {
  [null, undefined, '', payload([]), OLD].forEach(function (raw) { assert.equal(Policy.unreadable(raw), false, String(raw)); });
  ['{"docs":[', 'null', '42', '{}', { docs: [] }].forEach(function (raw) { assert.equal(Policy.unreadable(raw), true, String(raw)); });
});

test('held drafts keep the dates they had, a new one has none, and released they are dated by their last edit', function () {
  var docs = [{ id: 'a', updatedAt: 900, editedAt: 900 }, { id: 'b', updatedAt: 200, editedAt: 150 }, { id: 'new', updatedAt: 950, editedAt: 950 }];
  Policy.holdDates(docs, Policy.savedDates([{ id: 'a', updatedAt: 100 }, { id: 'b', updatedAt: 200 }, { id: 'c' }]));
  assert.deepEqual(docs, [{ id: 'a', updatedAt: 100, editedAt: 900 }, { id: 'b', updatedAt: 200, editedAt: 150 }, { id: 'new', editedAt: 950 }]);
  var held = Policy.chooseDocsPayload(payload(docs), payload([{ id: 'a', updatedAt: 300 }]));
  assert.equal(held.source, 'recovery', 'the next launch still finds the recovery copy the newer');
  assert.equal(Policy.releaseDates(docs), true);
  assert.deepEqual(docs.map(function (d) { return d.updatedAt; }), [900, 200, 950]);
  assert.equal(Policy.releaseDates(docs), false);
});

var WAYS = {
  untouched: function (doc) { return doc.text === ''; },
  same: function (a, b) { return a.text === b.text; },
  copyId: function () { return 'copy'; }
};

function join(here, stored) {
  var out = Policy.joinDrafts(here, stored, WAYS);
  return { docs: out.docs.map(function (d) { return d.id + ':' + d.text; }), kept: out.kept, both: out.both };
}

test('joined: the stored drafts, with those written in here beside them', function () {
  var stored = [{ id: 'a', text: 'A2', updatedAt: 300, title: 'Harbour' }, { id: 'b', text: 'B', updatedAt: 200 }];
  assert.deepEqual(join([{ id: 'a', text: 'A1', updatedAt: 100, editedAt: 100 }, { id: 'old', text: 'deleted since', updatedAt: 90, editedAt: 80 }], stored),
    { docs: ['a:A2', 'b:B'], kept: [], both: [] }, 'nothing written meanwhile: the stored drafts alone');
  assert.deepEqual(join([{ id: 'a', text: 'A1+', updatedAt: 100, editedAt: 900 }, { id: 'new', text: 'N', editedAt: 950 }, { id: 'blank', text: '', editedAt: 950 }], stored),
    { docs: ['new:N', 'a:A1+', 'copy:A2', 'b:B'], kept: ['new', 'a'], both: ['Harbour'] });
  assert.deepEqual(join([{ id: 'b', text: 'B+', updatedAt: 200, editedAt: 900 }], stored),
    { docs: ['a:A2', 'b:B+'], kept: ['b'], both: [] }, 'written on from the stored version: one draft');
  assert.deepEqual(join([{ id: 'a', text: 'A2', updatedAt: 100, editedAt: 900 }], stored),
    { docs: ['a:A2', 'b:B'], kept: [], both: [] }, 'the same words: the stored one');
  assert.deepEqual(join([{ id: 'a', text: 'x', editedAt: 9 }], [{ id: 'a', text: 'y', updatedAt: 1 }]).both, ['Untitled']);
});

// A stored value with a draft that can't be opened (ADR 0082).

var BAD = [null, 'words', [1], {}, { id: 'x' }, { id: 'x', blocks: {} }, { id: 'x', blocks: [null] }, { id: 'x', blocks: ['words'] },
  { id: 'x', blocks: [{ id: 'p' }] }, { id: 'x', blocks: [{ variants: 'words' }] }, { id: 'x', title: {}, blocks: [] },
  { id: 'x', blocks: [], overflow: {} }, { id: 'x', blocks: [], overflow: [null] }];

function mixed(good, bad) { return JSON.stringify({ activeDocId: 'x', docs: [bad].concat(JSON.parse(payload(good)).docs) }); }

test('a draft that can’t be opened is left out, and the others are read', function () {
  BAD.forEach(function (bad) {
    assert.equal(Policy.soundDraft(bad), false, JSON.stringify(bad));
    var parsed = Policy.parseDocsPayload(mixed([{ id: 'a' }, { id: 'b' }], bad));
    assert.deepEqual(parsed.docs.map(function (d) { return d.id; }), ['a', 'b']);
    assert.deepEqual(parsed.lost, [bad]);
    assert.equal(Policy.parseDocsPayload(mixed([], bad)), null, 'none can be opened');
  });
  assert.equal(Policy.soundDraft({ id: 'x', blocks: [{ variants: [''] }], overflow: [{ text: '' }] }), true);
});

test('of two copies as new as each other, the one with every draft whole is taken', function () {
  var whole = payload([{ id: 'a', updatedAt: 5 }, { id: 'x', updatedAt: 3 }]);
  var part = mixed([{ id: 'a', updatedAt: 5 }], { id: 'x', updatedAt: 3 });
  assert.equal(Policy.chooseDocsPayload(part, whole).source, 'recovery');
  assert.equal(Policy.chooseDocsPayload(part, part).source, 'local');
  assert.equal(Policy.chooseDocsPayload(whole, part).source, 'local');
});

test('a newer copy that has a draft only damaged gives back the older copy’s of it, and no other', function () {
  var part = mixed([{ id: 'a', updatedAt: 9 }], { id: 'x' });
  var older = payload([{ id: 'a', updatedAt: 5 }, { id: 'x', updatedAt: 3 }, { id: 'deleted', updatedAt: 2 }]);
  var choice = Policy.chooseDocsPayload(part, older);
  assert.equal(choice.source, 'local');
  assert.deepEqual(choice.back.map(function (d) { return d.id; }), ['x']);
  assert.deepEqual(Policy.chooseDocsPayload(part, null).back, []);
  assert.deepEqual(Policy.chooseDocsPayload(mixed([{ id: 'a', updatedAt: 9 }], null), older).back, [], 'nothing says which draft it was');
});
