'use strict';

// Arriving by a link (slices T1 and T4 of stream #309, ADR 0072), its parameters in the fragment
// (`#session=90&theme=tock&back=…&draft=…`) so that the server is never told them, in real Chromium on the hosted app, at
// 1440 and 390 px: arrive, the offer at the foot, the first key starts the sprint, a reload opens
// Write_On as usual, a bad length, the line beside "You left off at", a way back shown, pressed and
// refused, a draft's own link, and nothing sent because of the link; T5: the sprint timer on for the
// visit and the first launch's line after the session; and T6: that line owed at later openings, in a
// new window on the same storage, until it is answered. Branches: arrival.e2e.test.js.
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
  await settled(person.page);
}

/**
 * The opening has settled: `data-booted` says the page is drawn, but what a launch owes and offers (the first launch's line,
 * `startOwed` in the settings) is decided and stored only once the recovery copy has been read (ADR 0002), a moment
 * later. Anything read before this may be read too soon, "nothing is offered" as much as "it is owed".
 */
async function settled(page) {
  await page.waitForSelector('html[data-booted="true"]');
  await page.evaluate(function () { return window.WriteOnApp.getState().recoveryReady; });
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
    await settled(page);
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

/* T5: the sprint timer on for the visit, and the first launch's line after the session. ----------- */

/** The foot of the window after a session: the sprint's result, the way back, the first launch's line, and what the tab keeps. */
function foot(page) {
  return page.evaluate(function () {
    function box(node) { return node && node.checkVisibility() ? node.getBoundingClientRect() : null; }
    function words(id) {
      return Array.prototype.filter.call(document.getElementById(id).children, function (n) { return n.checkVisibility(); })
        .map(function (n) { return n.textContent.trim(); }).join(' ');
    }
    function apart(a, b) { return !a || !b || a.bottom <= b.top || b.bottom <= a.top || a.right <= b.left || b.right <= a.left; }
    var back = box(document.getElementById('arrivalOffer'));
    var start = box(document.getElementById('startOffer'));
    var note = box(document.getElementById('leftOffNote'));
    var bar = box(document.getElementById('mobileBar'));
    var floor = bar ? bar.top : window.innerHeight;
    var toasts = Array.prototype.map.call(document.querySelectorAll('#toastContainer .wo-toast'), function (n) { return { text: n.textContent, box: box(n) }; });
    var result = toasts.filter(function (t) { return /-minute sprint: /.test(t.text); })[0];
    var kept = JSON.parse(localStorage.getItem('writeon_settings_v1'));
    return {
      back: back && words('arrivalOffer'),
      start: start && words('startOffer'),
      startTop: start && Math.round(start.top),
      result: result ? result.text : null,
      backFirst: Boolean(back && start) && back.bottom <= start.top,
      apart: apart(back, start) && apart(start, result && result.box) && apart(back, result && result.box) && apart(note, start) && apart(note, back),
      inWindow: [back, start].every(function (b) { return !b || (b.left >= 0 && b.right <= window.innerWidth && b.bottom <= floor && b.height < 60); }),
      sideways: document.documentElement.scrollWidth > window.innerWidth,
      note: Boolean(note),
      owed: kept.startOwed.left, // the openings the line may still be offered at, stored on this device (T6)
      inHistory: history.state,
      sprint: window.WriteOnApp.getState().sprint && window.WriteOnApp.getState().sprint.minutes,
      ways: ['sprintBtn', 'menuSprint'].every(function (id) { return !document.getElementById(id).classList.contains('wo-hidden'); }),
      storedSwitch: kept.sprints,
      visitNote: !document.getElementById('visitSprintsNote').classList.contains('wo-hidden')
    };
  });
}

WIDTHS.forEach(function (width) {
  test(width.name + ': T5, a first launch with #session=90: the timer is on for the visit and never stored; the first launch\'s line comes after the session, under the way back, and is owed across a reload', async function () {
    var person = await kit.watched(app.browser, app.origin, { context: width.context }); // nothing stored: a first launch
    await person.context.clock.install();
    var page = person.page;
    await arrive(person, '#session=90&back=' + encodeURIComponent(BACK));
    var at = await foot(page);
    assert.equal(at.back, '90 minutes · Start · Back to checkin.example ×');
    assert.equal(at.start, null, 'the first launch\'s line waits for the session to be over');
    assert.equal(at.owed, 3, 'and this device keeps that it is owed: held back, it has used up no opening');
    assert.equal(at.inHistory, null, 'nothing is kept in the tab\'s history entry');
    assert.deepEqual([at.ways, at.storedSwitch, at.visitNote], [true, false, true], 'the sprint\'s ways in are there before it starts; the switch stored is the writer\'s, off; Settings says why');

    await page.keyboard.type('S'); // the caret starts in the title on a first launch
    assert.equal((await foot(page)).sprint, 90);
    await page.clock.fastForward(90 * 60 * 1000 + 2000);
    at = await foot(page);
    assert.equal(at.sprint, null, 'ninety minutes on, the sprint is over');
    assert.match(String(at.result), /^90-minute sprint: \d+ words?\.$/);
    assert.equal(at.back, 'Back to checkin.example ×');
    assert.match(String(at.start), /^New here\? .*[Ss]ample draft.* ×$/);
    assert.ok(at.backFirst, 'the way back first, the first launch\'s line under it');
    assert.ok(at.apart && at.inWindow && !at.sideways, JSON.stringify(at));
    assert.deepEqual([at.ways, at.storedSwitch], [true, false], 'the timer is still on: a second sprint can be started');
    var top = at.startTop;

    await page.keyboard.type('o');
    at = await foot(page);
    assert.equal(at.back, null, 'the way back goes at the next key');
    assert.ok(at.start && at.startTop === top, 'the first launch\'s line stays where it was, until it is answered');

    // A reload: the parameters are long gone, so this is an ordinary opening, and the line is still owed (the stored mark, T6).
    await page.clock.fastForward(1000);
    await page.reload();
    await settled(page);
    await page.waitForSelector('#startOffer:not(.wo-hidden)');
    at = await foot(page);
    assert.deepEqual([at.back, at.ways, at.storedSwitch, at.visitNote], [null, false, false, false], 'the writer\'s own switch, off: no sprint timer');
    assert.ok(at.start && at.owed && at.apart && at.inWindow, JSON.stringify(at));

    // A link followed in this tab (T4's reload) while the line shows: held for that session, and offered when it is declined.
    await arrive(person, '#session=25');
    await page.waitForSelector('#arrivalOffer:not(.wo-hidden)');
    at = await foot(page);
    assert.deepEqual([at.back, at.start, at.owed, at.ways], ['25 minutes · Start ×', null, 1, true]);
    await page.locator('#arrivalCloseBtn').click();
    at = await foot(page);
    assert.ok(at.back === null && at.start && at.ways, 'declined: the line is back, and the timer stays on for the visit');
    assert.ok(at.apart && at.inWindow && !at.sideways, JSON.stringify(at));

    // Closed with ×: not asked again, in this page or after a reload.
    await page.locator('#startOfferCloseBtn').click();
    at = await foot(page);
    assert.deepEqual([at.start, at.owed], [null, 0]);
    await page.clock.fastForward(1000);
    await page.reload();
    await settled(page);
    await page.clock.fastForward(500);
    at = await foot(page);
    assert.deepEqual([at.start, at.owed, at.back], [null, 0, null]);
    assert.deepEqual(person.seen.problems, []);
    await person.context.close();
  });
});

/* T6: the line is owed until it is answered, at a later opening too. ------------------------------- */

/** A later opening: a new window on what the last one stored (its localStorage), at `fragment` when one is given. */
async function laterOpening(person, width, fragment) {
  var kept = await person.context.storageState();
  await person.context.close();
  var next = await kit.watched(app.browser, app.origin, { context: Object.assign({}, width.context, { storageState: kept }) });
  await next.page.goto(app.origin + '/' + (fragment || ''));
  await settled(next.page);
  return next;
}

function savedWith(page, words) {
  return page.waitForFunction(function (w) { return (localStorage.getItem('writeon_docs_v1') || '').indexOf(w) !== -1; }, words);
}

WIDTHS.forEach(function (width) {
  test(width.name + ': T6, a first launch by a session link, the window closed mid-session: the first launch\'s line is offered at later ordinary openings, three in all, and never after ×', async function () {
    var person = await kit.watched(app.browser, app.origin, { context: width.context }); // nothing stored: a first launch
    await arrive(person, '#session=90&back=' + encodeURIComponent(BACK));
    await person.page.keyboard.type('Sprint words');
    var at = await foot(person.page);
    assert.deepEqual([at.sprint, at.start, at.owed], [90, null, 3], 'the session runs; the line is owed and has not been shown');
    await savedWith(person.page, 'Sprint words');

    // The window closed mid-session; another day, an ordinary opening: the line, as a first launch offers it.
    person = await laterOpening(person, width);
    await person.page.waitForSelector('#startOffer:not(.wo-hidden)');
    at = await foot(person.page);
    assert.match(String(at.start), /^New here\? .*[Ss]ample draft.* ×$/);
    assert.deepEqual([at.back, at.sprint, at.ways, at.owed], [null, null, false, 2], 'no session, the writer\'s own switch, one opening used');
    assert.ok(at.apart && at.inWindow && !at.sideways, JSON.stringify(at));
    await person.page.locator('#editorContainer .wo-block .wo-editable').nth(1).click();
    await person.page.keyboard.type('More.');
    at = await foot(person.page);
    assert.deepEqual([at.start, at.owed], [null, 2], 'it goes at the first word, which is no answer');
    await savedWith(person.page, 'More.');

    // A third opening, by a link: held for the session, and there when it is declined. That was the last of three.
    person = await laterOpening(person, width, '#session=25');
    await person.page.waitForSelector('#arrivalOffer:not(.wo-hidden)');
    at = await foot(person.page);
    assert.deepEqual([at.back, at.start, at.owed], ['25 minutes · Start ×', null, 2]);
    await person.page.locator('#arrivalCloseBtn').click();
    at = await foot(person.page);
    assert.ok(at.start && at.owed === 1 && at.apart && at.inWindow && !at.sideways, JSON.stringify(at));

    person = await laterOpening(person, width);
    await person.page.waitForSelector('#startOffer:not(.wo-hidden)');
    at = await foot(person.page);
    assert.ok(at.start && at.owed === 0 && at.apart && at.inWindow, 'offered a third time, and nothing more is kept: ' + JSON.stringify(at));

    person = await laterOpening(person, width);
    at = await foot(person.page);
    assert.deepEqual([at.start, at.owed], [null, 0], 'three openings without an answer: it is not asked again');
    assert.deepEqual(person.seen.problems, []);
    await person.context.close();
  });

  test(width.name + ': T6, the line closed with × at a later opening is not offered at the next', async function () {
    var person = await kit.watched(app.browser, app.origin, { context: width.context });
    await person.page.goto(app.origin + '/');
    await person.page.waitForSelector('#startOffer:not(.wo-hidden)');
    await person.page.keyboard.type('A title');
    await savedWith(person.page, 'A title');
    person = await laterOpening(person, width);
    await person.page.waitForSelector('#startOffer:not(.wo-hidden)');
    await person.page.locator('#startOfferCloseBtn').click();
    assert.deepEqual((await foot(person.page)).owed, 0);
    person = await laterOpening(person, width);
    assert.equal((await foot(person.page)).start, null);
    assert.equal(serverLog.filter(function (l) { return /startOwed/.test(l); }).length, 0, 'the server is told nothing of it');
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

WIDTHS.forEach(function (width) {
  test(width.name + ': the sprint line’s Start and × are 44 px targets, by mouse and by touch (K1)', async function () {
    var person = await open(width);
    await arrive(person, '#session=90&back=' + encodeURIComponent(BACK));
    var sizes = await person.page.evaluate(function () {
      return ['arrivalStartBtn', 'arrivalCloseBtn', 'arrivalBackLink'].map(function (id) {
        var r = document.getElementById(id).getBoundingClientRect();
        return { id: id, width: r.width, height: r.height, bottom: r.bottom };
      });
    });
    sizes.forEach(function (s) {
      assert.ok(s.height >= 44 && s.width >= 44 && s.bottom <= width.context.viewport.height, JSON.stringify(s));
    });
    await person.context.close();
  });
});
