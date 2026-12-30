'use strict';

// The accounts database (docs/adr/0006, decision 4), in one SQLite file through node:sqlite.
// Every query that reaches a person's data is by the app's own user id; providers only map
// (provider, subject) to that id. Tokens and recovery codes arrive here already hashed.
var fs = require('node:fs');
var path = require('node:path');
var DatabaseSync = require('node:sqlite').DatabaseSync;

// Each migration brings the database from its index to the next user_version.
var V1_ACCOUNTS = [
  'CREATE TABLE IF NOT EXISTS users (id TEXT PRIMARY KEY, name TEXT NOT NULL, admin INTEGER NOT NULL, created_at INTEGER NOT NULL)',
  'CREATE TABLE IF NOT EXISTS identities (provider TEXT NOT NULL, subject TEXT NOT NULL, user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE, created_at INTEGER NOT NULL, PRIMARY KEY (provider, subject))',
  'CREATE INDEX IF NOT EXISTS identities_user ON identities (user_id)',
  'CREATE TABLE IF NOT EXISTS passkeys (id TEXT PRIMARY KEY, subject TEXT NOT NULL, public_key BLOB NOT NULL, counter INTEGER NOT NULL, transports TEXT NOT NULL, created_at INTEGER NOT NULL, used_at INTEGER)',
  'CREATE INDEX IF NOT EXISTS passkeys_subject ON passkeys (subject)',
  'CREATE TABLE IF NOT EXISTS recovery_codes (code_hash TEXT PRIMARY KEY, user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE, created_at INTEGER NOT NULL, used_at INTEGER)',
  'CREATE TABLE IF NOT EXISTS invitations (token_hash TEXT PRIMARY KEY, admin INTEGER NOT NULL, created_by TEXT REFERENCES users(id) ON DELETE SET NULL, created_at INTEGER NOT NULL, expires_at INTEGER NOT NULL, used_at INTEGER, used_by TEXT REFERENCES users(id) ON DELETE SET NULL)',
  'CREATE TABLE IF NOT EXISTS sessions (id_hash TEXT PRIMARY KEY, user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE, created_at INTEGER NOT NULL, expires_at INTEGER NOT NULL)',
  'CREATE INDEX IF NOT EXISTS sessions_user ON sessions (user_id)'
];

// Drafts and their versions (decisions 5 and 6, drafts-db.js). Every row carries its user's id,
// so every query is scoped by it; a version's text is sealed (encryption.js), never plain.
var V2_DRAFTS = [
  'CREATE TABLE drafts (id TEXT PRIMARY KEY, user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE, head TEXT NOT NULL, created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL)',
  'CREATE INDEX drafts_user ON drafts (user_id, updated_at)',
  'CREATE TABLE versions (id TEXT PRIMARY KEY, draft_id TEXT NOT NULL REFERENCES drafts(id) ON DELETE CASCADE, user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE, seq INTEGER NOT NULL, parent TEXT, created_at INTEGER NOT NULL, chars INTEGER NOT NULL, scheme TEXT NOT NULL, key_id TEXT NOT NULL, body BLOB NOT NULL, UNIQUE (draft_id, seq))',
  'CREATE INDEX versions_user ON versions (user_id, created_at)',
  'CREATE INDEX versions_key ON versions (key_id)',
  'CREATE TABLE history_settings (user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE, retention_days INTEGER)'
];

// Stored AI keys (section 7, ai-keys.js): one per person and provider, sealed under keys of
// their own, never the drafts keys; deleted with the person.
var V3_AI_KEYS = [
  'CREATE TABLE ai_keys (user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE, provider TEXT NOT NULL, saved_at INTEGER NOT NULL, scheme TEXT NOT NULL, key_id TEXT NOT NULL, body BLOB NOT NULL, PRIMARY KEY (user_id, provider))',
  'CREATE INDEX ai_keys_key ON ai_keys (key_id)'
];

// The author's shelves (shelves.js, ADR 0014): one record per person, sealed under the drafts
// keys like their writing; deleted with the person.
var V4_SHELVES = [
  'CREATE TABLE shelves (user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE, head TEXT NOT NULL, updated_at INTEGER NOT NULL, scheme TEXT NOT NULL, key_id TEXT NOT NULL, body BLOB NOT NULL)',
  'CREATE INDEX shelves_key ON shelves (key_id)'
];

// The AI provider and model a person chose (ai-choice.js, ADR 0016): one row per person, never a
// key, not secret so not sealed; deleted with the person.
var V5_AI_CHOICE = [
  'CREATE TABLE ai_choice (user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE, provider TEXT NOT NULL, model TEXT NOT NULL, updated_at INTEGER NOT NULL)'
];

// Goals & habits (goals.js, ADR 0017): one record per person, sealed under the drafts keys like
// the shelves; deleted with the person.
var V6_GOALS = [
  'CREATE TABLE goals (user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE, updated_at INTEGER NOT NULL, scheme TEXT NOT NULL, key_id TEXT NOT NULL, body BLOB NOT NULL)',
  'CREATE INDEX goals_key ON goals (key_id)'
];

// The writing log (writing-logs.js, ADR 0017): one record per person and device, sealed under the
// drafts keys like the goals; deleted with the person.
var V7_WRITING_LOGS = [
  'CREATE TABLE writing_logs (user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE, device TEXT NOT NULL, updated_at INTEGER NOT NULL, scheme TEXT NOT NULL, key_id TEXT NOT NULL, body BLOB NOT NULL, PRIMARY KEY (user_id, device))',
  'CREATE INDEX writing_logs_key ON writing_logs (key_id)'
];

// Published pages were cut (docs/CUT.md): pages.js and page-fonts.js, named below, are gone. The tables stay, read only
// for the account export (kept-pages.js).
//
// Published pages (pages.js, ADR 0023): each person's @name, and their pages, public by their own
// act so kept unsealed and ready to serve; a gone page keeps its address and no HTML. Deleted with the person.
var V8_PAGES = [
  'CREATE TABLE handles (user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE, handle TEXT NOT NULL UNIQUE, created_at INTEGER NOT NULL)',
  'CREATE TABLE pages (user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE, handle TEXT NOT NULL, slug TEXT NOT NULL, draft_id TEXT NOT NULL, title TEXT NOT NULL, html TEXT NOT NULL, hide_from_search INTEGER NOT NULL, published_at INTEGER, updated_at INTEGER NOT NULL, state TEXT NOT NULL, PRIMARY KEY (user_id, draft_id), UNIQUE (handle, slug))'
];

// A published page's images, its old addresses and its writer's old @names (pages.js, ADR 0024):
// images kept as their bytes, named by their hash, deleted with the page's content; an old address
// leads to the page it was, an old @name to its writer. Deleted with the page or the person.
var V9_PAGE_IMAGES_AND_REDIRECTS = [
  'CREATE TABLE page_images (user_id TEXT NOT NULL, draft_id TEXT NOT NULL, hash TEXT NOT NULL, type TEXT NOT NULL, data BLOB NOT NULL, PRIMARY KEY (user_id, draft_id, hash), FOREIGN KEY (user_id, draft_id) REFERENCES pages(user_id, draft_id) ON DELETE CASCADE)',
  'CREATE INDEX page_images_hash ON page_images (hash)',
  'CREATE TABLE slug_redirects (user_id TEXT NOT NULL, slug TEXT NOT NULL, draft_id TEXT NOT NULL, created_at INTEGER NOT NULL, PRIMARY KEY (user_id, slug), FOREIGN KEY (user_id, draft_id) REFERENCES pages(user_id, draft_id) ON DELETE CASCADE)',
  'CREATE TABLE handle_redirects (handle TEXT PRIMARY KEY, user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE, created_at INTEGER NOT NULL)',
  'CREATE INDEX handle_redirects_user ON handle_redirects (user_id)'
];

// A writer's index (pages.js, ADR 0025): off until they turn it on; until then /@name answers 404.
var V10_PAGE_INDEX = [
  'ALTER TABLE handles ADD COLUMN index_on INTEGER NOT NULL DEFAULT 0'
];

// A writer's typeface for their pages and index (pages.js, page-fonts.js, ADR 0028): the reader's own serif
// until they choose one of the app's embedded faces.
var V11_PAGE_TYPEFACE = [
  "ALTER TABLE handles ADD COLUMN typeface TEXT NOT NULL DEFAULT 'serif'"
];

// Azure OpenAI as a provider (ai-choice.js, W15; ADR 0016's amendment): the chosen resource's
// endpoint and API version, kept with the choice; empty for every other provider. Never a key.
var V12_AI_CHOICE_AZURE = [
  "ALTER TABLE ai_choice ADD COLUMN endpoint TEXT NOT NULL DEFAULT ''",
  "ALTER TABLE ai_choice ADD COLUMN api_version TEXT NOT NULL DEFAULT ''"
];

// A passkey's name, given by its writer ("MacBook", "1Password"; accounts.js, ADR 0050): '' until they name it.
var V13_PASSKEY_LABELS = [
  "ALTER TABLE passkeys ADD COLUMN label TEXT NOT NULL DEFAULT ''"
];

// How a stored AI key's one try with its provider went when it was saved (ai-keys.js, ADR 0050):
// 'ready', 'refused' or 'unreachable'; '' for a key that was never tried. Never anything of the key.
var V14_AI_KEY_TRIED = [
  "ALTER TABLE ai_keys ADD COLUMN tried TEXT NOT NULL DEFAULT ''"
];

// The name on a writer's pages (pages.js, ADR 0054): in the byline, the index's heading, the feed's title and each
// page's author; '' until they give one, and their @name shows as before.
var V15_PAGE_NAME = [
  "ALTER TABLE handles ADD COLUMN display_name TEXT NOT NULL DEFAULT ''"
];

// A writer's Readwise access token (readwise.js, ADR 0070): one per person, sealed under the AI keys'
// keys, deleted with the person. Beside it only two counts of their library, for "Connected · N
// highlights in M sources"; never a title.
var V16_READWISE = [
  'CREATE TABLE readwise_tokens (user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE, saved_at INTEGER NOT NULL, scheme TEXT NOT NULL, key_id TEXT NOT NULL, body BLOB NOT NULL, sources INTEGER, highlights INTEGER)',
  'CREATE INDEX readwise_tokens_key ON readwise_tokens (key_id)'
];

// When the person last showed a session that it is them (sessions.js, ADR 0083): 0 in one from before, which asks at the
// first change that needs it; and whether it began with a recovery code and no passkey has been used in it since.
var V17_SESSION_CHECKS = [
  'ALTER TABLE sessions ADD COLUMN checked_at INTEGER NOT NULL DEFAULT 0',
  'ALTER TABLE sessions ADD COLUMN recovered INTEGER NOT NULL DEFAULT 0'
];

// Pictures kept once per draft (pictures.js, ADR 0085), sealed under the drafts keys, and which versions
// show each: one goes when the last version that shows it does. Nothing stored is rewritten here, so an
// upgrade takes no longer than before; server/pictures.js does that, both ways. The two size indexes answer
// how much a writer stores without reading any of it. dropPictures undoes this migration: keep them together.
var V18_PICTURES = [
  'CREATE TABLE pictures (id TEXT PRIMARY KEY, user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE, draft_id TEXT NOT NULL REFERENCES drafts(id) ON DELETE CASCADE, name TEXT NOT NULL, scheme TEXT NOT NULL, key_id TEXT NOT NULL, body BLOB NOT NULL)',
  'CREATE INDEX pictures_name ON pictures (draft_id, name)',
  'CREATE INDEX pictures_key ON pictures (key_id)',
  'CREATE INDEX pictures_size ON pictures (user_id, length(body))',
  'CREATE INDEX versions_size ON versions (user_id, length(body))',
  'CREATE TABLE version_pictures (version_id TEXT NOT NULL REFERENCES versions(id) ON DELETE CASCADE, picture_id TEXT NOT NULL REFERENCES pictures(id), PRIMARY KEY (version_id, picture_id)) WITHOUT ROWID',
  'CREATE INDEX version_pictures_picture ON version_pictures (picture_id)',
  'CREATE TRIGGER pictures_unused AFTER DELETE ON version_pictures WHEN NOT EXISTS (SELECT 1 FROM version_pictures WHERE picture_id = OLD.picture_id) BEGIN DELETE FROM pictures WHERE id = OLD.picture_id; END'
];
var DROP_PICTURES = ['DROP TABLE version_pictures', 'DROP TABLE pictures', 'DROP INDEX versions_size'];

// The @names of writers whose accounts are deleted, the current one and the old: no one's again (pages.js, ADR 0088).
// The name alone, in the alphabet's order: not whose it was, or when. The database keeps them itself as the person's row
// goes, whatever deletes it. Safe to run twice, as going back to the server before the pictures and forward again does (AGAIN).
var V19_RESERVED_HANDLES = [
  'CREATE TABLE IF NOT EXISTS reserved_handles (handle TEXT PRIMARY KEY) WITHOUT ROWID',
  'CREATE TRIGGER IF NOT EXISTS users_reserve_handles BEFORE DELETE ON users BEGIN INSERT OR IGNORE INTO reserved_handles SELECT handle FROM handles WHERE user_id = OLD.id UNION SELECT handle FROM handle_redirects WHERE user_id = OLD.id; END'
];

var MIGRATIONS = [V1_ACCOUNTS, V2_DRAFTS, V3_AI_KEYS, V4_SHELVES, V5_AI_CHOICE, V6_GOALS, V7_WRITING_LOGS, V8_PAGES, V9_PAGE_IMAGES_AND_REDIRECTS, V10_PAGE_INDEX, V11_PAGE_TYPEFACE, V12_AI_CHOICE_AZURE, V13_PASSKEY_LABELS, V14_AI_KEY_TRIED, V15_PAGE_NAME, V16_READWISE, V17_SESSION_CHECKS, V18_PICTURES, V19_RESERVED_HANDLES];
// Migrations later than the pictures' that may run twice: those can be undone under them, and what these made stays.
var AGAIN = [V19_RESERVED_HANDLES];

function toUser(row) {
  return row ? { id: row.id, name: row.name, admin: row.admin === 1, createdAt: row.created_at } : null;
}

function toPasskey(row) {
  return row ? { id: row.id, subject: row.subject, publicKey: row.public_key, counter: row.counter, transports: JSON.parse(row.transports) } : null;
}

function prepareFile(file) {
  if (file !== ':memory:') fs.mkdirSync(path.dirname(file), { recursive: true, mode: 0o700 });
}

/** The database file in the configured data directory. */
function databaseFile(config) {
  return path.join(config.dataDir, 'write_on.sqlite');
}

/** Brings the database to the latest user_version, one migration (and transaction) at a time. */
function migrate(db, migrations) {
  var at = db.prepare('PRAGMA user_version').get().user_version;
  migrations.slice(at).forEach(function (statements, i) {
    db.exec('BEGIN IMMEDIATE');
    statements.forEach(function (sql) { db.exec(sql); });
    db.exec('PRAGMA user_version = ' + (at + i + 1));
    db.exec('COMMIT');
  });
}

/** Throws unless every migration this database has run since the pictures' may run again (AGAIN): undoing it under any other would run that one twice. */
function checkPicturesLast(db) {
  var at = db.prepare('PRAGMA user_version').get().user_version;
  var own = MIGRATIONS.indexOf(V18_PICTURES) + 1;
  var known = at >= own && at <= MIGRATIONS.length;
  if (!known || !MIGRATIONS.slice(own, at).every(function (m) { return AGAIN.indexOf(m) !== -1; })) throw new Error('This database has changed since pictures were kept once (its schema is ' + at + ' and the undo is for ' + own + '): nothing was changed');
}

/** Takes the database back to the server before pictures.js, once no version names a picture. */
function dropPictures(db) {
  checkPicturesLast(db);
  db.transaction(function () {
    DROP_PICTURES.concat('PRAGMA user_version = ' + MIGRATIONS.indexOf(V18_PICTURES)).forEach(function (sql) { db.prepare(sql).run(); });
  });
}

/** Opens (and if need be creates) the database at `file`, or ':memory:' for tests. */
function openDatabase(file, migrations) {
  prepareFile(file);
  var db = new DatabaseSync(file);
  db.exec('PRAGMA foreign_keys = ON');
  db.exec('PRAGMA journal_mode = WAL');
  // Deleted rows are overwritten, not left in free pages: a deleted account leaves nothing behind.
  db.exec('PRAGMA secure_delete = ON');
  migrate(db, migrations || MIGRATIONS);
  var q = function (sql) { return db.prepare(sql); };

  var stmts = {
    createUser: q('INSERT INTO users (id, name, admin, created_at) VALUES (?, ?, ?, ?)'),
    user: q('SELECT * FROM users WHERE id = ?'),
    addIdentity: q('INSERT INTO identities (provider, subject, user_id, created_at) VALUES (?, ?, ?, ?)'),
    identityUser: q('SELECT user_id FROM identities WHERE provider = ? AND subject = ?'),
    identityOf: q('SELECT subject FROM identities WHERE user_id = ? AND provider = ? ORDER BY created_at LIMIT 1'),
    addPasskey: q('INSERT INTO passkeys (id, subject, public_key, counter, transports, created_at, label) VALUES (?, ?, ?, ?, ?, ?, ?)'),
    passkey: q('SELECT * FROM passkeys WHERE id = ?'),
    passkeysOf: q("SELECT p.* FROM passkeys p JOIN identities i ON i.provider = 'passkey' AND i.subject = p.subject WHERE i.user_id = ? ORDER BY p.created_at"),
    touchPasskey: q('UPDATE passkeys SET counter = ?, used_at = ? WHERE id = ?'),
    dropCodes: q('DELETE FROM recovery_codes WHERE user_id = ?'),
    addCode: q('INSERT INTO recovery_codes (code_hash, user_id, created_at) VALUES (?, ?, ?)'),
    useCode: q('UPDATE recovery_codes SET used_at = ? WHERE code_hash = ? AND used_at IS NULL RETURNING user_id'),
    codesLeft: q('SELECT COUNT(*) AS n FROM recovery_codes WHERE user_id = ? AND used_at IS NULL'),
    createInvitation: q('INSERT INTO invitations (token_hash, admin, created_by, created_at, expires_at) VALUES (?, ?, ?, ?, ?)'),
    invitation: q('SELECT * FROM invitations WHERE token_hash = ? AND used_at IS NULL AND expires_at > ?'),
    useInvitation: q('UPDATE invitations SET used_at = ?, used_by = ? WHERE token_hash = ? AND used_at IS NULL AND expires_at > ?'),
    createSession: q('INSERT INTO sessions (id_hash, user_id, created_at, expires_at, checked_at, recovered) VALUES (?, ?, ?, ?, ?, ?)'),
    sessionUser: q('SELECT u.* FROM sessions s JOIN users u ON u.id = s.user_id WHERE s.id_hash = ? AND s.expires_at > ?'),
    sessionCheck: q('SELECT checked_at, recovered FROM sessions WHERE id_hash = ?'),
    checkSession: q('UPDATE sessions SET checked_at = ?, recovered = 0 WHERE id_hash = ?'),
    endSession: q('DELETE FROM sessions WHERE id_hash = ?'),
    endExpired: q('DELETE FROM sessions WHERE expires_at <= ?')
  };

  // One transaction at a time; one started inside another joins it.
  var depth = 0;
  function transaction(fn) {
    if (depth > 0) return fn();
    db.exec('BEGIN IMMEDIATE');
    depth += 1;
    try {
      var result = fn();
      db.exec('COMMIT');
      return result;
    } catch (err) {
      db.exec('ROLLBACK');
      throw err;
    } finally {
      depth -= 1;
    }
  }

  return {
    transaction: transaction,
    /** A prepared statement, for the modules that keep their own queries (drafts-db.js). */
    prepare: q,
    close: function () { db.close(); },
    createUser: function (u) { stmts.createUser.run(u.id, u.name, u.admin ? 1 : 0, u.now); },
    user: function (id) { return toUser(stmts.user.get(id)); },
    addIdentity: function (i) { stmts.addIdentity.run(i.provider, i.subject, i.userId, i.now); },
    identityUser: function (provider, subject) {
      var row = stmts.identityUser.get(provider, subject);
      return row ? row.user_id : null;
    },
    identityOf: function (userId, provider) {
      var row = stmts.identityOf.get(userId, provider);
      return row ? row.subject : null;
    },
    addPasskey: function (p) { stmts.addPasskey.run(p.id, p.subject, p.publicKey, p.counter, JSON.stringify(p.transports), p.now, p.label || ''); },
    passkey: function (id) { return toPasskey(stmts.passkey.get(id)); },
    passkeysOf: function (userId) { return stmts.passkeysOf.all(userId).map(toPasskey); },
    touchPasskey: function (id, counter, now) { stmts.touchPasskey.run(counter, now, id); },
    replaceRecoveryCodes: function (userId, hashes, now) {
      transaction(function () {
        stmts.dropCodes.run(userId);
        hashes.forEach(function (hash) { stmts.addCode.run(hash, userId, now); });
      });
    },
    useRecoveryCode: function (hash, now) {
      var row = stmts.useCode.get(now, hash);
      return row ? row.user_id : null;
    },
    recoveryCodesLeft: function (userId) { return stmts.codesLeft.get(userId).n; },
    createInvitation: function (i) { stmts.createInvitation.run(i.tokenHash, i.admin ? 1 : 0, i.createdBy, i.now, i.expiresAt); },
    invitation: function (tokenHash, now) {
      var row = stmts.invitation.get(tokenHash, now);
      return row ? { admin: row.admin === 1, createdBy: row.created_by, expiresAt: row.expires_at } : null;
    },
    useInvitation: function (tokenHash, userId, now) { return stmts.useInvitation.run(now, userId, tokenHash, now).changes === 1; },
    createSession: function (s) { stmts.createSession.run(s.idHash, s.userId, s.now, s.expiresAt, s.now, s.recovered ? 1 : 0); },
    sessionUser: function (idHash, now) { return toUser(stmts.sessionUser.get(idHash, now)); },
    /** When a session was last checked and whether it is a recovery code's: { at, recovered }; never, for one that has ended. */
    sessionCheck: function (idHash) {
      var row = stmts.sessionCheck.get(idHash) || { checked_at: 0, recovered: 0 };
      return { at: row.checked_at, recovered: row.recovered === 1 };
    },
    checkSession: function (idHash, now) { stmts.checkSession.run(now, idHash); },
    endSession: function (idHash) { stmts.endSession.run(idHash); },
    endExpiredSessions: function (now) { stmts.endExpired.run(now); }
  };
}

module.exports = { openDatabase: openDatabase, databaseFile: databaseFile, checkPicturesLast: checkPicturesLast, dropPictures: dropPictures, MIGRATIONS: MIGRATIONS };
