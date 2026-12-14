'use strict';

// The outline beside the page (writing help item 10), in real Chromium: the panel sits beside the
// page on a wide screen without covering it, takes the screen's width on a phone, and a one-line
// note typed in it is still there after a reload. The jobs, flags and notes' rules are checked in
// jsdom (tests/outline.e2e.test.js) and in Node (tests/outline.test.js).
var test = require('node:test');
var assert = require('node:assert/strict');
var fs = require('node:fs');
var http = require('node:http');
var path = require('node:path');
var chromium = require('playwright').chromium;
var withoutTour = require('./helpers/no-tour.js').withoutTour;

var HTML = path.resolve(__dirname, '..', 'write_on.html');

var server;
var browser;
var baseUrl;

test.before(async function () {
  server = http.createServer(function (req, res) {
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
    res.end(fs.readFileSync(HTML));
  });
  await new Promise(function (resolve) { server.listen(0, '127.0.0.1', resolve); });
  baseUrl = 'http://127.0.0.1:' + server.address().port + '/';
  browser = withoutTour(await chromium.launch({ executablePath: process.env.WRITE_ON_CHROMIUM || undefined }));
});

test.after(async function () {
  if (browser) await browser.close();
  if (server) server.close();
});

async function boot(page) {
  await page.goto(baseUrl);
  await page.waitForSelector('.wo-editable');
  await page.evaluate(function () { return window.WriteOnApp.getState().recoveryReady; });
}

function box(page, selector) {
  return page.evaluate(function (sel) {
    var r = document.querySelector(sel).getBoundingClientRect();
    return { left: r.left, right: r.right, width: r.width, height: r.height };
  }, selector);
}

test('the outline sits beside the page, and a note typed in it is there after a reload', async function () {
  var context = await browser.newContext({ viewport: { width: 1280, height: 860 } });
  var page = await context.newPage();
  var errors = [];
  page.on('pageerror', function (err) { errors.push(err.message); });
  await boot(page);
  await page.click('#toolsMenuBtn');
  await page.click('#outlinePanelBtn');
  await page.waitForSelector('#outlineList .wo-outline-note');
  var panel = await box(page, '#outlineDrawer');
  var sheet = await box(page, '.wo-page-sheet');
  assert.ok(panel.width >= 300 && panel.height > 400, 'the panel is drawn');
  assert.ok(sheet.right <= panel.left + 1, 'the page is not covered');
  await page.fill('#outlineList .wo-outline-note >> nth=0', 'Sets the scene');
  await page.keyboard.press('Enter');
  await page.waitForTimeout(1500);
  await boot(page);
  var notes = await page.evaluate(function () { return window.WriteOnApp.getDoc().meta.paragraphNotes; });
  assert.equal(notes.length, 1);
  assert.equal(notes[0].note, 'Sets the scene');
  assert.deepEqual(errors, []);
  await context.close();
});

test('on a phone the outline takes the screen’s width, within it', async function () {
  var context = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
  var page = await context.newPage();
  await boot(page);
  await page.evaluate(function () { window.WriteOnApp.toggleOutlineDrawer(true); });
  var panel = await box(page, '#outlineDrawer');
  assert.ok(panel.left >= 0 && panel.right <= 391, 'within the screen');
  assert.ok(panel.width >= 380);
  await context.close();
});
