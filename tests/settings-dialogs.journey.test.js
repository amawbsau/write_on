'use strict';

// Slice DR6 (issue #21, design review of 14 December 2026, findings 7, 14, 15 and 19), in
// Chromium: a dialog's heading, focused on opening for screen readers, draws no focus ring while
// its controls keep theirs; the paragraph-takes badge and the title's placeholder read at 4.5:1 in
// all five themes; "Skip to the page" is the first tab stop, shown only when focused, and puts the
// caret in the first paragraph. The Settings tabs themselves are checked in tests/settings.e2e.test.js
// and, for contrast and painting, in tests/browser.journey.test.js. WRITE_ON_CHROMIUM names a
// Chromium binary when Playwright's own build isn't installed.
var test = require('node:test');
var assert = require('node:assert/strict');
var fs = require('node:fs');
var http = require('node:http');
var path = require('node:path');
var chromium = require('playwright').chromium;
var withoutTour = require('./helpers/no-tour.js').withoutTour;

var HTML = path.resolve(__dirname, '..', 'write_on.html');
var THEMES = ['light', 'dark', 'jason-midnight', 'gwilym-light', 'gwilym-dark'];
var DESKTOP = { width: 1280, height: 800 };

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

/** The app in `theme` at 1280 × 800, with the starter draft or `blocks` ([type, [takes…]] each). */
async function open(theme, blocks) {
  var context = await browser.newContext({ viewport: DESKTOP });
  var page = await context.newPage();
  var errors = [];
  page.on('pageerror', function (err) { errors.push(err.message); });
  await page.addInitScript(function (t) {
    // Edits, where a paragraph's takes and their badge show.
    if (!localStorage.getItem('writeon_settings_v1')) localStorage.setItem('writeon_settings_v1', JSON.stringify({ theme: t, viewMode: 'edits' }));
  }, theme);
  await page.goto(baseUrl);
  await page.waitForSelector('.wo-editable');
  await page.evaluate(function () { return window.WriteOnApp.getState().recoveryReady; });
  if (blocks) {
    await page.evaluate(function (list) {
      var doc = window.WriteOnApp.getDoc();
      doc.blocks = list.map(function (b) { return window.WriteOnCore.createBlock(b[0], b[1]); });
      window.WriteOnApp.switchDraft(doc.id);
    }, blocks);
  }
  return { context: context, page: page, errors: errors };
}

/** In the page: the contrast of `color` on what is painted under `node` (its backgrounds, laid over white). */
var CONTRAST = function (a) {
  var sel = a[0];
  var pseudo = a[1];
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
  var node = document.querySelector(sel);
  var layers = [];
  for (var n = node; n; n = n.parentElement) layers.push(rgba(getComputedStyle(n).backgroundColor));
  var bg = layers.reverse().reduce(function (under, layer) { return over(layer, under); }, [255, 255, 255, 1]);
  var ink = over(rgba(getComputedStyle(node, pseudo || null).color), bg);
  var x = lum(ink);
  var y = lum(bg);
  return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
};

/** The focused node's id and whether it draws a ring (an outline or a box shadow). */
function focusLook(page) {
  return page.evaluate(function () {
    var a = document.activeElement;
    var cs = getComputedStyle(a);
    return { id: a.id, tag: a.tagName, ring: (cs.outlineStyle !== 'none' && parseFloat(cs.outlineWidth) > 0) || cs.boxShadow !== 'none' };
  });
}

test('a dialog opened from the keyboard focuses its heading with no ring, and its controls keep theirs', async function () {
  var s = await open('light');
  try {
    var dialogs = [['settingsBtn', 'settingsHeading'], ['publishModalBtn', 'publishHeading']];
    for (var i = 0; i < dialogs.length; i += 1) {
      await s.page.focus('#' + dialogs[i][0]);
      await s.page.keyboard.press('Enter');
      await s.page.waitForSelector('#' + dialogs[i][1]);
      var heading = await focusLook(s.page);
      assert.equal(heading.id, dialogs[i][1], dialogs[i][1] + ' has the focus, for screen readers');
      assert.equal(heading.ring, false, dialogs[i][1] + ' draws no focus ring, so it doesn\'t look like a field');
      await s.page.keyboard.press('Tab');
      var control = await focusLook(s.page);
      assert.notEqual(control.tag, 'H2');
      assert.equal(control.ring, true, 'the next control, ' + control.id + ', shows its ring');
      await s.page.keyboard.press('Escape');
    }
    assert.deepEqual(s.errors, []);
  } finally {
    await s.context.close();
  }
});

test('in all five themes, the paragraph-takes badge and the title\'s placeholder read at 4.5:1 or more', async function () {
  var low = [];
  for (var t = 0; t < THEMES.length; t += 1) {
    var s = await open(THEMES[t], [['p', ['The first take of this paragraph.', 'The second take of this paragraph.']]]);
    try {
      await s.page.waitForSelector('.wo-gutter-btn.has-badge');
      await s.page.fill('#docTitleInput', '');
      await s.page.mouse.move(640, 700);
      var badge = await s.page.evaluate(CONTRAST, ['.wo-gutter-btn.has-badge']);
      var placeholder = await s.page.evaluate(CONTRAST, ['#docTitleInput', '::placeholder']);
      if (badge < 4.5) low.push(THEMES[t] + ': badge ' + badge.toFixed(2));
      if (placeholder < 4.5) low.push(THEMES[t] + ': "Untitled draft" ' + placeholder.toFixed(2));
      assert.deepEqual(s.errors, []);
    } finally {
      await s.context.close();
    }
  }
  assert.deepEqual(low, [], 'below 4.5:1');
});

test('"Skip to the page" is the first tab stop, shown only when focused, and puts the caret in the first paragraph', async function () {
  var s = await open('light', [['h1', ['A title']], ['p', ['The first paragraph.']], ['p', ['The second paragraph.']]]);
  try {
    var skip = function () {
      return s.page.evaluate(function () {
        var n = document.getElementById('skipToPage');
        var r = n.getBoundingClientRect();
        return { text: n.textContent.trim(), onScreen: r.width > 1 && r.height > 1 && r.top >= 0 && r.left >= 0 && r.right <= window.innerWidth };
      });
    };
    var before = await skip();
    assert.equal(before.text, 'Skip to the page');
    assert.equal(before.onScreen, false, 'not shown until focused');
    await s.page.evaluate(function () { document.activeElement.blur(); window.getSelection().removeAllRanges(); });
    await s.page.keyboard.press('Tab');
    assert.equal((await focusLook(s.page)).id, 'skipToPage', 'the first stop');
    var focused = await skip();
    assert.equal(focused.onScreen, true, 'shown while focused');
    assert.equal((await focusLook(s.page)).ring, true, 'with its ring');
    await s.page.keyboard.press('Enter');
    var at = await s.page.evaluate(function () {
      var a = document.activeElement;
      var block = a.closest('.wo-block');
      var sel = window.getSelection();
      return { editable: a.classList.contains('wo-editable'), type: block && block.getAttribute('data-type'), text: a.textContent, inside: sel.rangeCount > 0 && a.contains(sel.anchorNode) };
    });
    assert.deepEqual(at, { editable: true, type: 'p', text: 'The first paragraph.', inside: true }, 'the caret is in the first paragraph');
    assert.equal((await skip()).onScreen, false, 'hidden again once used');
    await s.page.keyboard.type('Now ');
    assert.match(await s.page.evaluate(function () { return window.WriteOnApp.getDoc().blocks[1].variants[0]; }), /^Now The first paragraph\.|The first paragraph\.Now $/, 'typing goes into it');
    assert.deepEqual(s.errors, []);
  } finally {
    await s.context.close();
  }
});
