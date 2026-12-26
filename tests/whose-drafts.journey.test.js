'use strict';

// Two people on one browser against a running server (ADR 0086), in real Chromium: they join, write
// offline, delete for good, sign out and sign in by turns. Each account holds its own drafts and no
// other's, each finds their own as they left them, and a person who takes theirs off the device
// leaves nothing of them in what the browser stores.
var test = require('node:test');
var assert = require('node:assert/strict');
var hostedApp = require('./helpers/chromium.js').hostedApp;
var runInvite = require('../server/invite.js').run;

var app = hostedApp();

async function ready(page) {
  await page.waitForSelector('.wo-editable');
  await page.evaluate(function () { return window.WriteOnApp.getState().accountReady; });
}

function sync(page) {
  return page.evaluate(function () { return window.WriteOnApp.syncNow().then(function (run) { return run && run.status; }); });
}

async function write(page, words) {
  await page.evaluate(function () { window.WriteOnApp.createNewDraft(); });
  await page.keyboard.type(words);
  await page.waitForTimeout(300);
}

function titles(page) {
  return page.evaluate(function () {
    return window.WriteOnApp.getState().docs.map(function (d) { return d.title; })
      .filter(function (t) { return t && !/Settling Into/.test(t); }).sort();
  });
}

function onServer(page) {
  return page.evaluate(function () {
    return fetch('/api/drafts').then(function (r) { return r.json(); }).then(function (j) { return j.drafts.map(function (d) { return d.title; }).sort(); });
  });
}

async function openAccount(page) {
  if (await page.isHidden('#settingsModal')) await page.click('#settingsBtn');
  await page.click('#settingsTab-account');
}

/** Joined from an invitation, the codes read and put away: gives the codes. */
async function join(page, args, name) {
  await page.goto('about:blank');
  await page.goto(runInvite(app.env, args, function () {}).url);
  await ready(page);
  await page.fill('#accountName', name);
  await page.click('#accountRegisterBtn');
  await page.waitForSelector('[data-account-view="codes"]:not(.wo-hidden)');
  var codes = await page.$$eval('#accountCodesList li', function (items) { return items.map(function (li) { return li.textContent; }); });
  await page.click('#accountCodesDoneBtn');
  await page.click('#closeSettingsBtn');
  return codes;
}

async function signIn(page, codes) {
  await openAccount(page);
  if (await page.isHidden('#accountRecoveryCode')) await page.click('.wo-account-recover summary');
  await page.fill('#accountRecoveryCode', codes.shift());
  await page.click('#accountRecoverBtn');
  await page.waitForSelector('[data-account-view="signedIn"]:not(.wo-hidden)');
  await page.click('#closeSettingsBtn');
  assert.equal(await sync(page), 'ok');
}

async function signOut(page, remove) {
  await openAccount(page);
  if (remove) await page.check('#accountSignOutRemove');
  await page.click('#accountSignOutBtn');
  await page.waitForSelector('[data-account-view="signedOut"]:not(.wo-hidden)');
  var said = await page.textContent('#accountStatus');
  await page.click('#closeSettingsBtn');
  return said;
}

/** All that the browser stores for the page, as text. */
function everythingStored(page) {
  return page.evaluate(async function () {
    var out = [JSON.stringify(Object.assign({}, localStorage))];
    for (var info of await indexedDB.databases()) {
      var db = await new Promise(function (resolve) { var r = indexedDB.open(info.name); r.onsuccess = function () { resolve(r.result); }; });
      for (var name of Array.from(db.objectStoreNames)) {
        out.push(JSON.stringify(await new Promise(function (resolve) { var r = db.transaction(name).objectStore(name).getAll(); r.onsuccess = function () { resolve(r.result); }; })));
      }
      db.close();
    }
    return out.join('\n');
  });
}

test('two people take turns on one browser: each account keeps its own drafts, and each finds theirs again', async function () {
  var context = await app.browser.newContext({ viewport: { width: 1200, height: 800 } });
  var page = await context.newPage();
  var problems = [];
  page.on('pageerror', function (err) { problems.push(err.message); });
  var cdp = await context.newCDPSession(page);
  await cdp.send('WebAuthn.enable');
  await cdp.send('WebAuthn.addVirtualAuthenticator', {
    options: { protocol: 'ctap2', transport: 'internal', hasResidentKey: true, hasUserVerification: true, isUserVerified: true, automaticPresenceSimulation: true }
  });

  var ann = await join(page, ['--admin'], 'Ann');
  await write(page, 'Harbour');
  await write(page, 'Quay');
  assert.equal(await sync(page), 'ok');
  // Offline, one more; then her session ends before it was sent.
  await context.setOffline(true);
  await write(page, 'Tide tables');
  assert.equal(await sync(page), 'offline');
  await context.clearCookies();
  await context.setOffline(false);
  await page.waitForFunction(function () { return document.getElementById('accountUserName').textContent === ''; });
  assert.deepEqual(await titles(page), ['Harbour', 'Quay', 'Tide tables']);

  var ben = await join(page, [], 'Ben');
  assert.equal(await sync(page), 'ok');
  assert.deepEqual([await titles(page), await onServer(page)], [[], []]);
  assert.equal(/Harbour|Quay|Tide tables/.test(await page.innerText('body')), false, 'none of her words are left on the page');
  await page.click('#draftsMenuBtn');
  assert.match(await page.textContent('#draftsApart'), /^3 drafts of another account/);
  assert.ok(await page.isVisible('#draftsApart'));
  if (process.env.WRITE_ON_SHOTS) await page.screenshot({ path: process.env.WRITE_ON_SHOTS + '/library.png' });
  await write(page, 'Lighthouse');
  await write(page, 'Lantern');
  assert.equal(await sync(page), 'ok');
  await page.evaluate(function () { window.WriteOnApp.deleteDraft(window.WriteOnApp.getDoc().id); });
  assert.equal(await sync(page), 'ok');
  assert.deepEqual(await onServer(page), ['Lighthouse']);
  assert.match(await signOut(page), /still here/);
  await write(page, 'Written by nobody yet');

  await signIn(page, ann);
  assert.deepEqual(await titles(page), ['Harbour', 'Quay', 'Tide tables', 'Written by nobody yet']);
  assert.deepEqual(await onServer(page), ['Harbour', 'Quay', 'Tide tables', 'Written by nobody yet']);
  await page.reload();
  await ready(page);
  assert.deepEqual(await titles(page), ['Harbour', 'Quay', 'Tide tables', 'Written by nobody yet']);

  // She takes hers off the device; Ben's stay.
  if (process.env.WRITE_ON_SHOTS) {
    await openAccount(page);
    await page.screenshot({ path: process.env.WRITE_ON_SHOTS + '/account.png' });
    await page.setViewportSize({ width: 384, height: 800 });
    await page.screenshot({ path: process.env.WRITE_ON_SHOTS + '/account-phone.png' });
    await page.setViewportSize({ width: 1200, height: 800 });
  }
  assert.match(await signOut(page, true), /no longer on this device/);
  await page.waitForTimeout(500);
  var left = await everythingStored(page);
  assert.deepEqual(['Harbour', 'Quay', 'Tide tables', 'Written by nobody'].filter(function (t) { return left.indexOf(t) !== -1; }), []);
  assert.match(left, /Lighthouse/);

  await signIn(page, ben);
  assert.deepEqual([await titles(page), await onServer(page)], [['Lighthouse'], ['Lighthouse']]);
  await signOut(page);
  await signIn(page, ann);
  assert.deepEqual(await titles(page), ['Harbour', 'Quay', 'Tide tables', 'Written by nobody yet']);
  assert.deepEqual(problems, []);
  await context.close();
});
