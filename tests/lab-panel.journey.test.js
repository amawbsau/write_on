'use strict';

// Slice U9 (issue #21; the owner's decision of 13 December): with the Lab open, no text and no
// margin note sits under the panel, in every theme; the Source view's button holds its words and
// its syntax hint doesn't wrap beside it; focus mode's × says what it closes and sits with the icons.
var test = require('node:test');
var assert = require('node:assert/strict');
var fs = require('node:fs');
var http = require('node:http');
var path = require('node:path');
var chromium = require('playwright').chromium;
var withoutTour = require('./helpers/no-tour.js').withoutTour;

var HTML = path.resolve(__dirname, '..', 'write_on.html');
var THEMES = ['light', 'dark', 'jason-midnight', 'gwilym-light', 'gwilym-dark'];
var SIZES = [{ width: 1180, height: 820 }, { width: 1366, height: 900 }];
var DRAFT = [
  'We have built the best heating system in the north, and it is very quiet. You overwrite the old draft each time you save, a habit worth breaking, because the long lines of this paragraph reach the right edge of the text column.',
  'Many families have moved in since. Learn more. It is very very important that you read every word of this paragraph, because the people who wrote it think that it really matters to you.',
  'You will find that the system is simple. You will find that the cost is low. You will find that we are here to help, every single day of the week, all year round.'
];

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

/** The app in theme at viewport; options.touch for an iPad. Page errors are collected. */
async function openIn(theme, viewport, options) {
  var touch = Boolean(options && options.touch);
  var context = await browser.newContext({ viewport: viewport, hasTouch: touch, isMobile: touch });
  var page = await context.newPage();
  var errors = [];
  page.on('pageerror', function (err) { errors.push(err.message); });
  await page.addInitScript(function (t) {
    if (!localStorage.getItem('writeon_settings_v1')) localStorage.setItem('writeon_settings_v1', JSON.stringify({ theme: t }));
  }, theme);
  await page.goto(baseUrl);
  await page.waitForSelector('.wo-editable');
  await page.evaluate(function () { return window.WriteOnApp.getState().recoveryReady; });
  return { context: context, page: page, errors: errors };
}

/** Review, the draft's checks on, the notes by hand. */
async function openReviewByHand(page) {
  await page.evaluate(function (text) {
    var App = window.WriteOnApp;
    var draft = window.WriteOnCore.parseWorkingMarkdown(text.join('\n\n') + '\n', { title: 'Launch page' });
    draft.meta = { clearWriting: true };
    App.getState().docs.unshift(draft);
    App.switchDraft(draft.id);
    App.setViewMode('review');
    var select = document.getElementById('settingReviewNotes');
    select.value = 'hand';
    select.dispatchEvent(new Event('change', { bubbles: true }));
  }, DRAFT);
  await page.waitForSelector('#handInk .wo-hand-note');
}

/** Where the text, the notes and the Lab are. */
function measure(page) {
  return page.evaluate(function () {
    function box(r) { return { left: r.left, right: r.right, top: r.top, bottom: r.bottom }; }
    var lab = document.getElementById('labDrawer');
    var open = !lab.classList.contains('wo-hidden') && lab.getBoundingClientRect().width > 0;
    var lines = [];
    document.querySelectorAll('#editorContainer .wo-editable').forEach(function (e) {
      var range = document.createRange();
      range.selectNodeContents(e);
      Array.prototype.forEach.call(range.getClientRects(), function (r) { if (r.width > 0) lines.push(box(r)); });
    });
    var notes = Array.prototype.map.call(document.querySelectorAll('#handInk .wo-hand-note'), function (n) {
      return box(n.getBoundingClientRect());
    });
    return {
      lab: open ? box(lab.getBoundingClientRect()) : null,
      width: document.documentElement.clientWidth,
      lines: lines,
      notes: notes,
      inMargin: document.getElementById('handInk').classList.contains('is-margin'),
      textRight: document.getElementById('editorContainer').getBoundingClientRect().right,
      pageFits: document.documentElement.scrollWidth <= window.innerWidth
    };
  });
}

function overlaps(a, b) {
  return a.left < b.right - 0.5 && b.left < a.right - 0.5 && a.top < b.bottom - 0.5 && b.top < a.bottom - 0.5;
}

async function toggleLab(page) {
  await page.evaluate(function () { document.getElementById('labToggleBtn').click(); });
  await page.evaluate(function () { return new Promise(function (r) { requestAnimationFrame(function () { requestAnimationFrame(r); }); }); });
}

test('with the Lab open, at 1180 and 1366 px in every theme, no text and no margin note sits under the panel', async function () {
  for (var s = 0; s < SIZES.length; s += 1) {
    for (var t = 0; t < THEMES.length; t += 1) {
      var where = THEMES[t] + ' at ' + SIZES[s].width;
      var opened = await openIn(THEMES[t], SIZES[s]);
      try {
        var page = opened.page;
        await openReviewByHand(page);
        var closed = await measure(page);
        assert.equal(closed.lab, null, where + ': the Lab starts closed');
        assert.ok(closed.lines.length > 0, where + ': text on the page');

        await toggleLab(page);
        var look = await measure(page);
        assert.ok(look.lab, where + ': the Lab opens');
        var under = look.lines.filter(function (l) { return overlaps(l, look.lab); });
        assert.equal(under.length, 0, where + ': ' + under.length + ' lines of text under the Lab');
        assert.ok(look.textRight <= look.lab.left - 24, where + ': the text column ends clear of the Lab (' + look.textRight + ' vs ' + look.lab.left + ')');
        assert.equal(look.notes.length, closed.notes.length, where + ': the same notes, open or closed');
        var hidden = look.notes.filter(function (n) { return overlaps(n, look.lab); });
        assert.equal(hidden.length, 0, where + ': ' + hidden.length + ' notes under the Lab');
        if (look.inMargin) {
          assert.ok(look.notes.every(function (n) { return n.left >= look.textRight && n.right <= look.lab.left; }), where + ': in the margin, between the text and the Lab');
        } else {
          assert.ok(look.notes.every(function (n) { return n.right <= look.lab.left; }), where + ': at the foot, clear of the Lab');
        }
        assert.ok(look.pageFits, where + ': nothing wider than the window');

        await toggleLab(page);
        var after = await measure(page);
        assert.equal(after.lab, null, where + ': the Lab closes');
        assert.equal(after.inMargin, closed.inMargin, where + ': the notes go back where they were');
        assert.equal(after.notes.length, closed.notes.length, where + ': every note still there');
        assert.deepEqual(opened.errors, []);
      } finally {
        await opened.context.close();
      }
    }
  }
});

test('the margin notes move as the window narrows or widens with the Lab open', async function () {
  var opened = await openIn('jason-midnight', { width: 1366, height: 900 });
  try {
    var page = opened.page;
    await openReviewByHand(page);
    await toggleLab(page);
    var wide = await measure(page);
    assert.ok(wide.inMargin, 'beside the page at 1366, with room between it and the Lab');
    await page.setViewportSize({ width: 1180, height: 820 });
    await page.waitForFunction(function () { return !document.getElementById('handInk').classList.contains('is-margin'); });
    var narrow = await measure(page);
    assert.equal(narrow.notes.filter(function (n) { return overlaps(n, narrow.lab); }).length, 0, 'at the foot at 1180, none under the Lab');
    assert.deepEqual(opened.errors, []);
  } finally {
    await opened.context.close();
  }
});

/** How the Source view's header sits, with a stand-in for Safari's own button and textarea font. */
function sourceHeader(page) {
  return page.evaluate(function () {
    var button = document.getElementById('applySourceBtn');
    var legend = document.querySelector('#sourceView .wo-source-legend');
    var b = button.getBoundingClientRect();
    var range = document.createRange();
    range.selectNodeContents(button);
    var words = Array.prototype.filter.call(range.getClientRects(), function (r) { return r.width > 0; });
    var items = Array.prototype.map.call(legend.querySelectorAll('.wo-source-legend-item'), function (item) {
      // An inline box has one rect per line it runs over.
      var rects = item.getClientRects();
      var last = rects[rects.length - 1];
      return { text: item.textContent, lines: rects.length, inside: last.right <= legend.getBoundingClientRect().right + 0.5 };
    });
    var l = legend.getBoundingClientRect();
    return {
      font: getComputedStyle(button).fontFamily,
      textareaFont: getComputedStyle(document.getElementById('sourceTextarea')).fontFamily,
      wordsInside: words.every(function (r) { return r.left >= b.left - 0.5 && r.right <= b.right + 0.5 && r.top >= b.top - 0.5 && r.bottom <= b.bottom + 0.5; }),
      fits: button.scrollWidth <= button.clientWidth + 1,
      items: items,
      buttonUnderHint: b.top >= l.bottom - 0.5,
      onScreen: b.left >= 0 && b.right <= window.innerWidth
    };
  });
}

test('the Source view: its button holds its words and its hint keeps each piece whole, in every theme and on a phone', async function () {
  var sizes = [{ width: 1180, height: 820 }, { width: 390, height: 844 }];
  for (var s = 0; s < sizes.length; s += 1) {
    for (var t = 0; t < THEMES.length; t += 1) {
      var where = THEMES[t] + ' at ' + sizes[s].width;
      var opened = await openIn(THEMES[t], sizes[s], { touch: true });
      try {
        var page = opened.page;
        await page.addStyleTag({ content: ':where(button, textarea) { font-family: "Courier New", monospace; font-size: 17px; letter-spacing: 1px; }' });
        await page.evaluate(function () { document.getElementById('mobileSourceBtn').click(); });
        await page.waitForSelector('#sourceView:not(.wo-hidden)');
        var look = await sourceHeader(page);
        assert.doesNotMatch(look.font, /Courier New/, where + ': the button’s font is the page’s, not the browser’s');
        assert.doesNotMatch(look.textareaFont, /Courier New/, where + ': and the source’s');
        assert.ok(look.fits && look.wordsInside, where + ': the button holds its words');
        assert.ok(look.onScreen, where + ': the button on the screen');
        assert.ok(look.buttonUnderHint, where + ': the hint runs above the button, not beside it');
        assert.equal(look.items.length, 5, where + ': five pieces of syntax');
        look.items.forEach(function (item) {
          assert.equal(item.lines, 1, where + ': “' + item.text + '” on one line');
          assert.ok(item.inside, where + ': “' + item.text + '” inside the header');
        });

        // Narrower than its words, the button wraps them inside itself instead of spilling.
        await page.evaluate(function () { document.querySelector('#sourceView .wo-source-header').style.width = '170px'; });
        var tight = await sourceHeader(page);
        assert.ok(tight.fits && tight.wordsInside, where + ': at 170 px the button still holds its words');
        assert.deepEqual(opened.errors, []);
      } finally {
        await opened.context.close();
      }
    }
  }
});

test('focus mode’s × names what it closes and, in Midnight blue, sits level with the keyboard icon', async function () {
  for (var t = 0; t < THEMES.length; t += 1) {
    var opened = await openIn(THEMES[t], { width: 1180, height: 820 }, { touch: true });
    try {
      var page = opened.page;
      await page.evaluate(function () { document.getElementById('chromeToggleBtn').click(); });
      await page.waitForSelector('#minExpandChromeBtn', { state: 'visible' });
      var look = await page.evaluate(function () {
        var leave = document.getElementById('minExpandChromeBtn');
        var key = document.getElementById('minPaletteBtn').getBoundingClientRect();
        var r = leave.getBoundingClientRect();
        return {
          text: leave.innerText.replace(/\s+/g, ' ').trim(),
          label: leave.getAttribute('aria-label'),
          middle: (r.top + r.bottom) / 2,
          keyMiddle: (key.top + key.bottom) / 2,
          clearOfKey: r.right <= key.left || r.left >= key.right,
          onScreen: r.left >= 0 && r.right <= window.innerWidth && r.top >= 0,
          tall: r.height
        };
      });
      assert.match(look.text, /Leave focus/, THEMES[t] + ': the × says what it closes');
      assert.equal(look.label, 'Leave focus mode');
      assert.ok(look.onScreen, THEMES[t] + ': on the screen');
      assert.ok(look.tall >= 44, THEMES[t] + ': a 44 px target by touch');
      if (THEMES[t] === 'jason-midnight') {
        assert.ok(Math.abs(look.middle - look.keyMiddle) <= 2, 'level with the keyboard icon (' + look.middle + ' vs ' + look.keyMiddle + ')');
        assert.ok(look.clearOfKey, 'beside it, not over it');
      }
      await page.click('#minExpandChromeBtn');
      assert.equal(await page.evaluate(function () { return document.documentElement.getAttribute('data-chrome'); }), 'full', THEMES[t] + ': it still leaves focus mode');
      assert.deepEqual(opened.errors, []);
    } finally {
      await opened.context.close();
    }
  }
});
