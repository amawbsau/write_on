'use strict';

// The tour of the controls and the tutorial draft on the hosted app (slice T3 of issue #21's
// tutorial), in real Chromium against a running server (docs/adr/0006). A first visit, signed out,
// is a first run (its tour held until an invitation is dealt with); so is a second device signed in with nothing stored yet, and the drafts that
// arrive by sync while its tour is open don't interrupt it; the tutorial draft then syncs as any
// draft does. These pages are real first launches (the kit's flag is not set): the tour is taken from the line they offer.
var test = require('node:test');
var assert = require('node:assert/strict');
var kit = require('./helpers/chromium.js');
var tourLook = require('./helpers/tour-look.js');
var lookAtStep = tourLook.lookAtStep;
var runInvite = require('../server/invite.js').run;

var TUTORIAL = 'Learn drafti.ng by doing';
var app = kit.hostedApp({ firstRun: true });

async function device(options) {
  var d = await kit.watched(app.browser, app.origin, { passkeys: true, context: options });
  return { context: d.context, page: d.page, problems: d.seen.problems };
}

function syncNow(d) {
  return d.page.evaluate(function () { return window.WriteOnApp.syncNow().then(function (run) { return run && run.status; }); });
}

function titles(d) {
  return d.page.evaluate(function () { return window.WriteOnApp.getState().docs.map(function (doc) { return doc.title; }); });
}

test('hosted: a first visit is a first run; a second device signed in gets the tour, drafts arrive under it, and the tutorial draft syncs', async function () {
  // The first visit, signed out (an invitation link): the tour waits for the invitation to be dealt with
  // (HO-06, stream #259), then opens when Settings closes, and names the account.
  var laptop = await device();
  await laptop.page.goto(runInvite(app.env, ['--admin'], function () {}).url);
  await laptop.page.evaluate(function () { return window.WriteOnApp.getState().accountReady; });
  await laptop.page.waitForSelector('[data-account-view="register"]:not(.wo-hidden)');
  assert.equal(await laptop.page.isHidden('#tourCard'), true, 'no tour over the join form');
  await laptop.page.fill('#accountName', 'Writer');
  await laptop.page.click('#accountRegisterBtn');
  await laptop.page.waitForSelector('[data-account-view="codes"]:not(.wo-hidden)');
  await laptop.page.click('#accountCodesDoneBtn');
  await laptop.page.click('#closeSettingsBtn');
  await tourLook.takeTour(laptop.page); // offered when Settings closes, not started (FW-01, ADR 0067)
  assert.equal((await lookAtStep(laptop.page)).count, '1 of 8');
  for (var i = 0; i < 6; i += 1) await laptop.page.click('#tourNextBtn');
  assert.match((await lookAtStep(laptop.page)).words, /your account/, 'Settings holds the account on the hosted app');
  await laptop.page.click('#tourSkipBtn');
  await laptop.page.evaluate(function () { window.WriteOnApp.createNewDraft(); });
  await laptop.page.keyboard.type('Notes from the laptop.');
  await laptop.page.waitForTimeout(400);
  assert.equal(await syncNow(laptop), 'ok');

  // A second device, signed in, with nothing stored yet: a first run there too.
  var cookies = (await laptop.context.storageState()).cookies;
  var tablet = await device({ storageState: { cookies: cookies, origins: [] } });
  await tablet.context.addInitScript(function () {
    // When the laptop's draft lands, note whether the tour was open.
    var watch = setInterval(function () {
      var app = window.WriteOnApp;
      if (!app || !app.getState().docs.some(function (d) { return /Notes from the laptop\./.test(JSON.stringify(d.blocks)); })) return;
      clearInterval(watch);
      window.__tourOpenWhenDraftsArrived = !document.getElementById('tourCard').classList.contains('wo-hidden');
    }, 5);
  });
  // The tour is taken, not started at once (FW-01), so the drafts are held back until it is open:
  // the point here is that they arrive under it.
  var letDraftsThrough;
  var tourIsOpen = new Promise(function (resolve) { letDraftsThrough = resolve; });
  await tablet.page.route(/\/api\/drafts/, async function (route) {
    await tourIsOpen;
    await route.continue();
  });
  await tablet.page.goto(app.origin + '/');
  await tourLook.takeTour(tablet.page);
  letDraftsThrough();
  await tablet.page.click('#tourNextBtn');
  var before = await lookAtStep(tablet.page);
  await tablet.page.waitForFunction(function () {
    return window.WriteOnApp.getState().docs.some(function (d) { return /Notes from the laptop\./.test(JSON.stringify(d.blocks)); });
  });
  await tablet.page.waitForTimeout(300);
  assert.equal(await tablet.page.evaluate(function () { return window.__tourOpenWhenDraftsArrived; }), true, 'the drafts arrived while the tour was open');
  var after = await lookAtStep(tablet.page);
  assert.equal(await tablet.page.isVisible('#tourCard'), true, 'the drafts arrived and the tour is still open');
  assert.equal(after.count, before.count, 'at the same step');
  assert.equal(after.focused, 'tourTitle', 'focus still on its heading');

  // Its last step opens the tutorial draft, which syncs as any draft does.
  for (var j = 0; j < 8 && !(await lookAtStep(tablet.page)).last; j += 1) await tablet.page.click('#tourNextBtn');
  await tablet.page.click('#tourTutorialBtn');
  await tablet.page.waitForFunction(function (t) { return window.WriteOnApp.getDoc().title === t; }, TUTORIAL);
  assert.equal(await syncNow(tablet), 'ok');
  assert.equal(await syncNow(laptop), 'ok');
  assert.ok((await titles(laptop)).indexOf(TUTORIAL) !== -1, 'the tutorial draft reached the laptop: ' + (await titles(laptop)).join(', '));

  [laptop, tablet].forEach(function (d) { assert.deepEqual(d.problems, []); });
  await Promise.all([laptop.context.close(), tablet.context.close()]);
});
