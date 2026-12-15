'use strict';

// Slice U18 (issue #21, the owner's decision of 15 December 2026, option B): on a phone (640 px or
// narrower) in Midnight blue's focus mode, the view dots and M↓ sit in the top row between the
// count and "Leave ×": the count reads "162 w" (the full words and characters in its title and
// accessible name) and "Leave focus ×" reads "Leave ×" (its accessible name unchanged). Each is a
// 44 px target, on screen, and none overlaps another, the count or the keyboard icon; with Skim
// view on, its fourth dot fits too. Wider screens are unchanged. WRITE_ON_CHROMIUM names a
// Chromium binary when Playwright's own build isn't installed.
var test = require('node:test');
var assert = require('node:assert/strict');
var fs = require('node:fs');
var http = require('node:http');
var path = require('node:path');
var chromium = require('playwright').chromium;
var withoutTour = require('./helpers/no-tour.js').withoutTour;

var HTML = path.resolve(__dirname, '..', 'write_on.html');
var PHONES = [
  { name: '390×844', viewport: { width: 390, height: 844 } },
  { name: '360×780', viewport: { width: 360, height: 780 } }
];
var TARGET = 44;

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
  browser = withoutTour(await chromium.launch({ executablePath: process.env.WRITE_ON_CHROMIUM || undefined }));
});

test.after(async function () {
  if (browser) await browser.close();
  if (server) server.close();
});

/** The app at a viewport in Midnight blue's focus mode, by touch on a phone unless device says otherwise. */
async function focusAt(viewport, device) {
  var context = await browser.newContext(Object.assign({ viewport: viewport, hasTouch: true, isMobile: true }, device || {}));
  await context.addInitScript(function () {
    if (!localStorage.getItem('writeon_settings_v1')) localStorage.setItem('writeon_settings_v1', JSON.stringify({ theme: 'jason-midnight' }));
  });
  var page = await context.newPage();
  var errors = [];
  page.on('pageerror', function (err) { errors.push(err.message); });
  await page.goto(baseUrl);
  await page.waitForSelector('.wo-editable');
  await page.evaluate(function () {
    window.WriteOnApp.toggleLabDrawer(false);
    document.getElementById('chromeToggleBtn').click();
  });
  await page.waitForSelector('#minimalHud:not(.wo-hidden)');
  await page.evaluate(function () { return document.fonts.ready.then(function () { return true; }); });
  await page.waitForFunction(function () {
    return document.getAnimations().every(function (a) { return a.playState !== 'running'; });
  });
  return { context: context, page: page, errors: errors };
}

/** The top row's boxes, what the count and the leave button read, and how they are named. */
function topRow(page) {
  return page.evaluate(function () {
    function box(id) {
      var r = document.getElementById(id).getBoundingClientRect();
      return { id: id, left: r.left, top: r.top, right: r.right, bottom: r.bottom, width: r.width, height: r.height };
    }
    function shown(node) {
      var s = getComputedStyle(node);
      return s.display !== 'none' && s.visibility !== 'hidden' && node.getClientRects().length > 0;
    }
    var count = document.getElementById('minCountText');
    var leave = document.getElementById('minExpandChromeBtn');
    var after = getComputedStyle(count, '::after').content;
    return {
      width: innerWidth,
      height: innerHeight,
      scrollWidth: document.documentElement.scrollWidth,
      views: shown(document.getElementById('minMidViews')),
      marks: box('minMarksBtn'),
      source: box('minSourceBtn'),
      leave: box('minExpandChromeBtn'),
      keys: box('minPaletteBtn'),
      count: box('minCountText'),
      countShown: after && after !== 'none' && after !== 'normal' ? after.replace(/^"|"$/g, '') : count.textContent,
      countText: count.textContent,
      countLabel: count.getAttribute('aria-label') || count.textContent,
      countTitle: count.title,
      leaveShown: leave.innerText.replace(/\s+/g, ' ').trim(),
      leaveLabel: leave.getAttribute('aria-label'),
      dots: document.querySelectorAll('#minMarksBtn .wo-mid-dot').length
    };
  });
}

function overlaps(a, b) {
  return a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;
}

function onScreen(r, row) {
  return r.left >= 0 && r.top >= 0 && r.right <= row.width && r.bottom <= row.height;
}

function assertRow(row, where) {
  assert.ok(row.views, where + 'the view dots and M↓ are shown');
  ['marks', 'source'].forEach(function (k) {
    var r = row[k];
    assert.ok(onScreen(r, row), where + k + ' is inside the viewport: ' + JSON.stringify(r));
    assert.ok(r.width >= TARGET && r.height >= TARGET, where + k + ' is a 44 px target: ' + r.width + '×' + r.height);
    ['leave', 'keys', 'count'].forEach(function (o) {
      assert.ok(!overlaps(r, row[o]), where + k + ' is clear of ' + o + ': ' + JSON.stringify([r, row[o]]));
    });
  });
  assert.ok(!overlaps(row.marks, row.source), where + 'the dots and M↓ apart');
  assert.ok(row.marks.left >= row.count.right, where + 'the dots start after the count');
  assert.ok(row.source.right <= row.leave.left, where + 'M↓ ends before "Leave ×"');
  assert.ok(!overlaps(row.leave, row.keys), where + '"Leave ×" is clear of the keyboard icon');
  assert.ok(row.leave.height >= TARGET, where + '"Leave ×" stays a 44 px target');
  assert.ok(row.scrollWidth <= row.width, where + 'no sideways scroll');
}

PHONES.forEach(function (phone) {
  test('Midnight focus mode at ' + phone.name + ': the dots and M↓ in the top row between "162 w" and "Leave ×", 44 px and clear of each other', async function () {
    var s = await focusAt(phone.viewport);
    try {
      var row = await topRow(s.page);
      var where = phone.name + ': ';
      assertRow(row, where);
      assert.match(row.countShown, /^\d+ w$/, where + 'the count is short: ' + row.countShown);
      assert.match(row.countLabel, /^\d+ words \d+ chars$/, where + 'its accessible name is the full count');
      assert.equal(row.countTitle, row.countLabel, where + 'and so is its title, shown on hover');
      assert.equal(row.countShown, row.countLabel.split(' ')[0] + ' w', where + 'the same number of words');
      assert.equal(row.leaveShown, 'Leave ×', where + 'the leave button is short');
      assert.equal(row.leaveLabel, 'Leave focus mode', where + 'its accessible name unchanged');
      assert.deepEqual(s.errors, []);
    } finally {
      await s.context.close();
    }
  });

  test('Midnight focus mode at ' + phone.name + ': with Skim view on, its fourth dot fits the row too', async function () {
    var s = await focusAt(phone.viewport);
    try {
      await s.page.evaluate(function () {
        var box = document.getElementById('settingSkimView');
        box.checked = true;
        box.dispatchEvent(new Event('change', { bubbles: true }));
        window.WriteOnApp.setViewMode('skim');
      });
      var row = await topRow(s.page);
      assert.equal(row.dots, 4);
      assertRow(row, phone.name + ', Skim: ');
      assert.deepEqual(s.errors, []);
    } finally {
      await s.context.close();
    }
  });
});

test('wider than a phone, the top row is as it was: the full count, "Leave focus ×", the dots where they were', async function () {
  var s = await focusAt({ width: 820, height: 1180 }, { isMobile: false });
  try {
    var row = await topRow(s.page);
    assert.match(row.countShown, /^\d+ words \d+ chars$/, 'the full count: ' + row.countShown);
    assert.match(row.countTitle, /^View: /, 'its title still names the view');
    assert.equal(row.leaveShown, 'Leave focus ×');
    assert.ok(Math.abs(row.marks.top - 24) < 1, 'the dots 24 px down, as U17 left them: ' + row.marks.top);
    assert.deepEqual(s.errors, []);
  } finally {
    await s.context.close();
  }
});

// Slice U19 (the owner's decision of 15 December 2026): on a phone, a tap on "162 w" shows the
// full count briefly, as a toast on screen, and leaves the view as it was (the dots step it).
test('Midnight focus mode at 390×844: a tap on the count shows the full count and keeps the view', async function () {
  var s = await focusAt(PHONES[0].viewport);
  try {
    var before = await s.page.evaluate(function () {
      return { cls: document.documentElement.className, mode: document.getElementById('minMarksBtn').getAttribute('data-mode') };
    });
    await s.page.tap('#minCountText');
    var toast = s.page.locator('#toastContainer .wo-toast').last();
    await toast.waitFor({ state: 'visible' });
    var shown = await toast.evaluate(function (t) {
      var r = t.getBoundingClientRect();
      return { text: t.textContent, left: r.left, top: r.top, right: r.right, bottom: r.bottom, width: innerWidth, height: innerHeight };
    });
    assert.match(shown.text, /^\d+ words?, \d+ characters?$/, 'the full count: ' + shown.text);
    assert.ok(onScreen(shown, shown), 'the toast is on screen: ' + JSON.stringify(shown));
    var label = await s.page.getAttribute('#minCountText', 'aria-label');
    assert.equal(shown.text.replace(',', '').replace('characters', 'chars').replace(/character$/, 'char'), label, 'the same count its accessible name reads');
    var after = await s.page.evaluate(function () {
      return { cls: document.documentElement.className, mode: document.getElementById('minMarksBtn').getAttribute('data-mode') };
    });
    assert.deepEqual(after, before, 'the view is unchanged');
    assert.deepEqual(s.errors, []);
  } finally {
    await s.context.close();
  }
});
