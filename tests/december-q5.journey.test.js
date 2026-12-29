'use strict';

// Q5 of stream #259 (the owner's answers of 25 December 2026), in Chromium against the real server.
// One writer joins and publishes a page, then moves it: its old address sends readers on. A second
// draft asks for that old address: the tab asks first, "Use it here" publishes there, and a reader
// following the old link now gets the new page while the page that moved stays where it moved to
// (OQ-13 B, ADR 0061 as amended). Then a third draft is previewed in the writer's chosen typeface
// with nothing sent at all: the browser makes no request of any kind and the server's own request
// log stays empty (OQ-14 B, ADR 0054 as amended), and the frame is set in the app's own copy of the
// face. jsdom and the stand-in server: december-q5.e2e.test.js.
var test = require('node:test');
var assert = require('node:assert/strict');
var path = require('node:path');
var hostedApp = require('./helpers/chromium.js').hostedApp;
var previewFrame = require('./helpers/preview-frame.js');
var runInvite = require('../server/invite.js').run;

// Every request the server answers, as its own log has it.
var served = [];
var app = hostedApp({ start: { log: { info: function (msg, fields) { if (msg === 'request') served.push(fields.method + ' ' + fields.path); }, error: function () {} } } });
var SHOTS = process.env.WRITE_ON_SHOTS || '';

function shot(target, name) {
  return SHOTS ? target.screenshot({ path: path.join(SHOTS, name) }) : target.screenshot();
}

/** The one writer of this file (its server limits sign-ins): joined by an invitation with a passkey, their codes put away. */
async function join() {
  var context = await app.browser.newContext({ viewport: { width: 1200, height: 900 } });
  var page = await context.newPage();
  var seen = { problems: [], requests: [] };
  page.on('pageerror', function (err) { seen.problems.push(err.message); });
  page.on('console', function (msg) { if (msg.type() === 'error') seen.problems.push(msg.text()); });
  // Every request of the page and of its frames, but for what is already in the document (data:, blob:, about:).
  page.on('request', function (req) {
    if (!/^(data|blob|about):/.test(req.url())) seen.requests.push({ method: req.method(), url: req.url(), body: req.postData() });
  });
  var cdp = await context.newCDPSession(page);
  await cdp.send('WebAuthn.enable');
  await cdp.send('WebAuthn.addVirtualAuthenticator', {
    options: { protocol: 'ctap2', transport: 'internal', hasResidentKey: true, hasUserVerification: true, isUserVerified: true, automaticPresenceSimulation: true }
  });
  await page.goto(runInvite(app.env, [], function () {}).url);
  await page.waitForSelector('.wo-editable');
  await page.evaluate(function () { return window.WriteOnApp.getState().accountReady; });
  await page.fill('#accountName', 'Hazel Marsh');
  await page.click('#accountRegisterBtn');
  await page.waitForSelector('[data-account-view="codes"]:not(.wo-hidden)');
  await page.click('#accountCodesDoneBtn');
  await page.keyboard.press('Escape');
  return { context: context, page: page, seen: seen, cdp: cdp };
}

function sent(page) {
  return page.evaluate(function () { return window.WriteOnApp.getState().pageSent; });
}

/** A new draft, written a moment ago, with Publish open on the drafti.ng page tab once the list of pages has come. */
async function draftAtPageTab(page, title, text) {
  await page.evaluate(function (o) {
    window.WriteOnApp.createNewDraft();
    var doc = window.WriteOnApp.getDoc();
    doc.title = o.title;
    doc.blocks[0].type = 'h1';
    doc.blocks[0].variants[0] = o.title;
    doc.blocks[1].variants[0] = o.text;
  }, { title: title, text: text });
  await page.click('#publishModalBtn');
  await page.evaluate(function () { return window.WriteOnApp.getState().pagesReady; });
  await page.click('#pubTabPage');
}

async function closePublish(page) {
  await page.click('#closePublishModalBtn');
}

/** What a reader gets at an address, redirects not followed: { status, location, text }. */
async function read(w, address) {
  var res = await w.context.request.get(address, { maxRedirects: 0 });
  return { status: res.status(), location: res.headers().location || '', text: await res.text() };
}

/** The typefaces the browser really set the frame's first paragraph in: the families of the fonts it used. */
function facesUsed(w) {
  return previewFrame.inFrame(w, async function (cdp, root) {
    await cdp.send('DOM.enable');
    await cdp.send('CSS.enable');
    var p = await cdp.send('DOM.querySelector', { nodeId: root.nodeId, selector: 'article > p' });
    var used = await cdp.send('CSS.getPlatformFontsForNode', { nodeId: p.nodeId });
    return used.fonts.map(function (f) { return f.familyName + (f.isCustomFont ? ' (in the document)' : ' (the device\'s)'); });
  });
}

test('a writer publishes a new page at one of their own old addresses after being asked, and previews a draft with nothing sent at all', async function () {
  var w = await join();
  var page = w.page;

  // A page, published and then moved: its old address sends readers on.
  await draftAtPageTab(page, 'On damp', 'The wall is wet at its foot.');
  await page.fill('#pageHandleInput', 'hazel');
  await page.click('#pagePublishBtn');
  await page.waitForSelector('#pageAddressRow:not(.wo-hidden)');
  assert.equal(await page.textContent('#pageAddressLink'), app.origin + '/@hazel/on-damp');
  await page.click('#pageSlugDetails summary');
  await page.fill('#pageSlugInput', 'damp-walls');
  await page.click('#pageSlugBtn');
  await sent(page);
  assert.equal(await page.textContent('#pageAddressLink'), app.origin + '/@hazel/damp-walls');
  assert.deepEqual([(await read(w, app.origin + '/@hazel/on-damp')).status, (await read(w, app.origin + '/@hazel/on-damp')).location], [301, '/@hazel/damp-walls']);
  await closePublish(page);

  // OQ-13: a second draft whose title gives that old address. It is not offered; typed, it is asked about.
  await draftAtPageTab(page, 'On damp', 'A second piece, a year on.');
  assert.equal(await page.inputValue('#pageNewSlugInput'), 'on-damp-2', 'the address offered is never an old one');
  await page.fill('#pageNewSlugInput', 'on-damp');
  assert.equal(await page.locator('#pageNewSlugProblem').isVisible(), false);
  assert.equal(await page.locator('#pageOldAddressAsk').isVisible(), false);
  var before = w.seen.requests.length;
  await page.click('#pagePublishBtn');
  await sent(page);
  assert.equal(await page.locator('#pageOldAddressAsk').isVisible(), true);
  assert.equal(await page.textContent('#pageOldAddressQuestion'),
    'This address used to point at another page of yours. Use it here? Readers who follow the old link will then get this page; the other page keeps the address it has now.');
  assert.deepEqual(w.seen.requests.slice(before), [], 'nothing is sent before the answer');
  assert.equal(await page.evaluate(function () { return document.activeElement.id; }), 'pageOldAddressNoBtn', 'focus on the answer that changes nothing');
  var ask = await page.locator('#pageOldAddressAsk').boundingBox();
  var field = await page.locator('#pageNewAddressRow').boundingBox();
  var status = await page.locator('#pageStatusLine').boundingBox();
  assert.ok(field.y < ask.y && ask.y < status.y, 'the question sits under the address it is about');
  var answers = await page.locator('#pageOldAddressAsk button').evaluateAll(function (buttons) {
    return buttons.map(function (b) { var r = b.getBoundingClientRect(); return { text: b.textContent, w: r.width, h: r.height }; });
  });
  assert.deepEqual(answers.map(function (a) { return a.text; }), ['Choose another address', 'Use it here'], 'the safe answer first');
  answers.forEach(function (a) { assert.ok(a.w >= 24 && a.h >= 24, 'a target of 24 px or more: ' + JSON.stringify(a)); });
  await shot(page.locator('#publishModal .wo-modal-card, #publishModal').first(), 'q5-old-address-ask.png');

  // "Choose another address": nothing sent, the field back in hand. Then asked again, and "Use it here".
  await page.keyboard.press('Enter');
  assert.equal(await page.locator('#pageOldAddressAsk').isVisible(), false);
  assert.equal(await page.evaluate(function () { return document.activeElement.id; }), 'pageNewSlugInput');
  assert.deepEqual(w.seen.requests.slice(before), []);
  await page.click('#pagePublishBtn');
  await sent(page);
  await page.click('#pageOldAddressYesBtn');
  await page.waitForSelector('#pageAddressRow:not(.wo-hidden)');
  assert.equal(await page.textContent('#pageAddressLink'), app.origin + '/@hazel/on-damp');
  var publishes = w.seen.requests.slice(before).filter(function (r) { return r.method === 'POST' && r.url === app.origin + '/api/pages'; });
  assert.equal(publishes.length, 1);
  assert.equal(JSON.parse(publishes[0].body).takeOldSlug, true, 'the publish says the old address is known to be the writer\'s own');
  var old = await read(w, app.origin + '/@hazel/on-damp');
  assert.equal(old.status, 200, 'a reader following the old link gets the new page');
  assert.match(old.text, /A second piece, a year on\./);
  var movedPage = await read(w, app.origin + '/@hazel/damp-walls');
  assert.equal(movedPage.status, 200, 'the page that moved keeps the address it has');
  assert.match(movedPage.text, /The wall is wet at its foot\./);
  await page.click('#pageTypefaceChoices input[value="alegreya-sans"]');
  await sent(page);
  await closePublish(page);

  // OQ-14: a third draft, previewed before it is public. Nothing is sent: not by the page, not by its frame.
  await draftAtPageTab(page, 'Lime plaster', 'It breathes^[A side note in the margin.], where cement does not.');
  await page.waitForLoadState('networkidle');
  var asked = w.seen.requests.length;
  var answered = served.length;
  await page.click('#pagePreviewBtn');
  await sent(page);
  await page.waitForSelector('#pagePreview:not(.wo-hidden)');
  var texts = await previewFrame.frameTexts(w);
  assert.ok(texts.indexOf('Lime plaster') !== -1 && texts.indexOf('A side note in the margin.') !== -1, 'the draft as its page: ' + texts.join(' | '));
  assert.ok(texts.some(function (t) { return /^@hazel · \d+ [A-Z][a-z]+ \d{4}$/.test(t); }) && texts.indexOf('Published with drafti.ng.') !== -1, 'in the pages\' own shell, headed as the writer\'s pages are');
  // A picture of the frame makes the browser paint it, which is when it would fetch a typeface.
  await shot(page.locator('#pagePreviewFrame'), 'q5-preview-alegreya.png');
  assert.deepEqual(await facesUsed(w), ['Alegreya Sans (in the document)'], 'set in the chosen typeface, from the app\'s own copy of it');
  assert.equal(await page.locator('#pagePreviewFaceNote').isVisible(), false);
  var srcdoc = await page.getAttribute('#pagePreviewFrame', 'srcdoc');
  assert.doesNotMatch(srcdoc, /\/@\/fonts\/|<script/i);
  await page.click('#pagePreviewPhoneBtn');
  await shot(page.locator('#pagePreviewFrame'), 'q5-preview-phone.png');
  await page.click('#pagePreviewCloseBtn');
  assert.deepEqual(w.seen.requests.slice(asked), [], 'the browser\'s network: no request for the preview, of any kind');
  assert.deepEqual(served.slice(answered), [], 'the server\'s request log: nothing asked of it');
  assert.equal((await w.context.request.get(app.origin + '/api/pages/preview?draftId=x')).status(), 404, 'there is no route to ask');

  assert.deepEqual(w.seen.problems, [], 'no error in the console');
  await w.context.close();
});
