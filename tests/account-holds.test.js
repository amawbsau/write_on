'use strict';

// What the account holds, in words, and what Sync now says (stream #259, slice K3; HE-06): src/account-holds.js.
// The Account tab itself is in december-k3.e2e.test.js and december-k3.journey.test.js.
var test = require('node:test');
var assert = require('node:assert/strict');
var Holds = require('../src/account-holds.js');

function held(over) {
  var rows = Holds.rows(Object.assign({ drafts: { read: true, kept: 0, deleted: 0, waiting: 0 }, keys: [], readwise: { connected: false } }, over));
  assert.deepEqual(rows.map(function (r) { return r.label; }), ['Drafts', 'Keys']);
  return rows.map(function (r) { return r.text; });
}

test('the drafts the account has, those in Recently deleted among them, and those with words still to send', function () {
  var docs = [{ id: 'a' }, { id: 'b', meta: { deletedAt: 5 } }, { id: 'c' }, { id: 'new' }, { id: 'blank' }];
  var map = { a: { id: 'S1', sum: '1' }, b: { id: 'S2', sum: '2' }, c: { id: 'S3', sum: '3' }, 'long-gone': { id: 'S4', sum: '4' } };
  var items = [{ id: 'a', sum: '1' }, { id: 'b', sum: '2' }, { id: 'c', sum: 'changed' }, { id: 'new', sum: '9' }, { id: 'blank', sum: '0', skip: true }];
  assert.deepEqual(Holds.drafts(docs, map, items, true), { read: true, kept: 3, deleted: 1, waiting: 2 });
  assert.deepEqual(Holds.drafts(undefined, {}, undefined, false), { read: false, kept: 0, deleted: 0, waiting: 0 });
});

test('nothing kept yet, or not read yet, is said plainly', function () {
  assert.deepEqual(held(), ['None yet.', 'None.']);
  assert.deepEqual(held({ keys: null }).slice(1), ['Not read from the server yet.']);
  assert.equal(held({ readwise: null })[1], 'Not read from the server yet.');
});

test('drafts, one or several', function () {
  assert.equal(held({ drafts: { read: true, kept: 1, deleted: 0, waiting: 0 } })[0], '1 draft.');
  assert.equal(held({ drafts: { read: true, kept: 12, deleted: 2, waiting: 1 } })[0], '12 drafts; 2 of them in Recently deleted. 1 draft here has words still to send.');
  assert.equal(held({ drafts: { read: true, kept: 0, deleted: 0, waiting: 3 } })[0], 'None yet. 3 drafts here have words still to send.');
});

test('until the account\'s drafts have been read here, none is counted: neither "None yet" nor the few this device knows', function () {
  assert.equal(held({ drafts: { read: false, kept: 0, deleted: 0, waiting: 0 } })[0], 'Not read from the server yet.');
  assert.equal(held({ drafts: { read: false, kept: 3, deleted: 1, waiting: 1 } })[0], 'Not read from the server yet. 1 draft here has words still to send.');
});

test('keys by name only: whatever else a key\'s record held, it is not said', function () {
  var keys = [{ provider: 'openai', tried: 'ready', key: 'sk-SECRET', last4: '9999' }, { provider: 'anthropic' }];
  var line = held({ keys: keys, readwise: { connected: true, token: 'rw-SECRET', sources: 212 } })[1];
  assert.equal(line, 'Your OpenAI key, Anthropic key and Readwise token. Encrypted, and never shown again.');
  assert.equal(held({ keys: [{ provider: 'gemini' }] })[1], 'Your Gemini key. Encrypted, and never shown again.');
  assert.equal(held({ readwise: { connected: true } })[1], 'Your Readwise token. Encrypted, and never shown again.');
});

test('Sync now says what came of it, and leaves the pass\'s own trouble to the pass', function () {
  assert.equal(Holds.syncedLine({ status: 'ok' }, 0, false), 'Synced: everything here is in your account.');
  assert.equal(Holds.syncedLine({ status: 'ok' }, 1, false), 'Synced. What you’ve written since goes in a moment.');
  assert.match(Holds.syncedLine(null, 0, true), /^Source is open/);
  assert.match(Holds.syncedLine(null, 0, false), /^Not just now: another window/);
  [{ status: 'offline' }, { status: 'ok', failed: 1 }, { status: 'ok', full: 1 }, { status: 'ok', busy: true }].forEach(function (run) {
    assert.equal(Holds.syncedLine(run, 1, false), '', JSON.stringify(run));
  });
});
