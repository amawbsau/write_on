'use strict';

// The hosted app's account in jsdom (docs/adr/0006, W4a), against a stand-in for the server and
// for the browser's passkeys: the page shows the account only when /api/health answers as
// Write_On's; an invitation link opens registration, clears the link, and shows the recovery codes
// once; the person signs out and in again, or in with a recovery code; an admin makes, copies and
// revokes invitations; failures are said in the dialog. Without fetch (a file, the iPad's and
// Electron's builds) nothing shows. The real server and Chromium's passkeys: account.journey.test.js.
var test = require('node:test');
var assert = require('node:assert/strict');
var appDom = require('./helpers/app-dom.js');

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
    'GET /api/session': { status: 200, json: { user: user } }
  }, extra);
}

function open(server, url, passkeyFailure) {
  var dom = appDom.openApp({
    url: url || 'http://localhost/',
    beforeParse: function (win) {
      appDom.stubBrowserServices(win);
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
  var win = dom.window;
  return { dom: dom, win: win, doc: win.document, App: win.WriteOnApp };
}

function byId(ctx, id) { return ctx.doc.getElementById(id); }
function shown(ctx, id) { return !byId(ctx, id).classList.contains('wo-hidden'); }
function view(ctx) {
  return Array.prototype.filter.call(ctx.doc.querySelectorAll('[data-account-view]'), function (s) { return !s.classList.contains('wo-hidden'); })
    .map(function (s) { return s.getAttribute('data-account-view'); });
}
function settle() { return new Promise(function (resolve) { setTimeout(resolve, 20); }); }
async function ready(ctx) { await ctx.App.getState().accountReady; await settle(); }

test('without fetch (a file, the iPad\'s and Electron\'s builds) the account never shows and nothing is asked', async function () {
  var ctx = open(null);
  assert.equal(ctx.App.getState().accountReady, null);
  assert.equal(shown(ctx, 'accountBtn'), false);
  assert.equal(shown(ctx, 'settingsTab-account'), false, 'no Account tab in Settings (U10)');
  assert.equal(shown(ctx, 'mobileAccountBtn'), false);
  await appDom.closeApp(ctx.dom);
});

test('served by another server (a static one, the Windows launcher), the account stays hidden', async function () {
  var server = fakeServer({ 'GET /api/health': { status: 404, json: null } });
  var ctx = open(server, 'http://localhost/#invite=abcdefghijklmnopqrstuvwxyz');
  await ready(ctx);
  assert.equal(shown(ctx, 'accountBtn'), false);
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
  assert.equal(shown(ctx, 'accountBtn'), true);
  assert.equal(byId(ctx, 'accountBtn').textContent, 'Sign in');
  assert.equal(shown(ctx, 'accountModal'), true, 'the invitation opens the account');
  assert.deepEqual(view(ctx), ['register']);
  assert.equal(ctx.win.location.hash, '', 'the token leaves the address bar');
  assert.equal(ctx.win.location.search, '?x=1');

  byId(ctx, 'accountRegisterBtn').click();
  await settle();
  assert.match(byId(ctx, 'accountStatus').textContent, /name/i, 'a name is asked for before any passkey');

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
  assert.equal(byId(ctx, 'accountBtn').textContent.trim(), 'Account settings');
  assert.equal(ctx.doc.querySelector('.wo-topbar #accountBtn'), null, 'the top bar names no one, and has no account button (U1, U10)');

  byId(ctx, 'accountCopyCodesBtn').click();
  await settle();
  assert.match(await ctx.win.navigator.clipboard.readText(), /AAAA-BBBB-CCCC\nDDDD-EEEE-FFFF/);

  byId(ctx, 'accountCodesDoneBtn').click();
  await settle();
  assert.deepEqual(view(ctx), ['signedIn']);
  assert.equal(byId(ctx, 'accountCodesList').children.length, 0, 'the codes are gone from the page');
  assert.equal(JSON.stringify(ctx.App.getState()).indexOf('AAAA-BBBB'), -1, 'and never in the app\'s state');
  assert.equal(ctx.win.localStorage.getItem('writeon_docs_v1').indexOf('AAAA-BBBB'), -1);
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
  assert.match(byId(ctx, 'accountStatus').textContent, /cancelled/);
  assert.deepEqual(view(ctx), ['register']);
  assert.equal(byId(ctx, 'accountBtn').textContent, 'Sign in');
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
  assert.equal(shown(ctx, 'accountModal'), false, 'no invitation, so nothing opens by itself');
  byId(ctx, 'accountBtn').click();
  assert.deepEqual(view(ctx), ['signedOut']);

  byId(ctx, 'accountSignInBtn').click();
  await settle();
  assert.deepEqual(view(ctx), ['signedIn']);
  assert.equal(byId(ctx, 'settingsAccountWho').textContent, 'Signed in as Writer.', 'Settings\' Account says who (U10)');
  assert.equal(byId(ctx, 'accountBtn').textContent.trim(), 'Account settings');
  assert.equal(ctx.doc.querySelector('.wo-topbar #accountBtn'), null, 'the top bar names no one, and has no account button (U1, U10)');
  assert.equal(shown(ctx, 'accountAdmin'), false, 'a writer sees no invitations');

  byId(ctx, 'accountSignOutBtn').click();
  await settle();
  assert.deepEqual(view(ctx), ['signedOut']);
  assert.equal(byId(ctx, 'accountBtn').textContent, 'Sign in');
  assert.match(byId(ctx, 'accountStatus').textContent, /Signed out/);

  byId(ctx, 'accountRecoveryCode').value = 'BAD';
  byId(ctx, 'accountRecoverBtn').click();
  await settle();
  assert.match(byId(ctx, 'accountStatus').textContent, /recovery code doesn’t work/);
  byId(ctx, 'accountRecoveryCode').value = 'GOOD-CODE';
  byId(ctx, 'accountRecoverBtn').click();
  await settle();
  assert.deepEqual(view(ctx), ['signedIn']);
  assert.match(byId(ctx, 'accountStatus').textContent, /8 left/);
  assert.equal(byId(ctx, 'accountRecoveryCode').value, '');

  byId(ctx, 'closeAccountBtn').click();
  assert.equal(shown(ctx, 'accountModal'), false);
  await appDom.closeApp(ctx.dom);
});

test('an admin makes an invitation link, copies it, sees the list, and revokes one', async function () {
  var list = [{ id: 'inv1', admin: false, state: 'pending', expiresAt: Date.now() + 86400000 }, { id: 'inv0', admin: false, state: 'used', usedBy: 'Writer', usedAt: Date.now() }];
  var server = fakeServer(hostedRoutes(OWNER, {
    'GET /api/invitations': function () { return { status: 200, json: { invitations: list } }; },
    'POST /api/invitations': function (body) { return { status: 201, json: { url: 'http://localhost/#invite=newtoken', admin: body.admin, expiresAt: 1 } }; },
    'DELETE /api/invitations/invitation?id=inv1': function () { list = list.slice(1); return { status: 200, json: { revoked: true } }; },
    'POST /api/auth/signout': { status: 500, json: { error: 'internal' } }
  }));
  var ctx = open(server);
  await ready(ctx);
  assert.equal(byId(ctx, 'settingsAccountWho').textContent, 'Signed in as Owner.', 'Settings\' Account says who (U10)');
  assert.equal(byId(ctx, 'accountBtn').textContent.trim(), 'Account settings');
  assert.equal(ctx.doc.querySelector('.wo-topbar #accountBtn'), null, 'the top bar names no one, and has no account button (U1, U10)');
  byId(ctx, 'accountBtn').click();
  await settle();
  assert.deepEqual(view(ctx), ['signedIn']);
  assert.equal(shown(ctx, 'accountAdmin'), true);
  var rows = byId(ctx, 'accountInvitations').querySelectorAll('li');
  assert.equal(rows.length, 2);
  assert.match(rows[0].textContent, /Invitation: waiting; expires/);
  assert.equal(rows[1].querySelector('[data-revoke]'), null, 'a used invitation stays as the record');

  byId(ctx, 'accountInviteAdmin').checked = true;
  byId(ctx, 'accountInviteBtn').click();
  await settle();
  assert.deepEqual(server.calls.filter(function (c) { return c.key === 'POST /api/invitations'; })[0].body, { admin: true });
  assert.equal(shown(ctx, 'accountInviteLinkRow'), true);
  assert.equal(byId(ctx, 'accountInviteLink').value, 'http://localhost/#invite=newtoken');
  assert.match(byId(ctx, 'accountStatus').textContent, /An admin invitation is ready/);
  byId(ctx, 'accountCopyInviteBtn').click();
  await settle();
  assert.equal(await ctx.win.navigator.clipboard.readText(), 'http://localhost/#invite=newtoken');

  byId(ctx, 'accountInvitations').querySelector('[data-revoke="inv1"]').click();
  await settle();
  assert.match(byId(ctx, 'accountStatus').textContent, /Revoked/);
  assert.equal(byId(ctx, 'accountInvitations').querySelectorAll('li').length, 1);
  byId(ctx, 'accountInvitations').querySelector('li').click();

  byId(ctx, 'accountSignOutBtn').click();
  await settle();
  assert.match(byId(ctx, 'accountStatus').textContent, /500/, 'a failed sign-out says so and keeps the person signed in');
  assert.equal(byId(ctx, 'settingsAccountWho').textContent, 'Signed in as Owner.', 'Settings\' Account says who (U10)');
  assert.equal(byId(ctx, 'accountBtn').textContent.trim(), 'Account settings');
  assert.equal(ctx.doc.querySelector('.wo-topbar #accountBtn'), null, 'the top bar names no one, and has no account button (U1, U10)');
  await appDom.closeApp(ctx.dom);
});

test('an admin\'s calls that fail are said: the list, a new invitation, a revoke', async function () {
  var server = fakeServer(hostedRoutes(OWNER, {
    'GET /api/invitations': { status: 401, json: { error: 'not_signed_in' } },
    'POST /api/invitations': { status: 403, json: { error: 'admin_only' } }
  }));
  var ctx = open(server);
  await ready(ctx);
  byId(ctx, 'accountBtn').click();
  await settle();
  assert.match(byId(ctx, 'accountStatus').textContent, /signed out/i);
  byId(ctx, 'accountInviteBtn').click();
  await settle();
  assert.match(byId(ctx, 'accountStatus').textContent, /Only an admin/);
  assert.equal(shown(ctx, 'accountInviteLinkRow'), false);
  await appDom.closeApp(ctx.dom);
});

test('a failed revoke says so', async function () {
  var server = fakeServer(hostedRoutes(OWNER, {
    'GET /api/invitations': { status: 200, json: { invitations: [{ id: 'gone', admin: false, state: 'expired', expiresAt: 1 }] } },
    'DELETE /api/invitations/invitation?id=gone': { status: 409, json: { error: 'invitation_used' } }
  }));
  var ctx = open(server);
  await ready(ctx);
  byId(ctx, 'accountBtn').click();
  await settle();
  byId(ctx, 'accountInvitations').querySelector('[data-revoke]').click();
  await settle();
  assert.match(byId(ctx, 'accountStatus').textContent, /has been used/);
  await appDom.closeApp(ctx.dom);
});

test('a failed passkey sign-in is said, and the person stays signed out', async function () {
  var server = fakeServer(hostedRoutes(null, { 'POST /api/auth/signin/begin': { status: 429, json: { error: 'too_many_requests' } } }));
  var ctx = open(server);
  await ready(ctx);
  byId(ctx, 'accountBtn').click();
  byId(ctx, 'accountSignInBtn').click();
  await settle();
  assert.match(byId(ctx, 'accountStatus').textContent, /Too many tries/);
  assert.deepEqual(view(ctx), ['signedOut']);
  await appDom.closeApp(ctx.dom);
});

// Slice U10 (the owner, 13 December 2026): the account leaves the top bar for Settings, its last
// tab on the hosted app; the dialog is the same, and the palette and More still open it.
test('on the hosted app the account is Settings\' last tab: who is signed in, and a button that opens the account and gets the focus back', async function () {
  var server = fakeServer(hostedRoutes(OWNER, { 'GET /api/invitations': { status: 200, json: { invitations: [] } } }));
  var ctx = open(server);
  await ready(ctx);
  assert.equal(ctx.doc.querySelector('.wo-topbar #accountBtn'), null, 'not in the top bar');
  var tabs = Array.prototype.filter.call(ctx.doc.querySelectorAll('#settingsSections [role="tab"]'), function (t) { return !t.classList.contains('wo-hidden'); });
  assert.equal(tabs[tabs.length - 1].id, 'settingsTab-account', 'Account is the last tab');
  assert.equal(tabs[tabs.length - 1].textContent, 'Account');

  byId(ctx, 'settingsBtn').click();
  byId(ctx, 'settingsTab-account').click();
  assert.equal(shown(ctx, 'settingsPanel-account'), true);
  assert.equal(byId(ctx, 'settingsAccountWho').textContent, 'Signed in as Owner.');
  byId(ctx, 'accountBtn').focus();
  byId(ctx, 'accountBtn').click();
  assert.equal(shown(ctx, 'accountModal'), true, 'the same account dialog');
  assert.equal(shown(ctx, 'settingsModal'), true, 'over Settings');
  byId(ctx, 'closeAccountBtn').click();
  assert.equal(shown(ctx, 'accountModal'), false);
  assert.equal(ctx.doc.activeElement, byId(ctx, 'accountBtn'), 'the focus goes back to the button');
  await appDom.closeApp(ctx.dom);
});

test('on the hosted app the palette and the phone\'s More sheet open the account too', async function () {
  var server = fakeServer(hostedRoutes(null));
  var ctx = open(server);
  await ready(ctx);
  ctx.App.runCommand(ctx.win.WriteOnCommands.COMMANDS.filter(function (c) { return c.id === 'account.open'; })[0]);
  assert.equal(shown(ctx, 'accountModal'), true, 'from the palette');
  byId(ctx, 'closeAccountBtn').click();
  assert.equal(shown(ctx, 'mobileAccountBtn'), true, 'More has Account');
  byId(ctx, 'mobileAccountBtn').click();
  assert.equal(shown(ctx, 'accountModal'), true, 'from More');
  await appDom.closeApp(ctx.dom);
});

test('the palette lists Account only on the hosted app', function () {
  var Commands = require('../src/commands.js');
  var ids = function (settings) { return Commands.paletteCommands(Commands.COMMANDS, settings).map(function (c) { return c.id; }); };
  assert.equal(ids({ hosted: true }).indexOf('account.open') !== -1, true);
  assert.equal(ids({ hosted: false }).indexOf('account.open'), -1);
});
