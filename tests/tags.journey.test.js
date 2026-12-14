'use strict';

// Tags (writing help WH19, ADR 0015), in real Chromium with real storage: a draft's tags survive a
// reload, with the chip that filters the Drafts list; typing in a tag field offers the tags already
// used; on a phone the chips, the row's tag button and its tag field fit the sidebar, each a 44 px
// target, with folders' controls beside them. The rules are checked in jsdom (tests/tags.e2e.test.js).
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
}

function chips(page) {
  return page.$$eval('#draftTagChips .wo-tag-filter', function (nodes) { return nodes.map(function (n) { return n.textContent; }); });
}

function titles(page) {
  return page.$$eval('#draftsList .wo-draft-select-title', function (nodes) { return nodes.map(function (n) { return n.textContent; }); });
}

test('a draft\'s tags survive a reload, and its chip filters the list', async function () {
  var context = await browser.newContext({ viewport: { width: 1280, height: 860 } });
  var page = await context.newPage();
  var errors = [];
  page.on('pageerror', function (err) { errors.push(err.message); });
  await boot(page);
  await page.click('#draftsMenuBtn');
  await page.click('#newDraftBtn');
  await page.locator('#editorContainer .wo-block[data-type="h1"] .wo-editable').first().click();
  await page.keyboard.type('Harbour');
  await page.fill('#draftsSearchInput', 'Harbour');
  await page.click('[aria-label="Tags for Harbour"]');
  await page.fill('[aria-label="Add a tag to Harbour"]', 'sea, poetry');
  await page.press('[aria-label="Add a tag to Harbour"]', 'Enter');
  assert.deepEqual(await chips(page), ['poetry (1)', 'sea (1)']);
  assert.equal(await page.evaluate(function () { return document.activeElement.getAttribute('aria-label'); }), 'Add a tag to Harbour');
  await page.fill('#draftsSearchInput', '');
  assert.equal(await page.textContent('#draftTags'), '#sea #poetry', 'the page shows its tags, as one line (DR9)');
  await page.waitForTimeout(400);

  await boot(page);
  await page.click('#draftsMenuBtn');
  assert.deepEqual(await chips(page), ['poetry (1)', 'sea (1)'], 'after a reload');
  var before = (await titles(page)).length;
  assert.ok(before >= 2);
  await page.click('[aria-label="Filter by tag sea"]');
  assert.deepEqual(await titles(page), ['Harbour']);
  assert.deepEqual(errors, []);
  await context.close();
});

test('a tag field offers the tags already used', async function () {
  var context = await browser.newContext({ viewport: { width: 1280, height: 860 } });
  var page = await context.newPage();
  await boot(page);
  await page.click('#draftsMenuBtn');
  await page.click('[aria-label^="Tags for "] >> nth=0');
  await page.fill('#draftsList .wo-tag-input', 'harbour');
  await page.press('#draftsList .wo-tag-input', 'Enter');
  await page.click('#newDraftBtn');
  await page.click('#draftsMenuBtn');
  if (!(await page.isVisible('#draftsSidebar'))) await page.click('#draftsMenuBtn');
  var label = await page.getAttribute('#draftsList .wo-draft-row.is-current [aria-label^="Tags for "]', 'aria-label');
  await page.click('[aria-label="' + label + '"]');
  await page.focus('#draftsList .wo-tag-input');
  var offered = await page.$$eval('#tagSuggestions option', function (nodes) { return nodes.map(function (n) { return n.value; }); });
  assert.deepEqual(offered, ['harbour']);
  assert.equal(await page.getAttribute('#draftsList .wo-tag-input', 'list'), 'tagSuggestions');
  await context.close();
});

test('on a phone, tag chips, a row\'s `…` and its tag field fit the sidebar, each a 44 px target', async function () {
  var context = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
  var page = await context.newPage();
  await boot(page);
  await page.tap('#draftsMenuBtn');
  await page.tap('#newFolderBtn');
  await page.fill('#newFolderInput', 'Poems');
  await page.press('#newFolderInput', 'Enter');
  await page.tap('#draftsList .wo-draft-more >> nth=0');
  await page.tap('.wo-popup-menu .wo-menu-item >> text="Tags…"');
  await page.fill('#draftsList .wo-tag-input', 'a tag with a long name');
  await page.press('#draftsList .wo-tag-input', 'Enter');
  var sizes = await page.evaluate(function () {
    var side = document.getElementById('draftsSidebar').getBoundingClientRect();
    var nodes = Array.prototype.filter.call(document.querySelectorAll('#draftTagChips button, #draftsList .wo-draft-row button, #draftsList select, #draftsList .wo-tag-editor button, #draftsList .wo-tag-input'), function (n) {
      return n.getClientRects().length > 0;
    });
    return { right: side.right, items: nodes.map(function (n) {
      // A control drawn small by touch keeps its 44 px target as its ::after (DR9).
      var r = n.getBoundingClientRect();
      var hit = getComputedStyle(n, '::after');
      var hitHeight = hit.content === 'none' ? 0 : parseFloat(hit.height) || 0;
      var hitWidth = hit.content === 'none' ? 0 : parseFloat(hit.width) || 0;
      return { label: n.getAttribute('aria-label') || n.textContent, right: r.right, height: Math.max(r.height, hitHeight), width: Math.max(r.width, hitWidth) };
    }) };
  });
  // The chip, the row, its `…` (which holds the row's actions by touch, DR2b), the tag's × and the field.
  assert.ok(sizes.items.length >= 5, JSON.stringify(sizes));
  sizes.items.forEach(function (item) {
    assert.ok(item.right <= sizes.right + 0.5, item.label + ' fits: ' + JSON.stringify(item));
    assert.ok(item.height >= 44 && item.width >= 44, item.label + ' is a 44 px target: ' + JSON.stringify(item));
  });
  await context.close();
});
