'use strict';

// Which stored copy of the drafts the app boots from (docs/adr/0002-boot-from-the-newer-stored-copy.md).
var test = require('node:test');
var assert = require('node:assert/strict');

var Policy = require('../src/storage-policy.js');

function payload(docs, activeDocId) {
  return JSON.stringify({ activeDocId: activeDocId || null, docs: docs });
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
