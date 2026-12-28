'use strict';

// Typing and pasting in Chromium (stream #188, typing-fixes-2), with its own clipboard, keys, mouse and an
// IME's events: words pasted with a picture of themselves; the caret after a picture; a letter over ghosted
// words out of sight in Write, and over several paragraphs; a rule under a paragraph with takes; code turned
// back into words; a first heading's name; and Insert's items while Source is shown.
var test = require('node:test');
var assert = require('node:assert/strict');
var app = require('./helpers/chromium.js').staticPage();

var DOT = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';
var TAKES = ['Shown.', 'Other.'];

var shared = null;

async function open() {
  if (shared) return shared;
  var context = await app.browser.newContext({ viewport: { width: 1280, height: 900 }, permissions: ['clipboard-read', 'clipboard-write'] });
  var page = await context.newPage();
  await page.goto(app.baseUrl);
  await page.waitForSelector('.wo-editable');
  await page.evaluate(function () { return window.WriteOnApp.getState().recoveryReady; });
  shared = { page: page, cdp: await context.newCDPSession(page) };
  return shared;
}

/** The draft shown afresh: each block is [type, take, other takes…]. */
async function show(page, blocks, mode) {
  await page.evaluate(function (want) {
    var App = window.WriteOnApp;
    var state = App.getState();
    if (state.sourceMode) App.toggleSourceMode();
    App.clearMultiBlockSelection();
    window.getSelection().removeAllRanges();
    document.activeElement.blur();
    App.setViewMode(want.mode);
    App.getDoc().title = 'Harbour';
    App.getDoc().blocks = want.blocks;
    App.toggleSpineView(false); // draws the page
    document.getElementById('toastContainer').innerHTML = '';
    state.undoStack.length = 0;
    state.lastTypingUndoAt = 0;
  }, { mode: mode || 'review', blocks: blocks.map(function (b, i) { return { id: 'b' + i, type: b[0], variants: b.slice(1), activeVariant: 0 }; }) });
}

/** The caret in the nth paragraph, so many letters in, or what is chosen from there; -1, its end. */
async function choose(page, n, from, to) {
  await page.evaluate(function (want) {
    var root = document.querySelector('.wo-editable[data-block-id="b' + want.n + '"]');
    function at(letter) {
      if (letter === -1) return [root, root.childNodes.length];
      var walker = document.createTreeWalker(root, 4);
      while (walker.nextNode()) {
        if (letter <= walker.currentNode.length) return [walker.currentNode, letter];
        letter -= walker.currentNode.length;
      }
      return [root, 0];
    }
    root.focus();
    var a = at(want.from);
    var b = at(want.to);
    window.getSelection().setBaseAndExtent(a[0], a[1], b[0], b[1]);
  }, { n: n, from: from, to: to === undefined ? from : to });
}

function look(page) {
  return page.evaluate(function () {
    return {
      blocks: window.WriteOnApp.getDoc().blocks.map(function (b) { return [b.type].concat(b.variants); }),
      title: window.WriteOnApp.getDoc().title,
      said: document.getElementById('toastContainer').textContent
    };
  });
}

/** The draft with each picture's own address left out. */
async function drawn(page) {
  return (await look(page)).blocks.map(function (b) { return b.map(function (words) { return words.replace(/!\[[^\]]*\]\([^)]*\)/g, '(picture)'); }); });
}

/** These given to the clipboard, by type; a picture as base64. */
function copy(page, held) {
  return page.evaluate(async function (given) {
    var out = {};
    Object.keys(given).forEach(function (type) {
      var data = type === 'image/png' ? Uint8Array.from(atob(given[type]), function (c) { return c.charCodeAt(0); }) : given[type];
      out[type] = new Blob([data], { type: type });
    });
    await navigator.clipboard.write([new ClipboardItem(out)]);
  }, held);
}

function pictures(page, n) {
  return page.waitForFunction(function (many) { return document.querySelectorAll('#editorContainer .wo-inline-image').length === many; }, n);
}

test('words that come with a picture of themselves are pasted, and a copied picture is a picture', async function (t) {
  var page = (await open()).page;

  await t.test('a spreadsheet’s cells, as text, HTML and a picture, are the table they are without it', async function () {
    await show(page, [['p', 'Tides:']]);
    await choose(page, 0, -1);
    await copy(page, { 'text/plain': 'Boat\tTide\nGull\tlow', 'text/html': '<table><tr><td>Boat</td><td>Tide</td></tr><tr><td>Gull</td><td>low</td></tr></table>', 'image/png': DOT });
    await page.keyboard.press('Control+v');
    var seen = (await look(page)).blocks;
    assert.equal(seen[1][0], 'table', JSON.stringify(seen));
    assert.match(seen[1][1], /Gull/);
    assert.equal(await page.locator('#editorContainer .wo-inline-image').count(), 0);
  });

  await t.test('Copy image, an img in HTML with no words, is the picture; letters go on after it', async function () {
    await show(page, [['p', 'Tides:']]);
    await choose(page, 0, -1);
    await copy(page, { 'text/html': '<img src="https://example.com/a.png" alt="A gull">', 'image/png': DOT });
    await page.keyboard.press('Control+v');
    await pictures(page, 1);
    await page.keyboard.type(' Seen');
    assert.deepEqual(await drawn(page), [['p', 'Tides:'], ['p', '(picture) Seen']]);
  });

  await t.test('and where the text beside it is only its address', async function () {
    await show(page, [['p', '']]);
    await choose(page, 0, 0);
    await copy(page, { 'text/plain': 'https://example.com/a.png', 'text/html': '<img src="https://example.com/a.png">', 'image/png': DOT });
    await page.keyboard.press('Control+v');
    await pictures(page, 1);
    await page.keyboard.type('Z');
    assert.deepEqual(await drawn(page), [['p', '(picture)Z']]);
  });
});

test('after a picture is dropped, letters go on after it', async function () {
  var page = (await open()).page;
  await show(page, [['p', 'Gulls.'], ['p', 'Terns.']]);
  await page.evaluate(function (dot) {
    var data = new DataTransfer();
    [1, 2].forEach(function (n) {
      data.items.add(new File([Uint8Array.from(atob(dot), function (c) { return c.charCodeAt(0); })], 'gull' + n + '.png', { type: 'image/png' }));
    });
    document.querySelector('.wo-editable[data-block-id="b0"]').dispatchEvent(new DragEvent('drop', { bubbles: true, cancelable: true, dataTransfer: data }));
  }, DOT);
  await pictures(page, 2);
  await page.keyboard.type('Z');
  assert.deepEqual(await drawn(page), [['p', 'Gulls.'], ['p', '(picture)'], ['p', '(picture)Z'], ['p', 'Terns.']]);
});

test('in Write, what is typed over ghosted words out of sight leaves them', async function (t) {
  var on = await open();
  var page = on.page;
  var SAY = 'Say {~~never~~} now';

  await t.test('a letter over all of it, and over part', async function () {
    await show(page, [['p', SAY]], 'write');
    await choose(page, 0, 0, -1);
    await page.keyboard.type('Xy z');
    assert.deepEqual((await look(page)).blocks, [['p', '{~~never~~}Xy z']]);
    await page.keyboard.press('Control+z');
    assert.deepEqual((await look(page)).blocks, [['p', SAY]]);

    await show(page, [['p', SAY]], 'write');
    await page.evaluate(function () {
      var root = document.querySelector('.wo-editable[data-block-id="b0"]');
      root.focus();
      window.getSelection().setBaseAndExtent(root.firstChild, 2, root.lastChild, 2);
    });
    await page.keyboard.type('X');
    assert.deepEqual((await look(page)).blocks, [['p', 'Sa{~~never~~}Xow']]);
  });

  await t.test('and a word an IME composes', async function () {
    await show(page, [['p', SAY]], 'write');
    await choose(page, 0, 0, -1);
    await on.cdp.send('Input.imeSetComposition', { text: 'に', selectionStart: 1, selectionEnd: 1 });
    await on.cdp.send('Input.imeSetComposition', { text: '日', selectionStart: 1, selectionEnd: 1 });
    await on.cdp.send('Input.insertText', { text: '日' });
    assert.deepEqual((await look(page)).blocks, [['p', '日{~~never~~}']]); // Chromium composes before what it doesn't show
  });

  await t.test('where they are in sight they are replaced, as any words are', async function () {
    await show(page, [['p', SAY]]);
    await choose(page, 0, 0, -1);
    await page.keyboard.type('X');
    assert.deepEqual((await look(page)).blocks, [['p', 'X']]);
  });
});

test('a letter typed with several paragraphs chosen lets go of them, so Delete takes only letters', async function () {
  var page = (await open()).page;
  for (var key of ['X', 'Enter']) {
    await show(page, [['p', 'One.'], ['p', 'Two.'], ['p', 'Three.']]);
    await choose(page, 0, 0);
    await page.keyboard.press('Shift+ArrowDown');
    await page.keyboard.press('Shift+ArrowDown');
    assert.ok(await page.locator('.wo-block.is-multi-selected').count() >= 2);
    await page.keyboard.press(key);
    assert.equal(await page.locator('.wo-block.is-multi-selected').count(), 0, key);
    var typed = (await look(page)).blocks;
    await page.keyboard.press('Delete');
    var left = (await look(page)).blocks;
    assert.equal(left.length, typed.length, key);
    assert.ok(typed.flat().join('').length - left.flat().join('').length <= 1, key + ': ' + JSON.stringify(left));
  }
});

test('--- in a paragraph with other takes puts the rule below, and typing goes on under it', async function () {
  var page = (await open()).page;
  await show(page, [['p', ''].concat(TAKES), ['p', 'After.']]);
  await choose(page, 0, 0);
  await page.keyboard.type('---');
  await page.keyboard.type('Z');
  var seen = await look(page);
  assert.deepEqual(seen.blocks, [['p', ''].concat(TAKES), ['hr', '---'], ['p', 'Z'], ['p', 'After.']]);
  assert.match(seen.said, /keeps its other takes/);
});

test('code turned back into a paragraph shows what it showed, and goes on showing it as it is typed in', async function () {
  var page = (await open()).page;
  for (var code of ['{a || b} *c* `d`', '# late', '- {~~x~~} ^[y] [@doe2019]', 'x = 1;']) {
    await show(page, [['p', 'One.'], ['code', code]]);
    await choose(page, 1, 0);
    await page.keyboard.press('Backspace');
    await page.keyboard.press('End');
    await page.keyboard.type(' z');
    assert.equal((await look(page)).blocks[1][0], 'p', code);
    assert.equal(await page.locator('.wo-editable[data-block-id="b1"]').textContent(), code + ' z');
  }
});

test('# before words in the first paragraph names the draft at once', async function () {
  var page = (await open()).page;
  await show(page, [['p', 'Quay at dawn'], ['p', 'After.']]);
  await choose(page, 0, 0);
  await page.keyboard.type('# ');
  var seen = await look(page);
  assert.deepEqual([seen.title, seen.blocks[0]], ['Quay at dawn', ['h1', 'Quay at dawn']]);
});

test('an item’s marks that an IME composes with its words go once the word is done, and the caret stays after it', async function () {
  var on = await open();
  await show(on.page, [['p', '']]);
  await choose(on.page, 0, 0);
  for (var text of ['-', '- ', '- b']) await on.cdp.send('Input.imeSetComposition', { text: text, selectionStart: text.length, selectionEnd: text.length });
  await on.cdp.send('Input.insertText', { text: '- b' });
  await on.page.keyboard.type('oat');
  assert.deepEqual((await look(on.page)).blocks, [['ul', 'boat']]);
});

test('Insert’s items, notes and the paragraph’s menu say why they do nothing in Source, and work on the page', async function () {
  var page = (await open()).page;
  await show(page, [['p', 'One two.']]);
  await choose(page, 0, 3);
  await page.evaluate(function () { window.WriteOnApp.toggleSourceMode(); });
  for (var id of ['insertTableBtn', 'insertMathBtn', 'insertImageBtn', 'insertDrawingBtn', 'insertCitationBtn', 'menuFormatTypography']) {
    await page.evaluate(function (button) {
      document.getElementById('toastContainer').innerHTML = '';
      document.getElementById(button).click();
    }, id);
    assert.match((await look(page)).said, /go back to the page/, id);
  }
  await page.locator('#sourceTextarea').focus();
  await page.evaluate(function () { document.getElementById('toastContainer').innerHTML = ''; });
  await page.keyboard.press('Alt+Enter');
  assert.match((await look(page)).said, /go back to the page/);
  assert.deepEqual((await look(page)).blocks, [['p', 'One two.']]);
  await page.evaluate(function () { window.WriteOnApp.toggleSourceMode(); });
  await choose(page, 0, 3);
  await page.evaluate(function () { document.getElementById('insertTableBtn').click(); });
  assert.equal((await look(page)).blocks[1][0], 'table');
});
