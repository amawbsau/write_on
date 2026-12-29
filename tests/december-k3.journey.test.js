'use strict';

// K3 of stream #259 (the owner's answers of 27 December 2026), in Chromium against the real server with writers'
// subdomains on (localhost). An invitation link is pasted into a tab that already shows the app, and is read
// with no reload (fq-41). The writer sees their subdomain's address before their @name is claimed, and in the
// preview, and a reader finds the page there; their index can be previewed as a link (fq-42). A drawing whose SVG
// the server doesn't keep goes out as the plain PNG, and the tab says so (ADR 0077). The Account tab lists what
// the account holds, and Sync now sends what is waiting (HE-06). And every button that can't be pressed looks it,
// in all nine themes (fq-41). jsdom and the stand-in server: december-k3.e2e.test.js.
var fs = require('node:fs');
var path = require('node:path');
var test = require('node:test');
var lookSettled = require('./helpers/look-settled.js').lookSettled;
var assert = require('node:assert/strict');
var hostedApp = require('./helpers/chromium.js').hostedApp;
var runInvite = require('../server/invite.js').run;

var app = hostedApp({ env: { WRITE_ON_PAGES_DOMAIN: 'localhost' } });
var SHOTS = process.env.WRITE_ON_SHOTS || '';
var THEMES = ['light', 'dark', 'jason-midnight', 'gwilym-light', 'gwilym-dark', 'tock-light', 'tock-dark', 'fizzy-light', 'fizzy-dark'];
// A picture in the drawing that is itself an SVG: not one the server keeps (server/lib/page-drawings.js).
var SVG_INSIDE = 'data:image/svg+xml;base64,' + Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="4" height="4"><rect width="4" height="4"/></svg>').toString('base64');
var DRAWN = fs.readFileSync(path.join(__dirname, 'fixtures', 'drawing-as-main.svg'), 'utf8').replace(/data:image\/png;base64,[A-Za-z0-9+/=]+/, SVG_INSIDE);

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

function sent(page) {
  return page.evaluate(function () { return window.WriteOnApp.getState().pageSent; });
}

function holds(page) {
  return page.$$eval('#accountHolds dt', function (terms) {
    return terms.reduce(function (out, dt) { out[dt.textContent] = dt.nextElementSibling.textContent; return out; }, {});
  });
}

test('a pasted invitation joins without a reload; the address shown is where the page is read; a drawing sent plain is said; the account lists what it holds', async function () {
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

  // fq-42: the address before the @name is claimed is the subdomain.
  await page.evaluate(function (svg) {
    var piece = window.WriteOnCore.parseWorkingMarkdown('# Damp walls\n\nA figure.\n\n![Figure 1](wo-img://d1)\n', { title: 'Damp walls' });
    piece.meta.images = { d1: { dataUri: window.WriteOnDrawings.dataUri(svg), filename: 'drawing-1.svg', alt: 'Figure 1' } };
    window.WriteOnApp.getState().docs.unshift(piece);
    window.WriteOnApp.switchDraft(piece.id);
  }, DRAWN);
  await page.click('#publishModalBtn');
  await page.evaluate(function () { return window.WriteOnApp.getState().pagesReady; });
  await page.click('#pubTabPage');
  await page.fill('#pageHandleInput', 'hazel');
  var site = app.origin.replace('//', '//hazel.');
  assert.equal(await page.textContent('#pageNewAddressPrefix'), site + '/');
  await page.click('#pagePreviewBtn');
  await page.waitForSelector('#pagePreviewFrame');
  assert.equal(await page.textContent('#pagePreviewAddress'), 'Will be published at ' + site + '/damp-walls');
  var line = await page.locator('#pagePreviewAddress').boundingBox();
  var stage = await page.locator('#pagePreviewStage').boundingBox();
  assert.ok(line.height > 0 && line.y + line.height <= stage.y, 'above the frame');
  await shot(page, 'k3-preview.png');
  await page.click('#pagePreviewCloseBtn');

  await page.click('#pagePublishBtn');
  await sent(page);
  assert.equal(await page.textContent('#pagePublishResult'), 'Published. Anyone with the address can read it. One drawing went as a plain picture, so it won’t follow a reader’s dark mode.');
  assert.equal(await page.textContent('#pageAddressLink'), site + '/damp-walls', 'the address that was shown');
  await shot(page, 'k3-published.png');
  await page.check('#pageIndexCheck');
  await sent(page);

  var reader = await (await app.browser.newContext()).newPage();
  assert.equal((await reader.goto(site + '/damp-walls')).status(), 200);
  assert.equal(await reader.locator('article picture').count(), 0, 'the plain PNG');
  assert.equal(await reader.locator('article img').count(), 1);
  await reader.goto(site + '/');
  function meta(name) { return reader.getAttribute('meta[property="' + name + '"]', 'content'); }
  assert.deepEqual([await meta('og:title'), await meta('og:description'), await meta('og:url'), await meta('og:type')],
    ['@hazel', 'Pieces by @hazel, published with drafti.ng.', site + '/', 'website']);
  await reader.context().close();

  // HE-06: what the account holds, and Sync now.
  await page.keyboard.press('Escape');
  await page.evaluate(function () { window.WriteOnApp.getDoc().blocks[1].variants[0] = 'A figure, and a word since.'; });
  await page.click('#settingsBtn');
  await page.click('#settingsTab-account');
  await page.click('#accountSyncBtn');
  await page.evaluate(function () { return window.WriteOnApp.getState().syncAsked; });
  assert.equal(await page.textContent('#accountSyncStatus'), 'Synced: everything here is in your account.');
  assert.equal(await page.evaluate(function () { return document.activeElement.id; }), 'accountSyncBtn', 'the button keeps the focus');
  var held = await holds(page);
  assert.match(held.Drafts, /^\d drafts?\.$/);
  assert.equal(held['Published pages'], '1 page at @hazel, listed on your index.');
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
