'use strict';

// Encrypted backups of the database (server/lib/backup.js; docs/adr/0006, decision 5). A backup
// is sealed under WRITE_ON_BACKUP_KEYS, a key of its own, never one of the drafts keys, so a
// leaked backup and a leaked drafts key are each not enough alone. Keys are made when the test
// runs.
var test = require('node:test');
var assert = require('node:assert/strict');
var fs = require('node:fs');
var os = require('node:os');
var path = require('node:path');
var DatabaseSync = require('node:sqlite').DatabaseSync;
var backup = require('../lib/backup.js');
var db = require('../lib/db.js');
var parseKeys = require('../lib/encryption.js').parseKeys;
var newKey = require('./helpers/server.js').newKey;

function tempDir() {
  return fs.mkdtempSync(path.join(os.tmpdir(), 'write-on-backup-'));
}

function config(dir) {
  return { dataDir: dir, draftKeys: parseKeys(newKey('d1')) };
}

/** A database in `dir` with one user, named so the test can look for the name in the backup. */
function seed(dir, name) {
  var store = db.openDatabase(path.join(dir, 'write_on.sqlite'));
  store.createUser({ id: 'u1', name: name, admin: true, now: Date.now() });
  store.close();
}

test('backup keys are required, checked, and never one of the drafts keys', function () {
  var drafts = parseKeys(newKey('d1'));
  assert.throws(function () { backup.backupKeys(undefined, drafts); }, /WRITE_ON_BACKUP_KEYS must be set to make or restore a backup/);
  assert.throws(function () { backup.backupKeys('b1:short', drafts); }, /WRITE_ON_BACKUP_KEYS key "b1" must be 32 bytes/);
  var same = 'b1:' + drafts.byId.d1.toString('base64');
  assert.throws(function () { backup.backupKeys(same, drafts); }, /WRITE_ON_BACKUP_KEYS key "b1" is also a drafts key: give backups a key of their own/);
  var ok = backup.backupKeys(newKey('b2') + ',' + newKey('b1'), drafts);
  assert.equal(ok.current, 'b2');
  assert.equal(backup.backupKeys(newKey('b3'), null).current, 'b3', 'locally, without drafts keys, nothing to compare');
});

test('backup keys are never one of the AI keys either', function () {
  var drafts = parseKeys(newKey('d1'));
  var ai = parseKeys(newKey('a1'), 'WRITE_ON_AI_KEYS');
  var same = 'b1:' + ai.byId.a1.toString('base64');
  assert.throws(function () { backup.backupKeys(same, drafts, ai); }, /WRITE_ON_BACKUP_KEYS key "b1" is also an AI keys key: give backups a key of their own/);
  assert.equal(backup.backupKeys(newKey('b2'), drafts, ai).current, 'b2');
  assert.equal(backup.backupKeys(newKey('b2'), drafts, null).current, 'b2');
});

test('a sealed backup opens with its key, and with a list that still holds it', function () {
  var keys = parseKeys(newKey('b1'));
  var later = parseKeys(newKey('b2') + ',b1:' + keys.byId.b1.toString('base64'));
  var plain = Buffer.from('SQLite format 3\u0000 and the rest');
  var sealed = backup.seal(plain, keys);
  assert.equal(sealed.subarray(0, backup.MAGIC.length).toString(), backup.MAGIC.toString());
  assert.equal(sealed.indexOf(plain), -1);
  assert.deepEqual(backup.open(sealed, keys), plain);
  assert.deepEqual(backup.open(sealed, later), plain, 'after a rotation, old backups still open');
});

test('a backup refuses to open with another key, damaged, or when it is not a backup', function () {
  var keys = parseKeys(newKey('b1'));
  var sealed = backup.seal(Buffer.from('data'), keys);
  assert.throws(function () { backup.open(sealed, parseKeys(newKey('b1'))); }, /could not be opened \(wrong key or damaged\)/);
  assert.throws(function () { backup.open(sealed, parseKeys(newKey('b9'))); }, /needs backup key "b1", which is not in WRITE_ON_BACKUP_KEYS/);
  var damaged = Buffer.from(sealed);
  damaged[damaged.length - 1] ^= 1;
  assert.throws(function () { backup.open(damaged, keys); }, /could not be opened/);
  assert.throws(function () { backup.open(Buffer.from('SQLite format 3'), keys); }, /not a Write_On backup/);
  var renamed = Buffer.from(sealed);
  renamed[backup.MAGIC.length + 1] = 'x'.charCodeAt(0);
  assert.throws(function () { backup.open(renamed, parseKeys('x1:' + keys.byId.b1.toString('base64'))); }, /could not be opened/, 'the key id is bound in');
  assert.throws(function () { backup.open(sealed.subarray(0, backup.MAGIC.length + 5), keys); }, /not a Write_On backup/, 'cut short');
});

test('make writes a sealed snapshot, mode 600, named by time, and holds no plain row', function () {
  var dir = tempDir();
  var out = tempDir();
  var name = 'Marmalade-' + Date.now();
  seed(dir, name);
  var keys = parseKeys(newKey('b1'));
  var made = backup.make({ config: config(dir), keys: keys, dir: out, now: new Date('2026-12-12T03:04:05.678Z') });
  assert.equal(made.file, path.join(out, 'write_on-20261212T030405Z.wob'));
  assert.equal(fs.statSync(made.file).mode & 0o777, 0o600);
  var bytes = fs.readFileSync(made.file);
  assert.equal(bytes.indexOf(name), -1);
  assert.equal(bytes.indexOf('SQLite format'), -1);
  assert.deepEqual(fs.readdirSync(out), ['write_on-20261212T030405Z.wob'], 'no plain copy left behind');
  assert.deepEqual(fs.readdirSync(dir).filter(function (n) { return /snapshot/.test(n); }), []);
  assert.match(backup.open(bytes, keys).subarray(0, 15).toString(), /^SQLite format 3/);
});

test('make refuses when there is no database to back up', function () {
  assert.throws(function () {
    backup.make({ config: config(tempDir()), keys: parseKeys(newKey('b1')), dir: tempDir(), now: new Date() });
  }, /No database to back up at .*write_on\.sqlite/);
});

test('prune keeps the newest backups and leaves other files alone', function () {
  var out = tempDir();
  ['write_on-20261201T000000Z.wob', 'write_on-20261203T000000Z.wob', 'write_on-20261202T000000Z.wob', 'notes.txt'].forEach(function (n) {
    fs.writeFileSync(path.join(out, n), 'x');
  });
  assert.deepEqual(backup.prune(out, 2), ['write_on-20261201T000000Z.wob']);
  assert.deepEqual(fs.readdirSync(out).sort(), ['notes.txt', 'write_on-20261202T000000Z.wob', 'write_on-20261203T000000Z.wob']);
  assert.deepEqual(backup.prune(out, 0), [], '0 keeps everything');
});

test('restore puts a backup in an empty data directory, checked', function () {
  var dir = tempDir();
  var out = tempDir();
  seed(dir, 'Ada');
  var keys = parseKeys(newKey('b1'));
  var made = backup.make({ config: config(dir), keys: keys, dir: out, now: new Date() });
  var fresh = path.join(tempDir(), 'data');
  var done = backup.restore({ config: config(fresh), keys: keys, file: made.file, now: new Date() });
  assert.equal(done.file, path.join(fresh, 'write_on.sqlite'));
  assert.equal(done.replaced, null);
  var store = db.openDatabase(done.file);
  assert.equal(store.user('u1').name, 'Ada');
  store.close();
  assert.deepEqual(fs.readdirSync(fresh).filter(function (n) { return /restoring/.test(n); }), []);
});

test('restore refuses to overwrite a database unless told to, and then keeps the old one aside', function () {
  var dir = tempDir();
  var out = tempDir();
  seed(dir, 'Before');
  var keys = parseKeys(newKey('b1'));
  var made = backup.make({ config: config(dir), keys: keys, dir: out, now: new Date() });
  var store = db.openDatabase(path.join(dir, 'write_on.sqlite'));
  store.createUser({ id: 'u2', name: 'After', admin: false, now: Date.now() });
  store.close();
  assert.throws(function () {
    backup.restore({ config: config(dir), keys: keys, file: made.file, now: new Date() });
  }, /already has a database: stop the server, then restore with --replace/);
  var done = backup.restore({ config: config(dir), keys: keys, file: made.file, replace: true, now: new Date('2026-12-12T03:04:05Z') });
  assert.equal(done.replaced, path.join(dir, 'write_on.sqlite.replaced-20261212T030405Z'));
  var restored = db.openDatabase(done.file);
  assert.equal(restored.user('u2'), null);
  assert.equal(restored.user('u1').name, 'Before');
  restored.close();
  var kept = db.openDatabase(done.replaced);
  assert.equal(kept.user('u2').name, 'After');
  kept.close();
});

test('restore refuses a backup that is not a sound database, or one from a newer server', function () {
  var keys = parseKeys(newKey('b1'));
  var out = tempDir();
  var junk = path.join(out, 'junk.wob');
  fs.writeFileSync(junk, backup.seal(Buffer.alloc(4096, 7), keys));
  var dir = tempDir();
  assert.throws(function () { backup.restore({ config: config(dir), keys: keys, file: junk, now: new Date() }); }, /not a sound database/);
  var newer = path.join(tempDir(), 'newer.sqlite');
  var raw = new DatabaseSync(newer);
  raw.exec('PRAGMA user_version = ' + (db.MIGRATIONS.length + 1));
  raw.close();
  var newerFile = path.join(out, 'newer.wob');
  fs.writeFileSync(newerFile, backup.seal(fs.readFileSync(newer), keys));
  assert.throws(function () { backup.restore({ config: config(dir), keys: keys, file: newerFile, now: new Date() }); }, /made by a newer server \(schema \d+, this one knows \d+\): upgrade first/);
  assert.deepEqual(fs.readdirSync(dir), [], 'nothing left behind');
});
