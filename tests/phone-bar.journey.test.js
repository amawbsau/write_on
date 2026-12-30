'use strict';

// The phone's two bars (stream #189, slice phone-bar; the owner's choice of 26 December 2026, from a
// phone 384 px wide in Midnight blue with larger text). In real Chromium at a phone's sizes, by touch:
//   the bottom bar's five words sit at equal gaps, by their own widths, each a 44 px target and the
//   targets side by side; the Library's button says "Library", its count kept in its name; the title has
//   the bar's room. Wider than a phone (641 px and up) nothing of this applies.
var test = require('node:test');
var assert = require('node:assert/strict');
var staticPage = require('./helpers/chromium.js').staticPage;

var app = staticPage();
var signedInHelper = require('./helpers/signed-in.js');
var signedIn = signedInHelper.signedIn;
var accountReady = signedInHelper.accountReady;

var OWNER = { width: 384, height: 685 }; // the owner's phone, in CSS px of page
var THEMES = ['light', 'dark', 'gwilym-light', 'gwilym-dark', 'jason-midnight', 'tock-light', 'tock-dark', 'fizzy-light', 'fizzy-dark'];
var WIDTHS = [320, 360, 384, 412, 640];
var TEXT_SIZES = [15, 20, 23]; // the smallest, the owner's and the largest
var BAR = ['draftsMenuBtn', 'mobileBarOverflowBtn', 'mobileBarLabBtn', 'mobileFormatBtn', 'mobileMoreBtn'];
var GAP_SPREAD = 4; // px between the widest and the narrowest gap: "Lab" is held to a 44 px target at 320 px

async function open(size, options) {
  var opts = options || {};
  var context = await app.browser.newContext({ viewport: size, hasTouch: true, isMobile: true, javaScriptEnabled: opts.script !== false });
  if (opts.script !== false) {
    await context.addInitScript(function (stored) {
      if (!localStorage.getItem('writeon_settings_v1')) localStorage.setItem('writeon_settings_v1', JSON.stringify(stored));
    }, { theme: opts.theme || 'jason-midnight', fontSize: opts.fontSize || 20 });
  }
  var page = await context.newPage();
  var errors = [];
  page.on('pageerror', function (err) { errors.push(err.message); });
  if (opts.script !== false) await signedIn(page);
  await page.goto(app.baseUrl);
  if (opts.script !== false) await page.waitForSelector('.wo-editable');
  if (opts.script !== false) await accountReady(page);
  await page.evaluate(function () { return document.fonts.ready.then(function () { return true; }); });
  return { context: context, page: page, errors: errors };
}

/** Each button of the bottom bar: its box and the box of the word as drawn, left to right. */
function bar(page, ids) {
  return page.evaluate(function (list) {
    return list.map(function (id) {
      var n = document.getElementById(id);
      var texts = document.createTreeWalker(n, NodeFilter.SHOW_TEXT);
      var word = null;
      for (var t = texts.nextNode(); t && !word; t = texts.nextNode()) {
        if (!t.data.trim() || t.parentElement.getBoundingClientRect().width <= 1) continue;
        var range = document.createRange();
        var from = t.data.search(/\S/);
        range.setStart(t, from);
        range.setEnd(t, from + t.data.trim().length);
        word = { text: t.data.trim(), lines: range.getClientRects().length, left: range.getBoundingClientRect().left, right: range.getBoundingClientRect().right };
      }
      var r = n.getBoundingClientRect();
      return { id: id, word: word, left: r.left, right: r.right, top: r.top, bottom: r.bottom, width: r.width, height: r.height, seen: n.innerText.trim() };
    });
  }, ids || BAR);
}

function gaps(buttons) {
  return buttons.slice(1).map(function (b, i) { return b.word.left - buttons[i].word.right; });
}

function spread(list) { return Math.max.apply(null, list) - Math.min.apply(null, list); }

function checkBar(buttons, width, where) {
  var between = gaps(buttons);
  assert.ok(spread(between) <= GAP_SPREAD, where + ': equal gaps between the words: ' + between.map(Math.round).join(' '));
  assert.ok(Math.min.apply(null, between) >= 8, where + ': the words stand apart: ' + between.map(Math.round).join(' '));
  buttons.forEach(function (b, i) {
    assert.equal(b.word.lines, 1, where + ': ' + b.word.text + ' is on one line');
    assert.ok(b.word.left >= b.left && b.word.right <= b.right, where + ': ' + b.word.text + ' is whole in its button');
    assert.ok(b.width >= 44 && b.height >= 44, where + ': ' + b.word.text + ' is a 44 px target: ' + b.width + ' x ' + b.height);
    if (i) assert.ok(Math.abs(b.left - buttons[i - 1].right) < 0.6, where + ': no gap or overlap before ' + b.word.text);
  });
  assert.ok(buttons[0].left >= 0 && buttons[0].left <= 12 && buttons[buttons.length - 1].right >= width - 12 && buttons[buttons.length - 1].right <= width, where + ': the targets fill the bar');
}

THEMES.forEach(function (theme) {
  test('the bottom bar\'s five words are evenly spaced at every phone width and text size in ' + theme, async function () {
    for (var fontSize of TEXT_SIZES) {
      var s = await open(OWNER, { theme: theme, fontSize: fontSize });
      try {
        for (var width of WIDTHS) {
          await s.page.setViewportSize({ width: width, height: 685 });
          var buttons = await bar(s.page);
          checkBar(buttons, width, theme + ', ' + width + ' px, text ' + fontSize);
          assert.deepEqual(buttons.map(function (b) { return b.word.text; }), ['Library', 'Overflow', 'Lab', 'Format', 'More']);
        }
        assert.deepEqual(s.errors, []);
      } finally {
        await s.context.close();
      }
    }
  });
});

test('the Library\'s button reads "Library"; its name keeps the count, the word first', async function () {
  var s = await open(OWNER);
  try {
    var name = (await s.page.textContent('#draftsMenuBtn')).trim();
    assert.match(name, /^Library \(\d+\)$/);
    assert.equal(await s.page.getByRole('button', { name: name, exact: true }).count(), 1, 'a screen reader hears ' + name);
    var count = await s.page.evaluate(function () {
      var r = document.querySelector('#draftsMenuBtn .wo-drafts-count').getBoundingClientRect();
      return { width: r.width, height: r.height };
    });
    assert.ok(count.width <= 1 && count.height <= 1, 'the count isn\'t drawn: ' + JSON.stringify(count));
    await s.page.setViewportSize({ width: 1366, height: 800 });
    assert.equal(await s.page.evaluate(function () { return document.getElementById('draftsMenuBtn').innerText.trim(); }), name, 'wider, the count shows');
  } finally {
    await s.context.close();
  }
});

// Until slice loading (stream #21) this held that the bar's words, drawn before the script by
// boot.css's stand-ins, did not move as the app started. The page now shows only its "Loading" note
// until the script has started (tests/loading.journey.test.js), so the same promise is kept another
// way: none of the bar is on show before the app, and so none of it is there to move.
test('before the app has started none of the bottom bar is on show, so nothing moves as it starts', async function () {
  var still = await open(OWNER, { script: false });
  try {
    var shown = await still.page.evaluate(function (ids) {
      return ids.filter(function (id) { return document.getElementById(id).getClientRects().length > 0; });
    }, BAR.concat(['mobileBar']));
    assert.deepEqual(shown, [], 'no button of the bar, nor the bar');
    assert.equal(await still.page.isVisible('#bootNote'), true, 'the note is what is shown');
  } finally {
    await still.context.close();
  }
});

/** The title's box, and what else the top bar draws. */
function topBar(page) {
  return page.evaluate(function () {
    var t = document.getElementById('docTitleInput').getBoundingClientRect();
    var status = document.getElementById('saveStatus').getBoundingClientRect();
    return {
      title: { left: t.left, right: t.right, width: t.width }, status: { left: status.left, right: status.right, width: status.width },
      scrolls: document.documentElement.scrollWidth > innerWidth
    };
  });
}

test('the title has all the bar\'s room, whatever its length, and gives way to a problem in words', async function () {
  var s = await open(OWNER, { fontSize: 23 });
  try {
    await s.page.fill('#docTitleInput', 'What the damp wall in the back bedroom has been trying to tell you since the autumn');
    for (var width of WIDTHS) {
      await s.page.setViewportSize({ width: width, height: 685 });
      var look = await topBar(s.page);
      assert.ok(look.title.width >= width - 80, width + ' px: the title has all but the logo\'s room: ' + JSON.stringify(look));
      assert.ok(look.title.right <= width - 8 && !look.scrolls, width + ' px: and stays on the bar');
    }
    // The title's own save first, or it says "Saved" over the problem on a busy machine.
    await s.page.waitForFunction(function () { return !window.WriteOnApp.getState().dirtySaveTimer; });
    await s.page.evaluate(function () { return window.WriteOnApp.saveNow(); });
    await s.page.evaluate(function () {
      var n = document.getElementById('saveStatus');
      n.className = 'wo-save-status is-error is-needs';
      n.textContent = 'Not saved: this device\'s storage is full';
    });
    for (var narrow of WIDTHS) {
      await s.page.setViewportSize({ width: narrow, height: 685 });
      var problem = await topBar(s.page);
      assert.ok(problem.title.width >= 72, narrow + ' px: the title keeps a target: ' + JSON.stringify(problem));
      assert.ok(problem.status.width > 60 && problem.status.right <= narrow && !problem.scrolls, narrow + ' px: the problem is on the bar: ' + JSON.stringify(problem));
    }
  } finally {
    await s.context.close();
  }
});

async function openMore(page) {
  await page.tap('#mobileMoreBtn');
  await page.waitForSelector('#mobileActions:not(.wo-hidden)');
}


test('a finished draft\'s page: the words left in the bar are evenly spaced', async function () {
  var s = await open(OWNER);
  try {
    await openMore(s.page);
    await s.page.tap('#mobileFileBtn');
    var download = s.page.waitForEvent('download');
    await s.page.tap('#menuExportDocx');
    var confirm = s.page.locator('.wo-modal:visible button:has-text("anyway"), .wo-toast button:has-text("anyway")');
    if (await confirm.count()) await confirm.first().click();
    await download;
    await s.page.click('#wayOutMessage button:has-text("Mark as finished")');
    await s.page.waitForSelector('.wo-finished-page');
    checkBar(await bar(s.page, ['draftsMenuBtn', 'mobileFormatBtn', 'mobileMoreBtn']), OWNER.width, 'finished');
    assert.deepEqual(s.errors, []);
  } finally {
    await s.context.close();
  }
});
