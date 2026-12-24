'use strict';

// The More sheet and the Time-Lapse slider, slice U6 of the UI slices (issue #21, owner's decision
// of 13 December 2026), in real Chromium. The sheet's entries are in full ink (--wo-ink), weight
// 500, 16 px; its group titles stay small grey capitals (--wo-ink-soft) at 4.5:1 or better against
// the sheet, with a --wo-border hairline above each title after the first. Midnight blue's own soft
// ink is 4.12:1 on the sheet, so there the titles take the lighter soft ink Settings already uses
// in that theme (L1), #958c96. Every range input on the
// page, the Time-Lapse slider among them, takes the theme's accent, never the browser's blue.
var test = require('node:test');
var assert = require('node:assert/strict');
var staticPage = require('./helpers/chromium.js').staticPage;

var app = staticPage();

var PHONE = { width: 390, height: 844 };
var TABLET = { width: 820, height: 1180 };
var THEMES = ['light', 'dark', 'jason-midnight', 'gwilym-light', 'gwilym-dark'];
var MIDNIGHT_TITLE_INK = 'rgb(149, 140, 150)'; // #958c96, Settings' soft ink in Midnight blue



/** The app in this theme at this size, with the More sheet open. */
async function openMore(theme, viewport) {
  var context = await app.browser.newContext({ viewport: viewport });
  await context.addInitScript(function (t) {
    if (!localStorage.getItem('writeon_settings_v1')) localStorage.setItem('writeon_settings_v1', JSON.stringify({ theme: t }));
  }, theme);
  var page = await context.newPage();
  var errors = [];
  page.on('pageerror', function (err) { errors.push(err.message); });
  await page.goto(app.baseUrl);
  await page.waitForSelector('.wo-editable');
  await page.click('#mobileMoreBtn');
  await page.waitForSelector('#mobileActions:not(.wo-hidden)');
  return { context: context, page: page, errors: errors };
}

/** What the sheet's entries and titles look like, and the tokens they should match. */
function lookAtSheet(page) {
  return page.evaluate(function () {
    function rgb(c) { return (c.match(/[\d.]+/g) || []).slice(0, 4).map(Number); }
    function lum(c) {
      return rgb(c).slice(0, 3).map(function (v) { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); })
        .reduce(function (sum, v, i) { return sum + v * [0.2126, 0.7152, 0.0722][i]; }, 0);
    }
    function contrast(a, b) { var x = lum(a), y = lum(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); }
    function background(n) {
      for (var at = n; at; at = at.parentElement) {
        var c = getComputedStyle(at).backgroundColor;
        var parts = rgb(c);
        if (parts.length && (parts.length < 4 || parts[3] > 0)) return c;
      }
      return 'rgb(255, 255, 255)';
    }
    var sheet = document.getElementById('mobileActions');
    function token(name) {
      var probe = document.createElement('span');
      probe.style.color = 'var(' + name + ')';
      sheet.appendChild(probe);
      var c = getComputedStyle(probe).color;
      probe.remove();
      return c;
    }
    var entries = Array.prototype.slice.call(sheet.querySelectorAll('.wo-btn-plain')).filter(function (b) { return b.offsetParent; });
    var labels = Array.prototype.slice.call(sheet.querySelectorAll('.wo-mobile-group-label'));
    var columns = getComputedStyle(sheet).gridTemplateColumns.split(' ').length;
    return {
      ink: token('--wo-ink'),
      inkSoft: token('--wo-ink-soft'),
      border: token('--wo-border'),
      columns: columns,
      entries: entries.map(function (b) {
        var s = getComputedStyle(b);
        return { id: b.id, color: s.color, weight: s.fontWeight, size: parseFloat(s.fontSize) };
      }),
      labels: labels.map(function (l, i) {
        var s = getComputedStyle(l);
        return {
          text: l.textContent,
          first: i === 0,
          color: s.color,
          transform: s.textTransform,
          size: parseFloat(s.fontSize),
          borderWidth: parseFloat(s.borderTopWidth),
          borderStyle: s.borderTopStyle,
          borderColor: s.borderTopColor,
          paddingTop: parseFloat(s.paddingTop),
          marginTop: parseFloat(s.marginTop),
          contrast: contrast(s.color, background(l))
        };
      })
    };
  });
}

function checkSheet(look, where, theme) {
  var titleInk = theme === 'jason-midnight' ? MIDNIGHT_TITLE_INK : look.inkSoft;
  assert.equal(look.columns, 2, where + ': the sheet keeps its two columns');
  assert.ok(look.entries.length >= 6, where + ': the entries show');
  look.entries.forEach(function (e) {
    assert.equal(e.color, look.ink, where + ': ' + e.id + ' is in --wo-ink');
    assert.equal(e.weight, '500', where + ': ' + e.id + ' is weight 500');
    assert.equal(e.size, 16, where + ': ' + e.id + ' is 16 px');
  });
  assert.equal(look.labels.length, 5, where + ': five group titles (Help since slice T1)');
  look.labels.forEach(function (l) {
    assert.equal(l.color, titleInk, where + ': "' + l.text + '" is in the soft ink');
    assert.equal(l.transform, 'uppercase', where + ': "' + l.text + '" is in capitals');
    assert.ok(l.size < 12, where + ': "' + l.text + '" stays small');
    assert.ok(l.contrast >= 4.5, where + ': "' + l.text + '" is ' + l.contrast.toFixed(2) + ':1 against the sheet');
    if (l.first) {
      assert.equal(l.borderWidth, 0, where + ': no hairline above the first title');
      assert.equal(l.paddingTop, 0, where + ': the first title sits at the top');
    } else {
      assert.equal(l.borderWidth, 1, where + ': a 1 px hairline above "' + l.text + '"');
      assert.equal(l.borderStyle, 'solid', where + ': the hairline above "' + l.text + '" is solid');
      assert.equal(l.borderColor, look.border, where + ': the hairline above "' + l.text + '" is --wo-border');
      assert.equal(l.paddingTop, 12, where + ': 12 px between the hairline and "' + l.text + '"');
      assert.equal(l.marginTop, 4, where + ': 4 px above the hairline over "' + l.text + '"');
    }
  });
}

THEMES.forEach(function (theme) {
  test('the More sheet at 390 px in ' + theme + ': entries in full ink, titles legible, hairlines between groups', async function () {
    var app = await openMore(theme, PHONE);
    try {
      checkSheet(await lookAtSheet(app.page), theme + ' at 390 px', theme);
      assert.deepEqual(app.errors, []);
    } finally {
      await app.context.close();
    }
  });
});

test('the More sheet between 641 and 1099 px looks the same', async function () {
  for (var theme of ['light', 'jason-midnight']) {
    var app = await openMore(theme, TABLET);
    try {
      checkSheet(await lookAtSheet(app.page), theme + ' at 820 px', theme);
    } finally {
      await app.context.close();
    }
  }
});

THEMES.forEach(function (theme) {
  test('every range input, the Time-Lapse slider among them, takes the accent in ' + theme, async function () {
    var app = await openMore(theme, PHONE);
    try {
      var found = await app.page.evaluate(function () {
        var probe = document.createElement('span');
        probe.style.color = 'var(--wo-accent)';
        document.body.appendChild(probe);
        var accent = getComputedStyle(probe).color;
        probe.remove();
        return {
          accent: accent,
          ranges: Array.prototype.slice.call(document.querySelectorAll('input[type="range"]')).map(function (r) {
            return { id: r.id, accent: getComputedStyle(r).accentColor };
          })
        };
      });
      assert.ok(found.ranges.some(function (r) { return r.id === 'timelapseRange'; }), 'the Time-Lapse slider is on the page');
      found.ranges.forEach(function (r) {
        assert.equal(r.accent, found.accent, theme + ': #' + r.id + ' takes --wo-accent');
      });
    } finally {
      await app.context.close();
    }
  });
});

// ED-17 B (stream #259, the owner's choice of 24 December 2026): with a mouse on a touch device (an
// iPad with a trackpad, a touch-screen laptop in a narrow window) a click on More opened nothing.
// The press changed html[data-pointer] from touch to fine, the bar's 44 px targets shrank under the
// pointer, More moved 28 px, and the click landed on the bar. The layout now follows the pointer
// only once the press is over.
[{ width: 390, height: 844 }, { width: 768, height: 1024 }, { width: 1150, height: 800 }].forEach(function (viewport) {
  test('with a mouse on a touch device at ' + viewport.width + ' px, a click on More opens the sheet, and a tap after it closes it', async function () {
    var context = await app.browser.newContext({ viewport: viewport, hasTouch: true, isMobile: viewport.width < 1000 });
    var page = await context.newPage();
    var errors = [];
    page.on('pageerror', function (err) { errors.push(err.message); });
    try {
      await page.goto(app.baseUrl);
      await page.waitForSelector('.wo-editable');
      assert.equal(await page.getAttribute('html', 'data-pointer'), 'touch', 'a touch device starts laid out for touch');
      var more = await page.locator('#mobileMoreBtn').boundingBox();
      // A real mouse click at More's place: down, up and click where the button was when pressed.
      await page.mouse.click(more.x + more.width / 2, more.y + more.height / 2);
      assert.equal(await page.getAttribute('#mobileMoreBtn', 'aria-expanded'), 'true', 'the click opens the sheet');
      assert.equal(await page.isVisible('#mobileActions'), true);
      assert.equal(await page.getAttribute('html', 'data-pointer'), 'fine', 'and the page is laid out for the mouse afterwards');
      // And back: a finger on More, wherever the mouse's layout has put it, closes the sheet.
      var now = await page.locator('#mobileMoreBtn').boundingBox();
      await page.touchscreen.tap(now.x + now.width / 2, now.y + now.height / 2);
      assert.equal(await page.getAttribute('#mobileMoreBtn', 'aria-expanded'), 'false', 'the tap lands on More too');
      assert.equal(await page.getAttribute('html', 'data-pointer'), 'touch');
      // The other buttons of the bar were missed in the same way: the Library's, with the mouse again.
      var lib = await page.locator('#draftsMenuBtn').boundingBox();
      await page.mouse.click(lib.x + lib.width / 2, lib.y + lib.height / 2);
      await page.waitForSelector('#draftsSidebar:not(.wo-hidden)');
      assert.deepEqual(errors, []);
    } finally {
      await context.close();
    }
  });
});
