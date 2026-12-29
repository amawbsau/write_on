'use strict';

// The hosted app's account in jsdom (docs/adr/0006, W4a), against a stand-in for the server and
// for the browser's passkeys: the page shows the account only when /api/health answers as
// drafti.ng's; an invitation link opens registration, clears the link, and shows the recovery codes
// once; the person signs out and in again, or in with a recovery code; an admin makes, copies and
// revokes invitations; failures are said in Settings' Account tab, which holds the account in place
// (U11c). Without fetch (a file, the iPad's and Electron's builds) nothing shows. The real server and
// Chromium's passkeys: account.journey.test.js.
var test = require('node:test');
var assert = require('node:assert/strict');
var appDom = require('./helpers/app-dom.js');
var byId = appDom.byId;

var OWNER = { id: 'u1', name: 'Owner', admin: true };
var CODES = ['AAAA-BBBB-CCCC', 'DDDD-EEEE-FFFF'];

/** A stand-in server: `routes` maps "METHOD /path" to { status, json } or a function of the body. */
function fakeServer(routes) {
  var calls = [];
  function fetchImpl(route, init) {
    var key = init.method + ' ' + route;
    var body = init.body ? JSON.parse(init.body) : undefined;
    calls.push({ key: key, body: body, headers: init.headers });
    var answer = routes[key];
    if (typeof answer === 'function') answer = answer(body);
    if (!answer) answer = { status: 404, json: { error: 'not_found' } };
    return Promise.resolve({ status: answer.status, text: function () { return Promise.resolve(JSON.stringify(answer.json)); } });
  }
  return { fetch: fetchImpl, calls: calls };
}

function hostedRoutes(user, extra) {
  return Object.assign({
    'GET /api/health': { status: 200, json: { status: 'ok', version: '1' } },
    'GET /api/session': { status: 200, json: { user: user } },
    'GET /api/account': { status: 200, json: { user: user, passkeys: [{ id: 'cred-one', createdAt: 1, usedAt: 2 }], recoveryCodesLeft: 10 } }
  }, extra);
}

function open(server, url, passkeyFailure) {
  return appDom.open({
    url: url,
    beforeParse: function (win) {
      if (!server) return;
      win.fetch = server.fetch;
      win.PublicKeyCredential = {
        parseCreationOptionsFromJSON: function (j) { return j; },
        parseRequestOptionsFromJSON: function (j) { return j; }
      };
      Object.defineProperty(win.navigator, 'credentials', {
        configurable: true,
        value: {
          create: function () { return passkeyFailure ? Promise.reject(Object.assign(new Error('x'), { name: passkeyFailure })) : Promise.resolve({ toJSON: function () { return { made: true }; } }); },
          get: function () { return Promise.resolve({ toJSON: function () { return { used: true }; } }); }
        }
      });
    }
  });
}

function shown(ctx, id) { return !byId(ctx, id).classList.contains('wo-hidden'); }
function view(ctx) {
  return Array.prototype.filter.call(ctx.doc.querySelectorAll('[data-account-view]'), function (s) { return !s.classList.contains('wo-hidden'); })
    .map(function (s) { return s.getAttribute('data-account-view'); });
}
/** Settings, open at its Account tab. */
function accountTabOpen(ctx) { return shown(ctx, 'settingsModal') && shown(ctx, 'settingsPanel-account'); }
function who(ctx) { return byId(ctx, 'settingsAccountWho').textContent; }
async function openTab(ctx) {
  byId(ctx, 'settingsBtn').click();
  byId(ctx, 'settingsTab-account').click();
  await settle();
}
function settle() { return new Promise(function (resolve) { setTimeout(resolve, 20); }); }
async function ready(ctx) { await ctx.App.getState().accountReady; await settle(); }

test('without fetch (a file, the iPad\'s and Electron\'s builds) the account never shows and nothing is asked', async function () {
  var ctx = open(null);
  assert.equal(ctx.App.getState().accountReady, null);
  assert.equal(shown(ctx, 'settingsTab-account'), false, 'no Account tab in Settings (U10)');
  assert.equal(shown(ctx, 'mobileAccountBtn'), false);
  await appDom.closeApp(ctx.dom);
});

test('served by another server (a static one, the Windows launcher), the account stays hidden', async function () {
  var server = fakeServer({ 'GET /api/health': { status: 404, json: null } });
  var ctx = open(server, 'http://localhost/#invite=abcdefghijklmnopqrstuvwxyz');
  await ready(ctx);
  assert.equal(shown(ctx, 'settingsTab-account'), false);
  assert.deepEqual(server.calls.map(function (c) { return c.key; }), ['GET /api/health']);
  assert.equal(ctx.win.location.hash, '#invite=abcdefghijklmnopqrstuvwxyz', 'another server\'s link is left alone');
  await appDom.closeApp(ctx.dom);
});

test('an invitation link opens registration, clears the link, and shows the recovery codes once', async function () {
  var server = fakeServer(hostedRoutes(null, {
    'POST /api/auth/register/begin': function (body) {
      return body.name ? { status: 200, json: { ceremony: 'c1', options: { challenge: 'x' } } } : { status: 400, json: { error: 'name_required' } };
    },
    'POST /api/auth/register/finish': { status: 201, json: { user: OWNER, recoveryCodes: CODES } },
    'GET /api/invitations': { status: 200, json: { invitations: [] } }
  }));
  var ctx = open(server, 'http://localhost/?x=1#invite=abcdefghijklmnopqrstuvwxyz');
  await ready(ctx);
  assert.equal(shown(ctx, 'settingsTab-account'), true);
  assert.equal(who(ctx), 'No one is signed in on this device.');
  assert.equal(accountTabOpen(ctx), true, 'the invitation opens Settings at the Account tab');
  assert.deepEqual(view(ctx), ['register']);
  assert.equal(ctx.win.location.hash, '', 'the token leaves the address bar');
  assert.equal(ctx.win.location.search, '?x=1');

  byId(ctx, 'accountRegisterBtn').click();
  await settle();
  assert.match(byId(ctx, 'accountNameError').textContent, /name/i, 'a name is asked for before any passkey, under its box (HO-07)');

  byId(ctx, 'accountName').value = 'Owner';
  byId(ctx, 'accountRegisterBtn').click();
  await settle();
  var begin = server.calls.filter(function (c) { return c.key === 'POST /api/auth/register/begin'; })[0];
  assert.deepEqual(begin.body, { invitation: 'abcdefghijklmnopqrstuvwxyz', name: 'Owner' });
  assert.equal(begin.headers['X-Write-On'], '1');
  assert.deepEqual(server.calls.filter(function (c) { return c.key === 'POST /api/auth/register/finish'; })[0].body, { ceremony: 'c1', response: { made: true } });
  assert.deepEqual(view(ctx), ['codes']);
  assert.deepEqual(Array.prototype.map.call(byId(ctx, 'accountCodesList').children, function (li) { return li.textContent; }), CODES);
  assert.equal(byId(ctx, 'settingsAccountWho').textContent, 'Signed in as Owner.', 'Settings\' Account says who (U10)');
  assert.equal(ctx.doc.querySelector('.wo-topbar #accountBtn'), null, 'the top bar names no one, and has no account button (U1, U10)');

  byId(ctx, 'accountCopyCodesBtn').click();
  await settle();
  assert.match(await ctx.win.navigator.clipboard.readText(), /AAAA-BBBB-CCCC\nDDDD-EEEE-FFFF/);

  byId(ctx, 'accountCodesDoneBtn').click();
  await settle();
  assert.deepEqual(view(ctx), ['signedIn']);
  assert.equal(byId(ctx, 'accountCodesList').children.length, 0, 'the codes are gone from the page');
  assert.equal(JSON.stringify(ctx.App.getState()).indexOf('AAAA-BBBB'), -1, 'and never in the app\'s state');
  assert.equal(ctx.win.localStorage.getItem(appDom.KEYS.docs).indexOf('AAAA-BBBB'), -1);
  assert.equal(byId(ctx, 'accountUserName').textContent, 'Owner');
  await appDom.closeApp(ctx.dom);
});

test('a cancelled passkey is said in the dialog and nothing changes', async function () {
  var server = fakeServer(hostedRoutes(null, { 'POST /api/auth/register/begin': { status: 200, json: { ceremony: 'c', options: {} } } }));
  var ctx = open(server, 'http://localhost/#invite=abcdefghijklmnopqrstuvwxyz', 'NotAllowedError');
  await ready(ctx);
  byId(ctx, 'accountName').value = 'Owner';
  byId(ctx, 'accountRegisterBtn').click();
  await settle();
  assert.match(byId(ctx, 'accountRegisterError').textContent, /cancelled/);
  assert.deepEqual(view(ctx), ['register']);
  assert.equal(who(ctx), 'No one is signed in on this device.');
  await appDom.closeApp(ctx.dom);
});

test('signed out, the person signs in with a passkey; signs out; and back in with a recovery code', async function () {
  var writer = { id: 'u2', name: 'Writer', admin: false };
  var server = fakeServer(hostedRoutes(null, {
    'POST /api/auth/signin/begin': { status: 200, json: { ceremony: 'c2', options: {} } },
    'POST /api/auth/signin/finish': { status: 200, json: { user: writer } },
    'POST /api/auth/signout': { status: 200, json: { signedOut: true } },
    'POST /api/auth/recover': function (body) {
      return body.code === 'GOOD-CODE' ? { status: 200, json: { user: writer, codesLeft: 8 } } : { status: 401, json: { error: 'recovery_failed' } };
    }
  }));
  var ctx = open(server);
  await ready(ctx);
  assert.equal(shown(ctx, 'settingsModal'), false, 'no invitation, so nothing opens by itself');
  await openTab(ctx);
  assert.deepEqual(view(ctx), ['signedOut']);

  byId(ctx, 'accountSignInBtn').click();
  await settle();
  assert.deepEqual(view(ctx), ['signedIn']);
  assert.equal(byId(ctx, 'settingsAccountWho').textContent, 'Signed in as Writer.', 'Settings\' Account says who (U10)');
  assert.equal(ctx.doc.querySelector('.wo-topbar #accountBtn'), null, 'the top bar names no one, and has no account button (U1, U10)');
  assert.equal(shown(ctx, 'accountAdmin'), false, 'a writer sees no invitations');

  byId(ctx, 'accountSignOutBtn').click();
  await settle();
  assert.deepEqual(view(ctx), ['signedOut']);
  assert.equal(who(ctx), 'No one is signed in on this device.');
  assert.match(byId(ctx, 'accountStatus').textContent, /Signed out/);

  byId(ctx, 'accountRecoveryCode').value = 'BAD';
  byId(ctx, 'accountRecoverBtn').click();
  await settle();
  assert.match(byId(ctx, 'accountRecoveryCodeError').textContent, /recovery code doesn’t work/);
  byId(ctx, 'accountRecoveryCode').value = 'GOOD-CODE';
  byId(ctx, 'accountRecoverBtn').click();
  await settle();
  assert.deepEqual(view(ctx), ['signedIn']);
  assert.match(byId(ctx, 'accountStatus').textContent, /8 left/);
  assert.equal(byId(ctx, 'accountRecoveryCode').value, '');

  byId(ctx, 'closeSettingsBtn').click();
  assert.equal(shown(ctx, 'settingsModal'), false);
  await appDom.closeApp(ctx.dom);
});

function line(ctx, id) { return byId(ctx, id).textContent; }

// HO-02 and HO-03 (stream #259): each waiting invitation carries its own Copy and Revoke, and what happened is said beside the button.
test('an admin makes an invitation link, copies it from its row, sees the list, and revokes one', async function () {
  var today = new Date();
  var made = new Date(today.getFullYear(), today.getMonth(), today.getDate(), 0, 1).toISOString();
  var list = [{ id: 'inv1', admin: false, state: 'pending', createdAt: made, expiresAt: Date.now() + 86400000 }, { id: 'inv0', admin: false, state: 'used', usedBy: 'Writer', usedAt: Date.now() }];
  var server = fakeServer(hostedRoutes(OWNER, {
    'GET /api/invitations': function () { return { status: 200, json: { invitations: list } }; },
    'POST /api/invitations': function (body) {
      list = [{ id: 'inv2', admin: body.admin, state: 'pending', createdAt: new Date(today.getFullYear(), today.getMonth(), today.getDate(), 0, 2).toISOString(), expiresAt: Date.now() + 86400000 }].concat(list);
      return { status: 201, json: { id: 'inv2', url: 'http://localhost/#invite=newtoken', admin: body.admin, expiresAt: 1 } };
    },
    'DELETE /api/invitations/invitation?id=inv2': function () { list = list.slice(1); return { status: 200, json: { revoked: true } }; },
    'POST /api/auth/signout': { status: 500, json: { error: 'internal' } }
  }));
  var ctx = open(server);
  await ready(ctx);
  assert.equal(byId(ctx, 'settingsAccountWho').textContent, 'Signed in as Owner.', 'Settings\' Account says who (U10)');
  assert.equal(ctx.doc.querySelector('.wo-topbar #accountBtn'), null, 'the top bar names no one, and has no account button (U1, U10)');
  await openTab(ctx);
  assert.deepEqual(view(ctx), ['signedIn']);
  assert.equal(shown(ctx, 'accountAdmin'), true);
  var rows = byId(ctx, 'accountInvitations').querySelectorAll('li');
  assert.equal(rows.length, 2);
  assert.match(rows[0].textContent, /Invitation: made today at 00:01; waiting; expires/);
  assert.equal(rows[0].querySelector('[data-copy-invite]'), null, 'a link made in another session can\'t be copied: only its maker saw it');
  assert.equal(rows[1].querySelector('[data-revoke]'), null, 'a used invitation stays as the record');
  assert.equal(ctx.doc.getElementById('accountInviteLink'), null, 'no separate box for the link (HO-03)');

  byId(ctx, 'accountInviteAdmin').checked = true;
  byId(ctx, 'accountInviteBtn').click();
  await settle();
  assert.deepEqual(server.calls.filter(function (c) { return c.key === 'POST /api/invitations'; })[0].body, { admin: true });
  assert.match(line(ctx, 'accountInviteStatus'), /An admin invitation is ready: copy its link below/);
  assert.equal(byId(ctx, 'accountInviteStatus').getAttribute('role'), 'status');
  assert.equal(line(ctx, 'accountStatus'), '', 'not at the top of the tab, a screen away (HO-02)');
  rows = byId(ctx, 'accountInvitations').querySelectorAll('li');
  assert.equal(rows.length, 3);
  assert.match(rows[0].textContent, /Admin invitation: made today at 00:02; waiting/);
  var copy = rows[0].querySelector('[data-copy-invite="inv2"]');
  assert.equal(copy.textContent, 'Copy link');
  assert.equal(copy.getAttribute('aria-label'), 'Copy link: Admin invitation, made today at 00:02; waiting; expires ' + rows[0].textContent.split('expires ')[1].replace(/Copy link.*$/, ''));
  assert.equal(rows[0].querySelector('[data-revoke]').getAttribute('data-revoke'), 'inv2', 'Copy and Revoke act on the row they sit in');
  assert.equal(ctx.doc.documentElement.outerHTML.indexOf('newtoken'), -1, 'the link is kept in memory only, not in the page');
  copy.click();
  await settle();
  assert.equal(await ctx.win.navigator.clipboard.readText(), 'http://localhost/#invite=newtoken');
  assert.match(line(ctx, 'accountInviteStatus'), /copied/);

  byId(ctx, 'accountInvitations').querySelector('[data-revoke="inv2"]').click();
  await settle();
  assert.match(line(ctx, 'accountInviteStatus'), /Revoked: that link no longer works/);
  assert.equal(line(ctx, 'accountStatus'), '');
  assert.equal(byId(ctx, 'accountInvitations').querySelectorAll('li').length, 2);
  assert.equal(ctx.doc.querySelector('[data-copy-invite]'), null, 'a revoked link is nowhere left to copy (HO-03)');
  assert.equal(ctx.doc.activeElement, byId(ctx, 'accountInviteBtn'), 'focus isn\'t lost with the row');
  byId(ctx, 'accountInvitations').querySelector('li').click();

  byId(ctx, 'accountSignOutBtn').click();
  await settle();
  assert.match(byId(ctx, 'accountStatus').textContent, /500/, 'a failed sign-out says so and keeps the person signed in');
  assert.equal(byId(ctx, 'settingsAccountWho').textContent, 'Signed in as Owner.', 'Settings\' Account says who (U10)');
  await appDom.closeApp(ctx.dom);
});

test('signing out forgets the links made this session', async function () {
  var list = [];
  var server = fakeServer(hostedRoutes(OWNER, {
    'GET /api/invitations': function () { return { status: 200, json: { invitations: list } }; },
    'POST /api/invitations': function () {
      list = [{ id: 'inv2', admin: false, state: 'pending', createdAt: new Date().toISOString(), expiresAt: Date.now() + 86400000 }];
      return { status: 201, json: { id: 'inv2', url: 'http://localhost/#invite=newtoken', admin: false, expiresAt: 1 } };
    },
    'POST /api/auth/signout': { status: 200, json: { signedOut: true } },
    'POST /api/auth/signin/begin': { status: 200, json: { ceremony: 'c1', options: { challenge: 'x' } } },
    'POST /api/auth/signin/finish': { status: 200, json: { user: OWNER } }
  }));
  var ctx = open(server);
  await ready(ctx);
  await openTab(ctx);
  byId(ctx, 'accountInviteBtn').click();
  await settle();
  assert.ok(ctx.doc.querySelector('[data-copy-invite="inv2"]'));
  byId(ctx, 'accountSignOutBtn').click();
  await settle();
  assert.equal(line(ctx, 'accountInviteStatus'), '');
  byId(ctx, 'accountSignInBtn').click();
  await settle();
  await settle();
  assert.equal(byId(ctx, 'accountInvitations').querySelectorAll('li').length, 1);
  assert.equal(ctx.doc.querySelector('[data-copy-invite]'), null);
  await appDom.closeApp(ctx.dom);
});

test('an admin\'s calls that fail are said: the list, a new invitation, a revoke', async function () {
  var server = fakeServer(hostedRoutes(OWNER, {
    'GET /api/invitations': { status: 401, json: { error: 'not_signed_in' } },
    'POST /api/invitations': { status: 403, json: { error: 'admin_only' } }
  }));
  var ctx = open(server);
  await ready(ctx);
  await openTab(ctx);
  assert.match(byId(ctx, 'accountStatus').textContent, /signed out/i, 'an ended session is said at the top, with the sign-in');
  byId(ctx, 'accountInviteBtn').click();
  await settle();
  assert.match(line(ctx, 'accountInviteStatus'), /Only an admin/, 'beside the button that was pressed (HO-02)');
  assert.equal(ctx.doc.querySelector('[data-copy-invite]'), null);
  await appDom.closeApp(ctx.dom);
});

test('a failed revoke says so, beside the invitations', async function () {
  var server = fakeServer(hostedRoutes(OWNER, {
    'GET /api/invitations': { status: 200, json: { invitations: [{ id: 'gone', admin: false, state: 'expired', expiresAt: 1 }] } },
    'DELETE /api/invitations/invitation?id=gone': { status: 409, json: { error: 'invitation_used' } }
  }));
  var ctx = open(server);
  await ready(ctx);
  await openTab(ctx);
  byId(ctx, 'accountInvitations').querySelector('[data-revoke]').click();
  await settle();
  assert.match(line(ctx, 'accountInviteStatus'), /has been used/);
  assert.equal(line(ctx, 'accountStatus'), '');
  await appDom.closeApp(ctx.dom);
});

test('a failed passkey sign-in is said, and the person stays signed out', async function () {
  var server = fakeServer(hostedRoutes(null, { 'POST /api/auth/signin/begin': { status: 429, json: { error: 'too_many_requests' } } }));
  var ctx = open(server);
  await ready(ctx);
  await openTab(ctx);
  byId(ctx, 'accountSignInBtn').click();
  await settle();
  assert.match(byId(ctx, 'accountSignInError').textContent, /Too many tries/);
  assert.equal(byId(ctx, 'accountRecover').open, false, 'a passkey was not what failed: the recovery code stays folded');
  assert.deepEqual(view(ctx), ['signedOut']);
  await appDom.closeApp(ctx.dom);
});

// Slice U10 (the owner, 13 December 2026): the account leaves the top bar for Settings, its last
// tab on the hosted app. Slice U11c (the owner, 13 December: "please show account settings here,
// don't make people click again for no reason"): the tab holds the account itself, no second dialog;
// the palette, More, an invitation and the sync status open Settings at it.
function visibleIn(ctx, id) {
  var node = byId(ctx, id);
  return Boolean(node) && Boolean(node.closest('#settingsPanel-account')) && !node.closest('.wo-hidden');
}

test('on the hosted app the account is Settings\' last tab, and holds the account itself: no dialog, no second click', async function () {
  var server = fakeServer(hostedRoutes(OWNER, { 'GET /api/invitations': { status: 200, json: { invitations: [] } } }));
  var ctx = open(server);
  await ready(ctx);
  assert.equal(ctx.doc.querySelector('.wo-topbar #accountBtn'), null, 'not in the top bar');
  var tabs = Array.prototype.filter.call(ctx.doc.querySelectorAll('#settingsSections [role="tab"]'), function (t) { return !t.classList.contains('wo-hidden'); });
  assert.equal(tabs[tabs.length - 1].id, 'settingsTab-account', 'Account is the last tab');
  assert.equal(tabs[tabs.length - 1].textContent, 'Account');
  assert.equal(byId(ctx, 'accountModal'), null, 'no second dialog');
  assert.equal(byId(ctx, 'accountSettingsBtn'), null, 'no button to click again');
  await openTab(ctx);
  assert.equal(shown(ctx, 'settingsPanel-account'), true);
  assert.equal(byId(ctx, 'accountUserName').textContent, 'Owner');
  await appDom.closeApp(ctx.dom);
});

test('the Account tab shows each state\'s controls itself: signed out, signed in, and an admin\'s invitations', async function () {
  var signedOut = open(fakeServer(hostedRoutes(null)));
  await ready(signedOut);
  await openTab(signedOut);
  ['accountSignInBtn', 'accountRecoveryCode', 'accountRecoverBtn'].forEach(function (id) {
    assert.ok(byId(signedOut, id).closest('#settingsPanel-account') && !byId(signedOut, id).closest('.wo-hidden'), 'signed out: ' + id + ' in the tab');
  });
  assert.equal(visibleIn(signedOut, 'accountSignOutBtn'), false);
  assert.equal(visibleIn(signedOut, 'accountDeleteBtn'), false);
  assert.equal(shown(signedOut, 'settingsAccountWho'), true, 'says no one is signed in');
  await appDom.closeApp(signedOut.dom);

  var join = open(fakeServer(hostedRoutes(null)), 'http://localhost/#invite=abcdefghijklmnopqrstuvwxyz');
  await ready(join);
  assert.equal(visibleIn(join, 'accountName'), true, 'an invitation: the join form in the tab');
  assert.equal(visibleIn(join, 'accountRegisterBtn'), true);
  await appDom.closeApp(join.dom);

  var writer = { id: 'u2', name: 'Writer', admin: false };
  var server = fakeServer(hostedRoutes(writer));
  var signedIn = open(server);
  await ready(signedIn);
  await openTab(signedIn);
  ['accountSignOutBtn', 'accountSyncStatus', 'accountAddPasskeyBtn', 'accountNewCodesBtn', 'accountExportLink', 'accountSignOutEverywhereBtn', 'accountDeleteBtn'].forEach(function (id) {
    assert.equal(visibleIn(signedIn, id), true, 'signed in: ' + id + ' in the tab');
  });
  assert.equal(shown(signedIn, 'settingsAccountWho'), false, 'the tab\'s own line says who, once');
  assert.equal(byId(signedIn, 'accountPasskeys').querySelectorAll('li').length, 1, 'the passkeys loaded as the tab opened');
  assert.equal(byId(signedIn, 'accountCodesLeft').textContent, '10 recovery codes left.');
  assert.equal(visibleIn(signedIn, 'accountInviteBtn'), false, 'a writer sees no invitations');
  assert.equal(visibleIn(signedIn, 'accountSignInBtn'), false);
  await appDom.closeApp(signedIn.dom);

  var admin = open(fakeServer(hostedRoutes(OWNER, { 'GET /api/invitations': { status: 200, json: { invitations: [] } } })));
  await ready(admin);
  await openTab(admin);
  ['accountSignOutBtn', 'accountDeleteBtn', 'accountInviteAdmin', 'accountInviteBtn', 'accountInvitations'].forEach(function (id) {
    assert.equal(visibleIn(admin, id), true, 'an admin: ' + id + ' in the tab');
  });
  await appDom.closeApp(admin.dom);
});

test('on the hosted app the palette and the phone\'s More sheet open Settings at the Account tab', async function () {
  var server = fakeServer(hostedRoutes(null));
  var ctx = open(server);
  await ready(ctx);
  ctx.App.runCommand(ctx.win.WriteOnCommands.COMMANDS.filter(function (c) { return c.id === 'account.open'; })[0]);
  assert.equal(accountTabOpen(ctx), true, 'from the palette');
  assert.equal(byId(ctx, 'settingsTab-account').getAttribute('aria-selected'), 'true');
  byId(ctx, 'closeSettingsBtn').click();
  assert.equal(shown(ctx, 'settingsModal'), false);
  assert.equal(shown(ctx, 'mobileAccountBtn'), true, 'More has Account');
  byId(ctx, 'mobileAccountBtn').click();
  assert.equal(accountTabOpen(ctx), true, 'from More');
  assert.deepEqual(view(ctx), ['signedOut']);
  await appDom.closeApp(ctx.dom);
});

test('the palette lists Account only on the hosted app', function () {
  var Commands = require('../src/commands.js');
  var ids = function (settings) { return Commands.paletteCommands(Commands.COMMANDS, settings).map(function (c) { return c.id; }); };
  assert.equal(ids({ hosted: true }).indexOf('account.open') !== -1, true);
  assert.equal(ids({ hosted: false }).indexOf('account.open'), -1);
});
