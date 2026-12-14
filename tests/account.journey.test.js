'use strict';

// The page's own sign-in in real Chromium against a running server (docs/adr/0006, W4a), with
// Chromium's virtual authenticator: the owner opens the first admin's invitation link, makes a
// passkey through the account dialog, sees the recovery codes once, signs out and in again, and
// invites a writer, who joins from the link in a browser of their own; the writer signs in again
// with a recovery code. Nothing is asked of any other origin, and nothing goes wrong in the console.
var test = require('node:test');
var assert = require('node:assert/strict');
var fs = require('node:fs');
var os = require('node:os');
var net = require('node:net');
var path = require('node:path');
var chromium = require('playwright').chromium;
var withoutTour = require('./helpers/no-tour.js').withoutTour;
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
  var port = await freePort();
  origin = 'http://localhost:' + port;
  env = { PORT: String(port), WRITE_ON_ORIGIN: origin, WRITE_ON_DATA_DIR: fs.mkdtempSync(path.join(os.tmpdir(), 'write-on-account-')) };
  running = await start(env, { log: { info: function () {}, error: function () {} } });
  browser = withoutTour(await chromium.launch({ executablePath: process.env.WRITE_ON_CHROMIUM || undefined }));
});

test.after(async function () {
  if (browser) await browser.close();
  if (running) await running.close();
});

/** A browser of its own (its own passkeys and cookies), watched for errors and other origins. */
async function person() {
  var context = await browser.newContext();
  await context.grantPermissions(['clipboard-read', 'clipboard-write'], { origin: origin });
  var page = await context.newPage();
  var seen = { problems: [], elsewhere: [] };
  page.on('pageerror', function (err) { seen.problems.push(err.message); });
  page.on('console', function (msg) { if (msg.type() === 'error') seen.problems.push(msg.text()); });
  page.on('request', function (req) { if (!req.url().startsWith(origin) && !/^(data|blob|about):/.test(req.url())) seen.elsewhere.push(req.url()); });
  var cdp = await context.newCDPSession(page);
  await cdp.send('WebAuthn.enable');
  await cdp.send('WebAuthn.addVirtualAuthenticator', {
    options: { protocol: 'ctap2', transport: 'internal', hasResidentKey: true, hasUserVerification: true, isUserVerified: true, automaticPresenceSimulation: true }
  });
  return { context: context, page: page, seen: seen };
}

async function openAt(p, url) {
  await p.page.goto(url);
  await p.page.waitForSelector('.wo-editable');
  await p.page.evaluate(function () { return window.WriteOnApp.getState().accountReady; });
}

function status(page) {
  return page.textContent('#accountStatus');
}

async function join(p, link, name) {
  await openAt(p, link);
  await p.page.waitForSelector('#settingsPanel-account:not(.wo-hidden) [data-account-view="register"]:not(.wo-hidden)');
  assert.equal(new URL(p.page.url()).hash, '', 'the token leaves the address bar');
  await p.page.fill('#accountName', name);
  await p.page.click('#accountRegisterBtn');
  await p.page.waitForSelector('[data-account-view="codes"]:not(.wo-hidden)');
  return p.page.$$eval('#accountCodesList li', function (items) { return items.map(function (li) { return li.textContent; }); });
}


/** The account, as a person opens it since slice U11c: Settings and its Account tab, which holds it. */
async function openAccountFromSettings(page) {
  if (await page.isHidden('#settingsModal')) await page.click('#settingsBtn');
  await page.click('#settingsTab-account');
  await page.waitForSelector('#settingsPanel-account:not(.wo-hidden)');
}

test('the owner joins from the invitation link, keeps the codes, signs out and in, and invites a writer who joins', async function () {
  var owner = await person();
  var link = runInvite(env, ['--admin'], function () {}).url;
  var codes = await join(owner, link, 'Owner');
  assert.equal(codes.length, 10);
  assert.equal(await owner.page.textContent('#settingsAccountWho'), 'Signed in as Owner.');
  await owner.page.click('#accountCopyCodesBtn');
  assert.match(await owner.page.evaluate(function () { return navigator.clipboard.readText(); }), new RegExp(codes[0]));
  await owner.page.click('#accountCodesDoneBtn');
  await owner.page.waitForSelector('[data-account-view="signedIn"]:not(.wo-hidden)');
  assert.equal(await owner.page.$$eval('#accountCodesList li', function (l) { return l.length; }), 0);
  var stored = await owner.page.evaluate(function () { return JSON.stringify(localStorage) + JSON.stringify(sessionStorage); });
  assert.equal(stored.indexOf(codes[0]), -1, 'the codes are never stored');

  await owner.page.click('#accountSignOutBtn');
  await owner.page.waitForSelector('[data-account-view="signedOut"]:not(.wo-hidden)');
  assert.equal(await owner.page.textContent('#settingsAccountWho'), 'No one is signed in on this device.');
  await owner.page.click('#accountSignInBtn');
  await owner.page.waitForSelector('[data-account-view="signedIn"]:not(.wo-hidden)');
  assert.equal(await owner.page.textContent('#accountUserName'), 'Owner');

  // A reload keeps the session: Settings' Account says who is signed in.
  await owner.page.keyboard.press('Escape');
  await openAt(owner, origin + '/');
  assert.equal(await owner.page.textContent('#settingsAccountWho'), 'Signed in as Owner.');
  await openAccountFromSettings(owner.page);
  await owner.page.waitForSelector('#accountAdmin:not(.wo-hidden)');
  await owner.page.click('#accountInviteBtn');
  await owner.page.waitForSelector('#accountInviteLinkRow:not(.wo-hidden)');
  var writerLink = await owner.page.inputValue('#accountInviteLink');
  assert.ok(writerLink.startsWith(origin + '/#invite='), writerLink);
  await owner.page.click('#accountInviteBtn');
  await owner.page.waitForFunction(function () { return document.querySelectorAll('#accountInvitations [data-revoke]').length === 2; });
  var spare = await owner.page.inputValue('#accountInviteLink');

  var writer = await person();
  var writerCodes = await join(writer, writerLink, 'Writer');
  await writer.page.click('#accountCodesDoneBtn');
  assert.equal(await writer.page.isHidden('#accountAdmin'), true, 'a writer has no invitations');
  await writer.page.click('#accountSignOutBtn');
  await writer.page.waitForSelector('[data-account-view="signedOut"]:not(.wo-hidden)');
  await writer.page.click('.wo-account-recover summary');
  await writer.page.fill('#accountRecoveryCode', writerCodes[3]);
  await writer.page.click('#accountRecoverBtn');
  await writer.page.waitForSelector('[data-account-view="signedIn"]:not(.wo-hidden)');
  assert.match(await status(writer.page), /9 left/);

  // The owner sees the writer joined, and revokes the spare link, which then fails.
  await owner.page.click('#closeSettingsBtn');
  await openAccountFromSettings(owner.page);
  await owner.page.waitForFunction(function () { return /used by Writer/.test(document.getElementById('accountInvitations').textContent); });
  await owner.page.click('#accountInvitations [data-revoke]');
  await owner.page.waitForFunction(function () { return /Revoked/.test(document.getElementById('accountStatus').textContent); });
  var late = await person();
  await openAt(late, spare);
  await late.page.fill('#accountName', 'Late');
  await late.page.click('#accountRegisterBtn');
  await late.page.waitForFunction(function () { return /revoked/.test(document.getElementById('accountStatus').textContent); });
  assert.match(await status(late.page), /used, revoked or has expired/);

  [owner, writer].forEach(function (p) {
    assert.deepEqual(p.seen.problems, []);
    assert.deepEqual(p.seen.elsewhere, []);
  });
  assert.deepEqual(late.seen.problems.filter(function (m) { return !/status of 400/.test(m); }), [], 'only the refused invitation');
  await Promise.all([owner.context.close(), writer.context.close(), late.context.close()]);
});
