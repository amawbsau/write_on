'use strict';

// What a take, a ghost and a sweep act on in Chromium (stream #188, selection-fixes), with a real selection,
// mouse and keys: the words chosen now, by the keys and from the command palette, whose field takes the
// selection away while it is open; nothing over two paragraphs for a take; nothing in Source; a word with its
// accents. tests/selection-rule.e2e.test.js holds the rule on many made-up drafts, in jsdom.
var test = require('node:test');
var assert = require('node:assert/strict');
var app = require('./helpers/chromium.js').staticPage();

var KEYS = { take: 'Control+/', ghost: 'Control+Shift+G', sweep: 'Control+Shift+O' };
var LISTED = { take: 'add a take', ghost: 'ghost the selection', sweep: 'sweep to overflow' };

async function open(options) {
  var context = await app.browser.newContext(options || { viewport: { width: 1280, height: 900 } });
  var page = await context.newPage();
  await page.goto(app.baseUrl);
  await page.waitForSelector('.wo-editable');
  await page.evaluate(async function () {
    await window.WriteOnApp.getState().recoveryReady;
    window.WriteOnApp.createNewDraft();
  });
  return page;
}

/** These paragraphs, [text] or [text, type], shown with nothing chosen. */
async function show(page, blocks) {
  await page.evaluate(function (made) {
    var App = window.WriteOnApp;
    var state = App.getState();
    if (state.sourceMode) App.toggleSourceMode();
    App.clearMultiBlockSelection();
    window.getSelection().removeAllRanges();
    document.activeElement.blur();
    ['altPopover', 'contextMenu'].forEach(function (id) { document.getElementById(id).classList.add('wo-hidden'); });
    App.getDoc().blocks = made.map(function (b, i) { return { id: 'b' + i, type: b[1] || 'p', variants: [b[0]], activeVariant: 0 }; });
    App.getDoc().overflow = [];
    state.activeBlockId = null;
    App.toggleSpineView(false); // draws the page
    document.getElementById('toastContainer').innerHTML = '';
    state.undoStack.length = 0;
  }, blocks);
  await settled(page);
}

function settled(page) {
  return page.evaluate(function () { return new Promise(function (done) { requestAnimationFrame(function () { setTimeout(done, 50); }); }); });
}

/** Chooses from the nth letter of paragraph `a` to the nth of `b`, as the browser does it. */
async function choose(page, a, from, b, to) {
  await page.evaluate(function (want) {
    function at(row, offset) {
      var walker = document.createTreeWalker(document.querySelector('.wo-block[data-block-id="b' + row + '"] .wo-editable'), 4);
      while (walker.nextNode()) {
        if (offset <= walker.currentNode.length) return [walker.currentNode, offset];
        offset -= walker.currentNode.length;
      }
      throw new Error('no such letter');
    }
    var start = at(want[0], want[1]);
    var end = at(want[2], want[3]);
    start[0].parentElement.closest('.wo-editable').focus();
    window.getSelection().setBaseAndExtent(start[0], start[1], end[0], end[1]);
  }, [a, from, b, to]);
  await settled(page);
}

function words(page) { return page.evaluate(function () { return window.WriteOnApp.getDoc().blocks.map(function (b) { return b.ghosted ? ['ghosted', b.variants[0]] : b.variants[0]; }); }); }
function cards(page) { return page.evaluate(function () { return window.WriteOnApp.getDoc().overflow.map(function (c) { return c.text; }); }); }
function steps(page) { return page.evaluate(function () { return window.WriteOnApp.getState().undoStack.length; }); }

async function fromPalette(page, what) {
  await page.keyboard.press('Control+k');
  await page.keyboard.type(LISTED[what]);
  await page.keyboard.press('Enter');
}

async function dblclick(page, row, from, to) {
  await choose(page, row, from, row, to);
  var at = await page.evaluate(function () {
    var box = window.getSelection().getRangeAt(0).getBoundingClientRect();
    window.getSelection().removeAllRanges();
    return { x: box.left + box.width / 2, y: box.top + box.height / 2 };
  });
  return function () { return page.mouse.dblclick(at.x, at.y); };
}

test('from the palette, as by their keys, a take, a ghost and a sweep act on the words chosen, or the word at the caret', async function () {
  var page = await open();
  var roads = { key: function (what) { return page.keyboard.press(KEYS[what]); }, palette: function (what) { return fromPalette(page, what); } };
  for (var road of Object.keys(roads)) {
    await show(page, [['One two three.'], ['Four five.']]);
    await choose(page, 0, 4, 0, 7);
    await roads[road]('ghost');
    assert.deepEqual(await words(page), ['One {~~two~~} three.', 'Four five.'], road);
    await show(page, [['One two three.'], ['Four five.']]);
    await choose(page, 0, 4, 0, 7);
    await roads[road]('sweep');
    assert.deepEqual([await words(page), await cards(page)], [['One three.', 'Four five.'], ['two']], road);
    await show(page, [['One two three.'], ['Four five.']]);
    await choose(page, 0, 4, 0, 7);
    await roads[road]('take');
    assert.deepEqual(await words(page), ['One {two || two} three.', 'Four five.'], road);
    await show(page, [['One two three.'], ['Four five.']]);
    await choose(page, 0, 9, 0, 9);
    await roads[road]('take');
    assert.deepEqual(await words(page), ['One two {three || three}.', 'Four five.'], road);
    await page.keyboard.press('Escape');

    await show(page, [['One two three.'], ['Four five.'], ['Six.']]);
    await choose(page, 0, 0, 0, 0);
    await page.keyboard.press('Shift+ArrowDown'); // to the end of the line, then paragraphs
    await page.keyboard.press('Shift+ArrowDown');
    await settled(page);
    var chosen = await page.evaluate(function () { return document.querySelectorAll('.is-multi-selected').length; });
    assert.ok(chosen >= 2, 'paragraphs are chosen');
    await roads[road]('ghost');
    assert.deepEqual((await words(page)).slice(0, chosen).map(function (w) { return w[0]; }), Array(chosen).fill('ghosted'), road);
  }
  await page.context().close();
});

test('Add a take over two paragraphs changes neither, by its key or from the palette', async function () {
  var page = await open();
  for (var road of [function () { return page.keyboard.press(KEYS.take); }, function () { return fromPalette(page, 'take'); }]) {
    await show(page, [['One two three.'], ['Four five six.']]);
    await choose(page, 0, 4, 1, 9);
    await road();
    assert.deepEqual([await words(page), await steps(page)], [['One two three.', 'Four five six.'], 0]);
    assert.equal(await page.locator('#altPopover').isVisible(), false);
  }
  await page.context().close();
});

test('Link and Equation over two paragraphs act on the first one\'s words, not on the next one\'s and its handle\'s signs', async function () {
  var page = await open();
  await show(page, [['One two three.'], ['Four five six.']]);
  await choose(page, 0, 4, 1, 9);
  await page.locator('#selMathBtn').click();
  assert.deepEqual(await words(page), ['One $two three.$', 'Four five six.']);
  await show(page, [['One two three.'], ['Four five six.']]);
  await choose(page, 0, 4, 1, 9);
  await page.locator('#selLinkBtn').click();
  await page.locator('#linkUrlInput').fill('https://example.com/');
  await page.keyboard.press('Enter');
  assert.deepEqual(await words(page), ['One [two three.](https://example.com/)', 'Four five six.']);
  await page.context().close();
});

test('words chosen, then a word in code or in a cell double-clicked at once: the first words stay as they are', async function () {
  var page = await open();
  for (var what of Object.keys(KEYS)) {
    await show(page, [['One two three.'], ['let boat = late;', 'code'], ['Last.']]);
    var inCode = await dblclick(page, 1, 4, 8);
    await choose(page, 0, 4, 0, 7);
    await inCode();
    await settled(page);
    await page.keyboard.press(KEYS[what]);
    var left = await words(page);
    assert.equal(left[0], 'One two three.', what);
    if (what === 'take') assert.equal(left[1], 'let boat = late;'); // code holds no take of its words
    await page.keyboard.press('Escape');

    await show(page, [['One two three.'], ['| Boat | Tide |\n|---|---|\n| Gull | low |', 'table']]);
    await choose(page, 0, 4, 0, 7);
    var cell = await page.locator('.wo-cell').first().boundingBox();
    await page.mouse.dblclick(cell.x + 20, cell.y + cell.height / 2);
    await settled(page);
    await page.keyboard.press(KEYS[what]);
    assert.equal((await words(page))[0], 'One two three.', what);
    await page.keyboard.press('Escape');
  }
  await page.context().close();
});

test('a key pressed before the browser has said the selection moved acts on the words chosen now', async function () {
  var page = await open();
  for (var what of Object.keys(KEYS)) {
    await show(page, [['One two three.'], ['Four five six.']]);
    await choose(page, 0, 4, 0, 7);
    await page.evaluate(function (key) {
      var on = document.querySelector('.wo-block[data-block-id="b1"] .wo-editable');
      on.focus();
      window.getSelection().setBaseAndExtent(on.firstChild, 5, on.firstChild, 9);
      on.dispatchEvent(new KeyboardEvent('keydown', { key: key.slice(-1), ctrlKey: true, shiftKey: /Shift/.test(key), bubbles: true, cancelable: true }));
    }, KEYS[what]);
    var left = { take: 'Four {five || five} six.', ghost: 'Four {~~five~~} six.', sweep: 'Four six.' }[what];
    assert.deepEqual(await words(page), ['One two three.', left], what);
    await page.keyboard.press('Escape');
  }
  await page.context().close();
});

test('a word is all its letters and accents, in any script', async function () {
  var page = await open();
  var cases = [['The café shut.', 5, 'The @café# shut.'], ['Un cafe\u0301 noir.', 4, 'Un @cafe\u0301# noir.'], ['В море тихо.', 4, 'В @море# тихо.'], ['L’été est là.', 12, 'L’été est @là#.'], ['अच्छी नाव', 2, '@अच्छी# नाव']];
  for (var one of cases) {
    await show(page, [[one[0]]]);
    await choose(page, 0, one[1], 0, one[1]);
    await page.keyboard.press('Control+b');
    assert.deepEqual(await words(page), [one[2].replace('@', '**').replace('#', '**')]);
    await show(page, [[one[0]]]);
    await choose(page, 0, one[1], 0, one[1]);
    await page.keyboard.press(KEYS.take);
    var word = /@(.*)#/.exec(one[2])[1];
    assert.deepEqual(await words(page), [one[2].replace('@', '{').replace('#', ' || ' + word + '}')]);
    await page.keyboard.press('Escape');
  }
  await page.context().close();
});

test('in Source a take, a ghost and a sweep leave the page alone and say why, and what is typed there is kept', async function () {
  var page = await open({ viewport: { width: 390, height: 780 }, hasTouch: true, isMobile: true });
  for (var road of ['key', 'palette']) {
    for (var what of Object.keys(KEYS)) {
      await show(page, [['One two three.'], ['Four five six.']]);
      await choose(page, 0, 4, 0, 7);
      await page.evaluate(function () { window.WriteOnApp.toggleSourceMode(); });
      if (road === 'key') await page.keyboard.press(KEYS[what]);
      else await fromPalette(page, what);
      assert.deepEqual([await words(page), await cards(page), await steps(page)], [['One two three.', 'Four five six.'], [], 0], road + ' ' + what);
      assert.match(await page.locator('.wo-toast').last().textContent(), /Source shows the Markdown/);
    }
  }
  await page.locator('#toastContainer').evaluate(function (box) { box.innerHTML = ''; });
  await page.locator('#mobileFormatBtn').click();
  assert.match(await page.locator('.wo-toast').last().textContent(), /Source shows the Markdown/);
  await page.locator('#sourceTextarea').focus();
  await page.keyboard.press('Control+End');
  await page.keyboard.type(' More.');
  await page.evaluate(function () { window.WriteOnApp.toggleSourceMode(); });
  assert.deepEqual([(await words(page)).join('|').replace(/\s+More/, ' More'), await cards(page)], ['One two three.|Four five six. More.', []]);

  // Words chosen before Source was opened are chosen no more once the page is drawn again from it.
  await show(page, [['One two three.'], ['Four five six.']]);
  await choose(page, 0, 4, 0, 7);
  await page.evaluate(function () {
    window.WriteOnApp.toggleSourceMode();
    document.getElementById('sourceTextarea').value = document.getElementById('sourceTextarea').value.replace('One', 'A new one');
    window.WriteOnApp.toggleSourceMode();
  });
  await page.keyboard.press(KEYS.take);
  assert.deepEqual(await words(page), ['A new one two three.', 'Four five six.']);
  await page.context().close();
});

test('code that holds the end of a ghost can\'t be ghosted, and says so', async function () {
  var page = await open();
  await show(page, [['See `a ~~} b` there.']]);
  await choose(page, 0, 2, 0, 16);
  await page.keyboard.press(KEYS.ghost);
  assert.deepEqual([await words(page), await steps(page)], [['See `a ~~} b` there.'], 0]);
  assert.match(await page.locator('.wo-toast').last().textContent(), /can’t be ghosted/);
  await page.context().close();
});
