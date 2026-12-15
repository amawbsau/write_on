'use strict';

// The reader's ladder (issue #166, ML2, option L7), in real Chromium with real storage: a name
// dragged by mouse, and by touch, to another rung moves there, is kept after a reload, and the
// ladder's rows fit a phone's width with no sideways scroll. The rules, the questions, the arrows
// and the sync are checked in jsdom (tests/positioning-ladder.e2e.test.js).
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

var SETTINGS = {
  positioning: [{ kind: 'who', text: 'self-builders' }, { kind: 'ladder', text: 'Passivhaus consultants, Wales', rungs: 'Hafod Building Physics\nTyddyn Energy', you: 2 }]
};
var DOCS = {
  activeDocId: 'd',
  docs: [{ id: 'd', title: 'Warm homes', updatedAt: 2, overflow: [], meta: { clearWriting: true, pieceKind: 'marketing' }, blocks: [{ id: 'b0', type: 'p', variants: ['Warm homes.'], activeVariant: 0 }] }]
};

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

async function openLadders(page) {
  await page.goto(baseUrl);
  await page.waitForSelector('.wo-editable');
  await page.evaluate(function () { window.WriteOnApp.toggleLabDrawer(true); });
  await page.click('#labIdeasBtn');
  await page.click('[data-ideas-tab="positioning"]');
  await page.locator('#positioningLadders').scrollIntoViewIfNeeded();
}

async function seeded(options) {
  var context = await browser.newContext(options);
  await context.addInitScript(function (stored) {
    if (localStorage.getItem('writeon_docs_v1')) return;
    localStorage.setItem('writeon_settings_v1', stored[0]);
    localStorage.setItem('writeon_docs_v1', stored[1]);
  }, [JSON.stringify(SETTINGS), JSON.stringify(DOCS)]);
  return context;
}

function names(page) {
  return page.locator('[data-ladder="0"] .wo-ladder-name').allTextContents();
}

async function centre(page, rung) {
  var box = await page.locator('[data-ladder="0"] [data-rung="' + rung + '"] .wo-ladder-name').boundingBox();
  return { x: box.x + 16, y: box.y + box.height / 2 };
}

test('a name dragged to another rung moves there and is kept after a reload', async function () {
  var context = await seeded({ viewport: { width: 1280, height: 900 } });
  var page = await context.newPage();
  var errors = [];
  page.on('pageerror', function (err) { errors.push(err.message); });
  await openLadders(page);
  assert.deepEqual(await names(page), ['Hafod Building Physics', 'Tyddyn Energy', 'You']);
  var from = await centre(page, 2);
  var to = await centre(page, 0);
  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  await page.mouse.move(to.x, to.y, { steps: 6 });
  await page.mouse.up();
  assert.deepEqual(await names(page), ['You', 'Hafod Building Physics', 'Tyddyn Energy']);
  await openLadders(page);
  assert.deepEqual(await names(page), ['You', 'Hafod Building Physics', 'Tyddyn Energy'], 'kept after a reload');
  assert.deepEqual(errors, []);
  await context.close();
});

test('on a phone, a name dragged by touch moves, and the ladder fits the width', async function () {
  var context = await seeded({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
  var page = await context.newPage();
  await openLadders(page);
  var from = await centre(page, 1);
  var to = await centre(page, 0);
  var cdp = await context.newCDPSession(page);
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: from.x, y: from.y }] });
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: to.x, y: (from.y + to.y) / 2 }] });
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: to.x, y: to.y }] });
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  assert.deepEqual(await names(page), ['Tyddyn Energy', 'Hafod Building Physics', 'You']);
  var fits = await page.locator('#positioningLadders').evaluate(function (node) {
    var box = node.getBoundingClientRect();
    return box.right <= window.innerWidth + 0.5 && node.scrollWidth <= node.clientWidth + 1;
  });
  assert.equal(fits, true);
  await context.close();
});
