'use strict';

// The page's own sign-in in real Chromium against a running server (docs/adr/0006, W4a), with
// Chromium's virtual authenticator: the owner opens the first admin's invitation link, makes a
// passkey through the account dialog, sees the recovery codes once, signs out and in again, and
// invites a writer, who joins from the link in a browser of their own; the writer signs in again
// with a recovery code. Nothing is asked of any other origin, and nothing goes wrong in the console.
var test = require('node:test');
var assert = require('node:assert/strict');
var kit = require('./helpers/chromium.js');
var runInvite = require('../server/invite.js').run;

var app = kit.hostedApp();

/** A browser of its own (its own passkeys and cookies), watched for errors and other origins. */
function person() {
  return kit.watched(app.browser, app.origin, { passkeys: true });
}

async function openAt(p, url) {
  await p.page.goto('about:blank'); // a link that differs only in its fragment would not load the page again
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

test('the owner joins from the invitation link, keeps the codes, signs out and in, and invites a writer who joins', async function () {
  var owner = await person();
  var link = runInvite(app.env, ['--admin'], function () {}).url;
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
  await openAt(owner, app.origin + '/');
  assert.equal(await owner.page.textContent('#settingsAccountWho'), 'Signed in as Owner.');
  await openAccountFromSettings(owner.page);
  await owner.page.waitForSelector('#accountAdmin:not(.wo-hidden)');
  await owner.page.click('#accountInviteBtn');
  await owner.page.waitForSelector('[data-copy-invite]');
  assert.match(await owner.page.textContent('#accountInviteStatus'), /An invitation is ready: copy its link below/);
  assert.equal(await inView(owner.page, 'accountInviteStatus'), true, 'said beside the button, in view (HO-02)');
  assert.equal(await owner.page.locator('#accountInviteLink').count(), 0, 'no separate box holds a link (HO-03)');
  var writerLink = await copyLink(owner.page, 0);
  assert.ok(writerLink.startsWith(app.origin + '/#invite='), writerLink);
  await owner.page.click('#accountInviteBtn');
  await owner.page.waitForFunction(function () { return document.querySelectorAll('#accountInvitations [data-revoke]').length === 2; });
  assert.equal(await owner.page.locator('[data-copy-invite]').count(), 2, 'each waiting row has its own Copy link');
  var spare = await copyLink(owner.page, 0);
  assert.notEqual(spare, writerLink, 'the newest row copies its own link');
  assert.equal(await copyLink(owner.page, 1), writerLink, 'and the older row still copies its own');
  var rowWords = await owner.page.$$eval('#accountInvitations li > span:first-child', function (spans) { return spans.map(function (s) { return s.textContent; }); });
  assert.match(rowWords[0], /^Invitation: made today at \d\d:\d\d; waiting; expires /, 'each row says when it was made');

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
  assert.equal(await owner.page.locator('[data-copy-invite]').count(), 1, 'the used invitation has no link to copy; the spare keeps its own');
  await owner.page.locator('#accountInvitations [data-revoke]').first().focus();
  await owner.page.keyboard.press('Enter');
  await owner.page.waitForFunction(function () { return /Revoked: that link no longer works/.test(document.getElementById('accountInviteStatus').textContent); });
  assert.equal(await inView(owner.page, 'accountInviteStatus'), true, 'Revoked is said in view, beside the invitations (HO-02)');
  // "Revoked" is said as the server answers; the list is read again a moment later, and the row goes with it.
  await owner.page.waitForFunction(function () { return document.querySelectorAll('[data-copy-invite]').length === 0; });
  assert.equal(await owner.page.locator('[data-copy-invite]').count(), 0, 'a revoked link is nowhere left to copy (HO-03)');
  assert.equal(await owner.page.evaluate(function () { return document.activeElement.id; }), 'accountInviteBtn', 'focus isn\'t lost with the row');
  // The dead link says so as the page arrives (HO-08): no join form, no name asked for.
  var late = await person();
  await openAt(late, spare);
  await late.page.waitForSelector('#settingsPanel-account:not(.wo-hidden) [data-account-view="signedOut"]:not(.wo-hidden)');
  assert.match(await status(late.page), /used, revoked or has expired/);
  assert.equal(await inView(late.page, 'accountStatus'), true);
  assert.equal(await late.page.isVisible('#accountName'), false, 'the join form never shows for a dead invitation');
  assert.equal(new URL(late.page.url()).hash, '', 'the token leaves the address bar');
  // The link the writer joined with is dead too, and a link cut short says it is incomplete.
  await openAt(late, writerLink);
  await late.page.waitForFunction(function () { return /used, revoked or has expired/.test(document.getElementById('accountStatus').textContent); });
  assert.equal(await late.page.isVisible('#accountName'), false);
  await openAt(late, spare.slice(0, spare.indexOf('#invite=') + 14));
  await late.page.waitForFunction(function () { return /This invitation link is incomplete\. Ask for it again\./.test(document.getElementById('accountStatus').textContent); });
  assert.equal(new URL(late.page.url()).hash, '');
  assert.equal(await late.page.isVisible('#accountName'), false);

  [owner, writer].forEach(function (p) {
    assert.deepEqual(p.seen.problems, []);
    assert.deepEqual(p.seen.elsewhere, []);
  });
  assert.deepEqual(late.seen.problems, [], 'a dead invitation is an answer, not an error');
  assert.deepEqual(late.seen.elsewhere, []);
  await Promise.all([owner.context.close(), writer.context.close(), late.context.close()]);
});

test('signed out, the save status\'s popout says the draft is on this device only, and Sign in to sync opens the Account tab (HO-05)', async function () {
  var visitor = await person();
  await openAt(visitor, app.origin + '/');
  var page = visitor.page;
  assert.equal(await page.locator('.wo-topbar button:not(.wo-save-tip-action)', { hasText: /sign in|account/i }).count(), 0, 'no account control in the top bar: the offer is inside the save status\'s popout');
  await page.keyboard.press('Escape'); // the first-run tour, if it is up
  await page.evaluate(function () { var t = document.getElementById('tourSkipBtn'); if (t && t.offsetParent) t.click(); });

  // By pointer: the nib's popout holds the line, and the pointer can cross to its button.
  await page.hover('#saveNib');
  await page.waitForSelector('#saveStatusTip:visible');
  assert.match(await page.textContent('#saveStatusTip > div:first-child'), /^Saved on this device only · Sign in to sync$/);
  var button = page.locator('#saveStatusTip button');
  await button.hover();
  assert.equal(await button.isVisible(), true, 'the popout stays while the pointer goes to its button');
  var size = await button.boundingBox();
  assert.ok(size.height >= 14 && size.width >= 60, JSON.stringify(size));
  await button.click();
  await page.waitForSelector('#settingsPanel-account:not(.wo-hidden) [data-account-view="signedOut"]:not(.wo-hidden)');
  await page.click('#closeSettingsBtn');

  // By keyboard: from the nib, Tab reaches the button, and Enter opens the tab.
  await page.focus('#docTitleInput');
  await page.keyboard.press('Shift+Tab');
  assert.equal(await page.evaluate(function () { return document.activeElement.id; }), 'saveNib');
  await page.waitForSelector('#saveStatusTip:visible');
  await page.keyboard.press('Tab');
  assert.equal(await page.evaluate(function () { return document.activeElement.textContent; }), 'Sign in to sync');
  assert.equal(await button.isVisible(), true, 'the popout stays while its button holds the focus');
  await page.keyboard.press('Enter');
  await page.waitForSelector('#settingsPanel-account:not(.wo-hidden) [data-account-view="signedOut"]:not(.wo-hidden)');
  assert.deepEqual(visitor.seen.problems, []);
  assert.deepEqual(visitor.seen.elsewhere, []);
  await visitor.context.close();
});
