'use strict';

// The app's own sessions, whichever provider signed the person in (docs/adr/0006, decision 4).
// The id is 256 random bits in a __Host- cookie: Secure, HttpOnly, SameSite=Lax, for the whole
// site and no Domain, so no other host can set or read it. The database keeps only its hash.
// A change that would outlast the session (a passkey added or removed, new recovery codes, deleting the account)
// needs a passkey used in it within the last five minutes (docs/adr/0083). Expired ones are deleted
// when the server starts and whenever a session does.
var tokens = require('./tokens.js');
var HttpError = require('./http.js').HttpError;

var COOKIE = '__Host-write_on';
var TTL_MS = 30 * 86400000;
var CHECK_MS = 5 * 60000;
var ATTRIBUTES = 'Path=/; Secure; HttpOnly; SameSite=Lax';

function cookieFor(value, maxAgeSeconds) {
  return COOKIE + '=' + value + '; ' + ATTRIBUTES + '; Max-Age=' + maxAgeSeconds;
}

/** The session cookie's value in a Cookie header, or ''. */
function cookieValue(header) {
  var found = String(header || '').split(';').map(function (part) { return part.trim(); }).filter(function (part) {
    return part.indexOf(COOKIE + '=') === 0;
  })[0];
  return found ? found.slice(COOKIE.length + 1) : '';
}

function createSessions(options) {
  var db = options.db;
  var clock = options.clock || Date.now;
  db.endExpiredSessions(clock());

  function idOf(req) {
    return tokens.hashToken(cookieValue(req.headers.cookie));
  }

  return {
    /** Starts a session for a user, who has just shown it is them (with a recovery code, if `recovered`): the Set-Cookie header that carries it. */
    start: function (userId, recovered) {
      var token = tokens.randomToken();
      var now = clock();
      db.endExpiredSessions(now);
      db.createSession({ idHash: tokens.hashToken(token), userId: userId, now: now, expiresAt: now + TTL_MS, recovered: recovered === true });
      return { cookie: cookieFor(token, TTL_MS / 1000) };
    },
    /** The signed-in user of a request, or null. */
    user: function (req) {
      var token = cookieValue(req.headers.cookie);
      return token ? db.sessionUser(tokens.hashToken(token), clock()) : null;
    },
    /** The id the database keeps of a signed-in request's session. */
    idOf: idOf,
    /**
     * Refuses (403 check_again) unless the person has shown this session it is them within five minutes. One begun with a
     * recovery code may always add a passkey (`adding`), until one has been used in it: that person may have none left.
     */
    needCheck: function (req, adding) {
      var check = db.sessionCheck(idOf(req));
      if (clock() - check.at >= CHECK_MS && !(adding && check.recovered)) throw new HttpError(403, 'check_again');
    },
    /** A passkey has just been used in the request's session, or made in it. */
    checked: function (req) { db.checkSession(idOf(req), clock()); },
    /** Ends the request's session, if any: the Set-Cookie header that clears it. */
    end: function (req) {
      var token = cookieValue(req.headers.cookie);
      if (token) db.endSession(tokens.hashToken(token));
      return cookieFor('', 0);
    }
  };
}

module.exports = { createSessions: createSessions, COOKIE: COOKIE };
