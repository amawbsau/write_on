'use strict';

// H3 of stream #259 (the owner's choices of 23 December 2026, ADR 0054), in Chromium against the
// real server. One writer joins and keeps their recovery codes as a downloaded file and a printed
// sheet that shows nothing else (HE-05). The published pages' part of this journey was cut with the
// pages (docs/CUT.md). jsdom and the stand-in server: december-h3.e2e.test.js.
var test = require('node:test');
var assert = require('node:assert/strict');
var fs = require('node:fs');
var hostedApp = require('./helpers/chromium.js').hostedApp;
var runInvite = require('../server/invite.js').run;

var app = hostedApp();

/** The one writer of this file (its server limits sign-ins): arrived by an invitation, a passkey ready, not yet joined. */
async function arrive() {
  var context = await app.browser.newContext({ viewport: { width: 1200, height: 900 }, acceptDownloads: true });
  var page = await context.newPage();
  var seen = { problems: [], elsewhere: [], requests: [] };
  page.on('pageerror', function (err) { seen.problems.push(err.message); });
  page.on('console', function (msg) { if (msg.type() === 'error') seen.problems.push(msg.text()); });
  page.on('request', function (req) {
    if (!req.url().startsWith(app.origin) && !/^(data|blob|about):/.test(req.url())) seen.elsewhere.push(req.url());
    if (req.url().startsWith(app.origin + '/api/')) seen.requests.push({ method: req.method(), path: req.url().slice(app.origin.length), body: req.postData() });
  });
  var cdp = await context.newCDPSession(page);
  await cdp.send('WebAuthn.enable');
  await cdp.send('WebAuthn.addVirtualAuthenticator', {
    options: { protocol: 'ctap2', transport: 'internal', hasResidentKey: true, hasUserVerification: true, isUserVerified: true, automaticPresenceSimulation: true }
  });
  await page.goto(runInvite(app.env, [], function () {}).url);
  await page.waitForSelector('.wo-editable');
  await page.evaluate(function () { return window.WriteOnApp.getState().accountReady; });
  return { context: context, page: page, seen: seen, cdp: cdp };
}

test('a writer keeps their codes as a file and on paper', async function () {
  var w = await arrive();
  var page = w.page;

  // HE-05: the recovery codes, shown once, as a file and as a printed sheet.
  await page.fill('#accountName', 'Hazel Marsh');
  // Joining signs the writer in, and signing in reads the account (the AI choice, the goals, the drafts, the
  // shelves, the writing log) while the codes are already shown. The log is read last: once it has answered,
  // what is sent from here on is sent by what the writer does next, which is what this journey counts.
  var signedIn = page.waitForResponse(function (res) {
    return res.url() === app.origin + '/api/writing-log' && res.request().method() === 'GET';
  });
  await page.click('#accountRegisterBtn');
  await page.waitForSelector('[data-account-view="codes"]:not(.wo-hidden)');
  var codes = await page.locator('#accountCodesList li').allTextContents();
  assert.equal(codes.length, 10);
  await signedIn;
  var asked = w.seen.requests.length;
  var downloading = page.waitForEvent('download');
  await page.click('#accountDownloadCodesBtn');
  var download = await downloading;
  assert.equal(download.suggestedFilename(), 'drafting-recovery-codes-localhost-hazel-marsh.txt');
  var file = fs.readFileSync(await download.path(), 'utf8');
  assert.match(file, /^drafti.ng recovery codes\nFor Hazel Marsh at localhost:\d+\nMade \d+ [A-Z][a-z]{2} \d{4}\n\nEach code signs you in once/);
  codes.forEach(function (code, i) { assert.ok(file.indexOf((i + 1) + '. ' + code + '\n') !== -1, 'code ' + (i + 1)); });
  assert.equal(w.seen.requests.length, asked, 'the file is made in the page: nothing is sent');

  await page.evaluate(function () {
    window.printed = 0;
    window.print = function () { window.printed += 1; };
  });
  await page.click('#accountPrintCodesBtn');
  assert.equal(await page.evaluate(function () { return window.printed; }), 1);
  assert.equal(await page.locator('#accountCodesSheet').isVisible(), false, 'on the screen the sheet does not show');
  await page.emulateMedia({ media: 'print' });
  var paper = await page.evaluate(function () {
    return Array.prototype.filter.call(document.body.children, function (node) { return getComputedStyle(node).display !== 'none'; }).map(function (node) { return node.id; });
  });
  assert.deepEqual(paper, ['accountCodesSheet'], 'on paper: the sheet and nothing else');
  var sheet = await page.locator('#accountCodesSheet').innerText();
  assert.match(sheet, /drafti.ng recovery codes/);
  assert.match(sheet, /For Hazel Marsh at localhost/);
  assert.match(sheet, /Each code signs you in once if you lose your passkey/);
  codes.forEach(function (code) { assert.ok(sheet.indexOf(code) !== -1, code); });
  assert.equal(await page.locator('#accountCodesSheet ol li').count(), 10);
  await page.emulateMedia({ media: 'screen' });
  await page.evaluate(function () { window.dispatchEvent(new Event('afterprint')); });
  assert.equal(await page.locator('#accountCodesSheet').count(), 0, 'printed: the sheet is taken away');
  assert.deepEqual(w.seen.elsewhere, []);
  assert.deepEqual(w.seen.problems, []);
  await w.context.close();
});
