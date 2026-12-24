'use strict';

// The December review's fifth desktop slice (stream #259, D5; ADR 0058), the part that is every
// browser's too, in real Chromium: words typed and the page left at once are there when it comes
// back (EL-07). The page saves 180 ms after the last key; a reload or a closed tab sooner than
// that used to lose them. The rule is in jsdom (tests/december-d5.e2e.test.js); the desktop
// window's close is in tests/electron.journey.test.js.
var test = require('node:test');
var assert = require('node:assert/strict');
var staticPage = require('./helpers/chromium.js').staticPage;

var app = staticPage();

test('words typed and the page reloaded at once are there after the reload (EL-07)', async function () {
  var context = await app.browser.newContext({ viewport: { width: 1280, height: 860 } });
  var page = await context.newPage();
  var errors = [];
  page.on('pageerror', function (err) { errors.push(err.message); });
  try {
    await page.goto(app.baseUrl);
    await page.waitForSelector('.wo-editable');
    await page.waitForTimeout(500); // whatever the start had to save is saved
    await page.click('.wo-block[data-type="p"] .wo-editable');
    await page.keyboard.press('Control+End');
    // The last key and the reload in one turn of the page: nothing has 180 ms to save in.
    await page.evaluate(function () {
      document.execCommand('insertText', false, ' Lastwords');
      location.reload();
    }).catch(function () { /* the page went as it answered */ });
    await page.waitForSelector('.wo-editable');
    await page.waitForFunction(function () { return /Lastwords/.test(document.getElementById('editorContainer').textContent); }, null, { timeout: 5000 });
    assert.deepEqual(errors, []);
  } finally {
    await context.close();
  }
});

test('words typed and the tab closed at once are there when the page is opened again (EL-07)', async function () {
  var context = await app.browser.newContext({ viewport: { width: 1280, height: 860 } });
  try {
    var page = await context.newPage();
    await page.goto(app.baseUrl);
    await page.waitForSelector('.wo-editable');
    await page.waitForTimeout(500);
    await page.click('.wo-block[data-type="p"] .wo-editable');
    await page.keyboard.press('Control+End');
    await page.evaluate(function () { document.execCommand('insertText', false, ' Lastwords'); });
    await page.close({ runBeforeUnload: true });
    var again = await context.newPage();
    await again.goto(app.baseUrl);
    await again.waitForSelector('.wo-editable');
    await again.waitForFunction(function () { return /Lastwords/.test(document.getElementById('editorContainer').textContent); }, null, { timeout: 5000 });
  } finally {
    await context.close();
  }
});
