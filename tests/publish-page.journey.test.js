'use strict';

// Publishing a drafti.ng page, in Chromium against the real server (issue #158, PP1;
// docs/adr/0023): a writer signs in, opens Publish › drafti.ng page, claims an @name and publishes;
// the page at its address, opened by a reader who isn't signed in, shows the draft in drafti.ng's
// typography with its side note in the margin (behind a toggle on a phone), follows the reader's
// dark setting and its own switch, and runs no script: not the writer's, not one slipped into the
// response. Unpublished, the address answers 410 at once. PP2 (docs/adr/0024): the draft's image is
// copied with it and loads under the page's sandbox from the same origin; a changed address and @name
// send readers on; "Hide from search engines" says noindex. PP3 (docs/adr/0025): the writer turns on the
// index of their pages; a reader finds it at /@name, light or dark, with no script, and its feed. PP5
// (docs/adr/0028): the writer chooses their pages' typeface; a reader's page and index load it from the
// same origin, under the sandbox, and are set in it.
var test = require('node:test');
var assert = require('node:assert/strict');
var hostedApp = require('./helpers/chromium.js').hostedApp;
var runInvite = require('../server/invite.js').run;

var app = hostedApp();

async function writer() {
  var context = await app.browser.newContext({ viewport: { width: 1200, height: 900 } });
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
  await page.goto(runInvite(app.env, [], function () {}).url);
  await page.waitForSelector('.wo-editable');
  await page.evaluate(function () { return window.WriteOnApp.getState().accountReady; });
  await page.fill('#accountName', 'Writer');
  await page.click('#accountRegisterBtn');
  await page.waitForSelector('[data-account-view="codes"]:not(.wo-hidden)');
  await page.click('#accountCodesDoneBtn');
  await page.keyboard.press('Escape');
  await page.evaluate(function () {
    window.WriteOnApp.createNewDraft();
    var doc = window.WriteOnApp.getDoc();
    doc.title = 'On walking';
    doc.blocks[0].type = 'h1';
    doc.blocks[0].variants[0] = 'On walking';
    doc.blocks[1].variants[0] = 'Steps taken slowly^[A side note in the margin.] add up.';
  });
  return { context: context, page: page, seen: seen };
}

/** A reader: not signed in, its own colour setting, a phone or a desk. */
async function reader(scheme, width) {
  var context = await app.browser.newContext({ colorScheme: scheme || 'light', viewport: { width: width || 1200, height: 900 } });
  var page = await context.newPage();
  var seen = { problems: [], requests: [] };
  page.on('pageerror', function (err) { seen.problems.push(err.message); });
  // The sandbox blocking Playwright's own helpers (clicks, evaluate) is the page doing its job, not a problem.
  page.on('console', function (msg) {
    if (msg.type() === 'error' && !/^Blocked script execution .* sandboxed/.test(msg.text())) seen.problems.push(msg.text());
  });
  page.on('request', function (req) { seen.requests.push(req.url()); });
  return { context: context, page: page, seen: seen };
}

function background(page) {
  return page.evaluate(function () { return getComputedStyle(document.body).backgroundColor; });
}

test('a writer publishes a draft; a reader sees it in drafti.ng\'s typography, notes in the margin, light or dark, with no script', async function () {
  var w = await writer();
  await w.page.click('#publishModalBtn');
  await w.page.evaluate(function () { return window.WriteOnApp.getState().pagesReady; });
  await w.page.click('#pubTabPage');
  await w.page.fill('#pageHandleInput', 'walker');
  await w.page.click('#pagePublishBtn');
  await w.page.waitForSelector('#pageAddressRow:not(.wo-hidden)');
  var address = await w.page.textContent('#pageAddressLink');
  assert.equal(address, app.origin + '/@walker/on-walking');
  assert.equal(await w.page.getAttribute('#pageAddressLink', 'href'), address);
  assert.deepEqual(w.seen.elsewhere, []);
  assert.deepEqual(w.seen.problems, []);

  var r = await reader('light');
  var res = await r.page.goto(address);
  assert.equal(res.status(), 200);
  assert.equal(await r.page.title(), 'On walking');
  assert.equal(await r.page.textContent('h1'), 'On walking');
  var note = await r.page.locator('.sidenote').boundingBox();
  var text = await r.page.locator('article > p').first().boundingBox();
  assert.ok(note && text && note.x > text.x + text.width - 1, 'the side note sits in the margin, right of the text');
  assert.equal(await r.page.textContent('.sidenote'), 'A side note in the margin.');
  assert.equal(await background(r.page), 'rgb(255, 255, 248)');
  await r.page.click('label[for="wo-theme-dark"]');
  assert.equal(await background(r.page), 'rgb(24, 25, 27)', 'the switch turns it dark without script');
  assert.deepEqual(r.seen.problems, []);
  assert.deepEqual(r.seen.requests, [address], 'one request: the page fetches nothing');
  await r.context.close();

  var dark = await reader('dark');
  await dark.page.goto(address);
  assert.equal(await background(dark.page), 'rgb(24, 25, 27)', 'it follows the reader\'s setting');
  await dark.page.click('label[for="wo-theme-light"]');
  assert.equal(await background(dark.page), 'rgb(255, 255, 248)');
  await dark.context.close();

  var phone = await reader('light', 390);
  await phone.page.goto(address);
  assert.equal(await phone.page.locator('.sidenote').isVisible(), false, 'on a phone the note waits behind its number');
  await phone.page.click('label.sidenote-number');
  assert.equal(await phone.page.locator('.sidenote').isVisible(), true);
  await phone.context.close();

  // HO-04: by keyboard on a phone (or a desk zoomed to 200 %), the note's number is a named control of at least 24 px that shows focus.
  var keys = await reader('light', 390);
  await keys.page.goto(address);
  var stops = [];
  for (var i = 0; i < 4 && stops[stops.length - 1] !== 'sn-1'; i += 1) {
    await keys.page.keyboard.press('Tab');
    stops.push(await keys.page.evaluate(function () { return document.activeElement.id; }));
  }
  assert.deepEqual(stops, ['wo-theme-system', 'sn-1'], 'Tab reaches the note after the colour switch');
  assert.equal(await keys.page.getByRole('checkbox', { name: 'Note 1', exact: true }).count(), 1, 'the toggle is a checkbox named Note 1');
  var target = await keys.page.locator('label.sidenote-number').boundingBox();
  assert.ok(target.width >= 24 && target.height >= 24, 'the number is a 24 px target: ' + JSON.stringify(target));
  assert.ok(target.x >= 0 && target.x + target.width <= 390, 'inside the window');
  assert.equal(await keys.page.evaluate(function () { return getComputedStyle(document.querySelector('label.sidenote-number')).outlineStyle; }), 'solid', 'focus shows on the number');
  assert.equal(await keys.page.locator('.sidenote').isVisible(), false);
  await keys.page.keyboard.press('Space');
  assert.equal(await keys.page.locator('.sidenote').isVisible(), true, 'Space opens the note');
  await keys.page.keyboard.press('Space');
  assert.equal(await keys.page.locator('.sidenote').isVisible(), false, 'and closes it');
  assert.deepEqual(keys.seen.problems, []);
  await keys.context.close();

  // On a desk the note is already in the margin, so its toggle is no tab stop.
  var desk = await reader('light');
  await desk.page.goto(address);
  await desk.page.keyboard.press('Tab');
  await desk.page.keyboard.press('Tab');
  assert.notEqual(await desk.page.evaluate(function () { return document.activeElement.id; }), 'sn-1');
  await desk.context.close();

  // A script slipped into the response itself still can't run: the page's own policy forbids it.
  var hostile = await reader('light');
  await hostile.page.route(address, async function (route) {
    var real = await route.fetch();
    var body = (await real.text()).replace('</article>', '<script>window.ran = 1;</script><img src="x" onerror="window.ran = 2"></article>');
    await route.fulfill({ response: real, body: body });
  });
  await hostile.page.goto(address);
  assert.equal(await hostile.page.evaluate(function () { return window.ran; }), undefined);
  await hostile.context.close();

  // A draft's first sync gives it the server's id. The page was published before that, under the id
  // the draft had then, and must still be this draft's page afterwards. (Left to chance, the sync
  // came before this click only on a busy machine, where Unpublish then answered "isn't published".)
  assert.equal(await w.page.evaluate(function () { return window.WriteOnApp.syncNow().then(function (run) { return run && run.status; }); }), 'ok');
  await w.page.click('#pageUnpublishBtn');
  await w.page.waitForSelector('#pageUnpublishBtn.wo-hidden', { state: 'attached' });
  var gone = await reader('light');
  assert.equal((await gone.page.goto(address)).status(), 410);
  await gone.context.close();

  // HO-01 (stream #259): a page outlives its draft, so its row in Your pages takes it down, here by keyboard.
  // (The same writer as above: a sixth registration in this file would meet the server's sign-in limit.)
  var again = w.page.getByRole('button', { name: 'Publish again: ' + address, exact: true });
  await again.focus();
  await w.page.keyboard.press('Enter');
  var take = w.page.getByRole('button', { name: 'Unpublish: On walking', exact: true });
  await take.waitFor();
  assert.equal(await take.textContent(), 'Unpublish', 'with its draft here, the row takes it down at once');
  assert.equal(await take.evaluate(function (btn) { return btn === document.activeElement; }), true, 'focus stays in the row');
  await w.page.keyboard.press('Escape');
  await w.page.evaluate(function () {
    document.getElementById('draftsMenuBtn').click();
    document.querySelector('[aria-label="Delete draft On walking"]').click();
    document.querySelector('#draftsLists [data-list="deleted"]').click();
    document.querySelector('[aria-label="Delete now On walking"]').click();
    return window.WriteOnApp.syncNow();
  });
  await w.page.keyboard.press('Escape');
  var still = await reader('light');
  assert.equal((await still.page.goto(address)).status(), 200, 'the page outlives its draft');
  await still.context.close();

  await w.page.click('#publishModalBtn');
  await w.page.evaluate(function () { return window.WriteOnApp.getState().pagesReady; });
  await w.page.click('#pubTabPage');
  assert.equal(await take.textContent(), 'Unpublish…', 'its draft gone, the row asks first');
  await take.focus();
  await w.page.keyboard.press('Enter');
  var group = w.page.getByRole('group', { name: 'Unpublish: On walking', exact: true });
  assert.match(await group.textContent(), /draft isn’t among the drafts on this device/);
  assert.equal(await w.page.evaluate(function () { return document.activeElement.textContent; }), 'Keep it published', 'focus on the safe answer');
  var box = await group.boundingBox();
  var panel = await w.page.locator('#pubPanelPage').boundingBox();
  assert.ok(box.x >= panel.x && box.x + box.width <= panel.x + panel.width, 'the question fits the dialog');
  await w.page.keyboard.press('Tab');
  assert.equal(await w.page.evaluate(function () { return document.activeElement.textContent; }), 'Take it down');
  await w.page.keyboard.press('Enter');
  await w.page.waitForFunction(function () { return /can’t be published again from here/.test(document.getElementById('pagePublishResult').textContent); });
  assert.equal(await w.page.evaluate(function () { return document.activeElement.textContent; }), address, 'focus stays in the row, on its address');
  assert.equal(await w.page.locator('#pageList button').count(), 0, 'taken down with no draft: nothing more to press');
  var result = await w.page.locator('#pagePublishResult').boundingBox();
  var dialog = await w.page.locator('#publishModal .wo-modal').first().boundingBox();
  assert.ok(result && dialog && result.y >= dialog.y && result.y + result.height <= dialog.y + dialog.height, 'the result is said in view');
  var down = await reader('light');
  assert.equal((await down.page.goto(address)).status(), 410, 'taken down from its row');
  await down.context.close();
  assert.deepEqual(w.seen.problems, []);
  await w.context.close();
});

test('security: what a writer sends is rebuilt, so the page they publish can\'t run script either', async function () {
  var w = await writer();
  await w.page.click('#publishModalBtn');
  await w.page.evaluate(function () { return window.WriteOnApp.getState().pagesReady; });
  var made = await w.page.evaluate(async function () {
    var headers = { 'Content-Type': 'application/json', 'X-Write-On': '1' };
    await fetch('/api/pages/handle', { method: 'PUT', headers: headers, body: JSON.stringify({ handle: 'sly' }) });
    var res = await fetch('/api/pages', { method: 'POST', headers: headers, body: JSON.stringify({
      draftId: 'd-sly', title: 'Hi', slug: 'hi',
      html: '<p onclick="window.ran=1">Hi</p><script>window.ran=2</script><img src=x onerror="window.ran=3"><a href="javascript:window.ran=4">x</a><svg onload="window.ran=5"></svg>'
    }) });
    return res.json();
  });
  var r = await reader('light');
  await r.page.goto(app.origin + made.page.path);
  await r.page.click('text=Hi');
  await r.page.click('a');
  assert.equal(await r.page.evaluate(function () { return window.ran; }), undefined);
  assert.deepEqual(r.seen.problems, []);
  await r.context.close();
  await w.context.close();
});

var PNG = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';

test('a page\'s image loads from the same app.origin under its sandbox; changed addresses send readers on; hidden says noindex', async function () {
  var w = await writer();
  await w.page.evaluate(function (png) {
    var doc = window.WriteOnApp.getDoc();
    doc.meta.images = { img_1: { id: 'img_1', dataUri: png } };
    doc.blocks[1].variants[0] = 'A dot ![A dot](wo-img://img_1) to see.';
  }, PNG);
  await w.page.click('#publishModalBtn');
  await w.page.evaluate(function () { return window.WriteOnApp.getState().pagesReady; });
  await w.page.click('#pubTabPage');
  await w.page.fill('#pageHandleInput', 'dotter');
  await w.page.click('#pagePublishBtn');
  await w.page.waitForSelector('#pageAddressRow:not(.wo-hidden)');
  var address = await w.page.textContent('#pageAddressLink');
  assert.match(await w.page.textContent('#pageList'), /On walking.*Published/);

  var r = await reader('light');
  var res = await r.page.goto(address);
  assert.equal(res.headers()['x-robots-tag'], undefined, 'listed by default');
  var img = r.page.locator('article img');
  await img.evaluate(function (el) { return el.complete || new Promise(function (ok) { el.onload = el.onerror = ok; }); });
  assert.equal(await img.evaluate(function (el) { return el.naturalWidth; }), 1, 'the image loaded');
  assert.equal(await img.getAttribute('alt'), 'A dot');
  var src = await img.getAttribute('src');
  assert.match(src, /^\/@\/images\/[0-9a-f]{64}\.png$/);
  assert.deepEqual(r.seen.requests, [address, app.origin + src], 'the page and its image, both from here');
  assert.deepEqual(r.seen.problems, []);
  await r.context.close();

  await w.page.click('#pageSlugDetails summary');
  await w.page.fill('#pageSlugInput', 'a-dot');
  await w.page.click('#pageSlugBtn');
  await w.page.waitForFunction(function () { return /a-dot$/.test(document.getElementById('pageAddressLink').textContent); });
  await w.page.click('#pageRenameDetails summary');
  await w.page.fill('#pageRenameInput', 'dots');
  await w.page.click('#pageRenameBtn');
  await w.page.waitForFunction(function () { return /@dots\//.test(document.getElementById('pageAddressLink').textContent); });
  await w.page.check('#pageHideCheck');
  await w.page.waitForFunction(function () { return /Hidden/.test(document.getElementById('pagePublishResult').textContent); });

  var moved = await reader('light');
  var arrived = await moved.page.goto(address);
  assert.equal(moved.page.url(), app.origin + '/@dots/a-dot', 'the old address leads to the new');
  assert.equal(arrived.request().redirectedFrom().url(), address);
  assert.equal(arrived.headers()['x-robots-tag'], 'noindex');
  assert.equal(await moved.page.getAttribute('meta[name="robots"]', 'content'), 'noindex');
  assert.equal(await moved.page.locator('article img').evaluate(function (el) { return el.naturalWidth; }), 1, 'its image at the same address');
  await moved.context.close();
  assert.deepEqual(w.seen.problems, []);
  assert.deepEqual(w.seen.elsewhere, []);
  await w.context.close();
});

test('the index of a writer\'s pages: off until turned on; then a reader finds their pieces at /@name, light or dark, with no script, and its feed', async function () {
  var w = await writer();
  await w.page.click('#publishModalBtn');
  await w.page.evaluate(function () { return window.WriteOnApp.getState().pagesReady; });
  await w.page.click('#pubTabPage');
  await w.page.fill('#pageHandleInput', 'indexer');
  await w.page.click('#pagePublishBtn');
  await w.page.waitForSelector('#pageIndexRow:not(.wo-hidden)');
  var off = await reader('light');
  assert.equal((await off.page.goto(app.origin + '/@indexer')).status(), 404, 'off until the writer turns it on');
  await off.context.close();

  await w.page.check('#pageIndexCheck');
  await w.page.waitForSelector('#pageIndexLinks:not(.wo-hidden)');
  var address = await w.page.textContent('#pageIndexLink');
  assert.equal(address, app.origin + '/@indexer');
  assert.deepEqual(w.seen.problems, []);

  var r = await reader('light');
  var res = await r.page.goto(address);
  assert.equal(res.status(), 200);
  assert.equal(await r.page.title(), '@indexer');
  assert.equal(await r.page.textContent('.wo-index-title'), 'On walking');
  assert.equal(await r.page.textContent('.wo-index li p'), 'Steps taken slowly add up.', 'the opening line, its note left out');
  assert.equal(await background(r.page), 'rgb(255, 255, 248)');
  await r.page.click('label[for="wo-theme-dark"]');
  assert.equal(await background(r.page), 'rgb(24, 25, 27)', 'the switch turns it dark without script');
  assert.deepEqual(r.seen.requests, [address], 'one request: the index fetches nothing');
  assert.deepEqual(r.seen.problems, []);
  await r.page.click('.wo-index-title');
  await r.page.waitForURL(app.origin + '/@indexer/on-walking');
  assert.equal(await r.page.getAttribute('.wo-page-head a', 'href'), '/@indexer', 'the page leads back to the index');
  await r.context.close();

  var dark = await reader('dark', 390);
  await dark.page.goto(address);
  assert.equal(await background(dark.page), 'rgb(24, 25, 27)', 'it follows the reader\'s setting');
  var item = await dark.page.locator('.wo-index li').first().boundingBox();
  assert.ok(item.width <= 390 * 0.9 + 1, 'it fits a phone');
  await dark.context.close();

  var feed = await reader('light');
  var rss = await feed.page.request.get(address + '/feed.xml');
  assert.equal(rss.headers()['content-type'], 'application/rss+xml; charset=utf-8');
  assert.match(await rss.text(), /<item>\n<title>On walking<\/title>\n<link>[^<]+\/@indexer\/on-walking<\/link>/);
  await feed.context.close();

  await w.page.uncheck('#pageIndexCheck');
  await w.page.waitForSelector('#pageIndexLinks.wo-hidden', { state: 'attached' });
  var after = await reader('light');
  assert.equal((await after.page.goto(address)).status(), 404, 'off again at once');
  await after.context.close();
  assert.deepEqual(w.seen.elsewhere, []);
  await w.context.close();
});

/** The faces the reader's page has loaded, and the family its text is set in. */
function facesOf(page) {
  return page.evaluate(async function () {
    await document.fonts.ready;
    var loaded = Array.from(document.fonts.values()).filter(function (f) { return f.status === 'loaded'; })
      .map(function (f) { return f.family.replace(/"/g, '') + ' ' + f.style + ' ' + f.weight; });
    return { loaded: loaded.sort(), body: getComputedStyle(document.body).fontFamily, article: getComputedStyle(document.querySelector('article, .wo-index')).fontFamily };
  });
}

test('the writer chooses their pages\' typeface; a reader\'s page and index load it from the same app.origin and are set in it', async function () {
  var w = await writer();
  await w.page.click('#publishModalBtn');
  await w.page.evaluate(function () { return window.WriteOnApp.getState().pagesReady; });
  await w.page.click('#pubTabPage');
  await w.page.fill('#pageHandleInput', 'typesetter');
  await w.page.click('#pagePublishBtn');
  await w.page.waitForSelector('#pageTypefaceRow:not(.wo-hidden)');
  await w.page.check('#pageIndexCheck');
  await w.page.waitForSelector('#pageIndexLinks:not(.wo-hidden)');
  var address = await w.page.textContent('#pageAddressLink');
  var preview = await w.page.locator('#pageTypefaceChoices .wo-typeface-sample').nth(1).evaluate(function (el) { return getComputedStyle(el).fontFamily; });
  assert.match(preview, /^"Alegreya Sans"/, 'each face previewed in itself');

  var before = await reader('light');
  await before.page.goto(address);
  assert.match((await facesOf(before.page)).body, /^Charter/, 'the reader\'s own serif by default');
  assert.deepEqual(before.seen.requests, [address], 'which fetches nothing');
  await before.context.close();

  await w.page.locator('#pageTypefaceChoices label', { hasText: 'Alegreya Sans' }).click();
  await w.page.waitForSelector('#pagePublishResult:has-text("Alegreya Sans")');
  var r = await reader('light');
  assert.equal((await r.page.goto(address)).status(), 200);
  var faces = await facesOf(r.page);
  assert.match(faces.body, /^"Alegreya Sans"/, 'no publishing again');
  assert.ok(faces.loaded.indexOf('Alegreya Sans normal 400') !== -1, faces.loaded.join(', '));
  var fetched = r.seen.requests.filter(function (u) { return u !== address; });
  assert.ok(fetched.length > 0 && fetched.every(function (u) { return u.startsWith(app.origin + '/@/fonts/alegreya-sans-'); }), fetched.join(', '));
  assert.deepEqual(r.seen.problems, [], 'no policy blocked it');
  await r.page.goto(app.origin + '/@typesetter');
  var index = await facesOf(r.page);
  assert.match(index.article, /^"Alegreya Sans"/, 'the index too');
  assert.deepEqual(r.seen.problems, []);
  await r.context.close();

  await w.page.locator('#pageTypefaceChoices label', { hasText: 'IBM Plex Mono' }).click();
  await w.page.waitForSelector('#pagePublishResult:has-text("IBM Plex Mono")');
  var mono = await reader('dark', 390);
  await mono.page.goto(address);
  var monoFaces = await facesOf(mono.page);
  assert.match(monoFaces.body, /^"IBM Plex Mono"/);
  assert.ok(monoFaces.loaded.indexOf('IBM Plex Mono normal 400') !== -1, monoFaces.loaded.join(', '));
  assert.deepEqual(mono.seen.problems, []);
  await mono.context.close();
  assert.deepEqual(w.seen.problems, []);
  assert.deepEqual(w.seen.elsewhere, []);
  await w.context.close();
});
