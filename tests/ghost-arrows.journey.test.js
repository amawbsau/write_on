'use strict';

// Up and Down by line through ghosted words, which are typed in like any others (ADR 0098), and beside the parts
// of the page that can't be edited (stream #420): takes, notes, maths and pictures. In Chromium with real keys, at a desktop's and an iPad's width.
// The caret, and a selection's moving end, never rest inside such a part, and every press goes on to a later
// line (Down) or an earlier one (Up) until the draft's first or last.
var test = require('node:test');
var assert = require('node:assert/strict');
var app = require('./helpers/chromium.js').staticPage();

var SIZES = {
  desktop: { viewport: { width: 1280, height: 900 } },
  ipad: { viewport: { width: 820, height: 1180 }, hasTouch: true, isMobile: true }
};

var G = 'ghosted section of text, which should be low contrast but still readable when you look at it closely and for some time';
var LONG = G + ' ' + G + ' ' + G;
var ABOVE = 'Plain words above that are enough to fill a little more than one whole line of the page, so the column can be kept as it was.';
var BELOW = 'Plain words below that are enough to fill a little more than one whole line of the page, so the column can be kept as it was.';
var PICTURE = 'data:image/gif;base64,R0lGODlhAQABAAAAACw=';

var CASES = {
  'ghosted words inside a paragraph': ABOVE + ' {~~' + LONG + '~~} ' + BELOW,
  'a paragraph that starts with them': ABOVE + '\n\n{~~' + LONG + '~~} ' + BELOW,
  'a paragraph that ends with them': ABOVE + ' {~~' + LONG + '~~}\n\n' + BELOW,
  'a paragraph ghosted whole': ABOVE + '\n\n{~~' + LONG + '~~}\n\n' + BELOW,
  'a paragraph ghosted but for a word': ABOVE + '\n\n{~~' + LONG + '~~} end\n\n' + BELOW,
  'long takes': ABOVE + ' {' + G + '|short} ' + BELOW + ' {' + G + '|short} ' + BELOW,
  'a side note and a margin note': ABOVE + ' [? ' + G + '] ' + BELOW + ' ^[' + G + '] ' + BELOW,
  'maths on its own line': ABOVE + '\n\n$$a^2 + b^2 = c^2$$\n\n' + BELOW,
  'maths in the line': ABOVE + ' $a^2 + b^2 + c^2 + d^2 + e^2 + f^2 + g^2 + h^2$ ' + BELOW,
  'a picture on its own line': ABOVE + '\n\n![A picture](' + PICTURE + ')\n\n' + BELOW
};

var REPORT = 'So the intention is to use a {~~ghosted section of text, which should be low contra~~}st against the rest of the document.';

async function open(md, size, mode) {
  var context = await app.browser.newContext(SIZES[size]);
  var page = await context.newPage();
  page.setDefaultTimeout(8000);
  await page.goto(app.baseUrl);
  await page.waitForFunction(function () { return window.WriteOnApp && window.WriteOnApp.getDoc(); });
  await page.evaluate(function () { return window.WriteOnApp.getState().recoveryReady; });
  // CI's Chromium hints letters: places in words are the same everywhere only unhinted, in a face that has loaded.
  await page.addStyleTag({ content: '.wo-editor-blocks { text-rendering: geometricPrecision !important; }' });
  await page.evaluate(function (given) {
    var piece = window.WriteOnCore.parseWorkingMarkdown(given.md, { title: 'Report' });
    window.WriteOnApp.getState().docs.unshift(piece);
    window.WriteOnApp.switchDraft(piece.id);
    window.WriteOnApp.setViewMode(given.mode);
  }, { md: md, mode: mode || 'review' });
  await page.evaluate(function () { return document.fonts.ready; });
  return page;
}

function box(page, i) { return page.locator('#editorContainer .wo-block .wo-editable').nth(i); }

/** Two frames: what follows a press has happened. */
function settled(page) {
  return page.evaluate(function () { return new Promise(function (done) { requestAnimationFrame(function () { requestAnimationFrame(done); }); }); });
}

async function press(page, key) {
  await page.keyboard.press(key);
  await settled(page);
}

/** The selection's moving end: its paragraph, the character it is at, where it shows, and whether it is in a locked part. */
function end(page) {
  return page.evaluate(function () {
    var sel = window.getSelection();
    var node = sel.focusNode;
    var element = node.nodeType === 1 ? node : node.parentNode;
    var editable = element.closest('.wo-editable');
    var before = document.createRange();
    before.selectNodeContents(editable);
    before.setEnd(node, sel.focusOffset);
    var at = before.toString().length;
    var walker = document.createTreeWalker(editable, NodeFilter.SHOW_TEXT);
    var texts = [];
    for (var t = walker.nextNode(); t; t = walker.nextNode()) texts.push(t);
    function rectAt(index) {
      for (var i = 0, left = index; i < texts.length; left -= texts[i].length, i += 1) {
        if (left >= texts[i].length) continue;
        var range = document.createRange();
        range.setStart(texts[i], left);
        range.setEnd(texts[i], left + 1);
        var r = range.getClientRects()[0];
        return r && r.height ? r : null;
      }
      return null;
    }
    var after = rectAt(at);
    var behind = after ? null : rectAt(at - 1);
    var r = after || behind || editable.getBoundingClientRect();
    return {
      block: Array.prototype.indexOf.call(document.querySelectorAll('#editorContainer .wo-editable'), editable),
      at: at,
      x: behind ? r.right : r.left,
      y: r.top + r.height / 2,
      locked: Boolean(element.closest('[contenteditable="false"]')),
      several: Boolean(window.WriteOnApp.getState().multiBlockSelection),
      selected: sel.toString()
    };
  });
}

/** Where the place is on the page, top first: comparable across presses even when the page scrolls. */
function pageY(page) {
  return page.evaluate(function () { return document.getElementById('pageContainer').scrollTop; });
}

async function place(page) {
  var at = await end(page);
  at.y += await pageY(page);
  return at;
}

function later(a, b) { return b.block > a.block || (b.block === a.block && b.y > a.y + 8); }

/** Presses `key` until nothing moves; every press before that goes onwards, and none leaves the end inside a part. */
async function run(page, key) {
  var down = /Down/.test(key);
  var was = await place(page);
  var seen = [was];
  for (var n = 0; n < 80; n += 1) {
    await press(page, key);
    var now = await place(page);
    assert.equal(now.locked, false, key + ' ' + n + ' went inside a part: ' + JSON.stringify(now));
    if (now.several || (now.block === was.block && now.at === was.at)) break;
    var onward = down ? later(was, now) : later(now, was);
    // The last press on the draft's first or last line goes to that line's end, as the browser's own does.
    var sameLine = now.block === was.block && Math.abs(now.y - was.y) <= 8 && (down ? now.at > was.at : now.at < was.at);
    assert.ok(onward || sameLine, key + ' ' + n + ' did not go on: ' + JSON.stringify([was, now]));
    seen.push(now);
    was = now;
  }
  return seen;
}

/** The caret at the very start of the first paragraph, or a little way into its first line. */
async function start(page, into) {
  await box(page, 0).click({ position: { x: 4, y: 8 } });
  await press(page, 'Home');
  for (var i = 0; i < (into || 0); i += 1) await page.keyboard.press('ArrowRight');
  await settled(page);
}

async function lastBlockEnd(page) {
  var last = page.locator('#editorContainer .wo-block .wo-editable').last();
  await last.evaluate(function (node) {
    node.focus();
    var range = document.createRange();
    range.selectNodeContents(node);
    range.collapse(false);
    window.getSelection().removeAllRanges();
    window.getSelection().addRange(range);
  });
  await settled(page);
}

for (var size of Object.keys(SIZES)) {
  for (var name of Object.keys(CASES)) {
    test('Down then Up crosses ' + name + ', ' + size, crossing(CASES[name], size));
  }
  test('Shift+Down and Shift+Up grow and shrink a selection across ghosted words, ' + size, selecting(size));
  test('the owner\'s paragraph: Down and Shift+Down beside its ghosted words, ' + size, reported(size));
  test('the column is kept across a paragraph ghosted whole, ' + size, column(size));
  test('a letter typed where Down left the caret in a paragraph ghosted whole is ghosted, line by line, ' + size, typing(size));
}

function crossing(md, size) {
  return async function () {
    var page = await open(md, size);
    await start(page, 12);
    var down = await run(page, 'ArrowDown');
    var blocks = await page.locator('#editorContainer .wo-block .wo-editable').count();
    assert.equal(down[down.length - 1].block, blocks - 1, 'Down reaches the draft\'s last paragraph');
    await lastBlockEnd(page);
    var up = await run(page, 'ArrowUp');
    assert.equal(up[up.length - 1].block, 0, 'Up reaches the first');
    await page.context().close();
  };
}

/** The paragraph's column made as wide as its first `chars` characters, so the lines break where the test says. */
async function width(page, i, chars) {
  await box(page, i).evaluate(function (node, upTo) {
    var range = document.createRange();
    var walker = document.createTreeWalker(node, NodeFilter.SHOW_TEXT);
    var left = upTo;
    var t = walker.nextNode();
    range.setStart(t, 0);
    while (left > t.length) { left -= t.length; t = walker.nextNode(); }
    range.setEnd(t, left);
    var right = Math.max.apply(null, Array.from(range.getClientRects()).map(function (r) { return r.right; }));
    node.style.flex = '0 0 ' + (right - node.getBoundingClientRect().left + 6) + 'px';
  }, chars);
  await settled(page);
}

var LEAD = 'So the intention is to use a ';
var GHOSTED = 'ghosted section of text, which should be low contra';

function reported(size) {
  return async function () {
    var page = await open(REPORT + '\n\nNext paragraph.', size);
    await width(page, 0, LEAD.length + 'ghosted section of '.length);
    await start(page, 6);
    await run(page, 'ArrowDown');

    await start(page);
    for (var i = 0; i < LEAD.length; i += 1) await page.keyboard.press('Shift+ArrowRight');
    await settled(page);
    assert.equal((await end(page)).selected, LEAD);
    var was = await place(page);
    await press(page, 'Shift+ArrowDown');
    var now = await place(page);
    assert.equal(now.locked, false, JSON.stringify(now));
    assert.ok(later(was, now), 'Down went on: ' + JSON.stringify([was, now]));
    await press(page, 'Shift+ArrowUp');
    assert.equal((await end(page)).locked, false);

    await start(page, 6);
    await press(page, 'ArrowDown');
    await page.keyboard.type('Z');
    await page.waitForFunction(function () { return /Z/.test(window.WriteOnApp.getDoc().blocks[0].variants[0]); });
    var kept = await page.evaluate(function () { return window.WriteOnApp.getDoc().blocks[0].variants[0]; });
    var at = kept.indexOf('Z') - LEAD.length - 3;
    assert.equal(kept.replace('Z', ''), REPORT, 'nothing else has changed: ' + kept);
    assert.ok(at > 0 && at <= GHOSTED.length, 'Down went to the next line, which is ghosted, and the letter is too: ' + kept);
    await page.context().close();
  };
}

function selecting(size) {
  return async function () {
    var md = ABOVE + ' {~~' + LONG + '~~} ' + BELOW;
    var page = await open(md, size);
    await start(page, 12);
    var from = (await end(page)).at;
    var down = [];
    for (var n = 0; n < 40; n += 1) {
      await press(page, 'Shift+ArrowDown');
      var now = await end(page);
      assert.equal(now.locked, false, 'inside a part: ' + JSON.stringify(now));
      if (now.several) break;
      assert.ok(now.at > (down.length ? down[down.length - 1] : from), 'grows: ' + JSON.stringify([down, now.at]));
      down.push(now.at);
      if (now.selected.indexOf('Plain words below') !== -1) break;
    }
    assert.ok((await end(page)).selected.indexOf(G) !== -1, 'the ghosted words are inside the selection');
    var was = down[down.length - 1];
    while (was > from) {
      await press(page, 'Shift+ArrowUp');
      var back = await end(page);
      assert.equal(back.locked, false);
      assert.ok(back.at < was, 'shrinks: ' + JSON.stringify([was, back.at]));
      was = back.at;
    }

    // From the other end: begun after the ghosted words and grown upwards.
    await lastBlockEnd(page);
    await press(page, 'Home');
    var below = (await end(page)).at;
    was = below;
    for (var m = 0; m < 40; m += 1) {
      await press(page, 'Shift+ArrowUp');
      var up = await end(page);
      assert.equal(up.locked, false);
      if (up.several) break;
      assert.ok(up.at < was, 'grows upwards: ' + JSON.stringify([was, up.at]));
      was = up.at;
      if (was === 0) break;
    }
    await press(page, 'Shift+ArrowDown');
    var shrunk = await end(page);
    assert.equal(shrunk.locked, false);
    if (!shrunk.several) assert.ok(shrunk.at > was, 'shrinks from the top: ' + JSON.stringify([was, shrunk.at]));
    await page.context().close();
  };
}

function column(size) {
  return async function () {
    var page = await open(ABOVE + '\n\n{~~' + LONG + '~~}\n\n' + BELOW, size);
    await start(page, 30);
    var goal = (await end(page)).x;
    var seen = await run(page, 'ArrowDown');
    var first = seen.filter(function (p) { return p.block === 2; })[0];
    assert.ok(Math.abs(first.x - goal) < 24, 'the column: ' + JSON.stringify([goal, first]));
    await page.context().close();
  };
}

/** How many letters of its paragraph are before the caret, without the page's own zero-width ones. */
function lettersBefore(page) {
  return page.evaluate(function () {
    var sel = window.getSelection();
    var range = sel.getRangeAt(0).cloneRange();
    range.setStart(document.activeElement, 0);
    return range.toString().replace(/\u200B/g, '').length;
  });
}

/** Down goes in a paragraph ghosted whole line by line, and what is typed there is ghosted with it. */
function typing(size) {
  return async function () {
    var ghosted = '{~~' + LONG + '~~}';
    var page = await open(ABOVE + '\n\n' + ghosted + '\n\n' + BELOW, size);
    async function downInto(presses) {
      await start(page, 12);
      for (var n = 0, inside = 0; n < 20 && inside < presses; n += 1) {
        await press(page, 'ArrowDown');
        if ((await end(page)).block === 1) inside += 1;
      }
    }
    async function typed(letter, want) {
      await page.keyboard.type(letter);
      await page.waitForFunction(function (text) { return window.WriteOnApp.getDoc().blocks[1].variants[0] === text; }, want);
    }
    await downInto(1);
    var from = await lettersBefore(page); // the places before their words and at their start show as one: the letters tell
    await typed('Q', '{~~' + LONG.slice(0, from) + 'Q' + LONG.slice(from) + '~~}');
    var was = await place(page);
    await press(page, 'ArrowDown');
    assert.ok(later(was, await place(page)), 'on to its next line');
    var words = LONG.slice(0, from) + 'Q' + LONG.slice(from);
    var to = await lettersBefore(page);
    await typed('R', '{~~' + words.slice(0, to) + 'R' + words.slice(to) + '~~}');
    await page.context().close();
  };
}

test('in Write, where ghosted words are out of sight, Down and Up go as before', async function () {
  var page = await open(ABOVE + ' {~~' + LONG + '~~} ' + BELOW + '\n\n{~~' + G + '~~}\n\nNext', 'desktop', 'write');
  await start(page, 12);
  var down = await run(page, 'ArrowDown');
  assert.equal(down[down.length - 1].block, 2);
  await page.context().close();
});
