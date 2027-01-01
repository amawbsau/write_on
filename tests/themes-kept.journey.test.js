'use strict';

// What every theme keeps, moved here from Midnight blue's own journeys when it was cut (removal 16):
// Return in a take, the save status's one line, the themes' headings and lists, ghost visibility and
// the takes' and Lab guide's buttons. In real Chromium.
var test = require('node:test');
var lookSettled = require('./helpers/look-settled.js').lookSettled;
var assert = require('node:assert/strict');
var staticPage = require('./helpers/chromium.js').staticPage;

var app = staticPage();

var IPAD = { width: 1180, height: 820 };

/** The app at the iPad's size, by touch, in a theme chosen from Settings, with `blocks` as its draft. */
async function open(theme, blocks, opts) {
  var o = opts || {};
  var context = await app.browser.newContext({ viewport: IPAD, hasTouch: o.touch !== false });
  if (o.clock) await context.clock.install({ time: new Date(2026, 11, 13, 21, 0, 0) });
  var page = await context.newPage();
  var errors = [];
  page.on('pageerror', function (err) { errors.push(err.message); });
  await page.goto(app.baseUrl);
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
  await lookSettled(page); // measured once the change of theme has crossed over
  await page.evaluate(function () {
    return document.fonts.ready.then(function () { return true; });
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

test('On the iPad, Return in a take opens a new take line under the takes; Return there adds it', async function () {
  var s = await open('gwilym-light', GARDEN);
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

test('On the iPad, Return from Safari\'s keyboard, a beforeinput with no keydown, or after a composition, adds the take', async function () {
  var s = await open('gwilym-light', GARDEN);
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

test('A theme\'s own headings and lists', async function () {
  var s = await open('gwilym-light', SAMPLE, { touch: false });
  try {
    var b = await blockBoxes(s.page);
    // U21 (the owner, 15 December 2026): H3 is italic and regular too,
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

for (var theme of ['tock-dark', 'gwilym-light']) {
  (function (theme) {
    test('The save status in ' + theme + ' says one line in plain time, and moves on by itself', async function () {
      var s = await open(theme, GARDEN, { clock: true, touch: false });
      try {
        await typeAndSave(s.page);
        assert.deepEqual(await said(s.page), { text: 'Saved just now', tip: ['Saved just now'] });
        await s.page.clock.runFor(5 * 60 * 1000 + 15000); // said again every 15 s
        assert.deepEqual(await said(s.page), { text: 'Saved 5 minutes ago', tip: ['Saved 5 minutes ago'] }, 'without a new save');
        await s.page.clock.runFor(60 * 60 * 1000);
        assert.equal((await said(s.page)).text, 'Saved today at 21:00');
        assert.deepEqual(s.errors, []);
      } finally {
        await s.context.close();
      }
    });
  })(theme);
}

test('A dark look keeps its own paper, its palette key in focus mode', async function () {
  var s = await open('tock-dark', GARDEN, { touch: false });
  try {
    assert.equal(await s.page.evaluate(function () { return getComputedStyle(document.body).backgroundColor; }), 'rgb(23, 21, 18)');
    await focusMode(s.page);
    assert.equal(await s.page.evaluate(function () { return document.getElementById('minPaletteKey').getClientRects().length > 0; }), true);
    assert.deepEqual(s.errors, []);
  } finally {
    await s.context.close();
  }
});

test('Ghosted text keeps the ghost visibility setting', async function () {
  var s = await open('tock-dark', [['p', 'A garden log. {~~It costs a notebook.~~}']], { touch: false });
  try {
    var o = await s.page.evaluate(function () { return parseFloat(getComputedStyle(document.querySelector('.wo-ghost')).opacity); });
    assert.ok(Math.abs(o - 0.58) <= 0.01, 'ghost opacity ' + o);
    assert.deepEqual(s.errors, []);
  } finally {
    await s.context.close();
  }
});

function shown(page, selector) {
  return page.evaluate(function (sel) {
    return Array.prototype.map.call(document.querySelectorAll(sel), function (n) { return n.getClientRects().length > 0; });
  }, selector);
}

test('A take\'s buttons are all shown, and focus mode\'s Lab button opens the Lab, the guide with its close', async function () {
  var s = await open('tock-dark', GARDEN);
  try {
    // "?? Suggest" is offered only when it has a take (writing help item 6, the owner's decision of
    // 13 December 2026): offline there is no synonym for "cheapest", so an AI provider is set up.
    await s.page.evaluate(function () {
      var settings = window.WriteOnApp.getState().settings;
      settings.provider = 'openai';
      settings.apiKey = 'sk-takes-buttons-test';
    });
    await openTakes(s.page);
    var kept = await shown(s.page, '#altAddForm button, #altSettleBtn, #altBlindSettleBtn, #altMoreBtn');
    assert.deepEqual(kept, [true, true, true, true, true]);
    await s.page.keyboard.press('Escape');
    await focusMode(s.page);
    await s.page.click('#minLabBtn');
    await s.page.waitForSelector('#labDrawer:not(.wo-hidden)');
    await s.page.evaluate(function () { window.WriteOnApp.openLabGuideOverlay(true); });
    assert.deepEqual(await shown(s.page, '#closeLabGuideBtn'), [true]);
  } finally {
    await s.context.close();
  }
});
