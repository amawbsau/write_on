'use strict';

// H5 of stream #259 (the owner's choices of 24 December 2026, ADR 0061), in Chromium against the
// real server. One writer joins, writes a draft and opens Publish at once: the tab says where the
// page will be as the @name is typed, the last part is changed, a bad one is said under its field,
// and the page goes out where the tab said (HO-13), the draft having been synced first. The
// panel's links are one colour (HO-17). Opened again, Publish is on the drafti.ng page (HO-12). A
// second device, signed in as the same writer, finds the page and publishes it again: one page.
// And a reader who mistypes the address, or follows it once the page is taken down, gets a small
// page of the pages' own, with a way on while the index is on (HO-14). jsdom and the stand-in
// server: december-h5.e2e.test.js.
var test = require('node:test');
var assert = require('node:assert/strict');
var hostedApp = require('./helpers/chromium.js').hostedApp;
var runInvite = require('../server/invite.js').run;

var app = hostedApp();

function watch(page) {
  var seen = { problems: [], elsewhere: [], requests: [] };
  page.on('pageerror', function (err) { seen.problems.push(err.message); });
  page.on('console', function (msg) { if (msg.type() === 'error') seen.problems.push(msg.text()); });
  page.on('request', function (req) {
    if (!req.url().startsWith(app.origin) && !/^(data|blob|about):/.test(req.url())) seen.elsewhere.push(req.url());
    if (req.url().startsWith(app.origin + '/api/')) seen.requests.push({ method: req.method(), path: req.url().slice(app.origin.length), body: req.postData() });
  });
  return seen;
}

/** The one writer of this file (its server limits sign-ins): joined by an invitation with a passkey, their codes put away. */
async function join() {
  var context = await app.browser.newContext({ viewport: { width: 1200, height: 900 } });
  var page = await context.newPage();
  var seen = watch(page);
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
  return { context: context, page: page, seen: seen };
}

function sent(page) {
  return page.evaluate(function () { return window.WriteOnApp.getState().pageSent; });
}

function listed(page) {
  return page.evaluate(function () { return window.WriteOnApp.getState().pagesReady; });
}

function shownTab(page) {
  return page.evaluate(function () {
    return ['File', 'Blog', 'Linkedin', 'Page'].filter(function (name) { return !document.getElementById('pubPanel' + name).classList.contains('wo-hidden'); }).join('+');
  });
}

function colourOf(page, selector) {
  return page.evaluate(function (sel) { return getComputedStyle(document.querySelector(sel)).color; }, selector);
}

/** What a reader's browser makes of an address: its status, what the small page says, and whether anything went wrong showing it. */
async function read(address, width) {
  var context = await app.browser.newContext({ viewport: { width: width || 1100, height: 800 } });
  var page = await context.newPage();
  var refused = [];
  var requests = [];
  page.on('console', function (msg) { if (/Content Security Policy|Refused/.test(msg.text())) refused.push(msg.text()); });
  page.on('request', function (req) { requests.push(req.url()); });
  var response = await page.goto(address);
  var shown = await page.evaluate(function () {
    var h1 = document.querySelector('h1');
    var link = document.querySelector('main a');
    return {
      title: document.title, lang: document.documentElement.lang, h1: h1 ? h1.textContent : null,
      text: document.querySelector('main') ? document.querySelector('main').innerText : document.body.innerText,
      link: link ? { text: link.textContent, href: link.href } : null,
      font: getComputedStyle(document.body).fontFamily, size: getComputedStyle(document.body).fontSize,
      scripts: document.scripts.length, overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
      themes: document.querySelectorAll('.wo-theme input').length
    };
  });
  return { context: context, page: page, status: response.status(), headers: response.headers(), shown: shown, refused: refused, requests: requests };
}

test('a writer sees and changes a new page\'s address before publishing; Publish opens on the page afterwards; a second device publishes no second page; a reader with no page to read is told so', async function () {
  var w = await join();
  var page = w.page;

  // A draft written a moment ago, and Publish at once.
  var local = await page.evaluate(function () {
    window.WriteOnApp.createNewDraft();
    var doc = window.WriteOnApp.getDoc();
    doc.title = 'What a damp wall is telling you';
    doc.blocks[0].type = 'h1';
    doc.blocks[0].variants[0] = 'What a damp wall is telling you';
    doc.blocks[1].variants[0] = 'It is wet at its foot.';
    return doc.id;
  });
  await page.click('#publishModalBtn');
  await listed(page);
  assert.equal(await shownTab(page), 'File', 'HO-12: no @name and no page yet, so the first tab (FW-13)');
  assert.match(await page.getAttribute('#publishModalBtn', 'title'), /^Publish to your blog, LinkedIn or a drafti.ng page/);
  await page.click('#pubTabPage');

  // HO-13: where the page will be, before anything is public.
  assert.equal(await page.locator('#pageNewAddressRow').isVisible(), true);
  assert.equal(await page.textContent('#pageNewAddressPrefix'), app.origin + '/@yourname/');
  assert.equal(await page.inputValue('#pageNewSlugInput'), 'what-a-damp-wall-is-telling-you');
  await page.fill('#pageHandleInput', 'hazel');
  assert.equal(await page.textContent('#pageNewAddressPrefix'), app.origin + '/@hazel/');
  var handleBox = await page.locator('#pageHandleRow').boundingBox();
  var addressBox = await page.locator('#pageNewAddressRow').boundingBox();
  var statusBox = await page.locator('#pageStatusLine').boundingBox();
  assert.ok(handleBox.y < addressBox.y && addressBox.y < statusBox.y, 'under the @name, above the line that says it is not yet published');
  var field = await page.locator('#pageNewSlugInput').boundingBox();
  assert.ok(field.width >= 180 && field.height >= 24, 'a field wide enough to read and change: ' + JSON.stringify(field));
  assert.equal(await page.evaluate(function () { return document.querySelector('label[for="pageNewSlugInput"]').textContent; }), 'Will be published at');

  await page.fill('#pageNewSlugInput', 'damp walls');
  assert.equal(await page.locator('#pageNewSlugProblem').isVisible(), true);
  assert.match(await page.textContent('#pageNewSlugProblem'), /^An address is up to 80 letters/);
  var before = w.seen.requests.length;
  await page.click('#pagePublishBtn');
  await sent(page);
  assert.deepEqual(w.seen.requests.slice(before).filter(function (r) { return /^\/api\/pages/.test(r.path); }), [], 'nothing of it is sent, the @name included');
  assert.equal(await page.evaluate(function () { return document.activeElement.id; }), 'pageNewSlugInput');

  await page.fill('#pageNewSlugInput', 'damp-walls');
  assert.equal(await page.locator('#pageNewSlugProblem').isVisible(), false);
  await page.click('#pagePublishBtn');
  await sent(page);
  await page.waitForSelector('#pageAddressRow:not(.wo-hidden)');
  var address = await page.textContent('#pageAddressLink');
  assert.equal(address, app.origin + '/@hazel/damp-walls', 'where the tab said it would be');
  assert.equal(await page.locator('#pageNewAddressRow').isVisible(), false);
  assert.equal((await w.context.request.get(address)).status(), 200);

  // The draft went to the account first, so its page is kept under the id every device knows it by.
  var posts = w.seen.requests.filter(function (r) { return r.method === 'POST' && (r.path === '/api/drafts' || r.path === '/api/pages'); }).map(function (r) { return r.path; });
  assert.ok(posts.indexOf('/api/drafts') !== -1 && posts.indexOf('/api/drafts') < posts.indexOf('/api/pages'), 'synced, then published: ' + posts.join(' '));
  var published = JSON.parse(w.seen.requests.filter(function (r) { return r.method === 'POST' && r.path === '/api/pages'; })[0].body);
  assert.equal(published.slug, 'damp-walls');
  assert.notEqual(published.draftId, local);
  var drafts = (await (await w.context.request.get(app.origin + '/api/drafts')).json()).drafts;
  assert.ok(drafts.some(function (d) { return d.id === published.draftId; }), 'the id the account has the draft under');

  // A second draft can't take that address: said under the field, nothing published.
  await page.click('#closePublishModalBtn');
  await page.evaluate(function () {
    window.WriteOnApp.createNewDraft();
    window.WriteOnApp.getDoc().title = 'Damp walls';
    window.WriteOnApp.getDoc().blocks[1].variants[0] = 'Another piece.';
  });
  await page.click('#publishModalBtn');
  await listed(page);
  assert.equal(await shownTab(page), 'Page', 'HO-12: an @name and no blog connected');
  assert.equal(await page.inputValue('#pageNewSlugInput'), 'damp-walls-2', 'the address offered is a free one');
  await page.fill('#pageNewSlugInput', 'damp-walls');
  await page.click('#pagePublishBtn');
  await sent(page);
  assert.equal(await page.textContent('#pageNewSlugProblem'), 'One of your pages has that address, or had it before. Try another.');
  assert.equal(await page.locator('#pageNewSlugProblem').isVisible(), true);
  assert.equal(await page.evaluate(function () { return document.activeElement.id; }), 'pageNewSlugInput');
  assert.equal((await (await w.context.request.get(app.origin + '/api/pages')).json()).pages.length, 1);
  await page.click('#closePublishModalBtn');

  // HO-12: back on the published draft, Publish opens on its page at once.
  await page.evaluate(function (id) { window.WriteOnApp.switchDraft(id); }, local);
  await page.click('#publishModalBtn');
  assert.equal(await shownTab(page), 'Page');
  await listed(page);
  assert.equal(await shownTab(page), 'Page');
  assert.match(await page.textContent('#pageStatusLine'), /^Published /);

  // HO-17: the page's address, the index, its feed and the list's addresses are one colour, the accent.
  await page.click('#pageIndexCheck');
  await sent(page);
  await page.waitForSelector('#pageIndexLinks:not(.wo-hidden)');
  var accent = await page.evaluate(function () {
    var probe = document.createElement('span');
    probe.style.color = 'var(--wo-accent)';
    document.getElementById('pubPanelPage').appendChild(probe);
    var colour = getComputedStyle(probe).color;
    probe.remove();
    return colour;
  });
  var links = ['#pageAddressLink', '#pageIndexLink', '#pageFeedLink', '#pageList a'];
  for (var i = 0; i < links.length; i += 1) assert.equal(await colourOf(page, links[i]), accent, links[i]);

  // A second device, signed in as the same writer: the draft comes, its page is known, and publishing again makes no second page.
  var state = await w.context.storageState();
  var second = await app.browser.newContext({ viewport: { width: 1200, height: 900 }, storageState: { cookies: state.cookies, origins: [] } });
  var other = await second.newPage();
  var otherSeen = watch(other);
  await other.goto(app.origin);
  await other.waitForSelector('.wo-editable');
  await other.evaluate(function () { return window.WriteOnApp.getState().accountReady.then(function () { return window.WriteOnApp.syncNow(); }); });
  var arrived = await other.evaluate(function () {
    var doc = window.WriteOnApp.getState().docs.filter(function (d) { return d.title === 'What a damp wall is telling you'; })[0];
    if (doc) window.WriteOnApp.switchDraft(doc.id);
    return doc ? doc.id : null;
  });
  assert.ok(arrived, 'the draft came to the second device');
  await other.click('#publishModalBtn');
  await listed(other);
  assert.equal(await shownTab(other), 'Page', 'HO-12: this draft has a page');
  assert.match(await other.textContent('#pageStatusLine'), /^Published /);
  assert.equal(await other.textContent('#pagePublishBtn'), 'Publish again');
  assert.equal(await other.textContent('#pageAddressLink'), address);
  await other.click('#pagePublishBtn');
  await sent(other);
  assert.equal(await other.textContent('#pagePublishResult'), 'Published again, at the same address.');
  var mine = (await (await w.context.request.get(app.origin + '/api/pages')).json()).pages;
  assert.deepEqual(mine.map(function (p) { return p.path; }), ['/@hazel/damp-walls'], 'one page');

  // HO-14: a mistyped address, while the index is on.
  var real = await read(address);
  var none = await read(app.origin + '/@hazel/damp-wall');
  assert.equal(none.status, 404);
  assert.deepEqual([none.shown.title, none.shown.lang, none.shown.h1], ['Page not found', 'en', 'Page not found']);
  assert.match(none.shown.text, /There’s no page at this address\./);
  assert.deepEqual(none.shown.link, { text: 'More from @hazel', href: app.origin + '/@hazel' });
  assert.deepEqual([none.shown.font, none.shown.size], [real.shown.font, real.shown.size], 'in the pages\' own typography');
  assert.equal(none.shown.themes, 3, 'with the pages\' own switch of colours');
  assert.equal(none.shown.scripts, 0);
  assert.match(none.headers['content-security-policy'], /^default-src 'none'; .*; sandbox$/);
  assert.equal(none.headers['content-security-policy'], real.headers['content-security-policy'], 'under the pages\' own policy');
  assert.deepEqual(none.refused, [], 'which refuses nothing the small page needs');
  assert.equal(none.requests.length, 1, 'one request');
  await none.page.click('main a');
  await none.page.waitForURL(app.origin + '/@hazel');
  assert.equal(await none.page.textContent('h1'), '@hazel', 'the way on leads to the index');
  await none.context.close();
  await real.context.close();

  // Taken down: 410, and the reader is told what happened; on a phone too.
  await other.click('#pageUnpublishBtn');
  await sent(other);
  var gone = await read(address, 390);
  assert.equal(gone.status, 410);
  assert.deepEqual([gone.shown.title, gone.shown.lang, gone.shown.h1], ['Page taken down', 'en', 'Page taken down']);
  assert.match(gone.shown.text, /This page has been taken down by its writer\./);
  assert.deepEqual(gone.shown.link, { text: 'More from @hazel', href: app.origin + '/@hazel' });
  assert.equal(gone.shown.scripts, 0);
  assert.ok(gone.shown.overflow <= 0, 'nothing runs off a phone\'s screen');
  assert.deepEqual(gone.refused, []);
  await gone.context.close();

  // The index off: no way on is offered, and nothing is said of the writer.
  await other.click('#pageIndexCheck');
  await sent(other);
  var quiet = await read(address);
  assert.equal(quiet.status, 410);
  assert.equal(quiet.shown.link, null);
  assert.doesNotMatch(quiet.shown.text, /hazel/i);
  await quiet.context.close();
  var nobody = await read(app.origin + '/@nobody/at-all');
  assert.equal(nobody.status, 404);
  assert.equal(nobody.shown.link, null);
  await nobody.context.close();

  assert.deepEqual(w.seen.elsewhere.concat(otherSeen.elsewhere), []);
  // The one refusal asked for above (the address another page has) is the browser's only complaint.
  assert.deepEqual(w.seen.problems.concat(otherSeen.problems), ['Failed to load resource: the server responded with a status of 409 (Conflict)']);
  await second.close();
  await w.context.close();
});
