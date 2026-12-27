'use strict';

// What keeps its place on screen through a redraw (stream #188, app-split step 6 part 28:
// src/page-blocks-ui.js), in Chromium: the scroll, the focus and the caret, an open popover and a
// selection of several paragraphs, when one block is drawn again and when the whole page is.
// Written on the code as it stood in app.js, before the move.
var test = require('node:test');
var assert = require('node:assert/strict');
var app = require('./helpers/chromium.js').staticPage();

test('a redraw keeps the scroll and the selection of paragraphs, and drops the focus of a block it replaces', async function () {
  var context = await app.browser.newContext({ viewport: { width: 1280, height: 600 } });
  var page = await context.newPage();
  await page.goto(app.baseUrl);
  await page.waitForSelector('.wo-editable');
  await page.evaluate(function () { return window.WriteOnApp.getState().recoveryReady; });
  await page.evaluate(function () {
    var draft = window.WriteOnCore.parseWorkingMarkdown('x', { title: 'Harbour' });
    draft.blocks = Array.from({ length: 60 }, function (_, i) {
      return { id: 'b' + i, type: 'p', variants: ['Paragraph ' + i + ' of the harbour notes, long enough to stand on a line of its own.', 'Another take ' + i + '.'], activeVariant: 0 };
    });
    window.WriteOnApp.getState().docs.push(draft);
    window.WriteOnApp.switchDraft(draft.id);
  });

  function placeNow() {
    return page.evaluate(function () {
      var at = document.activeElement;
      var sel = window.getSelection();
      var box = sel.rangeCount ? sel.anchorNode.nodeType === 1 ? sel.anchorNode : sel.anchorNode.parentNode : null;
      var block = box && box.closest && box.closest('.wo-block');
      var target = document.querySelector('.wo-block[data-block-id="b30"]').getBoundingClientRect();
      return {
        // Where paragraph 30 stands in the window: what the reader sees move.
        top: Math.round(target.top),
        focus: at === document.body ? 'body' : at.getAttribute('data-block-id') || at.tagName,
        caret: block ? [block.getAttribute('data-block-id'), sel.anchorOffset] : null,
        popover: !document.getElementById('altPopover').classList.contains('wo-hidden'),
        chosen: Array.from(document.querySelectorAll('.wo-block.is-multi-selected'), function (n) { return n.getAttribute('data-block-id'); })
      };
    });
  }

  async function stand() {
    await page.evaluate(function () {
      document.querySelector('.wo-block[data-block-id="b30"]').scrollIntoView({ block: 'center' });
    });
    await page.click('.wo-editable[data-block-id="b30"]', { position: { x: 4, y: 4 } });
    await page.keyboard.press('End');
  }

  /** The take's dot pressed as the app hears it, without the mouse moving the focus. */
  function otherTake(id) {
    return page.evaluate(function (bid) {
      document.querySelector('.wo-block[data-block-id="' + bid + '"] .wo-para-rail-dot:not(.is-active)').click();
    }, id);
  }

  /** The place after `redraw`, its `top` as how far paragraph 30 moved on the screen. */
  async function after(redraw) {
    var was = await placeNow();
    await redraw();
    var now = await placeNow();
    now.top -= was.top;
    return now;
  }

  function move(id) {
    return page.evaluate(function (bid) { window.WriteOnApp.moveBlock(bid, 1); }, id);
  }

  var got = {};
  await stand();
  got.anotherDrawnAgain = await after(function () { return otherTake('b31'); });
  got.itsOwnDrawnAgain = await after(function () { return otherTake('b30'); });
  await stand();
  got.pageDrawnAgain = await after(function () { return move('b31'); });
  await stand();
  await page.evaluate(function () {
    window.WriteOnApp.openBlockAltPopover('b30', document.querySelector('.wo-block[data-block-id="b30"] .wo-gutter-btn'));
    window.WriteOnApp.setMultiBlockSelection('b29', 'b31');
  });
  got.openedAndDrawnAgain = await after(function () { return move('b33'); });
  await context.close();

  // The end of the line the caret stands on, where End put it.
  var end = got.anotherDrawnAgain.caret[1];
  assert.ok(end > 20, 'the caret stood at the end of the line');
  assert.deepEqual(got, {
    anotherDrawnAgain: { top: 0, focus: 'b30', caret: ['b30', end], popover: false, chosen: [] },
    // Its own words are written afresh: the focus stays, the caret goes to the start.
    itsOwnDrawnAgain: { top: 0, focus: 'b30', caret: ['b30', 0], popover: false, chosen: [] },
    // Every block is new: the focus and the caret are lost, the scroll is not.
    pageDrawnAgain: { top: 0, focus: 'body', caret: null, popover: false, chosen: [] },
    openedAndDrawnAgain: { top: 0, focus: 'body', caret: null, popover: true, chosen: ['b29', 'b30', 'b32', 'b31'] }
  });
});
