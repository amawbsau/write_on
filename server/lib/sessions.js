'use strict';

// The app's own sessions, whichever provider signed the person in (docs/adr/0006, decision 4).
// The id is 256 random bits in a __Host- cookie: Secure, HttpOnly, SameSite=Lax, for the whole
// site and no Domain, so no other host can set or read it. The database keeps only its hash.
var tokens = require('./tokens.js');

var COOKIE = '__Host-write_on';
var TTL_MS = 30 * 86400000;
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

  return {
    /** Starts a session for a user: the Set-Cookie header that carries it. */
    start: function (userId) {
      var token = tokens.randomToken();
      var now = clock();
      db.createSession({ idHash: tokens.hashToken(token), userId: userId, now: now, expiresAt: now + TTL_MS });
      return { cookie: cookieFor(token, TTL_MS / 1000) };
    },
    /** The signed-in user of a request, or null. */
    user: function (req) {
      var token = cookieValue(req.headers.cookie);
      return token ? db.sessionUser(tokens.hashToken(token), clock()) : null;
    },
    /** Ends the request's session, if any: the Set-Cookie header that clears it. */
    end: function (req) {
      var token = cookieValue(req.headers.cookie);
      if (token) db.endSession(tokens.hashToken(token));
      return cookieFor('', 0);
    }
  };
}

module.exports = { createSessions: createSessions, COOKIE: COOKIE };
