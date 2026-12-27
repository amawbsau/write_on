'use strict';

// Account settings and admin over HTTP (docs/adr/0006, slice W8), against a running server with
// a software passkey: the account's passkeys and recovery codes, signing out everywhere, exporting
// every draft, deleting the account and all its data; and, for admins, listing and revoking
// invitations. The tests named "security:" hold the rules: only the signed-in person's own data,
// another person's ids answer 404, admin routes are admins' only, every change needs this app's
// origin and header, and nothing secret is logged.
var test = require('node:test');
var assert = require('node:assert/strict');
var fs = require('node:fs');
var DatabaseSync = require('node:sqlite').DatabaseSync;
var h = require('./helpers/server.js');

var call = h.call;

function q(route, id) {
  return route + '?id=' + encodeURIComponent(id);
}

async function addPasskey(s, cookie) {
  var begun = await call(s, 'POST', '/api/auth/passkeys/begin', undefined, { cookie: cookie });
  return call(s, 'POST', '/api/auth/passkeys/finish', { ceremony: begun.json.ceremony, response: s.device.register(begun.json.options) }, { cookie: cookie });
}

async function signIn(s, credential) {
  var begun = await call(s, 'POST', '/api/auth/signin/begin');
  return call(s, 'POST', '/api/auth/signin/finish', { ceremony: begun.json.ceremony, response: s.device.signIn(begun.json.options, { credential: credential }) });
}

function count(s, sql) {
  var store = new DatabaseSync(s.dbFile, { readOnly: true });
  try { return store.prepare(sql).get().n; } finally { store.close(); }
}

test('signed out, every account route answers 401', async function () {
  var s = await h.server();
  try {
    var routes = [['GET', '/api/account'], ['DELETE', '/api/account'], ['DELETE', q('/api/account/passkey', 'x')],
      ['POST', '/api/account/recovery-codes'], ['POST', '/api/account/signout-everywhere'], ['GET', '/api/account/export'],
      ['GET', '/api/invitations'], ['DELETE', q('/api/invitations/invitation', 'x')]];
    for (var i = 0; i < routes.length; i += 1) {
      var res = await call(s, routes[i][0], routes[i][1], routes[i][0] === 'GET' ? undefined : {});
      assert.equal(res.status, 401, routes[i].join(' '));
      assert.deepEqual(res.json, { error: 'not_signed_in' });
    }
  } finally { await s.running.close(); }
});

test('the account shows its passkeys and recovery codes left; a passkey is removed, never the last', async function () {
  var s = await h.server();
  try {
    var bo = (await h.twoPeople(s)).bo;
    var account = await call(s, 'GET', '/api/account', undefined, { cookie: bo });
    assert.equal(account.status, 200);
    assert.equal(account.headers['cache-control'], 'no-store');
    assert.equal(account.json.user.name, 'Writer');
    assert.equal(account.json.recoveryCodesLeft, 10);
    assert.deepEqual(account.json.passkeys.map(function (p) { return p.id; }), [s.device.credentials[1].id]);
    assert.equal(typeof account.json.passkeys[0].createdAt, 'number');
    var last = await call(s, 'DELETE', q('/api/account/passkey', s.device.credentials[1].id), undefined, { cookie: bo });
    assert.equal(last.status, 409);
    assert.deepEqual(last.json, { error: 'last_passkey' });
    assert.deepEqual((await addPasskey(s, bo)).json, { passkeys: 2 });
    var removed = await call(s, 'DELETE', q('/api/account/passkey', s.device.credentials[1].id), undefined, { cookie: bo });
    assert.deepEqual(removed.json, { passkeys: 1, signedOut: 0 });
    assert.equal((await signIn(s, s.device.credentials[1])).status, 401, 'the removed passkey no longer signs in');
    assert.equal((await signIn(s, s.device.credentials[2])).status, 200, 'the other still does');
    assert.equal((await call(s, 'DELETE', q('/api/account/passkey', s.device.credentials[1].id), undefined, { cookie: bo })).status, 404);
  } finally { await s.running.close(); }
});

test('new recovery codes are shown once and replace the old ones', async function () {
  var s = await h.server();
  try {
    var invite = require('../lib/accounts.js').invite;
    var openDatabase = require('../lib/db.js').openDatabase;
    var store = openDatabase(s.dbFile);
    var made = invite(store, { admin: true, now: Date.now(), origin: h.ORIGIN });
    store.close();
    var begun = await call(s, 'POST', '/api/auth/register/begin', { invitation: made.url.split('#invite=')[1], name: 'Owner' });
    var owner = await call(s, 'POST', '/api/auth/register/finish', { ceremony: begun.json.ceremony, response: s.device.register(begun.json.options) });
    var fresh = await call(s, 'POST', '/api/account/recovery-codes', undefined, { cookie: owner.cookie });
    assert.equal(fresh.status, 200);
    assert.equal(fresh.headers['cache-control'], 'no-store');
    assert.equal(fresh.json.recoveryCodes.length, 10);
    assert.equal((await call(s, 'POST', '/api/auth/recover', { code: owner.json.recoveryCodes[0] })).status, 401, 'an old code is spent');
    var recovered = await call(s, 'POST', '/api/auth/recover', { code: fresh.json.recoveryCodes[0] });
    assert.equal(recovered.status, 200);
    assert.equal(recovered.json.codesLeft, 9);
    assert.equal((await call(s, 'GET', '/api/account', undefined, { cookie: recovered.cookie })).json.recoveryCodesLeft, 9);
  } finally { await s.running.close(); }
});

test('signing out everywhere ends every session of that person, this one included, and nobody else\'s', async function () {
  var s = await h.server();
  try {
    var people = await h.twoPeople(s);
    var phone = (await signIn(s, s.device.credentials[1])).cookie;
    var out = await call(s, 'POST', '/api/account/signout-everywhere', undefined, { cookie: people.bo });
    assert.equal(out.status, 200);
    assert.deepEqual(out.json, { signedOut: 2 });
    assert.match(out.headers['set-cookie'][0], /Max-Age=0/);
    assert.equal((await call(s, 'GET', '/api/me', undefined, { cookie: people.bo })).status, 401);
    assert.equal((await call(s, 'GET', '/api/me', undefined, { cookie: phone })).status, 401);
    assert.equal((await call(s, 'GET', '/api/me', undefined, { cookie: people.ada })).status, 200);
  } finally { await s.running.close(); }
});

test('an export is every draft with every version, as one JSON download that isn\'t cached', async function () {
  var s = await h.server();
  try {
    var c = (await h.twoPeople(s)).bo;
    var first = (await call(s, 'POST', '/api/drafts', { title: 'Essay', text: 'One.' }, { cookie: c })).json.draft;
    var second = (await call(s, 'POST', '/api/drafts', { id: first.id, base: first.head, title: 'Essay', text: 'One. Two.', meta: { clearWriting: true } }, { cookie: c })).json.draft;
    var other = (await call(s, 'POST', '/api/drafts', { title: 'Note', text: 'Ünïcode "quoted"\n' }, { cookie: c })).json.draft;
    var res = await call(s, 'GET', '/api/account/export', undefined, { cookie: c });
    assert.equal(res.status, 200);
    assert.equal(res.headers['cache-control'], 'no-store');
    assert.match(res.headers['content-type'], /^application\/json/);
    assert.match(res.headers['content-disposition'], /^attachment; filename="write_on-export-\d{4}-\d{2}-\d{2}\.json"$/);
    assert.equal(res.json.format, 'write_on-export');
    assert.equal(res.json.version, 1);
    assert.equal(res.json.user.name, 'Writer');
    assert.deepEqual(res.json.drafts.map(function (d) { return [d.id, d.title, d.text, d.head]; }),
      [[other.id, 'Note', 'Ünïcode "quoted"\n', other.head], [first.id, 'Essay', 'One. Two.', second.head]]);
    assert.deepEqual(res.json.drafts[1].versions.map(function (v) { return [v.id, v.parent, v.text]; }),
      [[second.head, first.head, 'One. Two.'], [first.head, null, 'One.']]);
    assert.deepEqual(res.json.drafts[1].meta, { clearWriting: true });
    assert.deepEqual(res.json.drafts[1].versions.map(function (v) { return v.meta; }), [{ clearWriting: true }, {}]);
    assert.deepEqual(res.json.drafts[0].meta, {});
    var head = await call(s, 'HEAD', '/api/account/export', undefined, { cookie: c });
    assert.equal(head.status, 200);
    assert.equal(head.json, null);
  } finally { await s.running.close(); }
});

test('with no drafts, an export is an empty list', async function () {
  var s = await h.server();
  try {
    var c = (await h.twoPeople(s)).ada;
    var res = await call(s, 'GET', '/api/account/export', undefined, { cookie: c });
    assert.deepEqual(res.json.drafts, []);
  } finally { await s.running.close(); }
});

test('an export holds the writer\'s @name, old @names, index, typeface and pages: a published one with its HTML and images, a gone one with none', async function () {
  var s = await h.server();
  try {
    var people = await h.twoPeople(s);
    var c = people.bo;
    var empty = await call(s, 'GET', '/api/account/export', undefined, { cookie: c });
    assert.deepEqual(empty.json.pages, { handle: null, name: '', oldHandles: [], index: false, typeface: 'serif', pages: [] });
    await call(s, 'PUT', '/api/pages/handle', { handle: 'bo' }, { cookie: c });
    await call(s, 'PUT', '/api/pages/handle', { handle: 'bo-writes' }, { cookie: c });
    await call(s, 'PUT', '/api/pages/index', { on: true }, { cookie: c });
    await call(s, 'PUT', '/api/pages/typeface', { typeface: 'alegreya-sans' }, { cookie: c });
    var png = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';
    assert.equal((await call(s, 'POST', '/api/pages', { draftId: 'd-1', title: 'Cats', slug: 'cats', html: '<p>A cat <img src="wo-img://i1" alt="A cat"></p>', images: { i1: png } }, { cookie: c })).status, 201);
    await call(s, 'POST', '/api/pages', { draftId: 'd-2', title: 'Dogs', slug: 'dogs', html: '<p>Woof</p>' }, { cookie: c });
    await call(s, 'DELETE', '/api/pages/page?draftId=d-2', undefined, { cookie: c });
    await call(s, 'PUT', '/api/pages/handle', { handle: 'ada' }, { cookie: people.ada });
    await call(s, 'POST', '/api/pages', { draftId: 'd-9', title: 'Not Bo\'s', slug: 'other', html: '<p>Other</p>' }, { cookie: people.ada });
    var res = await call(s, 'GET', '/api/account/export', undefined, { cookie: c });
    var out = res.json.pages;
    assert.equal(out.handle, 'bo-writes');
    assert.deepEqual(out.oldHandles, ['bo']);
    assert.equal(out.index, true);
    assert.equal(out.typeface, 'alegreya-sans');
    assert.deepEqual(out.pages.map(function (p) { return [p.draftId, p.path, p.state]; }).sort(), [['d-1', '/@bo-writes/cats', 'published'], ['d-2', '/@bo-writes/dogs', 'gone']]);
    var cats = out.pages.filter(function (p) { return p.draftId === 'd-1'; })[0];
    var dogs = out.pages.filter(function (p) { return p.draftId === 'd-2'; })[0];
    assert.equal(cats.images.length, 1);
    assert.equal(cats.images[0].data, png);
    assert.match(cats.html, /A cat/);
    assert.ok(cats.html.indexOf(cats.images[0].path) !== -1, 'the HTML shows the image by its exported path');
    assert.equal(dogs.html, null);
    assert.deepEqual(dogs.images, []);
    assert.equal(JSON.stringify(res.json).indexOf('Not Bo'), -1, 'another writer\'s page is never in it');
  } finally { await s.running.close(); }
});

test('deleting the account needs its name typed, and takes every draft, version, passkey and session with it', async function () {
  var s = await h.server();
  try {
    var people = await h.twoPeople(s);
    var bo = people.bo;
    var d = (await call(s, 'POST', '/api/drafts', { text: 'mine' }, { cookie: bo })).json.draft;
    await call(s, 'POST', '/api/drafts', { id: d.id, base: d.head, text: 'mine, again' }, { cookie: bo });
    await call(s, 'PUT', '/api/settings/history', { retentionDays: 30 }, { cookie: bo });
    await call(s, 'POST', '/api/drafts', { text: 'the owner\'s' }, { cookie: people.ada });
    var me = (await call(s, 'GET', '/api/me', undefined, { cookie: bo })).json.user;
    assert.deepEqual((await call(s, 'DELETE', '/api/account', {}, { cookie: bo })).json, { error: 'confirm_required' });
    assert.equal((await call(s, 'DELETE', '/api/account', { confirm: 'writer' }, { cookie: bo })).status, 400);
    var gone = await call(s, 'DELETE', '/api/account', { confirm: 'Writer' }, { cookie: bo });
    assert.equal(gone.status, 200);
    assert.deepEqual(gone.json, { deleted: true });
    assert.match(gone.headers['set-cookie'][0], /Max-Age=0/);
    assert.equal((await call(s, 'GET', '/api/me', undefined, { cookie: bo })).status, 401);
    assert.equal((await signIn(s, s.device.credentials[1])).status, 401, 'the passkey is gone');
    var id = "'" + me.id + "'";
    ['users WHERE id = ', 'identities WHERE user_id = ', 'recovery_codes WHERE user_id = ', 'sessions WHERE user_id = ', 'drafts WHERE user_id = ',
      'versions WHERE user_id = ', 'history_settings WHERE user_id = '].forEach(function (where) {
      assert.equal(count(s, 'SELECT COUNT(*) AS n FROM ' + where + id), 0, where);
    });
    assert.equal(count(s, 'SELECT COUNT(*) AS n FROM passkeys'), 1, 'only the owner\'s passkey is left');
    assert.equal(count(s, 'SELECT COUNT(*) AS n FROM invitations WHERE used_by IS NULL AND used_at IS NOT NULL'), 1, 'the invitation is kept, without who used it');
    assert.equal((await call(s, 'GET', '/api/drafts', undefined, { cookie: people.ada })).json.drafts.length, 1, 'the owner keeps theirs');
  } finally { await s.running.close(); }
});

test('deleting the account takes only `confirm`: anything else is 400 confirm_required, and the account stays', async function () {
  var s = await h.server();
  try {
    var bo = (await h.twoPeople(s)).bo;
    var res = await call(s, 'DELETE', '/api/account', { confirm: 'Writer', everything: true }, { cookie: bo });
    assert.deepEqual([res.status, res.json], [400, { error: 'confirm_required' }]);
    assert.equal((await call(s, 'GET', '/api/me', undefined, { cookie: bo })).status, 200);
  } finally { await s.running.close(); }
});

test('the last admin can\'t delete their account; once there is another admin, they can', async function () {
  var s = await h.server();
  try {
    var ada = (await h.twoPeople(s)).ada;
    var refused = await call(s, 'DELETE', '/api/account', { confirm: 'Owner' }, { cookie: ada });
    assert.equal(refused.status, 409);
    assert.deepEqual(refused.json, { error: 'last_admin' });
    var invitation = await call(s, 'POST', '/api/invitations', { admin: true }, { cookie: ada });
    var begun = await call(s, 'POST', '/api/auth/register/begin', { invitation: invitation.json.url.split('#invite=')[1], name: 'Second' });
    await call(s, 'POST', '/api/auth/register/finish', { ceremony: begun.json.ceremony, response: s.device.register(begun.json.options) });
    assert.equal((await call(s, 'DELETE', '/api/account', { confirm: 'Owner' }, { cookie: ada })).status, 200);
  } finally { await s.running.close(); }
});

test('an admin lists invitations, pending, used and expired, and revokes a pending one', async function () {
  var s = await h.server();
  try {
    var ada = (await h.twoPeople(s)).ada;
    var pending = await call(s, 'POST', '/api/invitations', { admin: true }, { cookie: ada });
    var list = await call(s, 'GET', '/api/invitations', undefined, { cookie: ada });
    assert.equal(list.status, 200);
    assert.equal(list.headers['cache-control'], 'no-store');
    var states = list.json.invitations.map(function (i) { return [i.state, i.admin, i.usedBy, i.createdBy]; });
    assert.deepEqual(states, [['pending', true, null, 'Owner'], ['used', false, 'Writer', 'Owner'], ['used', true, 'Owner', null]]);
    var open = list.json.invitations[0];
    assert.equal(open.expiresAt, pending.json.expiresAt);
    assert.equal(typeof open.createdAt, 'string');
    assert.equal((await call(s, 'DELETE', q('/api/invitations/invitation', list.json.invitations[1].id), undefined, { cookie: ada })).status, 409);
    var revoked = await call(s, 'DELETE', q('/api/invitations/invitation', open.id), undefined, { cookie: ada });
    assert.deepEqual(revoked.json, { revoked: true });
    assert.equal((await call(s, 'DELETE', q('/api/invitations/invitation', open.id), undefined, { cookie: ada })).status, 404);
    var token = pending.json.url.split('#invite=')[1];
    var refused = await call(s, 'POST', '/api/auth/register/begin', { invitation: token, name: 'Late' });
    assert.deepEqual(refused.json, { error: 'invitation_invalid' });
    assert.equal((await call(s, 'GET', '/api/invitations', undefined, { cookie: ada })).json.invitations.length, 2);
  } finally { await s.running.close(); }
});

test('an invitation past its seven days is listed as expired', async function () {
  var s = await h.server();
  try {
    var ada = (await h.twoPeople(s)).ada;
    await call(s, 'POST', '/api/invitations', {}, { cookie: ada });
    var store = new DatabaseSync(s.dbFile);
    store.prepare('UPDATE invitations SET expires_at = 1 WHERE used_at IS NULL').run();
    store.close();
    var list = (await call(s, 'GET', '/api/invitations', undefined, { cookie: ada })).json.invitations;
    assert.equal(list.filter(function (i) { return i.state === 'expired'; }).length, 1);
  } finally { await s.running.close(); }
});

test('security: only admins list or revoke invitations; a writer is refused and nothing changes', async function () {
  var s = await h.server();
  try {
    var people = await h.twoPeople(s);
    await call(s, 'POST', '/api/invitations', {}, { cookie: people.ada });
    var id = (await call(s, 'GET', '/api/invitations', undefined, { cookie: people.ada })).json.invitations[0].id;
    var list = await call(s, 'GET', '/api/invitations', undefined, { cookie: people.bo });
    assert.equal(list.status, 403);
    assert.deepEqual(list.json, { error: 'admin_only' });
    var revoke = await call(s, 'DELETE', q('/api/invitations/invitation', id), undefined, { cookie: people.bo });
    assert.equal(revoke.status, 403);
    assert.equal(count(s, 'SELECT COUNT(*) AS n FROM invitations'), 3);
  } finally { await s.running.close(); }
});

test('security: invitations are listed without any token, and with names, never user ids', async function () {
  var s = await h.server();
  try {
    var ada = (await h.twoPeople(s)).ada;
    var made = await call(s, 'POST', '/api/invitations', {}, { cookie: ada });
    var list = await call(s, 'GET', '/api/invitations', undefined, { cookie: ada });
    var text = JSON.stringify(list.json);
    assert.equal(text.indexOf(made.json.url.split('#invite=')[1]), -1, 'a token was listed');
    var me = (await call(s, 'GET', '/api/me', undefined, { cookie: ada })).json.user;
    assert.equal(text.indexOf(me.id), -1, 'a user id was listed');
    assert.deepEqual(Object.keys(list.json.invitations[0]).sort(), ['admin', 'createdAt', 'createdBy', 'expiresAt', 'id', 'state', 'usedAt', 'usedBy']);
  } finally { await s.running.close(); }
});

test('security: one person can never see, remove, export or delete another\'s passkeys or drafts; their ids answer 404', async function () {
  var s = await h.server();
  try {
    var people = await h.twoPeople(s);
    await addPasskey(s, people.ada);
    await call(s, 'POST', '/api/drafts', { title: 'Secret', text: 'the owner\'s words' }, { cookie: people.ada });
    var adaKey = s.device.credentials[0].id;
    var removed = await call(s, 'DELETE', q('/api/account/passkey', adaKey), undefined, { cookie: people.bo });
    assert.equal(removed.status, 404);
    assert.deepEqual(removed.json, { error: 'not_found' });
    assert.equal(count(s, 'SELECT COUNT(*) AS n FROM passkeys'), 3);
    var account = (await call(s, 'GET', '/api/account', undefined, { cookie: people.bo })).json;
    assert.equal(JSON.stringify(account).indexOf(adaKey), -1);
    var exported = await call(s, 'GET', '/api/account/export', undefined, { cookie: people.bo });
    assert.deepEqual(exported.json.drafts, []);
    assert.equal((await call(s, 'DELETE', '/api/account', { confirm: 'Owner' }, { cookie: people.bo })).status, 400, 'another\'s name deletes nothing');
    assert.equal(count(s, 'SELECT COUNT(*) AS n FROM users'), 2);
    assert.equal((await call(s, 'DELETE', q('/api/account/passkey', ''), undefined, { cookie: people.bo })).status, 404);
    assert.equal((await call(s, 'DELETE', '/api/account/passkey', undefined, { cookie: people.bo })).status, 404);
  } finally { await s.running.close(); }
});

test('security: every account and admin change refuses a request without this origin and X-Write-On, and changes nothing', async function () {
  var s = await h.server();
  try {
    var people = await h.twoPeople(s);
    await addPasskey(s, people.ada);
    await call(s, 'POST', '/api/invitations', {}, { cookie: people.ada });
    var invitation = (await call(s, 'GET', '/api/invitations', undefined, { cookie: people.ada })).json.invitations[0].id;
    var routes = [['DELETE', '/api/account'], ['DELETE', q('/api/account/passkey', s.device.credentials[0].id)], ['POST', '/api/account/recovery-codes'],
      ['POST', '/api/account/signout-everywhere'], ['DELETE', q('/api/invitations/invitation', invitation)]];
    var attempts = [
      { crossSite: true },
      { crossSite: true, headers: { Origin: 'https://evil.example', 'X-Write-On': '1' } },
      { crossSite: true, headers: { Origin: h.ORIGIN } },
      { crossSite: true, headers: { 'X-Write-On': '1' } }
    ];
    for (var i = 0; i < routes.length; i += 1) {
      for (var j = 0; j < attempts.length; j += 1) {
        var res = await call(s, routes[i][0], routes[i][1], { confirm: 'Owner' }, Object.assign({ cookie: people.ada }, attempts[j]));
        assert.equal(res.status, 403, routes[i].join(' ') + ' ' + JSON.stringify(attempts[j]));
        assert.deepEqual(res.json, { error: 'cross_site' });
        assert.equal(res.cookie, '');
      }
    }
    assert.equal((await call(s, 'GET', '/api/me', undefined, { cookie: people.ada })).status, 200, 'still signed in');
    assert.equal((await call(s, 'GET', '/api/me', undefined, { cookie: people.bo })).status, 200, 'the writer too');
    assert.equal(count(s, 'SELECT COUNT(*) AS n FROM users'), 2);
    assert.equal(count(s, 'SELECT COUNT(*) AS n FROM passkeys'), 3);
    assert.equal(count(s, 'SELECT COUNT(*) AS n FROM invitations'), 3);
    assert.equal(count(s, 'SELECT COUNT(*) AS n FROM recovery_codes WHERE used_at IS NULL'), 20);
  } finally { await s.running.close(); }
});

test('security: a deleted account leaves neither its name nor its passkeys in the database file or its log', async function () {
  var s = await h.server();
  try {
    var people = await h.twoPeople(s);
    var name = 'Zebediah Quillfeather';
    var invitation = await call(s, 'POST', '/api/invitations', {}, { cookie: people.ada });
    var begun = await call(s, 'POST', '/api/auth/register/begin', { invitation: invitation.json.url.split('#invite=')[1], name: name });
    var made = await call(s, 'POST', '/api/auth/register/finish', { ceremony: begun.json.ceremony, response: s.device.register(begun.json.options) });
    var key = s.device.credentials[2].id;
    assert.equal((await call(s, 'DELETE', '/api/account', { confirm: name }, { cookie: made.cookie })).status, 200);
    ['', '-wal'].forEach(function (suffix) {
      var file = s.dbFile + suffix;
      var bytes = fs.existsSync(file) ? fs.readFileSync(file) : Buffer.alloc(0);
      assert.equal(bytes.indexOf(name), -1, 'the name is left in ' + file);
      assert.equal(bytes.indexOf(Buffer.from(key, 'base64url')), -1, 'the passkey is left in ' + file);
    });
    assert.equal(s.lines.join('\n').indexOf(name), -1);
  } finally { await s.running.close(); }
});

test('security: nothing secret reaches the log: no recovery code, session, passkey id, draft text or export', async function () {
  var s = await h.server();
  try {
    var people = await h.twoPeople(s);
    await addPasskey(s, people.bo);
    await call(s, 'POST', '/api/drafts', { title: 'Private title', text: 'private words' }, { cookie: people.bo });
    var codes = (await call(s, 'POST', '/api/account/recovery-codes', undefined, { cookie: people.bo })).json.recoveryCodes;
    await call(s, 'GET', '/api/account/export', undefined, { cookie: people.bo });
    var keyId = s.device.credentials[1].id;
    await call(s, 'DELETE', q('/api/account/passkey', keyId), undefined, { cookie: people.bo });
    await call(s, 'GET', '/api/invitations', undefined, { cookie: people.ada });
    await call(s, 'POST', '/api/account/signout-everywhere', undefined, { cookie: people.bo });
    var log = s.lines.join('\n');
    assert.match(log, /"msg":"recovery codes replaced"/);
    assert.match(log, /"msg":"passkey removed"/);
    assert.match(log, /"msg":"signed out everywhere"/);
    assert.match(log, /"msg":"drafts exported"/);
    codes.concat([keyId, people.bo.split('=')[1], 'Private title', 'private words']).forEach(function (secret) {
      assert.equal(log.indexOf(secret), -1, 'a secret was logged');
    });
  } finally { await s.running.close(); }
});

test('a writer names a passkey and renames it; the list carries the label (HO-09)', async function () {
  var s = await h.server();
  try {
    var bo = (await h.twoPeople(s)).bo;
    var id = s.device.credentials[1].id;
    var named = await call(s, 'PUT', q('/api/account/passkey', id), { label: '  MacBook  ' }, { cookie: bo });
    assert.deepEqual([named.status, named.json], [200, { passkey: { id: id, label: 'MacBook' } }]);
    assert.equal(named.headers['cache-control'], 'no-store');
    assert.deepEqual((await call(s, 'GET', '/api/account', undefined, { cookie: bo })).json.passkeys.map(function (p) { return p.label; }), ['MacBook']);
    await call(s, 'PUT', q('/api/account/passkey', id), { label: '1Password' }, { cookie: bo });
    assert.deepEqual((await call(s, 'GET', '/api/account', undefined, { cookie: bo })).json.passkeys.map(function (p) { return p.label; }), ['1Password']);
    assert.deepEqual((await call(s, 'PUT', q('/api/account/passkey', id), { label: '' }, { cookie: bo })).json, { passkey: { id: id, label: '' } }, 'an empty name goes back to its number');
    assert.equal(s.lines.join('\n').indexOf('1Password'), -1, 'a label is never logged');
    assert.ok(s.lines.some(function (line) { return line.indexOf('passkey renamed') !== -1; }));
  } finally { await s.running.close(); }
});

test('a passkey\'s label is one line of at most 40 characters and the only field: anything else is 400 bad_label, and the label stays', async function () {
  var s = await h.server();
  try {
    var bo = (await h.twoPeople(s)).bo;
    var id = s.device.credentials[1].id;
    await call(s, 'PUT', q('/api/account/passkey', id), { label: 'MacBook' }, { cookie: bo });
    var bad = [{ label: 'x'.repeat(41) }, { label: 5 }, {}, { label: 'Phone', id: 'other' }, { label: 'a\u0007b' }];
    for (var i = 0; i < bad.length; i += 1) {
      var res = await call(s, 'PUT', q('/api/account/passkey', id), bad[i], { cookie: bo });
      assert.deepEqual([res.status, res.json], [400, { error: 'bad_label' }], JSON.stringify(bad[i]));
    }
    assert.deepEqual((await call(s, 'GET', '/api/account', undefined, { cookie: bo })).json.passkeys.map(function (p) { return p.label; }), ['MacBook']);
  } finally { await s.running.close(); }
});

test('security: a passkey is renamed only by its signed-in owner, from this app; another\'s id answers 404 and nothing changes', async function () {
  var s = await h.server();
  try {
    var people = await h.twoPeople(s);
    var bos = s.device.credentials[1].id;
    assert.equal((await call(s, 'PUT', q('/api/account/passkey', bos), { label: 'Mine now' })).status, 401);
    assert.equal((await call(s, 'PUT', q('/api/account/passkey', bos), { label: 'Mine now' }, { cookie: people.ada })).status, 404);
    assert.equal((await call(s, 'PUT', q('/api/account/passkey', 'no such id!'), { label: 'x' }, { cookie: people.bo })).status, 404);
    assert.equal((await call(s, 'PUT', q('/api/account/passkey', bos), { label: 'Mine now' }, { cookie: people.bo, crossSite: true })).status, 403);
    assert.deepEqual((await call(s, 'GET', '/api/account', undefined, { cookie: people.bo })).json.passkeys.map(function (p) { return p.label; }), ['']);
  } finally { await s.running.close(); }
});

/** As if the last passkey used in every session had been `minutes` ago. */
function lastChecked(s, minutes) {
  var store = new DatabaseSync(s.dbFile);
  store.prepare('UPDATE sessions SET checked_at = ?').run(Date.now() - minutes * 60000);
  store.close();
}

/** Shows a session its person again, with a passkey: the finish's answer. */
async function checkAgain(s, cookie, credential) {
  var begun = await call(s, 'POST', '/api/auth/check/begin', undefined, { cookie: cookie });
  return call(s, 'POST', '/api/auth/check/finish', { ceremony: begun.json.ceremony, response: s.device.signIn(begun.json.options, { credential: credential }) }, { cookie: cookie });
}

test('security: removing a passkey ends the person\'s other sessions; the one asking and other people\'s stay (ADR 0083)', async function () {
  var s = await h.server();
  try {
    var people = await h.twoPeople(s);
    await addPasskey(s, people.bo);
    var laptop = (await signIn(s, s.device.credentials[1])).cookie;
    var phone = (await signIn(s, s.device.credentials[2])).cookie;
    var removed = await call(s, 'DELETE', q('/api/account/passkey', s.device.credentials[2].id), undefined, { cookie: laptop });
    assert.deepEqual(removed.json, { passkeys: 1, signedOut: 2 });
    var still = async function (cookie) { return (await call(s, 'GET', '/api/me', undefined, { cookie: cookie })).status; };
    assert.deepEqual([await still(laptop), await still(phone), await still(people.bo), await still(people.ada)], [200, 401, 401, 200]);
    // A removal that is refused ends nothing.
    var other = (await signIn(s, s.device.credentials[1])).cookie;
    assert.equal((await call(s, 'DELETE', q('/api/account/passkey', s.device.credentials[1].id), undefined, { cookie: laptop })).status, 409);
    assert.equal(await still(other), 200);
  } finally { await s.running.close(); }
});

test('security: a new passkey, removing one, new recovery codes and deleting the account need a passkey used in the last five minutes (ADR 0083)', async function () {
  var s = await h.server();
  try {
    var bo = (await h.twoPeople(s)).bo;
    var asks = [['POST', '/api/auth/passkeys/begin', {}], ['DELETE', q('/api/account/passkey', s.device.credentials[1].id), undefined], ['POST', '/api/account/recovery-codes', undefined], ['DELETE', '/api/account', { confirm: 'Writer' }]];
    lastChecked(s, 5);
    for (var i = 0; i < asks.length; i += 1) {
      var refused = await call(s, asks[i][0], asks[i][1], asks[i][2], { cookie: bo });
      assert.deepEqual([refused.status, refused.json], [403, { error: 'check_again' }], asks[i].join(' '));
    }
    assert.equal((await call(s, 'GET', '/api/account', undefined, { cookie: bo })).json.recoveryCodesLeft, 10, 'nothing changed');
    lastChecked(s, 4);
    assert.equal((await call(s, 'POST', '/api/account/recovery-codes', undefined, { cookie: bo })).status, 200, 'within the five minutes');
    lastChecked(s, 60);
    assert.deepEqual((await checkAgain(s, bo, s.device.credentials[1])).json, { checked: true });
    assert.deepEqual((await addPasskey(s, bo)).json, { passkeys: 2 });
    assert.equal((await call(s, 'DELETE', '/api/account', { confirm: 'Writer' }, { cookie: bo })).status, 200);
  } finally { await s.running.close(); }
});

test('security: the check takes only the person\'s own passkey, in their own session, and a refusal doesn\'t read as signed out', async function () {
  var s = await h.server();
  try {
    var people = await h.twoPeople(s);
    var bo = people.bo;
    assert.equal((await call(s, 'POST', '/api/auth/check/begin')).status, 401);
    assert.equal((await call(s, 'POST', '/api/auth/check/finish', {})).status, 401);
    lastChecked(s, 60);
    var begun = await call(s, 'POST', '/api/auth/check/begin', undefined, { cookie: bo });
    assert.deepEqual(begun.json.options.allowCredentials.map(function (c) { return c.id; }), [s.device.credentials[1].id], 'only theirs are asked for');
    var refused = await checkAgain(s, bo, s.device.credentials[0]);
    assert.deepEqual([refused.status, refused.json], [403, { error: 'check_failed' }], 'another person\'s passkey');
    var theirs = await call(s, 'POST', '/api/auth/check/finish', { ceremony: begun.json.ceremony, response: s.device.signIn(begun.json.options, { credential: s.device.credentials[1] }) }, { cookie: people.ada });
    assert.deepEqual([theirs.status, theirs.json], [403, { error: 'check_failed' }], 'another person\'s session');
    var forged = await call(s, 'POST', '/api/auth/check/begin', undefined, { cookie: bo });
    assert.equal((await call(s, 'POST', '/api/auth/check/finish', { ceremony: forged.json.ceremony, response: s.device.signIn(forged.json.options, { credential: s.device.credentials[1], challenge: 'AAAA' }) }, { cookie: bo })).status, 403);
    assert.equal((await call(s, 'POST', '/api/account/recovery-codes', undefined, { cookie: bo })).status, 403, 'still to be shown');
    assert.equal((await call(s, 'GET', '/api/me', undefined, { cookie: bo })).status, 200);
    // An authenticator told which passkeys will do may answer without the user handle.
    var bare = await call(s, 'POST', '/api/auth/check/begin', undefined, { cookie: bo });
    var answer = s.device.signIn(bare.json.options, { credential: s.device.credentials[1] });
    answer.response.userHandle = null;
    assert.equal((await call(s, 'POST', '/api/auth/check/finish', { ceremony: bare.json.ceremony, response: answer }, { cookie: bo })).status, 200);
  } finally { await s.running.close(); }
});

test('a writer who has lost a passkey removes it after using another, or with a recovery code (ADR 0088)', async function () {
  var s = await h.server();
  try {
    var bo = (await h.twoPeople(s)).bo;
    var codes = (await call(s, 'POST', '/api/account/recovery-codes', undefined, { cookie: bo })).json.recoveryCodes;
    await addPasskey(s, bo);
    var remove = function (n, cookie) { return call(s, 'DELETE', q('/api/account/passkey', s.device.credentials[n].id), undefined, { cookie: cookie }); };
    lastChecked(s, 60);
    assert.deepEqual((await remove(1, bo)).json, { error: 'check_again' });
    assert.equal((await checkAgain(s, bo, s.device.credentials[2])).status, 200, 'the passkey they still have');
    assert.deepEqual((await remove(1, bo)).json, { passkeys: 1, signedOut: 0 });

    // The last one lost too: a recovery code, a new passkey, and the lost one goes, however long they take.
    var back = (await call(s, 'POST', '/api/auth/recover', { code: codes[0] })).cookie;
    lastChecked(s, 60);
    assert.deepEqual((await remove(2, back)).json, { error: 'check_again' });
    await addPasskey(s, back);
    assert.deepEqual((await remove(2, back)).json, { passkeys: 1, signedOut: 1 });

    // With a passkey to spare, the recovery code alone is enough while it is fresh.
    await addPasskey(s, back);
    var again = (await call(s, 'POST', '/api/auth/recover', { code: codes[1] })).cookie;
    assert.equal((await remove(3, again)).json.passkeys, 1);
  } finally { await s.running.close(); }
});

test('signed in with a recovery code, a writer can add a passkey whenever they do, and it then counts as shown', async function () {
  var s = await h.server();
  try {
    var bo = (await h.twoPeople(s)).bo;
    var codes = (await call(s, 'POST', '/api/account/recovery-codes', undefined, { cookie: bo })).json.recoveryCodes;
    var back = (await call(s, 'POST', '/api/auth/recover', { code: codes[0] })).cookie;
    lastChecked(s, 600);
    assert.equal((await call(s, 'POST', '/api/account/recovery-codes', undefined, { cookie: back })).status, 403, 'new codes wait for a passkey');
    assert.deepEqual((await addPasskey(s, back)).json, { passkeys: 2 });
    assert.equal((await call(s, 'POST', '/api/account/recovery-codes', undefined, { cookie: back })).status, 200);
    lastChecked(s, 600);
    assert.equal((await call(s, 'POST', '/api/auth/passkeys/begin', {}, { cookie: back })).status, 403, 'once a passkey is in use, it is asked for');
  } finally { await s.running.close(); }
});
