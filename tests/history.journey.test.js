'use strict';

// The server's versions of a draft in real Chromium against a running server (docs/adr/0006,
// decision 6; slice W5): signed in, a draft synced twice shows both versions in Time-Lapse's
// "Versions on the server", newest first; the dialog takes focus and gives it back; the older
// version is compared with now and restored as a new version on top, which the server then holds
// with every version before it; at a phone's width the dialog fits. Nothing is asked of any other
// origin and the console stays clean.
var test = require('node:test');
var assert = require('node:assert/strict');
var hostedApp = require('./helpers/chromium.js').hostedApp;
var runInvite = require('../server/invite.js').run;
var heldAtLargest = require('./helpers/text-size.js').heldAtLargest;

var app = hostedApp();

function syncNow(page) {
  return page.evaluate(function () { return window.WriteOnApp.syncNow().then(function (run) { return run && run.status; }); });
}

function serverVersions(page) {
  return page.evaluate(function () {
    return fetch('/api/drafts').then(function (r) { return r.json(); }).then(function (j) {
      return fetch('/api/drafts/versions?id=' + encodeURIComponent(j.drafts[0].id));
    }).then(function (r) { return r.json(); }).then(function (j) { return j.versions.length; });
  });
}

test('signed in, a draft\'s versions on the server are read, compared and restored as a new version', async function () {
  var context = await app.browser.newContext({ viewport: { width: 1200, height: 900 } });
  var page = await context.newPage();
  var problems = [];
  var elsewhere = [];
  page.on('pageerror', function (err) { problems.push(err.message); });
  page.on('console', function (msg) { if (msg.type() === 'error') problems.push(msg.text()); });
  page.on('request', function (req) { if (!req.url().startsWith(app.origin) && !/^(data|blob|about):/.test(req.url())) elsewhere.push(req.url()); });
  var cdp = await context.newCDPSession(page);
  await cdp.send('WebAuthn.enable');
  await cdp.send('WebAuthn.addVirtualAuthenticator', {
    options: { protocol: 'ctap2', transport: 'internal', hasResidentKey: true, hasUserVerification: true, isUserVerified: true, automaticPresenceSimulation: true }
  });

  await page.goto(runInvite(app.env, [], function () {}).url);
  await page.waitForSelector('.wo-editable');
  await page.evaluate(function () { return window.WriteOnApp.getState().accountReady; });
  await page.fill('#accountName', 'Writer');
  await page.click('#accountRegisterBtn');
  await page.waitForSelector('[data-account-view="codes"]:not(.wo-hidden)');
  await page.click('#accountCodesDoneBtn');
  await page.click('#closeSettingsBtn');

  // Two versions: the first words, then more.
  await page.evaluate(function () { window.WriteOnApp.createNewDraft(); });
  await page.keyboard.type('The first version.');
  await page.waitForTimeout(400);
  assert.equal(await syncNow(page), 'ok');
  await page.keyboard.type(' Then a second thought.');
  await page.waitForTimeout(400);
  assert.equal(await syncNow(page), 'ok');
  assert.equal(await serverVersions(page), 2);

  // Time-Lapse offers the server's versions beside its own controls.
  await page.click('#statsPillBtn');
  await page.click('#openTimelapseBtn');
  await page.waitForSelector('#timelapseRestoreBtn:visible');
  await page.click('#timelapseServerBtn');
  await page.waitForSelector('#historyList button[data-version] >> nth=1');
  assert.equal(await page.evaluate(function () { return document.activeElement.id; }), 'historyHeading');
  var labels = await page.$$eval('#historyList button[data-version]', function (bs) { return bs.map(function (b) { return b.textContent; }); });
  assert.match(labels[0], /^Today at \d\d:\d\d · [\d,]+ characters \(current\)$/);

  await page.click('#historyList button[data-version] >> nth=1');
  await page.waitForSelector('#historyVersion:visible');
  assert.match(await page.textContent('#historyPreview'), /The first version\.$/m);
  await page.click('#historyCompareBtn');
  assert.match(await page.textContent('#historyCompare ins'), /Then a second thought\./);
  // Q2 (OQ-06 A): versions follow the text size, and hold at the largest.
  assert.deepEqual(await heldAtLargest(page, 'versions', '#historyModal .wo-modal', false), []);

  await page.click('#historyRestoreBtn');
  await page.waitForFunction(function () { return /Restored as a new version/.test(document.getElementById('historyStatus').textContent); });
  assert.equal(await serverVersions(page), 3, 'the restore is a new version; both before it stay');
  await page.keyboard.press('Escape');
  await page.waitForSelector('#historyModal', { state: 'hidden' });
  var text = await page.textContent('#editorContainer');
  assert.match(text, /The first version\./);
  assert.doesNotMatch(text, /second thought/);
  assert.equal(await page.evaluate(function () { return document.activeElement.id; }), 'statsPillBtn', 'focus goes back to what opened the stats');

  // At a phone's width the dialog fits.
  await page.setViewportSize({ width: 390, height: 800 });
  await page.click('#mobileMoreBtn');
  await page.click('#mobileStatsBtn');
  await page.click('#openTimelapseBtn');
  await page.click('#timelapseServerBtn');
  await page.waitForSelector('#historyList button[data-version] >> nth=2');
  var box = await page.locator('.wo-history-modal').boundingBox();
  assert.ok(box.x >= 0 && box.x + box.width <= 390, JSON.stringify(box));
  await page.keyboard.press('Escape');
  await page.waitForSelector('#historyModal', { state: 'hidden' });
  assert.equal(await page.evaluate(function () { return document.activeElement.id; }), 'mobileMoreBtn', 'on a phone, focus goes back to More');

  assert.deepEqual(problems, []);
  assert.deepEqual(elsewhere, []);
  await context.close();
});
