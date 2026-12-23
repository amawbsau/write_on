'use strict';

// Accounts through the provider seam (docs/adr/0006, decision 4): invitation-only registration,
// sign-in, recovery codes, a second passkey.
var test = require('node:test');
var assert = require('node:assert/strict');
var openDatabase = require('../lib/db.js').openDatabase;
var accountsModule = require('../lib/accounts.js');
var createPasskeyProvider = require('../lib/provider-passkey.js').createPasskeyProvider;
var tokens = require('../lib/tokens.js');
var createAuthenticator = require('./helpers/authenticator.js').createAuthenticator;

var ORIGIN = 'http://localhost:8080';
var DAY = 86400000;

function setup() {
  var db = openDatabase(':memory:');
  var now = { t: Date.UTC(2026, 11, 12) };
  var logged = [];
  var provider = createPasskeyProvider({ store: db, origin: ORIGIN, rpId: 'localhost', rpName: 'Write_On' });
  var accounts = accountsModule.createAccounts({
    db: db, provider: provider, origin: ORIGIN, clock: function () { return now.t; },
    log: { info: function (msg, fields) { logged.push(Object.assign({ msg: msg }, fields)); } }
  });
  return { db: db, accounts: accounts, now: now, logged: logged, device: createAuthenticator(ORIGIN) };
}

function tokenOf(invitation) {
  return invitation.url.split('#invite=')[1];
}

async function register(s, admin, name) {
  var invitation = s.accounts.invite({ admin: admin });
  var begun = await s.accounts.beginRegistration({ invitation: tokenOf(invitation), name: name || 'Ada' });
  return s.accounts.finishRegistration({ ceremony: begun.ceremony, response: s.device.register(begun.options) });
}

test('an invitation is a link with its token in the fragment, valid for seven days, stored hashed', function () {
  var s = setup();
  var invitation = s.accounts.invite({ admin: true });
  assert.match(invitation.url, /^http:\/\/localhost:8080\/#invite=[A-Za-z0-9_-]{43}$/);
  assert.equal(invitation.admin, true);
  assert.equal(invitation.expiresAt, new Date(s.now.t + 7 * DAY).toISOString());
  assert.equal(invitation.id, tokens.hashToken(tokenOf(invitation)), 'HO-03: its id as the list gives it, so the page can put the link on its row');
  assert.equal(s.db.invitation(tokenOf(invitation), s.now.t), null);
  assert.ok(s.db.invitation(tokens.hashToken(tokenOf(invitation)), s.now.t));
  assert.equal(s.accounts.invite({}).admin, false);
});

test('registration with an invitation makes a user keyed by the app\'s own id, with ten recovery codes', async function () {
  var s = setup();
  var made = await register(s, true, '  Ada   Lovelace ');
  assert.match(made.user.id, /^[A-Za-z0-9_-]{22}$/);
  assert.equal(made.user.name, 'Ada Lovelace');
  assert.equal(made.user.admin, true);
  assert.equal(made.recoveryCodes.length, 10);
  assert.equal(s.db.recoveryCodesLeft(made.user.id), 10);
  assert.equal(s.db.passkeysOf(made.user.id).length, 1);
  assert.equal(s.db.identityOf(made.user.id, 'passkey'), s.device.credentials[0].userHandle);
  assert.notEqual(made.user.id, s.device.credentials[0].userHandle);
  assert.deepEqual(s.logged[0], { msg: 'account created', userId: made.user.id, admin: true, provider: 'passkey' });
});

test('registration needs a live invitation and a name', async function () {
  var s = setup();
  var invalid = { status: 400, code: 'invitation_invalid' };
  await assert.rejects(s.accounts.beginRegistration({ name: 'Ada' }), invalid);
  await assert.rejects(s.accounts.beginRegistration({ invitation: 'made-up', name: 'Ada' }), invalid);
  var expired = s.accounts.invite({});
  s.now.t += 7 * DAY;
  await assert.rejects(s.accounts.beginRegistration({ invitation: tokenOf(expired), name: 'Ada' }), invalid);
  var live = tokenOf(s.accounts.invite({}));
  await assert.rejects(s.accounts.beginRegistration({ invitation: live, name: '  ' }), { status: 400, code: 'name_required' });
  await assert.rejects(s.accounts.beginRegistration({ invitation: live, name: 'x'.repeat(81) }), { code: 'name_required' });
  await assert.rejects(s.accounts.beginRegistration({ invitation: live, name: 'a\u0000b' }), { code: 'name_required' });
});

test('an invitation makes one account, even when two registrations race for it', async function () {
  var s = setup();
  var token = tokenOf(s.accounts.invite({}));
  var first = await s.accounts.beginRegistration({ invitation: token, name: 'Ada' });
  var second = await s.accounts.beginRegistration({ invitation: token, name: 'Bob' });
  await s.accounts.finishRegistration({ ceremony: first.ceremony, response: s.device.register(first.options) });
  await assert.rejects(s.accounts.finishRegistration({ ceremony: second.ceremony, response: s.device.register(second.options) }), { code: 'invitation_invalid' });
  assert.equal(s.db.passkey(s.device.credentials[1].id), null);
});

test('a ceremony is used once, for its own kind, within five minutes', async function () {
  var s = setup();
  var token = tokenOf(s.accounts.invite({}));
  var begun = await s.accounts.beginRegistration({ invitation: token, name: 'Ada' });
  var answer = s.device.register(begun.options);
  var expired = { status: 400, code: 'ceremony_expired' };
  await assert.rejects(s.accounts.finishSignIn({ ceremony: begun.ceremony, response: answer }), expired);
  await assert.rejects(s.accounts.finishRegistration({ ceremony: begun.ceremony, response: answer }), expired);
  var late = await s.accounts.beginRegistration({ invitation: token, name: 'Ada' });
  s.now.t += 5 * 60000;
  await assert.rejects(s.accounts.finishRegistration({ ceremony: late.ceremony, response: s.device.register(late.options) }), expired);
  await assert.rejects(s.accounts.finishRegistration({ ceremony: { not: 'a string' } }), expired);
});

test('sign-in with a registered passkey gives its user', async function () {
  var s = setup();
  var made = await register(s, false);
  var begun = await s.accounts.beginSignIn();
  var user = await s.accounts.finishSignIn({ ceremony: begun.ceremony, response: s.device.signIn(begun.options) });
  assert.equal(user.id, made.user.id);
  assert.equal(s.db.passkey(s.device.credentials[0].id).counter, 1);
  assert.equal(s.logged[1].msg, 'signed in');
});

test('a passkey whose subject has no account signs nobody in', async function () {
  var s = setup();
  await register(s, false);
  s.db.addPasskey({ id: 'orphan', subject: 'no-account', publicKey: Buffer.from([1]), counter: 0, transports: [], now: 1 });
  var provider = { name: 'passkey', beginSignIn: async function () { return { options: {}, state: {} }; }, finishSignIn: async function () { return { subject: 'no-account', commit: function () {} }; } };
  var accounts = accountsModule.createAccounts({ db: s.db, provider: provider, origin: ORIGIN, log: { info: function () {} } });
  var begun = await accounts.beginSignIn();
  await assert.rejects(accounts.finishSignIn({ ceremony: begun.ceremony }), { status: 401, code: 'sign_in_failed' });
});

test('a recovery code signs its user in once; typed loosely it still works', async function () {
  var s = setup();
  var made = await register(s, false);
  var code = made.recoveryCodes[3];
  var recovered = s.accounts.recover({ code: code.toLowerCase().replace(/-/g, ' ') });
  assert.equal(recovered.user.id, made.user.id);
  assert.equal(recovered.codesLeft, 9);
  assert.throws(function () { s.accounts.recover({ code: code }); }, { status: 401, code: 'recovery_failed' });
  assert.throws(function () { s.accounts.recover({ code: 'not a code' }); }, { status: 401, code: 'recovery_failed' });
  assert.throws(function () { s.accounts.recover({}); }, { status: 401 });
});

test('a signed-in user adds a second passkey to the same subject, and can sign in with either', async function () {
  var s = setup();
  var made = await register(s, false);
  var begun = await s.accounts.beginAddPasskey(made.user);
  assert.deepEqual(begun.options.excludeCredentials.map(function (c) { return c.id; }), [s.device.credentials[0].id]);
  var added = await s.accounts.finishAddPasskey(made.user, { ceremony: begun.ceremony, response: s.device.register(begun.options) });
  assert.deepEqual(added, { passkeys: 2 });
  var signIn = await s.accounts.beginSignIn();
  var user = await s.accounts.finishSignIn({ ceremony: signIn.ceremony, response: s.device.signIn(signIn.options, { credential: s.device.credentials[1] }) });
  assert.equal(user.id, made.user.id);
});

test('a user with no passkey yet gets a new subject when adding one', async function () {
  var s = setup();
  s.db.createUser({ id: 'u9', name: 'Cy', admin: false, now: 1 });
  var begun = await s.accounts.beginAddPasskey(s.db.user('u9'));
  await s.accounts.finishAddPasskey(s.db.user('u9'), { ceremony: begun.ceremony, response: s.device.register(begun.options) });
  assert.equal(s.db.identityUser('passkey', s.device.credentials[0].userHandle), 'u9');
});

test('one user cannot finish another\'s passkey ceremony', async function () {
  var s = setup();
  var ada = (await register(s, false, 'Ada')).user;
  var bob = (await register(s, false, 'Bob')).user;
  var begun = await s.accounts.beginAddPasskey(ada);
  await assert.rejects(s.accounts.finishAddPasskey(bob, { ceremony: begun.ceremony, response: s.device.register(begun.options) }), { code: 'ceremony_expired' });
  assert.equal(s.db.passkeysOf(bob.id).length, 1);
});

test('old ceremonies are dropped once many are pending', async function () {
  var s = setup();
  var first = await s.accounts.beginSignIn();
  s.now.t += 5 * 60000;
  for (var i = 0; i < 1002; i += 1) await s.accounts.beginSignIn();
  await assert.rejects(s.accounts.finishSignIn({ ceremony: first.ceremony }), { code: 'ceremony_expired' });
});

test('cleanName keeps a name on one line', function () {
  assert.equal(accountsModule.cleanName(' A\tB\nC '), 'A B C');
  assert.equal(accountsModule.cleanName(5), '');
});

test('an invitation is live until it is used or expires; nothing else about it is told (HO-08)', async function () {
  var s = setup();
  var invitation = s.accounts.invite({ admin: true });
  assert.equal(s.accounts.invitationLive(tokenOf(invitation)), true);
  assert.equal(s.accounts.invitationLive('not-a-token'), false);
  assert.equal(s.accounts.invitationLive(undefined), false);
  assert.equal(s.accounts.invitationLive({ token: tokenOf(invitation) }), false);
  var begun = await s.accounts.beginRegistration({ invitation: tokenOf(invitation), name: 'Ada' });
  assert.equal(s.accounts.invitationLive(tokenOf(invitation)), true, 'still live while a registration is under way');
  await s.accounts.finishRegistration({ ceremony: begun.ceremony, response: s.device.register(begun.options) });
  assert.equal(s.accounts.invitationLive(tokenOf(invitation)), false, 'used');
  var late = s.accounts.invite({ admin: false });
  s.now.t += 7 * DAY;
  assert.equal(s.accounts.invitationLive(tokenOf(late)), false, 'expired');
});

test('a passkey is added with the name its writer gave it, kept on one line; a name too long is refused before the ceremony (HO-09)', async function () {
  var s = setup();
  var made = await register(s, false);
  var begun = await s.accounts.beginAddPasskey(made.user, { label: '  Mac\tBook  ' });
  await s.accounts.finishAddPasskey(made.user, { ceremony: begun.ceremony, response: s.device.register(begun.options) });
  var labels = s.db.prepare('SELECT label FROM passkeys ORDER BY created_at, rowid').all().map(function (r) { return r.label; });
  assert.deepEqual(labels, ['', 'Mac Book']);
  await assert.rejects(s.accounts.beginAddPasskey(made.user, { label: 'x'.repeat(41) }), function (err) { return err.status === 400 && err.code === 'bad_label'; });
  await assert.rejects(s.accounts.beginAddPasskey(made.user, { label: 7 }), function (err) { return err.code === 'bad_label'; });
  assert.equal(s.logged.some(function (line) { return JSON.stringify(line).indexOf('Mac Book') !== -1; }), false, 'a label is never logged');
});

test('cleanLabel keeps a passkey\'s name on one line, at most 40 characters; null when it can\'t be one', function () {
  assert.equal(accountsModule.cleanLabel(undefined), '');
  assert.equal(accountsModule.cleanLabel(' 1Password \n vault '), '1Password vault');
  assert.equal(accountsModule.cleanLabel('x'.repeat(40)), 'x'.repeat(40));
  assert.equal(accountsModule.cleanLabel('x'.repeat(41)), null);
  assert.equal(accountsModule.cleanLabel('a\u0000b'), null);
  assert.equal(accountsModule.cleanLabel(['MacBook']), null);
});
