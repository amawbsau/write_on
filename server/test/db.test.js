'use strict';

// The accounts database (docs/adr/0006, decision 4): users keyed by the app's own id, identities
// (provider, subject) mapped to users, passkeys, hashed recovery codes, invitations and sessions.
var test = require('node:test');
var assert = require('node:assert/strict');
var fs = require('node:fs');
var os = require('node:os');
var path = require('node:path');
var openDatabase = require('../lib/db.js').openDatabase;

var DAY = 86400000;

function withUser(db, id) {
  db.createUser({ id: id || 'u1', name: 'Ada', admin: false, now: 1 });
  return db;
}

test('opens a file database, creating its directory, and keeps what it stored', function () {
  var dir = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'write-on-db-')), 'nested');
  var file = path.join(dir, 'write_on.sqlite');
  var db = openDatabase(file);
  withUser(db);
  db.close();
  assert.equal((fs.statSync(dir).mode & 0o777).toString(8), '700');
  var again = openDatabase(file);
  assert.equal(again.user('u1').name, 'Ada');
  again.close();
});

test('users: created with a name and an admin flag, read by id', function () {
  var db = openDatabase(':memory:');
  db.createUser({ id: 'u1', name: 'Ada', admin: true, now: 5 });
  assert.deepEqual(db.user('u1'), { id: 'u1', name: 'Ada', admin: true, createdAt: 5 });
  assert.equal(db.user('nobody'), null);
});

test('identities: (provider, subject) maps to one user, and is unique per pair', function () {
  var db = withUser(withUser(openDatabase(':memory:'), 'u1'), 'u2');
  db.addIdentity({ provider: 'passkey', subject: 's1', userId: 'u1', now: 1 });
  assert.equal(db.identityUser('passkey', 's1'), 'u1');
  assert.equal(db.identityUser('oidc', 's1'), null);
  assert.equal(db.identityOf('u1', 'passkey'), 's1');
  assert.equal(db.identityOf('u2', 'passkey'), null);
  assert.throws(function () { db.addIdentity({ provider: 'passkey', subject: 's1', userId: 'u2', now: 1 }); }, /UNIQUE/);
  db.addIdentity({ provider: 'oidc', subject: 's1', userId: 'u2', now: 1 });
  assert.equal(db.identityUser('oidc', 's1'), 'u2');
});

test('passkeys: stored by credential id under a subject, listed by user, counter updated on use', function () {
  var db = withUser(openDatabase(':memory:'));
  db.addIdentity({ provider: 'passkey', subject: 's1', userId: 'u1', now: 1 });
  db.addPasskey({ id: 'c1', subject: 's1', publicKey: Buffer.from([1, 2, 3]), counter: 0, transports: ['internal'], now: 2 });
  var key = db.passkey('c1');
  assert.deepEqual(Buffer.from(key.publicKey), Buffer.from([1, 2, 3]));
  assert.equal(key.subject, 's1');
  assert.equal(key.counter, 0);
  assert.deepEqual(key.transports, ['internal']);
  db.touchPasskey('c1', 7, 9);
  assert.equal(db.passkey('c1').counter, 7);
  assert.deepEqual(db.passkeysOf('u1').map(function (p) { return p.id; }), ['c1']);
  assert.equal(db.passkey('none'), null);
});

test('passkeys: a label the writer gave is stored with one, empty until then (HO-09)', function () {
  var db = withUser(openDatabase(':memory:'));
  db.addIdentity({ provider: 'passkey', subject: 's1', userId: 'u1', now: 1 });
  db.addPasskey({ id: 'c1', subject: 's1', publicKey: Buffer.from([1]), counter: 0, transports: [], now: 2 });
  db.addPasskey({ id: 'c2', subject: 's1', publicKey: Buffer.from([2]), counter: 0, transports: [], now: 3, label: 'MacBook' });
  var labels = db.prepare('SELECT id, label FROM passkeys ORDER BY id').all().map(function (r) { return [r.id, r.label]; });
  assert.deepEqual(labels, [['c1', ''], ['c2', 'MacBook']]);
});

test('recovery codes: replaced as a set, each usable once, returning its user', function () {
  var db = withUser(openDatabase(':memory:'));
  db.replaceRecoveryCodes('u1', ['h1', 'h2'], 1);
  assert.equal(db.recoveryCodesLeft('u1'), 2);
  assert.equal(db.useRecoveryCode('h1', 2), 'u1');
  assert.equal(db.useRecoveryCode('h1', 3), null);
  assert.equal(db.recoveryCodesLeft('u1'), 1);
  db.replaceRecoveryCodes('u1', ['h3'], 4);
  assert.equal(db.useRecoveryCode('h2', 5), null);
  assert.equal(db.recoveryCodesLeft('u1'), 1);
});

test('invitations: usable once, before they expire', function () {
  var db = withUser(openDatabase(':memory:'));
  db.createInvitation({ tokenHash: 'i1', admin: true, createdBy: null, now: 1, expiresAt: 1 + DAY });
  assert.deepEqual(db.invitation('i1', 2), { admin: true, createdBy: null, expiresAt: 1 + DAY });
  assert.equal(db.invitation('i1', 1 + DAY), null);
  assert.equal(db.useInvitation('i1', 'u1', 1 + DAY), false);
  assert.equal(db.useInvitation('i1', 'u1', 2), true);
  assert.equal(db.useInvitation('i1', 'u1', 3), false);
  assert.equal(db.invitation('i1', 3), null);
  assert.equal(db.invitation('nope', 3), null);
});

test('sessions: found by hash until they expire, ended by hash', function () {
  var db = withUser(openDatabase(':memory:'));
  db.createSession({ idHash: 's', userId: 'u1', now: 1, expiresAt: 100 });
  assert.equal(db.sessionUser('s', 50).id, 'u1');
  assert.equal(db.sessionUser('s', 100), null);
  db.endSession('s');
  assert.equal(db.sessionUser('s', 50), null);
});

test('a transaction commits together, or not at all', function () {
  var db = openDatabase(':memory:');
  assert.throws(function () {
    db.transaction(function () {
      db.createUser({ id: 'u1', name: 'Ada', admin: false, now: 1 });
      throw new Error('stop');
    });
  }, /stop/);
  assert.equal(db.user('u1'), null);
  assert.equal(db.transaction(function () { withUser(db); return 'done'; }), 'done');
  assert.equal(db.user('u1').name, 'Ada');
});

test('a transaction inside another joins it', function () {
  var db = withUser(openDatabase(':memory:'));
  assert.throws(function () {
    db.transaction(function () {
      db.replaceRecoveryCodes('u1', ['h1'], 1);
      throw new Error('stop');
    });
  }, /stop/);
  assert.equal(db.recoveryCodesLeft('u1'), 0);
});

test('rows that point at a user need that user', function () {
  var db = openDatabase(':memory:');
  assert.throws(function () { db.createSession({ idHash: 's', userId: 'ghost', now: 1, expiresAt: 2 }); }, /FOREIGN KEY/);
});

test('migrations: a version 1 database (accounts only) gains drafts, AI keys, the shelves, the AI choice, the goals, the writing logs, published pages and their images and redirects, and keeps its users', function () {
  var DatabaseSync = require('node:sqlite').DatabaseSync;
  var MIGRATIONS = require('../lib/db.js').MIGRATIONS;
  var file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'write-on-migrate-')), 'write_on.sqlite');
  // A version 1 file as it was made then: today's queries name columns it doesn't have yet (a passkey's label).
  var v1 = new DatabaseSync(file);
  MIGRATIONS[0].forEach(function (sql) { v1.exec(sql); });
  v1.exec("INSERT INTO users (id, name, admin, created_at) VALUES ('u1', 'Ada', 0, 1)");
  v1.exec('PRAGMA user_version = 1');
  v1.close();
  function inspect() {
    var raw = new DatabaseSync(file);
    var out = {
      version: raw.prepare('PRAGMA user_version').get().user_version,
      tables: raw.prepare("SELECT name FROM sqlite_master WHERE type = 'table' ORDER BY name").all().map(function (r) { return r.name; })
    };
    raw.close();
    return out;
  }
  assert.equal(inspect().version, 1);
  assert.equal(inspect().tables.indexOf('drafts'), -1);
  var v2 = openDatabase(file);
  assert.equal(v2.user('u1').name, 'Ada');
  v2.close();
  var after = inspect();
  assert.equal(after.version, 19);
  ['drafts', 'versions', 'history_settings', 'ai_keys', 'shelves', 'ai_choice', 'goals', 'writing_logs', 'handles', 'pages', 'page_images', 'slug_redirects', 'handle_redirects', 'pictures', 'version_pictures', 'reserved_handles'].forEach(function (t) { assert.ok(after.tables.indexOf(t) !== -1, t); });
  var columns = new DatabaseSync(file);
  assert.ok(columns.prepare("SELECT name FROM pragma_table_info('handles')").all().some(function (c) { return c.name === 'index_on'; }), 'the index setting (PP3)');
  var azure = columns.prepare("SELECT name FROM pragma_table_info('ai_choice')").all().map(function (c) { return c.name; });
  assert.ok(azure.indexOf('endpoint') !== -1 && azure.indexOf('api_version') !== -1, 'Azure OpenAI\'s endpoint and API version (W15)');
  assert.ok(columns.prepare("SELECT name FROM pragma_table_info('passkeys')").all().some(function (c) { return c.name === 'label'; }), 'a passkey\'s label (HO-09)');
  assert.ok(columns.prepare("SELECT name FROM pragma_table_info('ai_keys')").all().some(function (c) { return c.name === 'tried'; }), 'how a stored key\'s try went (HO-15)');
  assert.ok(columns.prepare("SELECT name FROM pragma_table_info('handles')").all().some(function (c) { return c.name === 'display_name'; }), 'the name on a writer\'s pages (HE-02)');
  assert.deepEqual(columns.prepare("SELECT name, dflt_value FROM pragma_table_info('sessions')").all().slice(-2).map(function (c) { return [c.name, c.dflt_value]; }),
    [['checked_at', '0'], ['recovered', '0']], 'when a session was last checked (ADR 0083)');
  assert.deepEqual(columns.prepare("SELECT name FROM pragma_table_info('reserved_handles')").all().map(function (c) { return c.name; }), ['handle'], 'the @names no one may have again, and nothing else (ADR 0088)');
  columns.close();
  openDatabase(file).close();
  assert.equal(inspect().version, 19, 'opening again changes nothing');
});
