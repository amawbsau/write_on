'use strict';

// Once the takes list closes the next key types straight after the take, or after the words that were the take (fq-34;
// stream #188, caret-after-takes: src/takes-caret-ui.js), in Chromium: however the list was opened and closed, whatever
// stands round the take, held on the stored text (tests/helpers/closing-takes.js). Then what must not happen: a caret the
// writer has put elsewhere moved, the page scrolled, a keyboard raised by touch.
//
//   TAKES_EVERY=1  runs every case there is (about five minutes), n every nth
//   TAKES_ONLY='inside bold'  only the cases so named
var test = require('node:test');
var assert = require('node:assert/strict');
var takes = require('./helpers/closing-takes.js');
var app = require('./helpers/chromium.js').staticPage();

var EVERY = Number(process.env.TAKES_EVERY) || 53;
var ONLY = process.env.TAKES_ONLY || '';
var MIDDLE = takes.CONTEXTS[0]; // The {old || >new} boat came.

async function open(options) {
  var context = await app.browser.newContext(Object.assign({ viewport: { width: 1280, height: 860 } }, options));
  var page = await context.newPage();
  var errors = [];
  page.on('pageerror', function (err) { errors.push(err.message); });
  await page.goto(app.baseUrl);
  await page.waitForSelector('.wo-editable');
  await page.evaluate(function () { return window.WriteOnApp.getState().recoveryReady; });
  await page.evaluate(function () { window.WriteOnApp.setViewMode('review'); });
  return { page: page, close: async function () { await context.close(); assert.deepEqual(errors, []); } };
}

function openTake(page) { return takes.open(page, { context: MIDDLE, opening: 'click' }); }

function pressWord(page, id, word) {
  return page.evaluate(function (want) {
    var text = document.querySelector('.wo-editable[data-block-id="' + want.id + '"]');
    var walker = document.createTreeWalker(text, NodeFilter.SHOW_TEXT);
    var node = walker.nextNode();
    while (node.nodeValue.indexOf(want.word) === -1) node = walker.nextNode();
    var range = document.createRange();
    range.setStart(node, node.nodeValue.indexOf(want.word) + 1);
    range.setEnd(node, node.nodeValue.indexOf(want.word) + 2);
    var box = range.getBoundingClientRect();
    return { x: box.left + 1, y: box.top + box.height / 2 };
  }, { id: id, word: word }).then(function (at) { return page.mouse.click(at.x, at.y); });
}

async function typed(page) {
  await takes.frame(page);
  await page.keyboard.type(takes.LETTER);
  await takes.frame(page);
  return takes.stored(page);
}

test('however the takes list opens and closes, the next letter stands straight after the take, or the words that were it, and is the only change', async function () {
  var cases = takes.allCases().filter(function (one) { return takes.nameOf(one).indexOf(ONLY) !== -1; })
    .filter(function (one, i) { return i % EVERY === 0; });
  var on = await open();
  var wrong = [];
  for (var one of cases) {
    var result = await takes.run(on.page, one);
    var fault = takes.fault(one, result);
    if (fault) wrong.push(takes.nameOf(one) + ': ' + fault + '\n  ' + result.before[1] + '\n  ' + result.after[1]);
  }
  assert.ok(cases.length > 0);
  assert.deepEqual(wrong, [], wrong.length + ' of ' + cases.length);
  await on.close();
});

test('a press elsewhere in the page\'s words closes the list and the caret goes where they pressed', async function () {
  var on = await open();
  await takes.show(on.page, MIDDLE);
  await openTake(on.page);
  await pressWord(on.page, 'b1', 'came');
  assert.equal((await typed(on.page))[1], 'The {old || >new} boat cXame.', 'in the same paragraph');
  await takes.show(on.page, MIDDLE);
  await openTake(on.page);
  await pressWord(on.page, 'b0', 'some');
  assert.deepEqual(await typed(on.page), ['Before it, sXome words.', MIDDLE.md, 'After it, some more.'], 'in another');
  await takes.show(on.page, MIDDLE);
  // Pressed on its first pixels, the caret is before the take and the arrows move it.
  await takes.open(on.page, { context: MIDDLE, opening: 'first pixels' });
  await on.page.keyboard.press('ArrowLeft');
  await on.page.keyboard.press('ArrowLeft');
  await on.page.keyboard.press('Escape');
  assert.equal((await typed(on.page))[1], 'ThXe {old || >new} boat came.', 'moved by the arrows while the list was open');
  await on.close();
});

test('a press on the empty page under the text closes the list and types after the draft, as ever (FW-05)', async function () {
  var on = await open();
  await takes.show(on.page, MIDDLE);
  await openTake(on.page);
  var last = await on.page.locator('.wo-block[data-block-id="b2"]').boundingBox();
  await on.page.mouse.click(last.x + 200, last.y + last.height + 250);
  assert.deepEqual(await typed(on.page), ['Before it, some words.', MIDDLE.md, 'After it, some more.X']);
  await on.close();
});

test('what has the focus once the list has closed keeps it: a field, a menu, a dialog', async function () {
  var on = await open();
  await takes.show(on.page, MIDDLE);
  await openTake(on.page);
  await on.page.click('#docTitleInput');
  assert.equal(await on.page.evaluate(function () { return document.activeElement.id; }), 'docTitleInput');
  await takes.show(on.page, MIDDLE);
  await openTake(on.page);
  await on.page.click('#fileMenuBtn');
  assert.equal(await on.page.isVisible('#fileMenu'), true);
  assert.deepEqual((await typed(on.page))[1], MIDDLE.md);
  await on.close();
});

test('Blind A/B done and the list closed, a letter goes after the winner', async function () {
  var on = await open();
  await takes.show(on.page, MIDDLE);
  await openTake(on.page);
  await on.page.click('#altBlindSettleBtn');
  await on.page.check('#blindStashLosersCheck');
  await on.page.click('#blindChooseLeftBtn');
  await on.page.waitForSelector('#blindSettleModal', { state: 'hidden' });
  assert.match((await typed(on.page))[1], /^The (?:old|new)X boat came\.$/);
  await on.close();
});

test('closing the list never scrolls the page, the take in view or out of it', async function () {
  var on = await open();
  await on.page.evaluate(function () {
    var App = window.WriteOnApp;
    var words = 'Gulls sat along the wall and the nets were drying in the sun. '.repeat(8);
    App.getDoc().blocks = Array.from({ length: 30 }, function (_, i) {
      return { id: 'b' + i, type: 'p', variants: [i === 1 ? 'The {old || >new} boat came. ' + words : words], activeVariant: 0 };
    });
    App.toggleSpineView(false);
  });
  await openTake(on.page);
  for (var top of [40, 1500]) {
    if (await on.page.isHidden('#altPopover')) await on.page.evaluate(function () { document.querySelector('.wo-block[data-block-id="b1"] .wo-alt').click(); });
    await on.page.evaluate(function (y) { document.getElementById('pageContainer').scrollTop = y; }, top);
    await takes.frame(on.page);
    var from = await on.page.evaluate(function () { return document.getElementById('pageContainer').scrollTop; });
    await on.page.evaluate(function () { document.getElementById('altCloseBtn').click(); });
    await takes.frame(on.page);
    var to = await on.page.evaluate(function () { return document.getElementById('pageContainer').scrollTop; });
    assert.ok(Math.abs(to - from) < 8, from + ' to ' + to); // the width the take held goes, and a line with it may move a little
    assert.equal(await on.page.evaluate(function () { return document.activeElement.getAttribute('data-block-id'); }), 'b1');
  }
  await on.close();
});

test('by touch nothing takes the focus when the list closes, as it would raise the keyboard', async function () {
  var on = await open({ viewport: { width: 820, height: 1180 }, hasTouch: true, isMobile: true });
  for (var close of ['#altCloseBtn', '#altSettleBtn']) {
    await takes.show(on.page, MIDDLE);
    await on.page.evaluate(function () {
      window.focused = 0;
      document.addEventListener('focusin', function (ev) { if (ev.target.closest('.wo-editable')) window.focused += 1; }, true);
    });
    await on.page.locator('.wo-editable[data-block-id="b1"] .wo-alt').tap();
    await on.page.waitForSelector('#altPopover:not(.wo-hidden)');
    await on.page.evaluate(function () { document.activeElement.blur(); window.focused = 0; });
    await on.page.locator(close).tap();
    await on.page.waitForSelector('#altPopover', { state: 'hidden' });
    await takes.frame(on.page);
    assert.equal(await on.page.evaluate(function () { return window.focused; }), 0, close);
  }
  await on.close();
});

test('the list closed, Ctrl+/ gives it again, for the take the caret is straight after (ED-01)', async function () {
  var on = await open();
  for (var name of ['in the middle', 'at the end', 'against letters', 'against a take after it', 'against a take, at the end', 'inside bold']) {
    var one = takes.CONTEXTS.find(function (c) { return c.name === name; });
    for (var close of ['Esc', '×']) {
      await takes.show(on.page, one);
      await takes.open(on.page, { context: one, opening: 'click' });
      await takes.close(on.page, close);
      await on.page.keyboard.press('Control+/');
      await on.page.waitForSelector('#altPopover:not(.wo-hidden)');
      var target = await on.page.evaluate(function () { return window.WriteOnApp.getState().altTarget; });
      assert.deepEqual([target.mode, target.domOrder], ['inline', one.alt], name + ', ' + close);
      assert.equal((await takes.stored(on.page))[1], one.md, name + ': nothing is wrapped');
    }
  }
  await on.close();
});
