'use strict';

// With the Board cut (stream #420, removal 14; docs/CUT.md), Outline & reorder is the one way to
// move paragraphs from a view of the whole piece. In real Chromium: by mouse, by touch on a phone,
// and by keyboard.
var test = require('node:test');
var assert = require('node:assert/strict');
var app = require('./helpers/chromium.js').staticPage();

var PIECE = '# Tides\n\nThe tide was out.\n\nGulls sat along the wall.\n\nNets were drying.\n';
var MOVED = ['Tides', 'Gulls sat along the wall.', 'The tide was out.', 'Nets were drying.'];

async function openPage(options) {
  var context = await app.browser.newContext(options);
  var page = await context.newPage();
  var errors = [];
  page.on('pageerror', function (err) { errors.push(err.message); });
  await page.goto(app.baseUrl);
  await page.waitForSelector('.wo-editable');
  await page.evaluate(function () { return window.WriteOnApp.getState().recoveryReady; });
  await page.evaluate(function (md) {
    var draft = window.WriteOnCore.parseWorkingMarkdown(md, { title: 'Tides' });
    window.WriteOnApp.getState().docs.unshift(draft);
    window.WriteOnApp.switchDraft(draft.id);
  }, PIECE);
  return { context: context, page: page, errors: errors };
}

function lines(page) {
  return page.evaluate(function () {
    return window.WriteOnApp.getDoc().blocks.map(function (b) { return window.WriteOnCore.shownVariant(b); }).filter(Boolean);
  });
}

function arrow(page, block, which) {
  return page.locator('#editorContainer .wo-block:nth-child(' + block + ') .wo-spine-move[title="Move paragraph ' + which + '"]');
}

async function done(t) {
  assert.deepEqual(t.errors, []);
  await t.context.close();
}

test('Outline & reorder moves a paragraph by mouse, and by keyboard', async function () {
  var t = await openPage({ viewport: { width: 1280, height: 860 } });
  var page = t.page;
  var before = await lines(page);
  await page.click('#toolsMenuBtn');
  await page.click('#spineViewBtn');
  await arrow(page, 2, 'down').click();
  assert.deepEqual(await lines(page), MOVED);
  await arrow(page, 3, 'up').focus();
  await page.keyboard.press('Enter');
  assert.deepEqual(await lines(page), before);
  await arrow(page, 2, 'down').focus();
  await page.keyboard.press('Space');
  assert.deepEqual(await lines(page), MOVED);
  await done(t);
});

test('Outline & reorder moves a paragraph by touch on a phone', async function () {
  var t = await openPage({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
  var page = t.page;
  await page.tap('#mobileMoreBtn');
  await page.tap('#mobileSpineBtn');
  await arrow(page, 2, 'down').tap();
  assert.deepEqual(await lines(page), MOVED);
  await done(t);
});
