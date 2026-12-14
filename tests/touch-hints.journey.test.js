'use strict';

// Slice DR4 (issue #21, the design review of 14 December; finding 13): key hints mean nothing to a
// finger. By touch, File's and Tools' keys, focus mode's Ctrl+K and the hint line under the page
// are hidden, as the right-click menu's already were (slice M1); with a mouse they stay.
var test = require('node:test');
var assert = require('node:assert/strict');
var fs = require('node:fs');
var http = require('node:http');
var path = require('node:path');
var chromium = require('playwright').chromium;
var withoutTour = require('./helpers/no-tour.js').withoutTour;

var HTML = path.resolve(__dirname, '..', 'write_on.html');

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

async function openAt(viewport, touch) {
  var context = await browser.newContext({ viewport: viewport, hasTouch: touch, isMobile: touch });
  var page = await context.newPage();
  var errors = [];
  page.on('pageerror', function (err) { errors.push(err.message); });
  await page.goto(baseUrl);
  await page.waitForSelector('.wo-editable');
  return { context: context, page: page, errors: errors };
}

/** The kbd hints with a box in each menu, opened in turn, and whether the hint line and Ctrl+K show. */
async function hints(page) {
  return page.evaluate(function () {
    function seen(node) {
      if (!node) return false;
      var r = node.getBoundingClientRect();
      return r.width > 0 && r.height > 0 && getComputedStyle(node).visibility !== 'hidden';
    }
    var out = {};
    ['fileMenu', 'toolsMenu'].forEach(function (id) {
      document.getElementById(id + 'Btn').click();
      out[id] = Array.prototype.filter.call(document.querySelectorAll('#' + id + ' kbd'), function (k) {
        return k.textContent.trim() && seen(k);
      }).map(function (k) { return k.textContent; });
      document.getElementById(id + 'Btn').click();
    });
    out.hintLine = seen(document.querySelector('.wo-page-footer-actions .wo-hint-inline'));
    window.WriteOnApp.toggleMinimalChrome(true);
    out.paletteKey = seen(document.getElementById('minPaletteKey'));
    out.paletteButton = seen(document.getElementById('minPaletteBtn'));
    window.WriteOnApp.toggleMinimalChrome(false);
    return out;
  });
}

[{ name: 'a phone', viewport: { width: 390, height: 844 } }, { name: 'an iPad', viewport: { width: 820, height: 1180 } }].forEach(function (where) {
  test('by touch on ' + where.name + ', no key hint shows in File or Tools, in focus mode or under the page', async function () {
    var app = await openAt(where.viewport, true);
    try {
      var h = await hints(app.page);
      assert.deepEqual(h.fileMenu, [], 'File shows no keys');
      assert.deepEqual(h.toolsMenu, [], 'Tools shows no keys');
      assert.equal(h.hintLine, false, 'the hint line under the page is hidden');
      assert.equal(h.paletteKey, false, 'focus mode shows no Ctrl+K');
      assert.deepEqual(app.errors, []);
    } finally {
      await app.context.close();
    }
  });
});

test('with a mouse, File, Tools, focus mode and the hint line keep their keys', async function () {
  var app = await openAt({ width: 1366, height: 900 }, false);
  try {
    var h = await hints(app.page);
    assert.ok(h.fileMenu.length > 0, 'File shows its keys');
    assert.ok(h.toolsMenu.length > 0, 'Tools shows its keys');
    assert.equal(h.hintLine, true, 'the hint line shows');
    assert.equal(h.paletteKey, true, 'focus mode shows Ctrl+K');
    assert.deepEqual(app.errors, []);
  } finally {
    await app.context.close();
  }
});

test('a mouse after a finger brings the hints back, and a finger after a mouse hides them', async function () {
  var app = await openAt({ width: 1366, height: 900 }, true);
  try {
    var page = app.page;
    await page.mouse.click(5, 5);
    assert.equal(await page.evaluate(function () { return document.documentElement.getAttribute('data-pointer'); }), 'fine');
    await page.touchscreen.tap(5, 5);
    assert.equal(await page.evaluate(function () { return document.documentElement.getAttribute('data-pointer'); }), 'touch');
    assert.equal((await hints(page)).hintLine, false);
  } finally {
    await app.context.close();
  }
});

// Slice DR10 (issue #21, design review 2, finding 8): the takes' key list, and Midnight blue's
// "esc closes", by touch; with a mouse they stay.
async function takesKeys(viewport, touch, theme) {
  var context = await browser.newContext({ viewport: viewport, hasTouch: touch, isMobile: touch });
  var page = await context.newPage();
  var errors = [];
  page.on('pageerror', function (err) { errors.push(err.message); });
  if (theme) {
    await page.addInitScript(function (t) {
      localStorage.setItem('writeon_settings_v1', JSON.stringify({ theme: t }));
    }, theme);
  }
  await page.goto(baseUrl);
  await page.waitForSelector('.wo-editable .wo-alt');
  if (touch) await page.tap('.wo-editable .wo-alt');
  else await page.click('.wo-editable .wo-alt');
  await page.waitForSelector('#altPopover:not(.wo-hidden)');
  var out = await page.evaluate(function () {
    function seen(node) {
      var r = node.getBoundingClientRect();
      return r.width > 0 && r.height > 0 && getComputedStyle(node).visibility !== 'hidden';
    }
    var hint = document.querySelector('#altPopover .wo-mid-hint');
    return {
      pointer: document.documentElement.getAttribute('data-pointer'),
      keys: seen(document.getElementById('altKeys')),
      hint: seen(hint) ? hint.innerText.trim() : ''
    };
  });
  await context.close();
  assert.deepEqual(errors, []);
  return out;
}

test('by touch the takes popover lists no keys; with a mouse it does', async function () {
  var touch = await takesKeys({ width: 820, height: 1180 }, true);
  assert.equal(touch.pointer, 'touch');
  assert.equal(touch.keys, false, 'no key list by touch');
  var mouse = await takesKeys({ width: 1366, height: 900 }, false);
  assert.equal(mouse.keys, true, 'the key list shows with a mouse');
});

test('in Midnight blue, by touch the takes\' hint keeps "return adds" and drops "esc closes"', async function () {
  var touch = await takesKeys({ width: 820, height: 1180 }, true, 'jason-midnight');
  assert.equal(touch.hint, 'return adds');
  var mouse = await takesKeys({ width: 820, height: 1180 }, false, 'jason-midnight');
  assert.equal(mouse.hint, 'return adds · esc closes');
});
