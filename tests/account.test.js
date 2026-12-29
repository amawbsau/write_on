'use strict';

// The hosted app's sign-in, as the page does it (docs/adr/0006, W4a): whether this is drafti.ng's
// server, the invitation in the link, the API's calls with the CSRF header, the passkey
// ceremonies, recovery, sign-out, the admin's invitations, and what each failure says. Pure:
// fetch and the browser's passkeys are passed in, so Node runs it all.
var test = require('node:test');
var assert = require('node:assert/strict');
var Account = require('../src/account.js');

/** A fetch that answers from `routes` ("GET /api/health": { status, json | text }) and records calls. */
function fakeFetch(routes) {
  var calls = [];
  function fetchImpl(route, init) {
    var key = (init.method || 'GET') + ' ' + route;
    calls.push({ key: key, init: init, body: init.body ? JSON.parse(init.body) : undefined });
    var answer = routes[key];
    if (answer instanceof Error) return Promise.reject(answer);
    if (!answer) answer = { status: 404, json: { error: 'not_found' } };
    var text = 'text' in answer ? answer.text : JSON.stringify(answer.json);
    return Promise.resolve({ status: answer.status, text: function () { return Promise.resolve(text); } });
  }
  fetchImpl.calls = calls;
  return fetchImpl;
}

/** Passkeys that hand back fixed credentials, or fail as the browser would. */
function fakePasskeys(fail) {
  var seen = [];
  function act(kind) {
    return function (options) {
      seen.push({ kind: kind, options: options });
      if (fail) return Promise.reject(Object.assign(new Error('nope'), { name: fail }));
      return Promise.resolve({ id: kind + '-credential' });
    };
  }
  return { create: act('create'), get: act('get'), seen: seen };
}

test('only an http or https page may be the hosted app; a file never is', function () {
  assert.equal(Account.mayBeHosted('https:'), true);
  assert.equal(Account.mayBeHosted('http:'), true);
  assert.equal(Account.mayBeHosted('file:'), false);
  assert.equal(Account.mayBeHosted('app:'), false);
  assert.equal(Account.mayBeHosted(undefined), false);
});

test('the invitation is read from the link fragment, and nothing else counts as one', function () {
  assert.equal(Account.invitationIn('#invite=Abc_def-1234567890xyz'), 'Abc_def-1234567890xyz');
  assert.equal(Account.invitationIn('#invite='), null);
  assert.equal(Account.invitationIn('#invite=short'), null);
  assert.equal(Account.invitationIn('#invite=has spaces in it ok'), null);
  assert.equal(Account.invitationIn('#other=Abc_def-1234567890xyz'), null);
  assert.equal(Account.invitationIn(''), null);
  assert.equal(Account.invitationIn(undefined), null);
});

test('the client sends JSON with X-Write-On on every change, and GETs plainly', async function () {
  var fetchImpl = fakeFetch({ 'GET /api/me': { status: 200, json: { user: { id: 'u' } } }, 'POST /api/auth/signout': { status: 200, json: { signedOut: true } }, 'DELETE /api/x': { status: 200, json: {} } });
  var api = Account.client(fetchImpl);
  assert.deepEqual(await api.get('/api/me'), { status: 200, json: { user: { id: 'u' } } });
  assert.deepEqual(await api.post('/api/auth/signout'), { status: 200, json: { signedOut: true } });
  await api.del('/api/x');
  var get = fetchImpl.calls[0].init;
  assert.equal(get.method, 'GET');
  assert.equal(get.credentials, 'same-origin');
  assert.equal(get.cache, 'no-store');
  assert.equal(get.body, undefined);
  assert.equal(get.headers['X-Write-On'], undefined);
  var post = fetchImpl.calls[1];
  assert.equal(post.init.headers['X-Write-On'], '1');
  assert.equal(post.init.headers['Content-Type'], 'application/json');
  assert.deepEqual(post.body, {}, 'a JSON object body even with nothing to say');
  assert.equal(fetchImpl.calls[2].init.method, 'DELETE');
  assert.deepEqual(fetchImpl.calls[2].body, {});
});

test('the client PUTs JSON with X-Write-On too (the history setting, W5)', async function () {
  var fetchImpl = fakeFetch({ 'PUT /api/settings/history': { status: 200, json: { retentionDays: 30 } } });
  var api = Account.client(fetchImpl);
  assert.deepEqual(await api.put('/api/settings/history', { retentionDays: 30 }), { status: 200, json: { retentionDays: 30 } });
  var put = fetchImpl.calls[0];
  assert.equal(put.init.method, 'PUT');
  assert.equal(put.init.headers['X-Write-On'], '1');
  assert.deepEqual(put.body, { retentionDays: 30 });
});

test('the client turns a network failure into status 0, and a page that is not JSON into json null', async function () {
  var api = Account.client(fakeFetch({ 'GET /a': new TypeError('Failed to fetch'), 'GET /b': { status: 200, text: '<!doctype html>' } }));
  assert.deepEqual(await api.get('/a'), { status: 0, json: null });
  assert.deepEqual(await api.get('/b'), { status: 200, json: null });
});

test('detect: as a file nothing is asked; elsewhere the health check decides, then the session', async function () {
  var none = fakeFetch({});
  assert.deepEqual(await Account.detect(Account.client(none), 'file:'), { hosted: false, user: null });
  assert.equal(none.calls.length, 0, 'a file requests nothing');

  var plain = fakeFetch({ 'GET /api/health': { status: 200, text: '<html>a static server</html>' } });
  assert.deepEqual(await Account.detect(Account.client(plain), 'http:'), { hosted: false, user: null });
  assert.deepEqual(plain.calls.map(function (c) { return c.key; }), ['GET /api/health']);

  var other = fakeFetch({ 'GET /api/health': { status: 200, json: { status: 'down' } } });
  assert.equal((await Account.detect(Account.client(other), 'https:')).hosted, false);

  var out = fakeFetch({ 'GET /api/health': { status: 200, json: { status: 'ok', version: '1' } }, 'GET /api/session': { status: 200, json: { user: null } } });
  assert.deepEqual(await Account.detect(Account.client(out), 'https:'), { hosted: true, user: null });

  var me = { id: 'u1', name: 'Owner', admin: true };
  var inside = fakeFetch({ 'GET /api/health': { status: 200, json: { status: 'ok' } }, 'GET /api/session': { status: 200, json: { user: me } } });
  assert.deepEqual(await Account.detect(Account.client(inside), 'https:'), { hosted: true, user: me });

  var lost = fakeFetch({ 'GET /api/health': { status: 200, json: { status: 'ok' } }, 'GET /api/session': new TypeError('offline') });
  assert.deepEqual(await Account.detect(Account.client(lost), 'https:'), { hosted: true, user: null });
});

test('register: begin with the invitation and name, make the passkey, finish, and hand back the codes', async function () {
  var user = { id: 'u1', name: 'Owner', admin: true };
  var codes = ['AAAA-BBBB-CCCC', 'DDDD-EEEE-FFFF'];
  var fetchImpl = fakeFetch({
    'POST /api/auth/register/begin': { status: 200, json: { ceremony: 'c1', options: { challenge: 'x' } } },
    'POST /api/auth/register/finish': { status: 201, json: { user: user, recoveryCodes: codes } }
  });
  var keys = fakePasskeys();
  var done = await Account.register(Account.client(fetchImpl), keys, 'tok', '  Owner  ');
  assert.deepEqual(done, { ok: true, user: user, recoveryCodes: codes });
  assert.deepEqual(fetchImpl.calls[0].body, { invitation: 'tok', name: 'Owner' });
  assert.deepEqual(keys.seen, [{ kind: 'create', options: { challenge: 'x' } }]);
  assert.deepEqual(fetchImpl.calls[1].body, { ceremony: 'c1', response: { id: 'create-credential' } });
});

test('register: a missing name stops before the server; a used invitation says so; a cancelled passkey says so', async function () {
  var none = fakeFetch({});
  var noName = await Account.register(Account.client(none), fakePasskeys(), 'tok', '   ');
  assert.equal(noName.ok, false);
  assert.match(noName.message, /name/i);
  assert.equal(none.calls.length, 0);

  var used = await Account.register(Account.client(fakeFetch({ 'POST /api/auth/register/begin': { status: 400, json: { error: 'invitation_invalid' } } })), fakePasskeys(), 'tok', 'Me');
  assert.equal(used.ok, false);
  assert.match(used.message, /invitation/i);

  var begun = { 'POST /api/auth/register/begin': { status: 200, json: { ceremony: 'c', options: {} } } };
  var cancelled = await Account.register(Account.client(fakeFetch(begun)), fakePasskeys('NotAllowedError'), 'tok', 'Me');
  assert.equal(cancelled.ok, false);
  assert.match(cancelled.message, /cancelled|timed out/i);

  var twice = await Account.register(Account.client(fakeFetch(begun)), fakePasskeys('InvalidStateError'), 'tok', 'Me');
  assert.match(twice.message, /already/i);

  var odd = await Account.register(Account.client(fakeFetch(begun)), fakePasskeys('SecurityError'), 'tok', 'Me');
  assert.match(odd.message, /passkey/i);

  var failed = await Account.register(Account.client(fakeFetch(Object.assign({ 'POST /api/auth/register/finish': { status: 400, json: { error: 'registration_failed' } } }, begun))), fakePasskeys(), 'tok', 'Me');
  assert.match(failed.message, /couldn.t be made/i);
});

test('sign in: begin, use a passkey, finish; an unknown passkey and too many tries say what to do', async function () {
  var user = { id: 'u1', name: 'Owner', admin: false };
  var begun = { 'POST /api/auth/signin/begin': { status: 200, json: { ceremony: 'c2', options: { challenge: 'y' } } } };
  var fetchImpl = fakeFetch(Object.assign({ 'POST /api/auth/signin/finish': { status: 200, json: { user: user } } }, begun));
  var keys = fakePasskeys();
  assert.deepEqual(await Account.signIn(Account.client(fetchImpl), keys), { ok: true, user: user });
  assert.deepEqual(keys.seen[0], { kind: 'get', options: { challenge: 'y' } });
  assert.deepEqual(fetchImpl.calls[1].body, { ceremony: 'c2', response: { id: 'get-credential' } });

  var unknown = await Account.signIn(Account.client(fakeFetch(Object.assign({ 'POST /api/auth/signin/finish': { status: 401, json: { error: 'sign_in_failed' } } }, begun))), fakePasskeys());
  assert.match(unknown.message, /recovery code/i);
  var busy = await Account.signIn(Account.client(fakeFetch({ 'POST /api/auth/signin/begin': { status: 429, json: { error: 'too_many_requests' } } })), fakePasskeys());
  assert.match(busy.message, /too many/i);
  var away = await Account.signIn(Account.client(fakeFetch({ 'POST /api/auth/signin/begin': new TypeError('offline') })), fakePasskeys());
  assert.match(away.message, /reach/i);
});

test('recover: a code signs in and says how many are left; a wrong or empty code does not', async function () {
  var user = { id: 'u1', name: 'Owner', admin: false };
  var fetchImpl = fakeFetch({ 'POST /api/auth/recover': { status: 200, json: { user: user, codesLeft: 9 } } });
  assert.deepEqual(await Account.recover(Account.client(fetchImpl), ' abcd-efgh '), { ok: true, user: user, codesLeft: 9 });
  assert.deepEqual(fetchImpl.calls[0].body, { code: 'abcd-efgh' });
  var wrong = await Account.recover(Account.client(fakeFetch({ 'POST /api/auth/recover': { status: 401, json: { error: 'recovery_failed' } } })), 'x');
  assert.match(wrong.message, /recovery code/i);
  var none = fakeFetch({});
  assert.equal((await Account.recover(Account.client(none), '  ')).ok, false);
  assert.equal(none.calls.length, 0);
});

test('sign out, and the admin makes, lists and revokes invitations', async function () {
  var list = [{ id: 'i1', admin: false, state: 'pending', expiresAt: Date.UTC(2026, 11, 20, 12) }];
  var fetchImpl = fakeFetch({
    'POST /api/auth/signout': { status: 200, json: { signedOut: true } },
    'POST /api/invitations': { status: 201, json: { url: 'https://keepwriti.ng/#invite=t', admin: true, expiresAt: 1 } },
    'GET /api/invitations': { status: 200, json: { invitations: list } },
    'DELETE /api/invitations/invitation?id=a%2Fb': { status: 200, json: { revoked: true } }
  });
  var api = Account.client(fetchImpl);
  assert.deepEqual(await Account.signOut(api), { ok: true, signedOut: true });
  assert.deepEqual(await Account.invite(api, true), { ok: true, url: 'https://keepwriti.ng/#invite=t', admin: true, expiresAt: 1 });
  assert.deepEqual(fetchImpl.calls[1].body, { admin: true });
  await Account.invite(api, 'yes');
  assert.deepEqual(fetchImpl.calls[2].body, { admin: false }, 'only true makes an admin');
  assert.deepEqual(await Account.invitations(api), { ok: true, invitations: list });
  assert.deepEqual(await Account.revoke(api, 'a/b'), { ok: true, revoked: true });

  var refused = await Account.invite(Account.client(fakeFetch({ 'POST /api/invitations': { status: 403, json: { error: 'admin_only' } } })), false);
  assert.match(refused.message, /admin/i);
  var gone = await Account.invitations(Account.client(fakeFetch({ 'GET /api/invitations': { status: 401, json: { error: 'not_signed_in' } } })));
  assert.match(gone.message, /signed out/i);
  assert.equal(gone.signedOut, true, 'an ended session is known as one, so the page signs out the one way and says it with the sign-in (HO-02)');
  assert.equal(refused.signedOut, false);
  var kept = await Account.revoke(Account.client(fakeFetch({ 'DELETE /api/invitations/invitation?id=x': { status: 409, json: { error: 'invitation_used' } } })), 'x');
  assert.match(kept.message, /used/i);
});

test('every failure has words: the server\'s codes, an unknown code, and an answer that is not JSON', function () {
  ['ceremony_expired', 'name_required', 'invitation_invalid', 'sign_in_failed', 'recovery_failed', 'registration_failed', 'admin_only', 'not_signed_in', 'invitation_used', 'too_many_requests']
    .forEach(function (code) { assert.ok(Account.failure({ status: 400, json: { error: code } }).length > 10, code); });
  assert.match(Account.failure({ status: 429, json: null }), /too many/i);
  assert.match(Account.failure({ status: 500, json: { error: 'internal' } }), /500/);
  assert.match(Account.failure({ status: 502, json: null }), /502/);
  assert.match(Account.failure({ status: 0, json: null }), /reach/i);
});

test('HE-05: the codes as a text file named for the site and the writer, saying what they are for and when they were made', function () {
  var made = new Date(2026, 11, 23, 9).getTime();
  var file = Account.codesFile(['AAAA-BBBB', 'CCCC-DDDD'], { name: 'Hazel Marsh', host: 'Write.Example:8443', now: made });
  assert.equal(file.name, 'write-on-recovery-codes-write.example-hazel-marsh.txt');
  assert.equal(file.text, 'drafti.ng recovery codes\nFor Hazel Marsh at Write.Example:8443\nMade 23 Dec 2026\n\n' +
    'Each code signs you in once if you lose your passkey. Keep them somewhere safe: anyone who has one can sign in as you.\n\n' +
    '1. AAAA-BBBB\n2. CCCC-DDDD\n');
  assert.deepEqual(file.lines, ['For Hazel Marsh at Write.Example:8443', 'Made 23 Dec 2026']);
  assert.equal(Account.codesFile(['A'], { name: ' Zoë / <b> ', host: '', now: made }).name, 'write-on-recovery-codes-zoe-b.txt', 'a name a file can have, wherever it is saved');
  assert.equal(Account.codesFile(['A'], { name: '', host: 'w.example', now: made }).name, 'write-on-recovery-codes-w.example.txt');
  assert.match(Account.codesFile(['A'], { name: '', host: '', now: made }).text, /^drafti.ng recovery codes\nMade 23 Dec 2026\n/);
});

test('the codes as text to copy, and the invitations as rows', function () {
  assert.equal(Account.codesText(['A', 'B']), 'drafti.ng recovery codes (each works once)\n\nA\nB\n');
  var at = new Date(2026, 11, 20, 12).getTime();
  var made = new Date(2026, 11, 13, 9, 5).toISOString();
  var rows = Account.invitationRows([
    { id: 'p', admin: true, state: 'pending', createdAt: made, expiresAt: at },
    { id: 'q', admin: false, state: 'pending', createdAt: new Date(2026, 11, 13, 14, 30).toISOString(), expiresAt: at },
    { id: 'u', admin: false, state: 'used', usedBy: 'Writer', createdAt: made, usedAt: at },
    { id: 'n', admin: false, state: 'used', usedBy: null, usedAt: at },
    { id: 'e', admin: false, state: 'expired', createdAt: made, expiresAt: at },
    { id: 'o', admin: false, state: 'pending', expiresAt: at }
  ], { p: 'https://w.example/#invite=one', u: 'https://w.example/#invite=used', e: 'https://w.example/#invite=late' }, new Date(2026, 11, 13, 15));
  // HO-03: waiting rows are told apart by when each was made, and only a waiting one whose link this session holds can be copied.
  assert.deepEqual(rows, [
    { id: 'p', label: 'Admin invitation', detail: 'made today at 09:05; waiting; expires 20 Dec 2026', canRevoke: true, canCopy: true },
    { id: 'q', label: 'Invitation', detail: 'made today at 14:30; waiting; expires 20 Dec 2026', canRevoke: true, canCopy: false },
    { id: 'u', label: 'Invitation', detail: 'used by Writer on 20 Dec 2026', canRevoke: false, canCopy: false },
    { id: 'n', label: 'Invitation', detail: 'used by a deleted account on 20 Dec 2026', canRevoke: false, canCopy: false },
    { id: 'e', label: 'Invitation', detail: 'made today at 09:05; expired 20 Dec 2026', canRevoke: true, canCopy: false },
    { id: 'o', label: 'Invitation', detail: 'waiting; expires 20 Dec 2026', canRevoke: true, canCopy: false }
  ]);
  assert.equal(Account.invitationRows([{ id: 'p', admin: false, state: 'pending', expiresAt: at }])[0].canCopy, false);
  assert.match(Account.invitationRows([{ id: 'p', admin: false, state: 'pending', createdAt: made, expiresAt: at }], {}, new Date(2026, 11, 15, 8))[0].detail, /^made 13 Dec at 09:05; waiting/, 'on a later day it names the day');
  assert.deepEqual(Account.invitationRows(undefined), []);
});

// WebAuthn's JSON forms: the browser's own parse/toJSON when it has them, base64url by hand (src/bytes.js) when not.
function bytes(text) { return new Uint8Array(Array.from(text).map(function (c) { return c.charCodeAt(0); })); }

test('creation and request options use the browser\'s parsers when it has them', function () {
  var PKC = {
    parseCreationOptionsFromJSON: function (j) { return { parsed: 'create', j: j }; },
    parseRequestOptionsFromJSON: function (j) { return { parsed: 'get', j: j }; }
  };
  assert.deepEqual(Account.creationOptions({ a: 1 }, PKC), { parsed: 'create', j: { a: 1 } });
  assert.deepEqual(Account.requestOptions({ a: 2 }, PKC), { parsed: 'get', j: { a: 2 } });
});

test('without the parsers, the challenge, user id and credential ids become bytes', function () {
  var made = Account.creationOptions({ challenge: 'aGk', rp: { id: 'localhost' }, user: { id: 'aGk_Pg', name: 'Owner' }, excludeCredentials: [{ id: 'aGk', type: 'public-key', transports: ['internal'] }] }, undefined);
  assert.equal(new Uint8Array(made.challenge).length, 2);
  assert.equal(made.user.name, 'Owner');
  assert.equal(new Uint8Array(made.user.id).length, 4);
  assert.deepEqual(made.excludeCredentials[0].transports, ['internal']);
  assert.equal(new Uint8Array(made.excludeCredentials[0].id).length, 2);
  assert.deepEqual(made.rp, { id: 'localhost' });

  var asked = Account.requestOptions({ challenge: 'aGk', rpId: 'localhost', allowCredentials: [{ id: 'aGk', type: 'public-key' }] }, {});
  assert.equal(new Uint8Array(asked.challenge).length, 2);
  assert.equal(new Uint8Array(asked.allowCredentials[0].id).length, 2);
  var bare = Account.requestOptions({ challenge: 'aGk' }, {});
  assert.equal(bare.allowCredentials, undefined);
});

test('a credential becomes JSON through its own toJSON, or by hand for a new or a used passkey', function () {
  assert.deepEqual(Account.credentialJson({ toJSON: function () { return { own: true }; } }), { own: true });
  var b = bytes('hi').buffer;
  var created = Account.credentialJson({
    id: 'aGk', rawId: b, type: 'public-key', authenticatorAttachment: 'platform',
    getClientExtensionResults: function () { return { credProps: { rk: true } }; },
    response: { clientDataJSON: b, attestationObject: b, getTransports: function () { return ['internal']; } }
  });
  assert.deepEqual(created, {
    id: 'aGk', rawId: 'aGk', type: 'public-key', authenticatorAttachment: 'platform', clientExtensionResults: { credProps: { rk: true } },
    response: { clientDataJSON: 'aGk', attestationObject: 'aGk', transports: ['internal'] }
  });
  var used = Account.credentialJson({ id: 'aGk', rawId: b, type: 'public-key', response: { clientDataJSON: b, authenticatorData: b, signature: b, userHandle: null } });
  assert.deepEqual(used.response, { clientDataJSON: 'aGk', authenticatorData: 'aGk', signature: 'aGk', userHandle: null });
  assert.deepEqual(used.clientExtensionResults, {});
  assert.equal(used.authenticatorAttachment, null);
  var handled = Account.credentialJson({ id: 'x', rawId: b, type: 'public-key', response: { clientDataJSON: b, authenticatorData: b, signature: b, userHandle: b } });
  assert.equal(handled.response.userHandle, 'aGk');
  var noTransports = Account.credentialJson({ id: 'x', rawId: b, type: 'public-key', response: { clientDataJSON: b, attestationObject: b } });
  assert.deepEqual(noTransports.response.transports, []);
});

test('passkeys(): the browser\'s credentials with the options parsed and the answer as JSON; none means a clear failure', async function () {
  var asked = [];
  var credentials = {
    create: function (o) { asked.push(o); return Promise.resolve({ toJSON: function () { return { made: true }; } }); },
    get: function (o) { asked.push(o); return Promise.resolve({ toJSON: function () { return { used: true }; } }); }
  };
  var PKC = { parseCreationOptionsFromJSON: function (j) { return { c: j }; }, parseRequestOptionsFromJSON: function (j) { return { r: j }; } };
  var keys = Account.passkeys(credentials, PKC);
  assert.deepEqual(await keys.create({ a: 1 }), { made: true });
  assert.deepEqual(await keys.get({ b: 2 }), { used: true });
  assert.deepEqual(asked, [{ publicKey: { c: { a: 1 } } }, { publicKey: { r: { b: 2 } } }]);

  var none = Account.passkeys(undefined, undefined);
  await assert.rejects(none.create({}), { name: 'NotSupportedError' });
  await assert.rejects(none.get({}), { name: 'NotSupportedError' });
  var result = await Account.signIn(Account.client(fakeFetch({ 'POST /api/auth/signin/begin': { status: 200, json: { ceremony: 'c', options: {} } } })), none);
  assert.match(result.message, /can.t use passkeys/i);
});

// Account settings (W8p): the person's passkeys, new recovery codes, signing out everywhere, the
// export and deleting the account, each through the server's account API (server/README.md,
// "Account and admin").

test('the account settings are read from /api/account', async function () {
  var summary = { user: { id: 'u', name: 'Ann', admin: false }, passkeys: [{ id: 'p1', createdAt: 1, usedAt: null }], recoveryCodesLeft: 7 };
  var api = Account.client(fakeFetch({ 'GET /api/account': { status: 200, json: summary } }));
  assert.deepEqual(await Account.settings(api), Object.assign({ ok: true }, summary));
  var down = Account.client(fakeFetch({ 'GET /api/account': new TypeError('offline') }));
  assert.deepEqual(await Account.settings(down), { ok: false, message: Account.failure({ status: 0 }), signedOut: false, offline: true });
});

test('a 401 from any settings call says the person was signed out', async function () {
  var gone = { status: 401, json: { error: 'not_signed_in' } };
  var api = Account.client(fakeFetch({
    'GET /api/account': gone,
    'DELETE /api/account/passkey?id=p1': gone,
    'POST /api/account/recovery-codes': gone,
    'POST /api/account/signout-everywhere': gone,
    'DELETE /api/account': gone
  }));
  var results = [await Account.settings(api), await Account.removePasskey(api, 'p1'), await Account.newRecoveryCodes(api),
    await Account.signOutEverywhere(api), await Account.deleteAccount(api, 'Ann')];
  results.forEach(function (r) {
    assert.equal(r.ok, false);
    assert.equal(r.signedOut, true);
    assert.match(r.message, /signed out/);
  });
});

test('removing a passkey names it in the query, and the last one is refused in words', async function () {
  var fetchImpl = fakeFetch({
    'DELETE /api/account/passkey?id=a%2Fb%3D': { status: 200, json: { passkeys: 1 } },
    'DELETE /api/account/passkey?id=last': { status: 409, json: { error: 'last_passkey' } }
  });
  var api = Account.client(fetchImpl);
  assert.deepEqual(await Account.removePasskey(api, 'a/b='), { ok: true, passkeys: 1 });
  assert.equal(fetchImpl.calls[0].init.headers['X-Write-On'], '1');
  var last = await Account.removePasskey(api, 'last');
  assert.equal(last.ok, false);
  assert.equal(last.signedOut, false);
  assert.match(last.message, /only passkey/);
});

test('new recovery codes come back once, to be shown and not kept', async function () {
  var codes = ['FAKE-CODE-0001', 'FAKE-CODE-0002'];
  var fetchImpl = fakeFetch({ 'POST /api/account/recovery-codes': { status: 200, json: { recoveryCodes: codes } } });
  assert.deepEqual(await Account.newRecoveryCodes(Account.client(fetchImpl)), { ok: true, recoveryCodes: codes });
  assert.deepEqual(fetchImpl.calls[0].body, {});
});

test('signing out everywhere posts once and says how many sessions ended', async function () {
  var fetchImpl = fakeFetch({ 'POST /api/account/signout-everywhere': { status: 200, json: { signedOut: 3 } } });
  assert.deepEqual(await Account.signOutEverywhere(Account.client(fetchImpl)), { ok: true, signedOut: 3 });
});

test('deleting the account sends the name as typed (trimmed), and asks for it when empty', async function () {
  var seen = [];
  var api = Account.client(function (route, init) {
    seen.push(JSON.parse(init.body));
    var answers = [{ status: 200, json: { deleted: true } }, { status: 409, json: { error: 'last_admin' } }, { status: 400, json: { error: 'confirm_required' } }];
    var a = answers[seen.length - 1];
    return Promise.resolve({ status: a.status, text: function () { return Promise.resolve(JSON.stringify(a.json)); } });
  });
  assert.deepEqual(await Account.deleteAccount(api, '  Ann '), { ok: true, deleted: true });
  assert.deepEqual(seen[0], { confirm: 'Ann' });
  assert.match((await Account.deleteAccount(api, 'Ann')).message, /only admin/);
  assert.match((await Account.deleteAccount(api, 'Anne')).message, /your name/);
  var empty = await Account.deleteAccount(api, '   ');
  assert.equal(empty.ok, false);
  assert.match(empty.message, /your name/);
  assert.equal(seen.length, 3, 'an empty name is never sent');
});

test('the delete button waits for the account\'s name, exactly', function () {
  assert.equal(Account.namesAccount(' Ann ', { name: 'Ann' }), true);
  assert.equal(Account.namesAccount('ann', { name: 'Ann' }), false);
  assert.equal(Account.namesAccount('', { name: 'Ann' }), false);
  assert.equal(Account.namesAccount('Ann', null), false);
});

test('the export is a plain link to the server\'s download', function () {
  assert.equal(Account.EXPORT_ROUTE, '/api/account/export');
});

test('passkeys are listed by when they were made and last used, never by their ids', function () {
  var day = Date.UTC(2026, 11, 12, 12);
  var rows = Account.passkeyRows([
    { id: 'cred-1', createdAt: day, usedAt: day + 86400000 },
    { id: 'cred-2', createdAt: day, usedAt: null }
  ]);
  assert.deepEqual(rows.map(function (r) { return r.id; }), ['cred-1', 'cred-2']);
  assert.equal(rows[0].label, 'Passkey 1');
  assert.equal(rows[0].name, '');
  assert.match(rows[0].detail, /^made 1\d Dec 2026; last used 1\d Dec 2026$/);
  assert.match(rows[1].detail, /^made 1\d Dec 2026; not used yet$/);
  rows.forEach(function (r) { assert.equal(r.detail.indexOf('cred'), -1); });
  assert.equal(rows[0].canRemove, true);
  assert.deepEqual(Account.passkeyRows(undefined), []);
  assert.equal(Account.passkeyRows([{ id: 'only', createdAt: day, usedAt: day }])[0].canRemove, false, 'the only passkey stays');
});

test('the recovery codes left are said in words', function () {
  assert.match(Account.codesLeftText(0), /No recovery codes left/);
  assert.equal(Account.codesLeftText(1), '1 recovery code left.');
  assert.equal(Account.codesLeftText(10), '10 recovery codes left.');
});

// Adding a passkey on this device (W8q): begin, make the passkey, finish, as registration does but
// signed in. A cancel says nothing; every other failure is said in words, and a 401 signs the page out.

test('a passkey is added: begin, make it with the options, finish with its JSON', async function () {
  var fetchImpl = fakeFetch({
    'POST /api/auth/passkeys/begin': { status: 200, json: { ceremony: 'c1', options: { challenge: 'x' } } },
    'POST /api/auth/passkeys/finish': { status: 200, json: { passkeys: 3 } }
  });
  var keys = fakePasskeys();
  var r = await Account.addPasskey(Account.client(fetchImpl), keys);
  assert.deepEqual(r, { ok: true, passkeys: 3 });
  assert.deepEqual(keys.seen, [{ kind: 'create', options: { challenge: 'x' } }]);
  assert.deepEqual(fetchImpl.calls[1].body, { ceremony: 'c1', response: { id: 'create-credential' } });
  assert.equal(fetchImpl.calls[0].init.headers['X-Write-On'], '1');
});

test('adding a passkey: a cancel shows nothing, and each other failure is said', async function () {
  var begun = { 'POST /api/auth/passkeys/begin': { status: 200, json: { ceremony: 'c', options: {} } } };
  var cancelled = await Account.addPasskey(Account.client(fakeFetch(begun)), fakePasskeys('NotAllowedError'));
  assert.deepEqual(cancelled, { ok: false, message: '', cancelled: true, signedOut: false });

  var none = await Account.addPasskey(Account.client(fakeFetch(begun)), Account.passkeys(undefined, undefined));
  assert.match(none.message, /can.t use passkeys/i);
  assert.equal(none.signedOut, false);

  var here = await Account.addPasskey(Account.client(fakeFetch(begun)), fakePasskeys('InvalidStateError'));
  assert.match(here.message, /already has a passkey/);

  var late = await Account.addPasskey(Account.client(fakeFetch(Object.assign({ 'POST /api/auth/passkeys/finish': { status: 400, json: { error: 'ceremony_expired' } } }, begun))), fakePasskeys());
  assert.deepEqual(late, { ok: false, message: 'That took too long. Try again.', signedOut: false });

  var busy = await Account.addPasskey(Account.client(fakeFetch({ 'POST /api/auth/passkeys/begin': { status: 429, json: { error: 'too_many_requests' } } })), fakePasskeys());
  assert.match(busy.message, /Too many tries/);

  var gone = await Account.addPasskey(Account.client(fakeFetch({ 'POST /api/auth/passkeys/begin': { status: 401, json: { error: 'not_signed_in' } } })), fakePasskeys());
  assert.equal(gone.signedOut, true);
  assert.match(gone.message, /signed out/);
});

test('the account in Settings says who is signed in, and its button opens the account (slice U10; U1 took the name off the top bar)', function () {
  assert.deepEqual(Account.button(null), { text: 'Sign in', who: 'No one is signed in on this device.', title: 'Your drafti.ng account: sign in, sign out, account settings, invitations' });
  assert.deepEqual(Account.button({ name: 'Owner' }), { text: 'Account settings', who: 'Signed in as Owner.', title: 'Your drafti.ng account: sign out, account settings, invitations' });
});

// Slice DR12 (issue #21, design review 2, finding 9): while the page knows it is offline, the
// account's status says nothing of it: the sync line already does, once.
test('an unreachable server is marked offline, and the status leaves it to the sync line while the page knows', async function () {
  var down = Account.client(function () { return Promise.reject(new TypeError('Failed to fetch')); });
  var r = await Account.invitations(down);
  assert.equal(r.ok, false);
  assert.equal(r.offline, true);
  assert.equal(Account.statusFor(r, true), '');
  assert.equal(Account.statusFor(r, false), 'Can’t reach drafti.ng’s server. Check the connection and try again.');
  var refused = { ok: false, message: 'Only an admin can do that.' };
  assert.equal(Account.statusFor(refused, true), 'Only an admin can do that.');
});

test('answer reads a call once: ok with its json, or why not (offline, signed out, the server\'s code)', function () {
  assert.deepEqual(Account.answer({ status: 200, json: { a: 1 } }, 200), { ok: true, json: { a: 1 } });
  assert.deepEqual(Account.answer({ status: 201, json: { b: 2 } }, 201), { ok: true, json: { b: 2 } });
  assert.deepEqual(Account.answer({ status: 0, json: null }, 200), { ok: false, offline: true, signedOut: false, code: '' });
  assert.deepEqual(Account.answer({ status: 401, json: { error: 'signed_out' } }, 200), { ok: false, offline: false, signedOut: true, code: 'signed_out' });
  assert.deepEqual(Account.answer({ status: 429, json: { error: 'too_many_requests' } }, 200), { ok: false, offline: false, signedOut: false, code: 'too_many_requests' });
  assert.deepEqual(Account.answer({ status: 200, json: null }, 200), { ok: false, offline: false, signedOut: false, code: '' });
  assert.deepEqual(Account.answer({ status: 500, json: null }, 200), { ok: false, offline: false, signedOut: false, code: '' });
});

test('failureWith says each module\'s own words: 401 signed out, 0 offline, anything else its other', function () {
  var failure = Account.failureWith({ offline: 'OFF', signedOut: 'OUT', other: 'ELSE' });
  assert.deepEqual(failure({ status: 401, json: null }), { ok: false, signedOut: true, message: 'OUT' });
  assert.deepEqual(failure({ status: 0, json: null }), { ok: false, signedOut: false, message: 'OFF' });
  assert.deepEqual(failure({ status: 500, json: { error: 'x' } }), { ok: false, signedOut: false, message: 'ELSE' });
  assert.deepEqual(failure({ status: 200, json: {} }), { ok: false, signedOut: false, message: 'ELSE' });
});

test('answer takes one status or a list of them', function () {
  assert.equal(Account.answer({ status: 201, json: { a: 1 } }, [200, 201]).ok, true);
  assert.equal(Account.answer({ status: 200, json: { a: 1 } }, [200, 201]).ok, true);
  assert.equal(Account.answer({ status: 202, json: { a: 1 } }, [200, 201]).ok, false);
});

test('halt names what ends a pass: offline, signed out, or nothing', function () {
  assert.equal(Account.halt({ status: 0, json: null }), 'offline');
  assert.equal(Account.halt({ status: 401, json: null }), 'signedOut');
  assert.equal(Account.halt({ status: 500, json: null }), null);
  assert.equal(Account.halt({ status: 200, json: {} }), null);
});

test('failureWith reads codes: the module\'s own table, its rate-limit words, and a generic fallback by status', function () {
  var failure = Account.failureWith({
    offline: 'OFF', rateLimited: 'SLOW', codes: { gone: 'GONE', not_signed_in: 'OUT' },
    other: function (status) { return 'ELSE ' + status; }
  });
  assert.deepEqual(failure({ status: 0, json: null }), { ok: false, signedOut: false, message: 'OFF' });
  assert.deepEqual(failure({ status: 404, json: { error: 'gone' } }), { ok: false, signedOut: false, message: 'GONE' });
  assert.deepEqual(failure({ status: 401, json: { error: 'not_signed_in' } }), { ok: false, signedOut: true, message: 'OUT' });
  assert.deepEqual(failure({ status: 401, json: null }), { ok: false, signedOut: true, message: 'ELSE 401' });
  assert.deepEqual(failure({ status: 429, json: null }), { ok: false, signedOut: false, message: 'SLOW' });
  assert.deepEqual(failure({ status: 500, json: { error: 'odd' } }), { ok: false, signedOut: false, message: 'ELSE 500' });
  var fixed = Account.failureWith({ offline: 'OFF', signedOut: 'IN', codes: { gone: 'GONE' }, other: 'ELSE' });
  assert.deepEqual(fixed({ status: 401, json: { error: 'gone' } }), { ok: false, signedOut: true, message: 'IN' });
  assert.deepEqual(fixed({ status: 404, json: { error: 'gone' } }), { ok: false, signedOut: false, message: 'GONE' });
});

test('expect gives { ok, <field> } for an answer of 200 carrying the field, else the module\'s failure', function () {
  var expect = Account.expect('keys', function (r) { return { ok: false, status: r.status }; });
  assert.deepEqual(expect({ status: 200, json: { keys: [1], more: 2 } }), { ok: true, keys: [1] });
  assert.deepEqual(expect({ status: 200, json: { other: 1 } }), { ok: false, status: 200 });
  assert.deepEqual(expect({ status: 500, json: null }), { ok: false, status: 500 });
});

test('postBinary reads a 200 as bytes and anything else as JSON, with the same headers; offline is status 0', async function () {
  var seen = null;
  function res(status, text) {
    return { status: status, text: function () { return Promise.resolve(text); }, arrayBuffer: function () { return Promise.resolve(Uint8Array.from(Buffer.from(text)).buffer); } };
  }
  var api = Account.client(function (route, init) { seen = { route: route, init: init }; return Promise.resolve(res(200, '%PDF')); });
  var got = await api.postBinary('/api/pdf', { tex: 'x' });
  assert.equal(seen.route, '/api/pdf');
  assert.equal(seen.init.method, 'POST');
  assert.equal(seen.init.headers['X-Write-On'], '1');
  assert.equal(seen.init.credentials, 'same-origin');
  assert.deepEqual(JSON.parse(seen.init.body), { tex: 'x' });
  assert.equal(got.status, 200);
  assert.equal(Buffer.from(got.bytes).toString(), '%PDF');
  var failed = await Account.client(function () { return Promise.resolve(res(422, '{"error":"latex_failed"}')); }).postBinary('/api/pdf', {});
  assert.deepEqual(failed, { status: 422, json: { error: 'latex_failed' }, bytes: null });
  var offline = await Account.client(function () { return Promise.reject(new Error('x')); }).postBinary('/api/pdf', {});
  assert.deepEqual(offline, { status: 0, json: null, bytes: null });
});

// H2 of stream #259 (ADR 0050): the invitation checked on arrival (HO-08), passkeys named by their
// writer (HO-09) and the save status's line while signed out on the hosted app (HO-05).

test('a link is read as an invitation, a damaged one, or neither (HO-08)', function () {
  assert.equal(Account.invitationLink('#invite=Abc_def-1234567890xyz'), 'whole');
  assert.equal(Account.invitationLink('#invite=short'), 'damaged');
  assert.equal(Account.invitationLink('#invite='), 'damaged');
  assert.equal(Account.invitationLink('#invite=Abc_def-1234567890xyz and more'), 'damaged');
  assert.equal(Account.invitationLink('#other=Abc_def-1234567890xyz'), 'none');
  assert.equal(Account.invitationLink(''), 'none');
  assert.equal(Account.invitationLink(undefined), 'none');
});

var TOKEN = 'Abc_def-1234567890xyz';

test('arriving with a live invitation opens the join form; the token goes in a POST body, never an address', async function () {
  var fetchImpl = fakeFetch({ 'POST /api/invitations/check': { status: 200, json: { live: true } } });
  var arrived = await Account.arrive(Account.client(fetchImpl), '#invite=' + TOKEN);
  assert.deepEqual(arrived, { open: true, invitation: TOKEN, message: '' });
  assert.deepEqual(fetchImpl.calls.map(function (c) { return [c.key, c.body]; }), [['POST /api/invitations/check', { invitation: TOKEN }]]);
  assert.equal(fetchImpl.calls[0].init.headers['X-Write-On'], '1');
});

test('arriving with a dead invitation says so at once, with no form', async function () {
  var fetchImpl = fakeFetch({ 'POST /api/invitations/check': { status: 200, json: { live: false } } });
  assert.deepEqual(await Account.arrive(Account.client(fetchImpl), '#invite=' + TOKEN), {
    open: true, invitation: null, message: 'This invitation has been used, revoked or has expired. Ask for a new one.'
  });
});

test('a damaged link says it is incomplete, and asks the server nothing', async function () {
  var fetchImpl = fakeFetch({});
  assert.deepEqual(await Account.arrive(Account.client(fetchImpl), '#invite=Abc'), {
    open: true, invitation: null, message: 'This invitation link is incomplete. Ask for it again.'
  });
  assert.equal(fetchImpl.calls.length, 0);
});

test('a link without an invitation opens nothing and asks nothing', async function () {
  var fetchImpl = fakeFetch({});
  assert.deepEqual(await Account.arrive(Account.client(fetchImpl), '#elsewhere'), { open: false, invitation: null, message: '' });
  assert.equal(fetchImpl.calls.length, 0);
});

test('when the check can\'t be made (offline, limited, an older server) the form shows as before: joining still checks', async function () {
  var answers = [new TypeError('Failed to fetch'), { status: 429, json: { error: 'too_many_requests' } }, { status: 404, json: { error: 'not_found' } }, { status: 200, json: { alive: 'yes' } }];
  for (var i = 0; i < answers.length; i += 1) {
    var arrived = await Account.arrive(Account.client(fakeFetch({ 'POST /api/invitations/check': answers[i] })), '#invite=' + TOKEN);
    assert.deepEqual(arrived, { open: true, invitation: TOKEN, message: '' }, String(i));
  }
});

test('a passkey is added with the name its writer gave it, trimmed; without one, no label is sent (HO-09)', async function () {
  var routes = {
    'POST /api/auth/passkeys/begin': { status: 200, json: { ceremony: 'c1', options: { challenge: 'x' } } },
    'POST /api/auth/passkeys/finish': { status: 200, json: { passkeys: 2 } }
  };
  var named = fakeFetch(routes);
  await Account.addPasskey(Account.client(named), fakePasskeys(), '  MacBook ');
  assert.deepEqual(named.calls[0].body, { label: 'MacBook' });
  var bare = fakeFetch(routes);
  await Account.addPasskey(Account.client(bare), fakePasskeys(), '   ');
  assert.deepEqual(bare.calls[0].body, {});
  var long = await Account.addPasskey(Account.client(fakeFetch({ 'POST /api/auth/passkeys/begin': { status: 400, json: { error: 'bad_label' } } })), fakePasskeys(), 'x'.repeat(41));
  assert.deepEqual(long, { ok: false, message: 'A passkey’s name is one line of up to 40 characters.', signedOut: false });
});

test('a passkey is renamed with PUT, by its id; a refusal is said in words, a 401 signs the page out', async function () {
  var fetchImpl = fakeFetch({ 'PUT /api/account/passkey?id=cred%2F1': { status: 200, json: { passkey: { id: 'cred/1', label: 'Phone' } } } });
  var r = await Account.renamePasskey(Account.client(fetchImpl), 'cred/1', ' Phone ');
  assert.deepEqual(r, { ok: true, passkey: { id: 'cred/1', label: 'Phone' } });
  assert.deepEqual(fetchImpl.calls[0].body, { label: 'Phone' });
  var bad = await Account.renamePasskey(Account.client(fakeFetch({ 'PUT /api/account/passkey?id=a': { status: 400, json: { error: 'bad_label' } } })), 'a', 'x');
  assert.equal(bad.message, 'A passkey’s name is one line of up to 40 characters.');
  var gone = await Account.renamePasskey(Account.client(fakeFetch({ 'PUT /api/account/passkey?id=a': { status: 401, json: { error: 'not_signed_in' } } })), 'a', 'x');
  assert.equal(gone.signedOut, true);
});

test('a named passkey is listed by its name, an unnamed one by its number; the question before removing names it', function () {
  var day = Date.UTC(2026, 11, 12, 12);
  var rows = Account.passkeyRows([
    { id: 'a', label: 'MacBook', createdAt: day, usedAt: null },
    { id: 'b', label: '', createdAt: day, usedAt: null },
    { id: 'c', createdAt: day, usedAt: null }
  ]);
  assert.deepEqual(rows.map(function (r) { return [r.label, r.name]; }), [['MacBook', 'MacBook'], ['Passkey 2', ''], ['Passkey 3', '']]);
  assert.equal(Account.removePasskeyQuestion(rows[0]), 'Remove “MacBook”? The device or password manager that holds it won’t sign you in any more, and every device but this one is signed out.');
  assert.equal(Account.removePasskeyQuestion(rows[1]), 'Remove Passkey 2 (made 12 Dec 2026; not used yet)? The device or password manager that holds it won’t sign you in any more, and every device but this one is signed out.');
});

test('signed out on the hosted app, a saved draft\'s line says it is on this device only, and offers to sign in (HO-05)', function () {
  var saved = { state: 'saved', at: 1 };
  var calm = { tone: 'calm' };
  assert.deepEqual(Account.saveLine({ hosted: true, user: null }, saved, calm), { text: 'Saved on this device only', action: 'Sign in to sync' });
  assert.equal(Account.saveLine({ hosted: false, user: null }, saved, calm), null, 'the offline page and the desktop app say nothing of accounts');
  assert.equal(Account.saveLine({ hosted: true, user: { name: 'Ada' } }, saved, calm), null, 'signed in');
  assert.deepEqual(Account.saveLine({ hosted: true, user: null }, { state: 'saving' }, calm), { text: 'Saving…', action: 'Sign in to sync' }, 'the offer stays while a save is under way');
  assert.equal(Account.saveLine({ hosted: true, user: null }, { state: 'recovery' }, calm), null);
  assert.equal(Account.saveLine({ hosted: true, user: null }, { state: 'failed' }, { tone: 'needs' }), null, 'a failed save keeps its own words');
  assert.equal(Account.saveLine({ hosted: true, user: null }, saved, { tone: 'needs' }), null, 'what the sync needs comes first');
  assert.equal(Account.saveLine({ hosted: true, user: null }, undefined, undefined), null);
});

// H4 of stream #259 (the owner's choices of 24 December 2026): where a sign-in or join failure is said
// and what it says to do next (HO-07 C), the name to type before deleting and the mismatch as it is typed
// (HO-10 B), and what deleting takes with it (HO-11 B).

test('a failure names the field it is about, so the page can say it there (HO-07)', async function () {
  var none = Account.client(fakeFetch({}));
  var noName = await Account.register(none, fakePasskeys(), 'tok', '  ');
  assert.equal(noName.field, 'name');
  assert.equal(noName.message, 'Type your name, then press “Make a passkey and join”.');
  var noCode = await Account.recover(none, '');
  assert.equal(noCode.field, 'code');
  var bad = await Account.recover(Account.client(fakeFetch({ 'POST /api/auth/recover': { status: 401, json: { error: 'recovery_failed' } } })), 'NOPE');
  assert.equal(bad.field, 'code');
  assert.match(bad.message, /doesn’t work\. Check it against your list, or try the next one: each works once\./);
  var served = await Account.register(Account.client(fakeFetch({ 'POST /api/auth/register/begin': { status: 400, json: { error: 'name_required' } } })), fakePasskeys(), 'tok', 'Me');
  assert.equal(served.field, 'name', 'the server\'s own refusal of the name is the same failure');
  var limited = await Account.recover(Account.client(fakeFetch({ 'POST /api/auth/recover': { status: 429, json: { error: 'too_many_requests' } } })), 'CODE');
  assert.equal(limited.field, undefined, 'a failure that is about no field names none');
  assert.equal((await Account.recover(Account.client(fakeFetch({ 'POST /api/auth/recover': new Error('down') })), 'CODE')).field, undefined);
});

test('a passkey that was not used says what to do next: by sign-in a recovery code or the other device, by joining to try again (HO-07)', async function () {
  var signin = { 'POST /api/auth/signin/begin': { status: 200, json: { ceremony: 'c', options: {} } } };
  var none = await Account.signIn(Account.client(fakeFetch(signin)), fakePasskeys('NotAllowedError'));
  assert.equal(none.ok, false);
  assert.equal(none.noPasskey, true, 'the page opens the recovery code with it');
  assert.equal(none.message, 'No passkey was used. If this device has none for this site, use a recovery code, or sign in on the device that has it and add a passkey for this one.');
  var odd = await Account.signIn(Account.client(fakeFetch(signin)), fakePasskeys('SecurityError'));
  assert.equal(odd.noPasskey, true);
  assert.match(odd.message, /Try again, or use a recovery code/);
  var join = { 'POST /api/auth/register/begin': { status: 200, json: { ceremony: 'c', options: {} } } };
  var cancelled = await Account.register(Account.client(fakeFetch(join)), fakePasskeys('NotAllowedError'), 'tok', 'Me');
  assert.equal(cancelled.message, 'The passkey wasn’t made: it was cancelled or timed out. Press “Make a passkey and join” to try again.');
  assert.equal(cancelled.field, undefined);
  assert.equal(cancelled.noPasskey, undefined);
});

test('deleting the account: the name to type is in the label, and a wrong one says so as it is typed (HO-10)', function () {
  var hazel = { id: 'u', name: 'Hazel Marsh' };
  assert.equal(Account.confirmLabel(hazel), 'Type Hazel Marsh to confirm');
  assert.equal(Account.confirmHint('', hazel), '', 'nothing typed: the label says what to type');
  assert.equal(Account.confirmHint('   ', hazel), '');
  assert.equal(Account.confirmHint('hazel marsh', hazel), 'Doesn’t match yet');
  assert.equal(Account.confirmHint('Hazel', hazel), 'Doesn’t match yet');
  assert.equal(Account.confirmHint(' Hazel Marsh ', hazel), '');
});

test('deleting the account says the published pages, their index, feed and @name go too (HO-11)', function () {
  var start = 'Delete your account? Everything of it on the server goes: your passkeys, every draft and version';
  assert.equal(Account.deleteQuestion({ handle: 'hazel', pages: [{}, {}, {}] }),
    start + ', and your 3 published pages, your index, its feed and your @name, @hazel: their addresses stop working at once, and no one, you included, can claim the @name again. This can’t be undone.');
  assert.match(Account.deleteQuestion({ handle: 'hazel', pages: [{}] }), /, and your published page, your index, its feed and your @name, @hazel: /);
  assert.match(Account.deleteQuestion({ handle: 'hazel', pages: [] }), /every draft and version, and your index, its feed and your @name, @hazel: their addresses stop working at once, and no one, you included, can claim the @name again\./);
  assert.equal(Account.deleteQuestion({ handle: null, pages: [] }), start + '. This can’t be undone.', 'no @name: nothing was published');
  assert.match(Account.deleteQuestion(null), /, and any published pages with their index, feed and @name: their addresses stop working at once, and no one, you included, can claim the @name again\. This can’t be undone\.$/, 'not known yet: said without a count');
  assert.match(Account.DELETED, /with its drafts and published pages on the server/);
});

/** An API that asks for a passkey again (ADR 0083) until one is used; `finish` is what the check answers. */
function asking(finish) {
  var s = { shown: false, calls: [] };
  s.api = Account.client(function (route, init) {
    s.calls.push(init.method + ' ' + route);
    var made = route === '/api/auth/passkeys/begin' ? { ceremony: 'a1', options: {} } : { done: true };
    var a = s.shown ? [200, made] : [403, { error: 'check_again' }];
    if (route === '/api/auth/check/begin') a = [200, { ceremony: 'c1', options: { challenge: 'x' } }];
    if (route === '/api/auth/check/finish') {
      a = finish || [200, { checked: true }];
      s.shown = a[0] === 200;
    }
    return Promise.resolve({ status: a[0], text: function () { return Promise.resolve(JSON.stringify(a[1])); } });
  });
  return s;
}

function keysThat(get, create) {
  var answer = function (name) { return function () { return name ? Promise.reject(Object.assign(new Error('x'), { name: name })) : Promise.resolve({ id: 'k' }); }; };
  return { get: answer(get), create: answer(create) };
}

test('ADR 0083: asked for a passkey again, a change is made once it is used', async function () {
  var changes = [
    ['DELETE /api/account', function (api) { return Account.deleteAccount(api, 'Ann', keysThat()); }],
    ['DELETE /api/account/passkey?id=p1', function (api) { return Account.removePasskey(api, 'p1', keysThat()); }],
    ['POST /api/account/recovery-codes', function (api) { return Account.newRecoveryCodes(api, keysThat()); }],
    ['POST /api/auth/passkeys/begin', function (api) { return Account.addPasskey(api, keysThat()); }]
  ];
  for (var i = 0; i < changes.length; i += 1) {
    var s = asking();
    assert.equal((await changes[i][1](s.api)).ok, true, changes[i][0]);
    assert.deepEqual(s.calls.slice(0, 4), [changes[i][0], 'POST /api/auth/check/begin', 'POST /api/auth/check/finish', changes[i][0]]);
  }
});

test('ADR 0083: with no passkey used, or one that isn\'t theirs, nothing is changed and the words say so', async function () {
  var cancelled = asking();
  var r = await Account.newRecoveryCodes(cancelled.api, keysThat('NotAllowedError'));
  assert.deepEqual([r.ok, r.signedOut], [false, false]);
  assert.match(r.message, /^Nothing was changed: .*recovery code, add a passkey first/);
  assert.deepEqual(cancelled.calls, ['POST /api/account/recovery-codes', 'POST /api/auth/check/begin'], 'not tried again');
  var wrong = await Account.deleteAccount(asking([403, { error: 'check_failed' }]).api, 'Ann', keysThat());
  assert.deepEqual([wrong.ok, wrong.signedOut], [false, false]);
  assert.match(wrong.message, /isn’t one of this account’s/);
});

test('ADR 0083: a browser that wants a press for each passkey sheet is given one: the new passkey is a press away', async function () {
  var r = await Account.addPasskey(asking().api, keysThat(null, 'NotAllowedError'));
  assert.equal(r.ok, false);
  assert.match(r.message, /Press “Add a passkey” once more/);
  var plain = asking();
  plain.shown = true;
  assert.equal((await Account.addPasskey(plain.api, keysThat(null, 'NotAllowedError'))).message, '', 'a cancel on its own says nothing, as before');
});
