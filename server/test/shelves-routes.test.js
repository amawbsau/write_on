'use strict';

// The shelves API over HTTP, against a running server (issue #42, CM12; docs/adr/0014): a
// signed-in person reads and saves their proof shelf, customer words and swipe file; a stale save
// is a 409 that changes nothing; the record is in the export, deleted with the account and resealed
// after a rotation. The "security:" tests: one person never reads or changes another's shelves,
// changes need this origin and X-Write-On, and the database holds no shelf text in plain form.
var test = require('node:test');
var assert = require('node:assert/strict');
var fs = require('node:fs');
var h = require('./helpers/server.js');

var call = h.call;

var KEPT = {
  proofShelf: [{ kind: 'certification', text: 'Certified Passivhaus, 2024', source: 'PHI' }],
  customerWords: ['the back bedroom is always cold'],
  swipeFile: [{ text: 'Think small.', note: 'Bernbach' }]
};

test('signed out, the shelves answer 401', async function () {
  var s = await h.server();
  try {
    assert.equal((await call(s, 'GET', '/api/shelves')).status, 401);
    var put = await call(s, 'PUT', '/api/shelves', { base: null, shelves: KEPT });
    assert.equal(put.status, 401);
    assert.deepEqual(put.json, { error: 'not_signed_in' });
  } finally { await s.running.close(); }
});

test('a writer saves the shelves, reads them back, and a save from a stale copy is a 409 that changes nothing', async function () {
  var s = await h.server();
  try {
    var c = (await h.twoPeople(s)).bo;
    var none = await call(s, 'GET', '/api/shelves', undefined, { cookie: c });
    assert.equal(none.status, 200);
    assert.equal(none.headers['cache-control'], 'no-store');
    assert.deepEqual(none.json, { shelves: null, head: null, updatedAt: null });
    var saved = await call(s, 'PUT', '/api/shelves', { base: null, shelves: KEPT }, { cookie: c });
    assert.equal(saved.status, 200);
    assert.deepEqual(Object.keys(saved.json).sort(), ['head', 'updatedAt']);
    var read = (await call(s, 'GET', '/api/shelves', undefined, { cookie: c })).json;
    assert.deepEqual(read.shelves, KEPT);
    assert.equal(read.head, saved.json.head);
    var stale = await call(s, 'PUT', '/api/shelves', { base: null, shelves: { customerWords: [] } }, { cookie: c });
    assert.equal(stale.status, 409);
    assert.deepEqual(stale.json, { error: 'conflict', head: saved.json.head });
    assert.deepEqual((await call(s, 'GET', '/api/shelves', undefined, { cookie: c })).json.shelves, KEPT);
    var bad = await call(s, 'PUT', '/api/shelves', { base: saved.json.head, shelves: { pastedNotes: ['never kept'] } }, { cookie: c });
    assert.equal(bad.status, 400);
    assert.deepEqual(bad.json, { error: 'bad_shelves' });
  } finally { await s.running.close(); }
});

test('the shelves are in the export, sealed at rest, and deleted with the account', async function () {
  var s = await h.server();
  try {
    var people = await h.twoPeople(s);
    var exported = await call(s, 'GET', '/api/account/export', undefined, { cookie: people.bo });
    assert.equal(exported.json.shelves, null, 'none saved, none exported');
    await call(s, 'PUT', '/api/shelves', { base: null, shelves: KEPT }, { cookie: people.bo });
    exported = await call(s, 'GET', '/api/account/export', undefined, { cookie: people.bo });
    assert.deepEqual(exported.json.shelves, KEPT);
    assert.deepEqual(exported.json.drafts, []);
    var raw = fs.readFileSync(s.dbFile).toString('latin1') + (fs.existsSync(s.dbFile + '-wal') ? fs.readFileSync(s.dbFile + '-wal').toString('latin1') : '');
    assert.equal(raw.indexOf('back bedroom'), -1, 'no shelf text in plain form');
    assert.equal((await call(s, 'DELETE', '/api/account', { confirm: 'Writer' }, { cookie: people.bo })).status, 200);
    var store = require('../lib/db.js').openDatabase(s.dbFile);
    try {
      assert.equal(store.prepare('SELECT COUNT(*) AS n FROM shelves').get().n, 0);
    } finally { store.close(); }
  } finally { await s.running.close(); }
});

test('security: one person never reads or changes another\'s shelves', async function () {
  var s = await h.server();
  try {
    var people = await h.twoPeople(s);
    var ada = (await call(s, 'PUT', '/api/shelves', { base: null, shelves: KEPT }, { cookie: people.ada })).json;
    assert.deepEqual((await call(s, 'GET', '/api/shelves', undefined, { cookie: people.bo })).json.shelves, null);
    var guessed = await call(s, 'PUT', '/api/shelves', { base: ada.head, shelves: { customerWords: ['overwritten'] } }, { cookie: people.bo });
    assert.equal(guessed.status, 409, 'another\'s version is not this person\'s');
    assert.deepEqual(guessed.json, { error: 'conflict', head: null });
    assert.deepEqual((await call(s, 'GET', '/api/shelves', undefined, { cookie: people.ada })).json.shelves, KEPT);
  } finally { await s.running.close(); }
});

test('security: a save without this origin and X-Write-On is refused and changes nothing', async function () {
  var s = await h.server();
  try {
    var c = (await h.twoPeople(s)).ada;
    var attempts = [{ crossSite: true }, { crossSite: true, headers: { Origin: 'https://evil.example', 'X-Write-On': '1' } }, { crossSite: true, headers: { Origin: h.ORIGIN } }];
    for (var i = 0; i < attempts.length; i += 1) {
      var res = await call(s, 'PUT', '/api/shelves', { base: null, shelves: KEPT }, Object.assign({ cookie: c }, attempts[i]));
      assert.equal(res.status, 403);
    }
    assert.equal((await call(s, 'GET', '/api/shelves', undefined, { cookie: c })).json.head, null);
  } finally { await s.running.close(); }
});

test('an unknown field beside the base and the shelves is refused as bad_shelves, and nothing is kept', async function () {
  var s = await h.server();
  try {
    var c = (await h.twoPeople(s)).bo;
    var bad = await call(s, 'PUT', '/api/shelves', { base: null, shelves: KEPT, notes: 'never kept' }, { cookie: c });
    assert.deepEqual([bad.status, bad.json], [400, { error: 'bad_shelves' }]);
    assert.deepEqual((await call(s, 'GET', '/api/shelves', undefined, { cookie: c })).json.shelves, null);
  } finally { await s.running.close(); }
});
