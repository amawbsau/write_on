'use strict';

// Keep writing, slice K1 (issue #26), in real Chromium: the 2 px goal bar's layout and colour in
// each theme, the confetti shower appearing once when the goal is reached, and none when the
// system asks for reduced motion. The log and the settings' wiring are in
// tests/writing-log.e2e.test.js (jsdom).
var test = require('node:test');
var assert = require('node:assert/strict');
var fs = require('node:fs');
var http = require('node:http');
var path = require('node:path');
var chromium = require('playwright').chromium;

var HTML = path.resolve(__dirname, '..', 'write_on.html');
var DESKTOP = { width: 1280, height: 860 };
var PHONE = { width: 390, height: 844 };
var THEMES = ['light', 'dark', 'jason-midnight', 'gwilym-light', 'gwilym-dark'];

var server;
var browser;
var baseUrl;

test.before(async function () {
  server = http.createServer(function (req, res) {
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
    res.end(fs.readFileSync(HTML));
  });
  await new Promise(function (resolve) { server.listen(0, '127.0.0.1', resolve); });
  baseUrl = 'http://127.0.0.1:' + server.address().port + '/';
  browser = await chromium.launch({ executablePath: process.env.WRITE_ON_CHROMIUM || undefined });
});

test.after(async function () {
  if (browser) await browser.close();
  if (server) server.close();
});

/** The app open with these settings stored, on a new empty draft with the caret in its paragraph. */
async function openWith(settings, options) {
  var opts = options || {};
  var context = await browser.newContext({ viewport: opts.viewport || DESKTOP, reducedMotion: opts.reducedMotion || 'no-preference' });
  await context.addInitScript(function (s) {
    if (!sessionStorage.getItem('seeded')) {
      localStorage.setItem('writeon_settings_v1', s);
      sessionStorage.setItem('seeded', '1');
    }
  }, JSON.stringify(settings));
  var page = await context.newPage();
  var errors = [];
  page.on('pageerror', function (err) { errors.push(err.message); });
  await page.goto(baseUrl);
  await page.waitForSelector('.wo-editable');
  await page.evaluate(function () { return window.WriteOnApp.getState().recoveryReady; });
  await page.evaluate(function () { window.WriteOnApp.createNewDraft(); });
  await saved(page);
  return { context: context, page: page, errors: errors };
}

function saved(page) {
  return page.waitForFunction(function () {
    var s = document.getElementById('saveStatus').textContent;
    return s && s.indexOf('Saving') === -1;
  });
}

async function write(page, text) {
  await page.keyboard.type(text);
  await page.waitForTimeout(250);
  await saved(page);
}

function barBox(page) {
  return page.evaluate(function () {
    var bar = document.getElementById('goalBar');
    var fill = document.getElementById('goalBarFill');
    var b = bar.getBoundingClientRect();
    var f = fill.getBoundingClientRect();
    var probe = document.createElement('span');
    probe.style.color = 'var(--wo-accent)';
    document.body.appendChild(probe);
    var accent = getComputedStyle(probe).color;
    probe.remove();
    var topbar = document.querySelector('.wo-topbar').getBoundingClientRect();
    return {
      display: getComputedStyle(bar).display,
      top: b.top, left: b.left, width: b.width, height: b.height,
      fillWidth: f.width, fill: getComputedStyle(fill).backgroundColor, accent: accent,
      zBar: Number(getComputedStyle(bar).zIndex), topbarTop: topbar.top,
      innerWidth: window.innerWidth
    };
  });
}

THEMES.forEach(function (theme) {
  test('in ' + theme + ', the goal bar is 2 px across the very top, in the theme\'s accent, and fills with the words', async function () {
    var app = await openWith({ theme: theme, dailyGoal: 8, goalBar: true });
    await page_waitForFill(app.page, 0);
    var empty = await barBox(app.page);
    assert.notEqual(empty.display, 'none');
    assert.equal(empty.top, 0);
    assert.equal(empty.left, 0);
    assert.equal(empty.height, 2);
    assert.equal(empty.width, empty.innerWidth, 'across the whole page');
    assert.equal(empty.fillWidth, 0);
    assert.equal(empty.topbarTop, 0, 'it lies over the page and moves nothing');

    await write(app.page, 'one two three four');
    await page_waitForFill(app.page, 0.5);
    var half = await barBox(app.page);
    assert.ok(Math.abs(half.fillWidth - half.width / 2) <= 1, 'half the goal, half the bar: ' + half.fillWidth);
    assert.equal(half.fill, half.accent, 'theme-coloured');
    assert.ok(half.zBar >= 10000, 'above the chrome');
    assert.deepEqual(app.errors, []);
    await app.context.close();
  });
});

/** Wait for the fill's width to settle at a share of the bar (it eases). */
function page_waitForFill(page, share) {
  return page.waitForFunction(function (s) {
    var bar = document.getElementById('goalBar').getBoundingClientRect().width;
    var fill = document.getElementById('goalBarFill').getBoundingClientRect().width;
    return Math.abs(fill - bar * s) <= 1;
  }, share);
}

test('on a phone, the bar fits the screen', async function () {
  var app = await openWith({ dailyGoal: 4, goalBar: true }, { viewport: PHONE });
  await write(app.page, 'one two three four five');
  await page_waitForFill(app.page, 1);
  var box = await barBox(app.page);
  assert.equal(box.width, PHONE.width);
  assert.ok(Math.abs(box.fillWidth - PHONE.width) <= 1, 'full, and no wider than the screen');
  var scrollWidth = await app.page.evaluate(function () { return document.documentElement.scrollWidth; });
  assert.ok(scrollWidth <= PHONE.width);
  await app.context.close();
});

test('without the bar switched on, or without a goal, there is no bar', async function () {
  var app = await openWith({ dailyGoal: 4, goalBar: false });
  assert.equal((await barBox(app.page)).display, 'none');
  await app.context.close();
  var noGoal = await openWith({ dailyGoal: 0, goalBar: true });
  assert.equal((await barBox(noGoal.page)).display, 'none');
  await noGoal.context.close();
});

test('the goal reached, confetti falls over the page once, then clears; not again that day', async function () {
  var app = await openWith({ dailyGoal: 3, goalBar: true, goalConfetti: true });
  await write(app.page, 'one two');
  assert.equal(await app.page.$('#goalConfetti'), null, 'not before the goal');

  await write(app.page, ' three');
  var shower = await app.page.evaluate(function () {
    var s = document.getElementById('goalConfetti');
    if (!s) return null;
    var r = s.getBoundingClientRect();
    var pieces = s.querySelectorAll('.wo-confetti-piece');
    return {
      width: r.width, height: r.height, pieces: pieces.length,
      running: pieces[0].getAnimations().length,
      pointer: getComputedStyle(s).pointerEvents
    };
  });
  assert.ok(shower, 'the shower appears');
  assert.equal(shower.width, DESKTOP.width);
  assert.equal(shower.height, DESKTOP.height);
  assert.ok(shower.pieces > 20);
  assert.ok(shower.running > 0, 'the pieces fall');
  assert.equal(shower.pointer, 'none', 'the page can still be clicked and typed in');

  await app.page.waitForSelector('#goalConfetti', { state: 'detached', timeout: 5000 });
  await write(app.page, ' four five six');
  await app.page.waitForTimeout(300);
  assert.equal(await app.page.$('#goalConfetti'), null, 'once a day');

  await app.page.reload();
  await app.page.waitForSelector('.wo-editable');
  await app.page.evaluate(function () { window.WriteOnApp.createNewDraft(); });
  await saved(app.page);
  await write(app.page, 'seven eight');
  assert.equal(await app.page.$('#goalConfetti'), null, 'not again after a reload either');
  assert.deepEqual(app.errors, []);
  await app.context.close();
});

test('with reduced motion asked for, the goal is reached without confetti or the bar easing', async function () {
  var app = await openWith({ dailyGoal: 2, goalBar: true, goalConfetti: true }, { reducedMotion: 'reduce' });
  await write(app.page, 'one two three');
  await app.page.waitForTimeout(300);
  assert.equal(await app.page.$('#goalConfetti'), null);
  var state = await app.page.evaluate(function () {
    var fill = document.getElementById('goalBarFill');
    return { duration: parseFloat(getComputedStyle(fill).transitionDuration), celebrated: window.WriteOnApp.getWritingLog().celebrated };
  });
  assert.ok(state.duration < 0.001, 'no easing');
  assert.ok(state.celebrated, 'the day is marked');
  await app.context.close();
});
