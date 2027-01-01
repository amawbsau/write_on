'use strict';

// Syncing drafts in real Chromium against a running server (docs/adr/0006, W4b): one person on
// two devices (two browsers, a passkey on the laptop and a recovery code on the phone). A draft
// written on the laptop, with a brief and readers stored before those were cut, reaches the phone, and so do the shelves' kept words (CM12);
// the phone's edit and kept words reach the laptop;
// edited on both before either syncs, both versions are kept as drafts on both devices; a draft
// deleted on one goes from the server, and a device that still has it sends it again as new. Nothing is asked of any other origin, and the console stays
// clean but for the server's answer to a conflict.
var test = require('node:test');
var assert = require('node:assert/strict');
var hostedApp = require('./helpers/chromium.js').hostedApp;
var runInvite = require('../server/invite.js').run;

var app = hostedApp();

async function device() {
  var context = await app.browser.newContext();
  var page = await context.newPage();
  var seen = { problems: [], elsewhere: [] };
  page.on('pageerror', function (err) { seen.problems.push(err.message); });
  page.on('console', function (msg) { if (msg.type() === 'error') seen.problems.push(msg.text()); });
  page.on('request', function (req) { if (!req.url().startsWith(app.origin) && !/^(data|blob|about):/.test(req.url())) seen.elsewhere.push(req.url()); });
  var cdp = await context.newCDPSession(page);
  await cdp.send('WebAuthn.enable');
  await cdp.send('WebAuthn.addVirtualAuthenticator', {
    options: { protocol: 'ctap2', transport: 'internal', hasResidentKey: true, hasUserVerification: true, isUserVerified: true, automaticPresenceSimulation: true }
  });
  return { context: context, page: page, seen: seen };
}

async function openAt(d, url) {
  await d.page.goto(url);
  await d.page.waitForSelector('.wo-editable');
  await d.page.evaluate(function () { return window.WriteOnApp.getState().accountReady; });
}

function syncNow(d) {
  return d.page.evaluate(function () { return window.WriteOnApp.syncNow().then(function (run) { return run && run.status; }); });
}

/** Every draft's title and text on a device. */
function drafts(d) {
  return d.page.evaluate(function () {
    return window.WriteOnApp.getState().docs.map(function (doc) {
      return { id: doc.id, title: doc.title, text: doc.blocks.map(function (b) { return b.variants[b.activeVariant || 0]; }).join('\n'), brief: doc.meta.brief || null, readers: doc.meta.readers || null, checks: doc.meta.clearWriting === true };
    });
  });
}

function find(list, pattern) {
  return list.filter(function (d) { return pattern.test(d.text); });
}

/** Type at the end of the open draft's last paragraph, as the writer would. */
async function typeAtEnd(d, words) {
  await d.page.click('.wo-editable >> nth=-1');
  await d.page.keyboard.press('End');
  await d.page.keyboard.type(words);
  await d.page.waitForTimeout(400);
}

/** Put the reader's words in the settings, newest first, and save them by a switch turned on and off: their tab is cut. */
async function keepWords(d, words) {
  await d.page.evaluate(function (w) {
    window.WriteOnApp.getState().settings.customerWords.unshift(w);
    var box = document.getElementById('settingAiFeedbackOnly');
    box.click();
    box.click();
  }, words);
}

/** Put a problem and a card's entry in the settings, as a screen did before the cut; the next save carries them. */
async function holdProblemAndCard(d, problem, avoid) {
  await d.page.evaluate(function (args) {
    Object.assign(window.WriteOnApp.getState().settings, {
      problemLog: [{ text: args[0], who: '', heard: 1, pain: 'costly', now: '', fit: 'fits' }],
      positioning: [{ kind: 'avoid', text: args[1] }]
    });
  }, [problem, avoid]);
  await keepWords(d, 'draughts at the door');
}

function shelf(d, name) {
  return d.page.evaluate(function (n) { return window.WriteOnApp.getState().settings[n].slice(); }, name);
}

/** The account, as a person opens it since slice U11c: Settings and its Account tab, which holds it. */
async function openAccountFromSettings(page) {
  if (await page.isHidden('#settingsModal')) await page.click('#settingsBtn');
  await page.click('#settingsTab-account');
  await page.waitForSelector('#settingsPanel-account:not(.wo-hidden)');
}

test('one person on two devices: drafts, their brief and the shelves travel, both edits are kept, and a deletion goes', async function () {
  var laptop = await device();
  await openAt(laptop, runInvite(app.env, ['--admin'], function () {}).url);
  await laptop.page.fill('#accountName', 'Writer');
  await laptop.page.click('#accountRegisterBtn');
  await laptop.page.waitForSelector('[data-account-view="codes"]:not(.wo-hidden)');
  var codes = await laptop.page.$$eval('#accountCodesList li', function (items) { return items.map(function (li) { return li.textContent; }); });
  await laptop.page.click('#accountCodesDoneBtn');
  await laptop.page.click('#closeSettingsBtn');

  // Written on the laptop, with a brief.
  await laptop.page.evaluate(function () { window.WriteOnApp.createNewDraft(); });
  await laptop.page.keyboard.type('Notes from the laptop.');
  await laptop.page.evaluate(function () { Object.assign(window.WriteOnApp.getDoc().meta, { brief: { audience: 'Editors', later: 1 }, readers: [{ role: 'audits', who: 'Ann' }] }); });
  await laptop.page.waitForTimeout(400);
  await keepWords(laptop, 'cold in the back bedroom');
  assert.equal(await syncNow(laptop), 'ok');

  // On the phone, signed in with a recovery code: the draft and its brief are there.
  var phone = await device();
  await openAt(phone, app.origin + '/');
  await openAccountFromSettings(phone.page);
  await phone.page.click('.wo-account-recover summary');
  await phone.page.fill('#accountRecoveryCode', codes[0]);
  await phone.page.click('#accountRecoverBtn');
  await phone.page.waitForSelector('[data-account-view="signedIn"]:not(.wo-hidden)');
  await phone.page.click('#closeSettingsBtn'); // back to the page from Settings, where the account is (U10, U11c)
  assert.equal(await syncNow(phone), 'ok');
  var onPhone = find(await drafts(phone), /Notes from the laptop\./);
  assert.equal(onPhone.length, 1, JSON.stringify(await drafts(phone)));
  var left = { brief: { audience: 'Editors', later: 1 }, readers: [{ role: 'audits', who: 'Ann' }] };
  function cut(d) { return { brief: d.brief, readers: d.readers }; }
  assert.deepEqual(cut(onPhone[0]), left);
  assert.equal(onPhone[0].checks, false);

  // The shelves travel too (CM12): the laptop's kept words are on the phone, the phone's reach the laptop.
  assert.deepEqual(await shelf(phone, 'customerWords'), ['cold in the back bedroom']);
  await keepWords(phone, 'warm feet at last');
  assert.equal(await syncNow(phone), 'ok');
  assert.equal(await syncNow(laptop), 'ok');
  assert.deepEqual(await shelf(laptop, 'customerWords'), ['warm feet at last', 'cold in the back bedroom']);
  assert.equal(await laptop.page.evaluate(function () { return window.WriteOnApp.getState().settings.aiSendShelves; }), false, 'sending them to an AI provider stays off');

  // So do the problem log and positioning card, which have no screen now, through the real server's record.
  await holdProblemAndCard(phone, 'overheating in the loft room', 'eco');
  assert.equal(await syncNow(phone), 'ok');
  assert.equal(await syncNow(laptop), 'ok');
  assert.deepEqual((await shelf(laptop, 'problemLog')).map(function (p) { return p.text; }), ['overheating in the loft room']);
  assert.deepEqual(await shelf(laptop, 'positioning'), [{ kind: 'avoid', text: 'eco' }]);

  // The phone's edit reaches the laptop, into the open draft, with the clear writing checks turned on there; the brief as it was.
  await phone.page.evaluate(function (id) {
    window.WriteOnApp.switchDraft(id);
    document.getElementById('labClearWritingToggle').click();
  }, onPhone[0].id);
  await typeAtEnd(phone, ' And from the phone.');
  assert.equal(await syncNow(phone), 'ok');
  assert.equal(await syncNow(laptop), 'ok');
  await laptop.page.waitForFunction(function () { return /And from the phone\./.test(document.getElementById('editorContainer').textContent); });
  var back = find(await drafts(laptop), /And from the phone\./)[0];
  assert.deepEqual(cut(back), left);
  assert.equal(back.checks, true);

  // Both edit before either syncs: both versions are kept, on both devices.
  await typeAtEnd(laptop, ' Laptop again.');
  await typeAtEnd(phone, ' Phone again.');
  assert.equal(await syncNow(phone), 'ok');
  assert.equal(await syncNow(laptop), 'ok'); // the conflict: the phone's version comes in beside the laptop's
  assert.equal(await syncNow(laptop), 'ok'); // and the laptop's goes up as a draft of its own
  assert.equal(await syncNow(phone), 'ok');
  for (var d of [laptop, phone]) {
    var list = await drafts(d);
    assert.equal(find(list, /Laptop again\./).length, 1, JSON.stringify(list));
    assert.equal(find(list, /Phone again\./).length, 1, JSON.stringify(list));
    find(list, /again\./).forEach(function (x) { assert.deepEqual(cut(x), left, 'both copies have what was stored'); });
  }
  assert.match(await laptop.page.textContent('#toastContainer'), /both kept/);

  // A reload keeps it all, from this device's own copy, and the next pass finds nothing to do.
  await openAt(laptop, app.origin + '/');
  assert.equal(await syncNow(laptop), 'ok');
  assert.equal(find(await drafts(laptop), /again\./).length, 2);
  find(await drafts(laptop), /again\./).forEach(function (x) { assert.deepEqual([cut(x), x.checks], [left, true]); });

  // Deleted for good on the laptop, it goes from the server: the phone keeps its own copy, as a new draft.
  var gone = find(await drafts(laptop), /Laptop again\./)[0];
  await laptop.page.evaluate(function (id) {
    document.getElementById('draftsMenuBtn').click();
    var doc = window.WriteOnApp.getState().docs.filter(function (x) { return x.id === id; })[0];
    var title = window.WriteOnDraftLists.title(doc.title);
    document.querySelector('[aria-label="Delete draft ' + title + '"]').click();
    // The × puts it in Recently deleted; Delete now there is gone for good (WH17).
    document.querySelector('#draftsLists [data-list="deleted"]').click();
    document.querySelector('[aria-label="Delete now ' + title + '"]').click();
  }, gone.id);
  assert.equal(await syncNow(laptop), 'ok');
  function onServer() {
    return laptop.page.evaluate(function () {
      return fetch('/api/drafts').then(function (r) { return r.json(); }).then(function (j) { return j.drafts.length; });
    });
  }
  assert.equal(await onServer(), 1, 'the laptop\'s version is gone from the server; the phone\'s stays');
  assert.equal(await syncNow(phone), 'ok');
  assert.equal(await onServer(), 2, 'the phone still had it, so it is sent again as new: deleted elsewhere is never lost here');

  [laptop, phone].forEach(function (x) {
    assert.deepEqual(x.seen.problems.filter(function (m) { return !/status of 409/.test(m); }), []);
    assert.deepEqual(x.seen.elsewhere, []);
  });
  await Promise.all([laptop.context.close(), phone.context.close()]);
});
