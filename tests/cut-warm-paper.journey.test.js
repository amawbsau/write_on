'use strict';

// The cut, removal 18 (ADR 0095), on the hosted app: its own server sends the page to a new writer,
// who starts in the check-in look by the device's light or dark; Settings has that ticked, turns
// with the device, and gives it back once another theme has been picked.
var test = require('node:test');
var assert = require('node:assert/strict');
var app = require('./helpers/chromium.js').hostedApp({ firstRun: true });

function look(page) {
  return page.evaluate(function () {
    return {
      theme: document.documentElement.getAttribute('data-theme'),
      ticked: Array.from(document.querySelectorAll('#settingTheme input:checked')).map(function (r) { return r.value; }),
      stored: JSON.parse(localStorage.getItem('writeon_settings_v1')).theme
    };
  });
}

function shows(page, theme) { return page.waitForSelector('html[data-theme="' + theme + '"]:not(.wo-look-easing)'); }

['light', 'dark'].forEach(function (scheme) {
  test('a new writer of the hosted app on a ' + scheme + ' device', async function () {
    var other = scheme === 'light' ? 'dark' : 'light';
    var context = await app.browser.newContext({ colorScheme: scheme });
    try {
      var page = await context.newPage();
      await page.goto(app.origin);
      await page.waitForSelector('html[data-booted]');
      assert.deepEqual(await look(page), { theme: 'tock-' + scheme, ticked: ['system'], stored: 'system' });
      await page.emulateMedia({ colorScheme: other });
      await shows(page, 'tock-' + other);

      await page.evaluate(function () { document.getElementById('settingsBtn').click(); });
      await page.locator('#settingTheme .wo-choice', { hasText: 'Dark, charcoal with rose' }).click();
      await shows(page, 'gwilym-dark');
      await page.emulateMedia({ colorScheme: scheme });
      await page.reload();
      await page.waitForSelector('html[data-booted]');
      assert.deepEqual(await look(page), { theme: 'gwilym-dark', ticked: ['gwilym-dark'], stored: 'gwilym-dark' }, 'a pick stays whatever the device does');

      await page.evaluate(function () { document.getElementById('settingsBtn').click(); });
      await page.locator('#settingTheme .wo-choice', { hasText: 'Match the device' }).click();
      await shows(page, 'tock-' + scheme);
      assert.deepEqual(await look(page), { theme: 'tock-' + scheme, ticked: ['system'], stored: 'system' });
    } finally {
      await context.close();
    }
  });
});
