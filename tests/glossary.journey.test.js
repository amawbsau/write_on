'use strict';

// Insert glossary, and the tick that takes out a note that is done (stream #420, brief T3; ADR 0097), in Chromium:
// by mouse, by touch and by the keyboard alone, in the four looks, at 390 px and at the largest text, offline and
// signed in, and the first definition typed where the press leaves the writer.
var test = require('node:test');
var assert = require('node:assert/strict');
var app = require('./helpers/chromium.js').staticPage();
var heldAtLargest = require('./helpers/text-size.js').heldAtLargest;
var lookSettled = require('./helpers/look-settled.js').lookSettled;
var textSize = require('./helpers/text-size.js').textSize;
var hosted = require('./helpers/signed-in.js');

var SIZES = {
  desktop: { viewport: { width: 1280, height: 900 } },
  ipad: { viewport: { width: 820, height: 1180 }, hasTouch: true, isMobile: true },
  phone: { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true }
};
var THEMES = ['tock-light', 'tock-dark', 'gwilym-light', 'gwilym-dark'];
var FILLER = Array.from({ length: 25 }, function (_, i) { return 'Paragraph ' + i + ' of a report about walls.'; }).join('\n\n');
var REPORT = 'A cold corner [? find a reference], and a [= U-value] of 0.1 [? which standard, and who was the first to say so in print?].\n\n' + FILLER + '\n\nThe [= thermal bridge] at the [= sill] [? measure it].';

/** The app open on a draft, with the Lab open; `account` signs in first. */
async function open(md, size, account) {
  var context = await app.browser.newContext(SIZES[size]);
  var page = await context.newPage();
  page.setDefaultTimeout(8000);
  if (account) await hosted.signedIn(page);
  await page.goto(app.baseUrl);
  await page.waitForFunction(function () { return window.WriteOnApp && window.WriteOnApp.getDoc(); });
  await page.evaluate(function () { return window.WriteOnApp.getState().recoveryReady; });
  if (account) await hosted.accountReady(page);
  await page.addStyleTag({ content: '.wo-editor-blocks, #labDrawer { text-rendering: geometricPrecision !important; }' });
  await page.evaluate(function (given) {
    var piece = window.WriteOnCore.parseWorkingMarkdown(given, { title: 'Report' });
    window.WriteOnApp.getState().docs.unshift(piece);
    window.WriteOnApp.switchDraft(piece.id);
    document.activeElement.blur();
    window.WriteOnApp.toggleLabDrawer(true);
    document.getElementById('labGlossary').open = true;
  }, md);
  await page.evaluate(function () { return document.fonts.ready; });
  return page;
}

function look(page, theme) {
  return page.evaluate(function (id) { document.querySelector('#settingTheme input[value="' + id + '"]').click(); }, theme).then(function () { return lookSettled(page); });
}

/** The Markdown of every paragraph, its spaces alike. */
function kept(page) {
  return page.evaluate(function () { return window.WriteOnApp.getDoc().blocks.map(function (b) { return b.variants[b.activeVariant].replace(/\u00a0/g, ' '); }); });
}

/** Waits for the draft to be `want`, and asserts that it is. */
async function draftIs(page, want, why) {
  var got = null;
  for (var until = Date.now() + 8000; Date.now() < until; await page.waitForTimeout(20)) {
    got = await kept(page);
    if (JSON.stringify(got) === JSON.stringify(want)) break;
  }
  assert.deepEqual(got, want, why);
}

/** Waits until the focus is in a line of the page beginning with `words`, with that line and the heading above it in sight, nothing over them. */
function inLine(page, words) {
  return page.waitForFunction(function (start) {
    var line = document.activeElement;
    if (!line.matches('.wo-editable') || !line.textContent.replace(/\u00a0/g, ' ').startsWith(start)) return false;
    return [line, line.closest('.wo-block').previousElementSibling.querySelector('.wo-editable')].every(function (place) {
      var r = place.getBoundingClientRect();
      var on = document.elementFromPoint(r.left + 4, (r.top + r.bottom) / 2);
      return Boolean(on) && (on === place || place.contains(on));
    });
  }, words);
}

function done(page, words) { return page.getByRole('button', { name: 'Take out of the text, as done: “' + words + '”' }); }
function insert(page) { return page.getByRole('button', { name: 'Insert glossary' }); }

test('on every screen, in every look, by mouse or touch: a note ticked off, the glossary put in, and the first definition typed', async function () {
  await Promise.all(Object.keys(SIZES).map(async function (size) {
    var press = size === 'desktop' ? 'click' : 'tap';
    for (var theme of THEMES) {
      var page = await open(REPORT, size, theme === 'tock-dark');
      await look(page, theme);
      var was = await kept(page);
      await done(page, 'measure it')[press]();
      await draftIs(page, was.slice(0, -1).concat('The [= thermal bridge] at the [= sill].'), size + ' ' + theme);
      await page.getByRole('button', { name: 'Undo', exact: true }).last()[press]();
      await draftIs(page, was, 'and back as it was');
      await insert(page)[press]();
      await inLine(page, 'sill: ');
      await page.keyboard.type('a ledge.');
      await draftIs(page, was.concat('Glossary', '**sill**: a ledge.', '**thermal bridge**: ', '**U-value**: '), size + ' ' + theme);
      await page.context().close();
    }
  }));
});

test('by the keyboard alone: one tick after another, the glossary, and Undo for each', async function () {
  var page = await open('One [? a], [? b].\n\nTwo [? c] [= sill].', 'desktop');
  await done(page, 'a').focus();
  await page.keyboard.press('Enter');
  await draftIs(page, ['One, [? b].', 'Two [? c] [= sill].']);
  await page.keyboard.press('Space');
  await draftIs(page, ['One,.', 'Two [? c] [= sill].'], 'the focus had gone to the next note');
  await page.keyboard.press('Tab');
  assert.equal(await page.evaluate(function () { return document.activeElement.textContent; }), 'Show me');
  await page.keyboard.press('Tab');
  await page.keyboard.press('Tab');
  await page.keyboard.press('Enter');
  await inLine(page, 'sill: ');
  await draftIs(page, ['One,.', 'Two [? c] [= sill].', 'Glossary', '**sill**: ']);
  await page.keyboard.press('Control+z');
  await draftIs(page, ['One,.', 'Two [? c] [= sill].']);
  await page.keyboard.press('Control+z');
  await page.keyboard.press('Control+z');
  await draftIs(page, ['One [? a], [? b].', 'Two [? c] [= sill].']);
  await page.context().close();
});

test('a definition typed by going from line to line is kept through a save and a reopen, and then nothing is missing', async function () {
  var page = await open('A [= sill] of a [= jamb].', 'desktop');
  await insert(page).click();
  await inLine(page, 'jamb: ');
  await page.keyboard.type('a side.');
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('End');
  await page.keyboard.type('a ledge.');
  await draftIs(page, ['A [= sill] of a [= jamb].', 'Glossary', '**jamb**: a side.', '**sill**: a ledge.']);
  await page.evaluate(function () {
    var App = window.WriteOnApp;
    var again = window.WriteOnCore.parseWorkingMarkdown(window.WriteOnCore.serializeWorkingMarkdown(App.getDoc()));
    App.getState().docs.unshift(again);
    App.switchDraft(again.id);
  });
  await draftIs(page, ['A [= sill] of a [= jamb].', 'Glossary', '**jamb**: a side.', '**sill**: a ledge.']);
  await insert(page).click();
  await page.getByText('Nothing added: every term is in your Glossary already').waitFor();
  await draftIs(page, ['A [= sill] of a [= jamb].', 'Glossary', '**jamb**: a side.', '**sill**: a ledge.']);
  await page.context().close();
});

test('both lists hold at the largest text, and by touch each button is a 44 px target that lies over no other', async function () {
  await Promise.all(Object.keys(SIZES).map(async function (size) {
    var page = await open(REPORT, size);
    assert.deepEqual(await heldAtLargest(page, 'To develop ' + size, '#labDevelop', size !== 'desktop'), []);
    assert.deepEqual(await heldAtLargest(page, 'Glossary ' + size, '#labGlossary', size !== 'desktop'), []);
    await textSize(page, 23);
    var boxes = await page.evaluate(function () {
      return Array.from(document.querySelectorAll('#labDevelop button, #labGlossary button'), function (b) {
        var r = b.getBoundingClientRect();
        return { left: r.left, right: r.right, top: r.top, bottom: r.bottom };
      });
    });
    assert.equal(boxes.length, 10);
    boxes.forEach(function (a, i) {
      if (size !== 'desktop') assert.ok(a.bottom - a.top >= 43.5 && a.right - a.left >= 43.5, size + ' ' + JSON.stringify(a));
      boxes.slice(i + 1).forEach(function (b) {
        assert.ok(a.right <= b.left + 0.5 || b.right <= a.left + 0.5 || a.bottom <= b.top + 0.5 || b.bottom <= a.top + 0.5, size + ' ' + JSON.stringify([a, b]));
      });
    });
    await page.context().close();
  }));
});
