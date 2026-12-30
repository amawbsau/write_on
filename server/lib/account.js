'use strict';

// Account settings and admin (docs/adr/0006, slice W8): a person's passkeys and recovery codes,
// signing out everywhere, exporting every draft (and any pages they published before pages were cut), and deleting the account with all its data; for
// admins, the invitations, listed without their tokens (only hashes are stored) and revoked.
// Every query that reaches a person's data is by their own user id; another person's passkey or
// an unknown invitation is simply not found.
var http = require('./http.js');
var accounts = require('./accounts.js');
var tokens = require('./tokens.js');

var HttpError = http.HttpError;
var hasFields = http.hasFields;
// A rename's one field; anything else is 400 bad_label, the route's own code.
var BODIES = { label: { required: ['label'] } };
var PASSKEY_ID = /^[A-Za-z0-9_-]{1,1400}$/;
var INVITATION_ID = /^[0-9a-f]{64}$/;
var OWN_SUBJECTS = "SELECT subject FROM identities WHERE provider = 'passkey' AND user_id = ?";

var SQL = {
  passkeys: 'SELECT id, label, created_at, used_at FROM passkeys WHERE subject IN (' + OWN_SUBJECTS + ') ORDER BY created_at, id',
  labelPasskey: 'UPDATE passkeys SET label = ? WHERE id = ? AND subject IN (' + OWN_SUBJECTS + ')',
  removePasskey: 'DELETE FROM passkeys WHERE id = ? AND subject IN (' + OWN_SUBJECTS + ')',
  removePasskeys: 'DELETE FROM passkeys WHERE subject IN (' + OWN_SUBJECTS + ')',
  endSessions: 'DELETE FROM sessions WHERE user_id = ?',
  endOtherSessions: 'DELETE FROM sessions WHERE user_id = ? AND id_hash != ?',
  otherAdmins: 'SELECT COUNT(*) AS n FROM users WHERE admin = 1 AND id != ?',
  deleteUser: 'DELETE FROM users WHERE id = ?',
  checkpoint: 'PRAGMA wal_checkpoint(TRUNCATE)',
  invitations: 'SELECT i.token_hash, i.admin, i.created_at, i.expires_at, i.used_at, c.name AS created_by, u.name AS used_by FROM invitations i ' +
    'LEFT JOIN users c ON c.id = i.created_by LEFT JOIN users u ON u.id = i.used_by ORDER BY i.created_at DESC, i.rowid DESC',
  invitation: 'SELECT used_at FROM invitations WHERE token_hash = ?',
  revoke: 'DELETE FROM invitations WHERE token_hash = ? AND used_at IS NULL'
};

function iso(ms) {
  return ms === null ? null : new Date(ms).toISOString();
}

function stateOf(row, now) {
  if (row.used_at !== null) return 'used';
  return row.expires_at > now ? 'pending' : 'expired';
}

/** An id from the query string, or a 404 when it can't be one. */
function checked(id, pattern) {
  if (typeof id !== 'string' || !pattern.test(id)) throw new HttpError(404, 'not_found');
  return id;
}

/** A draft and every version of it, newest first, as export text: one version at a time. */
function* draftChunks(drafts, userId, summary) {
  var draft = drafts.read(userId, summary.id);
  var head = JSON.stringify({ id: draft.id, title: draft.title, text: draft.text, meta: draft.meta, head: draft.head, createdAt: draft.createdAt, updatedAt: draft.updatedAt });
  yield head.slice(0, -1) + ',"versions":[';
  var versions = drafts.versions(userId, draft.id);
  for (var i = 0; i < versions.length; i += 1) {
    var v = drafts.version(userId, draft.id, versions[i].id);
    yield (i ? ',' : '') + JSON.stringify({ id: v.id, parent: v.parent, createdAt: v.createdAt, title: v.title, text: v.text, meta: v.meta });
  }
  yield ']}';
}

/** The writer's pages as export text (PP4): their @name, the name on their pages (ADR 0054), old @names, index and typeface (PP5), then one page at a time. */
function* pagesChunks(exported) {
  var head = JSON.stringify({ handle: exported.handle, name: exported.name, oldHandles: exported.oldHandles, index: exported.index, typeface: exported.typeface });
  yield head.slice(0, -1) + ',"pages":[';
  var n = 0;
  for (var page of exported.pages) {
    yield (n ? ',' : '') + JSON.stringify(page);
    n += 1;
  }
  yield ']}';
}

/** The goals as exported: { goals, updatedAt }, or null when none is kept. */
function goalsExport(kept) {
  return kept.goals === null ? null : kept;
}

function createAccount(options) {
  var db = options.db;
  var drafts = options.drafts;
  var shelves = options.shelves;
  var aiChoice = options.aiChoice;
  var goals = options.goals;
  var writingLogs = options.writingLogs;
  var pages = options.pages;
  var log = options.log;
  var clock = options.clock || Date.now;
  // What is kept of the person in memory, outside the database (readwise.js: their list of sources), is dropped too.
  var forget = options.forget || function () {};
  var q = {};
  Object.keys(SQL).forEach(function (name) { q[name] = db.prepare(SQL[name]); });

  function passkeys(userId) {
    return q.passkeys.all(userId).map(function (p) { return { id: p.id, label: p.label, createdAt: p.created_at, usedAt: p.used_at }; });
  }

  return {
    /** The account page's facts: its passkeys and how many recovery codes are left. */
    summary: function (user) {
      return { passkeys: passkeys(user.id), recoveryCodesLeft: db.recoveryCodesLeft(user.id) };
    },
    /**
     * Removes one of the person's passkeys; never the last, so nobody locks themselves out. Every other session of
     * theirs ends with it, on whatever device (ADR 0083); `session`, the one asking, stays.
     */
    removePasskey: function (user, id, session) {
      var own = passkeys(user.id);
      var key = checked(id, PASSKEY_ID);
      if (!own.some(function (p) { return p.id === key; })) throw new HttpError(404, 'not_found');
      if (own.length === 1) throw new HttpError(409, 'last_passkey');
      var ended = db.transaction(function () {
        q.removePasskey.run(key, user.id);
        return Number(q.endOtherSessions.run(user.id, session).changes);
      });
      log.info('passkey removed', { userId: user.id, sessions: ended });
      return { passkeys: own.length - 1, signedOut: ended };
    },
    /** Names one of the person's passkeys (HO-09, ADR 0050): `{ label }` alone, '' to go back to its number. The label is never logged. */
    renamePasskey: function (user, id, body) {
      var key = checked(id, PASSKEY_ID);
      var label = hasFields(body, BODIES.label) ? accounts.cleanLabel(body.label) : null;
      if (label === null) throw new HttpError(400, 'bad_label');
      if (!q.labelPasskey.run(label, key, user.id).changes) throw new HttpError(404, 'not_found');
      log.info('passkey renamed', { userId: user.id });
      return { passkey: { id: key, label: label } };
    },
    /** Ten new recovery codes, shown once; the old ones stop working. */
    newRecoveryCodes: function (user) {
      var codes = accounts.newRecoveryCodes();
      db.replaceRecoveryCodes(user.id, codes.map(tokens.hashCode), clock());
      log.info('recovery codes replaced', { userId: user.id });
      return { recoveryCodes: codes };
    },
    /** Ends every session of the person, the one asking included. */
    signOutEverywhere: function (user) {
      var ended = Number(q.endSessions.run(user.id).changes);
      log.info('signed out everywhere', { userId: user.id, sessions: ended });
      return { signedOut: ended };
    },
    /** Deletes the account and everything of it; the last admin is refused. */
    deleteAccount: function (user, body) {
      if (body.confirm !== user.name) throw new HttpError(400, 'confirm_required');
      if (user.admin && q.otherAdmins.get(user.id).n === 0) throw new HttpError(409, 'last_admin');
      db.transaction(function () {
        // Passkeys hang off the identity's subject, not the user, so they don't cascade.
        q.removePasskeys.run(user.id);
        q.deleteUser.run(user.id);
      });
      q.checkpoint.get();
      forget(user.id);
      log.info('account deleted', { userId: user.id });
      return { deleted: true };
    },
    /** The export's text, a piece at a time: every draft with every version, newest first, then the shelves, the AI choice and the goals (each null when none), every device's writing log, and any pages once published (kept-pages.js). */
    exportChunks: function* (user) {
      var list = drafts.list(user.id);
      yield '{"format":"write_on-export","version":1,"exportedAt":' + JSON.stringify(iso(clock())) + ',"user":' + JSON.stringify({ name: user.name }) + ',"drafts":[';
      for (var i = 0; i < list.length; i += 1) {
        if (i) yield ',';
        yield* draftChunks(drafts, user.id, list[i]);
      }
      var choice = aiChoice.read(user.id);
      yield '],"shelves":' + JSON.stringify(shelves.read(user.id).shelves) + ',"aiChoice":' + JSON.stringify(choice.provider === null ? null : choice) +
        ',"goals":' + JSON.stringify(goalsExport(goals.read(user.id))) + ',"writingLog":' + JSON.stringify(writingLogs.read(user.id).devices) + ',"pages":';
      yield* pagesChunks(pages.exported(user.id));
      yield '}';
      log.info('drafts exported', { userId: user.id, drafts: list.length });
    },
    /** Every invitation, newest first: its state and who made and used it, never a token. */
    invitations: function () {
      var now = clock();
      return q.invitations.all().map(function (row) {
        return { id: row.token_hash, admin: row.admin === 1, state: stateOf(row, now), createdAt: iso(row.created_at), expiresAt: iso(row.expires_at),
          usedAt: iso(row.used_at), createdBy: row.created_by, usedBy: row.used_by };
      });
    },
    /** Revokes an invitation nobody has used; a used one stays, as the record of who joined. */
    revokeInvitation: function (user, id) {
      var row = q.invitation.get(checked(id, INVITATION_ID));
      if (!row) throw new HttpError(404, 'not_found');
      if (row.used_at !== null) throw new HttpError(409, 'invitation_used');
      q.revoke.run(id);
      log.info('invitation revoked', { userId: user.id });
      return { revoked: true };
    }
  };
}

module.exports = { createAccount: createAccount, BODIES: BODIES };
