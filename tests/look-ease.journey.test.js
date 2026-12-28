'use strict';

// Stream #309, slice T8 (ADR 0073, amended), in Chromium: a change of theme crosses over instead of
// flashing. The page takes `wo-look-easing` on <html> for the change alone and lets it go; colours,
// borders and shadows move in about 200 ms and nothing else does; with reduced motion there is
// none, the first paint has none, and nothing is left running after.
var test = require('node:test');
var assert = require('node:assert/strict');
var staticPage = require('./helpers/chromium.js').staticPage;

var app = staticPage();

/** The app, stored in `theme`, with every class <html> ever takes recorded from before its script runs. */
async function open(theme, options, hash) {
  var context = await app.browser.newContext(Object.assign({ viewport: { width: 1280, height: 850 } }, options || {}));
  var page = await context.newPage();
  var errors = [];
  page.on('pageerror', function (err) { errors.push(err.message); });
  await page.addInitScript(function (t) {
    if (!localStorage.getItem('writeon_settings_v1')) localStorage.setItem('writeon_settings_v1', JSON.stringify({ theme: t }));
    window.__eased = 0;
    new MutationObserver(function () {
      var root = document.documentElement;
      if (root && root.classList.contains('wo-look-easing')) window.__eased += 1;
    }).observe(document, { attributes: true, attributeFilter: ['class'], subtree: true });
  }, theme);
  await page.goto(app.baseUrl + (hash || ''));
  await page.waitForSelector('html[data-booted]');
  await page.evaluate(function () { return document.fonts.ready.then(function () { return true; }); });
  return { context: context, page: page, errors: errors };
}

function choose(page, theme) {
  return page.evaluate(function (id) { document.querySelector('input[name="settingTheme"][value="' + id + '"]').click(); }, theme);
}

/** What the page is doing in the same task as the change, and half way through it. */
function sample(page, theme) {
  return page.evaluate(function (id) {
    var sheet = document.querySelector('.wo-page-sheet');
    var box = function () { var r = sheet.getBoundingClientRect(); return [r.left, r.top, r.width].join(); };
    var before = { colour: getComputedStyle(sheet).backgroundColor, box: box() };
    document.querySelector('input[name="settingTheme"][value="' + id + '"]').click();
    var style = getComputedStyle(sheet);
    var out = {
      eased: document.documentElement.classList.contains('wo-look-easing'),
      theme: document.documentElement.getAttribute('data-theme'),
      property: style.transitionProperty, duration: style.transitionDuration, before: before
    };
    return new Promise(function (resolve) {
      setTimeout(function () {
        out.during = getComputedStyle(sheet).backgroundColor;
        out.duringBox = box();
        setTimeout(function () {
          out.after = getComputedStyle(sheet).backgroundColor;
          out.stillOn = document.documentElement.classList.contains('wo-look-easing');
          out.running = document.getAnimations().filter(function (a) { return a.transitionProperty; }).length;
          resolve(out);
        }, 500);
      }, 80);
    });
  }, theme);
}

test('the first paint is not eased', async function () {
  var s = await open('fizzy-dark');
  try {
    assert.equal(await s.page.evaluate(function () { return window.__eased; }), 0);
    assert.equal(await s.page.evaluate(function () { return document.documentElement.getAttribute('data-theme'); }), 'fizzy-dark');
    assert.deepEqual(s.errors, []);
  } finally {
    await s.context.close();
  }
});

test('choosing another theme crosses the colours over, moves nothing and leaves nothing running', async function () {
  var s = await open('light');
  try {
    var got = await sample(s.page, 'dark');
    assert.equal(got.eased, true);
    assert.equal(got.theme, 'dark', 'the theme is set at once');
    assert.match(got.property, /background-color/);
    assert.match(got.property, /border-color/);
    assert.match(got.property, /box-shadow/);
    assert.doesNotMatch(got.property, /all|width|height|padding|margin|transform/);
    assert.match(got.duration, /^0\.2s/);
    assert.notEqual(got.during, got.before.colour, 'half way: it has left the old colour');
    assert.notEqual(got.during, got.after, 'half way: it has not reached the new one');
    assert.equal(got.duringBox, got.before.box, 'nothing moves');
    assert.equal(got.stillOn, false, 'the class is gone');
    assert.equal(got.running, 0, 'no transition is left');
    assert.deepEqual(s.errors, []);
  } finally {
    await s.context.close();
  }
});

test('the device going dark is eased too', async function () {
  var s = await open('light', { colorScheme: 'light' }, '#theme=fizzy');
  try {
    await s.page.waitForSelector('html[data-theme="fizzy-light"]');
    assert.equal(await s.page.evaluate(function () { return window.__eased; }), 0, 'a link\'s theme is there at the first paint');
    await s.page.emulateMedia({ colorScheme: 'dark' });
    await s.page.waitForSelector('html[data-theme="fizzy-dark"]');
    await s.page.waitForSelector('html:not(.wo-look-easing)');
    assert.ok(await s.page.evaluate(function () { return window.__eased; }) > 0);
    assert.deepEqual(s.errors, []);
  } finally {
    await s.context.close();
  }
});

test('with reduced motion there is no easing at all', async function () {
  var s = await open('light', { reducedMotion: 'reduce' });
  try {
    var got = await sample(s.page, 'dark');
    assert.equal(got.eased, false);
    assert.equal(got.during, got.after, 'the new colour at once');
    assert.equal(await s.page.evaluate(function () { return window.__eased; }), 0);
    assert.deepEqual(s.errors, []);
  } finally {
    await s.context.close();
  }
});

test('nothing but a change of theme is eased, and paper is not', async function () {
  var s = await open('light');
  try {
    await choose(s.page, 'light');
    assert.equal(await s.page.evaluate(function () { return window.__eased; }), 0);
    await choose(s.page, 'dark');
    await s.page.emulateMedia({ media: 'print' });
    assert.equal(await s.page.evaluate(function () { return getComputedStyle(document.querySelector('.wo-page-sheet')).transitionDuration; }), '0s');
    assert.deepEqual(s.errors, []);
  } finally {
    await s.context.close();
  }
});
