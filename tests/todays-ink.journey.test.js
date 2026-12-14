'use strict';

// Today's Ink, slice U3 of the UI slices (issue #21), in real Chromium: the mark is a thin bar in
// the left margin, with no ticks at its ends, joined across neighbouring paragraphs, on screen at
// phone width, still (no animation), and at least 3:1 against the page in all five themes. Which
// paragraphs are marked is checked in jsdom (tests/todays-ink.e2e.test.js).
var test = require('node:test');
var assert = require('node:assert/strict');
var fs = require('node:fs');
var http = require('node:http');
var path = require('node:path');
var chromium = require('playwright').chromium;
var withoutTour = require('./helpers/no-tour.js').withoutTour;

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
  browser = withoutTour(await chromium.launch({ executablePath: process.env.WRITE_ON_CHROMIUM || undefined }));
});

test.after(async function () {
  if (browser) await browser.close();
  if (server) server.close();
});

/** The app in this theme on a new draft (all today's ink) of a heading, two paragraphs and a quote, Today's Ink on. */
async function openInked(theme, viewport, reducedMotion) {
  var context = await browser.newContext({ viewport: viewport, reducedMotion: reducedMotion || 'no-preference' });
  await context.addInitScript(function (t) {
    if (!localStorage.getItem('writeon_settings_v1')) localStorage.setItem('writeon_settings_v1', JSON.stringify({ theme: t }));
  }, theme);
  var page = await context.newPage();
  var errors = [];
  page.on('pageerror', function (err) { errors.push(err.message); });
  await page.goto(baseUrl);
  await page.waitForSelector('.wo-editable');
  await page.evaluate(function () { return window.WriteOnApp.getState().recoveryReady; });
  await page.evaluate(function () {
    var App = window.WriteOnApp;
    App.createNewDraft();
    var doc = App.getDoc();
    doc.blocks[1].variants[0] = 'The boats came in late, and the tide was already turning against them.';
    doc.blocks.push(window.WriteOnCore.createBlock('p', ['Nobody waited on the quay.']));
    doc.blocks.push(window.WriteOnCore.createBlock('quote', ['Gulls followed them in.'])); // a quote's bar too (U5)
    App.switchDraft(doc.id);
    App.toggleTodaysInk(true);
  });
  return { context: context, page: page, errors: errors };
}

function lookAtBars(page) {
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
    var nodes = Array.prototype.slice.call(document.querySelectorAll('#editorContainer .wo-block'));
    return nodes.map(function (n, i) {
      var bar = getComputedStyle(n, '::after');
      var box = n.getBoundingClientRect();
      var next = nodes[i + 1] ? nodes[i + 1].getBoundingClientRect() : null;
      var bottom = parseFloat(bar.bottom);
      return {
        content: bar.content,
        width: parseFloat(bar.width),
        ticks: parseFloat(bar.borderTopWidth) + parseFloat(bar.borderBottomWidth) + parseFloat(bar.borderLeftWidth),
        left: box.left + parseFloat(bar.left),
        right: box.left + parseFloat(bar.left) + parseFloat(bar.width),
        textLeft: n.querySelector('.wo-editable').getBoundingClientRect().left,
        reachesNext: next ? box.bottom - bottom >= next.top : null,
        contrast: contrast(bar.backgroundColor, background(n)),
        animation: bar.animationName,
        transition: bar.transitionDuration
      };
    });
  });
}

test('in all five themes, Today’s Ink is a thin bar in the margin, joined across paragraphs, at least 3:1 against the page', async function () {
  for (var t = 0; t < THEMES.length; t += 1) {
    var s = await openInked(THEMES[t], DESKTOP);
    try {
      var bars = await lookAtBars(s.page);
      assert.equal(bars.length, 4, THEMES[t] + ': a heading and three paragraphs');
      bars.forEach(function (b, i) {
        var where = THEMES[t] + ', block ' + i + ': ';
        assert.equal(b.content, '""', where + 'a bar is drawn');
        assert.ok(b.width >= 2 && b.width <= 4, where + 'the bar is thin: ' + b.width);
        assert.equal(b.ticks, 0, where + 'no ticks or bracket at its ends');
        assert.ok(b.right <= b.textLeft, where + 'the bar is in the margin, left of the text');
        assert.ok(b.contrast >= 3, where + 'the bar is 3:1 against the page: ' + b.contrast.toFixed(2));
        if (b.reachesNext !== null) assert.equal(b.reachesNext, true, where + 'the bar joins the next paragraph’s');
      });
      assert.deepEqual(s.errors, []);
    } finally {
      await s.context.close();
    }
  }
});

test('on a phone, with reduced motion, the bar is on screen and still', async function () {
  var s = await openInked('light', PHONE, 'reduce');
  try {
    var bars = await lookAtBars(s.page);
    bars.forEach(function (b, i) {
      assert.ok(b.left >= 0, 'block ' + i + ': the bar is on screen: ' + b.left);
      assert.equal(b.animation, 'none', 'block ' + i + ': no animation');
      assert.ok(parseFloat(b.transition) < 0.02, 'block ' + i + ': no transition: ' + b.transition);
    });
    var off = await s.page.evaluate(function () {
      window.WriteOnApp.toggleTodaysInk(false);
      return getComputedStyle(document.querySelector('#editorContainer .wo-block'), '::after').content;
    });
    assert.equal(off, 'none', 'with Today’s Ink off, no bar');
    assert.deepEqual(s.errors, []);
  } finally {
    await s.context.close();
  }
});
