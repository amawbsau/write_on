'use strict';

// The account and admin API (docs/adr/0006, slice W8). Every route needs a session and acts
// only on the signed-in person's own account (account.js); the invitation routes are admins'
// only. Ids go in the query string, which the request log leaves out. Changes have passed
// app.js's CSRF check.
//
//   GET    /api/account                    -> { user, passkeys, recoveryCodesLeft }
//   DELETE /api/account  { confirm: name } -> { deleted: true }, signed out; 409 last_admin; 403 check_again (ADR 0083)
//   PUT    /api/account/passkey?id=  { label } -> { passkey: { id, label } }; 400 bad_label (ADR 0050)
//   DELETE /api/account/passkey?id=        -> { passkeys: n, signedOut: n }, every other session ended; 409 last_passkey; 403 check_again
//   POST   /api/account/recovery-codes     -> { recoveryCodes }   shown once, the old ones gone; 403 check_again
//   POST   /api/account/signout-everywhere -> { signedOut: n }, this session too
//   GET    /api/account/export             -> every draft and version, one JSON download
//   GET    /api/invitations                (admin) -> { invitations }   never a token
//   DELETE /api/invitations/invitation?id= (admin) -> { revoked: true }; 409 invitation_used
//
// Deleting the account reads only `confirm`: a body with anything else is 400 confirm_required, the
// route's own (stream #186, owner decision Q2).
var http = require('./http.js');
var publicUser = require('./auth-routes.js').publicUser;

var HttpError = http.HttpError;
var BODY_LIMIT = 1024;
var BODIES = { deleteAccount: { optional: ['confirm'] } };

function exportName(now) {
  return 'write_on-export-' + new Date(now).toISOString().slice(0, 10) + '.json';
}

/** Writes a chunk, waiting when the socket's buffer is full. */
function write(res, chunk) {
  return res.write(chunk) ? Promise.resolve() : new Promise(function (resolve) { res.once('drain', resolve); });
}

function accountRoutes(options) {
  var account = options.account;
  var sessions = options.sessions;
  var clock = options.clock || Date.now;

  function signedIn(req) {
    return http.signedIn(sessions, req);
  }

  function admin(req) {
    var user = signedIn(req);
    if (!user.admin) throw new HttpError(403, 'admin_only');
    return user;
  }

  async function exportDrafts(req, res) {
    var user = signedIn(req);
    res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', 'Content-Disposition': 'attachment; filename="' + exportName(clock()) + '"' });
    if (req.method !== 'HEAD') {
      for (var chunk of account.exportChunks(user)) await write(res, chunk);
    }
    res.end();
  }

  return {
    '/api/account': {
      GET: function (req) {
        var user = signedIn(req);
        return { json: Object.assign({ user: publicUser(user) }, account.summary(user)) };
      },
      DELETE: async function (req) {
        var user = signedIn(req);
        var request = http.fields(await http.readJson(req, BODY_LIMIT), BODIES.deleteAccount, 'confirm_required');
        sessions.needCheck(req);
        var done = account.deleteAccount(user, request);
        return { json: done, cookie: sessions.end(req) };
      }
    },
    '/api/account/passkey': {
      PUT: async function (req) {
        var user = signedIn(req);
        return { json: account.renamePasskey(user, http.query(req, 'id'), await http.readJson(req, BODY_LIMIT)) };
      },
      DELETE: function (req) {
        var user = signedIn(req);
        sessions.needCheck(req);
        return { json: account.removePasskey(user, http.query(req, 'id'), sessions.idOf(req)) };
      }
    },
    '/api/account/recovery-codes': {
      POST: function (req) {
        var user = signedIn(req);
        sessions.needCheck(req);
        return { json: account.newRecoveryCodes(user) };
      }
    },
    '/api/account/signout-everywhere': {
      POST: function (req) {
        var user = signedIn(req);
        return { json: account.signOutEverywhere(user), cookie: sessions.end(req) };
      }
    },
    '/api/account/export': { GET: exportDrafts },
    '/api/invitations': {
      GET: function (req) {
        admin(req);
        return { json: { invitations: account.invitations() } };
      }
    },
    '/api/invitations/invitation': {
      DELETE: function (req) { return { json: account.revokeInvitation(admin(req), http.query(req, 'id')) }; }
    }
  };
}

module.exports = { accountRoutes: accountRoutes, BODIES: BODIES };
