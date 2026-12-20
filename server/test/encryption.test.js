'use strict';

// Encryption at rest (docs/adr/0006, decision 5): AES-256-GCM, each ciphertext naming its
// scheme and key id, keys from the environment. Keys are made here, when the tests run: none is
// kept in a fixture.
var test = require('node:test');
var assert = require('node:assert/strict');
var crypto = require('node:crypto');
var fs = require('node:fs');
var os = require('node:os');
var path = require('node:path');
var encryption = require('../lib/encryption.js');

function newKey() {
  return crypto.randomBytes(32).toString('base64');
}

test('parses "id:key" pairs; the first is the key new text is sealed with', function () {
  var a = newKey();
  var b = newKey();
  var keys = encryption.parseKeys('2026b:' + b + ' , 2026a:' + a);
  assert.equal(keys.current, '2026b');
  assert.deepEqual(Object.keys(keys.byId).sort(), ['2026a', '2026b']);
  assert.equal(keys.byId['2026a'].toString('base64'), a);
});

test('refuses keys that are malformed, short, repeated or missing, never echoing a key', function () {
  var short = crypto.randomBytes(16).toString('base64');
  var cases = [['', /at least one/], ['nokey', /id:key/], ['bad id!:' + newKey(), /key id/], ['a:' + short, /32 bytes/], ['a:' + newKey() + ',a:' + newKey(), /twice/]];
  cases.forEach(function (c) {
    assert.throws(function () { encryption.parseKeys(c[0]); }, function (err) {
      assert.match(err.message, c[1]);
      assert.equal(err.message.indexOf(short), -1);
      return true;
    });
  });
});

test('seals text so that only its own key and context open it', function () {
  var sealer = encryption.createSealer(encryption.parseKeys('k1:' + newKey()));
  var sealed = sealer.seal('The quick brown fox', 'u1/d1/v1');
  assert.equal(sealed.scheme, 'aes-256-gcm');
  assert.equal(sealed.keyId, 'k1');
  assert.ok(Buffer.isBuffer(sealed.body));
  assert.equal(sealed.body.toString('latin1').indexOf('quick'), -1);
  assert.equal(sealer.open(sealed, 'u1/d1/v1'), 'The quick brown fox');
  assert.notDeepEqual(sealer.seal('The quick brown fox', 'u1/d1/v1').body, sealed.body, 'a fresh IV each time');
  assert.throws(function () { sealer.open(sealed, 'u2/d1/v1'); }, /could not be opened/);
  var tampered = Buffer.from(sealed.body);
  tampered[tampered.length - 1] ^= 1;
  assert.throws(function () { sealer.open({ scheme: sealed.scheme, keyId: 'k1', body: tampered }, 'u1/d1/v1'); }, /could not be opened/);
});

test('opens text sealed under an older key, and refuses unknown keys and schemes', function () {
  var oldKey = newKey();
  var before = encryption.createSealer(encryption.parseKeys('old:' + oldKey));
  var sealed = before.seal('kept', 'ctx');
  var after = encryption.createSealer(encryption.parseKeys('new:' + newKey() + ',old:' + oldKey));
  assert.equal(after.open(sealed, 'ctx'), 'kept');
  assert.equal(after.seal('x', 'ctx').keyId, 'new');
  assert.equal(after.current, 'new');
  var without = encryption.createSealer(encryption.parseKeys('new:' + newKey()));
  assert.throws(function () { without.open(sealed, 'ctx'); }, /needs key "old", which is not configured/);
  assert.throws(function () { after.open({ scheme: 'device-e2e', keyId: 'old', body: sealed.body }, 'ctx'); }, /scheme "device-e2e"/);
});

test('local keys: made once in the data directory, private, and read back after', function () {
  var dir = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'write-on-keys-')), 'data');
  var first = encryption.localKeys(dir);
  var file = path.join(dir, encryption.LOCAL_KEYS_FILE);
  assert.equal((fs.statSync(file).mode & 0o777).toString(8), '600');
  var again = encryption.localKeys(dir);
  assert.equal(again.current, first.current);
  assert.deepEqual(again.byId[again.current], first.byId[first.current]);
});

test('local keys for another use live in a file of their own, with an id of their own', function () {
  var dir = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'write-on-keys-')), 'data');
  var drafts = encryption.localKeys(dir);
  var ai = encryption.localKeys(dir, encryption.LOCAL_AI_KEYS_FILE, 'local-ai');
  assert.equal(ai.current, 'local-ai');
  assert.equal((fs.statSync(path.join(dir, encryption.LOCAL_AI_KEYS_FILE)).mode & 0o777).toString(8), '600');
  assert.notDeepEqual(ai.byId[ai.current], drafts.byId[drafts.current]);
  assert.equal(encryption.localKeys(dir, encryption.LOCAL_AI_KEYS_FILE, 'local-ai').byId['local-ai'].equals(ai.byId['local-ai']), true);
});

test('aiKeysFor: the configured AI keys, or locally their own beside the database', function () {
  var dir = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'write-on-keys-')), 'data');
  var configured = encryption.parseKeys('a1:' + newKey(), 'WRITE_ON_AI_KEYS');
  assert.equal(encryption.aiKeysFor({ aiKeys: configured, dataDir: dir }), configured);
  assert.equal(encryption.aiKeysFor({ aiKeys: null, dataDir: dir }).current, 'local-ai');
});

// A sealed per-person table (ADR 0006 §7): a record sealed under the rotating key, bound to a
// context. Declared once; open, seal and reseal come with it.
var openDatabase = require('../lib/db.js').openDatabase;

function rotatedDb() {
  var db = openDatabase(':memory:');
  db.createUser({ id: 'ada', name: 'Ada', admin: false, now: 1 });
  return db;
}

function sealedLogs(db, keys) {
  return encryption.sealedTable({
    db: db, sealer: encryption.createSealer(keys), table: 'writing_logs', keyColumns: ['user_id', 'device'],
    context: function (row) { return 'writing-log/' + row.user_id + '/' + row.device + '/' + row.updated_at; }
  });
}

test('a sealed table opens what it sealed, and reseals under the current key a batch at a time', function () {
  var db = rotatedDb();
  var oldKeys = encryption.parseKeys('k1:' + newKey());
  var old = sealedLogs(db, oldKeys);
  ['a', 'b'].forEach(function (device) {
    var row = { user_id: 'ada', device: device, updated_at: 5 };
    var sealed = old.seal('{"' + device + '":1}', row);
    db.prepare('INSERT INTO writing_logs (user_id, device, updated_at, scheme, key_id, body) VALUES (?, ?, ?, ?, ?, ?)')
      .run('ada', device, 5, sealed.scheme, sealed.keyId, sealed.body);
  });
  var rotated = sealedLogs(db, encryption.parseKeys('k2:' + newKey() + ',k1:' + oldKeys.byId.k1.toString('base64')));
  assert.deepEqual(rotated.reseal(1), { resealed: 1, remaining: 1 });
  assert.deepEqual(rotated.reseal(), { resealed: 1, remaining: 0 });
  assert.deepEqual(rotated.reseal(), { resealed: 0, remaining: 0 });
  var row = db.prepare("SELECT * FROM writing_logs WHERE device = 'b'").get();
  assert.equal(row.key_id, 'k2');
  assert.equal(rotated.open(row), '{"b":1}');
});

test('a sealed table never opens a record under another person\'s or version\'s context', function () {
  var db = rotatedDb();
  var table = sealedLogs(db, encryption.parseKeys('k1:' + newKey()));
  var sealed = table.seal('x', { user_id: 'ada', device: 'a', updated_at: 5 });
  var row = { user_id: 'bo', device: 'a', updated_at: 5, scheme: sealed.scheme, key_id: sealed.keyId, body: sealed.body };
  assert.throws(function () { table.open(row); }, /could not be opened/);
});

test('the stores keep their context strings byte for byte: records sealed with the old strings open with the new code', function () {
  var db = rotatedDb();
  var keys = encryption.parseKeys('k1:' + newKey());
  var sealer = encryption.createSealer(keys);
  function put(sql, args, text, context) {
    var sealed = sealer.seal(text, context);
    db.prepare(sql).run.apply(db.prepare(sql), args.concat([sealed.scheme, sealed.keyId, sealed.body]));
  }
  put('INSERT INTO goals (user_id, updated_at, scheme, key_id, body) VALUES (?, ?, ?, ?, ?)', ['ada', 7], '{"dailyGoal":5}', 'goals/ada/7');
  put('INSERT INTO shelves (user_id, head, updated_at, scheme, key_id, body) VALUES (?, ?, ?, ?, ?, ?)', ['ada', 'h1', 7], '{"proofShelf":[]}', 'shelves/ada/h1');
  put('INSERT INTO writing_logs (user_id, device, updated_at, scheme, key_id, body) VALUES (?, ?, ?, ?, ?, ?)', ['ada', 'dev', 7], '{"days":{}}', 'writing-log/ada/dev/7');
  put('INSERT INTO ai_keys (user_id, provider, saved_at, scheme, key_id, body) VALUES (?, ?, ?, ?, ?, ?)', ['ada', 'openai', 7], 'sk-test-12345678', 'ai-key/ada/openai');
  assert.deepEqual(require('../lib/goals.js').createGoals({ db: db, keys: keys }).read('ada'), { goals: { dailyGoal: 5 }, updatedAt: 7 });
  assert.equal(require('../lib/shelves.js').createShelves({ db: db, keys: keys }).read('ada').head, 'h1');
  assert.equal(require('../lib/writing-logs.js').createWritingLogs({ db: db, keys: keys }).read('ada').devices[0].device, 'dev');
  assert.equal(require('../lib/ai-keys.js').createAiKeys({ db: db, keys: keys }).key('ada', 'openai'), 'sk-test-12345678');
});
