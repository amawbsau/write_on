'use strict';

// Backing up and restoring a running server, as the owner does it (deploy/RUNBOOK.md): a writer
// saves a draft, a backup is made while the server runs, the backup is restored into a fresh
// data directory, a server started there with the same drafts keys gives the draft back, and
// the backup file holds no plain draft text, name or key. The programs (server/backup.js,
// server/restore.js) run as they do on the server. Keys are made when the test runs.
var test = require('node:test');
var assert = require('node:assert/strict');
var fs = require('node:fs');
var os = require('node:os');
var path = require('node:path');
var spawn = require('node:child_process').spawn;
var h = require('./helpers/server.js');
var backupProgram = require('../backup.js');
var restoreProgram = require('../restore.js');

var BACKUP = path.resolve(__dirname, '..', 'backup.js');
var RESTORE = path.resolve(__dirname, '..', 'restore.js');

function tempDir() {
  return fs.mkdtempSync(path.join(os.tmpdir(), 'write-on-restore-'));
}

function exec(program, args, env) {
  var child = spawn(process.execPath, [program].concat(args), { env: Object.assign({}, process.env, env), stdio: ['ignore', 'pipe', 'pipe'] });
  var out = '';
  var err = '';
  child.stdout.on('data', function (c) { out += c; });
  child.stderr.on('data', function (c) { err += c; });
  return new Promise(function (resolve) { child.on('exit', function (code) { resolve({ code: code, out: out, err: err }); }); });
}

test('a backup made while the server runs restores into a fresh server that gives the draft back', async function () {
  var s = await h.server();
  var backups = tempDir();
  var backupKeys = h.newKey('b1');
  var text = 'Quince-' + Date.now() + ' is the draft that must come back.';
  var title = 'Medlar-' + Date.now();
  var cookie;
  var draft;
  var made;
  try {
    cookie = (await h.twoPeople(s)).bo;
    draft = (await h.call(s, 'POST', '/api/drafts', { title: title, text: text }, { cookie: cookie })).json.draft;
    made = await exec(BACKUP, [], { WRITE_ON_DATA_DIR: s.dir, WRITE_ON_DRAFT_KEYS: s.keys, WRITE_ON_BACKUP_KEYS: backupKeys, WRITE_ON_BACKUP_DIR: backups });
  } finally { await s.running.close(); }
  assert.equal(made.code, 0, made.err);
  var files = fs.readdirSync(backups);
  assert.equal(files.length, 1);
  assert.match(made.out, new RegExp('^Backed up to ' + path.join(backups, files[0]).replace(/[.\\]/g, '\\$&') + ' \\(\\d+ bytes, key "b1"\\)\\.\\n$'));

  var bytes = fs.readFileSync(path.join(backups, files[0]));
  [text, title, 'Writer', 'Owner', 'SQLite format', s.keys.split(':')[1], backupKeys.split(':')[1]].forEach(function (plain) {
    assert.equal(bytes.indexOf(plain), -1, 'the backup holds no plain ' + plain.slice(0, 12));
  });
  assert.equal(bytes.indexOf(Buffer.from(text, 'utf16le')), -1);

  var fresh = path.join(tempDir(), 'data');
  var restored = await exec(RESTORE, [path.join(backups, files[0])], { WRITE_ON_DATA_DIR: fresh, WRITE_ON_DRAFT_KEYS: s.keys, WRITE_ON_BACKUP_KEYS: backupKeys });
  assert.equal(restored.code, 0, restored.err);
  assert.equal(restored.out, 'Restored ' + path.join(fresh, 'write_on.sqlite') + ' from ' + files[0] + '. Start the server with the same drafts keys.\n');

  var again = await h.server({ dir: fresh, keys: s.keys });
  try {
    var read = await h.call(again, 'GET', '/api/drafts/draft?id=' + encodeURIComponent(draft.id), undefined, { cookie: cookie });
    assert.equal(read.status, 200);
    assert.equal(read.json.draft.text, text);
    assert.equal(read.json.draft.title, title);
  } finally { await again.running.close(); }
});

test('the programs say what is wrong and exit 1, and never print a key', async function () {
  var dir = tempDir();
  var drafts = h.newKey('d1');
  var missing = await exec(BACKUP, [], { WRITE_ON_DATA_DIR: dir, WRITE_ON_DRAFT_KEYS: drafts, WRITE_ON_BACKUP_KEYS: '', WRITE_ON_BACKUP_DIR: dir });
  assert.equal(missing.code, 1);
  assert.match(missing.err, /WRITE_ON_BACKUP_KEYS must be set/);
  var same = 'b1:' + drafts.split(':')[1];
  var reused = await exec(BACKUP, [], { WRITE_ON_DATA_DIR: dir, WRITE_ON_DRAFT_KEYS: drafts, WRITE_ON_BACKUP_KEYS: same, WRITE_ON_BACKUP_DIR: dir });
  assert.equal(reused.code, 1);
  assert.match(reused.err, /is also a drafts key/);
  assert.equal(reused.err.indexOf(drafts.split(':')[1]), -1);
  var noFile = await exec(RESTORE, [], { WRITE_ON_DATA_DIR: dir, WRITE_ON_BACKUP_KEYS: h.newKey('b1') });
  assert.equal(noFile.code, 1);
  assert.match(noFile.err, /^Usage: node restore\.js <backup file> \[--replace\]/);
});

test('backup.run keeps the newest backups (WRITE_ON_BACKUP_KEEP) and defaults its folder beside the data', function () {
  var root = tempDir();
  var dir = path.join(root, 'data');
  var s = require('../lib/db.js').openDatabase(path.join(dir, 'write_on.sqlite'));
  s.close();
  var env = { WRITE_ON_DATA_DIR: dir, WRITE_ON_BACKUP_KEYS: h.newKey('b1'), WRITE_ON_BACKUP_KEEP: '2' };
  var out = [];
  var write = function (t) { out.push(t); };
  ['2026-12-01T00:00:00Z', '2026-12-02T00:00:00Z', '2026-12-03T00:00:00Z'].forEach(function (when) {
    backupProgram.run(env, write, new Date(when));
  });
  assert.deepEqual(fs.readdirSync(path.join(root, 'backups')), ['write_on-20261202T000000Z.wob', 'write_on-20261203T000000Z.wob']);
  assert.match(out[2], /Removed 1 older backup\.\n$/);
  assert.throws(function () { backupProgram.run(Object.assign({}, env, { WRITE_ON_BACKUP_KEEP: 'lots' }), write, new Date()); }, /WRITE_ON_BACKUP_KEEP must be a whole number/);
});

test('restore.run with --replace keeps the database it replaced', function () {
  var root = tempDir();
  var dir = path.join(root, 'data');
  var s = require('../lib/db.js').openDatabase(path.join(dir, 'write_on.sqlite'));
  s.close();
  var env = { WRITE_ON_DATA_DIR: dir, WRITE_ON_BACKUP_KEYS: h.newKey('b1'), WRITE_ON_BACKUP_DIR: path.join(root, 'b') };
  var made = backupProgram.run(env, function () {}, new Date());
  var out = [];
  restoreProgram.run(env, [made.file, '--replace'], function (t) { out.push(t); });
  assert.match(out.join(''), /^Restored .*write_on\.sqlite from write_on-\d{8}T\d{6}Z\.wob; the database it replaced is kept as write_on\.sqlite\.replaced-\d{8}T\d{6}Z\. Start the server with the same drafts keys\.\n$/);
});

// The owner's upgrade and backup commands (deploy/deploy.sh) check each backup they make opens,
// while the server runs: --check opens it and checks it as a restore would, replacing nothing.
test('restore.run with --check opens a backup and checks it, and replaces nothing', function () {
  var root = tempDir();
  var dir = path.join(root, 'data');
  var s = require('../lib/db.js').openDatabase(path.join(dir, 'write_on.sqlite'));
  s.close();
  var env = { WRITE_ON_DATA_DIR: dir, WRITE_ON_BACKUP_KEYS: h.newKey('b1'), WRITE_ON_BACKUP_DIR: path.join(root, 'b') };
  var made = backupProgram.run(env, function () {}, new Date());
  var before = fs.readdirSync(dir).sort();
  var live = fs.readFileSync(path.join(dir, 'write_on.sqlite'));
  var out = [];
  var checked = restoreProgram.run(env, [made.file, '--check'], function (t) { out.push(t); });
  assert.match(out.join(''), /^write_on-\d{8}T\d{6}Z\.wob opens with backup key "b1" and is a sound database \(schema \d+\)\. Nothing was replaced\.\n$/);
  assert.ok(checked.schema > 0);
  assert.deepEqual(fs.readdirSync(dir).sort(), before, 'nothing new in the data directory');
  assert.ok(fs.readFileSync(path.join(dir, 'write_on.sqlite')).equals(live), 'the live database is untouched');
});

test('--check says why a backup does not open, and leaves no plain copy behind', async function () {
  var root = tempDir();
  var dir = path.join(root, 'data');
  var s = require('../lib/db.js').openDatabase(path.join(dir, 'write_on.sqlite'));
  s.close();
  var env = { WRITE_ON_DATA_DIR: dir, WRITE_ON_BACKUP_KEYS: h.newKey('b1'), WRITE_ON_BACKUP_DIR: path.join(root, 'b') };
  var made = backupProgram.run(env, function () {}, new Date());
  var other = Object.assign({}, env, { WRITE_ON_BACKUP_KEYS: h.newKey('b1') });
  var tmp = tempDir();
  var wrongKey = await exec(RESTORE, [made.file, '--check'], Object.assign({ TMPDIR: tmp }, other));
  assert.equal(wrongKey.code, 1);
  assert.match(wrongKey.err, /could not be opened \(wrong key or damaged\)/);
  var junk = path.join(root, 'junk.wob');
  fs.writeFileSync(junk, 'not a backup');
  var notBackup = await exec(RESTORE, [junk, '--check'], Object.assign({ TMPDIR: tmp }, env));
  assert.equal(notBackup.code, 1);
  assert.match(notBackup.err, /not a drafti.ng backup/);
  var plain = path.join(root, 'plain');
  fs.writeFileSync(plain, 'SQLite format 3\0 but nothing more');
  require('../lib/backup.js').seal(plain, junk, require('../lib/encryption.js').parseKeys(env.WRITE_ON_BACKUP_KEYS, 'x'));
  var damaged = await exec(RESTORE, [junk, '--check'], Object.assign({ TMPDIR: tmp }, env));
  assert.equal(damaged.code, 1);
  assert.match(damaged.err, /not a sound database/);
  assert.deepEqual(fs.readdirSync(tmp), [], 'the temporary folder, which is memory in the container, is never used');
  assert.deepEqual(fs.readdirSync(dir), ['write_on.sqlite'], 'no plain copy is left beside the database');
});

// The page tables are no longer used (docs/CUT.md), but what writers left in them is theirs: a backup carries it.
test('a backup carries the page tables, and a restore gives back every row', function () {
  var kept = require('./helpers/kept-pages.js');
  var openDatabase = require('../lib/db.js').openDatabase;
  var root = tempDir();
  var file = path.join(root, 'data', 'write_on.sqlite');
  var store = openDatabase(file);
  store.prepare("INSERT INTO users (id, name, admin, created_at) VALUES ('u1', 'Bo', 0, 1)").run();
  kept.seed(store, 'u1', 'bo');
  var before = kept.rows(store);
  store.close();
  var env = { WRITE_ON_DATA_DIR: path.join(root, 'data'), WRITE_ON_BACKUP_KEYS: h.newKey('b1'), WRITE_ON_BACKUP_DIR: path.join(root, 'b') };
  var made = backupProgram.run(env, function () {}, new Date());
  var changed = openDatabase(file);
  changed.prepare("DELETE FROM users WHERE id = 'u1'").run();
  changed.close();
  restoreProgram.run(env, [made.file, '--replace'], function () {});
  var restored = openDatabase(file);
  var after = kept.rows(restored);
  restored.close();
  assert.deepEqual(after, before);
  assert.equal(after.pages.length, 2);
});
