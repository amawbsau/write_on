'use strict';

// Drafts and their history (docs/adr/0006, decisions 5 and 6), against an in-memory database:
// every save a version, conflicts detected by the version a save was based on, everything kept
// unless the person sets a shorter retention, deletion of a version, a history or a draft, the
// text sealed at rest, and rotation of the key. HTTP and the rule that one person never reaches
// another's drafts are in drafts-routes.test.js.
var test = require('node:test');
var assert = require('node:assert/strict');
var crypto = require('node:crypto');
var openDatabase = require('../lib/db.js').openDatabase;
var encryption = require('../lib/encryption.js');
var createDrafts = require('../lib/drafts.js').createDrafts;

var DAY = 86400000;

function keys(spec) {
  return encryption.parseKeys(spec || 'k1:' + crypto.randomBytes(32).toString('base64'));
}

/** Drafts over a fresh database with two users, on a clock the test moves. */
function setup(spec) {
  var db = openDatabase(':memory:');
  db.createUser({ id: 'ada', name: 'Ada', admin: false, now: 1 });
  db.createUser({ id: 'bo', name: 'Bo', admin: false, now: 1 });
  var time = { now: 10 * DAY };
  var clock = function () { return time.now; };
  var used = keys(spec);
  return { db: db, time: time, keysUsed: used, drafts: createDrafts({ db: db, keys: used, clock: clock }), clock: clock };
}

function rejects(fn, status, code) {
  assert.throws(fn, function (err) {
    assert.equal(err.status, status);
    assert.equal(err.code, code);
    return true;
  });
}

test('a new draft is saved as its first version and read back whole', function () {
  var s = setup();
  var saved = s.drafts.save('ada', { title: 'Essay', text: 'First words.' });
  assert.equal(saved.created, true);
  assert.match(saved.draft.id, /^[A-Za-z0-9_-]{22}$/);
  assert.match(saved.draft.head, /^[A-Za-z0-9_-]{22}$/);
  assert.deepEqual(s.drafts.read('ada', saved.draft.id), {
    id: saved.draft.id, title: 'Essay', text: 'First words.', meta: {}, head: saved.draft.head, createdAt: 10 * DAY, updatedAt: 10 * DAY
  });
});

test('every save is a version; the list shows each draft once, newest first, without its text', function () {
  var s = setup();
  var a = s.drafts.save('ada', { title: 'A', text: 'one' }).draft;
  s.time.now += 1000;
  var b = s.drafts.save('ada', { title: 'B', text: 'bee' }).draft;
  s.time.now += 1000;
  var a2 = s.drafts.save('ada', { id: a.id, base: a.head, title: 'A', text: 'one two' });
  assert.equal(a2.created, false);
  assert.notEqual(a2.draft.head, a.head);
  assert.deepEqual(s.drafts.list('ada').map(function (d) { return [d.id, d.title, d.head]; }), [[a.id, 'A', a2.draft.head], [b.id, 'B', b.head]]);
  assert.equal(s.drafts.list('ada')[0].text, undefined);
  var versions = s.drafts.versions('ada', a.id);
  assert.deepEqual(versions.map(function (v) { return [v.id, v.parent, v.chars]; }), [[a2.draft.head, a.head, 7], [a.head, null, 3]]);
  assert.equal(s.drafts.version('ada', a.id, a.head).text, 'one');
  assert.equal(s.drafts.version('ada', a.id, a2.draft.head).text, 'one two');
  assert.equal(s.drafts.read('ada', a.id).text, 'one two');
});

test('a save from a stale copy is a conflict that names the current version, and changes nothing', function () {
  var s = setup();
  var d = s.drafts.save('ada', { title: 'T', text: 'v1' }).draft;
  var v2 = s.drafts.save('ada', { id: d.id, base: d.head, title: 'T', text: 'v2 from laptop' }).draft;
  var stale = s.drafts.save('ada', { id: d.id, base: d.head, title: 'T', text: 'v2 from phone' });
  assert.equal(stale.conflict, true);
  assert.equal(stale.draft.head, v2.head);
  assert.equal(s.drafts.read('ada', d.id).text, 'v2 from laptop');
  assert.equal(s.drafts.versions('ada', d.id).length, 2);
});

test('saves are checked: text and title are strings, an update names its base', function () {
  var s = setup();
  rejects(function () { s.drafts.save('ada', { text: 5 }); }, 400, 'bad_draft');
  rejects(function () { s.drafts.save('ada', { title: ['x'], text: '' }); }, 400, 'bad_draft');
  rejects(function () { s.drafts.save('ada', { title: 'x'.repeat(1001), text: '' }); }, 400, 'bad_draft');
  var d = s.drafts.save('ada', { text: 'untitled' }).draft;
  assert.equal(s.drafts.read('ada', d.id).title, '');
  rejects(function () { s.drafts.save('ada', { id: d.id, text: 'x' }); }, 400, 'base_required');
});

test('a draft\'s own data (meta) is saved with each version and read back; absent, it is {}', function () {
  var s = setup();
  var meta = { brief: { audience: 'Board' }, clearWriting: true, backedClaims: ['most'], images: { img1: { id: 'img1', dataUri: 'data:image/png;base64,AAAA' } } };
  var d = s.drafts.save('ada', { title: 'T', text: 'one', meta: meta }).draft;
  assert.deepEqual(s.drafts.read('ada', d.id).meta, meta);
  var next = s.drafts.save('ada', { id: d.id, base: d.head, title: 'T', text: 'one two', meta: { clearWriting: false } }).draft;
  assert.deepEqual(s.drafts.read('ada', d.id).meta, { clearWriting: false });
  assert.deepEqual(s.drafts.version('ada', d.id, d.head).meta, meta);
  assert.deepEqual(s.drafts.version('ada', d.id, next.head).meta, { clearWriting: false });
  var plain = s.drafts.save('ada', { id: d.id, base: next.head, title: 'T', text: 'no meta' }).draft;
  assert.deepEqual(s.drafts.read('ada', d.id).meta, {});
  assert.deepEqual(s.drafts.version('ada', d.id, plain.head).meta, {});
  assert.equal(s.drafts.list('ada')[0].meta, undefined);
});

test('a version stored before meta existed reads back with meta {}', function () {
  var s = setup();
  var d = s.drafts.save('ada', { title: 'Old', text: 'stored by W3' }).draft;
  var sealer = encryption.createSealer(s.keysUsed);
  var ctx = 'ada/' + d.id + '/' + d.head;
  var old = sealer.seal(JSON.stringify({ title: 'Old', text: 'stored by W3' }), ctx);
  s.db.prepare('UPDATE versions SET scheme = ?, key_id = ?, body = ? WHERE id = ?').run(old.scheme, old.keyId, old.body, d.head);
  assert.deepEqual(s.drafts.read('ada', d.id), { id: d.id, title: 'Old', text: 'stored by W3', meta: {}, head: d.head, createdAt: 10 * DAY, updatedAt: 10 * DAY });
  assert.deepEqual(s.drafts.version('ada', d.id, d.head).meta, {});
});

test('meta is checked: an object, and within its size; text keeps its own limit', function () {
  var s = setup();
  [null, [], 'brief', 5, true].forEach(function (meta) {
    rejects(function () { s.drafts.save('ada', { text: 'x', meta: meta }); }, 400, 'bad_draft');
  });
  rejects(function () { s.drafts.save('ada', { text: 'x', meta: { images: 'x'.repeat(24 * 1024 * 1024) } }); }, 413, 'too_large');
  rejects(function () { s.drafts.save('ada', { text: 'é'.repeat(4 * 1024 * 1024 + 1) }); }, 413, 'too_large');
  var d = s.drafts.save('ada', { text: 'x', meta: { images: 'x'.repeat(20 * 1024 * 1024) } }).draft;
  assert.equal(s.drafts.read('ada', d.id).meta.images.length, 20 * 1024 * 1024);
  assert.equal(s.drafts.list('ada').length, 1);
});

test('a conflict is unchanged by meta: a stale save changes neither text nor meta', function () {
  var s = setup();
  var d = s.drafts.save('ada', { text: 'v1', meta: { clearWriting: true } }).draft;
  s.drafts.save('ada', { id: d.id, base: d.head, text: 'v2', meta: { clearWriting: false } });
  var stale = s.drafts.save('ada', { id: d.id, base: d.head, text: 'v1', meta: { brief: { audience: 'x' } } });
  assert.equal(stale.conflict, true);
  assert.deepEqual(s.drafts.read('ada', d.id).meta, { clearWriting: false });
});

test('unknown drafts and versions are not found, whatever their ids look like', function () {
  var s = setup();
  var d = s.drafts.save('ada', { text: 'x' }).draft;
  ['nope', '', 7, null, '../' + d.id, d.id + "' OR 1=1 --"].forEach(function (id) {
    rejects(function () { s.drafts.read('ada', id); }, 404, 'not_found');
    rejects(function () { s.drafts.versions('ada', id); }, 404, 'not_found');
    rejects(function () { s.drafts.version('ada', d.id, id); }, 404, 'not_found');
    rejects(function () { s.drafts.save('ada', { id: id, base: d.head, text: 'y' }); }, 404, 'not_found');
  });
});

test('security: one person can never read, list, change or delete another\'s drafts or versions', function () {
  var s = setup();
  var d = s.drafts.save('ada', { title: 'Private', text: 'Ada only' }).draft;
  var other = s.drafts.save('bo', { title: 'Bo', text: 'Bo only' }).draft;
  assert.deepEqual(s.drafts.list('bo').map(function (x) { return x.id; }), [other.id]);
  rejects(function () { s.drafts.read('bo', d.id); }, 404, 'not_found');
  rejects(function () { s.drafts.versions('bo', d.id); }, 404, 'not_found');
  rejects(function () { s.drafts.version('bo', d.id, d.head); }, 404, 'not_found');
  rejects(function () { s.drafts.version('bo', other.id, d.head); }, 404, 'not_found');
  rejects(function () { s.drafts.save('bo', { id: d.id, base: d.head, text: 'taken' }); }, 404, 'not_found');
  rejects(function () { s.drafts.remove('bo', d.id); }, 404, 'not_found');
  rejects(function () { s.drafts.removeVersion('bo', d.id, d.head); }, 404, 'not_found');
  rejects(function () { s.drafts.removeVersion('bo', other.id, d.head); }, 404, 'not_found');
  rejects(function () { s.drafts.clearHistory('bo', d.id); }, 404, 'not_found');
  s.drafts.setRetention('bo', 1);
  s.time.now += 30 * DAY;
  s.drafts.save('bo', { id: other.id, base: other.head, text: 'Bo again' });
  assert.equal(s.drafts.read('ada', d.id).text, 'Ada only');
  assert.equal(s.drafts.versions('ada', d.id).length, 1);
});

test('a version may be deleted, but not the current one; a history may be cleared down to it', function () {
  var s = setup();
  var d = s.drafts.save('ada', { text: 'a' }).draft;
  var v2 = s.drafts.save('ada', { id: d.id, base: d.head, text: 'ab' }).draft;
  var v3 = s.drafts.save('ada', { id: d.id, base: v2.head, text: 'abc' }).draft;
  rejects(function () { s.drafts.removeVersion('ada', d.id, v3.head); }, 409, 'current_version');
  assert.deepEqual(s.drafts.removeVersion('ada', d.id, d.head), { deleted: 1 });
  rejects(function () { s.drafts.removeVersion('ada', d.id, d.head); }, 404, 'not_found');
  assert.deepEqual(s.drafts.versions('ada', d.id).map(function (v) { return v.id; }), [v3.head, v2.head]);
  assert.deepEqual(s.drafts.clearHistory('ada', d.id), { deleted: 1 });
  assert.deepEqual(s.drafts.versions('ada', d.id).map(function (v) { return v.id; }), [v3.head]);
  assert.equal(s.drafts.read('ada', d.id).text, 'abc');
});

test('deleting a draft deletes its versions with it', function () {
  var s = setup();
  var d = s.drafts.save('ada', { text: 'a' }).draft;
  s.drafts.save('ada', { id: d.id, base: d.head, text: 'b' });
  assert.deepEqual(s.drafts.remove('ada', d.id), { deleted: true });
  rejects(function () { s.drafts.read('ada', d.id); }, 404, 'not_found');
  assert.equal(s.db.prepare('SELECT COUNT(*) AS n FROM versions').get().n, 0);
});

test('history: everything is kept by default; a shorter retention prunes older versions, never the current one', function () {
  var s = setup();
  assert.deepEqual(s.drafts.retention('ada'), { retentionDays: null });
  var d = s.drafts.save('ada', { text: 'old' }).draft;
  var quiet = s.drafts.save('ada', { text: 'left alone' }).draft;
  s.time.now += 40 * DAY;
  var v2 = s.drafts.save('ada', { id: d.id, base: d.head, text: 'new' }).draft;
  assert.equal(s.drafts.versions('ada', d.id).length, 2, 'kept: no retention set');
  assert.deepEqual(s.drafts.setRetention('ada', 30), { retentionDays: 30 });
  assert.deepEqual(s.drafts.versions('ada', d.id).map(function (v) { return v.id; }), [v2.head]);
  assert.equal(s.drafts.read('ada', quiet.id).text, 'left alone', 'a current version older than the retention stays');
  s.time.now += 31 * DAY;
  var v3 = s.drafts.save('ada', { id: d.id, base: v2.head, text: 'newer' }).draft;
  assert.deepEqual(s.drafts.versions('ada', d.id).map(function (v) { return v.id; }), [v3.head], 'pruned on save too');
  assert.deepEqual(s.drafts.setRetention('ada', null), { retentionDays: null });
  assert.deepEqual(s.drafts.retention('ada'), { retentionDays: null });
  ['7', 0, -1, 1.5, 36501, true].forEach(function (bad) {
    rejects(function () { s.drafts.setRetention('ada', bad); }, 400, 'bad_retention');
  });
});

test('security: the database holds the text only sealed, bound to its row', function () {
  var s = setup();
  var d = s.drafts.save('ada', { title: 'Secret title', text: 'Secret text' }).draft;
  var row = s.db.prepare('SELECT * FROM versions WHERE id = ?').get(d.head);
  assert.equal(row.scheme, 'aes-256-gcm');
  assert.equal(row.key_id, 'k1');
  assert.equal(Buffer.from(row.body).toString('latin1').indexOf('Secret'), -1);
  var b = s.drafts.save('bo', { text: 'Bo' }).draft;
  s.db.prepare('UPDATE versions SET body = ? WHERE id = ?').run(row.body, b.head);
  assert.throws(function () { s.drafts.read('bo', b.id); }, /could not be opened/, 'a body moved to another row won\'t open');
});

test('key rotation: old versions stay readable under their key; reseal moves them to the new one', function () {
  var oldKey = 'k1:' + crypto.randomBytes(32).toString('base64');
  var s = setup(oldKey);
  var d = s.drafts.save('ada', { text: 'under k1' }).draft;
  var e = s.drafts.save('bo', { text: 'also k1' }).draft;
  var rotated = createDrafts({ db: s.db, keys: keys('k2:' + crypto.randomBytes(32).toString('base64') + ',' + oldKey), clock: s.clock });
  assert.equal(rotated.read('ada', d.id).text, 'under k1');
  var d2 = rotated.save('ada', { id: d.id, base: d.head, text: 'under k2' }).draft;
  var keyOf = function (id) { return s.db.prepare('SELECT key_id FROM versions WHERE id = ?').get(id).key_id; };
  assert.equal(keyOf(d.head), 'k1');
  assert.equal(keyOf(d2.head), 'k2');
  assert.deepEqual(rotated.reseal(1), { resealed: 1, remaining: 1 });
  assert.deepEqual(rotated.reseal(), { resealed: 1, remaining: 0 });
  assert.equal(keyOf(d.head), 'k2');
  assert.equal(keyOf(e.head), 'k2');
  assert.equal(rotated.version('ada', d.id, d.head).text, 'under k1');
  assert.equal(rotated.read('bo', e.id).text, 'also k1');
});

test('a save past what a writer may store is refused whole; deleting makes room, and nothing is deleted for them', function () {
  var s = setup();
  var small = createDrafts({ db: s.db, keys: s.keysUsed, clock: s.clock, storageMax: 5000 });
  var d = small.save('ada', { title: 'Kept', text: 'x'.repeat(2000) }).draft;
  var v2 = small.save('ada', { id: d.id, base: d.head, text: 'y'.repeat(2000) }).draft;
  var used = small.used('ada');
  var picture = 'data:image/png;base64,' + 'A'.repeat(3000);
  rejects(function () { small.save('ada', { id: d.id, base: v2.head, text: 'z', meta: { images: { a: { dataUri: picture } } } }); }, 507, 'storage_full');
  rejects(function () { small.save('ada', { text: 'n'.repeat(2000) }); }, 507, 'storage_full');
  assert.equal(small.used('ada'), used, 'nothing of a refused save stays, its picture included');
  assert.equal(small.read('ada', d.id).text, 'y'.repeat(2000));
  assert.equal(small.versions('ada', d.id).length, 2, 'no history is deleted to make room');
  assert.equal(small.save('ada', { id: d.id, base: d.head, text: 'n'.repeat(3000) }).conflict, true, 'a stale copy still hears of the conflict');
  assert.equal(small.save('bo', { text: 'n'.repeat(2000) }).created, true, 'another writer has room of their own');
  small.clearHistory('ada', d.id);
  assert.equal(small.save('ada', { id: d.id, base: v2.head, text: 'n'.repeat(2000) }).created, false);
});

test('how much a writer stores is answered from an index, without reading what they stored', function () {
  var s = setup();
  var plan = s.db.prepare('EXPLAIN QUERY PLAN SELECT TOTAL(length(body)) FROM versions WHERE user_id = ?').all('ada').map(function (r) { return r.detail; }).join();
  assert.match(plan, /COVERING INDEX versions_size/);
});
