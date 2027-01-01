'use strict';

// Stream #309, slice T8 (ADR 0073, amended), in Chromium: a change of theme crosses over instead of
// flashing. The whole page is faded as one picture (the View Transitions API), so it costs the same
// however long the draft is; `wo-look-easing` is on <html> while it runs. Nothing moves, nothing is
// left after, none with reduced motion or at the first paint, and where there is no such API the
// theme changes at once.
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

/** The change of theme as it runs: what is fading, and how the page stands before, during and after. */
function sample(page, theme) {
  return page.evaluate(function (id) {
    var root = document.documentElement;
    var sheet = document.querySelector('.wo-page-sheet');
    var box = function () { var r = sheet.getBoundingClientRect(); return [r.left, r.top, r.width].join(); };
    var fading = function () {
      return document.getAnimations().filter(function (a) { return /view-transition/.test(a.effect.pseudoElement || ''); });
    };
    var before = { box: box() };
    document.querySelector('input[name="settingTheme"][value="' + id + '"]').click();
    var out = { eased: root.classList.contains('wo-look-easing'), before: before };
    return new Promise(function (resolve) {
      setTimeout(function () {
        out.theme = root.getAttribute('data-theme');
        out.fading = fading().map(function (a) { return a.effect.getTiming().duration; });
        out.elements = document.getAnimations().filter(function (a) { return !a.effect.pseudoElement && a.transitionProperty; }).length;
        out.duringBox = box();
        setTimeout(function () {
          out.stillOn = root.classList.contains('wo-look-easing');
          out.left = fading().length;
          resolve(out);
        }, 600);
      }, 90);
    });
  }, theme);
}

function eased(page) { return page.evaluate(function () { return window.__eased; }); }
function shown(page) { return page.evaluate(function () { return document.documentElement.getAttribute('data-theme'); }); }

test('the first paint is not eased', async function () {
  var s = await open('tock-dark');
  try {
    assert.equal(await eased(s.page), 0);
    assert.equal(await shown(s.page), 'tock-dark');
    assert.deepEqual(s.errors, []);
  } finally {
    await s.context.close();
  }
});

test('choosing another theme fades the page over in 200 ms, moves nothing and leaves nothing running', async function () {
  var s = await open('tock-light');
  try {
    assert.equal(await eased(s.page), 0, 'none at rest');
    var got = await sample(s.page, 'tock-dark');
    assert.equal(got.eased, true);
    assert.equal(got.theme, 'tock-dark');
    assert.ok(got.fading.length >= 2, 'the old page and the new cross: ' + got.fading);
    assert.deepEqual(got.fading.filter(function (d) { return d !== 200; }), []);
    assert.equal(got.duringBox, got.before.box, 'nothing moves');
    assert.equal(got.stillOn, false, 'the class is gone');
    assert.equal(got.left, 0, 'nothing is left fading');
    assert.deepEqual(s.errors, []);
  } finally {
    await s.context.close();
  }
});

test('two changes one after the other end on the second, with nothing left', async function () {
  var s = await open('tock-light');
  try {
    await choose(s.page, 'tock-dark');
    await choose(s.page, 'gwilym-light');
    await s.page.waitForSelector('html[data-theme="gwilym-light"]:not(.wo-look-easing)');
    await s.page.waitForTimeout(400);
    assert.equal(await shown(s.page), 'gwilym-light');
    assert.deepEqual(s.errors, []);
  } finally {
    await s.context.close();
  }
});

test('a tab hidden during the change drops the fade and keeps the new theme', async function () {
  var s = await open('tock-light');
  try {
    var got = await s.page.evaluate(function () {
      document.querySelector('input[name="settingTheme"][value="tock-dark"]').click();
      Object.defineProperty(document, 'visibilityState', { configurable: true, get: function () { return 'hidden'; } });
      document.dispatchEvent(new Event('visibilitychange'));
      return new Promise(function (resolve) {
        setTimeout(function () {
          resolve({ theme: document.documentElement.getAttribute('data-theme'), on: document.documentElement.classList.contains('wo-look-easing') });
        }, 80); // well inside the fade's 200 ms
      });
    });
    assert.deepEqual(got, { theme: 'tock-dark', on: false });
    assert.deepEqual(s.errors, []);
  } finally {
    await s.context.close();
  }
});

test('the device going dark is eased too', async function () {
  var s = await open('gwilym-light', { colorScheme: 'light' }, '#theme=tock');
  try {
    await s.page.waitForSelector('html[data-theme="tock-light"]');
    assert.equal(await eased(s.page), 0, 'a link\'s theme is there at the first paint');
    await s.page.emulateMedia({ colorScheme: 'dark' });
    await s.page.waitForSelector('html[data-theme="tock-dark"]');
    await s.page.waitForSelector('html:not(.wo-look-easing)');
    assert.ok(await eased(s.page) > 0);
    assert.deepEqual(s.errors, []);
  } finally {
    await s.context.close();
  }
});

// The cut, removal 18 (ADR 0095): a new writer starts in the check-in look, by the device's light or dark.
var PAPERS = { light: 'rgb(250, 246, 238)', dark: 'rgb(23, 21, 18)' };
['light', 'dark'].forEach(function (scheme) {
  var other = scheme === 'light' ? 'dark' : 'light';
  test('a new writer on a ' + scheme + ' device: every frame from the first is in that look, and it turns with the device', async function () {
    var context = await app.browser.newContext({ colorScheme: scheme });
    try {
      var page = await context.newPage();
      await page.addInitScript(function () {
        window.__frames = [];
        (function look() {
          var note = document.getElementById('bootNote');
          if (note) {
            var from = note.getClientRects().length ? note : document.querySelector('.wo-topbar');
            window.__frames.push(getComputedStyle(from).backgroundColor);
          }
          requestAnimationFrame(look);
        }());
      });
      await page.goto(app.baseUrl);
      await page.waitForSelector('html[data-booted]');
      await page.waitForTimeout(300);
      var seen = await page.evaluate(function () { return Array.from(new Set(window.__frames)); });
      assert.deepEqual(seen, [PAPERS[scheme]]);
      assert.equal(await shown(page), 'tock-' + scheme);
      await page.emulateMedia({ colorScheme: other });
      await page.waitForSelector('html[data-theme="tock-' + other + '"]:not(.wo-look-easing)');
      assert.equal(await page.evaluate(function () { return getComputedStyle(document.querySelector('.wo-topbar')).backgroundColor; }), PAPERS[other]);
    } finally {
      await context.close();
    }
  });
});

test('with reduced motion there is no easing at all', async function () {
  var s = await open('tock-light', { reducedMotion: 'reduce' });
  try {
    var got = await sample(s.page, 'tock-dark');
    assert.equal(got.eased, false);
    assert.deepEqual(got.fading, []);
    assert.equal(got.theme, 'tock-dark');
    assert.equal(await eased(s.page), 0);
    assert.deepEqual(s.errors, []);
  } finally {
    await s.context.close();
  }
});

test('a browser with no view transitions changes the theme at once', async function () {
  var context = await app.browser.newContext();
  try {
    var page = await context.newPage();
    await page.addInitScript(function () { Document.prototype.startViewTransition = undefined; });
    await page.goto(app.baseUrl);
    await page.waitForSelector('html[data-booted]');
    var got = await page.evaluate(function () {
      document.querySelector('input[name="settingTheme"][value="tock-dark"]').click();
      return { theme: document.documentElement.getAttribute('data-theme'), on: document.documentElement.classList.contains('wo-look-easing') };
    });
    assert.deepEqual(got, { theme: 'tock-dark', on: false });
  } finally {
    await context.close();
  }
});

test('a theme chosen again, or the look applied again, fades nothing', async function () {
  var s = await open('tock-light');
  try {
    await choose(s.page, 'tock-light');
    assert.equal(await eased(s.page), 0);
    assert.deepEqual(s.errors, []);
  } finally {
    await s.context.close();
  }
});

/** The time lost to long frames (what each took over 50 ms, added up) in the 900 ms after choosing `theme`. */
function lostTime(page, theme) {
  return page.evaluate(function (id) {
    return new Promise(function (resolve) {
      var last = 0;
      var lost = 0;
      var until = 0;
      function tick(now) {
        if (last) lost += Math.max(0, now - last - 50);
        last = now;
        if (!until) {
          until = now + 900;
          document.querySelector('input[name="settingTheme"][value="' + id + '"]').click();
        }
        if (now < until) requestAnimationFrame(tick);
        else resolve(lost);
      }
      requestAnimationFrame(function () { requestAnimationFrame(tick); });
    });
  }, theme);
}

/** The median of the time lost over five changes between light and dark. */
async function stutter(page) {
  var seen = [];
  for (var i = 0; i < 5; i += 1) {
    seen.push(await lostTime(page, (await shown(page)) === 'tock-dark' ? 'tock-light' : 'tock-dark')); // always a change
    await page.waitForTimeout(300);
  }
  return seen.sort(function (a, b) { return a - b; })[2];
}

test('on a 300-paragraph draft in Review the fade costs no more than the change itself', async function () {
  var s = await open('tock-light', { reducedMotion: 'reduce' });
  try {
    await s.page.evaluate(function () {
      var C = window.WriteOnCore;
      var App = window.WriteOnApp;
      var doc = App.getDoc();
      doc.blocks = [];
      for (var i = 0; i < 300; i += 1) doc.blocks.push(C.createBlock('p', ['Paragraph ' + i + ' says that the lane was very basically not mended, and {asks || begs} again.']));
      App.switchDraft(doc.id);
      App.setViewMode('review');
    });
    await s.page.waitForTimeout(800);
    var without = await stutter(s.page);
    await s.page.emulateMedia({ reducedMotion: 'no-preference' });
    var withFade = await stutter(s.page);
    assert.ok(await eased(s.page) >= 5, 'each of those changes was faded');
    assert.ok(withFade <= without * 1.4 + 60, 'long frames lost ' + Math.round(withFade) + ' ms with the fade, ' + Math.round(without) + ' ms without');
  } finally {
    await s.context.close();
  }
});
