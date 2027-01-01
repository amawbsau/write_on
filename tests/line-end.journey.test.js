'use strict';

// Two faults in typing (stream #420), in Chromium with real keys, mouse and touch, on a phone and a desktop:
// a space typed at the end of a full line put the caret out past the column, as `pre-wrap` hangs it, and in Write
// a tap past a paragraph that ends in a hidden note put the caret before the note.
var test = require('node:test');
var assert = require('node:assert/strict');
var app = require('./helpers/chromium.js').staticPage();

var SIZES = {
  phone: { viewport: { width: 372, height: 800 }, hasTouch: true, isMobile: true },
  desktop: { viewport: { width: 1280, height: 900 } }
};

async function open(md, size) {
  var context = await app.browser.newContext(SIZES[size]);
  var page = await context.newPage();
  page.setDefaultTimeout(8000);
  await page.goto(app.baseUrl);
  await page.waitForFunction(function () { return window.WriteOnApp && window.WriteOnApp.getDoc(); });
  await page.evaluate(function () { return window.WriteOnApp.getState().recoveryReady; });
  // CI's Chromium hints letters: places in words are the same everywhere only unhinted, in a face that has loaded.
  await page.addStyleTag({ content: '.wo-editor-blocks { text-rendering: geometricPrecision !important; }' });
  await page.evaluate(function (given) {
    var piece = window.WriteOnCore.parseWorkingMarkdown(given, { title: 'Report' });
    window.WriteOnApp.getState().docs.unshift(piece);
    window.WriteOnApp.switchDraft(piece.id);
    window.WriteOnApp.setViewMode('write');
  }, md);
  await page.evaluate(function () { return document.fonts.ready; });
  return page;
}

function box(page, i) { return page.locator('#editorContainer .wo-block .wo-editable').nth(i); }

function press(page, where, position) {
  return page.viewportSize().width < 500 ? where.tap({ position: position }) : where.click({ position: position });
}

function kept(page) {
  return page.evaluate(function () {
    return window.WriteOnApp.getDoc().blocks.map(function (b) { return b.variants[b.activeVariant]; });
  });
}

/** The draft, once it is `want`. */
async function draftIs(page, want, why) {
  var got = null;
  for (var until = Date.now() + 8000; Date.now() < until; await page.waitForTimeout(20)) {
    got = await kept(page);
    if (JSON.stringify(got) === JSON.stringify(want)) break;
  }
  assert.deepEqual(got, want, why);
}

/** Where each word of a paragraph is, from its box's corner. */
function wordsAt(page, i) {
  return box(page, i).evaluate(function (node) {
    var from = node.getBoundingClientRect();
    var walker = document.createTreeWalker(node, NodeFilter.SHOW_TEXT);
    var out = [];
    for (var t = walker.nextNode(); t; t = walker.nextNode()) {
      var re = /\S+/g;
      for (var m = re.exec(t.data); m; m = re.exec(t.data)) {
        var range = document.createRange();
        range.setStart(t, m.index);
        range.setEnd(t, m.index + m[0].length);
        var r = range.getBoundingClientRect();
        if (r.width) out.push([m[0], Math.round(r.left - from.left), Math.round(r.top - from.top)]);
      }
    }
    return out;
  });
}

/** The paragraph's column made exactly as wide as its words, so its line is full. */
async function fill(page, i) {
  await box(page, i).evaluate(function (node) {
    var range = document.createRange();
    range.selectNodeContents(node);
    var rects = Array.from(range.getClientRects());
    var wide = Math.max.apply(null, rects.map(function (r) { return r.right; })) - node.getBoundingClientRect().left;
    node.style.flex = '0 0 ' + (wide + 0.5) + 'px';
  });
}

/** The caret as seen: the one drawn where there is one, else the browser's; its place, and the column's. */
function caret(page) {
  return page.evaluate(function () {
    var drawn = document.querySelector('.wo-hung-caret');
    var node = document.activeElement;
    var column = node.getBoundingClientRect();
    var range = window.getSelection().getRangeAt(0);
    var at = drawn ? drawn.getBoundingClientRect() : range.getClientRects()[0];
    return { drawn: Boolean(drawn), x: at.left, y: at.top, left: column.left, right: column.right, bottom: column.bottom, native: getComputedStyle(node).caretColor };
  });
}

/** Where the letter before the caret is. */
function lastLetter(page) {
  return page.evaluate(function () {
    var at = window.getSelection().getRangeAt(0);
    var range = document.createRange();
    range.setStart(at.startContainer, at.startOffset - 1);
    range.setEnd(at.startContainer, at.startOffset);
    var r = range.getClientRects()[0];
    return { x: r.left, y: r.top };
  });
}

function drawn(page, there) {
  return page.waitForFunction(function (want) { return Boolean(document.querySelector('.wo-hung-caret')) === want; }, there);
}

/** Two frames: what follows a press has happened. */
function settled(page) {
  return page.evaluate(function () { return new Promise(function (done) { requestAnimationFrame(function () { requestAnimationFrame(done); }); }); });
}

async function atEnd(page, i) {
  await press(page, box(page, i));
  await page.keyboard.press('End');
  await settled(page);
}

var FULL = { 'a note': 'It is not the best [? Another]', 'no note': 'It is not the best of them all' };

for (var size of Object.keys(SIZES)) {
  for (var kind of Object.keys(FULL)) {
    test('a space at the end of a full line puts the caret where the next letter goes: ' + kind + ', ' + size, spaceAtTheEnd(FULL[kind], size));
  }

  test('a space after a note that ends a full line, with words under it: ' + size, spaceBeforeMore(size));

  test('a tap past a paragraph that ends in a hidden note leaves the caret after it: ' + size, tapPast(size));
}

function spaceAtTheEnd(words, size) {
  return async function () {
    var page = await open(words + '\n\nNext', size);
    await atEnd(page, 0);
    await fill(page, 0);
    var rest = await wordsAt(page, 0);
    for (var n = 1; n <= 3; n += 1) {
      await page.keyboard.press('Space');
      await draftIs(page, [words + ' '.repeat(n), 'Next'], 'every press is kept');
      await drawn(page, true);
      var at = await caret(page);
      assert.ok(at.x >= at.left - 0.5 && at.x <= at.right, 'in the column: ' + JSON.stringify(at));
      assert.ok(Math.abs(at.x - at.left) < 1, 'at the start of the next line: ' + JSON.stringify(at));
      assert.ok(at.y < at.bottom, 'and the paragraph has that line: ' + JSON.stringify(at));
      assert.equal(at.native, 'rgba(0, 0, 0, 0)', 'one caret only');
    }
    assert.deepEqual(await wordsAt(page, 0), rest, 'no word has moved');
    var was = await caret(page);
    await page.keyboard.type('z');
    await drawn(page, false);
    var letter = await lastLetter(page);
    assert.ok(Math.abs(letter.x - was.x) < 1 && Math.abs(letter.y - was.y) < 3, JSON.stringify([was, letter]));
    await draftIs(page, [words + '   z', 'Next']);
    await page.context().close();
  };
}

/** The owner's phone, 1 January: the note ends its line, more words follow, and the caret is put by a tap just after the "]". */
function spaceBeforeMore(size) {
  return async function () {
    var first = 'It is not the best [? Another]';
    var words = first + ' this is the [? Test]';
    var page = await open(words + '\n\nNext', size);
    await atEnd(page, 0);
    var at = await box(page, 0).evaluate(function (node, upTo) {
      var range = document.createRange();
      var walker = document.createTreeWalker(node, NodeFilter.SHOW_TEXT);
      var left = upTo;
      var t = walker.nextNode();
      range.setStart(t, 0);
      while (left > t.length) { left -= t.length; t = walker.nextNode(); }
      range.setEnd(t, left);
      var rects = Array.from(range.getClientRects());
      var from = node.getBoundingClientRect();
      var right = Math.max.apply(null, rects.map(function (r) { return r.right; }));
      node.style.flex = '0 0 ' + (right - from.left + 0.5) + 'px';
      return { x: right - from.left, y: (rects[0].top + rects[0].bottom) / 2 - from.top };
    }, first.length);
    var rest = await wordsAt(page, 0);
    await press(page, box(page, 0), { x: at.x, y: at.y });
    await settled(page);
    for (var n = 1; n <= 2; n += 1) {
      await page.keyboard.press('Space');
      await draftIs(page, [first + ' '.repeat(n) + words.slice(first.length), 'Next'], 'every press is kept');
      await drawn(page, true);
      var seen = await caret(page);
      assert.ok(Math.abs(seen.x - seen.left) < 1, 'at the start of the next line: ' + JSON.stringify(seen));
    }
    assert.deepEqual(await wordsAt(page, 0), rest, 'no word has moved');
    var was = await caret(page);
    await page.keyboard.type('z');
    await drawn(page, false);
    var letter = await lastLetter(page);
    assert.ok(Math.abs(letter.x - was.x) < 1 && Math.abs(letter.y - was.y) < 3, JSON.stringify([was, letter]));
    await page.context().close();
  };
}

test('the drawn caret goes with the spaces: deleted, left behind, or moved from', async function () {
  var page = await open(FULL['no note'] + '\n\nNext', 'phone');
  await atEnd(page, 0);
  await fill(page, 0);
  var tall = (await box(page, 0).boundingBox()).height;
  await page.keyboard.press('Space');
  await drawn(page, true);
  await page.keyboard.press('Backspace');
  await drawn(page, false);
  assert.equal((await box(page, 0).boundingBox()).height, tall, 'the line it made is gone');
  await page.keyboard.press('Space');
  await drawn(page, true);
  await page.keyboard.press('ArrowLeft');
  await drawn(page, false);
  await page.keyboard.press('ArrowRight');
  await drawn(page, true);
  await box(page, 0).evaluate(function (node) { node.blur(); window.getSelection().removeAllRanges(); });
  await drawn(page, false);
  assert.equal((await box(page, 0).boundingBox()).height, tall);
  await page.context().close();
});

test('spaces typed before a word at a line\'s end keep the caret in the column too', async function () {
  var page = await open('aaaa bbbb cccc\n\nNext', 'desktop');
  await atEnd(page, 0);
  await page.keyboard.press('Control+ArrowLeft');
  await box(page, 0).evaluate(function (node) {
    var range = document.createRange();
    range.setStart(node.firstChild, 0);
    range.setEnd(node.firstChild, 'aaaa bbbb'.length);
    node.style.flex = '0 0 ' + (range.getBoundingClientRect().width + 0.5) + 'px';
  });
  await page.keyboard.press('Space');
  await page.keyboard.press('Space');
  await drawn(page, true);
  var at = await caret(page);
  assert.ok(Math.abs(at.x - at.left) < 1, JSON.stringify(at));
  await page.keyboard.type('z');
  await drawn(page, false);
  var letter = await lastLetter(page);
  assert.ok(Math.abs(letter.x - at.x) < 1 && Math.abs(letter.y - at.y) < 3, JSON.stringify([at, letter]));
  await draftIs(page, ['aaaa bbbb   zcccc', 'Next']);
  await page.context().close();
});

/** Just past a paragraph's last word that shows, and on its line. */
async function past(page, where) {
  var at = await where.evaluate(function (node) {
    var range = document.createRange();
    range.selectNodeContents(node);
    var rects = Array.from(range.getClientRects()).filter(function (r) { return r.width; });
    var last = rects[rects.length - 1];
    var from = node.getBoundingClientRect();
    return { x: last.right - from.left, y: (last.top + last.bottom) / 2 - from.top };
  });
  return { x: at.x + 8, y: at.y };
}

/** Each paragraph, and what it is once Z is typed after a tap past it. */
var ENDS = [
  ['A glossary [? Coll]', 'A glossary [? Coll]Z'],
  ['A glossary [? Coll] [? more]', 'A glossary [? Coll] [? more]Z'],
  ['A glossary [? Coll].', 'A glossary [? Coll].Z'],
  ['A [? early] glossary', 'A [? early] glossaryZ'],
  ['A glossary.^[[? side]]', 'A glossary.^[[? side]]Z'],
  ['- A glossary [? Coll]', 'A glossary [? Coll]Z'],
  ['> A glossary [? Coll]', 'A glossary [? Coll]Z']
];

function tapPast(size) {
  return async function () {
    var page = await open('Next', size);
    for (var pair of ENDS) {
      await page.evaluate(function (given) {
        var piece = window.WriteOnCore.parseWorkingMarkdown(given + '\n\nNext', { title: 'Report' });
        window.WriteOnApp.getState().docs.unshift(piece);
        window.WriteOnApp.switchDraft(piece.id);
        window.WriteOnApp.setViewMode('write');
        document.activeElement.blur();
        window.getSelection().removeAllRanges();
      }, pair[0]);
      await page.waitForFunction(function () { return !document.querySelector('.wo-develop') || document.querySelector('.is-tucked'); });
      await press(page, box(page, 0), await past(page, box(page, 0)));
      await page.waitForFunction(function () { return !document.querySelector('.is-tucked') && document.activeElement.classList.contains('wo-editable'); });
      await page.keyboard.type('Z');
      await draftIs(page, [pair[1], 'Next'], pair[0]);
    }
    await page.context().close();
  };
}

test('a tap inside the words, the last one too, leaves the caret where it was put; End goes after the note', async function () {
  for (var name of Object.keys(SIZES)) {
    var page = await open('A glossary [? Coll]\n\nNext', name);
    var at = await past(page, box(page, 0));
    await press(page, box(page, 0), { x: at.x - 10, y: at.y });
    await page.waitForFunction(function () { return !document.querySelector('.is-tucked'); });
    await page.keyboard.type('Z');
    await draftIs(page, ['A glossaryZ [? Coll]', 'Next'], name);
    await page.keyboard.press('End');
    await page.keyboard.type('Y');
    await draftIs(page, ['A glossaryZ [? Coll]Y', 'Next'], name);
    await page.context().close();
  }
});

test('typed at once after a tap past the end, before the note is back, the letter still goes after it', async function () {
  var page = await open('A glossary [? Coll]\n\nNext', 'phone');
  var at = await past(page, box(page, 0));
  var on = await box(page, 0).boundingBox();
  await page.mouse.move(on.x + at.x, on.y + at.y);
  await page.mouse.down();
  await page.keyboard.type('Z');
  await page.mouse.up();
  await draftIs(page, ['A glossary [? Coll]Z', 'Next']);
  await press(page, box(page, 1));
  await page.waitForFunction(function () { return document.querySelector('.is-tucked'); });
  await page.mouse.move(on.x + at.x, on.y + at.y);
  await page.mouse.down();
  await page.keyboard.press('Backspace');
  await page.mouse.up();
  assert.deepEqual(await kept(page), ['A glossary [? Coll]Z', 'Next'], 'a deletion that would reach the note only shows it');
  await page.context().close();
});

test('a table\'s cell that ends in a hidden note: a tap past its words leaves the caret after it', async function () {
  var page = await open('| a | glossary [? Coll] |\n| --- | --- |\n| c | d |\n\nNext', 'desktop');
  var cell = page.locator('.wo-cell').nth(1);
  var on = await cell.boundingBox();
  await page.mouse.click(on.x + on.width - 4, on.y + on.height / 2);
  await page.waitForFunction(function () { return document.activeElement.classList.contains('wo-cell'); });
  await settled(page);
  await page.keyboard.type('Z');
  await page.waitForFunction(function () { return /Z/.test(window.WriteOnApp.getDoc().blocks[0].variants[0]); });
  assert.match((await kept(page))[0], /\| glossary \[\? Coll\]Z \|/);
  await page.context().close();
});
