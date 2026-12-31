'use strict';

// The page while its script is on the way, in real Chromium (stream #21, slice loading; the owner's
// phone at drafti.ng, 29 December 2026: a top bar, an empty box and three dead buttons, nothing
// saying it was still loading). Served cut off where the script begins, as a slow connection leaves
// it for a while: the page says it is loading, in the device's light or dark, and nothing else is
// on show or takes focus; a while later it says what to do if nothing changes. With scripts off it
// says what it needs; a script that stops before the page is drawn says the app did not start. Once
// the app has started it is as it was, at a phone's width and a desk's.
var test = require('node:test');
var assert = require('node:assert/strict');
var fs = require('node:fs');
var path = require('node:path');
var staticPage = require('./helpers/chromium.js').staticPage;

var BUILT = fs.readFileSync(path.resolve(__dirname, '..', 'write_on.html'), 'utf8');
var CUT = BUILT.slice(0, BUILT.search(/<script\b/)); // all that has arrived before the script
var STOPS = BUILT.replace('id="skipToPage"', 'id="skipToPageGone"'); // init's first lines look for it and throw

var app = staticPage({ routes: { '/cut': CUT, '/stops': STOPS } });

var SIZES = { phone: { width: 384, height: 685 }, desk: { width: 1280, height: 800 } };
var PRESSABLE = 'button, a[href], input, select, textarea, summary, [contenteditable], [tabindex]';
var PAPER = { light: 'rgb(250, 246, 238)', dark: 'rgb(23, 21, 18)' }; // --wo-bg of the check-in look, light and dark

async function open(route, size, context) {
  var ctx = await app.browser.newContext(Object.assign({ viewport: size }, context));
  var page = await ctx.newPage();
  await page.goto(app.baseUrl + route);
  return { ctx: ctx, page: page };
}

/** What is on show: the note's lines that are drawn, its paper, and every pressable thing with a box. */
function onShow(page) {
  return page.evaluate(function (pressable) {
    function drawn(n) { return n.getClientRects().length > 0 && getComputedStyle(n).visibility === 'visible'; }
    var note = document.getElementById('bootNote');
    var box = note.getBoundingClientRect();
    return {
      lines: Array.from(note.querySelectorAll('p')).filter(drawn).map(function (p) { return p.textContent.trim(); }),
      paper: getComputedStyle(note).backgroundColor,
      covers: drawn(note) && box.width >= innerWidth && box.height >= innerHeight,
      font: getComputedStyle(note).fontFamily === getComputedStyle(document.body).fontFamily,
      pressable: Array.from(document.querySelectorAll(pressable)).filter(drawn).map(function (n) { return n.id || n.tagName; }),
      scrolls: document.documentElement.scrollHeight > innerHeight
    };
  }, PRESSABLE);
}

Object.keys(SIZES).forEach(function (name) {
  test('before the script arrives the ' + name + ' shows the loading words and nothing to press', async function () {
    var at = await open('cut', SIZES[name]);
    var seen = await onShow(at.page);
    assert.deepEqual(seen.lines, ['Loading drafti.ng…']);
    assert.equal(seen.covers, true, 'the note fills the window');
    assert.equal(seen.font, true, 'in the app\'s own type');
    assert.equal(seen.paper, PAPER.light);
    assert.deepEqual(seen.pressable, []);
    assert.equal(seen.scrolls, false);
    await at.page.keyboard.press('Tab');
    assert.equal(await at.page.evaluate(function () { return document.activeElement === document.body; }), true, 'Tab finds nothing');
    await at.ctx.close();
  });

  test('once the app has started the ' + name + ' has no note and the page is there', async function () {
    var at = await open('', SIZES[name]);
    await at.page.waitForSelector('.wo-editable');
    var seen = await onShow(at.page);
    assert.deepEqual(seen.lines, []);
    assert.equal(seen.covers, false);
    assert.equal(await at.page.getAttribute('html', 'data-boot'), 'started');
    assert.ok(seen.pressable.length > 5, 'the app\'s controls are on show');
    await at.ctx.close();
  });
});

test('on a device set to dark the note is on dark paper', async function () {
  var at = await open('cut', SIZES.phone, { colorScheme: 'dark' });
  var seen = await onShow(at.page);
  assert.equal(seen.paper, PAPER.dark);
  assert.deepEqual(seen.lines, ['Loading drafti.ng…']);
  await at.ctx.close();
});

test('after a while the note says it is still loading, with reduced motion too, and nothing moves', async function () {
  var at = await open('cut', SIZES.phone, { reducedMotion: 'reduce' });
  var waits = await at.page.evaluate(function () {
    var all = document.getAnimations();
    var told = all.map(function (a) { return { delay: a.effect.getTiming().delay, atOnce: a.effect.getTiming().duration < 1, on: a.effect.target.className }; });
    all.forEach(function (a) { a.finish(); });
    return told;
  });
  assert.deepEqual(waits, [{ delay: 15000, atOnce: true, on: 'wo-boot-late' }], 'one line appears after 15 s, at once');
  var seen = await onShow(at.page);
  assert.equal(seen.lines.length, 2);
  assert.match(seen.lines[1], /^Still loading\./);
  assert.deepEqual(seen.pressable, []);
  await at.ctx.close();
});

test('with scripts off the note says what the page needs, not that it is loading', async function () {
  var at = await open('', SIZES.phone, { javaScriptEnabled: false });
  var seen = await onShow(at.page);
  assert.deepEqual(seen.lines, ['drafti.ng needs JavaScript. Turn it on for this page, then reload.']);
  assert.deepEqual(seen.pressable, []);
  await at.ctx.close();
});

test('a script that stops before the page is drawn says the app did not start', async function () {
  var at = await open('stops', SIZES.desk);
  await at.page.waitForSelector('html[data-boot="failed"]');
  var seen = await onShow(at.page);
  assert.deepEqual(seen.lines, ['drafti.ng did not start. Reload the page to try again.']);
  assert.equal(seen.covers, true);
  assert.deepEqual(seen.pressable, []);
  await at.ctx.close();
});
