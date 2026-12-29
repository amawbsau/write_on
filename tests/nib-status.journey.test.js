'use strict';

// Slice U12 (issue #21, the owner's option D of 14 December 2026), in Chromium: the save status
// moves into the pen nib. At 1366 px with a mouse and at 1180, 820 and 390 px by touch, in every
// theme: the nib shows in the bar (a 44 px target by touch); while all is well it is the logo as
// it was, with no dot beside the title. From 28 December 2026 (the owner's N2 and X1, which replace
// option D's lit tile): when a save fails there is no tile; the line goes and a red exclamation mark
// stands in the nib's slit, its dot under the point, at 3:1 or more against the nib and the bar,
// the nib itself in the theme's full ink. In every theme. Its focus ring shows on
// keyboard focus only; a tap opens its popout and Esc closes it; the bar still fits at 390 and in
// Slide Over at 320. WRITE_ON_CHROMIUM names a Chromium binary when Playwright's own isn't installed.
var test = require('node:test');
var assert = require('node:assert/strict');
var staticPage = require('./helpers/chromium.js').staticPage;

var app = staticPage();

var THEMES = ['light', 'dark', 'jason-midnight', 'gwilym-light', 'gwilym-dark', 'fizzy-light', 'fizzy-dark', 'tock-light', 'tock-dark'];
var PLACES = [
  { name: 'desktop', viewport: { width: 1366, height: 800 }, touch: false },
  { name: 'iPad landscape', viewport: { width: 1180, height: 820 }, touch: true },
  { name: 'iPad upright', viewport: { width: 820, height: 1180 }, touch: true },
  { name: 'phone', viewport: { width: 390, height: 844 }, touch: true }
];



async function open(theme, place) {
  var context = await app.browser.newContext({ viewport: place.viewport, hasTouch: place.touch, isMobile: place.touch && place.viewport.width < 640 });
  var page = await context.newPage();
  var errors = [];
  page.on('pageerror', function (err) { errors.push(err.message); });
  await page.addInitScript(function (t) {
    if (!localStorage.getItem('writeon_settings_v1')) localStorage.setItem('writeon_settings_v1', JSON.stringify({ theme: t }));
  }, theme);
  await page.goto(app.baseUrl);
  await page.waitForSelector('.wo-editable');
  await page.evaluate(function () { return window.WriteOnApp.getState().recoveryReady; });
  return { context: context, page: page, errors: errors };
}

var START = { x: 6, y: 10 };

/** Every save from now on fails, then a keystroke asks for one (a tap by touch, as a finger would). */
async function failSaves(page, touch) {
  await page.evaluate(function () {
    Storage.prototype.setItem = function () { throw new DOMException('full', 'QuotaExceededError'); };
    IDBObjectStore.prototype.put = function () { throw new DOMException('full', 'QuotaExceededError'); };
  });
  // At the paragraph's first words: its middle may be a take's token, which takes no typing (and
  // moved when the line became about 70 characters, FW-08).
  if (touch) await page.tap('.wo-block[data-type="p"] .wo-editable', { position: START });
  else await page.click('.wo-block[data-type="p"] .wo-editable', { position: START });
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
      line: shown('.wo-brand-line'),
      bang: shown('.wo-nib-bang'),
      nibOnBar: contrast(rgba(getComputedStyle(part('.wo-brand-nib')).fill), behind),
      barOnNib: contrast(rgba(getComputedStyle(part('.wo-nib-bang path')).stroke), rgba(getComputedStyle(part('.wo-brand-nib')).fill)),
      dotOnBar: contrast(rgba(getComputedStyle(part('.wo-nib-bang circle')).fill), behind),
      oneRed: getComputedStyle(part('.wo-nib-bang path')).stroke === getComputedStyle(part('.wo-nib-bang circle')).fill,
      statusBox: { w: status.width, h: status.height }
    };
  });
}

PLACES.forEach(function (place) {
  test('at ' + place.viewport.width + ' px (' + place.name + ') the nib is the logo while all is well and carries a red exclamation mark when the writer is needed, in every theme', async function () {
    for (var t = 0; t < THEMES.length; t += 1) {
      var s = await open(THEMES[t], place);
      var label = THEMES[t] + ' at ' + place.viewport.width + ' px';
      try {
        // A finger taps (a click is a mouse, and the page then takes the touch sizes away).
        if (place.touch) await s.page.tap('.wo-block[data-type="p"] .wo-editable');
        else await s.page.click('.wo-block[data-type="p"] .wo-editable');
        await s.page.keyboard.type(' More.');
        await s.page.waitForFunction(function () { return /^Saved/.test(document.getElementById('saveStatus').textContent); });
        var calm = await nibLook(s.page);
        assert.equal(calm.look, 'calm', label);
        assert.ok(calm.visible && calm.inBar, label + ': the nib shows, in the bar: ' + JSON.stringify(calm));
        if (place.touch) assert.ok(calm.w >= 44 && calm.h >= 44, label + ': a 44 px target by touch: ' + calm.w + 'x' + calm.h);
        assert.ok(calm.markH >= 22 && calm.markH <= 28, label + ': the mark keeps its size: ' + calm.markH);
        assert.equal(calm.buttonBg, 'rgba(0, 0, 0, 0)', label + ': calm, no tile behind the logo');
        assert.equal(calm.nibFill, calm.logoInk, label + ': the nib in the logo\'s ink');
        assert.deepEqual([calm.line, calm.bang], [true, false], label + ': the nib and its line, no exclamation mark');
        assert.ok(calm.statusBox.w <= 1 && calm.statusBox.h <= 1, label + ': the old dot is gone: ' + JSON.stringify(calm.statusBox));

        await failSaves(s.page, place.touch);
        var needs = await nibLook(s.page);
        assert.equal(needs.buttonBg, 'rgba(0, 0, 0, 0)', label + ': no tile');
        assert.deepEqual([needs.line, needs.bang], [false, true], label + ': the line gives way to the exclamation mark');
        assert.ok(needs.oneRed, label + ': the bar and its dot in one colour');
        assert.ok(needs.barOnNib >= 3, label + ': the bar on the nib at 3:1: ' + needs.barOnNib.toFixed(2));
        assert.ok(needs.dotOnBar >= 3, label + ': the dot on the top bar at 3:1: ' + needs.dotOnBar.toFixed(2));
        assert.ok(needs.nibOnBar >= 4.5, label + ': the nib in full ink: ' + needs.nibOnBar.toFixed(2));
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
