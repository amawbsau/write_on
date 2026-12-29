'use strict';

// A damaged stored value is set aside before it is written over (stream #188, keep-damaged;
// docs/adr/0082), in Chromium with its real localStorage, its limit and its IndexedDB; and the copies
// in Settings on the owner's phone. The rest is in tests/damaged.e2e.test.js.
var test = require('node:test');
var assert = require('node:assert/strict');
var fs = require('node:fs');
var staticPage = require('./helpers/chromium.js').staticPage;

var app = staticPage({ firstRun: true });
var DOCS = 'writeon_docs_v1';
var KEY = 'writeon_damaged_v1';

/** A page opened with `values` in localStorage, put there before the app starts. */
async function open(values, options) {
  var context = await app.browser.newContext(options);
  var page = await context.newPage();
  var errors = [];
  page.on('pageerror', function (err) { errors.push(err.message); });
  await page.route('**/blank', function (route) { route.fulfill({ contentType: 'text/html', body: '<p>' }); });
  await page.goto(app.baseUrl + 'blank');
  await page.evaluate(function (stored) {
    Object.keys(stored).forEach(function (key) {
      var value = stored[key];
      localStorage.setItem(key, typeof value === 'string' ? value : value.start + 'é'.repeat(value.length));
    });
  }, values);
  await page.goto(app.baseUrl);
  await booted(page);
  return { context: context, page: page, errors: errors };
}

async function booted(page) {
  await page.waitForSelector('.wo-editable');
  await page.evaluate(function () { return window.WriteOnApp.getState().recoveryReady; });
}

/** The copies in the database, read past the app. */
function copies(page) {
  return page.evaluate(function (key) {
    return new Promise(function (resolve, reject) {
      var req = indexedDB.open('writeon_idb_v1');
      req.onerror = reject;
      req.onsuccess = function () {
        var got = req.result.transaction('kv').objectStore('kv').get(key);
        got.onsuccess = function () { req.result.close(); resolve(JSON.parse(got.result || '[]')); };
      };
    });
  }, KEY);
}

async function told(page) {
  var toast = page.locator('.wo-toast', { hasText: 'was damaged and couldn’t all be read' });
  await toast.waitFor();
  return toast;
}

test('damaged drafts too large for a second copy in localStorage are kept whole in the database, and saves go on', async function () {
  var start = '{"activeDocId":"a","docs":[{"id":"a","title":"\ud83d';
  var at = await open({ [DOCS]: { start: start, length: 3000000 } }); // of the five million characters there are
  await told(at.page);
  var kept = await copies(at.page);
  assert.equal(kept.length, 1);
  assert.equal(kept[0].of, 'docs');
  assert.ok(kept[0].raw === start + 'é'.repeat(3000000), 'character for character, a halved one too');
  await at.page.locator('.wo-editable').nth(1).click();
  await at.page.keyboard.type('Written after');
  await at.page.waitForFunction(function (key) { return /Written after/.test(localStorage.getItem(key)); }, DOCS);
  await at.page.reload();
  await booted(at.page);
  assert.match(await at.page.textContent('#editorContainer'), /Written after/);
  assert.equal(await at.page.locator('.wo-toast', { hasText: 'was damaged' }).count(), 0, 'told once');
  assert.deepEqual(at.errors, []);
  await at.context.close();
});

test('on the owner’s phone the copies are read, saved as a file and deleted in Settings, by touch and in every theme', async function () {
  var raw = '{"theme":"dark","customerWords":["cold feet"],"swipeFi';
  var at = await open({ writeon_settings_v1: raw, writeon_log_v1: '{"days"' }, { viewport: { width: 384, height: 685 }, hasTouch: true, isMobile: true });
  var page = at.page;
  var corner = await (await told(page)).evaluate(function (node) {
    var text = document.createRange();
    text.selectNodeContents(node.firstChild);
    var r = parseFloat(getComputedStyle(node).borderTopLeftRadius);
    var box = node.getBoundingClientRect();
    var first = text.getClientRects()[0];
    r = Math.min(r, box.height / 2);
    return Math.hypot(r - (first.left - box.left), r - (first.top - box.top)) <= r;
  });
  assert.ok(corner, 'the message’s first letters are inside its rounded corner');
  await (await told(page)).getByRole('button', { name: 'Show in Settings' }).tap();
  await page.locator('#damagedList li').nth(1).waitFor();
  var themes = ['light', 'dark', 'gwilym-light', 'gwilym-dark', 'jason-midnight', 'tock-light', 'tock-dark', 'fizzy-light', 'fizzy-dark'];
  for (var i = 0; i < themes.length; i += 1) {
    var look = await page.evaluate(function (theme) {
      document.documentElement.setAttribute('data-theme', theme);
      function rgb(color) { return color.match(/[\d.]+/g).slice(0, 3).map(Number); }
      function light(c) {
        var p = c.map(function (v) { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); });
        return 0.2126 * p[0] + 0.7152 * p[1] + 0.0722 * p[2];
      }
      function behind(node) {
        while (node && /^(rgba\(0, 0, 0, 0\)|transparent)$/.test(getComputedStyle(node).backgroundColor)) node = node.parentElement;
        return getComputedStyle(node || document.body).backgroundColor;
      }
      var section = document.getElementById('damagedCopies');
      return {
        wide: document.documentElement.scrollWidth,
        buttons: Array.from(section.querySelectorAll('button')).map(function (b) { var r = b.getBoundingClientRect(); return { height: r.height, left: r.left, right: r.right }; }),
        contrast: Array.from(section.querySelectorAll('p, span')).map(function (n) {
          var a = light(rgb(getComputedStyle(n).color));
          var b = light(rgb(behind(n)));
          return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
        })
      };
    }, themes[i]);
    assert.ok(look.wide <= 384, themes[i] + ': nothing runs off the side');
    assert.equal(look.buttons.length, 4);
    look.buttons.forEach(function (b) { assert.ok(b.height >= 44 && b.left >= 0 && b.right <= 384, themes[i] + ' ' + JSON.stringify(b)); });
    look.contrast.forEach(function (c) { assert.ok(c >= 4.5, themes[i] + ': ' + c); });
  }
  if (process.env.WRITE_ON_SHOTS) await page.screenshot({ path: process.env.WRITE_ON_SHOTS + '/damaged-384.png' });
  var row = page.locator('#damagedList li').first();
  var download = page.waitForEvent('download');
  await row.getByRole('button', { name: 'Save as a file' }).tap();
  var file = await download;
  assert.match(file.suggestedFilename(), /^drafting-damaged-settings-/);
  assert.equal(fs.readFileSync(await file.path(), 'utf8'), raw);
  await row.getByRole('button', { name: 'Delete' }).tap();
  await page.waitForFunction(function () { return document.querySelectorAll('#damagedList li').length === 1; });
  assert.deepEqual((await copies(page)).map(function (c) { return c.of; }), ['log']);
  assert.deepEqual(at.errors, []);
  await at.context.close();
});

test('two tabs opened together on one damaged value keep it once, and both go on', async function () {
  var at = await open({});
  await at.page.evaluate(function () { localStorage.setItem('writeon_log_v1', '{"days":{"2026'); });
  var other = await at.context.newPage();
  await Promise.all([other.goto(app.baseUrl), at.page.reload()]);
  await Promise.all([booted(other), booted(at.page)]);
  assert.deepEqual((await copies(other)).map(function (c) { return [c.of, c.raw]; }), [['log', '{"days":{"2026']]);
  await at.context.close();
});
