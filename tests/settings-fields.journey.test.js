'use strict';

// A Checks list open in two real tabs (ADR 0081, stream #188 `settings-fields`), in Chromium with its own
// localStorage, storage events, focus and change events: words typed in the watch list of both are all kept,
// and the field the writer is in keeps its words, caret and selection until they leave it. The rest is in
// tests/settings-fields.e2e.test.js.
var test = require('node:test');
var assert = require('node:assert/strict');
var staticPage = require('./helpers/chromium.js').staticPage;

var app = staticPage();
var LIST = '#settingPhraseWatchList';

async function openChecks(page) {
  await page.waitForSelector('.wo-editable');
  await page.evaluate(function () { return window.WriteOnApp.getState().recoveryReady; });
  await page.click('#settingsBtn');
  await page.click('[aria-controls="' + await page.$eval(LIST, function (n) { return n.closest('[role="tabpanel"]').id; }) + '"]');
}

function stored(page) {
  return page.evaluate(function () { return JSON.parse(localStorage.getItem('writeon_settings_v1')).phraseWatchList; });
}

async function shows(page, text) {
  await page.waitForFunction(function (want) { return document.querySelector(want[0]).value === want[1]; }, [LIST, text], { timeout: 8000 });
}

test('two tabs with Settings open: a word added to the watch list in each is kept, and both show the two', async function () {
  var context = await app.browser.newContext();
  var a = await context.newPage();
  await a.goto(app.baseUrl);
  var b = await context.newPage();
  await b.goto(app.baseUrl);
  await openChecks(a);
  await openChecks(b);
  await b.click(LIST);
  await b.keyboard.type('utilise\nleverage');
  await b.keyboard.press('Tab');
  await shows(a, 'utilise\nleverage');

  await a.click(LIST);
  await a.keyboard.press('Control+End');
  await a.keyboard.type('\nsynergy');
  await a.keyboard.press('Shift+ArrowLeft');
  await b.click(LIST);
  await b.keyboard.press('Control+Home');
  await b.keyboard.press('Shift+ArrowDown');
  await b.keyboard.type('robust\n'); // over 'utilise', which goes
  await b.keyboard.press('Tab');
  await a.waitForFunction(function () { return window.WriteOnApp.getState().settings.phraseWatchList[0] === 'robust'; }, null, { timeout: 8000 });
  assert.deepEqual(await a.$eval(LIST, function (n) { return [n.value, n.selectionStart, n.selectionEnd, document.activeElement === n]; }),
    ['utilise\nleverage\nsynergy', 23, 24, true]);
  await a.keyboard.press('ArrowRight');
  await a.keyboard.press('Tab');
  await shows(a, 'robust\nleverage\nsynergy');
  await shows(b, 'robust\nleverage\nsynergy');
  assert.deepEqual(await stored(b), ['robust', 'leverage', 'synergy']);

  // Left without an edit, the field shows what came in while the writer was in it.
  await a.click(LIST);
  await b.click(LIST);
  await b.keyboard.press('Control+End');
  await b.keyboard.type('\npivot');
  await b.keyboard.press('Tab');
  await b.waitForFunction(function () { return JSON.parse(localStorage.getItem('writeon_settings_v1')).phraseWatchList.length === 4; });
  await a.keyboard.press('Tab');
  await shows(a, 'robust\nleverage\nsynergy\npivot');
  assert.equal(await a.locator('#toastContainer .wo-toast', { hasText: 'window' }).count(), 0);
  await context.close();
});
