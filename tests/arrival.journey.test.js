'use strict';

// Arriving by a link (slices T1 and T4 of stream #309, ADR 0072), its parameters in the fragment
// (`#session=90&theme=tock&back=…&draft=…`) so that the server is never told them, in real Chromium on the hosted app, at
// 1440 and 390 px: arrive, the offer at the foot, the first key starts the sprint, a reload opens
// Write_On as usual, a bad length, the line beside "You left off at", a way back shown, pressed and
// refused, a draft's own link, and nothing sent because of the link. Branches: arrival.e2e.test.js.
var test = require('node:test');
var assert = require('node:assert/strict');
var kit = require('./helpers/chromium.js');
var core = require('../src/core.js');

/** Everything the server logs, as it would write it. */
var serverLog = [];
function keep(event, fields) { serverLog.push(event + ' ' + JSON.stringify(fields || {})); }
var app = kit.hostedApp({ firstRun: true, start: { log: { info: keep, error: keep } } });

/** Anything of a link: a parameter's name with its `=`, the way back's host, the theme's word, a draft's id. */
var OF_THE_LINK = /session=|theme=|back=|draft=|checkin|tock/;

var BACK = 'https://checkin.example/week?n=52';
var DOCS = [
  core.parseWorkingMarkdown('# Harbour\n\nThe boats came in late and nobody waited on the quay.\n', { title: 'Harbour' }),
  core.parseWorkingMarkdown('# Towpath\n\nMost mornings I walk to work the long way, along the canal.\n', { title: 'Towpath' })
];
var WIDTHS = [
  { name: '1440 px', side: 'light', context: { viewport: { width: 1440, height: 900 }, colorScheme: 'light' } },
  { name: '390 px', side: 'dark', context: { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, colorScheme: 'dark' } }
];

/** A browser that has been here before: two drafts, Review stored, the clock in hand. */
async function open(width) {
  var person = await kit.watched(app.browser, app.origin, { context: width.context });
  await person.context.clock.install();
  await person.context.addInitScript(function (seed) {
    if (localStorage.getItem('writeon_docs_v1')) return;
    localStorage.setItem('writeon_docs_v1', seed.docs);
    localStorage.setItem('writeon_settings_v1', seed.settings);
  }, { docs: JSON.stringify({ activeDocId: DOCS[0].id, docs: DOCS }), settings: JSON.stringify({ viewMode: 'review', theme: 'gwilym-light', font: 'alegreya', writeFirstTold: true }) });
  person.requests = [];
  person.page.on('request', function (req) {
    person.requests.push({ url: req.url(), nav: req.isNavigationRequest(), referer: req.headers().referer || '', told: req.url() + ' ' + JSON.stringify(req.headers()) + ' ' + (req.postData() || '') });
  });
  return person;
}

/**
 * Follow a link in this tab. Where Write_On is already open there, only the fragment changes and the browser
 * loads nothing: the page loads itself again, so this waits for a page that has read the link and tidied it.
 */
async function arrive(person, fragment) {
  await person.page.goto(app.origin + '/' + fragment);
  await person.page.waitForFunction(function () {
    return document.documentElement.getAttribute('data-booted') === 'true' && !/(session|draft|theme|back)=/.test(location.hash);
  });
}

/** The visit's look and what is stored: the theme and face drawn, the writer's own in storage and in Settings. */
function theme(page) {
  return page.evaluate(function () {
    var kept = JSON.parse(localStorage.getItem('writeon_settings_v1'));
    return {
      drawn: document.documentElement.getAttribute('data-theme'),
      font: document.documentElement.getAttribute('data-font'),
      stored: kept.theme + ' ' + kept.font,
      chosen: document.querySelector('#settingTheme input:checked').value,
      note: document.getElementById('visitThemeNote').classList.contains('wo-hidden') ? '' : document.getElementById('visitThemeNote').textContent
    };
  });
}

/** The faces the browser drew a paragraph's text in: the embedded Inter is a custom font, the system's sans is not. */
async function faces(person) {
  var cdp = await person.context.newCDPSession(person.page);
  await cdp.send('DOM.enable');
  await cdp.send('CSS.enable');
  var root = (await cdp.send('DOM.getDocument')).root;
  var node = await cdp.send('DOM.querySelector', { nodeId: root.nodeId, selector: '#editorContainer .wo-block:nth-child(2) .wo-editable' });
  var fonts = (await cdp.send('CSS.getPlatformFontsForNode', { nodeId: node.nodeId })).fonts;
  await cdp.detach();
  return fonts.map(function (f) { return f.familyName + (f.isCustomFont ? ' (embedded)' : ' (system)'); });
}

function look(page) {
  return page.evaluate(function () {
    function box(id) {
      var node = document.getElementById(id);
      return node && node.checkVisibility() ? node.getBoundingClientRect() : null;
    }
    var line = box('arrivalOffer');
    var note = box('leftOffNote');
    var bar = box('mobileBar');
    var floor = bar ? bar.top : window.innerHeight;
    return {
      address: location.pathname + location.search + location.hash,
      title: document.getElementById('docTitleInput').value,
      view: window.WriteOnApp.getViewMode(),
      resting: document.documentElement.classList.contains('wo-bar-resting'),
      sprint: window.WriteOnApp.getState().sprint && window.WriteOnApp.getState().sprint.minutes,
      sprintBar: Boolean(box('sprintBar')),
      line: line && Array.prototype.filter.call(document.getElementById('arrivalOffer').children, function (n) { return n.checkVisibility(); })
        .map(function (n) { return n.textContent.trim(); }).join(' '),
      inWindow: line && line.left >= 0 && line.right <= window.innerWidth && line.bottom <= floor,
      oneLine: line && line.height < 60,
      clearOfNote: !line || !note || note.bottom <= line.top || note.top >= line.bottom,
      note: Boolean(note),
      sideways: document.documentElement.scrollWidth > window.innerWidth
    };
  });
}

WIDTHS.forEach(function (width) {
  test(width.name + ': arrive with #session=90, the offer waits, the first key starts it, and a reload opens Write_On as usual', async function () {
    var person = await open(width);
    var page = person.page;
    var from = serverLog.length;
    await arrive(person, '#session=90&theme=tock&back=' + encodeURIComponent(BACK) + '&draft=' + DOCS[1].id);
    var at = await look(page);
    assert.equal(at.address, '/', 'the parameters are out of the address');
    assert.equal(at.title, 'Towpath', 'the draft named');
    assert.equal(at.view, 'write');
    assert.equal(at.resting, true, 'the bar stepped back');
    assert.equal(at.line, '90 minutes · Start · Back to checkin.example ×');
    assert.ok(at.inWindow && at.oneLine && !at.sideways, JSON.stringify(at));

    // Check 8: the check-in's look for this visit, light or dark by the device, in Inter; the writer's own untouched.
    var other = width.side === 'light' ? 'dark' : 'light';
    var shown = await theme(page);
    assert.equal(shown.drawn, 'tock-' + width.side);
    assert.equal(shown.font, 'sans');
    assert.deepEqual(await faces(person), ['Inter (embedded)']);
    assert.equal(shown.stored, 'gwilym-light alegreya');
    assert.equal(shown.chosen, 'gwilym-light', 'Settings shows the writer\'s own theme as chosen');
    assert.match(shown.note, /^This visit is shown in “(Light, cream|Dark, umber) with highlighter”/);
    await page.emulateMedia({ colorScheme: other });
    await page.waitForSelector('html[data-theme="tock-' + other + '"]'); // it follows the device while the visit lasts
    await page.emulateMedia({ colorScheme: width.side });
    await page.waitForSelector('html[data-theme="tock-' + width.side + '"]');

    await page.clock.fastForward(60000);
    assert.equal((await look(page)).sprint, null, 'a minute of looking for your place starts nothing');

    await page.locator('#editorContainer .wo-block .wo-editable').nth(1).click({ position: { x: 6, y: 10 } });
    await page.keyboard.type('S');
    at = await look(page);
    assert.equal(at.sprint, 90);
    assert.ok(at.sprintBar && at.line === null, 'the bar runs and the line is gone');

    // T4: nothing of the link reaches the server, the request for the page included: not in an address, a header
    // (no Referer is sent at all: the page's Referrer-Policy is no-referrer) or a body, nor in the server's own log.
    var told = person.requests.filter(function (r) { return OF_THE_LINK.test(r.told.split(DOCS[1].id).join('draft=')); });
    assert.deepEqual(told, [], 'no request carries anything of the link');
    assert.ok(person.requests.length > 1 && person.requests.every(function (r) { return r.referer === ''; }), 'and none says where it was asked from');
    var navs = person.requests.filter(function (r) { return r.nav; }).map(function (r) { return r.url; });
    assert.deepEqual(navs, [app.origin + '/'], 'only the page itself was asked for, by its path');
    var logged = serverLog.slice(from);
    assert.ok(logged.some(function (l) { return /^request .*"path":"\/"/.test(l); }), 'the server logged the page\'s load');
    assert.deepEqual(logged.filter(function (l) { return OF_THE_LINK.test(l.split(DOCS[1].id).join('draft=')); }), [], 'with only its path');
    assert.deepEqual(person.seen.elsewhere, []);

    await page.clock.fastForward(1000); // the save's pause
    await page.reload();
    await page.waitForSelector('html[data-booted="true"]');
    at = await look(page);
    assert.equal(at.address, '/');
    assert.equal(at.line, null, 'no offer');
    assert.equal(at.sprint, null);
    assert.equal(at.view, 'review', 'the view the writer chose, which the visit never stored');
    assert.equal(at.resting, false);
    shown = await theme(page);
    assert.deepEqual([shown.drawn, shown.font, shown.stored, shown.note], ['gwilym-light', 'alegreya', 'gwilym-light alegreya', ''], 'and the writer\'s own theme and face');
    assert.deepEqual(person.seen.problems, []);
    await person.context.close();
  });

  test(width.name + ': a length that is no sprint\'s opens as usual; a refused way back shows no link; the line clears "You left off at"', async function () {
    var person = await open(width);
    var page = person.page;
    await arrive(person, '#session=17&back=' + encodeURIComponent('http://checkin.example/'));
    var at = await look(page);
    assert.equal(at.address, '/');
    assert.equal(at.line, null);
    assert.equal(at.view, 'review');
    assert.equal(at.title, 'Harbour');

    // Something typed, so that the next opening has a place to say it left off at.
    await page.locator('#editorContainer .wo-block .wo-editable').nth(1).click({ position: { x: 6, y: 10 } });
    await page.keyboard.type('Later, ');
    await page.clock.fastForward(1000);
    assert.equal((await look(page)).sprint, null);

    // A link followed in the tab where Write_On is already open: the page loads again and arrives by it.
    await arrive(person, '#session=25&back=' + encodeURIComponent('javascript:alert(1)'));
    await page.waitForSelector('#arrivalOffer:not(.wo-hidden)');
    at = await look(page);
    assert.equal(at.address, '/');
    assert.equal(at.line, '25 minutes · Start ×', 'the sprint is offered, with no link');
    assert.ok(at.note, 'and "You left off at" is there too');
    assert.ok(at.clearOfNote && at.inWindow && !at.sideways, JSON.stringify(at));
    assert.deepEqual(person.seen.problems, []);
    await person.context.close();
  });
});

test('the way back is followed only by the writer\'s press, in the same tab, and tells the other page nothing of where it came from', async function () {
  var person = await open(WIDTHS[0]);
  var page = person.page;
  var asked = [];
  await person.context.route('https://checkin.example/**', function (route) {
    asked.push(route.request().headers());
    route.fulfill({ contentType: 'text/html', body: '<title>The check-in</title><p>Back.</p>' });
  });
  await arrive(person, '#session=45&back=' + encodeURIComponent(BACK));
  await page.clock.fastForward(30000);
  assert.equal(page.url(), app.origin + '/', 'half a minute on, the page has gone nowhere');
  assert.deepEqual(asked, []);
  await page.click('#arrivalBackLink');
  await page.waitForURL(BACK);
  assert.equal(person.context.pages().length, 1, 'the same tab');
  assert.equal(asked.length, 1);
  assert.equal(asked[0].referer, undefined);
  await person.context.close();
});

test('a draft\'s own link, copied from the palette, opens that draft', async function () {
  var person = await open(WIDTHS[0]);
  var page = person.page;
  await arrive(person, '');
  await page.evaluate(function (id) { window.WriteOnApp.switchDraft(id); }, DOCS[1].id);
  await page.keyboard.press('Control+K');
  await page.keyboard.type('copy link');
  await page.keyboard.press('Enter');
  await page.waitForSelector('.wo-toast:has-text("Link copied")');
  var link = await page.evaluate(function () { return navigator.clipboard.readText(); });
  assert.equal(link, app.origin + '/#draft=' + DOCS[1].id);
  await page.evaluate(function (id) { window.WriteOnApp.switchDraft(id); }, DOCS[0].id);
  await page.clock.fastForward(1000);
  await page.goto(link + '&session=90');
  await page.waitForSelector('#arrivalOffer:not(.wo-hidden)');
  var at = await look(page);
  assert.equal(at.title, 'Towpath', 'check 5: a draft\'s own link with &session=90 added opens that draft');
  assert.equal(at.address, '/');
  assert.deepEqual(person.seen.problems, []);
  await person.context.close();
});
