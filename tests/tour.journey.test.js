'use strict';

// The tour of the controls (slice T1 of issue #21's tutorial), in real Chromium: on a first run,
// at 1366 (fine pointer), 1180 × 820 and 820 × 1180 (touch) and 390 × 844 (touch), in all five
// themes, every step's card is inside the viewport and off its control, its text and buttons at
// 4.5:1 or more; by touch it names no key and its buttons are 44 px tall. Rotating mid-tour
// re-places the card; offline it runs the same. Unlike every other journey, the browser here is
// not passed through withoutTour(): these pages are first runs and open the tour.
var test = require('node:test');
var assert = require('node:assert/strict');
var fs = require('node:fs');
var http = require('node:http');
var path = require('node:path');
var chromium = require('playwright').chromium;

var HTML = path.resolve(__dirname, '..', 'write_on.html');
var THEMES = ['light', 'dark', 'jason-midnight', 'gwilym-light', 'gwilym-dark'];
var SIZES = [
  { name: '1366', viewport: { width: 1366, height: 768 }, touch: false },
  { name: '1180 × 820', viewport: { width: 1180, height: 820 }, touch: true },
  { name: '820 × 1180', viewport: { width: 820, height: 1180 }, touch: true },
  { name: '390 × 844', viewport: { width: 390, height: 844 }, touch: true }
];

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

/** A first run in this theme at this size: the tour opens by itself. */
async function firstRun(theme, size) {
  var context = await browser.newContext({ viewport: size.viewport, hasTouch: size.touch, isMobile: size.touch });
  await context.addInitScript(function (t) {
    if (!localStorage.getItem('writeon_settings_v1')) localStorage.setItem('writeon_settings_v1', JSON.stringify({ theme: t }));
  }, theme);
  var page = await context.newPage();
  var errors = [];
  page.on('pageerror', function (err) { errors.push(err.message); });
  await page.goto(baseUrl);
  await page.waitForSelector('#tourCard:not(.wo-hidden)');
  return { context: context, page: page, errors: errors };
}

/** The open step as drawn: where the card and ring are, and how readable its words and buttons are. */
function lookAtStep(page) {
  return page.evaluate(function () {
    function rgb(c) { return (c.match(/[\d.]+/g) || []).slice(0, 3).map(Number); }
    function lum(c) {
      return rgb(c).map(function (v) { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); })
        .reduce(function (sum, v, i) { return sum + v * [0.2126, 0.7152, 0.0722][i]; }, 0);
    }
    function contrast(a, b) { var x = lum(a), y = lum(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); }
    function background(node) {
      for (var n = node; n; n = n.parentElement) {
        var bg = getComputedStyle(n).backgroundColor;
        if (bg && bg !== 'transparent' && !/rgba\(.*,\s*0\)$/.test(bg)) return bg;
      }
      return 'rgb(255, 255, 255)';
    }
    function box(node) {
      var r = node.getBoundingClientRect();
      return { left: r.left, top: r.top, right: r.right, bottom: r.bottom, height: r.height };
    }
    var card = document.getElementById('tourCard');
    var ring = document.getElementById('tourRing');
    var buttons = Array.prototype.filter.call(card.querySelectorAll('button'), function (b) { return !b.classList.contains('wo-hidden'); });
    var texts = [document.getElementById('tourTitle'), document.getElementById('tourText'), document.getElementById('tourCount')].concat(buttons);
    return {
      title: document.getElementById('tourTitle').textContent,
      words: card.textContent,
      count: document.getElementById('tourCount').textContent,
      control: card.getAttribute('data-control'),
      card: box(card),
      ring: ring.classList.contains('wo-hidden') ? null : box(ring),
      viewport: { width: window.innerWidth, height: window.innerHeight },
      focused: document.activeElement && document.activeElement.id,
      buttonHeights: buttons.map(function (b) { return b.getBoundingClientRect().height; }),
      contrasts: texts.map(function (n) { return { id: n.id, ratio: contrast(getComputedStyle(n).color, background(n)) }; }),
      last: document.getElementById('tourNextBtn').textContent === 'Done'
    };
  });
}

function overlaps(a, b) {
  return a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top;
}

function checkStep(look, where, touch) {
  assert.ok(look.card.left >= 0 && look.card.top >= 0 && look.card.right <= look.viewport.width && look.card.bottom <= look.viewport.height,
    where + ': the card is inside the viewport ' + JSON.stringify(look.card));
  if (look.ring) assert.ok(!overlaps(look.card, look.ring), where + ': the card is off its control');
  look.contrasts.forEach(function (c) {
    assert.ok(c.ratio >= 4.5, where + ': ' + c.id + ' at ' + c.ratio.toFixed(2));
  });
  assert.equal(look.focused, 'tourTitle', where + ': focus on the heading');
  if (touch) {
    assert.doesNotMatch(look.words, /Ctrl|⌘|Alt/, where + ': no key names by touch');
    look.buttonHeights.forEach(function (h) { assert.ok(h >= 44, where + ': a button ' + h + ' px tall'); });
  }
}

/** A tap by touch (so the app knows a finger), a click otherwise. */
function press(page, selector, touch) {
  return touch ? page.tap(selector) : page.click(selector);
}

/** Walk every step, checking each; the steps' controls, in order. */
async function walk(page, where, touch) {
  var controls = [];
  for (var i = 0; i < 9; i += 1) {
    var look = await lookAtStep(page);
    checkStep(look, where + ', ' + look.title, touch);
    controls.push(look.control);
    if (look.last) break;
    await press(page, '#tourNextBtn', touch);
  }
  await press(page, '#tourNextBtn', touch);
  assert.equal(await page.isVisible('#tourCard'), false, where + ': Done ends it');
  return controls;
}

SIZES.forEach(function (size) {
  test('at ' + size.name + ', in every theme, each step\'s card is inside the screen, off its control and readable', async function () {
    for (var t = 0; t < THEMES.length; t += 1) {
      var s = await firstRun(THEMES[t], size);
      try {
        var controls = await walk(s.page, THEMES[t] + ' at ' + size.name, size.touch);
        assert.ok(controls.length >= 4 && controls.length <= 8, size.name + ': ' + controls.join(', '));
        if (size.name === '390 × 844') assert.ok(controls.indexOf('mobileBarLabBtn') !== -1, 'at 390 the Lab step points at the phone\'s bar: ' + controls.join(', '));
        if (size.name === '1366') assert.deepEqual(controls.slice(0, 1), ['docTitleInput']);
        assert.deepEqual(s.errors, []);
      } finally {
        await s.context.close();
      }
    }
  });
});

test('rotating an iPad mid-tour re-places the card at the same step', async function () {
  var s = await firstRun('light', SIZES[2]);
  try {
    for (var i = 0; i < 3; i += 1) await s.page.tap('#tourNextBtn');
    var upright = await lookAtStep(s.page);
    await s.page.setViewportSize({ width: 1180, height: 820 });
    await s.page.waitForFunction(function () { return window.innerWidth === 1180; });
    await s.page.waitForTimeout(100);
    var across = await lookAtStep(s.page);
    assert.equal(across.title, upright.title, 'the same step');
    assert.ok(across.card.right <= 1180 && across.card.bottom <= 820, 'inside the new viewport');
    if (across.ring) assert.ok(!overlaps(across.card, across.ring), 'off its control');
    assert.deepEqual(s.errors, []);
  } finally {
    await s.context.close();
  }
});

test('offline, the tour is taken again from Tools › Help and runs the same; Esc gives the page back', async function () {
  var s = await firstRun('dark', SIZES[0]);
  try {
    await s.page.keyboard.press('Escape');
    assert.equal(await s.page.isVisible('#tourCard'), false);
    assert.equal(await s.page.evaluate(function () { return Boolean(document.activeElement.closest('#editorContainer')); }), true, 'focus on the page');
    await s.context.setOffline(true);
    await s.page.click('#toolsMenuBtn');
    await s.page.click('#menuTour');
    await s.page.waitForSelector('#tourCard:not(.wo-hidden)');
    assert.equal((await lookAtStep(s.page)).count, '1 of 8');
    await walk(s.page, 'offline', false);
    await s.page.click('#toolsMenuBtn');
    await s.page.click('#menuTour');
    await s.page.waitForSelector('#tourCard:not(.wo-hidden)');
    await s.page.mouse.click(683, 500);
    assert.equal(await s.page.isVisible('#tourCard'), false, 'a click on the page ends it');
    assert.deepEqual(s.errors, []);
  } finally {
    await s.context.close();
  }
});
