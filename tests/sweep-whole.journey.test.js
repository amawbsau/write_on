'use strict';

// Sending a paragraph to Overflow and using it again, in Chromium (stream #188, sweep-whole; ADR
// 0075): a real selection over two paragraphs, the card's quiet line in each theme, a reload from
// storage, Use, and Undo by the keys.
var test = require('node:test');
var assert = require('node:assert/strict');
var staticPage = require('./helpers/chromium.js').staticPage;

var app = staticPage();

var TAKES = ['The old boat.', 'The {tired || >weary} boat{~~ of wood~~}.'];

function draftNow(page) {
  return page.evaluate(function () {
    var doc = window.WriteOnApp.getDoc();
    return {
      blocks: doc.blocks.map(function (b) { return [b.type, b.variants, b.activeVariant, b.ghosted]; }),
      cards: doc.overflow.map(function (c) { return c.text; })
    };
  });
}

async function ready(page) {
  await page.waitForSelector('.wo-editable');
  await page.evaluate(function () { return window.WriteOnApp.getState().recoveryReady; });
}

test('two paragraphs swept from a selection keep their takes and ghosted text through a reload, Use and Undo', async function () {
  var context = await app.browser.newContext({ viewport: { width: 1280, height: 800 } });
  var page = await context.newPage();
  var errors = [];
  page.on('pageerror', function (err) { errors.push(err.message); });
  await page.goto(app.baseUrl);
  await ready(page);
  await page.evaluate(function (takes) {
    var App = window.WriteOnApp;
    var Core = window.WriteOnCore;
    var doc = App.getDoc();
    doc.overflow = [];
    doc.blocks = [Core.createBlock('p', ['Before.']), Core.createBlock('p', takes, 1), Core.createBlock('h2', ['A heading', 'Another']), Core.createBlock('p', ['After.'])];
    App.getState().settings.viewMode = 'edits';
    App.switchDraft(doc.id);
  }, TAKES);
  var before = await draftNow(page);

  await page.evaluate(function () {
    var eds = document.querySelectorAll('.wo-editable');
    window.getSelection().setBaseAndExtent(eds[1], 0, eds[2], eds[2].childNodes.length);
  });
  await page.click('#selOverflowBtn');
  var swept = await draftNow(page);
  assert.deepEqual(swept.blocks, [before.blocks[0], before.blocks[3]]);
  assert.equal(swept.cards.length, 1);
  await page.keyboard.press('Control+z');
  assert.deepEqual(await draftNow(page), before, 'Undo');
  await page.keyboard.press('Control+y');
  assert.deepEqual(await draftNow(page), swept, 'Redo');

  await page.reload();
  await ready(page);
  assert.deepEqual(await draftNow(page), swept, 'after a reload');
  await page.evaluate(function () { window.WriteOnApp.toggleOverflowDrawer(true); });
  assert.equal(await page.locator('#overflowList .wo-card-text').innerText(), 'The weary boat.\n\n## A heading');
  for (var theme of await page.evaluate(function () { return window.WriteOnSettingsView.THEMES.map(function (t) { return t.id; }); })) {
    await page.evaluate(function (t) { document.documentElement.setAttribute('data-theme', t); }, theme);
    var boxes = await page.evaluate(function () {
      return ['.wo-card-text', '.wo-card-more', '.wo-card-actions'].map(function (sel) {
        var r = document.querySelector('#overflowList ' + sel).getBoundingClientRect();
        return { top: r.top, bottom: r.bottom, words: document.querySelector('#overflowList ' + sel).textContent };
      });
    });
    assert.equal(boxes[1].words, 'With 3 other takes and ghosted text');
    assert.ok(boxes[1].bottom > boxes[1].top && boxes[0].bottom <= boxes[1].top + 1 && boxes[1].bottom <= boxes[2].top + 1, theme + ': under the words, above the buttons ' + JSON.stringify(boxes));
  }

  await page.locator('.wo-editable').first().click();
  await page.locator('#overflowList .wo-card').hover();
  await page.locator('#overflowList .wo-card-use').click();
  assert.deepEqual(await draftNow(page), before, 'Use');
  assert.deepEqual(errors, []);
  await context.close();
});
