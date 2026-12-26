'use strict';

// H2 of stream #259 (the owner's choices of 23 December 2026, ADR 0050) in jsdom, against the
// stand-in server: signed out on the hosted app the save status's popout says the draft is on this
// device only and offers to sign in (HO-05); an invitation is checked as the page arrives, so a
// dead or damaged link says so at once instead of asking for a name (HO-08); the writer names each
// passkey when adding it and in the list, and Remove names the one it removes (HO-09); and a saved
// AI key's line says how its try with the provider went (HO-15). The real server in Chromium:
// account.journey.test.js, account-settings.journey.test.js and ai-keys.journey.test.js.
var test = require('node:test');
var assert = require('node:assert/strict');
var appDom = require('./helpers/app-dom.js');
var fakeServer = require('./helpers/fake-drafts-server.js').fakeServer;

var WRITER = { id: 'u1', name: 'Writer', admin: false };
var TOKEN = 'abcdefghijklmnopqrstuvwxyz';
var DEAD = 'This invitation has been used, revoked or has expired. Ask for a new one.';

function open(server, url, settings) {
  return appDom.open({
    url: url,
    settings: settings,
    beforeParse: function (win) {
      if (!server) return;
      win.fetch = server.fetch;
      win.PublicKeyCredential = { parseCreationOptionsFromJSON: function (j) { return j; }, parseRequestOptionsFromJSON: function (j) { return j; } };
      Object.defineProperty(win.navigator, 'credentials', {
        configurable: true,
        value: {
          create: function () { return Promise.resolve({ toJSON: function () { return { made: true }; } }); },
          get: function () { return Promise.resolve({ toJSON: function () { return { used: true }; } }); }
        }
      });
    }
  });
}

function settle() { return new Promise(function (resolve) { setTimeout(resolve, 20); }); }
async function ready(ctx) {
  await ctx.App.getState().accountReady;
  await ctx.App.getState().aiKeysReady;
  await settle();
}
function $(ctx, id) { return ctx.doc.getElementById(id); }
function hidden(ctx, id) { return $(ctx, id).classList.contains('wo-hidden'); }
function view(ctx) {
  return Array.prototype.filter.call(ctx.doc.querySelectorAll('[data-account-view]'), function (s) { return !s.classList.contains('wo-hidden'); })
    .map(function (s) { return s.getAttribute('data-account-view'); });
}
function accountTabOpen(ctx) { return !hidden(ctx, 'settingsModal') && !hidden(ctx, 'settingsPanel-account'); }
async function click(ctx, target) {
  (typeof target === 'string' ? $(ctx, target) : target).click();
  await ctx.App.getState().aiKeysReady;
  await settle();
}
async function openAccountTab(ctx) {
  await click(ctx, 'settingsBtn');
  await click(ctx, 'settingsTab-account');
}
function tipLines(ctx) {
  return Array.prototype.map.call(ctx.doc.querySelectorAll('#saveStatusTip > div:not(.wo-save-tip-foot)'), function (n) { return n.textContent; });
}
function calls(server, key) { return server.calls.filter(function (c) { return c.key === key; }); }

// HO-05

test('signed out on the hosted app, the save popout says the draft is on this device only, and its button opens the Account tab', async function () {
  var ctx = open(fakeServer(null), 'http://localhost/');
  await ready(ctx);
  assert.deepEqual(tipLines(ctx), ['Saved on this device only · Sign in to sync']);
  var button = ctx.doc.querySelector('#saveStatusTip button');
  assert.equal(button.textContent, 'Sign in to sync');
  assert.equal(button.type, 'button');
  assert.ok($(ctx, 'saveStatusTip').classList.contains('has-action'), 'the popout takes a click while it holds a button');
  assert.equal(ctx.doc.querySelector('.wo-topbar #accountBtn'), null, 'no new control in the top bar (U10 stands)');
  $(ctx, 'saveNib').click();
  assert.ok($(ctx, 'saveNib').parentNode.classList.contains('is-open'));
  await click(ctx, button);
  assert.equal(accountTabOpen(ctx), true);
  assert.deepEqual(view(ctx), ['signedOut']);
  assert.equal($(ctx, 'saveNib').parentNode.classList.contains('is-open'), false, 'the popout closes behind it');
  await appDom.closeApp(ctx.dom);
});

test('signed in, opened as a file, or when the status needs the writer, the popout says what it always did', async function () {
  var signedIn = open(fakeServer(WRITER), 'http://localhost/');
  await ready(signedIn);
  assert.equal(signedIn.doc.querySelector('#saveStatusTip button'), null);
  assert.equal($(signedIn, 'saveStatusTip').classList.contains('has-action'), false);
  assert.equal($(signedIn, 'saveStatusTip').textContent.indexOf('this device only'), -1);
  await appDom.closeApp(signedIn.dom);

  var file = open(null);
  file.App.getState().saveShown = { state: 'saved', text: 'Saved', title: '', at: Date.now() };
  file.doc.getElementById('docTitleInput').dispatchEvent(new file.win.Event('input', { bubbles: true }));
  await new Promise(function (resolve) { setTimeout(resolve, 400); });
  assert.equal(file.doc.querySelector('#saveStatusTip button'), null);
  assert.deepEqual(tipLines(file), ['Saved just now']);
  await appDom.closeApp(file.dom);
});

test('signing in takes the line away, and signing out brings it back', async function () {
  var server = fakeServer(null);
  var ctx = open(server, 'http://localhost/');
  await ready(ctx);
  await openAccountTab(ctx);
  await click(ctx, 'accountSignInBtn');
  assert.deepEqual(view(ctx), ['signedIn']);
  assert.equal(ctx.doc.querySelector('#saveStatusTip button'), null, 'signed in: no offer to sign in');
  await click(ctx, 'accountSignOutBtn');
  assert.equal(ctx.doc.querySelector('#saveStatusTip button').textContent, 'Sign in to sync');
  await appDom.closeApp(ctx.dom);
});

// HO-08

test('a dead invitation link says so at once: no join form, no name asked for, the link cleared', async function () {
  var server = fakeServer(null);
  server.deadInvitations = [TOKEN];
  var ctx = open(server, 'http://localhost/#invite=' + TOKEN);
  await ready(ctx);
  assert.equal(accountTabOpen(ctx), true);
  assert.deepEqual(view(ctx), ['signedOut'], 'the way in for someone who has an account, not the join form');
  assert.equal($(ctx, 'accountStatus').textContent, DEAD);
  assert.equal(ctx.win.location.hash, '', 'the token leaves the address bar');
  assert.deepEqual(calls(server, 'POST /api/invitations/check').map(function (c) { return c.body; }), [{ invitation: TOKEN }]);
  assert.equal(calls(server, 'POST /api/auth/register/begin').length, 0);
  await appDom.closeApp(ctx.dom);
});

test('a damaged invitation link says it is incomplete and asks the server nothing about it', async function () {
  var server = fakeServer(null);
  var ctx = open(server, 'http://localhost/#invite=abc');
  await ready(ctx);
  assert.equal(accountTabOpen(ctx), true);
  assert.deepEqual(view(ctx), ['signedOut']);
  assert.equal($(ctx, 'accountStatus').textContent, 'This invitation link is incomplete. Ask for it again.');
  assert.equal(ctx.win.location.hash, '', 'the fragment leaves the address bar');
  assert.equal(calls(server, 'POST /api/invitations/check').length, 0);
  await appDom.closeApp(ctx.dom);
});

test('a live invitation is checked, then shows the join form as before', async function () {
  var server = fakeServer(null);
  var ctx = open(server, 'http://localhost/#invite=' + TOKEN);
  await ready(ctx);
  assert.deepEqual(view(ctx), ['register']);
  assert.equal($(ctx, 'accountStatus').textContent, '');
  assert.equal(calls(server, 'POST /api/invitations/check').length, 1);
  $(ctx, 'accountName').value = 'Newcomer';
  await click(ctx, 'accountRegisterBtn');
  assert.deepEqual(view(ctx), ['codes']);
  await appDom.closeApp(ctx.dom);
});

test('a link that is no invitation opens nothing', async function () {
  var server = fakeServer(null);
  var ctx = open(server, 'http://localhost/#section');
  await ready(ctx);
  assert.equal(hidden(ctx, 'settingsModal'), true);
  assert.equal(ctx.win.location.hash, '#section');
  await appDom.closeApp(ctx.dom);
});

// HO-09

function passkeyRows(ctx) {
  return Array.prototype.map.call(ctx.doc.querySelectorAll('#accountPasskeys li > span'), function (s) { return s.textContent; });
}

test('a passkey is added with the name typed for it, and is listed by that name', async function () {
  var server = fakeServer(WRITER);
  var ctx = open(server, 'http://localhost/');
  await ready(ctx);
  await openAccountTab(ctx);
  var name = $(ctx, 'accountPasskeyName');
  assert.equal(ctx.doc.querySelector('label[for="accountPasskeyName"]').textContent, 'A name for the new passkey');
  assert.equal(name.getAttribute('maxlength'), '40');
  name.value = 'MacBook';
  await click(ctx, 'accountAddPasskeyBtn');
  assert.deepEqual(calls(server, 'POST /api/auth/passkeys/begin')[0].body, { label: 'MacBook' });
  assert.equal(server.passkeys[2].label, 'MacBook');
  assert.match(passkeyRows(ctx)[2], /^MacBook: made .*not used yet$/);
  assert.match($(ctx, 'accountPasskeysStatus').textContent, /^“MacBook” added: it signs you in too\.$/);
  assert.equal(name.value, '', 'the box is ready for the next one');
  await appDom.closeApp(ctx.dom);
});

test('a passkey is renamed in the list: Rename opens a box on its row, Save keeps the name, and focus returns to the row', async function () {
  var server = fakeServer(WRITER);
  var ctx = open(server, 'http://localhost/');
  await ready(ctx);
  await openAccountTab(ctx);
  assert.match(passkeyRows(ctx)[0], /^Passkey 1: /);
  var rename = ctx.doc.querySelector('[data-rename-passkey="cred-one"]');
  assert.equal(rename.textContent, 'Rename');
  assert.match(rename.getAttribute('aria-label'), /^Rename: Passkey 1, made /);
  await click(ctx, rename);
  var box = ctx.doc.querySelector('#accountPasskeys input');
  assert.equal(ctx.doc.activeElement, box, 'focus in the box');
  assert.equal(box.value, '', 'an unnamed passkey starts empty');
  assert.equal(box.getAttribute('aria-label'), 'Name for Passkey 1');
  assert.equal(ctx.doc.querySelectorAll('#accountPasskeys input').length, 1, 'one row at a time');
  box.value = '1Password';
  await click(ctx, ctx.doc.querySelector('[data-save-passkey="cred-one"]'));
  assert.deepEqual(calls(server, 'PUT /api/account/passkey')[0].body, { label: '1Password' });
  assert.match(passkeyRows(ctx)[0], /^1Password: made /);
  assert.equal($(ctx, 'accountPasskeysStatus').textContent, 'Renamed to “1Password”.');
  assert.equal(ctx.doc.activeElement, ctx.doc.querySelector('[data-rename-passkey="cred-one"]'), 'focus back on the row\'s Rename');

  await click(ctx, ctx.doc.querySelector('[data-rename-passkey="cred-one"]'));
  box = ctx.doc.querySelector('#accountPasskeys input');
  assert.equal(box.value, '1Password', 'a named passkey starts with its name');
  box.value = 'Something else';
  await click(ctx, ctx.doc.querySelector('[data-cancel-passkey]'));
  assert.equal(calls(server, 'PUT /api/account/passkey').length, 1, 'Cancel changes nothing');
  assert.match(passkeyRows(ctx)[0], /^1Password: /);
  await appDom.closeApp(ctx.dom);
});

test('Enter in the box saves the name, Escape leaves it as it was without closing Settings; a refusal is said beside the passkeys', async function () {
  var server = fakeServer(WRITER);
  var ctx = open(server, 'http://localhost/');
  await ready(ctx);
  await openAccountTab(ctx);
  await click(ctx, ctx.doc.querySelector('[data-rename-passkey="cred-two"]'));
  var box = ctx.doc.querySelector('#accountPasskeys input');
  box.value = 'Phone';
  box.dispatchEvent(new ctx.win.KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }));
  await settle();
  assert.equal(server.passkeys[1].label, 'Phone');
  await click(ctx, ctx.doc.querySelector('[data-rename-passkey="cred-two"]'));
  box = ctx.doc.querySelector('#accountPasskeys input');
  box.value = 'Never kept';
  box.dispatchEvent(new ctx.win.KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
  await settle();
  assert.equal(ctx.doc.querySelector('#accountPasskeys input'), null);
  assert.equal(hidden(ctx, 'settingsModal'), false, 'Escape closed the box, not Settings');
  assert.equal(server.passkeys[1].label, 'Phone');

  await click(ctx, ctx.doc.querySelector('[data-rename-passkey="cred-two"]'));
  box = ctx.doc.querySelector('#accountPasskeys input');
  box.removeAttribute('maxlength');
  box.value = 'x'.repeat(41);
  await click(ctx, ctx.doc.querySelector('[data-save-passkey="cred-two"]'));
  assert.equal($(ctx, 'accountPasskeysStatus').textContent, 'A passkey’s name is one line of up to 40 characters.');
  assert.ok(ctx.doc.querySelector('#accountPasskeys input'), 'the box stays open with what was typed');
  await appDom.closeApp(ctx.dom);
});

test('Remove names the passkey it removes, in its button and in the question', async function () {
  var server = fakeServer(WRITER);
  server.passkeys[1].label = 'Lost phone';
  var ctx = open(server, 'http://localhost/');
  await ready(ctx);
  await openAccountTab(ctx);
  var remove = ctx.doc.querySelector('[data-remove-passkey="cred-two"]');
  assert.match(remove.getAttribute('aria-label'), /^Remove: Lost phone, made /);
  await click(ctx, remove);
  assert.equal($(ctx, 'accountConfirmText').textContent, 'Remove “Lost phone”? The device or password manager that holds it won’t sign you in any more, and every device but this one is signed out.');
  await click(ctx, 'accountConfirmCancelBtn');
  await click(ctx, ctx.doc.querySelector('[data-remove-passkey="cred-one"]'));
  assert.match($(ctx, 'accountConfirmText').textContent, /^Remove Passkey 1 \(made .*\)\? The device or password manager/);
  await appDom.closeApp(ctx.dom);
});

// HO-15

function standInKey() {
  return 'test-' + Math.random().toString(36).slice(2) + Date.now().toString(36);
}

async function saveKey(ctx) {
  $(ctx, 'settingApiKey').value = standInKey();
  $(ctx, 'settingApiKey').dispatchEvent(new ctx.win.Event('input', { bubbles: true }));
  await click(ctx, 'aiStoreKeyBtn');
}

async function openAi(server) {
  var ctx = open(server, 'http://localhost/', { provider: 'anthropic' });
  await ready(ctx);
  await click(ctx, 'settingsBtn');
  return ctx;
}

test('a saved key the provider took reads Ready, with its tick', async function () {
  var server = fakeServer(WRITER);
  var ctx = await openAi(server);
  await saveKey(ctx);
  assert.match($(ctx, 'aiStoredStatus').textContent, /^Ready: your Anthropic key is kept on your account/);
  assert.equal(hidden(ctx, 'aiStoredTick'), false);
  assert.match(ctx.doc.getElementById('toastContainer').textContent, /Anthropic accepted it/);
  await appDom.closeApp(ctx.dom);
});

test('a saved key the provider refused says so, with no tick and Replace key… beside it; it says so again on the next visit', async function () {
  var server = fakeServer(WRITER);
  server.tried = 'refused';
  var ctx = await openAi(server);
  await saveKey(ctx);
  var refused = 'Anthropic refused this key, so AI won’t work with it. Replace it with a key that works, or remove it.';
  assert.equal($(ctx, 'aiStoredStatus').textContent, refused);
  assert.equal(hidden(ctx, 'aiStoredTick'), true, 'no tick for a key that doesn\'t work');
  assert.equal(hidden(ctx, 'aiReplaceKeyBtn'), false);
  assert.equal(hidden(ctx, 'aiDeleteStoredKeyBtn'), false);
  assert.ok($(ctx, 'aiStoredRow').classList.contains('is-refused'));
  assert.match(ctx.doc.getElementById('toastContainer').textContent, /Anthropic refused it/);
  await appDom.closeApp(ctx.dom);

  var again = await openAi(server);
  assert.equal($(again, 'aiStoredStatus').textContent, refused);
  await appDom.closeApp(again.dom);
});

test('a provider that couldn\'t be reached loses no key and calls none bad', async function () {
  var server = fakeServer(WRITER);
  server.tried = 'unreachable';
  var ctx = await openAi(server);
  await saveKey(ctx);
  assert.equal($(ctx, 'aiStoredStatus').textContent, 'Saved; could not reach Anthropic to try it. The key is kept on your account and is used the next time you ask for AI.');
  assert.equal(hidden(ctx, 'aiStoredTick'), true);
  assert.equal($(ctx, 'aiStoredRow').classList.contains('is-refused'), false);
  assert.ok(server.aiKeys.anthropic, 'the key is kept');
  await appDom.closeApp(ctx.dom);
});

test('an Azure key is saved with the endpoint and API version in Settings, so the server can try it there', async function () {
  var server = fakeServer(WRITER);
  var ctx = open(server, 'http://localhost/', { provider: 'azure', azureEndpoint: 'https://my-resource.openai.azure.com', azureApiVersion: '2024-10-21' });
  await ready(ctx);
  await click(ctx, 'settingsBtn');
  await saveKey(ctx);
  var body = calls(server, 'PUT /api/ai-keys')[0].body;
  assert.deepEqual([body.provider, body.endpoint, body.apiVersion], ['azure', 'https://my-resource.openai.azure.com', '2024-10-21']);
  await appDom.closeApp(ctx.dom);
});

// The popout's button by keyboard (HO-05): the popout shows by itself only while the nib holds the focus, so it is
// held open as Tab crosses to the button, and a redraw (every save, every few seconds) doesn't take the focus away.

function key(ctx, target, name, shift) {
  target.dispatchEvent(new ctx.win.KeyboardEvent('keydown', { key: name, shiftKey: Boolean(shift), bubbles: true, cancelable: true }));
}

test('Tab from the nib holds the popout open for its button; leaving the button lets it go', async function () {
  var ctx = open(fakeServer(null), 'http://localhost/');
  await ready(ctx);
  var nib = $(ctx, 'saveNib');
  var wrap = nib.parentNode;
  key(ctx, nib, 'Tab', true);
  assert.equal(wrap.classList.contains('is-open'), false, 'Shift+Tab goes the other way');
  key(ctx, nib, 'Enter');
  assert.equal(wrap.classList.contains('is-open'), false);
  wrap.classList.add('is-shut');
  key(ctx, nib, 'Tab');
  assert.equal(wrap.classList.contains('is-open'), false, 'closed with Escape, it stays closed');
  wrap.classList.remove('is-shut');
  key(ctx, nib, 'Tab');
  assert.equal(wrap.classList.contains('is-open'), true);
  var button = ctx.doc.querySelector('#saveStatusTip button');
  button.focus();
  button.blur();
  await settle(); // the blur is read a moment later, as Chromium blurs a button on its way out too (H4)
  assert.equal(wrap.classList.contains('is-open'), false, 'the focus left: the popout goes');
  await appDom.closeApp(ctx.dom);
});

test('a redraw of the popout keeps the focus on its button, and the popout open; a redraw with nothing focused opens nothing', async function () {
  var ctx = open(fakeServer(null), 'http://localhost/');
  await ready(ctx);
  var wrap = $(ctx, 'saveNib').parentNode;
  ctx.App.getState().saveShown = { state: 'saved', text: 'Saved', title: '', at: Date.now() };
  $(ctx, 'settingsBtn').click(); // anything that draws the account again draws the status again
  $(ctx, 'closeSettingsBtn').click();
  ctx.doc.activeElement.blur();
  var first = ctx.doc.querySelector('#saveStatusTip button');
  first.focus();
  assert.equal(ctx.doc.activeElement, first);
  $(ctx, 'docTitleInput').value = 'A new title';
  $(ctx, 'docTitleInput').dispatchEvent(new ctx.win.Event('input', { bubbles: true }));
  await new Promise(function (resolve) { setTimeout(resolve, 500); });
  var second = ctx.doc.querySelector('#saveStatusTip button');
  assert.notEqual(second, first, 'the popout was drawn again by the save');
  assert.equal(ctx.doc.activeElement, second, 'and its button still holds the focus');
  assert.equal(wrap.classList.contains('is-open'), true);
  assert.match(tipLines(ctx)[0], /^Saved on this device only · Sign in to sync$/);

  second.blur();
  await settle();
  $(ctx, 'docTitleInput').value = 'Another title';
  $(ctx, 'docTitleInput').dispatchEvent(new ctx.win.Event('input', { bubbles: true }));
  await new Promise(function (resolve) { setTimeout(resolve, 500); });
  assert.equal(wrap.classList.contains('is-open'), false, 'nothing was focused, so nothing is opened');
  await appDom.closeApp(ctx.dom);
});

test('a name emptied in the list goes back to the passkey\'s number; other keys in the box do nothing', async function () {
  var server = fakeServer(WRITER);
  server.passkeys[0].label = 'MacBook';
  var ctx = open(server, 'http://localhost/');
  await ready(ctx);
  await openAccountTab(ctx);
  key(ctx, ctx.doc.querySelector('[data-rename-passkey="cred-one"]'), 'Enter');
  assert.equal(ctx.doc.querySelector('#accountPasskeys input'), null, 'a key on a button is the button\'s own');
  await click(ctx, ctx.doc.querySelector('[data-rename-passkey="cred-one"]'));
  var box = ctx.doc.querySelector('#accountPasskeys input');
  key(ctx, box, 'a');
  assert.ok(ctx.doc.querySelector('#accountPasskeys input'), 'typing leaves the box open');
  box.value = '   ';
  await click(ctx, ctx.doc.querySelector('[data-save-passkey="cred-one"]'));
  assert.equal(server.passkeys[0].label, '');
  assert.equal($(ctx, 'accountPasskeysStatus').textContent, 'Name removed: it is listed by its number again.');
  assert.match(passkeyRows(ctx)[0], /^Passkey 1: /);
  ctx.doc.querySelector('#accountPasskeys li > span').click();
  await settle();
  assert.equal(hidden(ctx, 'accountConfirm'), true, 'a click on a row\'s words does nothing');
  await appDom.closeApp(ctx.dom);
});
