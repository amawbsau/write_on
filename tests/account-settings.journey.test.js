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
var os = require('node:os');
var net = require('node:net');
var path = require('node:path');
var chromium = require('playwright').chromium;
var start = require('../server/main.js').start;
var runInvite = require('../server/invite.js').run;

var running;
var browser;
var origin;
var env;

function freePort() {
  return new Promise(function (resolve) {
    var probe = net.createServer();
    probe.listen(0, '127.0.0.1', function () {
      var port = probe.address().port;
      probe.close(function () { resolve(port); });
    });
  });
}

test.before(async function () {
  browser = await chromium.launch({ executablePath: process.env.WRITE_ON_CHROMIUM || undefined });
});

// A server per test: sign-in and registration are limited to ten a minute per client, and the
// tests together make more than that.
test.beforeEach(async function () {
  var port = await freePort();
  origin = 'http://localhost:' + port;
  env = { PORT: String(port), WRITE_ON_ORIGIN: origin, WRITE_ON_DATA_DIR: fs.mkdtempSync(path.join(os.tmpdir(), 'write-on-account-settings-')) };
  running = await start(env, { log: { info: function () {}, error: function () {} } });
});

test.afterEach(async function () {
  if (running) await running.close();
  running = null;
});

test.after(async function () {
  if (browser) await browser.close();
});

async function person(viewport) {
  var context = await browser.newContext({ viewport: viewport || { width: 1280, height: 800 }, acceptDownloads: true });
  var page = await context.newPage();
  var seen = { problems: [], elsewhere: [] };
  page.on('pageerror', function (err) { seen.problems.push(err.message); });
  page.on('console', function (msg) { if (msg.type() === 'error') seen.problems.push(msg.text()); });
  page.on('request', function (req) { if (!req.url().startsWith(origin) && !/^(data|blob|about):/.test(req.url())) seen.elsewhere.push(req.url()); });
  var cdp = await context.newCDPSession(page);
  await cdp.send('WebAuthn.enable');
  var p = { context: context, page: page, seen: seen, cdp: cdp };
  await newAuthenticator(p);
  return p;
}

/** A fresh virtual authenticator in place of the one the person had: another device or password manager. */
async function newAuthenticator(p) {
  if (p.authenticator) await p.cdp.send('WebAuthn.removeVirtualAuthenticator', { authenticatorId: p.authenticator });
  var added = await p.cdp.send('WebAuthn.addVirtualAuthenticator', {
    options: { protocol: 'ctap2', transport: 'internal', hasResidentKey: true, hasUserVerification: true, isUserVerified: true, automaticPresenceSimulation: true }
  });
  p.authenticator = added.authenticatorId;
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

async function openSettings(page) {
  await page.click('#accountSettingsBtn');
  await page.waitForSelector('[data-account-view="settings"]:not(.wo-hidden)');
  await page.waitForFunction(function () { return /recovery code/.test(document.getElementById('accountCodesLeft').textContent); });
}

function statusMatches(page, pattern) {
  return page.waitForFunction(function (source) { return new RegExp(source).test(document.getElementById('accountStatus').textContent); }, pattern.source);
}

async function recoverWith(page, code) {
  await page.click('.wo-account-recover summary');
  await page.fill('#accountRecoveryCode', code);
  await page.click('#accountRecoverBtn');
}


/** The account, as a person opens it since slice U10: Settings, its Account tab, then the button. */
async function openAccountFromSettings(page) {
  if (await page.isHidden('#settingsModal')) await page.click('#settingsBtn');
  await page.click('#settingsTab-account');
  await page.click('#accountBtn');
  await page.waitForSelector('#accountModal:not(.wo-hidden)');
}

test('the owner and a writer manage their accounts from the account dialog', async function () {
  var owner = await person({ width: 390, height: 844 });
  var oldCodes = await join(owner, runInvite(env, ['--admin'], function () {}).url, 'Owner');
  await openSettings(owner.page);
  assert.equal(await owner.page.evaluate(function () { return document.activeElement.id; }), 'accountSettingsHeading');
  assert.equal(await owner.page.$$eval('#accountPasskeys li', function (l) { return l.length; }), 1);
  assert.equal(await owner.page.$$eval('[data-remove-passkey]', function (l) { return l.length; }), 0, 'the only passkey stays');
  assert.equal(await owner.page.textContent('#accountCodesLeft'), '10 recovery codes left.');
  var overflow = await owner.page.$$eval('[data-account-view="settings"] button, #accountExportLink', function (els) {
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
  await statusMatches(owner.page, /doesn’t work/);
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
  await owner.page.click('#accountConfirmBtn');
  await statusMatches(owner.page, /only admin/);

  // A writer joins, writes, signs out everywhere, signs in again and deletes the account.
  await owner.page.click('#accountSettingsBackBtn');
  await owner.page.click('#accountInviteBtn');
  await owner.page.waitForSelector('#accountInviteLinkRow:not(.wo-hidden)');
  var writer = await person();
  await join(writer, await owner.page.inputValue('#accountInviteLink'), 'Writer');
  await writer.page.keyboard.press('Escape');
  await writer.page.click('.wo-editable');
  await writer.page.keyboard.type('Kept on this device.');
  await writer.page.waitForFunction(function () { return JSON.stringify(localStorage).indexOf('Kept on this device.') !== -1; });
  await openAccountFromSettings(writer.page);
  await openSettings(writer.page);
  await writer.page.click('#accountSignOutEverywhereBtn');
  await writer.page.waitForSelector('[data-account-view="signedOut"]:not(.wo-hidden)');
  assert.equal(await writer.page.textContent('#accountBtn'), 'Sign in');
  assert.equal(await writer.page.evaluate(function () { return document.activeElement.id; }), 'accountSignInBtn');
  await openAt(writer, origin + '/');
  assert.equal(await writer.page.textContent('#accountBtn'), 'Sign in', 'the session ended on the server');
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
  await statusMatches(writer.page, /isn’t known here/);

  assert.deepEqual(owner.seen.elsewhere, []);
  assert.deepEqual(writer.seen.elsewhere, []);
  assert.deepEqual(owner.seen.problems.filter(function (m) { return !/status of (401|409)/.test(m); }), [], 'only the refused code and the only admin');
  assert.deepEqual(writer.seen.problems.filter(function (m) { return !/status of 401/.test(m); }), [], 'only the deleted passkey');
  await Promise.all([owner.context.close(), writer.context.close()]);
});

test('a writer adds a passkey from another authenticator, signs in with it and removes the first', async function () {
  var writer = await person({ width: 390, height: 844 });
  await join(writer, runInvite(env, [], function () {}).url, 'Second');
  await openSettings(writer.page);
  assert.equal(await writer.page.$$eval('[data-remove-passkey]', function (l) { return l.length; }), 0, 'the only passkey stays');
  var box = await writer.page.$eval('#accountAddPasskeyBtn', function (e) { var r = e.getBoundingClientRect(); return { right: r.right, width: window.innerWidth }; });
  assert.ok(box.right <= box.width, 'Add a passkey fits a phone\'s screen');

  // The device that already holds this account's passkey can't make a second one.
  await writer.page.click('#accountAddPasskeyBtn');
  await statusMatches(writer.page, /already has a passkey/);
  assert.equal(await writer.page.$$eval('#accountPasskeys li', function (l) { return l.length; }), 1);

  // Another authenticator can; the list then has two, and the first can be removed.
  await newAuthenticator(writer);
  await writer.page.click('#accountAddPasskeyBtn');
  await statusMatches(writer.page, /Passkey added/);
  await writer.page.waitForFunction(function () { return document.querySelectorAll('#accountPasskeys li').length === 2; });
  assert.equal(await writer.page.$$eval('[data-remove-passkey]', function (l) { return l.length; }), 2);

  // The new passkey signs in.
  await writer.page.click('#accountSettingsBackBtn');
  await writer.page.click('#accountSignOutBtn');
  await writer.page.waitForSelector('[data-account-view="signedOut"]:not(.wo-hidden)');
  await writer.page.click('#accountSignInBtn');
  await writer.page.waitForSelector('[data-account-view="signedIn"]:not(.wo-hidden)');
  await openSettings(writer.page);
  await writer.page.waitForFunction(function () { return /last used/.test(document.querySelectorAll('#accountPasskeys li')[1].textContent); });

  // The first passkey, on the device that's gone, is removed; the new one is then the only one.
  await writer.page.click('#accountPasskeys li:first-child [data-remove-passkey]');
  await writer.page.click('#accountConfirmBtn');
  await statusMatches(writer.page, /Passkey removed/);
  await writer.page.waitForFunction(function () { return document.querySelectorAll('#accountPasskeys li').length === 1; });
  assert.equal(await writer.page.$$eval('[data-remove-passkey]', function (l) { return l.length; }), 0);

  assert.deepEqual(writer.seen.elsewhere, []);
  assert.deepEqual(writer.seen.problems, []);
  await writer.context.close();
});
