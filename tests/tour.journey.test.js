'use strict';

// The tour of the controls (slice T1 of issue #21's tutorial), in real Chromium: on a first run,
// at 1366 (fine pointer), 1180 × 820 and 820 × 1180 (touch) and 390 × 844 (touch), in all nine
// themes, every step's card is inside the viewport and off its control, its text and buttons at
// 4.5:1 or more; by touch it names no key and its buttons are 44 px tall. Rotating mid-tour
// re-places the card; offline it runs the same. These pages are real first launches (the kit's flag
// is not set, tests/helpers/sample-first.js): the tour is taken from the line at the foot of the
// window, whose words are at 4.5:1 or more in every theme too (FW-01, ADR 0067).
var test = require('node:test');
var assert = require('node:assert/strict');
var fs = require('node:fs');
var http = require('node:http');
var path = require('node:path');
var chromium = require('playwright').chromium;
var tourLook = require('./helpers/tour-look.js');
var lookAtStep = tourLook.lookAtStep;
var overlaps = tourLook.overlaps;

var HTML = path.resolve(__dirname, '..', 'write_on.html');
var THEMES = ['light', 'dark', 'jason-midnight', 'gwilym-light', 'gwilym-dark', 'tock-light', 'tock-dark', 'fizzy-light', 'fizzy-dark'];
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

/** A first launch in this theme at this size, the tour taken from the line it offers. */
async function firstRun(theme, size) {
  var context = await browser.newContext({ viewport: size.viewport, hasTouch: size.touch, isMobile: size.touch });
  await context.addInitScript(function (t) {
    if (!localStorage.getItem('writeon_settings_v1')) localStorage.setItem('writeon_settings_v1', JSON.stringify({ theme: t }));
  }, theme);
  var page = await context.newPage();
  var errors = [];
  page.on('pageerror', function (err) { errors.push(err.message); });
  await page.goto(baseUrl);
  var ratios = await tourLook.takeTour(page, size.touch);
  assert.ok(ratios[0] >= 4.5, theme + ' at ' + size.name + ': the line\'s words at ' + ratios[0].toFixed(2));
  return { context: context, page: page, errors: errors };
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

/** Go on to the step that points at `control`, and answer its look. */
async function stepAt(page, control, touch) {
  for (var i = 0; i < 9; i += 1) {
    var look = await lookAtStep(page);
    if (look.control === control) return look;
    await press(page, '#tourNextBtn', touch);
  }
  throw new Error('no step points at ' + control);
}

function boxOf(page, id) {
  return page.evaluate(function (i) {
    var r = document.getElementById(i).getBoundingClientRect();
    return { left: r.left, top: r.top, right: r.right, bottom: r.bottom };
  }, id);
}

function holds(ring, box) {
  return ring.left <= box.left && ring.right >= box.right && ring.top <= box.top && ring.bottom >= box.bottom;
}

// The tour checked against the app as it is (29 December 2026): a ring is round the buttons its
// words name and no other menu's, and what the words say a menu holds is in that menu.
test('at 1366 each ring is round the buttons its step names: Overflow with Sources, Tools alone, Settings, File and Publish… together', async function () {
  var s = await firstRun('light', SIZES[0]);
  try {
    var overflow = await stepAt(s.page, 'overflowToggleBtn', false);
    assert.ok(holds(overflow.ring, await boxOf(s.page, 'sourcesToggleBtn')), 'Sources is in Overflow\'s ring');
    var tools = await stepAt(s.page, 'toolsMenuBtn', false);
    assert.equal(tools.title, 'Tools');
    for (var other of ['fileMenuBtn', 'settingsBtn', 'chromeToggleBtn']) {
      assert.ok(!overlaps(tools.ring, await boxOf(s.page, other)), 'the ring round Tools leaves ' + other + ' out');
    }
    var publish = await stepAt(s.page, 'publishModalBtn', false);
    for (var named of ['settingsBtn', 'fileMenuBtn', 'publishModalBtn']) {
      assert.ok(holds(publish.ring, await boxOf(s.page, named)), named + ' is in the ring');
    }
    assert.ok(!overlaps(publish.ring, await boxOf(s.page, 'toolsMenuBtn')), 'and Tools is not');
    assert.match(publish.words, /Settings holds themes and shortcuts\./);
    assert.deepEqual(s.errors, []);
  } finally {
    await s.context.close();
  }
});

/** The words of whatever `opener` opens, as shown. */
async function wordsOf(page, opener, panel, touch) {
  await press(page, opener, touch);
  await page.waitForSelector(panel + ':not(.wo-hidden)');
  return page.evaluate(function (p) { return document.querySelector(p).innerText; }, panel);
}

test('what the steps say Tools, the view switch and Publish… hold is there, at 1366', async function () {
  var s = await firstRun('light', SIZES[0]);
  try {
    await s.page.click('#tourSkipBtn');
    assert.match(await s.page.evaluate(function () { return document.getElementById('viewModeSwitch').innerText; }), /Write\s+Edits\s+Review\s+Board/);
    var tools = await wordsOf(s.page, '#toolsMenuBtn', '#toolsMenu', false);
    ['Time-Lapse', 'Read aloud', 'Find…', 'INSERT', 'Image…', 'Table', 'Drawing…', 'Citation…', 'HELP', 'Tour of the controls'].forEach(function (item) {
      assert.ok(tools.toUpperCase().indexOf(item.toUpperCase()) !== -1, 'Tools holds ' + item);
    });
    await s.page.keyboard.press('Escape');
    var publish = await wordsOf(s.page, '#publishModalBtn', '#publishModal', false);
    ['Copy the text', 'Save a file', 'Your blog', 'LinkedIn', 'still open'].forEach(function (item) {
      assert.ok(publish.toUpperCase().indexOf(item.toUpperCase()) !== -1, 'Publish… has ' + item);
    });
    assert.deepEqual(s.errors, []);
  } finally {
    await s.context.close();
  }
});

[SIZES[2], SIZES[3]].forEach(function (size) {
  test('at ' + size.name + ' what the steps say More holds is in More, and Sources is a tab of Overflow\'s panel', async function () {
    var s = await firstRun('light', size);
    try {
      var more = await stepAt(s.page, 'mobileMoreBtn', true);
      assert.match(more.words, /Board/, 'the views step names the Board');
      await s.page.tap('#tourNextBtn');
      var said = more.words + ' ' + (await stepAt(s.page, 'mobileMoreBtn', true)).words + ' ';
      await s.page.tap('#tourNextBtn');
      said += (await stepAt(s.page, 'mobileMoreBtn', true)).words;
      assert.doesNotMatch(said, /\bFind\b|Tools holds|File opens/, 'nothing More doesn\'t hold, by the names it has there');
      await s.page.tap('#tourSkipBtn');
      var sheet = await wordsOf(s.page, '#mobileMoreBtn', '#mobileActions', true);
      ['Write', 'Edits', 'Review', 'Board', 'Time-Lapse', 'Read aloud', 'Focus mode', 'Insert', 'Image…', 'Equation', 'Drawing…', 'Open, save & export', 'Publish', 'Settings', 'Help'].forEach(function (item) {
        assert.ok(sheet.toUpperCase().indexOf(item.toUpperCase()) !== -1, 'More holds ' + item);
        if (!/^(Write|Edits|Review|Image…|Drawing…)$/.test(item)) assert.ok(said.toUpperCase().indexOf(item.toUpperCase()) !== -1, 'and a step names ' + item);
      });
      assert.doesNotMatch(sheet, /Find/);
      await s.page.keyboard.press('Escape');
      var overflowBtn = size.name === '390 × 844' ? '#mobileBarOverflowBtn' : '#overflowToggleBtn';
      assert.match(await wordsOf(s.page, overflowBtn, '#overflowDrawer', true), /Sources/);
      assert.deepEqual(s.errors, []);
    } finally {
      await s.context.close();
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
