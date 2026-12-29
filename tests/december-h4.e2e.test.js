'use strict';

// H4 of stream #259 (the owner's choices of 24 December 2026) in jsdom, against the stand-in server:
// the first-run tour waits for an invitation to be dealt with (HO-06 A); sign-in and join failures are
// said at the field they concern, as errors, with what to do next, and Enter submits (HO-07 C); the box
// that confirms deleting the account shows the name to type and says when it doesn't match yet
// (HO-10 B); the deletion says the published pages, their index, feed and @name go too, and offers the
// export inside the confirmation (HO-11 B). And two leftovers: the save popout's "Sign in to sync" keeps
// the focus through a redraw as Chromium blurs it (H2), and focus goes to the recovery codes after
// joining (H1). Layout, the disabled look and the real server: december-h4.journey.test.js.
var test = require('node:test');
var assert = require('node:assert/strict');
var appDom = require('./helpers/app-dom.js');
var fakeServer = require('./helpers/fake-drafts-server.js').fakeServer;

var HAZEL = { id: 'u1', name: 'Hazel Marsh', admin: false };
var TOKEN = 'abcdefghijklmnopqrstuvwxyz';
var INVITE = 'http://localhost/#invite=' + TOKEN;

function open(server, url, options) {
  var o = options || {};
  return appDom.open({
    url: url || 'http://localhost/',
    firstRun: o.firstRun,
    beforeParse: function (win) {
      win.fetch = server.fetch;
      win.PublicKeyCredential = { parseCreationOptionsFromJSON: function (j) { return j; }, parseRequestOptionsFromJSON: function (j) { return j; } };
      function key(kind, json) {
        return function () {
          if (o.keyFails) return Promise.reject(Object.assign(new Error(kind), { name: o.keyFails }));
          return Promise.resolve({ toJSON: function () { return json; } });
        };
      }
      Object.defineProperty(win.navigator, 'credentials', { configurable: true, value: { create: key('create', { made: true }), get: key('get', { used: true }) } });
    }
  });
}

function settle() { return new Promise(function (resolve) { setTimeout(resolve, 20); }); }
async function ready(ctx) {
  await ctx.App.getState().recoveryReady;
  await ctx.App.getState().accountReady;
  await ctx.App.getState().aiKeysReady;
  await settle();
}
function $(ctx, id) { return ctx.doc.getElementById(id); }
function shown(ctx, id) { return appDom.shown(ctx, id); }
function owedLeft(ctx) { return JSON.parse(ctx.win.localStorage.getItem(appDom.KEYS.settings)).startOwed.left; }
function text(ctx, id) { return $(ctx, id).textContent; }
function focused(ctx) { return ctx.doc.activeElement.id; }
function view(ctx) {
  return Array.prototype.filter.call(ctx.doc.querySelectorAll('[data-account-view]'), function (s) { return !s.classList.contains('wo-hidden'); })
    .map(function (s) { return s.getAttribute('data-account-view'); });
}
async function click(ctx, id) {
  $(ctx, id).click();
  await settle();
}
function type(ctx, id, value) {
  $(ctx, id).value = value;
  $(ctx, id).dispatchEvent(new ctx.win.Event('input', { bubbles: true }));
}
async function press(ctx, id, key) {
  var ev = new ctx.win.KeyboardEvent('keydown', { key: key, bubbles: true, cancelable: true });
  $(ctx, id).dispatchEvent(ev);
  await settle();
  return ev;
}
async function openAccountTab(ctx) {
  await click(ctx, 'settingsBtn');
  await click(ctx, 'settingsTab-account');
}
function calls(server, key) { return server.calls.filter(function (c) { return c.key === key; }); }

// HO-06 (and FW-01, ADR 0067: the tour no longer opens by itself; the first launch's line is what waits)

test('with an invitation in the address the first launch\'s line waits: it is offered when Settings closes, after the codes are kept (HO-06)', async function () {
  var ctx = open(fakeServer(null), INVITE, { firstRun: true });
  await ready(ctx);
  assert.deepEqual(view(ctx), ['register']);
  assert.equal(shown(ctx, 'startOffer'), false, 'nothing offered under the join form');
  assert.equal(owedLeft(ctx), 3, 'but owed from now, on this device: an invitation left half-way does not lose it (T6)');
  assert.equal(shown(ctx, 'tourCard'), false, 'and no tour over it');
  type(ctx, 'accountName', 'Hazel Marsh');
  await click(ctx, 'accountRegisterBtn');
  assert.deepEqual(view(ctx), ['codes']);
  assert.equal(shown(ctx, 'startOffer'), false, 'nor under the recovery codes');
  await click(ctx, 'accountCodesDoneBtn');
  assert.equal(shown(ctx, 'startOffer'), false, 'Settings is still open');
  await click(ctx, 'closeSettingsBtn');
  assert.equal(shown(ctx, 'startOffer'), true, 'the invitation dealt with and Settings closed: the tour and the sample are offered');
  assert.equal(owedLeft(ctx), 2);
  assert.equal(shown(ctx, 'tourCard'), false, 'offered, not started');
  await click(ctx, 'startOfferTourBtn');
  assert.equal(text(ctx, 'tourCount'), '1 of 8');
  assert.equal(focused(ctx), 'tourTitle');
  await click(ctx, 'tourSkipBtn');
  assert.equal(owedLeft(ctx), 0, 'the tour taken: answered');
  await click(ctx, 'settingsBtn');
  await click(ctx, 'saveSettingsBtn');
  assert.equal(shown(ctx, 'startOffer'), false, 'once only: closing Settings later offers nothing');
  assert.equal(shown(ctx, 'tourCard'), false);
  await appDom.closeApp(ctx.dom);
});

test('an invitation put aside, or a dead one, holds the line only until Settings is closed (HO-06)', async function () {
  var aside = open(fakeServer(null), INVITE, { firstRun: true });
  await ready(aside);
  assert.equal(shown(aside, 'startOffer'), false);
  await click(aside, 'saveSettingsBtn');
  assert.equal(shown(aside, 'startOffer'), true);
  await appDom.closeApp(aside.dom);

  var server = fakeServer(null);
  server.deadInvitations = [TOKEN];
  var dead = open(server, INVITE, { firstRun: true });
  await ready(dead);
  assert.match(text(dead, 'accountStatus'), /used, revoked or has expired/);
  assert.equal(shown(dead, 'startOffer'), false, 'the dead link\'s words have nothing under them either');
  await click(dead, 'closeSettingsBtn');
  assert.equal(shown(dead, 'startOffer'), true);
  await appDom.closeApp(dead.dom);
});

test('without an invitation, or where the page is not drafti.ng\'s server, the first launch offers its line at once (HO-06)', async function () {
  var plain = open(fakeServer(null), 'http://localhost/', { firstRun: true });
  await ready(plain);
  assert.equal(shown(plain, 'startOffer'), true);
  assert.equal(shown(plain, 'tourCard'), false);
  await appDom.closeApp(plain.dom);

  var elsewhere = open({ fetch: function () { return Promise.resolve({ status: 404, text: function () { return Promise.resolve('Not found'); } }); } }, INVITE, { firstRun: true });
  await ready(elsewhere);
  assert.equal(shown(elsewhere, 'settingsModal'), false, 'no account here: nothing opened');
  assert.equal(shown(elsewhere, 'startOffer'), true, 'so nothing holds the line');
  await appDom.closeApp(elsewhere.dom);
});

// HO-07

test('joining with no name says so under the name, marks the field and puts the focus there; Enter in the box joins (HO-07)', async function () {
  var server = fakeServer(null);
  var ctx = open(server, INVITE);
  await ready(ctx);
  await click(ctx, 'accountRegisterBtn');
  assert.equal(text(ctx, 'accountNameError'), 'Type your name, then press “Make a passkey and join”.');
  assert.equal($(ctx, 'accountNameError').getAttribute('role'), 'alert');
  assert.equal($(ctx, 'accountName').getAttribute('aria-invalid'), 'true');
  assert.equal($(ctx, 'accountName').getAttribute('aria-describedby'), 'accountNameError');
  assert.equal(focused(ctx), 'accountName');
  assert.equal(text(ctx, 'accountStatus'), '', 'not at the top of the tab, above the explanation');
  assert.equal(calls(server, 'POST /api/auth/register/begin').length, 0);

  type(ctx, 'accountName', 'Hazel Marsh');
  assert.equal((await press(ctx, 'accountName', 'a')).defaultPrevented, false, 'other keys are the box\'s own');
  var enter = await press(ctx, 'accountName', 'Enter');
  assert.equal(enter.defaultPrevented, true);
  assert.deepEqual(calls(server, 'POST /api/auth/register/begin')[0].body, { invitation: TOKEN, name: 'Hazel Marsh' });
  assert.deepEqual(view(ctx), ['codes']);
  assert.equal(text(ctx, 'accountNameError'), '');
  assert.equal($(ctx, 'accountName').hasAttribute('aria-invalid'), false);
  assert.equal(focused(ctx), 'accountCodesHeading', 'focus goes to the codes, not to nowhere (H1\'s leftover)');
  assert.equal($(ctx, 'accountCodesHeading').getAttribute('tabindex'), '-1');
  await appDom.closeApp(ctx.dom);
});

test('a passkey not made while joining is said under the button, with how to try again; the name is not marked (HO-07)', async function () {
  var ctx = open(fakeServer(null), INVITE, { keyFails: 'NotAllowedError' });
  await ready(ctx);
  type(ctx, 'accountName', 'Hazel Marsh');
  await click(ctx, 'accountRegisterBtn');
  assert.equal(text(ctx, 'accountRegisterError'), 'The passkey wasn’t made: it was cancelled or timed out. Press “Make a passkey and join” to try again.');
  assert.equal($(ctx, 'accountRegisterError').getAttribute('role'), 'alert');
  assert.equal($(ctx, 'accountRegisterBtn').getAttribute('aria-describedby'), 'accountRegisterError');
  assert.equal($(ctx, 'accountName').hasAttribute('aria-invalid'), false);
  assert.equal(text(ctx, 'accountNameError') + text(ctx, 'accountStatus'), '');
  assert.deepEqual(view(ctx), ['register']);
  await appDom.closeApp(ctx.dom);
});

test('signing in where no passkey is used says what to do next under the button, and opens the recovery code (HO-07)', async function () {
  var ctx = open(fakeServer(null), 'http://localhost/', { keyFails: 'NotAllowedError' });
  await ready(ctx);
  await openAccountTab(ctx);
  assert.equal($(ctx, 'accountRecover').open, false);
  await click(ctx, 'accountSignInBtn');
  assert.equal(text(ctx, 'accountSignInError'), 'No passkey was used. If this device has none for this site, use a recovery code, or sign in on the device that has it and add a passkey for this one.');
  assert.equal($(ctx, 'accountSignInError').getAttribute('role'), 'alert');
  assert.equal($(ctx, 'accountSignInBtn').getAttribute('aria-describedby'), 'accountSignInError');
  assert.equal(text(ctx, 'accountStatus'), '');
  assert.equal($(ctx, 'accountRecover').open, true, 'the recovery code is in sight');
  assert.equal(focused(ctx), 'accountSignInBtn', 'focus stays on what is tried again');
  assert.deepEqual(view(ctx), ['signedOut']);
  await appDom.closeApp(ctx.dom);
});

test('a recovery code that is missing or wrong is said under its box, which is marked and focused; Enter signs in (HO-07)', async function () {
  var server = fakeServer(null);
  var ctx = open(server);
  await ready(ctx);
  await openAccountTab(ctx);
  $(ctx, 'accountRecover').open = true;
  await click(ctx, 'accountRecoverBtn');
  assert.equal(text(ctx, 'accountRecoveryCodeError'), 'Type one of your recovery codes first.');
  assert.equal($(ctx, 'accountRecoveryCode').getAttribute('aria-invalid'), 'true');
  assert.equal(focused(ctx), 'accountRecoveryCode');

  type(ctx, 'accountRecoveryCode', 'NOPE');
  await press(ctx, 'accountRecoveryCode', 'Enter');
  assert.deepEqual(calls(server, 'POST /api/auth/recover')[0].body, { code: 'NOPE' });
  assert.match(text(ctx, 'accountRecoveryCodeError'), /doesn’t work\. Check it against your list, or try the next one/);
  assert.equal($(ctx, 'accountRecoveryCode').getAttribute('aria-invalid'), 'true');
  assert.equal($(ctx, 'accountRecoveryCode').getAttribute('aria-describedby'), 'accountRecoveryCodeError');
  assert.equal(text(ctx, 'accountStatus'), '');

  server.down = true;
  await press(ctx, 'accountRecoveryCode', 'Enter');
  assert.match(text(ctx, 'accountRecoveryCodeError'), /Can’t reach drafti.ng’s server/);
  assert.equal($(ctx, 'accountRecoveryCode').hasAttribute('aria-invalid'), false, 'the code is not what is wrong');
  server.down = false;

  type(ctx, 'accountRecoveryCode', server.recoveryCode);
  await press(ctx, 'accountRecoveryCode', 'Enter');
  assert.deepEqual(view(ctx), ['signedIn']);
  assert.equal(text(ctx, 'accountRecoveryCodeError'), '');
  assert.equal($(ctx, 'accountRecoveryCode').hasAttribute('aria-invalid'), false);
  assert.equal(focused(ctx), 'accountSettingsHeading', 'signed in, focus is in the account, not nowhere');
  await appDom.closeApp(ctx.dom);
});

// HO-10 and HO-11

test('deleting the account: the label shows the name to type, a wrong name says it doesn\'t match yet, and the button waits (HO-10)', async function () {
  var ctx = open(fakeServer(HAZEL));
  await ready(ctx);
  await openAccountTab(ctx);
  await click(ctx, 'accountDeleteBtn');
  assert.equal(text(ctx, 'accountConfirmNameLabel'), 'Type Hazel Marsh to confirm');
  assert.equal($(ctx, 'accountConfirmNameLabel').getAttribute('for'), 'accountConfirmName');
  assert.equal($(ctx, 'accountConfirmName').getAttribute('aria-describedby'), 'accountConfirmHint');
  assert.equal(text(ctx, 'accountConfirmHint'), '', 'nothing typed yet');
  assert.equal($(ctx, 'accountConfirmBtn').disabled, true);
  type(ctx, 'accountConfirmName', 'hazel marsh');
  assert.equal(text(ctx, 'accountConfirmHint'), 'Doesn’t match yet');
  assert.equal($(ctx, 'accountConfirmHint').getAttribute('role'), 'status');
  assert.equal($(ctx, 'accountConfirmBtn').disabled, true);
  type(ctx, 'accountConfirmName', 'Hazel Marsh');
  assert.equal(text(ctx, 'accountConfirmHint'), '');
  assert.equal($(ctx, 'accountConfirmBtn').disabled, false);
  await click(ctx, 'accountConfirmCancelBtn');
  await click(ctx, 'accountDeleteBtn');
  assert.equal(text(ctx, 'accountConfirmHint'), '', 'asked again, it starts clean');
  await appDom.closeApp(ctx.dom);
});

test('deleting the account says the pages, index, feed and @name go too, and offers the export inside the confirmation (HO-11)', async function () {
  var server = fakeServer(HAZEL);
  server.pages.handle = 'hazel';
  server.pages.list = [
    { draftId: 'a', slug: 'one', title: 'One', publishedAt: 1, updatedAt: 1, hideFromSearch: false },
    { draftId: 'b', slug: 'two', title: 'Two', publishedAt: 2, updatedAt: 2, hideFromSearch: false }
  ];
  var ctx = open(server);
  await ready(ctx);
  await openAccountTab(ctx);
  await ctx.App.getState().accountPagesReady;
  assert.match(text(ctx, 'settingsPanel-account'), /every draft and version on the server, and your published pages with their index, feed and @name: their addresses stop working at once, and no one, you included, can claim the @name again\./, 'the section says it before the question is asked');
  await click(ctx, 'accountDeleteBtn');
  assert.equal(text(ctx, 'accountConfirmText'), 'Delete your account? Everything of it on the server goes: your passkeys, every draft and version, and your 2 published pages, your index, its feed and your @name, @hazel: their addresses stop working at once, and no one, you included, can claim the @name again. This can’t be undone.');
  assert.equal(shown(ctx, 'accountConfirmExportRow'), true);
  var link = $(ctx, 'accountConfirmExport');
  assert.equal(link.textContent, 'Export everything first');
  assert.equal(link.getAttribute('href'), '/api/account/export');
  assert.equal(link.hasAttribute('download'), true);
  assert.ok($(ctx, 'accountConfirm').contains(link), 'inside the confirmation');
  assert.match(text(ctx, 'accountConfirmExportRow'), /your pages with their images/);

  // The pages are read as the question is asked: until they come, or if they can't be, it is said without a count.
  $(ctx, 'accountDeleteBtn').click();
  assert.match(text(ctx, 'accountConfirmText'), /and any published pages with their index, feed and @name/);
  $(ctx, 'accountConfirmCancelBtn').click();
  $(ctx, 'accountNewCodesBtn').click();
  await settle();
  assert.match(text(ctx, 'accountConfirmText'), /^Make ten new recovery codes\?/, 'an answer that comes after another question was asked changes nothing');
  await click(ctx, 'accountConfirmCancelBtn');
  server.down = true;
  await click(ctx, 'accountDeleteBtn');
  assert.match(text(ctx, 'accountConfirmText'), /and any published pages with their index, feed and @name/, 'the pages not read: said without a count');
  server.down = false;

  await click(ctx, 'accountConfirmCancelBtn');
  await click(ctx, 'accountNewCodesBtn');
  assert.equal(shown(ctx, 'accountConfirmExportRow'), false, 'another question offers no export');
  await click(ctx, 'accountConfirmCancelBtn');

  await click(ctx, 'accountDeleteBtn');
  type(ctx, 'accountConfirmName', 'Hazel Marsh');
  await click(ctx, 'accountConfirmBtn');
  assert.equal(server.deleted, true);
  assert.equal(text(ctx, 'accountStatus'), 'Your account is deleted, with its drafts and published pages on the server. The drafts on this device are still here and belong to no account: the next one to sign in here takes them.');
  await appDom.closeApp(ctx.dom);
});

// H2's leftover: "Sign in to sync" through a redraw

test('the save popout\'s Sign in to sync keeps the focus when the popout is redrawn, as Chromium blurs a button on its way out', async function () {
  var ctx = open(fakeServer(null));
  await ready(ctx);
  var wrap = $(ctx, 'saveNib').parentNode;
  function button() { return ctx.doc.querySelector('#saveStatusTip button'); }
  function redraw() {
    var old = button();
    // Chromium's order: the blur arrives while the button still reads as connected, then it is gone.
    old.dispatchEvent(new ctx.win.FocusEvent('blur'));
    ctx.App.getState().saveShown = Object.assign({}, ctx.App.getState().saveShown, { at: Date.now() });
    ctx.doc.getElementById('docTitleInput').dispatchEvent(new ctx.win.Event('input', { bubbles: true }));
    return old;
  }
  $(ctx, 'saveNib').focus();
  await press(ctx, 'saveNib', 'Tab');
  button().focus();
  assert.equal(wrap.classList.contains('is-open'), true);
  var old = redraw();
  await new Promise(function (resolve) { setTimeout(resolve, 450); });
  assert.notEqual(button(), old, 'the popout was drawn again');
  assert.equal(ctx.doc.activeElement, button(), 'the new button has the focus');
  assert.equal(wrap.classList.contains('is-open'), true, 'and the popout is still held open');

  // Leaving the button by Tab still lets the popout go.
  $(ctx, 'docTitleInput').focus();
  await settle();
  assert.equal(wrap.classList.contains('is-open'), false);
  await appDom.closeApp(ctx.dom);
});
