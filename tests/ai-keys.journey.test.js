'use strict';

// Stored AI keys and the relay in real Chromium against a running server (docs/adr/0006,
// decision 7; slice W6): signed in on the hosted app, Settings, AI offers no Ollama; a key typed for
// Anthropic is kept on the server, and with the box emptied, Test Connection goes through the relay,
// which calls the provider (a stand-in here: the server's outbound fetch is stubbed, so nothing
// leaves the machine) with the key, while no response to the page carries it and the page's storage
// never holds it. Deleting it says so. At a phone's width the row fits. Nothing is asked of any
// other origin and the console stays clean. The key is a stand-in made per run.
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
var outbound = [];

function freePort() {
  return new Promise(function (resolve) {
    var probe = net.createServer();
    probe.listen(0, '127.0.0.1', function () {
      var port = probe.address().port;
      probe.close(function () { resolve(port); });
    });
  });
}

/** The provider, as the server sees it: records each call and answers as Anthropic would. */
function standInProvider(url, init) {
  outbound.push({ url: String(url), headers: init.headers, body: init.body });
  var reply = { content: [{ type: 'text', text: '["bright","plain","lucid"]' }] };
  return Promise.resolve(new Response(JSON.stringify(reply), { status: 200, headers: { 'content-type': 'application/json' } }));
}

test.before(async function () {
  var port = await freePort();
  origin = 'http://localhost:' + port;
  env = { PORT: String(port), WRITE_ON_ORIGIN: origin, WRITE_ON_DATA_DIR: fs.mkdtempSync(path.join(os.tmpdir(), 'write-on-ai-keys-')) };
  running = await start(env, { log: { info: function () {}, error: function () {} }, aiFetch: standInProvider });
  browser = withoutTour(await chromium.launch({ executablePath: process.env.WRITE_ON_CHROMIUM || undefined }));
});

test.after(async function () {
  if (browser) await browser.close();
  if (running) await running.close();
});

test('signed in, a key kept on the server is used through the relay and never comes back to the page', async function () {
  var key = 'test-' + Math.random().toString(36).slice(2) + Date.now().toString(36);
  var context = await browser.newContext({ viewport: { width: 1200, height: 900 } });
  var page = await context.newPage();
  var problems = [];
  var elsewhere = [];
  var leaks = [];
  page.on('pageerror', function (err) { problems.push(err.message); });
  page.on('console', function (msg) { if (msg.type() === 'error') problems.push(msg.text()); });
  page.on('request', function (req) { if (!req.url().startsWith(origin) && !/^(data|blob|about):/.test(req.url())) elsewhere.push(req.url()); });
  page.on('response', function (res) {
    if (!/\/api\//.test(res.url())) return;
    res.text().then(function (text) { if (text.indexOf(key) !== -1) leaks.push(res.url()); }, function () {});
  });
  var cdp = await context.newCDPSession(page);
  await cdp.send('WebAuthn.enable');
  await cdp.send('WebAuthn.addVirtualAuthenticator', {
    options: { protocol: 'ctap2', transport: 'internal', hasResidentKey: true, hasUserVerification: true, isUserVerified: true, automaticPresenceSimulation: true }
  });

  await page.goto(runInvite(env, [], function () {}).url);
  await page.waitForSelector('.wo-editable');
  await page.evaluate(function () { return window.WriteOnApp.getState().accountReady; });
  await page.fill('#accountName', 'Writer');
  await page.click('#accountRegisterBtn');
  await page.waitForSelector('[data-account-view="codes"]:not(.wo-hidden)');
  await page.click('#accountCodesDoneBtn');
  await page.click('#closeSettingsBtn');

  await page.click('#settingsBtn');
  await page.click('#settingsTab-ai');
  var offered = await page.$$eval('#settingProvider option', function (os) { return os.map(function (o) { return o.value; }); });
  assert.deepEqual(offered, ['none', 'anthropic', 'openai', 'gemini'], 'the hosted page offers no Ollama');
  await page.selectOption('#settingProvider', 'anthropic');
  await page.waitForSelector('#aiStoredRow:visible');
  assert.match(await page.textContent('#aiStoredStatus'), /No Anthropic key is kept/);

  await page.fill('#settingApiKey', key);
  await page.click('#aiStoreKeyBtn');
  await page.waitForFunction(function () { return /kept on Write_On’s server, encrypted\. AI calls/.test(document.getElementById('aiStoredStatus').textContent); });

  // With the box emptied, the page holds no key at all: the server's is used.
  await page.fill('#settingApiKey', '');
  await page.click('#testAiBtn');
  await page.waitForFunction(function () { return /Connected/.test(document.getElementById('testAiStatus').textContent); });
  assert.match(await page.textContent('#testAiStatus'), /bright/);
  assert.equal(outbound.length, 1);
  assert.equal(outbound[0].url, 'https://api.anthropic.com/v1/messages');
  assert.equal(outbound[0].headers['x-api-key'], key, 'the server sent the kept key to the provider');
  assert.equal(JSON.parse(outbound[0].body).messages[0].role, 'user');

  var storage = await page.evaluate(function () {
    var out = [];
    for (var i = 0; i < localStorage.length; i += 1) out.push(localStorage.getItem(localStorage.key(i)));
    return out.join('\n');
  });
  assert.equal(storage.indexOf(key), -1, 'the page’s storage never holds the key');

  // At a phone's width the row fits.
  await page.setViewportSize({ width: 390, height: 800 });
  var box = await page.locator('#aiStoredRow').boundingBox();
  assert.ok(box.x >= 0 && box.x + box.width <= 390, JSON.stringify(box));
  await page.setViewportSize({ width: 1200, height: 900 });

  await page.click('#aiDeleteStoredKeyBtn');
  await page.waitForFunction(function () { return /No Anthropic key is kept/.test(document.getElementById('aiStoredStatus').textContent); });
  var keys = await page.evaluate(function () { return fetch('/api/ai-keys').then(function (r) { return r.json(); }); });
  assert.deepEqual(keys, { keys: [] });

  assert.deepEqual(leaks, [], 'no response to the page carries the key');
  assert.deepEqual(problems, []);
  assert.deepEqual(elsewhere, []);
  await context.close();
});
