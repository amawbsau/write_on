'use strict';

// The drafts' queries (docs/adr/0006, decisions 5 and 6; tables in db.js, migration 2). Every
// query that reaches a person's drafts takes their user id and matches it on the row itself, so
// an id guessed or copied from another person finds nothing. Version text arrives here sealed
// (encryption.js). The exceptions are resealing after a key rotation and rewriting how versions keep
// their pictures (server/pictures.js): maintenance across every row, never text to a person.

var SQL = {
  insertDraft: 'INSERT INTO drafts (id, user_id, head, created_at, updated_at) VALUES (?, ?, ?, ?, ?)',
  draft: 'SELECT * FROM drafts WHERE user_id = ? AND id = ?',
  setHead: 'UPDATE drafts SET head = ?, updated_at = ? WHERE user_id = ? AND id = ?',
  heads: 'SELECT d.id, d.head, d.created_at, d.updated_at, v.scheme, v.key_id, v.body FROM drafts d JOIN versions v ON v.id = d.head AND v.user_id = d.user_id WHERE d.user_id = ? ORDER BY d.updated_at DESC, d.id',
  deleteDraft: 'DELETE FROM drafts WHERE user_id = ? AND id = ?',
  insertVersion: 'INSERT INTO versions (id, draft_id, user_id, seq, parent, created_at, chars, scheme, key_id, body) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
  nextSeq: 'SELECT COALESCE(MAX(seq), 0) + 1 AS seq FROM versions WHERE user_id = ? AND draft_id = ?',
  version: 'SELECT * FROM versions WHERE user_id = ? AND draft_id = ? AND id = ?',
  versions: 'SELECT id, parent, created_at, chars FROM versions WHERE user_id = ? AND draft_id = ? ORDER BY seq DESC',
  deleteVersion: 'DELETE FROM versions WHERE user_id = ? AND draft_id = ? AND id = ?',
  clearHistory: 'DELETE FROM versions WHERE user_id = ? AND draft_id = ? AND id NOT IN (SELECT head FROM drafts WHERE user_id = ? AND id = ?)',
  prune: 'DELETE FROM versions WHERE user_id = ? AND created_at < ? AND id NOT IN (SELECT head FROM drafts WHERE user_id = ?)',
  retention: 'SELECT retention_days FROM history_settings WHERE user_id = ?',
  setRetention: 'INSERT INTO history_settings (user_id, retention_days) VALUES (?, ?) ON CONFLICT (user_id) DO UPDATE SET retention_days = excluded.retention_days',
  notUnder: 'SELECT id, draft_id, user_id, scheme, key_id, body FROM versions WHERE key_id != ? ORDER BY rowid LIMIT ?',
  countNotUnder: 'SELECT COUNT(*) AS n FROM versions WHERE key_id != ?',
  used: 'SELECT (SELECT TOTAL(length(body)) FROM versions WHERE user_id = ?1) + (SELECT TOTAL(length(body)) FROM pictures WHERE user_id = ?1) AS bytes',
  after: 'SELECT rowid, * FROM versions WHERE rowid > ? ORDER BY rowid LIMIT 1',
  repeated: 'SELECT TOTAL(length(p.body)) AS bytes FROM version_pictures v JOIN pictures p ON p.id = v.picture_id',
  reseal: 'UPDATE versions SET scheme = ?, key_id = ?, body = ? WHERE id = ?'
};

function sealedOf(row) {
  return { scheme: row.scheme, keyId: row.key_id, body: row.body };
}

function toDraft(row) {
  return row ? { id: row.id, head: row.head, createdAt: row.created_at, updatedAt: row.updated_at } : null;
}

function toVersion(row) {
  return row ? { id: row.id, draftId: row.draft_id, userId: row.user_id, parent: row.parent, createdAt: row.created_at, chars: row.chars, sealed: sealedOf(row) } : null;
}

function createDraftsDb(db) {
  var q = {};
  Object.keys(SQL).forEach(function (name) { q[name] = db.prepare(SQL[name]); });

  return {
    transaction: db.transaction,
    insertDraft: function (userId, d) { q.insertDraft.run(d.id, userId, d.head, d.now, d.now); },
    draft: function (userId, id) { return toDraft(q.draft.get(userId, id)); },
    setHead: function (userId, id, head, now) { q.setHead.run(head, now, userId, id); },
    /** Each draft of a person with its current version's sealed text, newest first. */
    heads: function (userId) {
      return q.heads.all(userId).map(function (row) { return Object.assign(toDraft(row), { sealed: sealedOf(row) }); });
    },
    deleteDraft: function (userId, id) { return q.deleteDraft.run(userId, id).changes; },
    insertVersion: function (userId, v) {
      var seq = q.nextSeq.get(userId, v.draftId).seq;
      q.insertVersion.run(v.id, v.draftId, userId, seq, v.parent, v.now, v.chars, v.sealed.scheme, v.sealed.keyId, v.sealed.body);
    },
    version: function (userId, draftId, id) { return toVersion(q.version.get(userId, draftId, id)); },
    versions: function (userId, draftId) {
      return q.versions.all(userId, draftId).map(function (r) { return { id: r.id, parent: r.parent, createdAt: r.created_at, chars: r.chars }; });
    },
    deleteVersion: function (userId, draftId, id) { return q.deleteVersion.run(userId, draftId, id).changes; },
    clearHistory: function (userId, draftId) { return q.clearHistory.run(userId, draftId, userId, draftId).changes; },
    prune: function (userId, before) { return q.prune.run(userId, before, userId).changes; },
    retention: function (userId) {
      var row = q.retention.get(userId);
      return row ? row.retention_days : null;
    },
    setRetention: function (userId, days) { q.setRetention.run(userId, days); },
    /** How many bytes a person's versions and pictures take, sealed. */
    used: function (userId) { return q.used.get(userId).bytes; },
    /** Maintenance: every version, one at a time, in the order they were stored. */
    eachVersion: function (fn) {
      for (var row = q.after.get(0); row; row = q.after.get(row.rowid)) fn(toVersion(row));
    },
    /** Maintenance: how many bytes every version's pictures would take, held by each version again. */
    repeatedBytes: function () { return q.repeated.get().bytes; },
    /** Maintenance: up to `limit` versions sealed under any key but `keyId`. */
    notUnder: function (keyId, limit) { return q.notUnder.all(keyId, limit).map(toVersion); },
    countNotUnder: function (keyId) { return q.countNotUnder.get(keyId).n; },
    reseal: function (id, sealed) { q.reseal.run(sealed.scheme, sealed.keyId, sealed.body, id); }
  };
}

module.exports = { createDraftsDb: createDraftsDb };
