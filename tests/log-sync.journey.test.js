'use strict';

// The writing log added up across devices, in Chromium against the real server (issue #23, W12b;
// docs/adr/0017): words written on one device count towards today's goal on another signed in to
// the same account, after a sync; each device's own log keeps only its own words, so the goal bar
// shows the sum on both and nothing is counted twice. Nothing leaves the app's origin.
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
  env = { PORT: String(port), WRITE_ON_ORIGIN: origin, WRITE_ON_DATA_DIR: fs.mkdtempSync(path.join(os.tmpdir(), 'write-on-log-sync-')) };
  running = await start(env, { log: { info: function () {}, error: function () {} } });
  browser = withoutTour(await chromium.launch({ executablePath: process.env.WRITE_ON_CHROMIUM || undefined }));
});

test.after(async function () {
  if (browser) await browser.close();
  if (running) await running.close();
});

async function device(width) {
  var context = await browser.newContext({ viewport: { width: width || 1200, height: 900 } });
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

async function write(page, text) {
  await page.evaluate(function () { window.WriteOnApp.createNewDraft(); });
  await page.waitForTimeout(250);
  await page.keyboard.type(text);
  await page.waitForTimeout(400);
}

/** After a sync pass, today's words in the goal bar (poll from Node: see "Learnt in W11"). */
async function barAfterSync(page, want) {
  var now = null;
  for (var tries = 0; tries < 50 && now !== want; tries += 1) {
    await page.evaluate(function () { return window.WriteOnApp.syncNow(); });
    now = Number(await page.getAttribute('#goalBar', 'aria-valuenow'));
    if (now !== want) await page.waitForTimeout(100);
  }
  return now;
}

function ownWords(page) {
  return page.evaluate(function () {
    var log = window.WriteOnApp.getWritingLog();
    var key = Object.keys(log.days).sort().pop();
    return key ? log.days[key].words : 0;
  });
}

test('words written on one device count towards today\'s goal on another, added up and never twice', async function () {
  var laptop = await device();
  await laptop.page.goto(runInvite(env, [], function () {}).url);
  await laptop.page.waitForSelector('.wo-editable');
  await laptop.page.evaluate(function () { return window.WriteOnApp.getState().accountReady; });
  await laptop.page.fill('#accountName', 'Writer');
  await laptop.page.click('#accountRegisterBtn');
  await laptop.page.waitForSelector('[data-account-view="codes"]:not(.wo-hidden)');
  var codes = await laptop.page.$$eval('#accountCodesList li', function (items) { return items.map(function (li) { return li.textContent; }); });
  await laptop.page.click('#accountCodesDoneBtn');
  await laptop.page.click('#settingsTab-goals');
  await laptop.page.fill('#settingDailyGoal', '100');
  await laptop.page.press('#settingDailyGoal', 'Tab');
  await laptop.page.check('#settingGoalBar');
  assert.match(await laptop.page.textContent('#settingDailyGoalNote'), /added up across every device/);
  await laptop.page.click('#closeSettingsBtn');
  await write(laptop.page, 'The tide came in over the long grey sand.');
  var laptopWords = await ownWords(laptop.page);
  assert.ok(laptopWords >= 8, String(laptopWords));
  assert.equal(await barAfterSync(laptop.page, laptopWords), laptopWords);

  // Another device, at a phone's width, signed in with a recovery code: the laptop's words show in its bar.
  var phone = await device(390);
  await phone.page.goto(origin + '/');
  await phone.page.waitForSelector('.wo-editable');
  await phone.page.evaluate(function () { return window.WriteOnApp.getState().accountReady; });
  await phone.page.evaluate(function () { document.getElementById('settingsBtn').click(); });
  await phone.page.click('#settingsTab-account');
  await phone.page.click('.wo-account-recover summary');
  await phone.page.fill('#accountRecoveryCode', codes[0]);
  await phone.page.click('#accountRecoverBtn');
  await phone.page.waitForSelector('[data-account-view="signedIn"]:not(.wo-hidden)');
  await phone.page.waitForFunction(function () { return window.WriteOnApp.getState().settings.dailyGoal === 100; });
  await phone.page.click('#closeSettingsBtn');
  assert.equal(await barAfterSync(phone.page, laptopWords), laptopWords, 'the laptop\'s words, on the phone');
  assert.equal(await ownWords(phone.page), 0, 'the phone\'s own log holds none of them');

  // The phone writes too: both show the sum after a sync.
  await write(phone.page, 'Gulls over the harbour wall.');
  var phoneWords = await ownWords(phone.page);
  assert.ok(phoneWords >= 4, String(phoneWords));
  assert.equal(await barAfterSync(phone.page, laptopWords + phoneWords), laptopWords + phoneWords);
  assert.equal(await barAfterSync(laptop.page, laptopWords + phoneWords), laptopWords + phoneWords, 'added up on the laptop too');
  assert.equal(await ownWords(laptop.page), laptopWords, 'the laptop\'s own log is still only its words');
  var bar = await phone.page.locator('#goalBar').boundingBox();
  assert.ok(bar.x >= 0 && bar.x + bar.width <= 390, JSON.stringify(bar));

  [laptop, phone].forEach(function (d) {
    assert.deepEqual(d.seen.problems, []);
    assert.deepEqual(d.seen.elsewhere, []);
  });
  await laptop.context.close();
  await phone.context.close();
});

test('a sign-out found while syncing the writing log signs the page out, like every other account call', async function () {
  var d = await device();
  await d.page.goto(runInvite(env, [], function () {}).url);
  await d.page.waitForSelector('.wo-editable');
  await d.page.evaluate(function () { return window.WriteOnApp.getState().accountReady; });
  await d.page.fill('#accountName', 'Reader');
  await d.page.click('#accountRegisterBtn');
  await d.page.waitForSelector('[data-account-view="codes"]:not(.wo-hidden)');
  await d.page.click('#accountCodesDoneBtn');
  await write(d.page, 'Words for the log.');
  await d.page.route('**/api/writing-log', function (route) {
    route.fulfill({ status: 401, contentType: 'application/json', body: JSON.stringify({ error: 'not_signed_in' }) });
  });
  await d.page.evaluate(function () { return window.WriteOnApp.syncNow(); });
  await d.page.waitForSelector('[data-account-view="signedOut"]:not(.wo-hidden)', { state: 'attached' });
  assert.equal(await d.page.evaluate(function () { return window.WriteOnApp.getState().account ? window.WriteOnApp.getState().account.user : null; }), null);
  await d.context.close();
});
