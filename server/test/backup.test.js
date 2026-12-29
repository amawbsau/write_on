'use strict';

// Encrypted backups of the database (server/lib/backup.js; docs/adr/0006, decision 5). A backup
// is sealed under WRITE_ON_BACKUP_KEYS, a key of its own, never one of the drafts keys, so a
// leaked backup and a leaked drafts key are each not enough alone. Keys are made when the test
// runs.
var test = require('node:test');
var assert = require('node:assert/strict');
var childProcess = require('node:child_process');
var crypto = require('node:crypto');
var fs = require('node:fs');
var os = require('node:os');
var path = require('node:path');
var DatabaseSync = require('node:sqlite').DatabaseSync;
var backup = require('../lib/backup.js');
var db = require('../lib/db.js');
var parseKeys = require('../lib/encryption.js').parseKeys;
var newKey = require('./helpers/server.js').newKey;
var sealOld = require('./helpers/old-backup.js').sealOld;

var CHUNK = backup.CHUNK;
var SEALED_CHUNK = CHUNK + 16;

function tempDir() {
  return fs.mkdtempSync(path.join(os.tmpdir(), 'write-on-backup-'));
}

function config(dir) {
  return { dataDir: dir, draftKeys: parseKeys(newKey('d1')) };
}

/** `plain` sealed as a backup's bytes. */
function seal(plain, keys) {
  var dir = tempDir();
  fs.writeFileSync(path.join(dir, 'plain'), plain);
  backup.seal(path.join(dir, 'plain'), path.join(dir, 'sealed'), keys);
  return fs.readFileSync(path.join(dir, 'sealed'));
}

/** The plain bytes of a backup's. */
function open(sealed, keys) {
  var dir = tempDir();
  fs.writeFileSync(path.join(dir, 'sealed'), sealed);
  backup.open(path.join(dir, 'sealed'), path.join(dir, 'plain'), keys);
  return fs.readFileSync(path.join(dir, 'plain'));
}

/** Where a backup sealed under a two-letter key id holds its first piece. */
var FIRST = backup.MAGIC.length + 1 + 2 + 32;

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

test('a sealed backup opens with its key, and with a list that still holds it, whatever its size', function () {
  var keys = parseKeys(newKey('b1'));
  var later = parseKeys(newKey('b2') + ',b1:' + keys.byId.b1.toString('base64'));
  [0, 1, CHUNK - 1, CHUNK, CHUNK + 1, 2 * CHUNK, 2 * CHUNK + 5].forEach(function (size) {
    var plain = crypto.randomBytes(size);
    var sealed = seal(plain, keys);
    assert.equal(sealed.subarray(0, FIRST - 32).toString(), 'WRITE_ON_BACKUP 2\n\u0002b1');
    assert.equal(sealed.length, FIRST + size + 16 * Math.max(1, Math.ceil(size / CHUNK)));
    if (size > 16) assert.equal(sealed.indexOf(plain.subarray(0, 16)), -1);
    assert.ok(open(sealed, keys).equals(plain), size + ' bytes come back');
    assert.ok(open(sealed, later).equals(plain), 'after a rotation, old backups still open');
  });
});

test('a backup made before December 2026 still opens, and is refused damaged or under another key', function () {
  var keys = parseKeys(newKey('b1'));
  var plain = crypto.randomBytes(2 * CHUNK + 5);
  var sealed = sealOld(plain, keys);
  assert.ok(open(sealed, keys).equals(plain));
  assert.ok(open(sealOld(Buffer.alloc(0), keys), keys).equals(Buffer.alloc(0)));
  assert.throws(function () { open(sealed, parseKeys(newKey('b1'))); }, /could not be opened \(wrong key or damaged\)/);
  assert.throws(function () { open(sealed.subarray(0, sealed.length - 1), keys); }, /could not be opened/, 'cut short');
  assert.throws(function () { open(sealed.subarray(0, 40), keys); }, /not a drafti.ng backup|could not be opened/, 'cut in its header');
  sealed[sealed.length - 1] ^= 1;
  assert.throws(function () { open(sealed, keys); }, /could not be opened/, 'changed');
});

test('a backup refuses to open with another key, damaged, or when it is not a backup', function () {
  var keys = parseKeys(newKey('b1'));
  var sealed = seal(Buffer.from('data'), keys);
  assert.throws(function () { open(sealed, parseKeys(newKey('b1'))); }, /could not be opened \(wrong key or damaged\)/);
  assert.throws(function () { open(sealed, parseKeys(newKey('b9'))); }, /needs backup key "b1", which is not in WRITE_ON_BACKUP_KEYS/);
  assert.throws(function () { open(Buffer.from('SQLite format 3'), keys); }, /not a drafti.ng backup/);
  assert.throws(function () { open(Buffer.alloc(0), keys); }, /not a drafti.ng backup/);
  var renamed = Buffer.from(sealed);
  renamed[backup.MAGIC.length + 1] = 'x'.charCodeAt(0);
  assert.throws(function () { open(renamed, parseKeys('x1:' + keys.byId.b1.toString('base64'))); }, /could not be opened/, 'the key id is bound in');
  assert.throws(function () { open(sealed.subarray(0, backup.MAGIC.length + 2), keys); }, /not a drafti.ng backup/, 'cut inside its key id');
});

test('a backup cut short, changed, added to or out of order is refused', function () {
  var keys = parseKeys(newKey('b1'));
  var sealed = seal(crypto.randomBytes(3 * CHUNK), keys);
  var piece = function (i) { return sealed.subarray(FIRST + i * SEALED_CHUNK, FIRST + (i + 1) * SEALED_CHUNK); };
  var head = sealed.subarray(0, FIRST);
  assert.ok(open(Buffer.concat([head, piece(0), piece(1), piece(2)]), keys).length === 3 * CHUNK, 'the pieces are cut where they meet');
  var refused = {
    'cut inside its salt': [sealed.subarray(0, FIRST - 5)],
    'no pieces': [head],
    'cut where two pieces meet': [head, piece(0), piece(1)],
    'cut inside a piece': [head, piece(0), piece(1), piece(2).subarray(0, 100)],
    'cut inside a tag': [head, piece(0), piece(1), piece(2).subarray(0, 10)],
    'its first piece missing': [head, piece(1), piece(2)],
    'two pieces swapped': [head, piece(1), piece(0), piece(2)],
    'a piece repeated': [head, piece(0), piece(0), piece(1), piece(2)],
    'something after its end': [head, piece(0), piece(1), piece(2), Buffer.from('more')],
    'a piece of another backup under the same key': [head, piece(0), seal(crypto.randomBytes(3 * CHUNK), keys).subarray(FIRST + SEALED_CHUNK, FIRST + 2 * SEALED_CHUNK), piece(2)]
  };
  Object.keys(refused).forEach(function (what) {
    assert.throws(function () { open(Buffer.concat(refused[what]), keys); }, /could not be opened \(wrong key or damaged\)/, what);
  });
  [backup.MAGIC.length + 4, FIRST, FIRST + SEALED_CHUNK + 7, sealed.length - 1].forEach(function (at) {
    var changed = Buffer.from(sealed);
    changed[at] ^= 1;
    assert.throws(function () { open(changed, keys); }, /could not be opened/, 'changed at ' + at);
  });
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
  assert.match(open(bytes, keys).subarray(0, 15).toString(), /^SQLite format 3/);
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
  fs.writeFileSync(junk, seal(Buffer.alloc(4096, 7), keys));
  var dir = tempDir();
  assert.throws(function () { backup.restore({ config: config(dir), keys: keys, file: junk, now: new Date() }); }, /not a sound database/);
  var newer = path.join(tempDir(), 'newer.sqlite');
  var raw = new DatabaseSync(newer);
  raw.exec('PRAGMA user_version = ' + (db.MIGRATIONS.length + 1));
  raw.close();
  var newerFile = path.join(out, 'newer.wob');
  fs.writeFileSync(newerFile, seal(fs.readFileSync(newer), keys));
  assert.throws(function () { backup.restore({ config: config(dir), keys: keys, file: newerFile, now: new Date() }); }, /made by a newer server \(schema \d+, this one knows \d+\): upgrade first/);
  assert.deepEqual(fs.readdirSync(dir), [], 'nothing left behind');
});

test('a backup made before December 2026 restores, drafts and all', function () {
  var dir = tempDir();
  seed(dir, 'Ada');
  var keys = parseKeys(newKey('b1'));
  var file = path.join(tempDir(), 'write_on-20261201T031700Z.wob');
  fs.writeFileSync(file, sealOld(fs.readFileSync(path.join(dir, 'write_on.sqlite')), keys));
  var fresh = tempDir();
  assert.equal(backup.verify({ config: config(fresh), keys: keys, file: file, now: new Date() }).keyId, 'b1');
  assert.deepEqual(fs.readdirSync(fresh), [], 'a check leaves nothing');
  var store = db.openDatabase(backup.restore({ config: config(fresh), keys: keys, file: file, now: new Date() }).file);
  assert.equal(store.user('u1').name, 'Ada');
  store.close();
});

test('a backup that fails leaves no half-made file, and clears what a killed one left a day ago', function () {
  var dir = tempDir();
  var out = tempDir();
  fs.writeFileSync(path.join(dir, 'write_on.sqlite'), 'not a database at all, whatever its name says');
  var old = new Date(Date.now() - 25 * 3600 * 1000);
  ['write_on.sqlite.snapshot-1', 'write_on.sqlite.snapshot-1-journal', 'write_on.sqlite.check-2', 'write_on.sqlite.snapshot-3'].forEach(function (n) { fs.writeFileSync(path.join(dir, n), 'x'); });
  ['write_on.sqlite.snapshot-1', 'write_on.sqlite.snapshot-1-journal', 'write_on.sqlite.check-2'].forEach(function (n) { fs.utimesSync(path.join(dir, n), old, old); });
  assert.throws(function () { backup.make({ config: config(dir), keys: parseKeys(newKey('b1')), dir: out, now: new Date() }); }, /not a database/);
  assert.deepEqual(fs.readdirSync(out), []);
  assert.deepEqual(fs.readdirSync(dir).sort(), ['write_on.sqlite', 'write_on.sqlite.snapshot-3'], 'one still being made is left alone');
});

test('newest is when the last finished backup was made, or null', function () {
  var out = tempDir();
  assert.equal(backup.newest(path.join(out, 'missing')), null);
  assert.equal(backup.newest(out), null);
  ['write_on-20261203T031700Z.wob', 'write_on-20261202T031700Z.wob', 'write_on-20261204T031700Z.wob.part', 'notes.txt'].forEach(function (n) { fs.writeFileSync(path.join(out, n), 'x'); });
  assert.equal(backup.newest(out), Date.parse('2026-12-03T03:17:00Z'));
});

// Memory stays bounded whatever the database's size: here one several times the limit, made,
// checked and restored by the programs as they run on the server. ADR 0085 has the run over 2 GiB.
test('a large database is backed up, checked and restored in a fraction of its size in memory', function () {
  var MiB = 1024 * 1024;
  var root = tempDir();
  var dir = path.join(root, 'data');
  fs.mkdirSync(dir);
  seed(dir, 'Ada');
  var raw = new DatabaseSync(path.join(dir, 'write_on.sqlite'));
  raw.exec('CREATE TABLE bulk (data BLOB)');
  var insert = raw.prepare('INSERT INTO bulk (data) VALUES (?)');
  for (var i = 0; i < 20; i += 1) insert.run(crypto.randomBytes(16 * MiB));
  raw.close();
  var env = Object.assign({}, process.env, { WRITE_ON_DATA_DIR: dir, WRITE_ON_BACKUP_KEYS: newKey('b1'), WRITE_ON_BACKUP_DIR: path.join(root, 'b') });
  function peak(program, args, extra) {
    var code = 'process.on("exit", function () { console.log("peak " + process.resourceUsage().maxRSS); });' +
      'require(' + JSON.stringify(path.resolve(__dirname, '..', program)) + ').run(process.env, ' + JSON.stringify(args) + ', function () {});';
    if (program === 'backup.js') code = code.replace(JSON.stringify(args) + ', ', '');
    var out = childProcess.execFileSync(process.execPath, ['-e', code], { env: Object.assign({}, env, extra), encoding: 'utf8' });
    return Number(/peak (\d+)/.exec(out)[1]) / 1024;
  }
  var peaks = [peak('backup.js', [])];
  var file = path.join(root, 'b', fs.readdirSync(path.join(root, 'b'))[0]);
  assert.ok(fs.statSync(file).size > 320 * MiB);
  peaks.push(peak('restore.js', [file, '--check']), peak('restore.js', [file], { WRITE_ON_DATA_DIR: path.join(root, 'fresh') }));
  peaks.forEach(function (mb) { assert.ok(mb < 200, 'peak memory in MB: ' + peaks.join(', ')); });
  fs.rmSync(root, { recursive: true });
});

// After a rollback the server is older than its database: the nightly backup must carry on.
test('a database newer than the server is still backed up; only restoring it waits for the newer server', function () {
  var dir = tempDir();
  seed(dir, 'Ada');
  var raw = new DatabaseSync(path.join(dir, 'write_on.sqlite'));
  raw.exec('PRAGMA user_version = ' + (db.MIGRATIONS.length + 1));
  raw.close();
  var keys = parseKeys(newKey('b1'));
  var made = backup.make({ config: config(dir), keys: keys, dir: tempDir(), now: new Date() });
  assert.throws(function () { backup.verify({ config: config(dir), keys: keys, file: made.file }); }, /made by a newer server/);
});
