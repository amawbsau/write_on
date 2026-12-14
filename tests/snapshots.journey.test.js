'use strict';

// Compare with an earlier snapshot (writing help item 8, ADR 0009), in real Chromium with real
// IndexedDB: every snapshot is kept, the oldest past the recent thirty in each draft's archive,
// read back after a reload so Time-Lapse still shows them all; and the comparison fits on a phone,
// within the screen. Which words are compared, the table and the time limit are checked in jsdom
// (tests/snapshots.e2e.test.js).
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
  await page.evaluate(function () { return window.WriteOnApp.getState().snapshotsReady; });
}

test('forty snapshots: thirty stay with the draft, the rest are archived, and all are there after a reload', async function () {
  var context = await browser.newContext({ viewport: { width: 1280, height: 860 } });
  var page = await context.newPage();
  var errors = [];
  page.on('pageerror', function (err) { errors.push(err.message); });
  await boot(page);
  var docId = await page.evaluate(async function () {
    var App = window.WriteOnApp;
    var doc = App.getDoc();
    for (var i = 0; i < 40; i += 1) {
      doc.blocks[1].variants[0] = 'Take number ' + i + ' of the opening.';
      App.recordHistorySnapshot('Take ' + i);
    }
    await App.getState().snapshotQueue;
    App.formatDocumentTypography();
    return doc.id;
  });
  await page.waitForTimeout(400);
  var before = await page.evaluate(function () { return window.WriteOnApp.getDoc().meta.historySnapshots.length; });
  assert.equal(before, 30);

  await page.reload();
  await page.waitForSelector('.wo-editable');
  await page.evaluate(function () { return window.WriteOnApp.getState().snapshotsReady; });
  var shown = await page.evaluate(async function (id) {
    var App = window.WriteOnApp;
    App.switchDraft(id);
    App.openTimelapse();
    await App.getState().timelapseReady;
    var labels = App.getState().timelapseSnapshots.map(function (s) { return s.label; });
    App.closeTimelapse();
    return labels;
  }, docId);
  for (var i = 0; i < 40; i += 1) assert.ok(shown.indexOf('Take ' + i) !== -1, 'Take ' + i + ' is kept');
  assert.deepEqual(errors, []);
  await context.close();
});

test('on a phone the comparison stays on screen and scrolls within itself', async function () {
  var context = await browser.newContext({ viewport: { width: 390, height: 844 } });
  var page = await context.newPage();
  await boot(page);
  await page.evaluate(function () {
    var App = window.WriteOnApp;
    var doc = App.getDoc();
    doc.blocks.forEach(function (b, i) { if (i) b.variants[0] = 'Rewritten paragraph ' + i + ', with some longer wording to wrap.'; });
    App.openTimelapse();
    App.previewTimelapseAt(0);
  });
  await page.click('#timelapseCompareBtn');
  var box = await page.evaluate(function () {
    var r = document.getElementById('timelapseBar').getBoundingClientRect();
    var c = document.getElementById('timelapseCompare');
    return { left: r.left, right: r.right, top: r.top, bottom: r.bottom, scrolls: getComputedStyle(c).overflowY, rows: c.querySelectorAll('tr').length };
  });
  assert.ok(box.left >= 0 && box.right <= 390, 'within the width: ' + JSON.stringify(box));
  assert.ok(box.top >= 0 && box.bottom <= 844, 'within the height: ' + JSON.stringify(box));
  assert.equal(box.scrolls, 'auto');
  assert.equal(box.rows, 6);
  await context.close();
});
