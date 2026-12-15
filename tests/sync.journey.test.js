'use strict';

// Syncing drafts in real Chromium against a running server (docs/adr/0006, W4b): one person on
// two devices (two browsers, a passkey on the laptop and a recovery code on the phone). A draft
// written on the laptop, with its brief, reaches the phone, and so do the shelves' kept words (CM12);
// the phone's edit and kept words reach the laptop;
// edited on both before either syncs, both versions are kept as drafts on both devices; a draft
// deleted on one goes from the server, and a device that still has it sends it again as new. Nothing is asked of any other origin, and the console stays
// clean but for the server's answer to a conflict.
var test = require('node:test');
var assert = require('node:assert/strict');
var fs = require('node:fs');
var os = require('node:os');
var net = require('node:net');
var path = require('node:path');
var chromium = require('playwright').chromium;
var withoutTour = require('./helpers/no-tour.js').withoutTour;
var start = require('../server/main.js').start;
var runInvite = require('../server/invite.js').run;

var running;
var browser;
var origin;
var env;

function freePort() {
  return new Promise(function (resolve) {
    var probe = net.createServer();
    probe.listen(0, '127.0.0.1', function () {
      var port = probe.address().port;
      probe.close(function () { resolve(port); });
    });
  });
}

test.before(async function () {
  var port = await freePort();
  origin = 'http://localhost:' + port;
  env = { PORT: String(port), WRITE_ON_ORIGIN: origin, WRITE_ON_DATA_DIR: fs.mkdtempSync(path.join(os.tmpdir(), 'write-on-sync-')) };
  running = await start(env, { log: { info: function () {}, error: function () {} } });
  browser = withoutTour(await chromium.launch({ executablePath: process.env.WRITE_ON_CHROMIUM || undefined }));
});

test.after(async function () {
  if (browser) await browser.close();
  if (running) await running.close();
});

async function device() {
  var context = await browser.newContext();
  var page = await context.newPage();
  var seen = { problems: [], elsewhere: [] };
  page.on('pageerror', function (err) { seen.problems.push(err.message); });
  page.on('console', function (msg) { if (msg.type() === 'error') seen.problems.push(msg.text()); });
  page.on('request', function (req) { if (!req.url().startsWith(origin) && !/^(data|blob|about):/.test(req.url())) seen.elsewhere.push(req.url()); });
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
      return { id: doc.id, title: doc.title, text: doc.blocks.map(function (b) { return b.variants[b.activeVariant || 0]; }).join('\n'), brief: doc.meta.brief || null };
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


/** Keep the reader's words on the shelf, from the idea tools' Words tab (its button shows only with the draft's checks on). */
async function keepWords(d, words) {
  await d.page.evaluate(function () {
    window.WriteOnApp.toggleLabDrawer(true);
    document.getElementById('labIdeasBtn').click();
    document.querySelector('[data-ideas-tab="words"]').click();
  });
  await d.page.evaluate(function (w) {
    document.getElementById('wordsText').value = w;
    document.getElementById('wordsForm').requestSubmit();
    document.getElementById('closeIdeasBtn').click();
    window.WriteOnApp.toggleLabDrawer(false);
  }, words);
}

/** Log a problem and keep a positioning card (#147 TS3), from the idea tools' two tabs. */
async function logProblemAndCard(d, problem, avoid) {
  await d.page.evaluate(function (args) {
    window.WriteOnApp.toggleLabDrawer(true);
    document.getElementById('labIdeasBtn').click();
    document.querySelector('[data-ideas-tab="problems"]').click();
    document.getElementById('problemsText').value = args[0];
    document.getElementById('problemsForm').requestSubmit();
    document.querySelector('[data-ideas-tab="positioning"]').click();
    document.getElementById('positioningAvoid').value = args[1];
    document.getElementById('positioningForm').requestSubmit();
    document.getElementById('closeIdeasBtn').click();
    window.WriteOnApp.toggleLabDrawer(false);
  }, [problem, avoid]);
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
  await openAt(laptop, runInvite(env, ['--admin'], function () {}).url);
  await laptop.page.fill('#accountName', 'Writer');
  await laptop.page.click('#accountRegisterBtn');
  await laptop.page.waitForSelector('[data-account-view="codes"]:not(.wo-hidden)');
  var codes = await laptop.page.$$eval('#accountCodesList li', function (items) { return items.map(function (li) { return li.textContent; }); });
  await laptop.page.click('#accountCodesDoneBtn');
  await laptop.page.click('#closeSettingsBtn');

  // Written on the laptop, with a brief.
  await laptop.page.evaluate(function () { window.WriteOnApp.createNewDraft(); });
  await laptop.page.keyboard.type('Notes from the laptop.');
  await laptop.page.evaluate(function () { window.WriteOnApp.getDoc().meta.brief = { audience: 'Editors' }; });
  await laptop.page.waitForTimeout(400);
  await keepWords(laptop, 'cold in the back bedroom');
  assert.equal(await syncNow(laptop), 'ok');

  // On the phone, signed in with a recovery code: the draft and its brief are there.
  var phone = await device();
  await openAt(phone, origin + '/');
  await openAccountFromSettings(phone.page);
  await phone.page.click('.wo-account-recover summary');
  await phone.page.fill('#accountRecoveryCode', codes[0]);
  await phone.page.click('#accountRecoverBtn');
  await phone.page.waitForSelector('[data-account-view="signedIn"]:not(.wo-hidden)');
  await phone.page.click('#closeSettingsBtn'); // back to the page from Settings, where the account is (U10, U11c)
  assert.equal(await syncNow(phone), 'ok');
  var onPhone = find(await drafts(phone), /Notes from the laptop\./);
  assert.equal(onPhone.length, 1, JSON.stringify(await drafts(phone)));
  assert.deepEqual(onPhone[0].brief, { audience: 'Editors' });

  // The shelves travel too (CM12): the laptop's kept words are on the phone, the phone's reach the laptop.
  assert.deepEqual(await shelf(phone, 'customerWords'), ['cold in the back bedroom']);
  await keepWords(phone, 'warm feet at last');
  assert.equal(await syncNow(phone), 'ok');
  assert.equal(await syncNow(laptop), 'ok');
  assert.deepEqual(await shelf(laptop, 'customerWords'), ['warm feet at last', 'cold in the back bedroom']);
  assert.equal(await laptop.page.evaluate(function () { return window.WriteOnApp.getState().settings.aiSendShelves; }), false, 'sending them to an AI provider stays off');

  // So do the problem log and positioning card (#147 TS3), through the real server's record.
  await logProblemAndCard(phone, 'overheating in the loft room', 'eco');
  assert.equal(await syncNow(phone), 'ok');
  assert.equal(await syncNow(laptop), 'ok');
  assert.deepEqual((await shelf(laptop, 'problemLog')).map(function (p) { return p.text; }), ['overheating in the loft room']);
  assert.deepEqual(await shelf(laptop, 'positioning'), [{ kind: 'avoid', text: 'eco' }]);

  // The phone's edit reaches the laptop, into the open draft.
  await phone.page.evaluate(function (id) { window.WriteOnApp.switchDraft(id); }, onPhone[0].id);
  await typeAtEnd(phone, ' And from the phone.');
  assert.equal(await syncNow(phone), 'ok');
  assert.equal(await syncNow(laptop), 'ok');
  await laptop.page.waitForFunction(function () { return /And from the phone\./.test(document.getElementById('editorContainer').textContent); });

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
  }
  assert.match(await laptop.page.textContent('#toastContainer'), /both kept/);

  // A reload keeps it all, from this device's own copy, and the next pass finds nothing to do.
  await openAt(laptop, origin + '/');
  assert.equal(await syncNow(laptop), 'ok');
  assert.equal(find(await drafts(laptop), /again\./).length, 2);

  // Deleted for good on the laptop, it goes from the server: the phone keeps its own copy, as a new draft.
  var gone = find(await drafts(laptop), /Laptop again\./)[0];
  await laptop.page.evaluate(function (id) {
    document.getElementById('draftsMenuBtn').click();
    var doc = window.WriteOnApp.getState().docs.filter(function (x) { return x.id === id; })[0];
    var title = window.WriteOnDraftShelf.title(doc.title);
    document.querySelector('[aria-label="Delete draft ' + title + '"]').click();
    // The × puts it in Recently deleted; Delete now there is gone for good (WH17).
    document.querySelector('#draftsShelves [data-shelf="deleted"]').click();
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
