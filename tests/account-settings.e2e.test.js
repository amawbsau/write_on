'use strict';

// Account settings in jsdom (docs/adr/0006, W8; the page's part, W8p), against the stand-in server:
// signed in on the hosted app, Settings' Account tab shows, in place (U11c), the person's passkeys
// (by number and dates, never their ids) and removes one after asking, never the last; makes new
// recovery codes after asking and shows them once, as registration does, never storing them; links
// the export; signs out everywhere, which signs this page out too; and deletes the account only
// once the person's name is typed, saying that backups keep it for a while and keeping the drafts on
// this device. A session that ended signs the page out. Signed out, or opened as a file, none of it
// shows. The real server in Chromium: account-settings.journey.test.js.
var test = require('node:test');
var assert = require('node:assert/strict');
var appDom = require('./helpers/app-dom.js');
var fakeServer = require('./helpers/fake-drafts-server.js').fakeServer;

var WRITER = { id: 'u1', name: 'Writer', admin: false };

/** The browser's passkeys: `passkey.fail` names the error `create` rejects with, else it makes one. */
function stubPasskeys(win, passkey) {
  win.PublicKeyCredential = { parseCreationOptionsFromJSON: function (j) { return j; }, parseRequestOptionsFromJSON: function (j) { return j; } };
  Object.defineProperty(win.navigator, 'credentials', {
    configurable: true,
    value: {
      create: function (options) {
        passkey.asked.push(options);
        if (passkey.fail) return Promise.reject(Object.assign(new Error('x'), { name: passkey.fail }));
        return Promise.resolve({ toJSON: function () { return { made: true }; } });
      },
      get: function () {
        passkey.used = (passkey.used || 0) + 1;
        if (passkey.waiting) passkey.waiting();
        if (passkey.getFails) return Promise.reject(Object.assign(new Error('x'), { name: passkey.getFails }));
        return Promise.resolve({ toJSON: function () { return { used: true }; } });
      }
    }
  });
}

function open(server, url, passkey) {
  return appDom.open({
    url: url,
    beforeParse: function (win) {
      if (server) win.fetch = server.fetch;
      if (passkey) stubPasskeys(win, passkey);
    }
  });
}

function settle() { return new Promise(function (resolve) { setTimeout(resolve, 20); }); }
async function ready(ctx) { await ctx.App.getState().accountReady; await settle(); }
function $(ctx, id) { return ctx.doc.getElementById(id); }
function hidden(ctx, id) { return $(ctx, id).classList.contains('wo-hidden'); }
function view(ctx) {
  return Array.prototype.filter.call(ctx.doc.querySelectorAll('[data-account-view]'), function (s) { return !s.classList.contains('wo-hidden'); })
    .map(function (s) { return s.getAttribute('data-account-view'); });
}
function status(ctx) { return $(ctx, 'accountStatus').textContent; }
function line(ctx, id) { return $(ctx, id).textContent; }
async function click(ctx, id) { $(ctx, id).click(); await settle(); }

function who(ctx) { return $(ctx, 'settingsAccountWho').textContent; }
async function openTab(ctx) {
  await click(ctx, 'settingsBtn');
  await click(ctx, 'settingsTab-account');
}

/** The Account tab, signed in: Account settings are sections of it, no second click (U11c). */
async function openSettings(ctx) {
  await openTab(ctx);
  assert.deepEqual(view(ctx), ['signedIn']);
  assert.equal(ctx.doc.querySelector('#settingsPanel-account [data-account-with="signedIn"]').classList.contains('wo-hidden'), false);
}

test('signed in, the Account tab lists the passkeys by dates and links the export, under Sign out', async function () {
  var server = fakeServer(WRITER);
  var ctx = open(server);
  await ready(ctx);
  await openSettings(ctx);
  var rows = Array.prototype.map.call(ctx.doc.querySelectorAll('#accountPasskeys li span'), function (s) { return s.textContent; });
  assert.equal(rows.length, 2);
  assert.match(rows[0], /^Passkey 1: made \d{1,2} [A-Z][a-z]{2} \d{4}; last used/);
  assert.match(rows[1], /^Passkey 2: .*not used yet$/);
  assert.equal($(ctx, 'accountPasskeys').textContent.indexOf('cred-'), -1, 'no passkey id is shown');
  assert.equal($(ctx, 'accountCodesLeft').textContent, '10 recovery codes left.');
  assert.equal($(ctx, 'accountExportLink').getAttribute('href'), '/api/account/export');
  assert.equal($(ctx, 'accountExportLink').hasAttribute('download'), true);
  assert.equal($(ctx, 'accountExportLink').textContent, 'Export everything', 'the export holds more than drafts, and its button says so (W14)');
  assert.equal($(ctx, 'accountExportLink').previousElementSibling.textContent,
    'Every draft kept on the server, with every version, and any pages you once published, with their images, in one file.', 'it says the export holds any pages too (PP4)');
  assert.match(ctx.doc.querySelector('[data-account-with="signedIn"]').textContent, /Backups keep it for a while/);
  var order = Array.prototype.map.call(ctx.doc.querySelectorAll('#settingsPanel-account #accountSignOutBtn, #settingsPanel-account #accountSettingsHeading'), function (n) { return n.id; });
  assert.deepEqual(order, ['accountSignOutBtn', 'accountSettingsHeading'], 'Sign out, then the account settings');
  await appDom.closeApp(ctx.dom);
});

test('a passkey is added on this device, and the list then has it; the first can then be removed', async function () {
  var server = fakeServer(WRITER);
  server.passkeys = [server.passkeys[0]];
  var passkey = { asked: [], fail: null };
  var ctx = open(server, null, passkey);
  await ready(ctx);
  await openSettings(ctx);
  assert.equal(ctx.doc.querySelectorAll('[data-remove-passkey]').length, 0, 'the only passkey stays');
  assert.match(ctx.doc.querySelector('[data-account-with="signedIn"]').textContent, /another device or password manager/);
  await click(ctx, 'accountAddPasskeyBtn');
  assert.equal(passkey.asked.length, 1);
  assert.equal(passkey.asked[0].publicKey.challenge, 'Y2hhbGxlbmdl');
  assert.deepEqual(server.passkeys[1].response, { made: true });
  assert.match(line(ctx, 'accountPasskeysStatus'), /Passkey added/, 'said beside the passkeys (HO-02)');
  assert.equal(status(ctx), '');
  var rows = Array.prototype.map.call(ctx.doc.querySelectorAll('#accountPasskeys li span'), function (s) { return s.textContent; });
  assert.equal(rows.length, 2);
  assert.match(rows[1], /^Passkey 2: .*not used yet$/);
  assert.ok(ctx.doc.querySelector('[data-remove-passkey="cred-one"]'), 'the first can now be removed');
  assert.equal($(ctx, 'accountAddPasskeyBtn').disabled, false);
  await appDom.closeApp(ctx.dom);
});

test('adding a passkey: a cancel says nothing, and a browser without passkeys says so', async function () {
  var server = fakeServer(WRITER);
  var passkey = { asked: [], fail: 'NotAllowedError' };
  var ctx = open(server, null, passkey);
  await ready(ctx);
  await openSettings(ctx);
  await click(ctx, 'accountAddPasskeyBtn');
  assert.equal(status(ctx) + line(ctx, 'accountPasskeysStatus'), '', 'cancelled by the person: no error');
  assert.equal(server.passkeys.length, 2);
  assert.equal($(ctx, 'accountAddPasskeyBtn').disabled, false);
  passkey.fail = 'NotSupportedError';
  await click(ctx, 'accountAddPasskeyBtn');
  assert.match(line(ctx, 'accountPasskeysStatus'), /can.t use passkeys/);
  await appDom.closeApp(ctx.dom);
});

test('a passkey is removed only after asking, and the last one can\'t be', async function () {
  var server = fakeServer(WRITER);
  var ctx = open(server);
  await ready(ctx);
  await openSettings(ctx);
  ctx.doc.querySelector('[data-remove-passkey="cred-two"]').click();
  await settle();
  assert.equal(hidden(ctx, 'accountConfirm'), false);
  assert.equal(hidden(ctx, 'accountConfirmNameRow'), true);
  assert.equal(ctx.doc.activeElement, $(ctx, 'accountConfirmCancelBtn'), 'focus on Cancel');
  await click(ctx, 'accountConfirmCancelBtn');
  assert.equal(hidden(ctx, 'accountConfirm'), true);
  assert.equal(server.passkeys.length, 2, 'Cancel removes nothing');

  ctx.doc.querySelector('[data-remove-passkey="cred-two"]').click();
  await settle();
  await click(ctx, 'accountConfirmBtn');
  assert.deepEqual(server.passkeys.map(function (p) { return p.id; }), ['cred-one']);
  assert.equal(line(ctx, 'accountPasskeysStatus'), 'Passkey removed: it no longer signs you in. Every other device is signed out; this one stays.', 'said beside the passkeys (HO-02, ADR 0083)');
  assert.equal(status(ctx), '');
  assert.equal(hidden(ctx, 'accountConfirm'), true);
  assert.equal(ctx.doc.activeElement, $(ctx, 'accountAddPasskeyBtn'), 'focus goes back to the passkeys');
  assert.equal(ctx.doc.querySelectorAll('#accountPasskeys li').length, 1);
  assert.equal(ctx.doc.querySelectorAll('[data-remove-passkey]').length, 0, 'the only passkey has no Remove');
  var call = server.calls.filter(function (c) { return c.key === 'DELETE /api/account/passkey'; })[0];
  assert.equal(call.headers['X-Write-On'], '1');
  await appDom.closeApp(ctx.dom);
});

test('the server\'s refusal of the last passkey is said in words', async function () {
  var server = fakeServer(WRITER);
  var ctx = open(server);
  await ready(ctx);
  await openSettings(ctx);
  server.passkeys = [server.passkeys[0]];
  ctx.doc.querySelector('[data-remove-passkey="cred-one"]').click();
  await settle();
  await click(ctx, 'accountConfirmBtn');
  assert.equal(hidden(ctx, 'accountConfirm'), false, 'the question stays open (HO-02)');
  assert.match(line(ctx, 'accountConfirmStatus'), /only passkey/, 'with the refusal inside it');
  assert.equal(status(ctx), '');
  assert.equal(server.user, WRITER, 'still signed in');
  await appDom.closeApp(ctx.dom);
});

test('new recovery codes are made after asking, shown once and never stored', async function () {
  var server = fakeServer(WRITER);
  server.codesLeft = 1;
  var ctx = open(server);
  await ready(ctx);
  await openSettings(ctx);
  assert.equal($(ctx, 'accountCodesLeft').textContent, '1 recovery code left.');
  await click(ctx, 'accountNewCodesBtn');
  assert.match($(ctx, 'accountConfirmText').textContent, /stop working/);
  await click(ctx, 'accountConfirmBtn');
  assert.deepEqual(view(ctx), ['codes']);
  var codes = Array.prototype.map.call(ctx.doc.querySelectorAll('#accountCodesList li'), function (li) { return li.textContent; });
  assert.equal(codes.length, 10);
  assert.match(status(ctx), /old ones no longer work/);
  var stored = JSON.stringify(ctx.win.localStorage) + JSON.stringify(ctx.win.sessionStorage);
  assert.equal(stored.indexOf(codes[0]), -1, 'the codes are never stored');
  await click(ctx, 'accountCodesDoneBtn');
  assert.equal(ctx.doc.querySelectorAll('#accountCodesList li').length, 0, 'forgotten once kept');
  assert.deepEqual(view(ctx), ['signedIn']);
  await appDom.closeApp(ctx.dom);
});

test('signing out everywhere signs this page out too, and syncing stops', async function () {
  var server = fakeServer(WRITER);
  var ctx = open(server);
  await ready(ctx);
  await openSettings(ctx);
  await click(ctx, 'accountSignOutEverywhereBtn');
  assert.equal(server.user, null);
  assert.deepEqual(view(ctx), ['signedOut']);
  assert.equal(who(ctx), 'No one is signed in on this device.');
  assert.match(status(ctx), /Signed out everywhere/);
  assert.equal(ctx.doc.activeElement, $(ctx, 'accountSignInBtn'));
  var before = server.draftCalls().length;
  await ctx.App.syncNow();
  await settle();
  assert.equal(server.draftCalls().length, before, 'nothing more is synced');
  await appDom.closeApp(ctx.dom);
});

test('deleting the account waits for the name, says why when refused, and keeps this device\'s drafts', async function () {
  var server = fakeServer(WRITER);
  server.onlyAdmin = true;
  var ctx = open(server);
  await ready(ctx);
  var draftsBefore = ctx.win.localStorage.length;
  await openSettings(ctx);
  await click(ctx, 'accountDeleteBtn');
  assert.equal(hidden(ctx, 'accountConfirmNameRow'), false);
  assert.equal(ctx.doc.activeElement, $(ctx, 'accountConfirmName'));
  assert.equal($(ctx, 'accountConfirmBtn').disabled, true);
  function typeName(text) {
    $(ctx, 'accountConfirmName').value = text;
    $(ctx, 'accountConfirmName').dispatchEvent(new ctx.win.Event('input', { bubbles: true }));
  }
  typeName('writer');
  assert.equal($(ctx, 'accountConfirmBtn').disabled, true, 'the name exactly');
  typeName('Writer ');
  assert.equal($(ctx, 'accountConfirmBtn').disabled, false);
  await click(ctx, 'accountConfirmBtn');
  // HO-02: the confirmation stays open with the refusal in it, not a screen above at the top of the tab.
  assert.equal(hidden(ctx, 'accountConfirm'), false, 'the confirmation stays open');
  assert.match(line(ctx, 'accountConfirmStatus'), /only admin, so the account stays/);
  assert.equal($(ctx, 'accountConfirmStatus').getAttribute('role'), 'alert');
  assert.ok($(ctx, 'accountConfirm').contains($(ctx, 'accountConfirmStatus')));
  assert.equal(status(ctx), '');
  assert.equal($(ctx, 'accountConfirmName').value, 'Writer ', 'what was typed is kept');
  assert.equal($(ctx, 'accountConfirmBtn').disabled, false);
  assert.equal(server.deleted, false);
  await click(ctx, 'accountConfirmCancelBtn');
  assert.equal(hidden(ctx, 'accountConfirm'), true);
  assert.equal(line(ctx, 'accountConfirmStatus'), '', 'Cancel takes the refusal with it');

  server.onlyAdmin = false;
  await click(ctx, 'accountDeleteBtn');
  typeName('Writer');
  await click(ctx, 'accountConfirmBtn');
  assert.equal(server.deleted, true);
  assert.deepEqual(server.calls.filter(function (c) { return c.key === 'DELETE /api/account'; }).map(function (c) { return c.body; }), [{ confirm: 'Writer' }, { confirm: 'Writer' }]);
  assert.deepEqual(view(ctx), ['signedOut']);
  assert.match(status(ctx), /account is deleted/);
  assert.match(status(ctx), /drafts on this device are still here/);
  assert.equal(who(ctx), 'No one is signed in on this device.');
  assert.ok(ctx.win.localStorage.length >= draftsBefore, 'nothing on this device is cleared');
  await appDom.closeApp(ctx.dom);
});

test('a session that ended before the Account tab opens signs the page out', async function () {
  var server = fakeServer(WRITER);
  var ctx = open(server);
  await ready(ctx);
  server.user = null;
  await openTab(ctx);
  assert.deepEqual(view(ctx), ['signedOut']);
  assert.match(status(ctx), /signed out/);
  assert.equal(who(ctx), 'No one is signed in on this device.');
  await appDom.closeApp(ctx.dom);
});

test('signed out, or as a file, there are no account settings to reach', async function () {
  var server = fakeServer(null);
  var ctx = open(server);
  await ready(ctx);
  await openTab(ctx);
  assert.deepEqual(view(ctx), ['signedOut']);
  assert.equal(ctx.doc.querySelector('[data-account-with="signedIn"]').classList.contains('wo-hidden'), true);
  assert.equal(server.calls.some(function (c) { return /account/.test(c.key); }), false);
  await appDom.closeApp(ctx.dom);
  var file = open(null);
  assert.equal(hidden(file, 'settingsTab-account'), true);
  await appDom.closeApp(file.dom);
});

test('HO-02: a result is said beside the button that asked: signing out everywhere that fails, and a confirmation that can\'t reach the server', async function () {
  var server = fakeServer(WRITER);
  var ctx = open(server);
  await ready(ctx);
  await openSettings(ctx);
  server.down = true;
  await click(ctx, 'accountSignOutEverywhereBtn');
  assert.match(line(ctx, 'accountSignOutEverywhereStatus'), /Can’t reach|reach drafti.ng/);
  assert.equal(status(ctx), '');
  assert.deepEqual(view(ctx), ['signedIn']);
  await click(ctx, 'accountNewCodesBtn');
  await click(ctx, 'accountConfirmBtn');
  assert.equal(hidden(ctx, 'accountConfirm'), false, 'the question stays open');
  assert.match(line(ctx, 'accountConfirmStatus'), /reach drafti.ng/);
  assert.equal(line(ctx, 'accountSignOutEverywhereStatus'), '', 'the last result gives way to the next');
  server.down = false;
  await click(ctx, 'accountConfirmBtn');
  assert.deepEqual(view(ctx), ['codes']);
  assert.equal(line(ctx, 'accountConfirmStatus'), '');
  await appDom.closeApp(ctx.dom);
});

test('HO-02: a session the server ended during a confirmation is said at the top, with the sign-in', async function () {
  var server = fakeServer(WRITER);
  var ctx = open(server);
  await ready(ctx);
  await openSettings(ctx);
  await click(ctx, 'accountNewCodesBtn');
  server.user = null;
  await click(ctx, 'accountConfirmBtn');
  assert.deepEqual(view(ctx), ['signedOut']);
  assert.match(status(ctx), /signed out/);
  assert.equal(hidden(ctx, 'accountConfirm'), true);
  await appDom.closeApp(ctx.dom);
});

test('ADR 0083: asked for the passkey again, the page says so where the change was asked, and makes it once it is used', async function () {
  var server = fakeServer(WRITER);
  var passkey = { asked: [], fail: null };
  var ctx = open(server, null, passkey);
  await ready(ctx);
  await openSettings(ctx);
  var said = [];

  server.checkAgain = true;
  passkey.waiting = function () { said.push(line(ctx, 'accountPasskeysStatus')); };
  await click(ctx, 'accountAddPasskeyBtn');
  assert.equal(server.passkeys.length, 3);
  assert.match(line(ctx, 'accountPasskeysStatus'), /Passkey added/);

  server.checkAgain = true;
  passkey.waiting = function () { said.push(line(ctx, 'accountConfirmStatus')); };
  passkey.getFails = 'NotAllowedError';
  await click(ctx, 'accountNewCodesBtn');
  await click(ctx, 'accountConfirmBtn');
  assert.equal(hidden(ctx, 'accountConfirm'), false, 'the question stays open');
  assert.match(line(ctx, 'accountConfirmStatus'), /^Nothing was changed/);
  assert.deepEqual(view(ctx), ['signedIn'], 'still signed in');
  passkey.getFails = null;
  await click(ctx, 'accountConfirmBtn');
  assert.deepEqual(view(ctx), ['codes']);
  await click(ctx, 'accountCodesDoneBtn');

  server.checkAgain = true;
  ctx.doc.querySelector('[data-remove-passkey]').click();
  await settle();
  await click(ctx, 'accountConfirmBtn');
  assert.equal(server.passkeys.length, 2);
  assert.match(line(ctx, 'accountPasskeysStatus'), /Passkey removed/);

  server.checkAgain = true;
  await click(ctx, 'accountDeleteBtn');
  $(ctx, 'accountConfirmName').value = 'Writer';
  $(ctx, 'accountConfirmName').dispatchEvent(new ctx.win.Event('input', { bubbles: true }));
  await click(ctx, 'accountConfirmBtn');
  assert.equal(server.deleted, true);
  assert.equal(passkey.used, 5);
  assert.deepEqual(said, Array(5).fill('Use your passkey once more, to show it’s you…'));
  await appDom.closeApp(ctx.dom);
});
