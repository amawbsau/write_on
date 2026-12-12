'use strict';

// The hosted app in real Chromium (docs/adr/0006, W1): the server serves the committed
// write_on.html under its security headers, and the page boots, saves and reloads there with no
// Content-Security-Policy violation and no request to any other origin.
var test = require('node:test');
var assert = require('node:assert/strict');
var chromium = require('playwright').chromium;
var start = require('../server/main.js').start;

var running;
var browser;

test.before(async function () {
  running = await start({ PORT: '0', WRITE_ON_ORIGIN: 'http://localhost' }, { log: { info: function () {}, error: function () {} } });
  browser = await chromium.launch({ executablePath: process.env.WRITE_ON_CHROMIUM || undefined });
});

test.after(async function () {
  if (browser) await browser.close();
  if (running) await running.close();
});

test('served by the server, the page boots, keeps a draft across a reload, and asks nothing of other origins', async function () {
  var context = await browser.newContext();
  var page = await context.newPage();
  var problems = [];
  var elsewhere = [];
  page.on('pageerror', function (err) { problems.push(err.message); });
  page.on('console', function (msg) { if (msg.type() === 'error') problems.push(msg.text()); });
  page.on('request', function (req) {
    var url = req.url();
    if (!url.startsWith(running.url) && !/^(data|blob|about):/.test(url)) elsewhere.push(url);
  });
  var response = await page.goto(running.url + '/');
  assert.match(response.headers()['content-security-policy'], /connect-src 'self'/);
  await page.waitForSelector('.wo-editable');
  await page.evaluate(function () { return window.WriteOnApp.getState().recoveryReady; });

  await page.click('.wo-editable');
  await page.keyboard.type('Written on the hosted page.');
  await page.waitForTimeout(1500);
  await page.reload();
  await page.waitForSelector('.wo-editable');
  assert.match(await page.textContent('.wo-editable'), /Written on the hosted page\./);

  assert.deepEqual(problems, []);
  assert.deepEqual(elsewhere, []);
  await context.close();
});
