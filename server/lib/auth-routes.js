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
//   POST /api/auth/check/begin        (signed in)               -> { ceremony, options }, of the person's own passkeys (ADR 0083)
//   POST /api/auth/check/finish       (signed in) { ceremony, response } -> { checked: true }; 403 check_failed
//   POST /api/auth/passkeys/begin     (signed in) { label? }    -> { ceremony, options }; 400 bad_label, 403 check_again
//   POST /api/auth/passkeys/finish    (signed in) { ceremony, response } -> { passkeys }
//   POST /api/invitations             (admin) { admin }         -> { id, url, admin, expiresAt }
//   POST /api/invitations/check       { invitation }            -> { live }   (ADR 0050)
//
// A body with any field but its route's is 400: bad_auth for registration, the ceremonies' finish
// and recovery, bad_invitation for an invitation (stream #186, owner decision Q2).
//
// The check (HO-08, ADR 0050) lets the page say an invitation is dead before it asks for a name.
// It is kept from being an oracle: it answers one boolean, live or not, never who made the
// invitation, for whom, as an admin or until when; a token is 256 random bits, so a guess learns
// nothing; it is rate-limited per client as sign-in is, on a count of its own; and the token comes
// in the body of a POST, never in an address, so no log holds it.
var http = require('./http.js');

var HttpError = http.HttpError;
var BODY_LIMIT = 64 * 1024;
// Each body's fields. All optional: a missing one keeps the code it had (invitation_invalid,
// ceremony_expired, recovery_failed); only a field the route doesn't read is refused.
var BODIES = {
  invitation: { optional: ['admin'] },
  registration: { optional: ['invitation', 'name'] },
  check: { optional: ['invitation'] },
  passkey: { optional: ['label'] },
  ceremony: { optional: ['ceremony', 'response'] },
  recovery: { optional: ['code'] }
};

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

  /** The body, holding only the fields `spec` names; else 400 bad_auth. */
  async function read(req, spec) {
    return http.fields(await body(req), spec, 'bad_auth');
  }

  /** A result that signs the browser in as `userId`, ending any session it had. */
  function withSession(req, userId, json, status, recovered) {
    sessions.end(req);
    return { status: status || 200, json: json, cookie: sessions.start(userId, recovered).cookie };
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
        return { json: await accounts.beginRegistration(await read(req, BODIES.registration)) };
      }
    },
    '/api/auth/register/finish': {
      POST: async function (req) {
        limited(limits.signin, req);
        var made = await accounts.finishRegistration(await read(req, BODIES.ceremony));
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
        var user = await accounts.finishSignIn(await read(req, BODIES.ceremony));
        return withSession(req, user.id, { user: publicUser(user) });
      }
    },
    '/api/auth/recover': {
      POST: async function (req) {
        limited(limits.recover, req);
        var recovered = accounts.recover(await read(req, BODIES.recovery));
        return withSession(req, recovered.user.id, { user: publicUser(recovered.user), codesLeft: recovered.codesLeft }, 200, true);
      }
    },
    '/api/auth/signout': {
      POST: function (req) { return { json: { signedOut: true }, cookie: sessions.end(req) }; }
    },
    '/api/auth/check/begin': {
      POST: async function (req) { return { json: await accounts.beginCheck(signedIn(req)) }; }
    },
    '/api/auth/check/finish': {
      POST: async function (req) {
        var done = await accounts.finishCheck(signedIn(req), await read(req, BODIES.ceremony));
        sessions.checked(req);
        return { json: done };
      }
    },
    '/api/auth/passkeys/begin': {
      POST: async function (req) {
        var user = signedIn(req);
        sessions.needCheck(req, true);
        return { json: await accounts.beginAddPasskey(user, await read(req, BODIES.passkey)) };
      }
    },
    '/api/auth/passkeys/finish': {
      POST: async function (req) {
        var user = signedIn(req);
        var added = await accounts.finishAddPasskey(user, await read(req, BODIES.ceremony));
        sessions.checked(req);
        return { json: added };
      }
    },
    '/api/invitations/check': {
      POST: async function (req) {
        limited(limits.invitation, req);
        var request = http.fields(await body(req), BODIES.check, 'bad_invitation');
        return { json: { live: accounts.invitationLive(request.invitation) } };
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
