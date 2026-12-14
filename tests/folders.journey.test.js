'use strict';

// Folders (writing help WH18, ADR 0013), in real Chromium with real storage: a folder (even an
// empty one), a draft's place in it and a closed folder survive a reload; on a phone the folder's
// controls and a row's folder picker fit the sidebar, each a 44 px target. The rules are checked in
// jsdom (tests/folders.e2e.test.js).
var test = require('node:test');
var assert = require('node:assert/strict');
var fs = require('node:fs');
var http = require('node:http');
var path = require('node:path');
var chromium = require('playwright').chromium;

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
  browser = await chromium.launch({ executablePath: process.env.WRITE_ON_CHROMIUM || undefined });
});

test.after(async function () {
  if (browser) await browser.close();
  if (server) server.close();
});

async function boot(page) {
  await page.goto(baseUrl);
  await page.waitForSelector('.wo-editable');
}

async function addFolder(page, name) {
  await page.click('#newFolderBtn');
  await page.fill('#newFolderInput', name);
  await page.press('#newFolderInput', 'Enter');
}

function toggles(page) {
  return page.$$eval('.wo-folder-toggle', function (nodes) { return nodes.map(function (n) { return n.textContent; }); });
}

test('folders, a draft\'s folder and a closed folder survive a reload', async function () {
  var context = await browser.newContext({ viewport: { width: 1280, height: 860 } });
  var page = await context.newPage();
  var errors = [];
  page.on('pageerror', function (err) { errors.push(err.message); });
  await boot(page);
  await page.click('#draftsMenuBtn');
  await page.click('#newDraftBtn');
  await page.locator('#editorContainer .wo-block[data-type="h1"] .wo-editable').first().click();
  await page.keyboard.type('Harbour');
  await addFolder(page, 'Poems');
  await addFolder(page, 'Empty');
  await page.selectOption('[aria-label="Folder for Harbour"]', 'Poems');
  await page.click('.wo-folder[aria-label="Folder Empty"] .wo-folder-toggle');
  assert.deepEqual(await toggles(page), ['▾ Poems (1)', '▸ Empty (0)']);
  await page.waitForTimeout(400);

  await boot(page);
  await page.click('#draftsMenuBtn');
  assert.deepEqual(await toggles(page), ['▾ Poems (1)', '▸ Empty (0)'], 'after a reload');
  assert.equal(await page.inputValue('[aria-label="Folder for Harbour"]'), 'Poems');
  assert.deepEqual(errors, []);
  await context.close();
});

test('on a phone, a folder\'s controls and the folder picker fit the sidebar, each a 44 px target', async function () {
  var context = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
  var page = await context.newPage();
  await boot(page);
  await page.click('#draftsMenuBtn');
  await addFolder(page, 'A folder with a long name for a phone');
  await page.selectOption('#draftsList .wo-draft-folder >> nth=0', 'A folder with a long name for a phone');
  await page.click('#newFolderBtn');
  var sizes = await page.evaluate(function () {
    var side = document.getElementById('draftsSidebar').getBoundingClientRect();
    var nodes = document.querySelectorAll('#newFolderBtn, #newFolderForm .wo-btn, #newFolderInput, .wo-folder-head button, #draftsList .wo-draft-row button, #draftsList select');
    return { right: side.right, items: Array.prototype.map.call(nodes, function (n) {
      var r = n.getBoundingClientRect();
      return { label: n.getAttribute('aria-label') || n.textContent, right: r.right, height: r.height, width: r.width };
    }) };
  });
  assert.ok(sizes.items.length >= 7, JSON.stringify(sizes));
  sizes.items.forEach(function (item) {
    assert.ok(item.right <= sizes.right + 0.5, item.label + ' fits: ' + JSON.stringify(item));
    assert.ok(item.height >= 44 && item.width >= 44, item.label + ' is a 44 px target: ' + JSON.stringify(item));
  });
  await context.close();
});
