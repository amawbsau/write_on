'use strict';

// H4 of stream #259 (the owner's choices of 24 December 2026) in real Chromium against a running
// server, with Chromium's virtual authenticator: a first visit by an invitation link shows the join
// form with no tour over it, and the tour after the codes are kept and Settings is closed (HO-06 A);
// a join or sign-in failure is in sight under what it concerns, looks like an error, and the keyboard
// is put there (HO-07 C); the last Delete looks disabled until the name shown in its label is typed
// (HO-10 B), with the export offered beside it (HO-11 B); in a 640 by 450 window (1280 px at 200%)
// Settings' heading, tabs and Close row scroll with the account, and the chosen tab stays in sight
// (HO-16 A). And H2's leftover: "Sign in to sync" keeps the focus when its popout is redrawn.
// The words and every branch: december-h4.e2e.test.js.
var test = require('node:test');
var assert = require('node:assert/strict');
var kit = require('./helpers/chromium.js');
var contextSampleFirst = require('./helpers/sample-first.js').contextSampleFirst;
var runInvite = require('../server/invite.js').run;

// A server per test (sign-ins are limited per client), and real first launches where asked: HO-06 is about one.
var app = kit.hostedApp({ perTest: true, firstRun: true });

async function person(options) {
  var o = options || {};
  var p = await kit.watched(app.browser, app.origin, { passkeys: true, context: { viewport: o.viewport || { width: 1100, height: 800 } } });
  if (!o.firstRun) await contextSampleFirst(p.context);
  return p;
}

async function openAt(p, url) {
  await p.page.goto(url);
  await p.page.waitForSelector('.wo-editable');
  await p.page.evaluate(function () { return window.WriteOnApp.getState().accountReady; });
}

function invitation() {
  return runInvite(app.env, ['--admin'], function () {}).url;
}

async function join(p, name) {
  await openAt(p, invitation());
  await p.page.waitForSelector('[data-account-view="register"]:not(.wo-hidden)');
  await p.page.fill('#accountName', name);
  await p.page.click('#accountRegisterBtn');
  await p.page.waitForSelector('[data-account-view="codes"]:not(.wo-hidden)');
  await p.page.click('#accountCodesDoneBtn');
  await p.page.waitForSelector('[data-account-view="signedIn"]:not(.wo-hidden)');
}

function focusedId(page) {
  return page.evaluate(function () { return document.activeElement.id; });
}

/** Where a node is and how it looks: in the window and on top, with the styles an error or a disabled button is told by. */
function look(page, id) {
  return page.evaluate(function (nodeId) {
    var node = document.getElementById(nodeId);
    var r = node.getBoundingClientRect();
    var top = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
    var cs = getComputedStyle(node);
    return {
      inView: r.height > 0 && r.top >= 0 && r.bottom <= window.innerHeight && r.left >= 0 && r.right <= window.innerWidth && (top === node || node.contains(top)),
      top: r.top, bottom: r.bottom, left: r.left, right: r.right,
      bar: cs.borderLeftColor, barWidth: cs.borderLeftWidth, mark: getComputedStyle(node, '::before').content,
      opacity: Number(cs.opacity), cursor: cs.cursor
    };
  }, id);
}

function danger(page) {
  return page.evaluate(function () {
    var probe = document.createElement('span');
    probe.style.color = 'var(--wo-danger)';
    document.body.appendChild(probe);
    var colour = getComputedStyle(probe).color;
    probe.remove();
    return colour;
  });
}

test('an invitation on a first visit: nothing over the join form; a missing name is said under its box; the tour is offered when Settings closes (HO-06, HO-07, FW-01)', async function () {
  var p = await person({ firstRun: true });
  var page = p.page;
  await openAt(p, invitation());
  await page.waitForSelector('[data-account-view="register"]:not(.wo-hidden)');
  await page.evaluate(function () { return window.WriteOnApp.getState().recoveryReady; });
  await page.waitForTimeout(300);
  assert.equal(await page.isHidden('#tourCard'), true, 'the tour does not open over the invitation');
  assert.equal(await page.isHidden('#startOffer'), true, 'and the first launch\'s line waits');

  // No name: the message is under the box, looks like an error, and the keyboard is in the box.
  await page.click('#accountRegisterBtn');
  await page.waitForFunction(function () { return document.getElementById('accountNameError').textContent !== ''; });
  var error = await look(page, 'accountNameError');
  var box = await look(page, 'accountName');
  assert.equal(error.inView, true);
  assert.ok(error.top >= box.bottom - 1 && error.top - box.bottom < 24, 'directly under its field: ' + JSON.stringify([box.bottom, error.top]));
  assert.equal(error.bar, await danger(page), 'the bar is the danger colour');
  assert.equal(error.barWidth, '3px');
  assert.match(error.mark, /Error/);
  assert.equal(await focusedId(page), 'accountName');
  assert.equal(await page.getAttribute('#accountName', 'aria-invalid'), 'true');
  assert.equal(await page.evaluate(function () { return getComputedStyle(document.getElementById('accountName')).borderTopColor; }), await danger(page), 'the field is marked too');

  // Typing the name and pressing Enter joins; focus goes to the codes.
  await page.keyboard.type('Hazel Marsh');
  await page.keyboard.press('Enter');
  await page.waitForSelector('[data-account-view="codes"]:not(.wo-hidden)');
  assert.equal(await focusedId(page), 'accountCodesHeading');
  assert.equal(await page.isHidden('#tourCard'), true);
  await page.click('#accountCodesDoneBtn');
  await page.waitForSelector('[data-account-view="signedIn"]:not(.wo-hidden)');
  assert.equal(await page.isHidden('#tourCard'), true, 'Settings is still open');
  await page.click('#closeSettingsBtn');
  await page.waitForSelector('#startOffer:not(.wo-hidden)');
  assert.equal(await page.isHidden('#tourCard'), true, 'the tour is offered, not started (FW-01, ADR 0067)');
  assert.equal((await look(page, 'startOffer')).inView, true);
  await page.click('#startOfferTourBtn');
  await page.waitForSelector('#tourCard:not(.wo-hidden)');
  assert.equal(await page.textContent('#tourCount'), '1 of 8');
  assert.equal(await focusedId(page), 'tourTitle');
  var card = await look(page, 'tourCard');
  assert.equal(card.inView, true);
  await page.click('#tourSkipBtn');
  assert.deepEqual(p.seen.problems, []);
  assert.deepEqual(p.seen.elsewhere, []);
  await p.context.close();
});

test('the last Delete looks disabled until the name in its label is typed, and the export is offered inside the confirmation (HO-10, HO-11)', async function () {
  var p = await person();
  var page = p.page;
  await join(p, 'Hazel Marsh');
  await page.click('#accountDeleteBtn');
  await page.waitForSelector('#accountConfirm:not(.wo-hidden)');
  assert.equal(await page.textContent('#accountConfirmNameLabel'), 'Type Hazel Marsh to confirm');
  assert.match(await page.textContent('#accountConfirmText'), /Everything of it on the server goes/);
  var off = await look(page, 'accountConfirmBtn');
  assert.ok(off.opacity < 0.6, 'disabled, it is faded: ' + off.opacity);
  assert.equal(off.cursor, 'not-allowed');
  assert.equal((await look(page, 'accountConfirmExport')).inView, true, 'the export is in the confirmation, in sight');
  assert.equal(await page.getAttribute('#accountConfirmExport', 'href'), '/api/account/export');

  await page.keyboard.type('hazel marsh');
  assert.equal(await page.textContent('#accountConfirmHint'), 'Doesn’t match yet');
  var hint = await look(page, 'accountConfirmHint');
  var box = await look(page, 'accountConfirmName');
  assert.equal(hint.inView, true);
  assert.ok(hint.top >= box.bottom - 1 && hint.top - box.bottom < 24, 'under the box');
  assert.equal(await page.isDisabled('#accountConfirmBtn'), true);

  await page.fill('#accountConfirmName', 'Hazel Marsh');
  assert.equal(await page.textContent('#accountConfirmHint'), '');
  var on = await look(page, 'accountConfirmBtn');
  assert.equal(on.opacity, 1);
  assert.equal(on.cursor, 'pointer');
  assert.equal(await page.isDisabled('#accountConfirmBtn'), false);
  assert.deepEqual(p.seen.problems, []);
  await p.context.close();
});

test('a device with no passkey: signing in says what to do next under the button, with the recovery code opened; a wrong code is said under its box (HO-07)', async function () {
  var owner = await person();
  await join(owner, 'Owner');
  await owner.context.close();

  var laptop = await person(); // another device: its authenticator holds no passkey
  var page = laptop.page;
  await openAt(laptop, app.origin + '/');
  await page.click('#settingsBtn');
  await page.click('#settingsTab-account');
  await page.click('#accountSignInBtn');
  await page.waitForFunction(function () { return document.getElementById('accountSignInError').textContent !== ''; }, null, { timeout: 20000 });
  assert.match(await page.textContent('#accountSignInError'), /use a recovery code, or sign in on the device that has it and add a passkey for this one\.$/);
  var error = await look(page, 'accountSignInError');
  var button = await look(page, 'accountSignInBtn');
  assert.equal(error.inView, true);
  assert.ok(error.top >= button.bottom - 1 && error.top - button.bottom < 24, 'under the button');
  assert.equal(error.bar, await danger(page));
  assert.equal(await focusedId(page), 'accountSignInBtn');
  assert.equal(await page.isVisible('#accountRecoveryCode'), true, 'the recovery code is opened');

  await page.fill('#accountRecoveryCode', 'NOPE-NOPE-NOPE');
  await page.press('#accountRecoveryCode', 'Enter');
  await page.waitForFunction(function () { return /doesn’t work/.test(document.getElementById('accountRecoveryCodeError').textContent); });
  assert.equal(await page.textContent('#accountSignInError'), '', 'one result at a time');
  var codeError = await look(page, 'accountRecoveryCodeError');
  var codeBox = await look(page, 'accountRecoveryCode');
  assert.equal(codeError.inView, true);
  assert.ok(codeError.top >= codeBox.bottom - 1 && codeError.top - codeBox.bottom < 24);
  assert.equal(await page.getAttribute('#accountRecoveryCode', 'aria-invalid'), 'true');
  assert.equal(await focusedId(page), 'accountRecoveryCode');
  assert.deepEqual(laptop.seen.elsewhere, []);
  await laptop.context.close();
});

test('a 640 by 450 window: Settings\' heading, tabs and Close row scroll with the account, and the chosen tab stays in sight (HO-16)', async function () {
  var p = await person();
  var page = p.page;
  await join(p, 'Hazel Marsh');

  // Tall enough, the heading and the Close row stay put and the section scrolls inside.
  function measure() {
    return page.evaluate(function () {
      var modal = document.querySelector('.wo-settings-modal');
      var panels = document.querySelector('.wo-settings-panels');
      var strip = document.getElementById('settingsSections').getBoundingClientRect();
      var tab = document.getElementById('settingsTab-account').getBoundingClientRect();
      return {
        modalScrolls: modal.scrollHeight > modal.clientHeight + 1,
        panelsScroll: panels.scrollHeight > panels.clientHeight + 1,
        headingTop: document.getElementById('settingsHeading').getBoundingClientRect().top,
        tabInStrip: tab.left >= strip.left - 1 && tab.right <= strip.right + 1,
        sideways: document.documentElement.scrollWidth > window.innerWidth
      };
    });
  }
  var desk = await measure();
  assert.equal(desk.modalScrolls, false, 'on a desk the dialog itself does not scroll');
  assert.equal(desk.panelsScroll, true, 'the account scrolls inside it');

  // The same dialog, the window made 640 by 450 (zoomed to 200%): the tab is brought into sight.
  await page.setViewportSize({ width: 640, height: 450 });
  await page.waitForFunction(function () {
    var strip = document.getElementById('settingsSections').getBoundingClientRect();
    var tab = document.getElementById('settingsTab-account').getBoundingClientRect();
    return tab.left >= strip.left - 1 && tab.right <= strip.right + 1;
  });
  var zoomed = await measure();
  assert.equal(zoomed.tabInStrip, true);
  assert.equal(zoomed.modalScrolls, true, 'the whole dialog scrolls');
  assert.equal(zoomed.panelsScroll, false, 'not a band inside it');
  assert.equal(zoomed.sideways, false);

  // Scrolled, the heading and tabs leave and the account has the window; the Close row is at the end.
  await page.evaluate(function () { document.querySelector('.wo-settings-modal').scrollTop = 300; });
  var scrolled = await page.evaluate(function () {
    var modal = document.querySelector('.wo-settings-modal').getBoundingClientRect();
    var heading = document.getElementById('settingsHeading').getBoundingClientRect();
    var strip = document.getElementById('settingsSections').getBoundingClientRect();
    var close = document.getElementById('saveSettingsBtn').getBoundingClientRect();
    var panel = document.getElementById('settingsPanel-account').getBoundingClientRect();
    return {
      headingGone: heading.bottom <= modal.top + 1,
      stripGone: strip.bottom <= modal.top + 1,
      closeBelow: close.top >= modal.bottom - 1,
      accountShows: Math.min(panel.bottom, modal.bottom) - Math.max(panel.top, modal.top),
      modalHeight: modal.height
    };
  });
  assert.equal(scrolled.headingGone, true, JSON.stringify(scrolled));
  assert.equal(scrolled.stripGone, true);
  assert.equal(scrolled.closeBelow, true, 'the Close row is not fixed over the account');
  assert.ok(scrolled.accountShows >= scrolled.modalHeight - 2, 'the account has the dialog\'s whole height: ' + JSON.stringify(scrolled));

  // The keyboard still reaches Close, which scrolls into sight.
  await page.focus('#saveSettingsBtn');
  assert.equal((await look(page, 'saveSettingsBtn')).inView, true);
  await page.keyboard.press('Enter');
  assert.equal(await page.isHidden('#settingsModal'), true);

  // Opened again in the short window, at the Account tab: the tab is in sight from the start.
  await page.click('#mobileMoreBtn');
  await page.click('#mobileAccountBtn');
  await page.waitForSelector('#settingsPanel-account:not(.wo-hidden)');
  assert.equal((await measure()).tabInStrip, true);
  assert.deepEqual(p.seen.problems, []);
  await p.context.close();
});

test('Sign in to sync keeps the focus, and its popout stays, when the save status is redrawn by a save (H2\'s leftover)', async function () {
  var visitor = await person();
  var page = visitor.page;
  await openAt(visitor, app.origin + '/');
  await page.focus('#docTitleInput');
  await page.keyboard.press('Shift+Tab');
  await page.waitForSelector('#saveStatusTip:visible');
  await page.keyboard.press('Tab');
  assert.equal(await page.evaluate(function () { return document.activeElement.textContent; }), 'Sign in to sync');
  await page.evaluate(function () {
    document.activeElement.setAttribute('data-first', '');
    document.querySelector('.wo-editable').dispatchEvent(new Event('input', { bubbles: true })); // a save, as typing makes one
  });
  await page.waitForFunction(function () { return !document.querySelector('#saveStatusTip [data-first]'); });
  await page.waitForTimeout(800);
  var after = await page.evaluate(function () {
    var a = document.activeElement;
    return { text: a.textContent, inTip: Boolean(a.closest('#saveStatusTip')), first: a.hasAttribute('data-first') };
  });
  assert.deepEqual(after, { text: 'Sign in to sync', inTip: true, first: false }, 'the new button holds the focus');
  assert.equal(await page.locator('#saveStatusTip button').isVisible(), true, 'and the popout is still open');
  await page.keyboard.press('Enter');
  await page.waitForSelector('#settingsPanel-account:not(.wo-hidden) [data-account-view="signedOut"]:not(.wo-hidden)');
  assert.deepEqual(visitor.seen.problems, []);
  await visitor.context.close();
});
