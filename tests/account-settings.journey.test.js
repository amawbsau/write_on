'use strict';

// Account settings in real Chromium against a running server (docs/adr/0006, W8; the page's part,
// W8p), with Chromium's virtual authenticator. The owner joins, opens Account settings on a phone's
// width (everything fits), sees the one passkey (which can't be removed), downloads the export,
// makes new recovery codes (the old ones stop working, a new one signs in), and can't delete the
// account as the only admin. A writer they invite signs out everywhere, signs in again, then deletes
// their account, after which their passkey signs nobody in and their drafts on the device stay.
// Nothing is asked of any other origin, and nothing goes wrong in the console but the refusals.
// Adding a passkey (W8q): the same authenticator can't add a second, another one can, and it then
// signs in; with two listed, the first can be removed.
var test = require('node:test');
var assert = require('node:assert/strict');
var fs = require('node:fs');
var path = require('node:path');
var DatabaseSync = require('node:sqlite').DatabaseSync;
var kit = require('./helpers/chromium.js');
var runInvite = require('../server/invite.js').run;

// A server per test: sign-in and registration are limited to ten a minute per client, and the
// tests together make more than that.
var app = kit.hostedApp({ perTest: true });

function person(viewport) {
  return kit.watched(app.browser, app.origin, {
    passkeys: true,
    context: { viewport: viewport || { width: 1280, height: 800 }, acceptDownloads: true }
  });
}

/** A fresh virtual authenticator in place of the one the person had: another device or password manager. */
async function newAuthenticator(p) {
  if (p.authenticator) await p.cdp.send('WebAuthn.removeVirtualAuthenticator', { authenticatorId: p.authenticator });
  var added = await p.cdp.send('WebAuthn.addVirtualAuthenticator', {
    options: { protocol: 'ctap2', transport: 'internal', hasResidentKey: true, hasUserVerification: true, isUserVerified: true, automaticPresenceSimulation: true }
  });
  p.authenticator = added.authenticatorId;
}

/** As if every session's last passkey had been an hour ago (docs/adr/0083). */
function hourAgo() {
  var store = new DatabaseSync(path.join(app.env.WRITE_ON_DATA_DIR, 'write_on.sqlite'));
  store.prepare('UPDATE sessions SET checked_at = ?').run(Date.now() - 3600000);
  store.close();
}

/** Another device of the same person's, signed in with the passkey they hold now. */
async function signedInCopy(p) {
  var other = await person();
  var held = (await p.cdp.send('WebAuthn.getCredentials', { authenticatorId: p.authenticator })).credentials[0];
  await newAuthenticator(other);
  await other.cdp.send('WebAuthn.addCredential', { authenticatorId: other.authenticator, credential: held });
  await openAt(other, app.origin + '/');
  await openAccountFromSettings(other.page);
  await other.page.click('#accountSignInBtn');
  await other.page.waitForSelector('[data-account-view="signedIn"]:not(.wo-hidden)');
  return other;
}

async function openAt(p, url) {
  await p.page.goto(url);
  await p.page.waitForSelector('.wo-editable');
  await p.page.evaluate(function () { return window.WriteOnApp.getState().accountReady; });
}

async function join(p, link, name) {
  await openAt(p, link);
  await p.page.waitForSelector('[data-account-view="register"]:not(.wo-hidden)');
  await p.page.fill('#accountName', name);
  await p.page.click('#accountRegisterBtn');
  await p.page.waitForSelector('[data-account-view="codes"]:not(.wo-hidden)');
  var codes = await p.page.$$eval('#accountCodesList li', function (items) { return items.map(function (li) { return li.textContent; }); });
  await p.page.click('#accountCodesDoneBtn');
  await p.page.waitForSelector('[data-account-view="signedIn"]:not(.wo-hidden)');
  return codes;
}

/** The account settings, in the Account tab under the signed-in view, no second click (U11c). */
async function openSettings(page) {
  await page.waitForSelector('#settingsPanel-account:not(.wo-hidden) [data-account-with="signedIn"]:not(.wo-hidden)');
  await page.waitForFunction(function () { return /recovery code/.test(document.getElementById('accountCodesLeft').textContent); });
}

function statusMatches(page, pattern, id) {
  return page.waitForFunction(function (a) { return new RegExp(a.source).test(document.getElementById(a.id).textContent); }, { source: pattern.source, id: id || 'accountStatus' });
}

async function recoverWith(page, code) {
  await page.click('.wo-account-recover summary');
  await page.fill('#accountRecoveryCode', code);
  await page.click('#accountRecoverBtn');
}


/** Copies the link of the nth waiting invitation that has one (newest first) from its own row (HO-03), and reads it back. */
async function copyLink(page, nth) {
  await page.evaluate(function () { return navigator.clipboard.writeText(''); });
  await page.locator('[data-copy-invite]').nth(nth || 0).click();
  await page.waitForFunction(function () { return /copied/.test(document.getElementById('accountInviteStatus').textContent); });
  return page.evaluate(function () { return navigator.clipboard.readText(); });
}

/** Is the line in view: inside the window and not under anything (HO-02: a result is said where it was asked for)? */
function inView(page, id) {
  return page.evaluate(function (lineId) {
    var line = document.getElementById(lineId);
    var r = line.getBoundingClientRect();
    var top = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
    return r.height > 0 && r.top >= 0 && r.bottom <= window.innerHeight && r.left >= 0 && r.right <= window.innerWidth && (top === line || line.contains(top));
  }, id);
}

/** The account, as a person opens it since slice U11c: Settings and its Account tab, which holds it. */
async function openAccountFromSettings(page) {
  if (await page.isHidden('#settingsModal')) await page.click('#settingsBtn');
  await page.click('#settingsTab-account');
  await page.waitForSelector('#settingsPanel-account:not(.wo-hidden)');
}

test('the owner and a writer manage their accounts from Settings\' Account tab', async function () {
  var owner = await person({ width: 390, height: 844 });
  var oldCodes = await join(owner, runInvite(app.env, ['--admin'], function () {}).url, 'Owner');
  await openSettings(owner.page);
  assert.equal(await owner.page.$$eval('#accountPasskeys li', function (l) { return l.length; }), 1);
  assert.equal(await owner.page.$$eval('[data-remove-passkey]', function (l) { return l.length; }), 0, 'the only passkey stays');
  assert.equal(await owner.page.textContent('#accountCodesLeft'), '10 recovery codes left.');
  var overflow = await owner.page.$$eval('[data-account-with="signedIn"] button, #accountExportLink', function (els) {
    return els.filter(function (e) { var r = e.getBoundingClientRect(); return r.width > 0 && r.right > window.innerWidth; }).map(function (e) { return e.id; });
  });
  assert.deepEqual(overflow, [], 'nothing runs off a phone\'s screen');

  // The export is a download of every draft.
  var downloading = owner.page.waitForEvent('download');
  await owner.page.click('#accountExportLink');
  var download = await downloading;
  assert.match(download.suggestedFilename(), /^write_on-export-\d{4}-\d\d-\d\d\.json$/);
  var exported = JSON.parse(fs.readFileSync(await download.path(), 'utf8'));
  assert.equal(exported.format, 'write_on-export');
  assert.equal(exported.user.name, 'Owner');

  // New recovery codes: asked first, shown once; an old one then fails and a new one works.
  await owner.page.click('#accountNewCodesBtn');
  assert.equal(await owner.page.evaluate(function () { return document.activeElement.id; }), 'accountConfirmCancelBtn');
  await owner.page.click('#accountConfirmBtn');
  await owner.page.waitForSelector('[data-account-view="codes"]:not(.wo-hidden)');
  var newCodes = await owner.page.$$eval('#accountCodesList li', function (items) { return items.map(function (li) { return li.textContent; }); });
  assert.equal(newCodes.length, 10);
  assert.equal(newCodes.indexOf(oldCodes[0]), -1);
  var stored = await owner.page.evaluate(function () { return JSON.stringify(localStorage) + JSON.stringify(sessionStorage); });
  assert.equal(stored.indexOf(newCodes[0]), -1, 'the codes are never stored');
  await owner.page.click('#accountCodesDoneBtn');
  await owner.page.click('#accountSignOutBtn');
  await owner.page.waitForSelector('[data-account-view="signedOut"]:not(.wo-hidden)');
  await recoverWith(owner.page, oldCodes[0]);
  await statusMatches(owner.page, /doesn’t work/, 'accountRecoveryCodeError'); // under its box (HO-07)
  await owner.page.fill('#accountRecoveryCode', newCodes[0]);
  await owner.page.click('#accountRecoverBtn');
  await owner.page.waitForSelector('[data-account-view="signedIn"]:not(.wo-hidden)');

  // The only admin can't delete the account.
  await openSettings(owner.page);
  assert.equal(await owner.page.textContent('#accountCodesLeft'), '9 recovery codes left.');
  await owner.page.click('#accountDeleteBtn');
  assert.equal(await owner.page.evaluate(function () { return document.activeElement.id; }), 'accountConfirmName');
  assert.equal(await owner.page.isDisabled('#accountConfirmBtn'), true);
  await owner.page.fill('#accountConfirmName', 'Owner');
  await owner.page.focus('#accountConfirmBtn');
  await owner.page.keyboard.press('Enter');
  // HO-02: the refusal is inside the confirmation, which stays open and in view on a phone; nothing is said out of sight.
  await owner.page.waitForFunction(function () { return /only admin, so the account stays/.test(document.getElementById('accountConfirmStatus').textContent); });
  assert.equal(await owner.page.isVisible('#accountConfirm'), true, 'the confirmation stays open');
  assert.equal(await inView(owner.page, 'accountConfirmStatus'), true, 'the reason is in view');
  assert.equal(await owner.page.textContent('#accountStatus'), '');
  assert.equal(await owner.page.inputValue('#accountConfirmName'), 'Owner');
  await owner.page.click('#accountConfirmCancelBtn');
  assert.equal(await owner.page.isVisible('#accountConfirm'), false);

  // A writer joins, writes, signs out everywhere, signs in again and deletes the account.
  await owner.page.click('#accountInviteBtn');
  await owner.page.waitForSelector('[data-copy-invite]');
  var actions = await owner.page.$$eval('#accountInvitations li', function (rows) {
    return rows.map(function (li) { var r = li.getBoundingClientRect(); return r.left >= 0 && r.right <= window.innerWidth && li.scrollWidth <= li.clientWidth; });
  });
  assert.deepEqual(actions, [true, true], 'a row with Copy link and Revoke fits a phone, as the used one does');
  var writer = await person();
  await join(writer, await copyLink(owner.page, 0), 'Writer');
  await writer.page.keyboard.press('Escape');
  await writer.page.click('.wo-editable');
  await writer.page.keyboard.type('Kept on this device.');
  await writer.page.waitForFunction(function () { return JSON.stringify(localStorage).indexOf('Kept on this device.') !== -1; });
  await openAccountFromSettings(writer.page);
  await openSettings(writer.page);
  await writer.page.click('#accountSignOutEverywhereBtn');
  await writer.page.waitForSelector('[data-account-view="signedOut"]:not(.wo-hidden)');
  assert.equal(await writer.page.textContent('#settingsAccountWho'), 'No one is signed in on this device.');
  assert.equal(await writer.page.evaluate(function () { return document.activeElement.id; }), 'accountSignInBtn');
  await openAt(writer, app.origin + '/');
  assert.equal(await writer.page.textContent('#settingsAccountWho'), 'No one is signed in on this device.', 'the session ended on the server');
  await openAccountFromSettings(writer.page);
  await writer.page.click('#accountSignInBtn');
  await writer.page.waitForSelector('[data-account-view="signedIn"]:not(.wo-hidden)');
  await openSettings(writer.page);
  await writer.page.click('#accountDeleteBtn');
  await writer.page.fill('#accountConfirmName', 'Writer');
  await writer.page.click('#accountConfirmBtn');
  await writer.page.waitForSelector('[data-account-view="signedOut"]:not(.wo-hidden)');
  assert.match(await writer.page.textContent('#accountStatus'), /account is deleted/);
  assert.notEqual(await writer.page.evaluate(function () { return JSON.stringify(localStorage).indexOf('Kept on this device.'); }), -1, 'the drafts on this device stay');
  await writer.page.click('#accountSignInBtn');
  await statusMatches(writer.page, /isn’t known here/, 'accountSignInError'); // under the button (HO-07)

  assert.deepEqual(owner.seen.elsewhere, []);
  assert.deepEqual(writer.seen.elsewhere, []);
  assert.deepEqual(owner.seen.problems.filter(function (m) { return !/status of (401|409)/.test(m); }), [], 'only the refused code and the only admin');
  assert.deepEqual(writer.seen.problems.filter(function (m) { return !/status of 401/.test(m); }), [], 'only the deleted passkey');
  await Promise.all([owner.context.close(), writer.context.close()]);
});

test('a writer adds a passkey from another authenticator, signs in with it and removes the first', async function () {
  var writer = await person({ width: 390, height: 844 });
  await join(writer, runInvite(app.env, [], function () {}).url, 'Second');
  await openSettings(writer.page);
  assert.equal(await writer.page.$$eval('[data-remove-passkey]', function (l) { return l.length; }), 0, 'the only passkey stays');
  var box = await writer.page.$eval('#accountAddPasskeyBtn', function (e) { var r = e.getBoundingClientRect(); return { right: r.right, width: window.innerWidth }; });
  assert.ok(box.right <= box.width, 'Add a passkey fits a phone\'s screen');

  // The device that already holds this account's passkey can't make a second one.
  await writer.page.click('#accountAddPasskeyBtn');
  await statusMatches(writer.page, /already has a passkey/, 'accountPasskeysStatus');
  assert.equal(await writer.page.$$eval('#accountPasskeys li', function (l) { return l.length; }), 1);

  // Another authenticator can; the list then has two, and the first can be removed.
  // It is named as it is added (HO-09), and the list says the name.
  await newAuthenticator(writer);
  await writer.page.fill('#accountPasskeyName', 'Second key');
  await writer.page.click('#accountAddPasskeyBtn');
  await statusMatches(writer.page, /“Second key” added/, 'accountPasskeysStatus');
  assert.equal(await inView(writer.page, 'accountPasskeysStatus'), true, 'said beside the passkeys, in view (HO-02)');
  await writer.page.waitForFunction(function () { return document.querySelectorAll('#accountPasskeys li').length === 2; });
  assert.equal(await writer.page.$$eval('[data-remove-passkey]', function (l) { return l.length; }), 2);
  assert.match(await writer.page.textContent('#accountPasskeys li:nth-child(2) > span'), /^Second key: made /);
  assert.match(await writer.page.textContent('#accountPasskeys li:first-child > span'), /^Passkey 1: made /, 'the one made at joining has its number until it is named');

  // The first is named in the list, by keyboard: Rename, type, Enter; focus comes back to its Rename, and the row fits a phone.
  await writer.page.focus('#accountPasskeys li:first-child [data-rename-passkey]');
  await writer.page.keyboard.press('Enter');
  assert.equal(await writer.page.evaluate(function () { return document.activeElement.getAttribute('aria-label'); }), 'Name for Passkey 1');
  var naming = await writer.page.$eval('#accountPasskeys li:first-child', function (li) { var r = li.getBoundingClientRect(); return { left: r.left, right: r.right, width: window.innerWidth, scroll: li.scrollWidth - li.clientWidth }; });
  assert.ok(naming.left >= 0 && naming.right <= naming.width && naming.scroll <= 0, 'the name box, Save and Cancel fit a phone: ' + JSON.stringify(naming));
  await writer.page.keyboard.type('Old laptop');
  await writer.page.keyboard.press('Enter');
  await statusMatches(writer.page, /^Renamed to “Old laptop”\.$/, 'accountPasskeysStatus');
  assert.match(await writer.page.textContent('#accountPasskeys li:first-child > span'), /^Old laptop: made /);
  assert.equal(await writer.page.evaluate(function () { return document.activeElement.getAttribute('data-rename-passkey') !== null && document.activeElement.closest('li') === document.querySelector('#accountPasskeys li'); }), true, 'focus is back on the row\'s Rename');
  assert.equal(await writer.page.isVisible('#settingsModal'), true);

  // The new passkey signs in.
  await writer.page.click('#accountSignOutBtn');
  await writer.page.waitForSelector('[data-account-view="signedOut"]:not(.wo-hidden)');
  await writer.page.click('#accountSignInBtn');
  await writer.page.waitForSelector('[data-account-view="signedIn"]:not(.wo-hidden)');
  await openSettings(writer.page);
  await writer.page.waitForFunction(function () { return /last used/.test(document.querySelectorAll('#accountPasskeys li')[1].textContent); });

  // Another device, signed in too, and this one's last passkey an hour ago (ADR 0083): new codes ask for it, and then are made.
  var phone = await signedInCopy(writer);
  hourAgo();
  await writer.page.click('#accountNewCodesBtn');
  await writer.page.click('#accountConfirmBtn');
  await writer.page.waitForSelector('[data-account-view="codes"]:not(.wo-hidden)');
  assert.equal(await writer.page.$$eval('#accountCodesList li', function (l) { return l.length; }), 10);
  await writer.page.click('#accountCodesDoneBtn');
  await openSettings(writer.page);

  // The first passkey, on the device that's gone, is removed, once the new one is used again (ADR 0088); the new one is then the only one.
  hourAgo();
  await writer.page.click('#accountPasskeys li:first-child [data-remove-passkey]');
  assert.match(await writer.page.textContent('#accountConfirmText'), /^Remove “Old laptop”\?/, 'the question names the passkey it removes (HO-09)');
  await writer.page.click('#accountConfirmBtn');
  await statusMatches(writer.page, /Passkey removed.*Every other device is signed out; this one stays/, 'accountPasskeysStatus');
  await openAt(phone, app.origin + '/');
  assert.equal(await phone.page.textContent('#settingsAccountWho'), 'No one is signed in on this device.', 'the other device is signed out (ADR 0083)');
  assert.equal(await inView(writer.page, 'accountPasskeysStatus'), true);
  assert.equal(await writer.page.evaluate(function () { return document.activeElement.id; }), 'accountAddPasskeyBtn', 'focus goes back to the passkeys');
  await writer.page.waitForFunction(function () { return document.querySelectorAll('#accountPasskeys li').length === 1; });
  assert.equal(await writer.page.$$eval('[data-remove-passkey]', function (l) { return l.length; }), 0);

  assert.deepEqual(writer.seen.elsewhere, []);
  assert.deepEqual(writer.seen.problems.filter(function (m) { return !/status of 403/.test(m); }), [], 'only the changes that asked for the passkey again');
  await Promise.all([writer.context.close(), phone.context.close()]);
});
