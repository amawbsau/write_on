'use strict';

// The hosted app in real Chromium (docs/adr/0006, W1): the server serves the committed
// write_on.html under its security headers, and the page boots, saves and reloads there with no
// Content-Security-Policy violation and no request to any other origin. And the owner's rule that
// the standalone page stays whole: opened as a file, with no server at all, it does the same and
// requests nothing beyond itself. The hosted app's slices (W4 on) must keep both passing.
var test = require('node:test');
var assert = require('node:assert/strict');
var fs = require('node:fs');
var os = require('node:os');
var path = require('node:path');
var pathToFileURL = require('node:url').pathToFileURL;
var chromium = require('playwright').chromium;
var withoutTour = require('./helpers/no-tour.js').withoutTour;
var start = require('../server/main.js').start;

var running;
var browser;

test.before(async function () {
  running = await start({ PORT: '0', WRITE_ON_ORIGIN: 'http://localhost', WRITE_ON_DATA_DIR: fs.mkdtempSync(path.join(os.tmpdir(), 'write-on-journey-')) }, { log: { info: function () {}, error: function () {} } });
  browser = withoutTour(await chromium.launch({ executablePath: process.env.WRITE_ON_CHROMIUM || undefined }));
});

test.after(async function () {
  if (browser) await browser.close();
  if (running) await running.close();
});

/**
 * Opens the page at `url` in a fresh context, types a line, reloads, and returns what went
 * wrong: page errors and console errors (a CSP violation is one), and requests that left `home`.
 */
async function writeAndReload(url, home, line) {
  var context = await browser.newContext();
  var page = await context.newPage();
  var problems = [];
  var elsewhere = [];
  page.on('pageerror', function (err) { problems.push(err.message); });
  page.on('console', function (msg) { if (msg.type() === 'error') problems.push(msg.text()); });
  page.on('request', function (req) {
    var target = req.url();
    if (!target.startsWith(home) && !/^(data|blob|about):/.test(target)) elsewhere.push(target);
  });
  var response = await page.goto(url);
  await page.waitForSelector('.wo-editable');
  await page.evaluate(function () { return window.WriteOnApp.getState().recoveryReady; });
  await page.click('.wo-editable');
  await page.keyboard.type(line);
  await page.waitForTimeout(1500);
  await page.reload();
  await page.waitForSelector('.wo-editable');
  var text = await page.textContent('.wo-editable');
  await context.close();
  return { response: response, text: text, problems: problems, elsewhere: elsewhere };
}

test('served by the server, the page boots, keeps a draft across a reload, and asks nothing of other origins', async function () {
  var run = await writeAndReload(running.url + '/', running.url, 'Written on the hosted page.');
  assert.match(run.response.headers()['content-security-policy'], /connect-src 'self'/);
  assert.match(run.text, /Written on the hosted page\./);
  assert.deepEqual(run.problems, []);
  assert.deepEqual(run.elsewhere, []);
});

test('the standalone page stays whole: opened as a file, with no server, it boots, keeps a draft and requests nothing', async function () {
  var file = pathToFileURL(path.resolve(__dirname, '..', 'write_on.html')).href;
  var run = await writeAndReload(file, file, 'Written offline, from the file.');
  assert.match(run.text, /Written offline, from the file\./);
  assert.deepEqual(run.problems, []);
  assert.deepEqual(run.elsewhere, []);
});
