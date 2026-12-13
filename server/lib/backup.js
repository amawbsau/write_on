'use strict';

// Encrypted backups of the database (docs/adr/0006, decision 5; deploy/RUNBOOK.md). Draft text
// inside the database is already sealed, but accounts, passkeys' public keys and hashed tokens
// are not, so the whole file is sealed again, with AES-256-GCM under WRITE_ON_BACKUP_KEYS: keys
// of their own, never a drafts key, so neither a leaked backup key nor a leaked drafts key opens
// drafts alone. The copy is SQLite's own (VACUUM INTO), so a running server's write-ahead log is
// never lost, and the plain copy lives only in the data directory, only until it is sealed.
//
// A backup file: MAGIC | key id length (1 byte) | key id | IV (12) | tag (16) | ciphertext.
// The header (MAGIC and key id) is bound in as associated data.
var crypto = require('node:crypto');
var fs = require('node:fs');
var os = require('node:os');
var path = require('node:path');
var DatabaseSync = require('node:sqlite').DatabaseSync;
var parseKeys = require('./encryption.js').parseKeys;
var db = require('./db.js');

var SETTING = 'WRITE_ON_BACKUP_KEYS';
var MAGIC = Buffer.from('WRITE_ON_BACKUP 1\n');
var SCHEME = 'aes-256-gcm';
var IV_BYTES = 12;
var TAG_BYTES = 16;
var NAME = /^write_on-\d{8}T\d{6}Z\.wob$/;

/** Throws if any of `keys` is also one of `others` (named `what`), never naming the key itself. */
function refuseShared(keys, others, what) {
  var theirs = others ? Object.values(others.byId) : [];
  Object.keys(keys.byId).forEach(function (id) {
    var shared = theirs.some(function (key) { return key.equals(keys.byId[id]); });
    if (shared) throw new Error(SETTING + ' key "' + id + '" is also ' + what + ': give backups a key of their own');
  });
}

/** The backup keys from WRITE_ON_BACKUP_KEYS: required, and none of them a drafts or AI keys key. */
function backupKeys(raw, draftKeys, aiKeys) {
  if (!raw) throw new Error(SETTING + ' must be set to make or restore a backup (deploy/RUNBOOK.md, "Secrets")');
  var keys = parseKeys(raw, SETTING);
  refuseShared(keys, draftKeys, 'a drafts key');
  refuseShared(keys, aiKeys, 'an AI keys key');
  return keys;
}

function header(keyId) {
  return Buffer.concat([MAGIC, Buffer.from([keyId.length]), Buffer.from(keyId)]);
}

/** Seals a database file's bytes under the current backup key. */
function seal(plain, keys) {
  var head = header(keys.current);
  var iv = crypto.randomBytes(IV_BYTES);
  var cipher = crypto.createCipheriv(SCHEME, keys.byId[keys.current], iv);
  cipher.setAAD(head);
  var data = Buffer.concat([cipher.update(plain), cipher.final()]);
  return Buffer.concat([head, iv, cipher.getAuthTag(), data]);
}

/** The key id a backup names, and where its IV starts; throws if it isn't a backup. */
function readHeader(sealed) {
  var isBackup = sealed.length > MAGIC.length && sealed.subarray(0, MAGIC.length).equals(MAGIC);
  var idEnd = isBackup ? MAGIC.length + 1 + sealed[MAGIC.length] : 0;
  if (!isBackup || sealed.length < idEnd + IV_BYTES + TAG_BYTES) throw new Error('This file is not a Write_On backup');
  return { keyId: sealed.subarray(MAGIC.length + 1, idEnd).toString(), at: idEnd };
}

/** The database bytes sealed in a backup; throws if its key is missing or it is damaged. */
function open(sealed, keys) {
  var head = readHeader(sealed);
  var key = keys.byId[head.keyId];
  if (!key) throw new Error('The backup needs backup key "' + head.keyId + '", which is not in ' + SETTING);
  var at = head.at;
  var decipher = crypto.createDecipheriv(SCHEME, key, sealed.subarray(at, at + IV_BYTES));
  decipher.setAAD(sealed.subarray(0, at));
  decipher.setAuthTag(sealed.subarray(at + IV_BYTES, at + IV_BYTES + TAG_BYTES));
  try {
    return Buffer.concat([decipher.update(sealed.subarray(at + IV_BYTES + TAG_BYTES)), decipher.final()]);
  } catch (err) {
    throw new Error('The backup could not be opened (wrong key or damaged)');
  }
}

/** 2026-12-12T03:04:05.678Z as 20261212T030405Z, for file names. */
function stamp(now) {
  return now.toISOString().replace(/[-:]/g, '').replace(/\.\d+/, '');
}

function removeWithJournal(file) {
  ['', '-wal', '-shm', '-journal'].forEach(function (suffix) { fs.rmSync(file + suffix, { force: true }); });
}

/** Writes `data` to `file` (mode 600) whole or not at all. */
function writeWhole(file, data) {
  var part = file + '.part';
  fs.writeFileSync(part, data, { mode: 0o600 });
  fs.renameSync(part, file);
}

/** SQLite's own consistent copy of `source`, even while a server writes to it. */
function snapshot(source, target) {
  removeWithJournal(target);
  var conn = new DatabaseSync(source);
  try {
    conn.prepare('VACUUM INTO ?').run(target);
  } finally {
    conn.close();
  }
}

/** Makes a sealed backup of the database in `dir`: { file, bytes }. */
function make(opts) {
  var source = db.databaseFile(opts.config);
  if (!fs.existsSync(source)) throw new Error('No database to back up at ' + source);
  var plain = source + '.snapshot-' + process.pid;
  var file = path.join(opts.dir, 'write_on-' + stamp(opts.now) + '.wob');
  fs.mkdirSync(opts.dir, { recursive: true, mode: 0o700 });
  try {
    snapshot(source, plain);
    var sealed = seal(fs.readFileSync(plain), opts.keys);
    writeWhole(file, sealed);
    return { file: file, bytes: sealed.length };
  } finally {
    removeWithJournal(plain);
  }
}

/** Removes all but the newest `keep` backups in `dir` (0 keeps them all); their names. */
function prune(dir, keep) {
  var names = fs.readdirSync(dir).filter(function (n) { return NAME.test(n); }).sort();
  var old = keep > 0 ? names.slice(0, Math.max(0, names.length - keep)) : [];
  old.forEach(function (n) { fs.rmSync(path.join(dir, n)); });
  return old;
}

/** Throws unless `file` is a sound database this server's migrations can bring up to date. */
function check(file) {
  var conn = new DatabaseSync(file);
  var result;
  try {
    result = { ok: conn.prepare('PRAGMA integrity_check').get().integrity_check, schema: conn.prepare('PRAGMA user_version').get().user_version };
  } catch (err) {
    result = { ok: err.message };
  } finally {
    conn.close();
  }
  if (result.ok !== 'ok') throw new Error('The backup is not a sound database: ' + result.ok);
  var known = db.MIGRATIONS.length;
  if (result.schema > known) throw new Error('The backup was made by a newer server (schema ' + result.schema + ', this one knows ' + known + '): upgrade first');
  return result.schema;
}

/**
 * Opens a backup and checks it as a restore would, replacing nothing: { keyId, schema }. Safe
 * while the server runs. The plain copy lives only in a private temporary folder, and only
 * until it is checked.
 */
function verify(opts) {
  var sealed = fs.readFileSync(opts.file);
  var plain = open(sealed, opts.keys);
  var dir = fs.mkdtempSync(path.join(os.tmpdir(), 'write_on-check-'));
  try {
    var file = path.join(dir, 'check.sqlite');
    fs.writeFileSync(file, plain, { mode: 0o600 });
    return { keyId: readHeader(sealed).keyId, schema: check(file) };
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
}

/** Moves the database (and its journal) aside, keeping it; its new name, or null if none. */
function moveAside(target, now) {
  if (!fs.existsSync(target)) return null;
  var aside = target + '.replaced-' + stamp(now);
  ['', '-wal', '-shm'].forEach(function (suffix) {
    if (fs.existsSync(target + suffix)) fs.renameSync(target + suffix, aside + suffix);
  });
  return aside;
}

/**
 * Restores a backup into the data directory: { file, replaced }. The server must be stopped.
 * An existing database is replaced only with `replace`, and then kept beside it.
 */
function restore(opts) {
  var target = db.databaseFile(opts.config);
  if (fs.existsSync(target) && !opts.replace) throw new Error(target + ' already has a database: stop the server, then restore with --replace');
  var plain = open(fs.readFileSync(opts.file), opts.keys);
  var staging = target + '.restoring';
  fs.mkdirSync(opts.config.dataDir, { recursive: true, mode: 0o700 });
  try {
    writeWhole(staging, plain);
    check(staging);
    var replaced = moveAside(target, opts.now);
    fs.renameSync(staging, target);
    return { file: target, replaced: replaced };
  } finally {
    removeWithJournal(staging);
  }
}

module.exports = {
  backupKeys: backupKeys,
  seal: seal,
  open: open,
  make: make,
  prune: prune,
  restore: restore,
  verify: verify,
  MAGIC: MAGIC,
  SETTING: SETTING
};
