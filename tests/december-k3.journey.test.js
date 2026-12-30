'use strict';

// K3 of stream #259 (the owner's answers of 27 December 2026), in Chromium against the real server. An
// invitation link is pasted into a tab that already shows the app, and is read with no reload (fq-41). The
// Account tab lists what the account holds, and Sync now sends what is waiting (HE-06). And every button
// that can't be pressed looks it, in all nine themes (fq-41). The published pages' part of this journey
// was cut with the pages (docs/CUT.md). jsdom and the stand-in server: december-k3.e2e.test.js.
var path = require('node:path');
var test = require('node:test');
var lookSettled = require('./helpers/look-settled.js').lookSettled;
var assert = require('node:assert/strict');
var hostedApp = require('./helpers/chromium.js').hostedApp;
var runInvite = require('../server/invite.js').run;

var app = hostedApp();
var SHOTS = process.env.WRITE_ON_SHOTS || '';
var THEMES = ['light', 'dark', 'jason-midnight', 'gwilym-light', 'gwilym-dark', 'tock-light', 'tock-dark', 'fizzy-light', 'fizzy-dark'];
function shot(page, name) {
  return SHOTS ? page.screenshot({ path: path.join(SHOTS, name) }) : null;
}

/** The app, open and signed out, in a browser that can make a passkey. */
async function openApp(viewport) {
  var context = await app.browser.newContext({ viewport: viewport || { width: 1200, height: 900 } });
  var page = await context.newPage();
  var problems = [];
  page.on('pageerror', function (err) { problems.push(err.message); });
  var cdp = await context.newCDPSession(page);
  await cdp.send('WebAuthn.enable');
  await cdp.send('WebAuthn.addVirtualAuthenticator', {
    options: { protocol: 'ctap2', transport: 'internal', hasResidentKey: true, hasUserVerification: true, isUserVerified: true, automaticPresenceSimulation: true }
  });
  await page.goto(app.origin + '/');
  await page.waitForSelector('.wo-editable');
  await page.evaluate(function () { return window.WriteOnApp.getState().accountReady; });
  return { context: context, page: page, problems: problems };
}

function holds(page) {
  return page.$$eval('#accountHolds dt', function (terms) {
    return terms.reduce(function (out, dt) { out[dt.textContent] = dt.nextElementSibling.textContent; return out; }, {});
  });
}

test('a pasted invitation joins without a reload; the account lists what it holds', async function () {
  var w = await openApp();
  var page = w.page;

  // fq-41: only the end of the address changes, so the tab doesn't load again.
  await page.evaluate(function () { window.stillHere = true; });
  await page.goto(runInvite(app.env, [], function () {}).url);
  await page.waitForSelector('#accountName', { state: 'visible' });
  assert.equal(await page.evaluate(function () { return window.stillHere; }), true, 'the same page: no reload');
  assert.equal(await page.evaluate(function () { return location.hash; }), '', 'the token has left the address bar');
  await page.fill('#accountName', 'Hazel Marsh');
  await page.click('#accountRegisterBtn');
  await page.waitForSelector('[data-account-view="codes"]:not(.wo-hidden)');
  await page.click('#accountCodesDoneBtn');
  await page.keyboard.press('Escape');

  // HE-06: what the account holds, and Sync now.
  await page.fill('#docTitleInput', 'Damp walls');
  await page.click('#settingsBtn');
  await page.click('#settingsTab-account');
  await page.click('#accountSyncBtn');
  await page.evaluate(function () { return window.WriteOnApp.getState().syncAsked; });
  assert.equal(await page.textContent('#accountSyncStatus'), 'Synced: everything here is in your account.');
  assert.equal(await page.evaluate(function () { return document.activeElement.id; }), 'accountSyncBtn', 'the button keeps the focus');
  var held = await holds(page);
  assert.match(held.Drafts, /^\d drafts?\.$/);
  assert.equal(held.Keys, 'None.');
  await shot(page, 'k3-account.png');

  // On a phone the list is whole, nothing running off its side.
  await page.setViewportSize({ width: 360, height: 740 });
  var box = await page.locator('#accountHolds').boundingBox();
  assert.ok(box.x >= 0 && box.x + box.width <= 360, JSON.stringify(box));
  assert.equal(await page.evaluate(function () {
    var body = document.getElementById('settingsPanel-account');
    return body.scrollWidth <= body.clientWidth;
  }), true);
  await page.locator('#accountHolds').scrollIntoViewIfNeeded();
  await shot(page, 'k3-account-phone.png');
  assert.deepEqual(w.problems, []);
  await w.context.close();
});

test('fq-41: a button that can\'t be pressed looks it, wherever it is and in every theme', async function () {
  var w = await openApp();
  for (var i = 0; i < THEMES.length; i += 1) {
    await w.page.evaluate(function (theme) {
      var select = document.getElementById('settingTheme');
      select.value = theme;
      select.dispatchEvent(new Event('change', { bubbles: true }));
    }, THEMES[i]);
    await lookSettled(w.page); // the theme is set a frame late
    var alike = await w.page.evaluate(function () {
      var buttons = Array.prototype.slice.call(document.querySelectorAll('button'));
      var was = buttons.map(function (b) { return b.disabled; });
      buttons.forEach(function (b) { b.disabled = true; b.style.transition = 'none'; });
      var out = buttons.filter(function (b) {
        var look = getComputedStyle(b);
        return Number(look.opacity) > 0.5 || look.cursor === 'pointer';
      }).map(function (b) { return b.id || b.className; });
      buttons.forEach(function (b, n) { b.disabled = was[n]; b.style.transition = ''; });
      return { count: buttons.length, out: out, theme: document.documentElement.getAttribute('data-theme') };
    });
    assert.equal(alike.theme, THEMES[i], 'measured in the theme asked for');
    assert.ok(alike.count > 200, alike.count);
    assert.deepEqual(alike.out, [], THEMES[i]);
  }
  await w.context.close();
});
