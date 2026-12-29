'use strict';

// Passkeys behind the provider interface (docs/adr/0006, decision 4): begin gives the browser
// its options and keeps a state; finish verifies the answer with SimpleWebAuthn and gives the
// subject, with a commit to run inside the caller's transaction.
var test = require('node:test');
var assert = require('node:assert/strict');
var openDatabase = require('../lib/db.js').openDatabase;
var createPasskeyProvider = require('../lib/provider-passkey.js').createPasskeyProvider;
var createAuthenticator = require('./helpers/authenticator.js').createAuthenticator;

var ORIGIN = 'http://localhost:8080';

function setup() {
  var db = openDatabase(':memory:');
  db.createUser({ id: 'u1', name: 'Ada', admin: false, now: 0 });
  db.addIdentity({ provider: 'passkey', subject: 'c3ViamVjdA', userId: 'u1', now: 0 });
  var provider = createPasskeyProvider({ store: db, origin: ORIGIN, rpId: 'localhost', rpName: 'drafti.ng' });
  return { db: db, provider: provider, device: createAuthenticator(ORIGIN) };
}

async function registered(s) {
  var begun = await s.provider.beginRegistration({ subject: 'c3ViamVjdA', userName: 'Ada', exclude: [] });
  var done = await s.provider.finishRegistration(begun.state, s.device.register(begun.options));
  done.commit(5);
  return done;
}

test('is the provider named passkey', function () {
  assert.equal(setup().provider.name, 'passkey');
});

test('registration asks for a discoverable passkey with user verification, for this site and subject', async function () {
  var s = setup();
  var begun = await s.provider.beginRegistration({ subject: 'c3ViamVjdA', userName: 'Ada', exclude: ['old'] });
  assert.equal(begun.options.rp.id, 'localhost');
  assert.equal(begun.options.rp.name, 'drafti.ng');
  assert.equal(begun.options.user.id, 'c3ViamVjdA');
  assert.equal(begun.options.user.name, 'Ada');
  assert.equal(begun.options.authenticatorSelection.residentKey, 'required');
  assert.equal(begun.options.authenticatorSelection.userVerification, 'required');
  assert.equal(begun.options.attestation, 'none');
  assert.deepEqual(begun.options.excludeCredentials.map(function (c) { return c.id; }), ['old']);
  assert.equal(begun.state.challenge, begun.options.challenge);
});

test('a verified registration gives the subject and, on commit, keeps the passkey\'s public key', async function () {
  var s = setup();
  var done = await registered(s);
  assert.equal(done.subject, 'c3ViamVjdA');
  var kept = s.db.passkeysOf('u1');
  assert.equal(kept.length, 1);
  assert.equal(kept[0].id, s.device.credentials[0].id);
  assert.deepEqual(kept[0].transports, ['internal']);
});

test('a registration for another challenge, origin or site is refused', async function () {
  var s = setup();
  var begun = await s.provider.beginRegistration({ subject: 'c3ViamVjdA', userName: 'Ada', exclude: [] });
  var tweaks = [{ challenge: 'b3RoZXI' }, { origin: 'https://evil.example' }, { rpId: 'evil.example' }];
  for (var i = 0; i < tweaks.length; i += 1) {
    await assert.rejects(s.provider.finishRegistration(begun.state, s.device.register(begun.options, tweaks[i])), { status: 400, code: 'registration_failed' });
  }
  await assert.rejects(s.provider.finishRegistration(begun.state, { id: 'x' }), { status: 400, code: 'registration_failed' });
});

test('sign-in offers any of this site\'s passkeys, verifies the answer and moves the counter on', async function () {
  var s = setup();
  await registered(s);
  var begun = await s.provider.beginSignIn();
  assert.equal(begun.options.rpId, 'localhost');
  assert.equal(begun.options.userVerification, 'required');
  assert.equal(begun.options.allowCredentials, undefined);
  var done = await s.provider.finishSignIn(begun.state, s.device.signIn(begun.options));
  assert.equal(done.subject, 'c3ViamVjdA');
  done.commit(9);
  assert.equal(s.db.passkey(s.device.credentials[0].id).counter, 1);
});

test('sign-in with an unknown passkey, a wrong user handle, a stale challenge or a bad signature is refused', async function () {
  var s = setup();
  await registered(s);
  var begun = await s.provider.beginSignIn();
  var failed = { status: 401, code: 'sign_in_failed' };
  var unknown = s.device.signIn(begun.options);
  unknown.id = 'bm90LWEta2V5';
  await assert.rejects(s.provider.finishSignIn(begun.state, unknown), failed);
  await assert.rejects(s.provider.finishSignIn(begun.state, s.device.signIn(begun.options, { userHandle: 'b3RoZXI' })), failed);
  await assert.rejects(s.provider.finishSignIn(begun.state, s.device.signIn(begun.options, { challenge: 'b3RoZXI' })), failed);
  var forged = s.device.signIn(begun.options);
  forged.response.signature = forged.response.signature.slice(0, -4) + 'AAAA';
  await assert.rejects(s.provider.finishSignIn(begun.state, forged), failed);
  await assert.rejects(s.provider.finishSignIn(begun.state, null), failed);
  await assert.rejects(s.provider.finishSignIn(begun.state, { id: 42 }), failed);
});

test('a replayed sign-in (a counter that did not move) is refused', async function () {
  var s = setup();
  await registered(s);
  var begun = await s.provider.beginSignIn();
  var answer = s.device.signIn(begun.options);
  (await s.provider.finishSignIn(begun.state, answer)).commit(1);
  await assert.rejects(s.provider.finishSignIn(begun.state, answer), { status: 401 });
});
