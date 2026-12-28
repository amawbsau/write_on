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

/* ---- typing-fixes-3 ---- */

/** A key as a phone's keyboard may send it: with no name, and then `beforeinput`. */
async function pressUnnamed(on, command) {
  await on.cdp.send('Input.dispatchKeyEvent', { type: 'rawKeyDown', key: 'Unidentified', windowsVirtualKeyCode: 229, commands: [command] });
  await on.cdp.send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Unidentified', windowsVirtualKeyCode: 229 });
}

/** The caret at the very start of the nth paragraph, before anything in it. */
function chooseStart(page, n) {
  return page.evaluate(function (at) {
    var root = document.querySelector('.wo-editable[data-block-id="b' + at + '"]');
    root.focus();
    window.getSelection().collapse(root, 0);
  }, n);
}

/** What the nth paragraph shows as text, nothing of an equation's or a picture's. */
function shownText(page, n) {
  return page.evaluate(function (at) {
    var copy = document.querySelector('.wo-editable[data-block-id="b' + at + '"]').cloneNode(true);
    copy.querySelectorAll('.wo-math, .wo-inline-image').forEach(function (piece) { piece.remove(); });
    return copy.textContent.replace(/[\u200B\u2060]/g, '');
  }, n);
}

test('letters go beside an equation on a line of its own, or a wide picture, that begins or ends a paragraph', async function (t) {
  var on = await open();
  var page = on.page;

  await t.test('typed, one Undo step, and the marks they begin with do as they do elsewhere', async function () {
    for (var type of ['p', 'h2', 'ul', 'quote']) {
      for (var words of ['$$x^2$$ after', '**$$x$$** y', '[$$x$$](https://example.com) y', '$$x$$$$y$$', '$$x$$']) {
        await show(page, [['p', 'Up.'], [type, words]]);
        await chooseStart(page, 1);
        await page.keyboard.type('So ');
        assert.equal((await look(page)).blocks[1][1], 'So ' + words.replace(/\*\*/g, ''), type); // an equation in bold looks no different: the marks go, as anywhere
        await page.keyboard.press('Control+z');
        assert.equal((await look(page)).blocks[1][1], words, type + ': undone');
      }
    }
    await show(page, [['p', '$$x$$ after']]);
    await chooseStart(page, 0);
    await page.keyboard.type('- ');
    assert.deepEqual((await look(page)).blocks, [['ul', '$$x$$ after']]);
  });

  await t.test('with no key, as from an emoji panel; and between two of them, after the last, and over all of it', async function () {
    for (var at of [[0, 0, 'ß$$x$$$$y$$'], [1, 1, '$$x$$ß$$y$$'], [2, 2, '$$x$$$$y$$ß'], [0, 2, 'ß']]) {
      await show(page, [['p', '$$x$$$$y$$']]);
      await page.evaluate(function (want) {
        var root = document.querySelector('.wo-editable[data-block-id="b0"]');
        root.focus();
        window.getSelection().setBaseAndExtent(root, want[0], root, want[1]);
      }, at);
      await on.cdp.send('Input.insertText', { text: 'ß' });
      assert.deepEqual((await look(page)).blocks, [['p', at[2]]]);
    }
  });

  await t.test('a picture the width of the page', async function () {
    await show(page, [['p', '![](wo-img://wide) after']]);
    await page.evaluate(function (dot) {
      window.WriteOnApp.getDoc().meta.images = { wide: { dataUri: 'data:image/png;base64,' + dot, cardWidth: 'full' } };
      window.WriteOnApp.toggleSpineView(false);
    }, DOT);
    await chooseStart(page, 0);
    await page.keyboard.type('Z');
    assert.deepEqual(await drawn(page), [['p', 'Z(picture) after']]);
    await show(page, [['p', '![](data:image/png;base64,iVBORw0KGgo=) after']]);
    await chooseStart(page, 0);
    await page.keyboard.type('Z');
    assert.deepEqual(await drawn(page), [['p', 'Z(picture) after']], 'one that can’t be drawn');
  });

  await t.test('and an IME’s', async function () {
    await show(page, [['p', '$$x$$ after']]);
    await chooseStart(page, 0);
    await on.cdp.send('Input.imeSetComposition', { text: 'に', selectionStart: 1, selectionEnd: 1 });
    await on.cdp.send('Input.imeSetComposition', { text: '日', selectionStart: 1, selectionEnd: 1 });
    await on.cdp.send('Input.insertText', { text: '日' });
    assert.deepEqual((await look(page)).blocks, [['p', '日$$x$$ after']]);
  });

  await t.test('and Backspace there still joins', async function () {
    await show(page, [['p', 'Up.'], ['p', '$$x$$ after']]);
    await chooseStart(page, 1);
    await page.keyboard.press('Backspace');
    assert.deepEqual((await look(page)).blocks, [['p', 'Up.$$x$$ after']]);
  });
});

test('in Write, words pasted over ghosted words out of sight leave them', async function (t) {
  var page = (await open()).page;
  var SAY = 'Say {~~never~~} now';

  async function pasted(blocks, text, mode, from, to) {
    await show(page, blocks, mode);
    await choose(page, 0, from || 0, to === undefined ? -1 : to);
    await copy(page, { 'text/plain': text });
    await page.keyboard.press('Control+v');
    return (await look(page)).blocks;
  }

  await t.test('one line, and the caret after it; one Undo step', async function () {
    assert.deepEqual(await pasted([['p', SAY]], 'Gulls', 'write'), [['p', '{~~never~~}Gulls']]);
    await page.keyboard.type('Z');
    assert.deepEqual((await look(page)).blocks, [['p', '{~~never~~}GullsZ']]);
    await page.keyboard.press('Control+z');
    await page.keyboard.press('Control+z');
    assert.deepEqual((await look(page)).blocks, [['p', SAY]]);
  });

  await t.test('in bold, what is left still shows as it did', async function () {
    assert.deepEqual(await pasted([['p', '**One two** {~~never~~} **three four**']], 'Gulls', 'write', 4, 13), [['p', '**One **{~~never~~}Gulls **three four**']]);
  });

  await t.test('several lines, each the kind it is', async function () {
    assert.deepEqual(await pasted([['p', SAY]], '# Tides\n\nLow at ten.', 'write'), [['h1', '{~~never~~}Tides'], ['p', 'Low at ten.']]);
    assert.deepEqual(await pasted([['p', SAY]], '```\nx = 1\n```\n\nLow at ten.', 'write'), [['p', '{~~never~~}'], ['code', 'x = 1'], ['p', 'Low at ten.']]);
  });

  await t.test('an address links the words chosen, the ghosted among them', async function () {
    assert.deepEqual(await pasted([['p', SAY]], 'https://example.com', 'write'), [['p', '[Say {~~never~~} now](https://example.com)']]);
  });

  await t.test('words copied from the page, and whole paragraphs', async function () {
    await show(page, [['p', SAY], ['p', 'Two *terns*.'], ['p', 'Three.']], 'write');
    await choose(page, 1, 0, -1);
    await page.keyboard.press('Control+c');
    await choose(page, 0, 0, -1);
    await page.keyboard.press('Control+v');
    assert.deepEqual((await look(page)).blocks[0], ['p', '{~~never~~}Two *terns*.']);

    await show(page, [['p', SAY], ['p', 'Two.'], ['p', 'Three.']], 'write');
    await choose(page, 1, 0);
    await page.keyboard.press('Shift+ArrowDown');
    await page.keyboard.press('Control+c');
    await choose(page, 0, 0, -1);
    await page.evaluate(function () { window.WriteOnApp.clearMultiBlockSelection(); });
    await choose(page, 0, 0, -1);
    await page.keyboard.press('Control+v');
    assert.deepEqual((await look(page)).blocks.slice(0, 3), [['p', '{~~never~~}'], ['p', 'Two.'], ['p', 'Three.']]);
  });

  await t.test('where they are in sight they are replaced', async function () {
    assert.deepEqual(await pasted([['p', SAY]], 'Gulls', 'review'), [['p', 'Gulls']]);
  });
});

test('in Write, ghosted words among those typed or pasted over in a table’s cell stay', async function (t) {
  var on = await open();
  var page = on.page;

  async function cellOf(words, from, to, mode) {
    await show(page, [['table', '| A | B |\n|---|---|\n| ' + words + ' | z |']], mode || 'write');
    await page.evaluate(function (want) {
      var box = document.querySelector('.wo-cell[data-r="1"][data-c="0"]');
      box.focus();
      window.getSelection().setBaseAndExtent(box.firstChild, want.from, box.firstChild, want.to === -1 ? box.textContent.length : want.to);
    }, { from: from, to: to });
  }
  async function row() { return (await look(page)).blocks[0][1].split('\n')[2]; }

  await t.test('a letter, the caret after it, and one Undo step', async function () {
    await cellOf('Say {~~never~~} now', 0, -1);
    await page.keyboard.type('Xy');
    assert.equal(await row(), '| {~~never~~}Xy | z |');
    await page.keyboard.press('Control+z');
    assert.equal(await row(), '| Say {~~never~~} now | z |');
  });

  await t.test('a paste, and an IME’s word', async function () {
    await cellOf('Say {~~never~~} now', 0, -1);
    await copy(page, { 'text/plain': 'Gulls' });
    await page.keyboard.press('Control+v');
    await page.keyboard.type('Z');
    assert.equal(await row(), '| {~~never~~}GullsZ | z |');

    await cellOf('Say {~~never~~} now', 0, -1);
    await on.cdp.send('Input.imeSetComposition', { text: 'に', selectionStart: 1, selectionEnd: 1 });
    await on.cdp.send('Input.imeSetComposition', { text: '日', selectionStart: 1, selectionEnd: 1 });
    await on.cdp.send('Input.insertText', { text: '日' });
    assert.equal(await row(), '| {~~never~~}日 | z |');
  });

  await t.test('chosen by themselves, their Markdown is the writer’s to change; and in Review as any words are', async function () {
    await cellOf('Say {~~never~~} now', 4, 15);
    await page.keyboard.type('X');
    assert.equal(await row(), '| Say X now | z |');
    await cellOf('Say {~~never~~} now', 0, -1, 'review');
    await page.keyboard.type('X');
    assert.equal(await row(), '| X | z |');
  });
});

test('Backspace and Delete with several paragraphs chosen delete them from a keyboard that names no key', async function () {
  var on = await open();
  var page = on.page;
  for (var command of ['deleteBackward', 'deleteForward', 'deleteWordBackward']) {
    await show(page, [['p', 'One.'], ['p', 'Two.'], ['p', 'Three.']]);
    await choose(page, 0, 0);
    await page.keyboard.press('Shift+ArrowDown');
    await pressUnnamed(on, command);
    assert.deepEqual((await look(page)).blocks, [['p', 'Three.']], command);
    assert.equal(await page.locator('.wo-block.is-multi-selected').count(), 0);
    await page.keyboard.press('Control+z');
    assert.deepEqual((await look(page)).blocks, [['p', 'One.'], ['p', 'Two.'], ['p', 'Three.']], command + ', undone');
  }
  await show(page, [['table', '| A | B |\n|---|---|\n| y | z |'], ['p', 'Two.'], ['p', 'Three.']]);
  await page.evaluate(function () {
    document.querySelector('.wo-cell[data-r="1"]').focus();
    window.WriteOnApp.setMultiBlockSelection('b0', 'b1');
  });
  await pressUnnamed(on, 'deleteBackward');
  assert.deepEqual((await look(page)).blocks, [['p', 'Three.']], 'the caret in a table’s cell');
});

test('bold, italic or struck words that end in a sign, joined to a word, show no mark', async function () {
  var page = (await open()).page;
  for (var pair of [['**E.g. o, \\***', 'Plain'], ['**A \\* or not?**', 'Plain'], ['\\* Plain', '*(so) it* is'], ['**Stop!**', 'Plain'], ['*Stop?*', 'Plain'], ['***Stop!***', 'Plain'], ['Plain', '**(so) it** is'], ['~~Stop!~~', 'Plain'], ['**Stop**', 'Plain']]) {
    await show(page, [['p', pair[0]], ['p', pair[1]]]);
    var shown = await shownText(page, 0) + await shownText(page, 1);
    await chooseStart(page, 1);
    await page.keyboard.press('Backspace');
    assert.equal((await look(page)).blocks.length, 1);
    await page.evaluate(function () { window.WriteOnApp.toggleSpineView(false); }); // drawn again from what is stored
    assert.equal(await shownText(page, 0), shown, pair.join(' + ') + ': ' + (await look(page)).blocks[0][1]);
  }
});
