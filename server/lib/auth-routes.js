'use strict';

// The sign-in API (docs/adr/0006, decision 4). Every POST here has passed the CSRF check in
// app.js. Sign-in, registration and recovery are rate-limited per client; a session starts only
// after a verified passkey or an unspent recovery code, and replaces any session the browser had.
//
//   GET  /api/me                      the signed-in user, or 401
//   GET  /api/session                 { user } or { user: null }, always 200 (the page's check)
//   POST /api/auth/register/begin     { invitation, name }      -> { ceremony, options }
//   POST /api/auth/register/finish    { ceremony, response }    -> { user, recoveryCodes } + session
//   POST /api/auth/signin/begin                                 -> { ceremony, options }
//   POST /api/auth/signin/finish      { ceremony, response }    -> { user } + session
//   POST /api/auth/recover            { code }                  -> { user, codesLeft } + session
//   POST /api/auth/signout                                      -> session ended
//   POST /api/auth/passkeys/begin     (signed in)               -> { ceremony, options }
//   POST /api/auth/passkeys/finish    (signed in) { ceremony, response } -> { passkeys }
//   POST /api/invitations             (admin) { admin }         -> { url, admin, expiresAt }
var http = require('./http.js');

var HttpError = http.HttpError;
var BODY_LIMIT = 64 * 1024;
// An invitation's one field; the route had no 400 of its own, so anything else is bad_invitation.
var BODIES = { invitation: { optional: ['admin'] } };

function publicUser(user) {
  return { id: user.id, name: user.name, admin: user.admin };
}

function authRoutes(options) {
  var accounts = options.accounts;
  var sessions = options.sessions;
  var limits = options.limits;

  function limited(limiter, req) {
    http.limited(limiter, http.clientAddress(req, options.trustProxy));
  }

  function signedIn(req) {
    return http.signedIn(sessions, req);
  }

  function body(req) {
    return http.readJson(req, BODY_LIMIT);
  }

  /** A result that signs the browser in as `userId`, ending any session it had. */
  function withSession(req, userId, json, status) {
    sessions.end(req);
    return { status: status || 200, json: json, cookie: sessions.start(userId).cookie };
  }

  return {
    '/api/me': {
      GET: function (req) { return { json: { user: publicUser(signedIn(req)) } }; }
    },
    '/api/session': {
      GET: function (req) {
        var user = sessions.user(req);
        return { json: { user: user ? publicUser(user) : null } };
      }
    },
    '/api/auth/register/begin': {
      POST: async function (req) {
        limited(limits.signin, req);
        return { json: await accounts.beginRegistration(await body(req)) };
      }
    },
    '/api/auth/register/finish': {
      POST: async function (req) {
        limited(limits.signin, req);
        var made = await accounts.finishRegistration(await body(req));
        return withSession(req, made.user.id, { user: publicUser(made.user), recoveryCodes: made.recoveryCodes }, 201);
      }
    },
    '/api/auth/signin/begin': {
      POST: async function (req) {
        limited(limits.signin, req);
        return { json: await accounts.beginSignIn() };
      }
    },
    '/api/auth/signin/finish': {
      POST: async function (req) {
        limited(limits.signin, req);
        var user = await accounts.finishSignIn(await body(req));
        return withSession(req, user.id, { user: publicUser(user) });
      }
    },
    '/api/auth/recover': {
      POST: async function (req) {
        limited(limits.recover, req);
        var recovered = accounts.recover(await body(req));
        return withSession(req, recovered.user.id, { user: publicUser(recovered.user), codesLeft: recovered.codesLeft });
      }
    },
    '/api/auth/signout': {
      POST: function (req) { return { json: { signedOut: true }, cookie: sessions.end(req) }; }
    },
    '/api/auth/passkeys/begin': {
      POST: async function (req) { return { json: await accounts.beginAddPasskey(signedIn(req)) }; }
    },
    '/api/auth/passkeys/finish': {
      POST: async function (req) {
        var user = signedIn(req);
        return { json: await accounts.finishAddPasskey(user, await body(req)) };
      }
    },
    '/api/invitations': {
      POST: async function (req) {
        var user = signedIn(req);
        if (!user.admin) throw new HttpError(403, 'admin_only');
        var request = http.fields(await body(req), BODIES.invitation, 'bad_invitation');
        return { status: 201, json: accounts.invite({ admin: request.admin === true, createdBy: user.id }) };
      }
    }
  };
}

module.exports = { authRoutes: authRoutes, publicUser: publicUser, BODIES: BODIES };
