'use strict';

// Encrypted backups of the database (docs/adr/0006, decision 5; deploy/RUNBOOK.md). Draft text
// inside the database is already sealed, but accounts, passkeys' public keys and hashed tokens
// are not, so the whole file is sealed again, with AES-256-GCM under WRITE_ON_BACKUP_KEYS: keys
// of their own, never a drafts key, so neither a leaked backup key nor a leaked drafts key opens
// drafts alone. The copy is SQLite's own (VACUUM INTO), so a running server's write-ahead log is
// never lost, and the plain copy lives only in the data directory, only until it is sealed.
//
// A backup is made, checked and restored a piece at a time, so its size is bounded by the disk and
// never by memory (docs/adr/0085). A backup file, format 2:
//   MAGIC | key id length (1 byte) | key id | salt (32) | pieces
// The salt and the backup key give this file a key of its own (HKDF-SHA-256, with the header before
// the salt bound in). Each piece is CHUNK bytes of the database (the last may be fewer) and its tag
// (16), its nonce the piece's number and whether it is the last: a file cut short, added to or out
// of order doesn't open. Format 1, one seal over the whole file, is still read.
var crypto = require('node:crypto');
var fs = require('node:fs');
var path = require('node:path');
var DatabaseSync = require('node:sqlite').DatabaseSync;
var parseKeys = require('./encryption.js').parseKeys;
var db = require('./db.js');

var SETTING = 'WRITE_ON_BACKUP_KEYS';
var MAGIC = Buffer.from('WRITE_ON_BACKUP 2\n');
var MAGIC_1 = Buffer.from('WRITE_ON_BACKUP 1\n');
var SCHEME = 'aes-256-gcm';
var IV_BYTES = 12;
var TAG_BYTES = 16;
var SALT_BYTES = 32;
var CHUNK = 1024 * 1024;
var NAME = /^write_on-(\d{4})(\d\d)(\d\d)T(\d\d)(\d\d)(\d\d)Z\.wob$/;
// Plain copies a run killed half-way leaves beside the database: cleared by a later run, a day on.
var LEFTOVER = /^write_on\.sqlite\.(snapshot|check)-/;
var DAY_MS = 86400000;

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

/** Runs fn(from, to) on two open files, `to` made anew (mode 600) and on the disk when it returns; `to` null when only reading. */
function withFiles(from, to, fn) {
  var input = fs.openSync(from, 'r');
  var output = null;
  try {
    if (to) output = fs.openSync(to, 'w', 0o600);
    var result = fn(input, output);
    if (to) fs.fsyncSync(output);
    return result;
  } finally {
    fs.closeSync(input);
    if (output !== null) fs.closeSync(output);
  }
}

/** The next `size` bytes of `fd`; fewer only at its end. */
function readNext(fd, size) {
  var buffer = Buffer.allocUnsafe(size);
  var at = 0;
  var got;
  do {
    got = fs.readSync(fd, buffer, at, size - at, null);
    at += got;
  } while (got > 0 && at < size);
  return buffer.subarray(0, at);
}

function writeAll(fd, data) {
  for (var at = 0; fd !== null && at < data.length;) at += fs.writeSync(fd, data, at);
}

/** fn(piece, number, last) for each `size` bytes of what is left of `fd`; an empty file is one empty piece. */
function eachPiece(fd, size, fn) {
  var piece = readNext(fd, size);
  for (var i = 0, last = false; !last; i += 1) {
    var next = readNext(fd, size);
    last = next.length === 0;
    fn(piece, i, last);
    piece = next;
  }
}

function header(keyId) {
  return Buffer.concat([MAGIC, Buffer.from([keyId.length]), Buffer.from(keyId)]);
}

/** The key of one backup file, from the backup key, the file's salt and its header. */
function fileKey(key, salt, head) {
  return Buffer.from(crypto.hkdfSync('sha256', key, salt, head, 32));
}

function nonce(number, last) {
  var iv = Buffer.alloc(IV_BYTES);
  iv.writeUIntBE(number, IV_BYTES - 7, 6);
  iv[IV_BYTES - 1] = last ? 1 : 0;
  return iv;
}

/** Seals the file `from` under the current backup key, as the file `to`. */
function seal(from, to, keys) {
  var head = header(keys.current);
  var salt = crypto.randomBytes(SALT_BYTES);
  var key = fileKey(keys.byId[keys.current], salt, head);
  withFiles(from, to, function (input, output) {
    writeAll(output, Buffer.concat([head, salt]));
    eachPiece(input, CHUNK, function (piece, number, last) {
      var cipher = crypto.createCipheriv(SCHEME, key, nonce(number, last));
      writeAll(output, cipher.update(piece));
      cipher.final();
      writeAll(output, cipher.getAuthTag());
    });
  });
}

/** What a backup says before its sealed bytes, read from its start: { magic, head, keyId }; throws if it isn't a backup. */
function readHeader(fd) {
  var start = readNext(fd, MAGIC.length + 1);
  var magic = [MAGIC, MAGIC_1].filter(function (m) { return start.length > m.length && start.subarray(0, m.length).equals(m); })[0];
  var id = magic ? readNext(fd, start[MAGIC.length]) : Buffer.alloc(0);
  if (!magic || id.length !== start[MAGIC.length]) throw new Error('This file is not a drafti.ng backup');
  return { magic: magic, head: Buffer.concat([start, id]), keyId: id.toString() };
}

function finish(decipher) {
  try {
    decipher.final();
  } catch (err) {
    throw new Error('The backup could not be opened (wrong key or damaged)');
  }
}

/** A decipher for `iv`; the tag may be cut short, which `finish` then refuses as any wrong tag. */
function decipherFor(key, iv, tag) {
  var whole = Buffer.alloc(TAG_BYTES);
  tag.copy(whole);
  return crypto.createDecipheriv(SCHEME, key, iv, { authTagLength: TAG_BYTES }).setAuthTag(whole);
}

/** Format 2, from its salt on. Each piece is written only once its tag has been checked. */
function openPieces(input, output, key, head) {
  var opened = fileKey(key, readNext(input, SALT_BYTES), head);
  eachPiece(input, CHUNK + TAG_BYTES, function (piece, number, last) {
    var end = Math.max(0, piece.length - TAG_BYTES);
    var decipher = decipherFor(opened, nonce(number, last), piece.subarray(end));
    var plain = decipher.update(piece.subarray(0, end));
    finish(decipher);
    writeAll(output, plain);
  });
}

/** Format 1, from its IV on: one tag for all of it, checked at the end, so the caller drops what was written if it throws. */
function openWhole(input, output, key, head) {
  var iv = readNext(input, IV_BYTES);
  var tag = readNext(input, TAG_BYTES);
  if (tag.length < TAG_BYTES) throw new Error('This file is not a drafti.ng backup');
  var decipher = decipherFor(key, iv, tag).setAAD(head);
  eachPiece(input, CHUNK, function (piece) { writeAll(output, decipher.update(piece)); });
  finish(decipher);
}

/**
 * Opens the backup `from` as the plain file `to`, or with `to` null only checks it is whole: the
 * id of the key it was sealed with. Throws if that key is missing or the backup is damaged; what
 * is then in `to` is not to be used.
 */
function open(from, to, keys) {
  return withFiles(from, to, function (input, output) {
    var said = readHeader(input);
    var key = keys.byId[said.keyId];
    if (!key) throw new Error('The backup needs backup key "' + said.keyId + '", which is not in ' + SETTING);
    (said.magic === MAGIC ? openPieces : openWhole)(input, output, key, said.head);
    return said.keyId;
  });
}

/** 2026-12-12T03:04:05.678Z as 20261212T030405Z, for file names. */
function stamp(now) {
  return now.toISOString().replace(/[-:]/g, '').replace(/\.\d+/, '');
}

function removeWithJournal(file) {
  ['', '-wal', '-shm', '-journal'].forEach(function (suffix) { fs.rmSync(file + suffix, { force: true }); });
}

/** Clears the plain copies in the data directory that a killed run left more than a day ago. */
function clearLeftovers(dataDir, now) {
  fs.readdirSync(dataDir).filter(function (n) { return LEFTOVER.test(n); }).forEach(function (n) {
    var file = path.join(dataDir, n);
    if (now - fs.statSync(file).mtimeMs > DAY_MS) fs.rmSync(file, { force: true });
  });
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

/** Removes all but the newest `keep` backups in `dir` (0 keeps them all); their names. */
function prune(dir, keep) {
  var names = fs.readdirSync(dir).filter(function (n) { return NAME.test(n); }).sort();
  var old = keep > 0 ? names.slice(0, Math.max(0, names.length - keep)) : [];
  old.forEach(function (n) { fs.rmSync(path.join(dir, n)); });
  return old;
}

/** The schema of the database `file`; throws unless it is sound. */
function soundSchema(file) {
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
  return result.schema;
}

/** Throws unless `file` is a sound database this server's migrations can bring up to date; its schema. */
function check(file) {
  var schema = soundSchema(file);
  var known = db.MIGRATIONS.length;
  if (schema > known) throw new Error('The backup was made by a newer server (schema ' + schema + ', this one knows ' + known + '): upgrade first');
  return schema;
}

/**
 * Makes a sealed backup of the database in `dir`: { file, bytes }. It gets its name only once the
 * copy is a sound database and the sealed file has been read back whole, so a file with a
 * backup's name is a good one.
 */
function make(opts) {
  var source = db.databaseFile(opts.config);
  if (!fs.existsSync(source)) throw new Error('No database to back up at ' + source);
  var plain = source + '.snapshot-' + process.pid;
  var file = path.join(opts.dir, 'write_on-' + stamp(opts.now) + '.wob');
  var part = file + '.part';
  fs.mkdirSync(opts.dir, { recursive: true, mode: 0o700 });
  clearLeftovers(opts.config.dataDir, Date.now());
  try {
    snapshot(source, plain);
    // Sound is enough: after a rollback the database is newer than this server, and still needs its backup.
    soundSchema(plain);
    seal(plain, part, opts.keys);
    open(part, null, opts.keys);
    fs.renameSync(part, file);
    return { file: file, bytes: fs.statSync(file).size };
  } finally {
    removeWithJournal(plain);
    fs.rmSync(part, { force: true });
  }
}

/** When the newest finished backup in `dir` was made (ms, from its name), or null when there is none. */
function newest(dir) {
  var names = fs.existsSync(dir) ? fs.readdirSync(dir).filter(function (n) { return NAME.test(n); }).sort() : [];
  return names.length ? Date.parse(names.pop().replace(NAME, '$1-$2-$3T$4:$5:$6Z')) : null;
}

/**
 * Opens a backup and checks it as a restore would, replacing nothing: { keyId, schema }. Safe
 * while the server runs. The plain copy lives in the data directory (the container's temporary
 * folder is memory), and only until it is checked.
 */
function verify(opts) {
  var plain = db.databaseFile(opts.config) + '.check-' + process.pid;
  fs.mkdirSync(opts.config.dataDir, { recursive: true, mode: 0o700 });
  clearLeftovers(opts.config.dataDir, Date.now());
  try {
    var keyId = open(opts.file, plain, opts.keys);
    return { keyId: keyId, schema: check(plain) };
  } finally {
    removeWithJournal(plain);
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
  var staging = target + '.restoring';
  fs.mkdirSync(opts.config.dataDir, { recursive: true, mode: 0o700 });
  try {
    open(opts.file, staging, opts.keys);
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
  newest: newest,
  prune: prune,
  restore: restore,
  verify: verify,
  MAGIC: MAGIC,
  CHUNK: CHUNK,
  SETTING: SETTING
};
