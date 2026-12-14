'use strict';

// Goals & habits follow the account, in Chromium against the real server (issue #23, W12a;
// docs/adr/0017): a daily goal and the goal bar set on one device reach the account a moment later,
// and another device, signed in with a recovery code, takes them: the goal bar shows there and
// Settings › Goals & habits says they follow the account. Nothing leaves the app's origin.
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
  env = { PORT: String(port), WRITE_ON_ORIGIN: origin, WRITE_ON_DATA_DIR: fs.mkdtempSync(path.join(os.tmpdir(), 'write-on-goals-')) };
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

test('a goal set on one device shows on another signed in to the same account', async function () {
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
  assert.match(await laptop.page.textContent('#goalsAccountNote'), /follow your account/);
  await laptop.page.fill('#settingDailyGoal', '300');
  await laptop.page.press('#settingDailyGoal', 'Tab');
  await laptop.page.check('#settingGoalBar');
  // The goals reach the account a moment after they change (poll from Node: see "Learnt in W11").
  var kept = null;
  for (var tries = 0; tries < 50 && !(kept && kept.goals && kept.goals.dailyGoal === 300 && kept.goals.goalBar); tries += 1) {
    await laptop.page.waitForTimeout(100);
    kept = await laptop.page.evaluate(function () { return fetch('/api/settings/goals').then(function (r) { return r.json(); }); });
  }
  assert.equal(kept.goals.dailyGoal, 300);
  assert.equal(kept.goals.goalBar, true);

  // Another device, at a phone's width, signed in with a recovery code: no goal until it follows the account.
  var phone = await device(390);
  await phone.page.goto(origin + '/');
  await phone.page.waitForSelector('.wo-editable');
  await phone.page.evaluate(function () { return window.WriteOnApp.getState().accountReady; });
  assert.equal(await phone.page.evaluate(function () { return window.WriteOnApp.getState().settings.dailyGoal; }), 0);
  assert.equal(await phone.page.isVisible('#goalBar'), false);
  await phone.page.evaluate(function () { document.getElementById('settingsBtn').click(); });
  await phone.page.click('#settingsTab-account');
  await phone.page.click('.wo-account-recover summary');
  await phone.page.fill('#accountRecoveryCode', codes[0]);
  await phone.page.click('#accountRecoverBtn');
  await phone.page.waitForSelector('[data-account-view="signedIn"]:not(.wo-hidden)');
  await phone.page.waitForFunction(function () { return window.WriteOnApp.getState().settings.dailyGoal === 300; });
  await phone.page.click('#settingsTab-goals');
  assert.equal(await phone.page.inputValue('#settingDailyGoal'), '300');
  assert.equal(await phone.page.isChecked('#settingGoalBar'), true);
  assert.match(await phone.page.textContent('#goalsAccountNote'), /follow your account/);
  var note = await phone.page.locator('#goalsAccountNote').boundingBox();
  assert.ok(note.x >= 0 && note.x + note.width <= 390, JSON.stringify(note));
  await phone.page.click('#closeSettingsBtn');
  assert.equal(await phone.page.isVisible('#goalBar'), true, 'the goal bar shows on the other device');

  [laptop, phone].forEach(function (d) {
    assert.deepEqual(d.seen.problems, []);
    assert.deepEqual(d.seen.elsewhere, []);
  });
  await laptop.context.close();
  await phone.context.close();
});
