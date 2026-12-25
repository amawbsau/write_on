'use strict';

// H3 of stream #259 (the owner's choices of 23 December 2026, ADR 0054), in Chromium against the
// real server. One writer joins and keeps their recovery codes as a downloaded file and a printed
// sheet that shows nothing else (HE-05); names their pages, publishes a draft with a picture, and a
// reader's page carries the name and what a link preview needs, image included (HE-02, HE-03); the
// writer sees the draft as its page before publishing, in a frame that runs nothing, with nothing
// of the draft sent (HE-04); and after an edit the tab says the page is behind the draft (HE-01).
// jsdom and the stand-in server: december-h3.e2e.test.js.
var test = require('node:test');
var assert = require('node:assert/strict');
var fs = require('node:fs');
var hostedApp = require('./helpers/chromium.js').hostedApp;
var runInvite = require('../server/invite.js').run;

var app = hostedApp();
var PNG = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';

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

async function openPageTab(page) {
  await page.click('#publishModalBtn');
  await page.evaluate(function () { return window.WriteOnApp.getState().pagesReady; });
  await page.click('#pubTabPage');
}

function sent(page) {
  return page.evaluate(function () { return window.WriteOnApp.getState().pageSent; });
}

/**
 * Every text in the preview's frame, read through the browser's own tools: the frame can run nothing, so
 * nothing can be asked of it by script. A sandboxed frame has a process of its own, and its own session.
 */
async function frameTexts(w) {
  return inFrame(w, async function (cdp, root) {
    var texts = [];
    (function walk(node) {
      if (node.nodeType === 3 && node.nodeValue.trim()) texts.push(node.nodeValue.trim());
      (node.children || []).forEach(walk);
    })(root);
    return texts;
  });
}

/** The preview's <iframe> in the page's own DOM tree, as the browser's tools give it. */
function previewNode(root) {
  var found = null;
  (function walk(node) {
    if (node.nodeName === 'IFRAME' && (node.attributes || []).indexOf('pagePreviewFrame') !== -1) found = node;
    (node.children || []).forEach(walk);
  })(root);
  return found;
}

/**
 * Reads the frame's document with `read(cdp, root)`. A browser may keep a sandboxed frame in the page's process (its
 * document is then in the page's tree, under the <iframe>) or give it a process and a session of its own: either way
 * the document is read through the browser's tools, never by a script in the frame.
 */
async function inFrame(w, read) {
  // The browser makes the frame's page a moment after the frame is put in: wait for it, not for a time.
  await w.page.waitForFunction(function () { return document.getElementById('pagePreviewFrame') !== null; });
  var frame = null;
  for (var tries = 0; !frame && tries < 300; tries += 1) {
    frame = w.page.frames().filter(function (f) { return f.url() === 'about:srcdoc'; })[0] || null;
    if (!frame) await new Promise(function (resolve) { setTimeout(resolve, 50); });
  }
  assert.ok(frame, 'the frame holds a page');
  var inPage = previewNode((await w.cdp.send('DOM.getDocument', { depth: -1, pierce: true })).root);
  if (inPage && inPage.contentDocument) return read(w.cdp, inPage.contentDocument);
  var cdp = await w.context.newCDPSession(frame);
  var out = await read(cdp, (await cdp.send('DOM.getDocument', { depth: -1, pierce: true })).root);
  await cdp.detach();
  return out;
}

/**
 * Where the side note is beside its paragraph: { note, text }, each { x, right } from the browser's own boxes
 * (note null while it isn't shown). The same scale applies to both, so they compare whichever session read them.
 */
function noteAndText(w) {
  return inFrame(w, async function (cdp, root) {
    async function box(selector) {
      var found = await cdp.send('DOM.querySelector', { nodeId: root.nodeId, selector: selector });
      var model = await cdp.send('DOM.getBoxModel', { nodeId: found.nodeId }).catch(function () { return null; });
      return model ? { x: model.model.border[0], right: model.model.border[2] } : null;
    }
    return { note: await box('.sidenote'), text: await box('article > p') };
  });
}

test('a writer keeps their codes as a file and on paper, names their pages, previews a draft with nothing sent, publishes, and is told when the page falls behind', async function () {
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
  assert.equal(download.suggestedFilename(), 'write-on-recovery-codes-localhost-hazel-marsh.txt');
  var file = fs.readFileSync(await download.path(), 'utf8');
  assert.match(file, /^Write_On recovery codes\nFor Hazel Marsh at localhost:\d+\nMade \d+ [A-Z][a-z]{2} \d{4}\n\nEach code signs you in once/);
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
  assert.match(sheet, /Write_On recovery codes/);
  assert.match(sheet, /For Hazel Marsh at localhost/);
  assert.match(sheet, /Each code signs you in once if you lose your passkey/);
  codes.forEach(function (code) { assert.ok(sheet.indexOf(code) !== -1, code); });
  assert.equal(await page.locator('#accountCodesSheet ol li').count(), 10);
  await page.emulateMedia({ media: 'screen' });
  await page.evaluate(function () { window.dispatchEvent(new Event('afterprint')); });
  assert.equal(await page.locator('#accountCodesSheet').count(), 0, 'printed: the sheet is taken away');
  await page.click('#accountCodesDoneBtn');
  await page.keyboard.press('Escape');

  // A draft with a side note and a picture.
  await page.evaluate(function (png) {
    window.WriteOnApp.createNewDraft();
    var doc = window.WriteOnApp.getDoc();
    doc.title = 'On walking';
    doc.blocks[0].type = 'h1';
    doc.blocks[0].variants[0] = 'On walking';
    doc.blocks[1].variants[0] = 'Steps taken slowly^[A side note in the margin.] add up. ![A step](wo-img://img_1)';
    doc.meta.images = { img_1: { id: 'img_1', filename: 'step.png', dataUri: png } };
  }, PNG);

  // HE-04: a preview before anything is public, before an @name even.
  await openPageTab(page);
  assert.equal(await page.locator('#pagePreviewBtn').isVisible(), true);
  var buttons = await page.locator('.wo-publish-dock:visible button:visible').allTextContents();
  assert.deepEqual(buttons, ['Preview', 'Publish'], 'beside Publish');
  var before = w.seen.requests.length;
  await page.click('#pagePreviewBtn');
  await sent(page);
  await page.waitForSelector('#pagePreview:not(.wo-hidden)');
  var first = w.seen.requests.slice(before);
  assert.equal(first.length, 1, 'one request');
  assert.equal(first[0].method, 'GET');
  assert.match(first[0].path, /^\/api\/pages\/preview\?draftId=[A-Za-z0-9_-]+$/);
  assert.equal(first[0].body, null, 'which carries nothing of the draft');
  assert.equal(await page.getAttribute('#pagePreviewFrame', 'sandbox'), '');
  assert.equal(await page.evaluate(function () { return document.activeElement.id; }), 'pagePreviewHeading', 'focus goes to the preview');
  var box = await page.locator('#pagePreviewFrame').boundingBox();
  assert.ok(box.width > 500 && box.height > 300, 'the frame has room: ' + JSON.stringify(box));
  var shown = await frameTexts(w);
  assert.ok(shown.indexOf('On walking') !== -1, 'the title: ' + shown.join(' | '));
  assert.ok(shown.indexOf('A side note in the margin.') !== -1, 'the side note');
  assert.ok(shown.indexOf('Published with Write_On.') !== -1, 'the page\'s own foot');
  assert.ok(shown.some(function (t) { return /^\d+ [A-Z][a-z]+ \d{4}$/.test(t); }), 'before an @name the byline is the date');
  var desk = await noteAndText(w);
  assert.ok(desk.note && desk.note.x > desk.text.right - 1, 'as on a desk, the side note sits in the margin: ' + JSON.stringify(desk));
  await page.click('#pagePreviewPhoneBtn');
  assert.equal((await noteAndText(w)).note, null, 'as on a phone, it waits behind its number');
  assert.ok((await page.locator('#pagePreviewFrame').boundingBox()).width <= 390);
  await page.click('#pagePreviewDeskBtn');
  assert.equal(await page.locator('#pubPanelPage .wo-settings-group:visible').count(), 0, 'the settings step aside');
  assert.equal(await page.locator('#pagePublishBtn').isVisible(), true, 'Publish stays in reach');
  await page.click('#pagePreviewCloseBtn');
  assert.equal(await page.evaluate(function () { return document.activeElement.id; }), 'pagePreviewBtn', 'and focus comes back');
  assert.equal(await page.locator('#pagePreview').isVisible(), false);

  // Publish, then HE-02: a name on the pages, beside the typeface.
  await page.fill('#pageHandleInput', 'hazel');
  await page.click('#pagePublishBtn');
  await page.waitForSelector('#pageAddressRow:not(.wo-hidden)');
  var address = await page.textContent('#pageAddressLink');
  assert.equal(address, app.origin + '/@hazel/on-walking');
  assert.match(await page.textContent('#pageStatusLine'), /It changes only when you publish again\.$/);
  await page.fill('#pageNameInput', 'Hazel Marsh');
  await page.press('#pageNameInput', 'Enter');
  await sent(page);
  assert.equal(await page.textContent('#pagePublishResult'), 'Your pages now carry the name Hazel Marsh.');
  var nameBox = await page.locator('#pageNameRow').boundingBox();
  var faceBox = await page.locator('#pageTypefaceRow').boundingBox();
  assert.ok(nameBox.y < faceBox.y && faceBox.y - (nameBox.y + nameBox.height) < 120, 'the name sits just above the typeface');
  await page.click('#pageIndexCheck');
  await sent(page);
  await page.click('#pageTypefaceChoices input[value="alegreya-sans"]');
  await sent(page);

  // The preview again: the name and the chosen typeface.
  await page.click('#pagePreviewBtn');
  await sent(page);
  await page.waitForSelector('#pagePreview:not(.wo-hidden)');
  var named = await frameTexts(w);
  assert.ok(named.indexOf('Hazel Marsh') !== -1, 'the byline is the name: ' + named.slice(0, 6).join(' | '));
  assert.match(await page.getAttribute('#pagePreviewFrame', 'srcdoc'), /font-family:"Alegreya Sans"/);
  // Whether the browser has asked for the face's files yet depends on when it paints the frame, so that isn't
  // waited for: a refusal by the app's policy would be a console error, which the end of this journey holds to none.
  assert.equal((await w.context.request.get(app.origin + '/@/fonts/alegreya-sans-400.woff2')).status(), 200, 'the face the frame names is served here');
  await page.click('#pagePreviewCloseBtn');

  // HE-02 and HE-03: what a reader, and a service making a link preview, are given.
  var read = await w.context.request.get(address);
  assert.equal(read.status(), 200);
  var html = await read.text();
  assert.match(html, /<a href="\/@hazel">Hazel Marsh<\/a> · \d+ [A-Z][a-z]+ \d{4}/);
  assert.match(html, /<meta name="author" content="Hazel Marsh" \/>/);
  assert.match(html, /<meta name="description" content="Steps taken slowly add up\." \/>/);
  assert.match(html, new RegExp('<link rel="canonical" href="' + address + '" />'));
  assert.match(html, new RegExp('<meta property="og:url" content="' + address + '" />'));
  assert.match(html, /<meta property="og:title" content="On walking" \/>/);
  assert.match(html, /<meta property="og:type" content="article" \/>/);
  assert.match(html, /<meta name="twitter:card" content="summary_large_image" \/>/);
  assert.match(html, /<link rel="alternate" type="application\/rss\+xml" title="Hazel Marsh" href="\/@hazel\/feed\.xml" \/>/);
  var image = /<meta property="og:image" content="([^"]+)" \/>/.exec(html)[1];
  var picture = await w.context.request.get(image);
  assert.equal(picture.status(), 200);
  assert.equal(picture.headers()['content-type'], 'image/png');
  var index = await (await w.context.request.get(app.origin + '/@hazel')).text();
  assert.match(index, /<h1>Hazel Marsh<\/h1>/);
  assert.match(await (await w.context.request.get(app.origin + '/@hazel/feed.xml')).text(), /<title>Hazel Marsh<\/title>/);

  // A reader's browser shows the page as before, with no script and one request.
  var reader = await app.browser.newContext({ viewport: { width: 1200, height: 900 } });
  var readerPage = await reader.newPage();
  var requests = [];
  readerPage.on('request', function (req) { requests.push(req.url()); });
  await readerPage.goto(address);
  assert.equal(await readerPage.textContent('.wo-page-head a'), 'Hazel Marsh');
  assert.equal(requests.filter(function (url) { return !/\/@\/(fonts|images)\//.test(url); }).length, 1, 'the metadata asks for nothing');
  await reader.close();

  // HE-01: the draft moves on; the tab says the page is behind, until it is published again.
  await page.click('#closePublishModalBtn');
  await page.evaluate(function () {
    window.WriteOnApp.getDoc().blocks[1].variants[0] = 'Steps taken slowly add up, in the end.';
  });
  await openPageTab(page);
  assert.match(await page.textContent('#pageStatusLine'), /^Published \d+ [A-Z][a-z]+ \d{4}\. The draft has changed since: Publish again to update the page\.$/);
  await page.click('#pagePublishBtn');
  await sent(page);
  assert.match(await page.textContent('#pageStatusLine'), /It changes only when you publish again\.$/);

  assert.deepEqual(w.seen.elsewhere, []);
  assert.deepEqual(w.seen.problems, []);
  await w.context.close();
});
