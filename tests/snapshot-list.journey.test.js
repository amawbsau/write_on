'use strict';

// The list of a draft's snapshots (the cut, removal 25: it took the place of the Time-Lapse bar's
// range input), in real Chromium: choosing one by keyboard on a desktop and by touch on a phone,
// then Compare and Restore acting on it; and the list in its bar with its longest caption, at
// 390 px, at the largest text size and in each look. What the list holds is checked in jsdom
// (tests/snapshots.e2e.test.js).
var test = require('node:test');
var assert = require('node:assert/strict');
var staticPage = require('./helpers/chromium.js').staticPage;
var textSize = require('./helpers/text-size.js').textSize;

var app = staticPage();

var PHONE = { width: 390, height: 844 };
var DESKTOP = { width: 1280, height: 860 };
var THEMES = ['tock-light', 'tock-dark', 'gwilym-light', 'gwilym-dark'];
/** A revision pass's name at its longest, 80 characters. */
var LONG = 'Second pass: cut the middle, then read it aloud and see what is left to say.....';

/** The app with a draft whose first paragraph has been three things, the history bar open. */
async function open(size, options) {
  var opts = options || {};
  var context = await app.browser.newContext({ viewport: size, hasTouch: !!opts.touch, isMobile: !!opts.touch });
  if (opts.theme) {
    await context.addInitScript(function (t) {
      if (!localStorage.getItem('writeon_settings_v1')) localStorage.setItem('writeon_settings_v1', JSON.stringify({ theme: t }));
    }, opts.theme);
  }
  var page = await context.newPage();
  var errors = [];
  page.on('pageerror', function (err) { errors.push(err.message); });
  await page.goto(app.baseUrl);
  await page.waitForSelector('.wo-editable');
  await page.evaluate(async function (name) {
    var App = window.WriteOnApp;
    await App.getState().snapshotsReady;
    var doc = App.getDoc();
    function say(words) {
      doc.blocks[1].variants = [words];
      doc.blocks[1].activeVariant = 0;
    }
    doc.meta.historySnapshots = [];
    say('The first wording.');
    App.recordHistorySnapshot('Start of day', true);
    say('The second wording.');
    App.recordHistorySnapshot('Revision pass: ' + name, true);
    say('The wording now.');
    App.openTimelapse();
    await App.getState().timelapseReady;
  }, LONG);
  await page.waitForSelector('#timelapseList');
  return { context: context, page: page, errors: errors };
}

function showsWords(page, words) {
  return page.waitForFunction(function (w) { return document.getElementById('editorContainer').textContent.indexOf(w) !== -1; }, words);
}

/** Compare and then Restore, each pressed, on the snapshot that says `words`. */
async function compareAndRestore(page, press, word) {
  await press('#timelapseCompareBtn');
  await page.waitForSelector('#timelapseCompare:not(.wo-hidden)');
  assert.match(await page.textContent('#timelapseCompareText'), new RegExp(word));
  await press('#timelapseRestoreBtn');
  await page.waitForSelector('#timelapseBar', { state: 'hidden' });
  assert.equal(await page.evaluate(function () { return window.WriteOnApp.getDoc().blocks[1].variants[0]; }), 'The ' + word + ' wording.');
}

test('on a desktop, by keyboard: a snapshot chosen from the list is shown, compared and restored', async function () {
  var s = await open(DESKTOP);
  try {
    var page = s.page;
    // The list is newest first: the one just taken, the revision pass, the start of the day.
    await page.focus('#timelapseList');
    await page.keyboard.press('ArrowDown');
    await showsWords(page, 'The second wording.');
    await page.keyboard.press('ArrowDown');
    await showsWords(page, 'The first wording.');
    assert.equal(await page.evaluate(function () { return document.activeElement.id; }), 'timelapseList', 'the list keeps the keyboard');
    await page.keyboard.press('ArrowUp');
    await showsWords(page, 'The second wording.');
    await compareAndRestore(page, function (sel) { return page.click(sel); }, 'second');
    assert.deepEqual(s.errors, []);
  } finally {
    await s.context.close();
  }
});

test('on a phone, by touch: a snapshot chosen from the list is shown, compared and restored', async function () {
  var s = await open(PHONE, { touch: true });
  try {
    var page = s.page;
    var box = await page.locator('#timelapseList').boundingBox();
    assert.ok(box.height >= 44, 'a finger’s height: ' + box.height);
    await page.tap('#timelapseList');
    await page.selectOption('#timelapseList', '0');
    await showsWords(page, 'The first wording.');
    await compareAndRestore(page, function (sel) { return page.tap(sel); }, 'first');
    assert.deepEqual(s.errors, []);
  } finally {
    await s.context.close();
  }
});

/** The list and its bar as drawn, and the list's words against their ground. */
function measure(page) {
  return page.evaluate(function () {
    function rgb(value) { return (value.match(/[\d.]+/g) || []).map(Number); }
    function lum(c) {
      return c.slice(0, 3).map(function (v) { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); })
        .reduce(function (sum, v, i) { return sum + v * [0.2126, 0.7152, 0.0722][i]; }, 0);
    }
    var list = document.getElementById('timelapseList');
    var style = getComputedStyle(list);
    var a = lum(rgb(style.color));
    var b = lum(rgb(style.backgroundColor));
    var box = list.getBoundingClientRect();
    var bar = document.getElementById('timelapseBar').getBoundingClientRect();
    return {
      ratio: (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05),
      inBar: box.left >= bar.left && box.right <= bar.right && box.top >= bar.top && box.bottom <= bar.bottom,
      onScreen: bar.left >= 0 && bar.right <= window.innerWidth && bar.top >= 0 && bar.bottom <= window.innerHeight,
      sideways: document.documentElement.scrollWidth > window.innerWidth,
      // Tall enough for a line of its own words.
      cut: box.height < parseFloat(style.fontSize) * 1.2,
      longest: Math.max.apply(null, Array.prototype.map.call(list.options, function (o) { return o.textContent.length; }))
    };
  });
}

THEMES.forEach(function (theme) {
  test('in ' + theme + ' the list fits its bar and reads at AA, at 390 px and wide, up to the largest text', async function () {
    for (var size of [PHONE, DESKTOP]) {
      var s = await open(size, { theme: theme, touch: size === PHONE });
      try {
        for (var px of [19, 23]) {
          await textSize(s.page, px);
          var found = await measure(s.page);
          var where = theme + ' ' + size.width + ' at ' + px + ' px: ' + JSON.stringify(found);
          assert.ok(found.longest > 100, where);
          assert.ok(found.inBar && found.onScreen && !found.sideways && !found.cut, where);
          assert.ok(found.ratio >= 4.5, where);
        }
        assert.deepEqual(s.errors, []);
      } finally {
        await s.context.close();
      }
    }
  });
});
