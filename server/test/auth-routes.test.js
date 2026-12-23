'use strict';

// The sign-in API over HTTP, against a running server with a software passkey (docs/adr/0006,
// decision 4). The tests named "security:" hold the rules the owner set for W2: secure cookies,
// CSRF protection on every change, hashed recovery codes and sessions, rate limits on sign-in
// and recovery, and nothing secret in a log.
var test = require('node:test');
var assert = require('node:assert/strict');
var fs = require('node:fs');
var os = require('node:os');
var path = require('node:path');
var http = require('node:http');
var DatabaseSync = require('node:sqlite').DatabaseSync;
var start = require('../main.js').start;
var tokens = require('../lib/tokens.js');
var createAuthenticator = require('./helpers/authenticator.js').createAuthenticator;

var ORIGIN = 'http://localhost:8080';

/** A server on a free port with its own database, its log captured as text. */
async function server(limits) {
  var dir = fs.mkdtempSync(path.join(os.tmpdir(), 'write-on-auth-'));
  var page = path.join(dir, 'write_on.html');
  fs.writeFileSync(page, '<p>page</p>');
  var lines = [];
  var log = {
    info: function (msg, fields) { lines.push(JSON.stringify(Object.assign({ msg: msg }, fields))); },
    error: function (msg, fields) { lines.push(JSON.stringify(Object.assign({ msg: msg }, fields))); }
  };
  var running = await start({ PORT: '0', WRITE_ON_ORIGIN: ORIGIN, WRITE_ON_PAGE: page, WRITE_ON_DATA_DIR: dir }, { log: log, limits: limits });
  return { running: running, lines: lines, dbFile: path.join(dir, 'write_on.sqlite'), device: createAuthenticator(ORIGIN) };
}

/** One request: JSON in and out, from this app (Origin and X-Write-On) unless told otherwise. */
function call(s, method, route, body, extra) {
  var opts = extra || {};
  var headers = Object.assign({ 'Content-Type': 'application/json' }, opts.crossSite ? {} : { Origin: ORIGIN, 'X-Write-On': '1' }, opts.headers);
  if (opts.cookie) headers.Cookie = opts.cookie;
  var payload = body === undefined ? '' : JSON.stringify(body);
  return new Promise(function (resolve, reject) {
    var req = http.request(s.running.url + route, { method: method, headers: headers }, function (res) {
      var chunks = [];
      res.on('data', function (c) { chunks.push(c); });
      res.on('end', function () {
        var text = Buffer.concat(chunks).toString('utf8');
        var setCookie = (res.headers['set-cookie'] || [])[0] || '';
        resolve({ status: res.statusCode, headers: res.headers, json: text ? JSON.parse(text) : null, setCookie: setCookie, cookie: setCookie.split(';')[0] });
      });
    });
    req.on('error', reject);
    req.end(payload);
  });
}

function tokenOf(url) {
  return url.split('#invite=')[1];
}

/** The first admin, invited from the command line (server/invite.js does the same). */
async function registerAdmin(s) {
  var invite = require('../lib/accounts.js').invite;
  var openDatabase = require('../lib/db.js').openDatabase;
  var store = openDatabase(s.dbFile);
  var made = invite(store, { admin: true, now: Date.now(), origin: ORIGIN });
  store.close();
  return register(s, tokenOf(made.url), 'Owner');
}

async function register(s, token, name) {
  var begun = await call(s, 'POST', '/api/auth/register/begin', { invitation: token, name: name });
  assert.equal(begun.status, 200, JSON.stringify(begun.json));
  return call(s, 'POST', '/api/auth/register/finish', { ceremony: begun.json.ceremony, response: s.device.register(begun.json.options) });
}

async function signIn(s, credential) {
  var begun = await call(s, 'POST', '/api/auth/signin/begin');
  return call(s, 'POST', '/api/auth/signin/finish', { ceremony: begun.json.ceremony, response: s.device.signIn(begun.json.options, { credential: credential }) });
}

test('the first admin registers from an invitation, is signed in, and gets ten recovery codes', async function () {
  var s = await server();
  try {
    var made = await registerAdmin(s);
    assert.equal(made.status, 201);
    assert.equal(made.json.user.name, 'Owner');
    assert.equal(made.json.user.admin, true);
    assert.equal(made.json.recoveryCodes.length, 10);
    assert.equal(made.headers['cache-control'], 'no-store');
    var me = await call(s, 'GET', '/api/me', undefined, { cookie: made.cookie });
    assert.deepEqual(me.json, { user: made.json.user });
  } finally { await s.running.close(); }
});

test('GET /api/session says who is signed in, or null, always with 200, so the page asks without an error in the console', async function () {
  var s = await server();
  try {
    var nobody = await call(s, 'GET', '/api/session');
    assert.equal(nobody.status, 200);
    assert.deepEqual(nobody.json, { user: null });
    assert.equal(nobody.headers['cache-control'], 'no-store');
    var made = await registerAdmin(s);
    var someone = await call(s, 'GET', '/api/session', undefined, { cookie: made.cookie });
    assert.deepEqual(someone.json, { user: made.json.user });
    await call(s, 'POST', '/api/auth/signout', undefined, { cookie: made.cookie });
    assert.deepEqual((await call(s, 'GET', '/api/session', undefined, { cookie: made.cookie })).json, { user: null });
  } finally { await s.running.close(); }
});

test('an admin invites a writer, who registers, signs out and signs in again with the passkey', async function () {
  var s = await server();
  try {
    var admin = await registerAdmin(s);
    var invitation = await call(s, 'POST', '/api/invitations', {}, { cookie: admin.cookie });
    assert.equal(invitation.status, 201);
    assert.equal(invitation.json.admin, false);
    var writer = await register(s, tokenOf(invitation.json.url), 'Writer');
    assert.equal(writer.json.user.admin, false);
    var out = await call(s, 'POST', '/api/auth/signout', undefined, { cookie: writer.cookie });
    assert.equal(out.status, 200);
    assert.equal((await call(s, 'GET', '/api/me', undefined, { cookie: writer.cookie })).status, 401);
    var back = await signIn(s, s.device.credentials[1]);
    assert.equal(back.status, 200);
    assert.deepEqual(back.json.user, writer.json.user);
    assert.equal((await call(s, 'GET', '/api/me', undefined, { cookie: back.cookie })).json.user.id, writer.json.user.id);
  } finally { await s.running.close(); }
});

test('only an admin may invite; nobody may without a session', async function () {
  var s = await server();
  try {
    var admin = await registerAdmin(s);
    var invitation = await call(s, 'POST', '/api/invitations', { admin: true }, { cookie: admin.cookie });
    assert.equal(invitation.json.admin, true);
    var writer = await register(s, tokenOf((await call(s, 'POST', '/api/invitations', {}, { cookie: admin.cookie })).json.url), 'Writer');
    var refused = await call(s, 'POST', '/api/invitations', {}, { cookie: writer.cookie });
    assert.equal(refused.status, 403);
    assert.deepEqual(refused.json, { error: 'admin_only' });
    assert.equal((await call(s, 'POST', '/api/invitations', {})).status, 401);
  } finally { await s.running.close(); }
});

test('after recovering with a code, a writer adds a new passkey and signs in with it', async function () {
  var s = await server();
  try {
    var made = await registerAdmin(s);
    var recovered = await call(s, 'POST', '/api/auth/recover', { code: made.json.recoveryCodes[0] });
    assert.equal(recovered.status, 200);
    assert.equal(recovered.json.codesLeft, 9);
    var begun = await call(s, 'POST', '/api/auth/passkeys/begin', undefined, { cookie: recovered.cookie });
    var added = await call(s, 'POST', '/api/auth/passkeys/finish', { ceremony: begun.json.ceremony, response: s.device.register(begun.json.options) }, { cookie: recovered.cookie });
    assert.deepEqual(added.json, { passkeys: 2 });
    var back = await signIn(s, s.device.credentials[1]);
    assert.equal(back.json.user.id, made.json.user.id);
    assert.equal((await call(s, 'POST', '/api/auth/passkeys/begin')).status, 401);
    assert.equal((await call(s, 'POST', '/api/auth/passkeys/finish', {})).status, 401);
  } finally { await s.running.close(); }
});

test('a failed sign-in or recovery is 401 and starts no session', async function () {
  var s = await server();
  try {
    await registerAdmin(s);
    var begun = await call(s, 'POST', '/api/auth/signin/begin');
    var forged = s.device.signIn(begun.json.options, { challenge: 'b3RoZXI' });
    var failed = await call(s, 'POST', '/api/auth/signin/finish', { ceremony: begun.json.ceremony, response: forged });
    assert.equal(failed.status, 401);
    assert.equal(failed.setCookie, '');
    var recover = await call(s, 'POST', '/api/auth/recover', { code: 'AAAA-AAAA-AAAA-AAAA' });
    assert.equal(recover.status, 401);
    assert.equal(recover.setCookie, '');
  } finally { await s.running.close(); }
});

test('bodies must be JSON objects within 64 KiB', async function () {
  var s = await server();
  try {
    var wrongType = await call(s, 'POST', '/api/auth/recover', undefined, { headers: { 'Content-Type': 'text/plain' } });
    assert.equal(wrongType.status, 415);
    var big = await call(s, 'POST', '/api/auth/recover', { code: 'x'.repeat(70000) });
    assert.equal(big.status, 413);
  } finally { await s.running.close(); }
});

test('security: every session cookie the API sets is __Host-, Secure, HttpOnly and SameSite=Lax', async function () {
  var s = await server();
  try {
    var made = await registerAdmin(s);
    var signedIn = await signIn(s);
    var recovered = await call(s, 'POST', '/api/auth/recover', { code: made.json.recoveryCodes[1] });
    var out = await call(s, 'POST', '/api/auth/signout', undefined, { cookie: recovered.cookie });
    [made, signedIn, recovered, out].forEach(function (res) {
      var parts = res.setCookie.split('; ');
      assert.match(parts[0], /^__Host-write_on=/);
      ['Secure', 'HttpOnly', 'SameSite=Lax', 'Path=/'].forEach(function (flag) { assert.ok(parts.indexOf(flag) !== -1, flag + ' in ' + res.setCookie); });
      assert.doesNotMatch(res.setCookie, /Domain=/i);
    });
    assert.match(out.setCookie, /Max-Age=0/);
  } finally { await s.running.close(); }
});

test('security: a session replaces the one the browser had, which then ends', async function () {
  var s = await server();
  try {
    var made = await registerAdmin(s);
    var again = await call(s, 'POST', '/api/auth/recover', { code: made.json.recoveryCodes[0] }, { cookie: made.cookie });
    assert.notEqual(again.cookie, made.cookie);
    assert.equal((await call(s, 'GET', '/api/me', undefined, { cookie: made.cookie })).status, 401);
    assert.equal((await call(s, 'GET', '/api/me', undefined, { cookie: again.cookie })).status, 200);
  } finally { await s.running.close(); }
});

test('security: every state-changing route refuses a request without this origin and X-Write-On, and changes nothing', async function () {
  var s = await server();
  try {
    var admin = await registerAdmin(s);
    var routes = ['/api/auth/register/begin', '/api/auth/register/finish', '/api/auth/signin/begin', '/api/auth/signin/finish',
      '/api/auth/recover', '/api/auth/signout', '/api/auth/passkeys/begin', '/api/auth/passkeys/finish', '/api/invitations'];
    var attempts = [
      { crossSite: true },
      { crossSite: true, headers: { Origin: 'https://evil.example', 'X-Write-On': '1' } },
      { crossSite: true, headers: { Origin: ORIGIN } },
      { crossSite: true, headers: { 'X-Write-On': '1' } },
      { crossSite: true, headers: { Origin: 'null', 'X-Write-On': '1' } }
    ];
    for (var i = 0; i < routes.length; i += 1) {
      for (var j = 0; j < attempts.length; j += 1) {
        var res = await call(s, 'POST', routes[i], { code: admin.json.recoveryCodes[0], admin: true }, Object.assign({ cookie: admin.cookie }, attempts[j]));
        assert.equal(res.status, 403, routes[i] + ' ' + JSON.stringify(attempts[j]));
        assert.deepEqual(res.json, { error: 'cross_site' });
        assert.equal(res.setCookie, '');
      }
    }
    assert.equal((await call(s, 'GET', '/api/me', undefined, { cookie: admin.cookie })).status, 200, 'still signed in');
    var store = new DatabaseSync(s.dbFile, { readOnly: true });
    assert.equal(store.prepare('SELECT COUNT(*) AS n FROM invitations').get().n, 1, 'no invitation made');
    assert.equal(store.prepare('SELECT COUNT(*) AS n FROM recovery_codes WHERE used_at IS NOT NULL').get().n, 0, 'no code spent');
    store.close();
  } finally { await s.running.close(); }
});

test('security: recovery codes, sessions and invitations are stored only as hashes', async function () {
  var s = await server();
  try {
    var made = await registerAdmin(s);
    var invitation = await call(s, 'POST', '/api/invitations', {}, { cookie: made.cookie });
    var sessionId = made.cookie.split('=')[1];
    var secrets = made.json.recoveryCodes.concat([sessionId, tokenOf(invitation.json.url)]);
    var store = new DatabaseSync(s.dbFile, { readOnly: true });
    var everything = ['users', 'identities', 'passkeys', 'recovery_codes', 'invitations', 'sessions'].map(function (table) {
      return JSON.stringify(store.prepare('SELECT * FROM ' + table).all(), function (k, v) { return v instanceof Uint8Array ? Buffer.from(v).toString('hex') : v; });
    }).join('\n');
    var codeHashes = store.prepare('SELECT code_hash FROM recovery_codes').all().map(function (r) { return r.code_hash; }).sort();
    var sessionHashes = store.prepare('SELECT id_hash FROM sessions').all().map(function (r) { return r.id_hash; });
    store.close();
    secrets.forEach(function (secret) { assert.equal(everything.indexOf(secret), -1, 'stored in the clear'); });
    assert.deepEqual(codeHashes, made.json.recoveryCodes.map(tokens.hashCode).sort());
    assert.deepEqual(sessionHashes, [tokens.hashToken(sessionId)]);
  } finally { await s.running.close(); }
});

test('security: sign-in, registration and recovery are rate-limited per client, with Retry-After', async function () {
  var s = await server({ signin: { max: 3, windowMs: 60000 }, recover: { max: 2, windowMs: 60000 } });
  try {
    for (var i = 0; i < 3; i += 1) assert.equal((await call(s, 'POST', '/api/auth/signin/begin')).status, 200);
    var limited = [
      await call(s, 'POST', '/api/auth/signin/begin'),
      await call(s, 'POST', '/api/auth/signin/finish', {}),
      await call(s, 'POST', '/api/auth/register/begin', {}),
      await call(s, 'POST', '/api/auth/register/finish', {})
    ];
    limited.forEach(function (res) {
      assert.equal(res.status, 429);
      assert.deepEqual(res.json, { error: 'too_many_requests' });
      assert.ok(Number(res.headers['retry-after']) > 0);
    });
    assert.equal((await call(s, 'POST', '/api/auth/recover', { code: 'AAAA-AAAA-AAAA-AAAA' })).status, 401);
    assert.equal((await call(s, 'POST', '/api/auth/recover', { code: 'AAAA-AAAA-AAAA-AAAA' })).status, 401);
    assert.equal((await call(s, 'POST', '/api/auth/recover', { code: 'AAAA-AAAA-AAAA-AAAA' })).status, 429);
  } finally { await s.running.close(); }
});

test('security: the default limits are ten sign-in attempts a minute and five recovery codes a quarter hour', function () {
  var limits = require('../main.js').LIMITS;
  assert.deepEqual(limits.signin, { max: 10, windowMs: 60000 });
  assert.deepEqual(limits.recover, { max: 5, windowMs: 900000 });
});

test('security: nothing secret reaches the log: no session id, recovery code, invitation token, ceremony or challenge', async function () {
  var s = await server();
  try {
    var made = await registerAdmin(s);
    var invitation = await call(s, 'POST', '/api/invitations', {}, { cookie: made.cookie });
    var begun = await call(s, 'POST', '/api/auth/signin/begin');
    var signedIn = await call(s, 'POST', '/api/auth/signin/finish', { ceremony: begun.json.ceremony, response: s.device.signIn(begun.json.options) });
    var recovered = await call(s, 'POST', '/api/auth/recover', { code: made.json.recoveryCodes[2] });
    await call(s, 'POST', '/api/auth/recover', { code: made.json.recoveryCodes[2] });
    await call(s, 'POST', '/api/auth/signout', undefined, { cookie: recovered.cookie });
    var secrets = made.json.recoveryCodes.concat([
      made.cookie.split('=')[1], signedIn.cookie.split('=')[1], recovered.cookie.split('=')[1],
      tokenOf(invitation.json.url), begun.json.ceremony, begun.json.options.challenge, s.device.credentials[0].id
    ]);
    var log = s.lines.join('\n');
    assert.match(log, /"msg":"signed in"/);
    assert.match(log, /"msg":"recovery code used"/);
    secrets.forEach(function (secret) { assert.equal(log.indexOf(secret), -1, 'a secret was logged'); });
  } finally { await s.running.close(); }
});

test('an invitation\'s body holds only `admin`: anything else is 400 bad_invitation, and none is made', async function () {
  var s = await server();
  try {
    var admin = await registerAdmin(s);
    var res = await call(s, 'POST', '/api/invitations', { admin: false, days: 30 }, { cookie: admin.cookie });
    assert.deepEqual([res.status, res.json], [400, { error: 'bad_invitation' }]);
    var store = new DatabaseSync(s.dbFile, { readOnly: true });
    assert.equal(store.prepare('SELECT COUNT(*) AS n FROM invitations').get().n, 1, 'only the first admin\'s');
    store.close();
  } finally { await s.running.close(); }
});

test('a sign-in, registration or recovery body holds only its own fields: anything else is 400 bad_auth, no session starts and nothing is spent', async function () {
  var s = await server();
  try {
    var admin = await registerAdmin(s);
    var code = admin.json.recoveryCodes[0];
    var token = tokenOf((await call(s, 'POST', '/api/invitations', {}, { cookie: admin.cookie })).json.url);
    var signinBegun = await call(s, 'POST', '/api/auth/signin/begin');
    var cases = [
      ['/api/auth/register/begin', { invitation: token, name: 'Bo', admin: true }],
      ['/api/auth/register/finish', { ceremony: 'c', response: {}, admin: true }],
      ['/api/auth/signin/finish', { ceremony: signinBegun.json.ceremony, response: s.device.signIn(signinBegun.json.options), userId: 'u' }],
      ['/api/auth/recover', { code: code, userId: 'u' }]
    ];
    for (var i = 0; i < cases.length; i += 1) {
      var res = await call(s, 'POST', cases[i][0], cases[i][1]);
      assert.deepEqual([res.status, res.json, res.setCookie], [400, { error: 'bad_auth' }, ''], cases[i][0]);
    }
    var addBegun = await call(s, 'POST', '/api/auth/passkeys/begin', undefined, { cookie: admin.cookie });
    var add = await call(s, 'POST', '/api/auth/passkeys/finish', { ceremony: addBegun.json.ceremony, response: s.device.register(addBegun.json.options), extra: 1 }, { cookie: admin.cookie });
    assert.deepEqual([add.status, add.json], [400, { error: 'bad_auth' }]);
    var recovered = await call(s, 'POST', '/api/auth/recover', { code: code });
    assert.deepEqual([recovered.status, recovered.json.codesLeft], [200, 9], 'the code was not spent');
    assert.equal((await register(s, token, 'Bo')).status, 201, 'the invitation was not used');
  } finally { await s.running.close(); }
});

function check(s, body, extra) {
  return call(s, 'POST', '/api/invitations/check', body, extra);
}

test('an invitation is checked on arrival: live or not, and nothing else (HO-08)', async function () {
  var s = await server();
  try {
    var admin = await registerAdmin(s);
    var invitation = await call(s, 'POST', '/api/invitations', { admin: true }, { cookie: admin.cookie });
    var token = tokenOf(invitation.json.url);
    var live = await check(s, { invitation: token });
    assert.deepEqual([live.status, live.json], [200, { live: true }]);
    assert.equal(live.headers['cache-control'], 'no-store');
    assert.equal(live.setCookie, '', 'no session starts');
    assert.deepEqual((await check(s, { invitation: token })).json, { live: true }, 'checking spends nothing');
    assert.deepEqual((await check(s, { invitation: token + 'x' })).json, { live: false });
    assert.deepEqual((await check(s, {})).json, { live: false });
    assert.deepEqual((await check(s, { invitation: 12 })).json, { live: false });
    await register(s, token, 'Second');
    assert.deepEqual((await check(s, { invitation: token })).json, { live: false }, 'used');
    var revoked = await call(s, 'POST', '/api/invitations', {}, { cookie: admin.cookie });
    await call(s, 'DELETE', '/api/invitations/invitation?id=' + revoked.json.id, undefined, { cookie: admin.cookie });
    assert.deepEqual((await check(s, { invitation: tokenOf(revoked.json.url) })).json, { live: false }, 'revoked');
  } finally { await s.running.close(); }
});

test('security: the invitation check is no oracle: only `invitation` is read, the answer is one boolean, and it needs this origin and X-Write-On', async function () {
  var s = await server();
  try {
    var admin = await registerAdmin(s);
    var invitation = await call(s, 'POST', '/api/invitations', { admin: true }, { cookie: admin.cookie });
    var token = tokenOf(invitation.json.url);
    var answer = await check(s, { invitation: token }, { cookie: admin.cookie });
    assert.deepEqual(Object.keys(answer.json), ['live'], 'never who made it, for whom, as an admin or until when');
    var extra = await check(s, { invitation: token, admin: true });
    assert.deepEqual([extra.status, extra.json], [400, { error: 'bad_invitation' }]);
    assert.equal((await check(s, { invitation: token }, { crossSite: true })).status, 403);
    assert.equal((await call(s, 'GET', '/api/invitations/check?invitation=' + token)).status, 405, 'a token never goes in an address');
    assert.equal(s.lines.join('\n').indexOf(token), -1, 'the token is never logged');
  } finally { await s.running.close(); }
});

test('security: the invitation check is rate-limited per client as sign-in is, with Retry-After, on a count of its own', async function () {
  var s = await server({ invitation: { max: 2, windowMs: 60000 } });
  try {
    assert.equal((await check(s, { invitation: 'a' })).status, 200);
    assert.equal((await check(s, { invitation: 'b' })).status, 200);
    var third = await check(s, { invitation: 'c' });
    assert.deepEqual([third.status, third.json], [429, { error: 'too_many_requests' }]);
    assert.ok(Number(third.headers['retry-after']) > 0);
    assert.equal((await call(s, 'POST', '/api/auth/signin/begin')).status, 200, 'sign-in keeps its own count');
    var main = require('../main.js');
    assert.deepEqual(main.LIMITS.invitation, main.LIMITS.signin);
  } finally { await s.running.close(); }
});

test('adding a passkey takes only a `label`: anything else is 400 bad_auth, a label that can\'t be one 400 bad_label (HO-09)', async function () {
  var s = await server();
  try {
    var admin = await registerAdmin(s);
    var other = await call(s, 'POST', '/api/auth/passkeys/begin', { name: 'MacBook' }, { cookie: admin.cookie });
    assert.deepEqual([other.status, other.json], [400, { error: 'bad_auth' }]);
    var long = await call(s, 'POST', '/api/auth/passkeys/begin', { label: 'x'.repeat(41) }, { cookie: admin.cookie });
    assert.deepEqual([long.status, long.json], [400, { error: 'bad_label' }]);
    var begun = await call(s, 'POST', '/api/auth/passkeys/begin', { label: 'YubiKey' }, { cookie: admin.cookie });
    assert.equal(begun.status, 200);
    var added = await call(s, 'POST', '/api/auth/passkeys/finish', { ceremony: begun.json.ceremony, response: s.device.register(begun.json.options) }, { cookie: admin.cookie });
    assert.deepEqual(added.json, { passkeys: 2 });
    var account = await call(s, 'GET', '/api/account', undefined, { cookie: admin.cookie });
    assert.deepEqual(account.json.passkeys.map(function (p) { return p.label; }), ['', 'YubiKey']);
  } finally { await s.running.close(); }
});
