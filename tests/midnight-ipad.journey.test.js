'use strict';

// Slice U10 (issue #21, the owner's decisions of 13 December 2026): Midnight blue on the iPad at
// 1180 × 820 by touch: (1) the count line at 4.5:1 or more, still quieter than the text; (2) the
// line for a new take drawn as the takes above it, never as a box; (3) Return in a take opens a
// new take line, whether Safari's keyboard sends a keydown Enter or only a beforeinput. Midnight's
// headings and lists in the Bringhurst style, on the 36.3 px grid. And the save status, every
// theme, in one line of plain time. WRITE_ON_CHROMIUM names a Chromium binary when Playwright's
// own build isn't installed.
var test = require('node:test');
var assert = require('node:assert/strict');
var fs = require('node:fs');
var http = require('node:http');
var path = require('node:path');
var chromium = require('playwright').chromium;
var withoutTour = require('./helpers/no-tour.js').withoutTour;

var HTML = path.resolve(__dirname, '..', 'write_on.html');
var IPAD = { width: 1180, height: 820 };
var LINE = 36.3; // Midnight's text line: 20 px at 1.815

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

/** The app at the iPad's size, by touch, in a theme chosen from Settings, with `blocks` as its draft. */
async function open(theme, blocks, opts) {
  var o = opts || {};
  var context = await browser.newContext({ viewport: IPAD, hasTouch: o.touch !== false });
  if (o.clock) await context.clock.install({ time: new Date(2026, 11, 13, 21, 0, 0) });
  var page = await context.newPage();
  var errors = [];
  page.on('pageerror', function (err) { errors.push(err.message); });
  await page.goto(baseUrl);
  await page.waitForSelector('.wo-editable');
  await page.evaluate(function () { return window.WriteOnApp.getState().recoveryReady; });
  await page.evaluate(function (a) {
    var C = window.WriteOnCore;
    var doc = window.WriteOnApp.getDoc();
    doc.title = 'A garden log';
    doc.blocks = a.blocks.map(function (b) { return C.createBlock(b[0], [b[1]]); });
    window.WriteOnApp.switchDraft(doc.id);
    document.querySelector('#settingTheme input[value="' + a.theme + '"]').click();
  }, { blocks: blocks, theme: theme });
  await page.evaluate(function () {
    return document.fonts.load('20px "IBM Plex Mono"').then(function () { return document.fonts.ready; }).then(function () { return true; });
  });
  await settled(page);
  return { context: context, page: page, errors: errors };
}

/** Waits out the theme's fade, so colours are read as they end (U7's lesson). */
function settled(page) {
  return page.waitForFunction(function () {
    return document.getAnimations().every(function (a) { return a.playState !== 'running'; });
  });
}

var GARDEN = [
  ['h1', 'A garden log'],
  ['p', 'A garden log is the {cheapest || humblest || plainest} tool a grower owns.'],
  ['p', 'Write down the plain facts first: the date, the weather, what went into the ground.']
];

async function focusMode(page) {
  await page.evaluate(function () { document.getElementById('chromeToggleBtn').click(); });
  await page.waitForSelector('#minimalHud:not(.wo-hidden)');
}

async function openTakes(page) {
  await page.tap('.wo-alt');
  await page.waitForSelector('#altPopover:not(.wo-hidden)');
  await page.evaluate(function () { return document.fonts.ready.then(function () { return true; }); });
}

function takes(page) {
  return page.evaluate(function () {
    return Array.prototype.map.call(document.querySelectorAll('#altOptionsList .wo-alt-option-input'), function (i) { return i.value; });
  });
}

function focused(page) {
  return page.evaluate(function () { return document.activeElement && (document.activeElement.id || document.activeElement.className); });
}

/** WCAG's contrast of two computed colours (rgb or rgba over `under`). */
function contrastOf(page, fg, bg) {
  return page.evaluate(function (c) {
    function parse(s) { return s.match(/[\d.]+/g).map(Number); }
    function lum(rgb) {
      var v = rgb.slice(0, 3).map(function (x) { x /= 255; return x <= 0.03928 ? x / 12.92 : Math.pow((x + 0.055) / 1.055, 2.4); });
      return 0.2126 * v[0] + 0.7152 * v[1] + 0.0722 * v[2];
    }
    var a = lum(parse(c.fg));
    var b = lum(parse(c.bg));
    return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
  }, { fg: fg, bg: bg });
}

test('Midnight blue on the iPad: the count line is 4.5:1 or more on the page, and still quieter than the text', async function () {
  var s = await open('jason-midnight', GARDEN);
  try {
    await focusMode(s.page);
    await settled(s.page);
    var inks = await s.page.evaluate(function () {
      return {
        count: getComputedStyle(document.getElementById('minCountText')).color,
        text: getComputedStyle(document.querySelector('.wo-block[data-type="p"] .wo-editable')).color,
        page: getComputedStyle(document.body).backgroundColor,
        shown: document.getElementById('minCountText').getClientRects().length > 0
      };
    });
    assert.equal(inks.shown, true, 'the count line shows');
    var count = await contrastOf(s.page, inks.count, inks.page);
    var text = await contrastOf(s.page, inks.text, inks.page);
    assert.ok(count >= 4.5, 'count line ' + count.toFixed(2) + ':1 on the page');
    assert.ok(count < text, 'quieter than the text (' + count.toFixed(2) + ' < ' + text.toFixed(2) + ')');
    assert.deepEqual(s.errors, []);
  } finally {
    await s.context.close();
  }
});

test('Midnight blue on the iPad: the line for a new take is drawn as the takes above it, not as a box', async function () {
  var s = await open('jason-midnight', GARDEN);
  try {
    await focusMode(s.page);
    await openTakes(s.page);
    await s.page.tap('#altNewInput');
    assert.equal(await focused(s.page), 'altNewInput');
    var line = await s.page.evaluate(function () {
      var cs = getComputedStyle(document.getElementById('altNewInput'));
      var take = getComputedStyle(document.querySelector('#altOptionsList .wo-alt-option-input'));
      return {
        outline: cs.outlineStyle === 'none' || parseFloat(cs.outlineWidth) === 0,
        border: cs.borderTopStyle, bg: cs.backgroundColor, shadow: cs.boxShadow, appearance: cs.appearance,
        takeBorder: take.borderTopStyle,
        mark: getComputedStyle(document.getElementById('altAddForm'), '::before').backgroundColor,
        accent: getComputedStyle(document.documentElement).getPropertyValue('--wo-accent').trim()
      };
    });
    assert.equal(line.outline, true, 'no focus ring round the line');
    assert.equal(line.border, 'none', 'no border');
    assert.equal(line.bg, 'rgba(0, 0, 0, 0)', 'no fill');
    assert.equal(line.shadow, 'none', 'no inset shadow');
    assert.equal(line.appearance, 'none', 'no field drawn by the browser (Safari draws one)');
    assert.equal(line.takeBorder, 'none', 'as the takes above it');
    await s.page.tap('#altOptionsList .wo-alt-option-input');
    var editing = await s.page.evaluate(function () {
      var cs = getComputedStyle(document.activeElement);
      return { cls: document.activeElement.className, ring: cs.outlineStyle === 'none' || parseFloat(cs.outlineWidth) === 0 };
    });
    assert.match(editing.cls, /wo-alt-option-input/);
    assert.equal(editing.ring, true, 'a take being edited is a line too');
    assert.equal(line.mark, 'rgb(127, 121, 207)', 'its bullet lit while typing shows where the caret is');
    assert.deepEqual(s.errors, []);
  } finally {
    await s.context.close();
  }
});

test('Midnight blue on the iPad: Return in a take opens a new take line under the takes; Return there adds it', async function () {
  var s = await open('jason-midnight', GARDEN);
  try {
    await focusMode(s.page);
    await openTakes(s.page);
    var inputs = await s.page.$$('#altOptionsList .wo-alt-option-input');
    await inputs[1].tap();
    await s.page.keyboard.press('End');
    await s.page.keyboard.type('r');
    await s.page.keyboard.press('Enter');
    assert.equal(await focused(s.page), 'altNewInput', 'Return in "humblestr" goes to the new take line');
    assert.deepEqual(await takes(s.page), ['cheapest', 'humblestr', 'plainest'], 'the edited take kept, nothing added');

    await s.page.keyboard.type('thriftiest');
    await s.page.keyboard.press('Enter');
    assert.deepEqual(await takes(s.page), ['cheapest', 'humblestr', 'plainest', 'thriftiest'], 'Return adds the take');
    assert.equal(await focused(s.page), 'altNewInput', 'and the line is ready for another');

    await s.page.tap('#altOptionsList .wo-alt-option-input'); // the list was drawn again
    await s.page.keyboard.press('Shift+Enter');
    assert.notEqual(await focused(s.page), 'altNewInput', 'Shift+Return is as it was');
    await s.page.keyboard.press('Escape');
    assert.equal(await s.page.evaluate(function () { return document.getElementById('altPopover').classList.contains('wo-hidden'); }), true, 'Esc closes');
    assert.deepEqual(s.errors, []);
  } finally {
    await s.context.close();
  }
});

test('Midnight blue on the iPad: Return from Safari\'s keyboard, a beforeinput with no keydown, or after a composition, adds the take', async function () {
  var s = await open('jason-midnight', GARDEN);
  try {
    await focusMode(s.page);
    await openTakes(s.page);
    var inputs = await s.page.$$('#altOptionsList .wo-alt-option-input');
    await inputs[2].tap();
    var moved = await s.page.evaluate(function () {
      var take = document.querySelectorAll('#altOptionsList .wo-alt-option-input')[2];
      var ev = new InputEvent('beforeinput', { inputType: 'insertLineBreak', bubbles: true, cancelable: true });
      take.dispatchEvent(ev);
      return { prevented: ev.defaultPrevented, at: document.activeElement.id };
    });
    assert.deepEqual(moved, { prevented: true, at: 'altNewInput' }, 'a line break from the keyboard goes to the new take line');

    await s.page.keyboard.type('frugal');
    var added = await s.page.evaluate(function () {
      var input = document.getElementById('altNewInput');
      var composing = new KeyboardEvent('keydown', { key: 'Enter', isComposing: true, bubbles: true, cancelable: true });
      input.dispatchEvent(composing);
      var before = document.querySelectorAll('#altOptionsList .wo-alt-option-row').length;
      var ev = new InputEvent('beforeinput', { inputType: 'insertParagraph', bubbles: true, cancelable: true });
      input.dispatchEvent(ev);
      return { whileComposing: before, prevented: ev.defaultPrevented, rows: document.querySelectorAll('#altOptionsList .wo-alt-option-row').length, value: input.value };
    });
    assert.equal(added.whileComposing, 3, 'an Enter that ends a composition adds nothing');
    assert.equal(added.prevented, true);
    assert.equal(added.rows, 4, 'the keyboard\'s Return adds the take');
    assert.equal(added.value, '', 'and empties the line');
    assert.deepEqual((await takes(s.page)).slice(-1), ['frugal']);
    assert.deepEqual(s.errors, []);
  } finally {
    await s.context.close();
  }
});

var SAMPLE = [
  ['h1', 'A garden log'],
  ['p', 'A garden log is the cheapest tool a grower owns.'],
  ['h2', 'What to write down'],
  ['p', 'Write down the plain facts first.'],
  ['h3', 'The weather'],
  ['p', 'Rain, frost and the first warm day.'],
  ['ul', 'the date'],
  ['ul', 'the weather'],
  ['ul', 'what went in, and where'],
  ['p', 'Opinions can wait.'],
  ['ol', 'sow'],
  ['ol', 'water'],
  ['p', 'A log full of feelings is a diary.']
];

function blockBoxes(page) {
  return page.evaluate(function () {
    return Array.prototype.map.call(document.querySelectorAll('.wo-block'), function (b) {
      var e = b.querySelector('.wo-editable');
      var cs = getComputedStyle(e);
      var r = e.getBoundingClientRect();
      return { type: b.getAttribute('data-type'), top: r.top, bottom: r.bottom, size: parseFloat(cs.fontSize), weight: cs.fontWeight, style: cs.fontStyle, lh: parseFloat(cs.lineHeight), color: cs.color, family: cs.fontFamily };
    });
  });
}

test('Midnight blue: headings in the Bringhurst style and tight lists keep every line on the 36.3 px grid', async function () {
  var s = await open('jason-midnight', SAMPLE, { touch: false });
  try {
    var b = await blockBoxes(s.page);
    var first = b[1].top;
    b.forEach(function (x, i) {
      if (x.type === 'h1') return;
      var off = (x.top - first) / LINE;
      assert.ok(Math.abs(off - Math.round(off)) < 0.02, 'block ' + i + ' (' + x.type + ') on the grid: ' + off.toFixed(3) + ' lines');
    });
    var h1 = b[0];
    var h2 = b[2];
    var h3 = b[4];
    assert.ok(Math.abs(h1.size - 20 * 4 / 3) < 0.05, 'H1 a fourth up: ' + h1.size);
    assert.equal(h1.weight, '700');
    assert.ok(Math.abs(h1.lh - LINE) < 0.05, 'H1 on one text line: ' + h1.lh);
    assert.ok(Math.abs(b[1].top - h1.top - 2 * LINE) < 0.5, 'a blank line under H1');
    assert.equal(h2.size, 20, 'H2 at text size');
    assert.equal(h2.weight, '700', 'bold');
    assert.ok(Math.abs(h2.top - b[1].top - 3 * LINE) < 0.5, 'two blank lines above H2');
    assert.ok(Math.abs(b[3].top - h2.top - 2 * LINE) < 0.5, 'one under it');
    assert.equal(h3.size, 20, 'H3 at text size');
    assert.equal(h3.style, 'italic');
    assert.equal(h3.weight, '400', 'regular weight');
    assert.ok(Math.abs(b[7].top - b[6].top - LINE) < 0.5, 'a list\'s items on consecutive lines');
    assert.ok(Math.abs(b[8].top - b[7].top - LINE) < 0.5);
    assert.ok(Math.abs(b[6].top - b[5].top - 2 * LINE) < 0.5, 'a blank line before the list');
    assert.ok(Math.abs(b[9].top - b[8].top - 2 * LINE) < 0.5, 'and after it');
    assert.ok(Math.abs(b[11].top - b[10].top - LINE) < 0.5, 'numbered too');
    assert.equal(h1.color, h2.color, 'the heading ink kept');
    assert.equal(h1.family, b[1].family, 'and the face');
    assert.deepEqual(s.errors, []);
  } finally {
    await s.context.close();
  }
});

test('The other themes keep their own headings and lists', async function () {
  var s = await open('gwilym-light', SAMPLE, { touch: false });
  try {
    var b = await blockBoxes(s.page);
    // U21 (the owner, 15 December 2026): outside Midnight blue, H3 is italic and regular too,
    // under an upright bold H2; only the sizes and spacing stay the other themes' own.
    assert.equal(b[4].weight, '400', 'H3 regular');
    assert.equal(b[4].style, 'italic');
    assert.ok(b[2].size > 20, 'H2 larger than the text');
    assert.ok(b[7].top - b[6].bottom > 4, 'list items keep their gap');
    assert.deepEqual(s.errors, []);
  } finally {
    await s.context.close();
  }
});

/** The status's words and its popout's lines (not the logo's line at its foot, U12). */
function said(page) {
  return page.evaluate(function () {
    return {
      text: document.getElementById('saveStatus').textContent,
      tip: Array.prototype.map.call(document.querySelectorAll('#saveStatusTip > div:not(.wo-save-tip-foot)'), function (n) { return n.textContent; })
    };
  });
}

async function typeAndSave(page) {
  await page.click('.wo-block[data-type="p"] .wo-editable');
  await page.keyboard.press('End');
  await page.keyboard.type(' More.');
  await page.clock.runFor(1000);
  await page.waitForFunction(function () { return document.getElementById('saveStatus').textContent.indexOf('Saving') === -1; });
}

for (var theme of ['jason-midnight', 'gwilym-light']) {
  (function (theme) {
    test('The save status in ' + theme + ' says one line in plain time, and moves on by itself', async function () {
      var s = await open(theme, GARDEN, { clock: true, touch: false });
      try {
        await typeAndSave(s.page);
        assert.deepEqual(await said(s.page), { text: 'Saved just now', tip: ['Saved just now'] });
        await s.page.clock.runFor(5 * 60 * 1000 + 15000); // said again every 15 s
        assert.deepEqual(await said(s.page), { text: 'Saved 5 minutes ago', tip: ['Saved 5 minutes ago'] }, 'without a new save');
        await s.page.clock.runFor(60 * 60 * 1000);
        assert.equal((await said(s.page)).text, 'Saved at 21:00');
        assert.deepEqual(s.errors, []);
      } finally {
        await s.context.close();
      }
    });
  })(theme);
}
