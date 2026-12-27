'use strict';

// The app's own sessions (docs/adr/0006, decision 4): a random 256-bit id in a __Host- cookie
// that is Secure, HttpOnly and SameSite=Lax, stored only as its hash.
var test = require('node:test');
var assert = require('node:assert/strict');
var openDatabase = require('../lib/db.js').openDatabase;
var sessionsModule = require('../lib/sessions.js');
var hashToken = require('../lib/tokens.js').hashToken;

var DAY = 86400000;

function setup() {
  var db = openDatabase(':memory:');
  db.createUser({ id: 'u1', name: 'Ada', admin: false, now: 0 });
  var now = { t: 1000 };
  var sessions = sessionsModule.createSessions({ db: db, clock: function () { return now.t; } });
  return { db: db, sessions: sessions, now: now };
}

function cookieHeader(setCookie) {
  return setCookie.split(';')[0];
}

test('security: the session cookie is __Host-, Secure, HttpOnly, SameSite=Lax, whole-site, with no Domain', function () {
  var s = setup();
  var started = s.sessions.start('u1');
  var parts = started.cookie.split('; ');
  assert.match(parts[0], /^__Host-write_on=[A-Za-z0-9_-]{43}$/);
  assert.deepEqual(parts.slice(1).sort(), ['HttpOnly', 'Max-Age=2592000', 'Path=/', 'SameSite=Lax', 'Secure']);
  assert.doesNotMatch(started.cookie, /Domain=/i);
});

test('security: only the hash of a session id is stored', function () {
  var s = setup();
  var token = cookieHeader(s.sessions.start('u1').cookie).split('=')[1];
  assert.equal(s.db.sessionUser(token, s.now.t), null);
  assert.equal(s.db.sessionUser(hashToken(token), s.now.t).id, 'u1');
});

test('a request with the cookie is its user\'s, for thirty days', function () {
  var s = setup();
  var cookie = cookieHeader(s.sessions.start('u1').cookie);
  var req = { headers: { cookie: 'other=1; ' + cookie } };
  assert.equal(s.sessions.user(req).id, 'u1');
  s.now.t += 30 * DAY;
  assert.equal(s.sessions.user(req), null);
});

test('a request without the cookie, or with a forged one, has no user', function () {
  var s = setup();
  s.sessions.start('u1');
  assert.equal(s.sessions.user({ headers: {} }), null);
  assert.equal(s.sessions.user({ headers: { cookie: '__Host-write_on=forged' } }), null);
  assert.equal(s.sessions.user({ headers: { cookie: '__Host-write_on' } }), null);
  assert.equal(s.sessions.user({ headers: { cookie: 'write_on=x' } }), null);
});

test('signing out ends the session on the server and clears the cookie', function () {
  var s = setup();
  var cookie = cookieHeader(s.sessions.start('u1').cookie);
  var req = { headers: { cookie: cookie } };
  var cleared = s.sessions.end(req);
  assert.equal(cleared, '__Host-write_on=; Path=/; Secure; HttpOnly; SameSite=Lax; Max-Age=0');
  assert.equal(s.sessions.user(req), null);
  assert.equal(s.sessions.end({ headers: {} }), cleared);
});

test('defaults to the real clock', function () {
  var db = openDatabase(':memory:');
  db.createUser({ id: 'u1', name: 'Ada', admin: false, now: 0 });
  var sessions = sessionsModule.createSessions({ db: db });
  var cookie = cookieHeader(sessions.start('u1').cookie);
  assert.equal(sessions.user({ headers: { cookie: cookie } }).id, 'u1');
});

test('expired sessions are deleted when the server starts and whenever a session does (ADR 0083)', function () {
  var s = setup();
  var rows = s.db.prepare('SELECT COUNT(*) AS n FROM sessions');
  s.sessions.start('u1');
  s.now.t += 10 * DAY;
  var cookie = cookieHeader(s.sessions.start('u1').cookie);
  assert.equal(rows.get().n, 2);
  s.now.t += 20 * DAY;
  s.sessions.start('u1');
  assert.equal(rows.get().n, 2, 'the first is gone, thirty days on');
  assert.equal(s.sessions.user({ headers: { cookie: cookie } }).id, 'u1');
  s.now.t += 30 * DAY;
  sessionsModule.createSessions({ db: s.db, clock: function () { return s.now.t; } });
  assert.equal(rows.get().n, 0);
});

test('a session that has ended meanwhile is never one that was just checked', function () {
  var s = setup();
  var req = { headers: { cookie: cookieHeader(s.sessions.start('u1').cookie) } };
  s.sessions.needCheck(req);
  s.now.t += 10 * 60000;
  s.sessions.end(req);
  assert.throws(function () { s.sessions.needCheck(req, true); }, { status: 403, code: 'check_again' });
});
