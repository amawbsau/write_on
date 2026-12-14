'use strict';

// Slice U12 (issue #21, the owner's option D of 14 December 2026), in Chromium: the save status
// moves into the pen nib. At 1366 px with a mouse and at 1180, 820 and 390 px by touch, in all five
// themes: the nib shows in the bar (a 44 px target by touch); while all is well it is the logo as
// it was, with no dot beside the title; when a save fails it sits on a filled danger tile that
// stands out from the bar, the nib on it at 3:1 or more, the wave broken. Its focus ring shows on
// keyboard focus only; a tap opens its popout and Esc closes it; the bar still fits at 390 and in
// Slide Over at 320. WRITE_ON_CHROMIUM names a Chromium binary when Playwright's own isn't installed.
var test = require('node:test');
var assert = require('node:assert/strict');
var fs = require('node:fs');
var http = require('node:http');
var path = require('node:path');
var chromium = require('playwright').chromium;
var withoutTour = require('./helpers/no-tour.js').withoutTour;

var HTML = path.resolve(__dirname, '..', 'write_on.html');
var THEMES = ['light', 'dark', 'jason-midnight', 'gwilym-light', 'gwilym-dark'];
var PLACES = [
  { name: 'desktop', viewport: { width: 1366, height: 800 }, touch: false },
  { name: 'iPad landscape', viewport: { width: 1180, height: 820 }, touch: true },
  { name: 'iPad upright', viewport: { width: 820, height: 1180 }, touch: true },
  { name: 'phone', viewport: { width: 390, height: 844 }, touch: true }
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
  browser = withoutTour(await chromium.launch({ executablePath: process.env.WRITE_ON_CHROMIUM || undefined }));
});

test.after(async function () {
  if (browser) await browser.close();
  if (server) server.close();
});

async function open(theme, place) {
  var context = await browser.newContext({ viewport: place.viewport, hasTouch: place.touch, isMobile: place.touch && place.viewport.width < 640 });
  var page = await context.newPage();
  var errors = [];
  page.on('pageerror', function (err) { errors.push(err.message); });
  await page.addInitScript(function (t) {
    if (!localStorage.getItem('writeon_settings_v1')) localStorage.setItem('writeon_settings_v1', JSON.stringify({ theme: t }));
  }, theme);
  await page.goto(baseUrl);
  await page.waitForSelector('.wo-editable');
  await page.evaluate(function () { return window.WriteOnApp.getState().recoveryReady; });
  return { context: context, page: page, errors: errors };
}

/** Every save from now on fails, then a keystroke asks for one. */
async function failSaves(page) {
  await page.evaluate(function () {
    Storage.prototype.setItem = function () { throw new DOMException('full', 'QuotaExceededError'); };
    IDBObjectStore.prototype.put = function () { throw new DOMException('full', 'QuotaExceededError'); };
  });
  await page.click('.wo-block[data-type="p"] .wo-editable');
  await page.keyboard.type('!');
  await page.waitForFunction(function () { return document.getElementById('saveNib').getAttribute('data-look') === 'needs'; });
}

/** How the nib is drawn now: its box, its parts' colours and contrasts, and the bar behind it. */
function nibLook(page) {
  return page.evaluate(function () {
    function rgba(c) {
      var v = (c.replace(/^color\(srgb/, '').match(/[\d.]+/g) || []).map(Number);
      var k = /^color\(srgb/.test(c) ? 255 : 1;
      return [v[0] * k, v[1] * k, v[2] * k, v.length > 3 ? v[3] : 1];
    }
    function over(top, under) { return top.slice(0, 3).map(function (v, i) { return v * top[3] + under[i] * (1 - top[3]); }).concat([1]); }
    function lum(c) {
      return c.slice(0, 3).map(function (v) { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); })
        .reduce(function (sum, v, i) { return sum + v * [0.2126, 0.7152, 0.0722][i]; }, 0);
    }
    function contrast(a, b) { var x = lum(a), y = lum(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); }
    function background(node) {
      var layers = [];
      for (var n = node; n; n = n.parentElement) layers.push(rgba(getComputedStyle(n).backgroundColor));
      return layers.reverse().reduce(function (under, layer) { return over(layer, under); }, [255, 255, 255, 1]);
    }
    var nib = document.getElementById('saveNib');
    var r = nib.getBoundingClientRect();
    var bar = document.querySelector('.wo-topbar').getBoundingClientRect();
    var tile = background(nib);
    var behind = background(nib.parentElement);
    var part = function (sel) { return nib.querySelector(sel); };
    var shown = function (sel) { return getComputedStyle(part(sel)).display !== 'none'; };
    var status = document.getElementById('saveStatus').getBoundingClientRect();
    return {
      look: nib.getAttribute('data-look'),
      visible: nib.checkVisibility(),
      w: r.width,
      h: r.height,
      inBar: r.top >= bar.top - 1 && r.bottom <= bar.bottom + 1 && r.left >= 0 && r.right <= innerWidth,
      markH: part('svg').getBoundingClientRect().height,
      buttonBg: getComputedStyle(nib).backgroundColor,
      nibFill: getComputedStyle(part('.wo-brand-nib')).fill,
      logoInk: getComputedStyle(nib.parentElement).color,
      wave: shown('.wo-brand-wave'),
      dots: shown('.wo-brand-dot'),
      zigzag: shown('.wo-nib-zigzag'),
      tileOnBar: contrast(tile, behind),
      nibOnTile: contrast(rgba(getComputedStyle(part('.wo-brand-nib')).fill), tile),
      capOnTile: contrast(rgba(getComputedStyle(part('.wo-brand-cap')).stroke), tile),
      zigzagOnTile: contrast(rgba(getComputedStyle(part('.wo-nib-zigzag')).stroke), tile),
      statusBox: { w: status.width, h: status.height }
    };
  });
}

PLACES.forEach(function (place) {
  test('at ' + place.viewport.width + ' px (' + place.name + ') the nib is the logo while all is well and a lit danger tile when the writer is needed, in all five themes', async function () {
    for (var t = 0; t < THEMES.length; t += 1) {
      var s = await open(THEMES[t], place);
      var label = THEMES[t] + ' at ' + place.viewport.width + ' px';
      try {
        await s.page.click('.wo-block[data-type="p"] .wo-editable');
        await s.page.keyboard.type(' More.');
        await s.page.waitForFunction(function () { return /^Saved/.test(document.getElementById('saveStatus').textContent); });
        var calm = await nibLook(s.page);
        assert.equal(calm.look, 'calm', label);
        assert.ok(calm.visible && calm.inBar, label + ': the nib shows, in the bar: ' + JSON.stringify(calm));
        if (place.touch) assert.ok(calm.w >= 44 && calm.h >= 44, label + ': a 44 px target by touch: ' + calm.w + 'x' + calm.h);
        assert.ok(calm.markH >= 22 && calm.markH <= 28, label + ': the mark keeps its size: ' + calm.markH);
        assert.equal(calm.buttonBg, 'rgba(0, 0, 0, 0)', label + ': calm, no tile behind the logo');
        assert.equal(calm.nibFill, calm.logoInk, label + ': the nib in the logo\'s ink');
        assert.deepEqual([calm.wave, calm.dots, calm.zigzag], [true, true, false], label + ': the wave and dots, as the logo has them');
        assert.ok(calm.statusBox.w <= 1 && calm.statusBox.h <= 1, label + ': the old dot is gone: ' + JSON.stringify(calm.statusBox));

        await failSaves(s.page);
        var needs = await nibLook(s.page);
        assert.ok(needs.tileOnBar >= 3, label + ': the tile stands out from the bar at 3:1: ' + needs.tileOnBar.toFixed(2));
        assert.ok(needs.nibOnTile >= 3, label + ': the nib on the tile at 3:1: ' + needs.nibOnTile.toFixed(2));
        assert.ok(needs.capOnTile >= 3, label + ': its cap too: ' + needs.capOnTile.toFixed(2));
        assert.ok(needs.zigzagOnTile >= 3, label + ': and the broken wave: ' + needs.zigzagOnTile.toFixed(2));
        assert.deepEqual([needs.wave, needs.dots, needs.zigzag], [false, false, true], label + ': the wave broken, the dots gone');
        assert.deepEqual([needs.w, needs.h], [calm.w, calm.h], label + ': the nib keeps its size, so nothing moves');
        assert.ok(needs.statusBox.w > 40, label + ': the problem\'s words show beside the title');
        assert.deepEqual(s.errors, [], label);
      } finally {
        await s.context.close();
      }
    }
  });
});

test('the nib\'s focus ring shows on keyboard focus only, and its popout opens on focus, closing with Esc', async function () {
  var s = await open('light', PLACES[0]);
  try {
    await s.page.click('#saveNib');
    var clicked = await s.page.$eval('#saveNib', function (n) { return getComputedStyle(n).outlineStyle; });
    assert.equal(clicked, 'none', 'no ring after a click');
    await s.page.click('#docTitleInput');
    await s.page.keyboard.press('Shift+Tab');
    var keyed = await s.page.evaluate(function () {
      return { id: document.activeElement.id, ring: getComputedStyle(document.activeElement).outlineStyle,
        tip: getComputedStyle(document.getElementById('saveStatusTip')).display };
    });
    assert.deepEqual(keyed, { id: 'saveNib', ring: 'solid', tip: 'block' }, 'a ring and the popout on keyboard focus');
    await s.page.keyboard.press('Escape');
    assert.equal(await s.page.$eval('#saveStatusTip', function (n) { return getComputedStyle(n).display; }), 'none', 'Esc closes it');
    assert.deepEqual(s.errors, []);
  } finally {
    await s.context.close();
  }
});

test('by touch a tap on the nib opens its popout with the status, and a tap outside closes it', async function () {
  var s = await open('gwilym-light', PLACES[3]);
  try {
    await s.page.tap('#saveNib');
    var tip = await s.page.$eval('#saveStatusTip', function (n) {
      var r = n.getBoundingClientRect();
      return { shown: getComputedStyle(n).display, text: n.firstChild && n.firstChild.textContent, inside: r.left >= 0 && r.right <= innerWidth };
    });
    assert.equal(tip.shown, 'block', 'a tap shows the popout');
    assert.match(tip.text, /^Saved/, 'it says the status');
    assert.ok(tip.inside, 'on screen');
    await s.page.tap('.wo-block[data-type="p"] .wo-editable');
    assert.equal(await s.page.$eval('#saveStatusTip', function (n) { return getComputedStyle(n).display; }), 'none', 'a tap outside closes it');
    assert.deepEqual(s.errors, []);
  } finally {
    await s.context.close();
  }
});

[{ width: 390, height: 844 }, { width: 320, height: 1024 }].forEach(function (viewport) {
  test('at ' + viewport.width + ' px the top bar still fits with the nib, and the title keeps its room', async function () {
    var s = await open('light', { viewport: viewport, touch: true });
    try {
      var fit = await s.page.evaluate(function () {
        var shown = Array.prototype.filter.call(document.querySelectorAll('.wo-topbar button, .wo-topbar input'), function (n) { return n.checkVisibility(); });
        return {
          outside: shown.filter(function (n) { var r = n.getBoundingClientRect(); return r.left < 0 || r.right > innerWidth; }).map(function (n) { return n.id; }),
          title: document.getElementById('docTitleInput').getBoundingClientRect().width,
          scroll: document.documentElement.scrollWidth <= innerWidth
        };
      });
      assert.deepEqual(fit.outside, [], 'every control of the bar on screen');
      assert.ok(fit.title >= 72, 'the title keeps a 72 px target or more: ' + fit.title);
      assert.equal(fit.scroll, true, 'no sideways scroll');
      assert.deepEqual(s.errors, []);
    } finally {
      await s.context.close();
    }
  });
});
