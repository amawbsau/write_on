'use strict';

// Encryption at rest (docs/adr/0006, decision 5). Draft text is sealed with AES-256-GCM under a
// key from the environment, never from the database. Each sealed value names its scheme and key
// id, so keys can be rotated (server/README.md, "Rotating the drafts key") and a later scheme,
// such as text sealed on the device, can sit beside it. The context (whose row it is) is bound
// in as associated data, so a ciphertext moved to another person's row won't open.
//
// WRITE_ON_DRAFT_KEYS = "<id>:<32 bytes, base64>[,<id>:<key>...]"; the first seals new text.
var crypto = require('node:crypto');
var fs = require('node:fs');
var path = require('node:path');

var SCHEME = 'aes-256-gcm';
var IV_BYTES = 12;
var TAG_BYTES = 16;
var KEY_ID = /^[A-Za-z0-9_-]{1,32}$/;
var LOCAL_KEYS_FILE = 'local-draft-keys';
var LOCAL_AI_KEYS_FILE = 'local-ai-keys';

/** One "id:key" pair of the setting `name`, checked; the message never repeats the key. */
function parsePair(name, pair, index) {
  var at = pair.indexOf(':');
  if (at === -1) throw new Error(name + ' entry ' + (index + 1) + ' must be id:key');
  var id = pair.slice(0, at);
  if (!KEY_ID.test(id)) throw new Error(name + ' entry ' + (index + 1) + ' has a bad key id (letters, digits, - and _, up to 32)');
  var key = Buffer.from(pair.slice(at + 1), 'base64');
  if (key.length !== 32) throw new Error(name + ' key "' + id + '" must be 32 bytes, base64 (openssl rand -base64 32)');
  return { id: id, key: key };
}

/**
 * The keys in a WRITE_ON_DRAFT_KEYS value, or in another setting of the same form named by
 * `setting` (WRITE_ON_BACKUP_KEYS, lib/backup.js): { current, byId }.
 */
function parseKeys(text, setting) {
  var name = setting || 'WRITE_ON_DRAFT_KEYS';
  var pairs = String(text).split(',').map(function (p) { return p.trim(); }).filter(Boolean);
  if (pairs.length === 0) throw new Error(name + ' needs at least one id:key');
  var byId = {};
  pairs.forEach(function (pair, i) {
    var p = parsePair(name, pair, i);
    if (byId[p.id]) throw new Error(name + ' names key "' + p.id + '" twice');
    byId[p.id] = p.key;
  });
  return { current: pairs[0].split(':')[0], byId: byId };
}

/**
 * Keys for running locally without WRITE_ON_DRAFT_KEYS (or, given `name` and `id`, another
 * setting such as WRITE_ON_AI_KEYS): made once, kept beside the database (mode 600). Never used
 * in production, where the settings are required (config.js).
 */
function localKeys(dataDir, name, id) {
  var file = path.join(dataDir, name || LOCAL_KEYS_FILE);
  fs.mkdirSync(dataDir, { recursive: true, mode: 0o700 });
  if (!fs.existsSync(file)) {
    fs.writeFileSync(file, (id || 'local') + ':' + crypto.randomBytes(32).toString('base64') + '\n', { mode: 0o600, flag: 'wx' });
  }
  return parseKeys(fs.readFileSync(file, 'utf8'));
}

/** The drafts keys a server or tool runs with: the configured ones, or locally its own. */
function keysFor(config) {
  return config.draftKeys || localKeys(config.dataDir);
}

/** The keys stored AI keys are sealed with (ai-keys.js): never the drafts keys. */
function aiKeysFor(config) {
  return config.aiKeys || localKeys(config.dataDir, LOCAL_AI_KEYS_FILE, 'local-ai');
}

function createSealer(keys) {
  function keyFor(sealed) {
    if (sealed.scheme !== SCHEME) throw new Error('Sealed text uses scheme "' + sealed.scheme + '", which this server can\'t open');
    var key = keys.byId[sealed.keyId];
    if (!key) throw new Error('Sealed text needs key "' + sealed.keyId + '", which is not configured');
    return key;
  }

  return {
    current: keys.current,
    /** Seals text under the current key: { scheme, keyId, body: iv | tag | ciphertext }. */
    seal: function (text, context) {
      var iv = crypto.randomBytes(IV_BYTES);
      var cipher = crypto.createCipheriv(SCHEME, keys.byId[keys.current], iv);
      cipher.setAAD(Buffer.from(context));
      var data = Buffer.concat([cipher.update(String(text), 'utf8'), cipher.final()]);
      return { scheme: SCHEME, keyId: keys.current, body: Buffer.concat([iv, cipher.getAuthTag(), data]) };
    },
    /** The text sealed in `sealed` for `context`; throws if the key, context or bytes are wrong. */
    open: function (sealed, context) {
      var key = keyFor(sealed);
      var body = Buffer.from(sealed.body);
      var decipher = crypto.createDecipheriv(SCHEME, key, body.subarray(0, IV_BYTES));
      decipher.setAAD(Buffer.from(context));
      decipher.setAuthTag(body.subarray(IV_BYTES, IV_BYTES + TAG_BYTES));
      try {
        return Buffer.concat([decipher.update(body.subarray(IV_BYTES + TAG_BYTES)), decipher.final()]).toString('utf8');
      } catch (err) {
        throw new Error('Sealed text could not be opened (wrong key, context or damaged)');
      }
    }
  };
}

var RESEAL_BATCH = 500;

/**
 * A table of records sealed under the rotating key, each bound to a context (ADR 0006 §7), declared
 * once: { open(row), seal(text, row), reseal(limit) }. The table has the columns scheme, key_id and
 * body beside `keyColumns` (its primary key); `context(row)` names what a record is bound to, from the
 * row's own column names. The stores keep only their own reads and saves.
 */
function sealedTable(options) {
  var db = options.db;
  var sealer = options.sealer;
  var table = options.table;
  var where = options.keyColumns.map(function (name) { return name + ' = ?'; }).join(' AND ');
  var notUnder = db.prepare('SELECT * FROM ' + table + ' WHERE key_id != ? ORDER BY rowid LIMIT ?');
  var countNotUnder = db.prepare('SELECT COUNT(*) AS n FROM ' + table + ' WHERE key_id != ?');
  var update = db.prepare('UPDATE ' + table + ' SET scheme = ?, key_id = ?, body = ? WHERE ' + where);

  function open(row) {
    return sealer.open({ scheme: row.scheme, keyId: row.key_id, body: row.body }, options.context(row));
  }

  function resealRow(row) {
    var sealed = sealer.seal(open(row), options.context(row));
    update.run.apply(update, [sealed.scheme, sealed.keyId, sealed.body].concat(options.keyColumns.map(function (name) { return row[name]; })));
  }

  return {
    /** The text sealed in a stored row (it carries every column the context names). */
    open: open,
    /** `text` sealed for the record whose context columns `row` holds: { scheme, keyId, body }. */
    seal: function (text, row) { return sealer.seal(text, options.context(row)); },
    /** After a rotation: reseals up to `limit` records under the current key. */
    reseal: function (limit) {
      var rows = notUnder.all(sealer.current, limit || RESEAL_BATCH);
      db.transaction(function () { rows.forEach(resealRow); });
      return { resealed: rows.length, remaining: countNotUnder.get(sealer.current).n };
    }
  };
}

module.exports = {
  parseKeys: parseKeys, createSealer: createSealer, sealedTable: sealedTable, localKeys: localKeys, keysFor: keysFor, aiKeysFor: aiKeysFor,
  LOCAL_KEYS_FILE: LOCAL_KEYS_FILE, LOCAL_AI_KEYS_FILE: LOCAL_AI_KEYS_FILE, SCHEME: SCHEME
};
