'use strict';

// The phone's two bars (stream #189, slice phone-bar; the owner's choice of 26 December 2026, from a
// phone 384 px wide in Midnight blue with larger text). In real Chromium at a phone's sizes, by touch:
//   the bottom bar's five words sit at equal gaps, by their own widths, each a 44 px target and the
//   targets side by side; the Library's button says "Library", its count kept in its name; Publish is
//   in More's sheet, in view without scrolling, and does all it did in the top bar; the title has the
//   room it left. Wider than a phone (641 px and up) nothing of this applies.
var test = require('node:test');
var assert = require('node:assert/strict');
var staticPage = require('./helpers/chromium.js').staticPage;

var app = staticPage();
var first = staticPage({ firstRun: true }); // real first launches, with the "New here?" line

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
  await page.goto(app.baseUrl);
  if (opts.script !== false) await page.waitForSelector('.wo-editable');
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
    }, BAR.concat(['mobileBar', 'publishModalBtn']));
    assert.deepEqual(shown, [], 'no button of the bar, nor the bar, nor Publish');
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
      publish: document.getElementById('publishModalBtn').getClientRects().length > 0,
      scrolls: document.documentElement.scrollWidth > innerWidth
    };
  });
}

test('the title has the room Publish left, whatever its length, and gives way to a problem in words', async function () {
  var s = await open(OWNER, { fontSize: 23 });
  try {
    await s.page.fill('#docTitleInput', 'What the damp wall in the back bedroom has been trying to tell you since the autumn');
    for (var width of WIDTHS) {
      await s.page.setViewportSize({ width: width, height: 685 });
      var look = await topBar(s.page);
      assert.equal(look.publish, false, width + ' px: Publish has left the top bar');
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

/** Publish in the open sheet: whether it is wholly in view and on top there, unscrolled. */
function publishInSheet(page) {
  return page.evaluate(function () {
    var sheet = document.getElementById('mobileActions');
    var n = document.getElementById('mobilePublishBtn');
    var s = sheet.getBoundingClientRect();
    var r = n.getBoundingClientRect();
    var hit = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
    return { scrolled: sheet.scrollTop, whole: r.top >= s.top && r.bottom <= s.bottom && r.height >= 44, onTop: hit === n };
  });
}

var IN_VIEW = { scrolled: 0, whole: true, onTop: true };

function activeId(page) { return page.evaluate(function () { return document.activeElement.id; }); }

function chosenTab(page) {
  return page.evaluate(function () { return document.querySelector('#publishModal .wo-pub-tabs .is-active').id; });
}

test('Publish is in view in More, unscrolled, at every phone size, signed in or out', async function () {
  for (var fontSize of TEXT_SIZES) {
    var s = await open(OWNER, { fontSize: fontSize });
    try {
      await openMore(s.page);
      for (var size of [OWNER, { width: 320, height: 568 }, { width: 360, height: 640 }, { width: 412, height: 800 }, { width: 640, height: 800 }]) {
        await s.page.setViewportSize(size);
        for (var signedIn of [false, true]) {
          await s.page.evaluate(function (on) { document.getElementById('mobileAccountBtn').classList.toggle('wo-hidden', !on); }, signedIn);
          assert.deepEqual(await publishInSheet(s.page), IN_VIEW, size.width + ' x ' + size.height + ', text ' + fontSize + (signedIn ? ', signed in' : ''));
        }
      }
      assert.deepEqual(s.errors, []);
    } finally {
      await s.context.close();
    }
  }
});

test('on a first launch the "New here?" line at the foot doesn\'t cover Publish in More', async function () {
  var context = await first.browser.newContext({ viewport: OWNER, hasTouch: true, isMobile: true });
  try {
    var page = await context.newPage();
    await page.goto(first.baseUrl);
    await page.waitForSelector('#startOffer:not(.wo-hidden)');
    await openMore(page);
    assert.equal(await page.isVisible('#startOffer'), true, 'the line is still there');
    assert.deepEqual(await publishInSheet(page), IN_VIEW);
    await page.tap('#mobilePublishBtn');
    assert.equal(await page.isVisible('#publishModal'), true);
  } finally {
    await context.close();
  }
});

test('nothing the keyboard reaches in More is left under Publish', async function () {
  var s = await open({ width: 360, height: 640 });
  try {
    await openMore(s.page);
    for (var i = 0; i < 20; i += 1) {
      var under = await s.page.evaluate(function () {
        var n = document.activeElement;
        if (n.id === 'mobilePublishBtn' || !n.closest('#mobileActions')) return '';
        var r = n.getBoundingClientRect();
        return r.bottom > document.getElementById('mobilePublishBtn').getBoundingClientRect().top && r.top < document.getElementById('mobilePublishBtn').getBoundingClientRect().bottom ? n.id : '';
      });
      assert.equal(under, '', 'in view while it has the focus');
      await s.page.keyboard.press('Tab');
    }
  } finally {
    await s.context.close();
  }
});

test('Publish from More opens as the top bar\'s did, and closing it gives More the focus', async function () {
  var s = await open(OWNER);
  try {
    await s.page.evaluate(function () { document.getElementById('publishModalBtn').click(); });
    var tab = await chosenTab(s.page);
    await s.page.keyboard.press('Escape');

    await openMore(s.page);
    var titles = await s.page.evaluate(function () {
      return ['publishModalBtn', 'mobilePublishBtn'].map(function (id) { return document.getElementById(id).title.replace(/ \([^)]*\)$/, ''); });
    });
    assert.equal(titles[1], titles[0], 'the same words say where it publishes');
    await s.page.tap('#mobilePublishBtn');
    assert.equal(await s.page.isVisible('#publishModal'), true, 'Publish opens');
    assert.equal(await s.page.isVisible('#mobileActions'), false, 'and the sheet has closed');
    assert.equal(await chosenTab(s.page), tab, 'on the same tab');
    assert.equal(await activeId(s.page), 'publishHeading');
    await s.page.keyboard.press('Escape');
    assert.equal(await activeId(s.page), 'mobileMoreBtn', 'Esc goes back to More');

    await openMore(s.page);
    await s.page.tap('#mobilePublishBtn');
    await s.page.tap('#closePublishModalBtn');
    assert.equal(await activeId(s.page), 'mobileMoreBtn', 'and so does ×');

    // The other ways in, with no Publish… in the top bar to press.
    await openMore(s.page);
    await s.page.tap('#mobileSettingsBtn');
    await s.page.evaluate(function () { document.getElementById('settingsPublishBtn').click(); });
    assert.equal(await s.page.isVisible('#publishModal'), true, 'Settings opens it');
    await s.page.keyboard.press('Escape');
    assert.equal(await activeId(s.page), 'mobileMoreBtn', 'and that ends on More too');
    await s.page.focus('.wo-editable');
    await s.page.keyboard.press('Control+Shift+B');
    assert.equal(await s.page.isVisible('#publishModal'), true, 'the shortcut opens it');
    await s.page.keyboard.press('Escape');
    assert.equal(await s.page.evaluate(function () { return Boolean(document.activeElement.closest('.wo-editable')); }), true, 'and the caret goes back to the text');
    assert.deepEqual(s.errors, []);
  } finally {
    await s.context.close();
  }
});

test('a finished draft\'s page: the words left in the bar are evenly spaced and Publish is in More', async function () {
  var s = await open(OWNER);
  try {
    await openMore(s.page);
    await s.page.tap('#mobilePublishBtn');
    await s.page.tap('#pubTabFile');
    var download = s.page.waitForEvent('download');
    await s.page.tap('#fileSaveDocxBtn');
    var confirm = s.page.locator('.wo-modal:visible button:has-text("anyway"), .wo-toast button:has-text("anyway")');
    if (await confirm.count()) await confirm.first().click();
    await download;
    await s.page.click('#wayOutMessage button:has-text("Mark as finished")');
    await s.page.waitForSelector('.wo-finished-page');
    checkBar(await bar(s.page, ['draftsMenuBtn', 'mobileFormatBtn', 'mobileMoreBtn']), OWNER.width, 'finished');
    await openMore(s.page);
    var there = await publishInSheet(s.page);
    assert.ok(there.whole && there.onTop, JSON.stringify(there));
    await s.page.tap('#mobilePublishBtn');
    assert.equal(await s.page.isVisible('#publishModal'), true, 'and still opens');
    await s.page.keyboard.press('Escape');
    assert.equal(await activeId(s.page), 'mobileMoreBtn');
    assert.deepEqual(s.errors, []);
  } finally {
    await s.context.close();
  }
});

test('from 641 px nothing of this applies: the count shows, and Publish is where it was', async function () {
  var s = await open({ width: 641, height: 800 });
  try {
    for (var width of [641, 1099, 1100, 1366]) {
      await s.page.setViewportSize({ width: width, height: 800 });
      var look = await s.page.evaluate(function () {
        document.getElementById('mobileActions').classList.remove('wo-hidden');
        return {
          library: document.getElementById('draftsMenuBtn').innerText.trim(), bar: document.getElementById('mobileBar').getClientRects().length,
          top: document.getElementById('publishModalBtn').getClientRects().length, sheet: getComputedStyle(document.getElementById('mobilePublishBtn')).position
        };
      });
      assert.match(look.library, /^Library \(\d+\)$/, width + ' px');
      assert.equal(look.bar, 0, width + ' px: no bottom bar');
      assert.equal(look.top, width >= 1100 ? 1 : 0, width + ' px: the top bar\'s Publish…');
      assert.equal(look.sheet, 'static', width + ' px: More\'s Publish isn\'t held at the foot');
    }
  } finally {
    await s.context.close();
  }
});
