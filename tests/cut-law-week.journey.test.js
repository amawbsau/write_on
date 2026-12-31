'use strict';

// The 22 laws read in one list, under the Laws deck of the prompt cards (stream #420, removal 10),
// in real Chromium at a phone's width: Tab reaches "Read all 22 laws" from the button before it,
// Enter opens it, and the dialog scrolls down to the last law with nothing running off sideways.
var test = require('node:test');
var assert = require('node:assert/strict');
var staticPage = require('./helpers/chromium.js').staticPage;

var app = staticPage();

test('at a phone’s width the 22 laws are opened by keyboard and read to the end', async function () {
  var context = await app.browser.newContext({ viewport: { width: 384, height: 685 } });
  var page = await context.newPage();
  var errors = [];
  page.on('pageerror', function (err) { errors.push(err.message); });
  try {
    await page.goto(app.baseUrl);
    await page.waitForSelector('.wo-editable');
    await page.evaluate(function () {
      window.WriteOnApp.getDoc().meta.clearWriting = true;
      window.WriteOnApp.toggleLabDrawer(true);
      document.getElementById('labIdeasBtn').click();
      document.querySelector('[data-deck="laws"]').click();
    });
    await page.waitForSelector('#ideasAllLaws summary', { state: 'visible' });
    await page.focus('#ideasRandomLawBtn');
    await page.keyboard.press('Tab');
    assert.equal(await page.evaluate(function () { return document.activeElement.textContent; }), 'Read all 22 laws');
    await page.keyboard.press('Enter');
    var seen = await page.evaluate(function () {
      var all = document.getElementById('ideasAllLaws');
      var box = document.querySelector('#ideasModal .wo-modal');
      var last = all.querySelector('ol > li:last-child');
      last.scrollIntoView({ block: 'end' });
      var at = last.getBoundingClientRect();
      return { open: all.open, sideways: box.scrollWidth > box.clientWidth + 1, lastShown: at.height > 0 && at.bottom <= innerHeight + 1 };
    });
    assert.deepEqual(seen, { open: true, sideways: false, lastShown: true });
    assert.deepEqual(errors, []);
  } finally {
    await context.close();
  }
});
