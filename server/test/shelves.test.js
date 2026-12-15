'use strict';

// The author's shelves on the server (issue #42, CM12; docs/adr/0014): the proof shelf, customer
// words and swipe file kept per person as one record, sealed at rest under the drafts keys, saved
// on the version it was based on (a stale save is a conflict and changes nothing), checked for
// shape and size, and resealed after a key rotation. HTTP and the rule that one person never
// reaches another's shelves are in shelves-routes.test.js.
var test = require('node:test');
var assert = require('node:assert/strict');
var crypto = require('node:crypto');
var openDatabase = require('../lib/db.js').openDatabase;
var encryption = require('../lib/encryption.js');
var createShelves = require('../lib/shelves.js').createShelves;

function newKey(id) {
  return id + ':' + crypto.randomBytes(32).toString('base64');
}

function setup(spec) {
  var db = openDatabase(':memory:');
  db.createUser({ id: 'ada', name: 'Ada', admin: false, now: 1 });
  db.createUser({ id: 'bo', name: 'Bo', admin: false, now: 1 });
  var time = { now: 1000 };
  var keys = encryption.parseKeys(spec || newKey('k1'));
  return { db: db, time: time, shelves: createShelves({ db: db, keys: keys, clock: function () { return time.now; } }) };
}

var KEPT = {
  proofShelf: [{ kind: 'result', text: 'Measured 0.4 ACH at n50', source: 'Test report' }],
  customerWords: ['cold in the back bedroom'],
  swipeFile: [{ text: 'Think small.', note: 'Bernbach' }]
};

function rejects(fn, status, code) {
  assert.throws(fn, function (err) {
    assert.equal(err.status, status);
    assert.equal(err.code, code);
    return true;
  });
}

test('with nothing saved, a person\'s shelves read as none, with no version', function () {
  var s = setup();
  assert.deepEqual(s.shelves.read('ada'), { shelves: null, head: null, updatedAt: null });
});

test('the first save needs a base of null; the shelves read back whole, missing lists as empty', function () {
  var s = setup();
  var saved = s.shelves.save('ada', { base: null, shelves: { customerWords: ['warm feet'] } });
  assert.equal(saved.conflict, false);
  assert.equal(typeof saved.head, 'string');
  assert.equal(saved.updatedAt, 1000);
  assert.deepEqual(s.shelves.read('ada'), { shelves: { proofShelf: [], customerWords: ['warm feet'], swipeFile: [] }, head: saved.head, updatedAt: 1000 });
  assert.deepEqual(s.shelves.read('bo').shelves, null, 'one person\'s shelves are theirs alone');
});

test('a save on the current version replaces the shelves; one on any other changes nothing and says what is current', function () {
  var s = setup();
  assert.deepEqual(s.shelves.save('ada', { base: 'gone', shelves: KEPT }), { conflict: true, head: null, updatedAt: null }, 'based on a version that isn\'t there');
  var first = s.shelves.save('ada', { base: null, shelves: KEPT });
  s.time.now = 2000;
  var second = s.shelves.save('ada', { base: first.head, shelves: { customerWords: [] } });
  assert.notEqual(second.head, first.head);
  assert.deepEqual(s.shelves.read('ada').shelves.customerWords, []);
  var stale = s.shelves.save('ada', { base: first.head, shelves: KEPT });
  assert.deepEqual(stale, { conflict: true, head: second.head, updatedAt: 2000 });
  var fresh = s.shelves.save('ada', { base: null, shelves: KEPT });
  assert.equal(fresh.conflict, true, 'a first save when there already is one is stale too');
  assert.deepEqual(s.shelves.read('ada').shelves.customerWords, []);
});

test('only the three shelves, as lists of text or flat records of text, within their limits', function () {
  var s = setup();
  var bad = [
    undefined, null, [], 'shelves', { notes: [] }, { proofShelf: 'x' }, { customerWords: [1] },
    { swipeFile: [{ text: { nested: true } }] }, { swipeFile: [{ text: 'x', pasted: 'notes' }] }, { customerWords: [null] },
    { customerWords: new Array(101).fill('a') }, { customerWords: ['x'.repeat(1001)] }, { proofShelf: [{ text: 'x'.repeat(1001) }] }
  ];
  bad.forEach(function (shelves) {
    rejects(function () { s.shelves.save('ada', { base: null, shelves: shelves }); }, 400, 'bad_shelves');
  });
  rejects(function () { s.shelves.save('ada', { shelves: KEPT }); }, 400, 'base_required');
  rejects(function () { s.shelves.save('ada', { base: 7, shelves: KEPT }); }, 400, 'base_required');
  var euros = '€'.repeat(1000);
  var wide = { proofShelf: new Array(100).fill({ kind: euros, text: euros, source: euros, note: euros }) };
  rejects(function () { s.shelves.save('ada', { base: null, shelves: wide }); }, 413, 'too_large');
  assert.equal(s.shelves.read('ada').head, null, 'nothing was saved');
});

test('the shelves are sealed at rest, bound to their owner, and deleted with them', function () {
  var s = setup();
  s.shelves.save('ada', { base: null, shelves: KEPT });
  var row = s.db.prepare('SELECT * FROM shelves').get();
  assert.equal(Buffer.from(row.body).toString('utf8').indexOf('back bedroom'), -1, 'no plain text in the database');
  assert.equal(row.key_id, 'k1');
  s.db.prepare("UPDATE shelves SET user_id = 'bo'").run();
  assert.throws(function () { s.shelves.read('bo'); }, 'moved to another person, it won\'t open');
  s.db.prepare("UPDATE shelves SET user_id = 'ada'").run();
  s.db.prepare("DELETE FROM users WHERE id = 'ada'").run();
  assert.equal(s.db.prepare('SELECT COUNT(*) AS n FROM shelves').get().n, 0);
});

test('after a key rotation the shelves are resealed under the new key, a batch at a time', function () {
  var oldKey = newKey('k1');
  var s = setup(oldKey);
  s.shelves.save('ada', { base: null, shelves: KEPT });
  s.shelves.save('bo', { base: null, shelves: { customerWords: ['draughty'] } });
  var keys = encryption.parseKeys(newKey('k2') + ',' + oldKey);
  var rotated = createShelves({ db: s.db, keys: keys });
  assert.deepEqual(rotated.reseal(1), { resealed: 1, remaining: 1 });
  assert.deepEqual(rotated.reseal(), { resealed: 1, remaining: 0 });
  assert.deepEqual(s.db.prepare('SELECT DISTINCT key_id FROM shelves').all().map(function (r) { return r.key_id; }), ['k2']);
  assert.deepEqual(rotated.read('ada').shelves, KEPT);
});

// The problem log and positioning card (issue #147, TS3; docs/adr/0021) ride in the same record.
var PROBLEMS = [{ text: 'Overheating in the loft room', who: 'self-builders', heard: 7, pain: 'costly', now: 'a fan', fit: 'fits' }];
var CARD = [{ kind: 'who', text: 'self-builders' }, { kind: 'avoid', text: 'eco' }];

test('the problem log and positioning card are kept with the shelves, sealed, and read back whole', function () {
  var s = setup();
  var saved = s.shelves.save('ada', { base: null, shelves: Object.assign({ problemLog: PROBLEMS, positioning: CARD }, KEPT) });
  assert.deepEqual(s.shelves.read('ada').shelves, Object.assign({}, KEPT, { problemLog: PROBLEMS, positioning: CARD }));
  var row = s.db.prepare('SELECT * FROM shelves').get();
  assert.equal(Buffer.from(row.body).toString('utf8').indexOf('loft room'), -1, 'no plain text in the database');
  assert.equal(saved.conflict, false);
});

test('a save from an older page, which knows only the three shelves, keeps the problem log and card as they were', function () {
  var s = setup();
  var first = s.shelves.save('ada', { base: null, shelves: Object.assign({ problemLog: PROBLEMS, positioning: CARD }, KEPT) });
  var older = s.shelves.save('ada', { base: first.head, shelves: { proofShelf: [], customerWords: ['new'], swipeFile: [] } });
  var read = s.shelves.read('ada').shelves;
  assert.deepEqual(read.customerWords, ['new']);
  assert.deepEqual(read.problemLog, PROBLEMS);
  assert.deepEqual(read.positioning, CARD);
  s.shelves.save('ada', { base: older.head, shelves: { problemLog: [], positioning: [] } });
  assert.deepEqual(s.shelves.read('ada').shelves.problemLog, [], 'a page that sends them empty empties them');
  var bo = s.shelves.save('bo', { base: null, shelves: KEPT });
  assert.equal(bo.conflict, false);
  assert.deepEqual(s.shelves.read('bo').shelves, KEPT, 'never saved, never added');
});

test('a problem holds only its own fields, how often heard a whole number; the card only kinds and text', function () {
  var s = setup();
  var bad = [
    { problemLog: [{ text: 'x', heard: 1.5 }] }, { problemLog: [{ text: 'x', heard: -1 }] }, { problemLog: [{ text: 'x', heard: 1e7 }] },
    { problemLog: [{ text: 'x', notes: 'pasted' }] }, { problemLog: ['loose'] }, { problemLog: new Array(101).fill({ text: 'x' }) },
    { positioning: [{ kind: 'who', text: 'x', source: 'y' }] }, { positioning: [{ kind: 'who', text: 3 }] }, { positioning: 'card' },
    { customerWords: [{ text: 'x', heard: 2 }] }, { proofShelf: [{ text: 'x', heard: 2 }] }
  ];
  bad.forEach(function (shelves) {
    rejects(function () { s.shelves.save('ada', { base: null, shelves: shelves }); }, 400, 'bad_shelves');
  });
  assert.equal(s.shelves.read('ada').head, null, 'nothing was saved');
});

// The card read through the laws (issue #166, ML2; docs/adr/0027): more kinds of { kind, text }, and
// the reader's ladders, { kind: 'ladder', text, rungs (the rivals' names, a line each), you (a rung) }.
test('the card\'s laws\' fields and ladders are kept with it; a ladder\'s rung is a whole number, its names a line of text', function () {
  var s = setup();
  var card = CARD.concat([
    { kind: 'word', text: 'measured' }, { kind: 'rivalWord', text: 'certified' },
    { kind: 'ladder', text: 'Passivhaus consultants, Wales', rungs: 'Hafod\nTyddyn', you: 2 }
  ]);
  s.shelves.save('ada', { base: null, shelves: Object.assign({ positioning: card }, KEPT) });
  assert.deepEqual(s.shelves.read('ada').shelves.positioning, card);
  [
    { positioning: [{ kind: 'ladder', text: 'f', rungs: 'a', you: 1.5 }] },
    { positioning: [{ kind: 'ladder', text: 'f', rungs: 'a', you: '1' }] },
    { positioning: [{ kind: 'ladder', text: 'f', rungs: ['a'], you: 0 }] },
    { problemLog: [{ text: 'x', you: 1 }] }
  ].forEach(function (shelves) {
    rejects(function () { s.shelves.save('bo', { base: null, shelves: shelves }); }, 400, 'bad_shelves');
  });
});

// A law a week (issue #166, ML1; docs/adr/0026): its start date and notes ride in the same record.
var LAW_WEEK = [{ kind: 'start', text: '2026-12-14' }, { kind: 'note', law: 'focus', text: 'Measured.' }];

test('a law a week is kept with the shelves, sealed, and kept as it was when a save from an older page leaves it out', function () {
  var s = setup();
  var first = s.shelves.save('ada', { base: null, shelves: Object.assign({ lawWeek: LAW_WEEK }, KEPT) });
  assert.deepEqual(s.shelves.read('ada').shelves.lawWeek, LAW_WEEK);
  var row = s.db.prepare('SELECT * FROM shelves').get();
  assert.equal(Buffer.from(row.body).toString('utf8').indexOf('Measured'), -1, 'no plain text in the database');
  var older = s.shelves.save('ada', { base: first.head, shelves: Object.assign({ problemLog: PROBLEMS }, KEPT) });
  assert.deepEqual(s.shelves.read('ada').shelves.lawWeek, LAW_WEEK, 'a page from before ML1 keeps it');
  s.shelves.save('ada', { base: older.head, shelves: { lawWeek: [] } });
  assert.deepEqual(s.shelves.read('ada').shelves.lawWeek, [], 'a page that sends it empty empties it');
});

test('a law a week holds only its kinds, laws and lines of text', function () {
  var s = setup();
  [
    { lawWeek: [{ kind: 'start', text: '2026-12-14', who: 'x' }] }, { lawWeek: [{ kind: 'note', law: 'focus', text: 3 }] },
    { lawWeek: ['loose'] }, { lawWeek: 'week' }, { lawWeek: [{ kind: 'note', law: 'focus', text: 'x'.repeat(1001) }] }
  ].forEach(function (shelves) {
    rejects(function () { s.shelves.save('ada', { base: null, shelves: shelves }); }, 400, 'bad_shelves');
  });
  assert.equal(s.shelves.read('ada').head, null, 'nothing was saved');
});
