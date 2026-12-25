'use strict';

// Source keeps the draft (stream #188, `source-keeps`), in real Chromium with real storage: words
// typed, Time-Lapse looked at, Source opened and closed, the page reloaded, and Time-Lapse still
// has its snapshots; and words typed in Source and the page reloaded at once are there after it.
// Every way out of Source and every field kept is in jsdom and Node (tests/source-keeps.e2e.test.js,
// tests/source-text.test.js).
var test = require('node:test');
var assert = require('node:assert/strict');
var staticPage = require('./helpers/chromium.js').staticPage;

var app = staticPage();

async function boot(page) {
  await page.waitForSelector('.wo-editable');
  await page.evaluate(function () { return window.WriteOnApp.getState().recoveryReady; });
}

function stored(page) {
  return page.evaluate(function () {
    var store = JSON.parse(localStorage.getItem('writeon_docs_v1'));
    return store.docs.filter(function (d) { return d.id === store.activeDocId; })[0];
  });
}

/** Time-Lapse opened from its bar, and how many snapshots it has to show. */
async function lookAtTimelapse(page) {
  var count = await page.evaluate(async function () {
    window.WriteOnApp.openTimelapse();
    await window.WriteOnApp.getState().timelapseReady;
    return window.WriteOnApp.getState().timelapseSnapshots.length;
  });
  assert.equal(await page.locator('#timelapseBar').isVisible(), true);
  await page.click('#timelapseCloseBtn');
  return count;
}

test('type, look at Time-Lapse, open and close Source, reload: Time-Lapse is still there, and so are words typed in Source', async function () {
  var context = await app.browser.newContext({ viewport: { width: 1280, height: 860 } });
  var page = await context.newPage();
  var errors = [];
  page.on('pageerror', function (err) { errors.push(err.message); });
  await page.goto(app.baseUrl);
  await boot(page);
  await page.locator('.wo-block[data-type="p"] .wo-editable').first().click();
  await page.keyboard.press('End');
  await page.keyboard.type(' Typed on the page.');
  var had = await lookAtTimelapse(page);
  assert.ok(had >= 2, 'the snapshots to keep');
  await page.waitForTimeout(400);
  var before = await stored(page);

  await page.click('#sourceToggleBtn');
  assert.equal(await page.locator('#sourceTextarea').isVisible(), true);
  await page.click('#applySourceBtn');
  await page.waitForTimeout(400);
  assert.deepEqual(await stored(page), before, 'nothing stored has changed');

  await page.reload();
  await boot(page);
  assert.equal(await lookAtTimelapse(page), had);

  await page.click('#sourceToggleBtn');
  await page.focus('#sourceTextarea');
  await page.keyboard.press('Control+Home');
  await page.keyboard.type('Typed in Source.\n\n');
  await page.reload();
  await boot(page);
  assert.equal(await page.locator('#sourceView').isVisible(), false);
  assert.equal(await page.locator('.wo-editable').first().textContent(), 'Typed in Source.');
  var after = await stored(page);
  assert.deepEqual(after.blocks.slice(1).map(function (b) { return b.id; }), before.blocks.map(function (b) { return b.id; }));
  assert.ok(await lookAtTimelapse(page) >= had, 'and Time-Lapse with them');
  assert.deepEqual(errors, []);
  await context.close();
});
