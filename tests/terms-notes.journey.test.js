'use strict';

// Notes to develop and terms in Chromium (stream #420, brief T1; ADR 0097), with real keys and the browser's own
// clipboard: typed and drawn on leaving the paragraph, typed on beside them, copied and cut without them and
// pasted back with them, kept off paper; and how they look in the four themes, on a phone and a desktop.
var test = require('node:test');
var assert = require('node:assert/strict');
var app = require('./helpers/chromium.js').staticPage();
var lookSettled = require('./helpers/look-settled.js').lookSettled;
var draft = require('./helpers/noted-draft.js');

var SIZES = { desktop: { width: 1280, height: 900 }, phone: { width: 390, height: 844 } };
var THEMES = ['tock-light', 'tock-dark', 'gwilym-light', 'gwilym-dark'];
var EDITABLE = '#editorContainer .wo-editable';
var CELL = '#editorContainer .wo-cell';

async function open(md, size) {
  var context = await app.browser.newContext({ viewport: SIZES[size || 'desktop'], permissions: ['clipboard-read', 'clipboard-write'] });
  var page = await context.newPage();
  page.setDefaultTimeout(8000);
  await page.goto(app.baseUrl);
  await page.waitForFunction(function () { return window.WriteOnApp && window.WriteOnApp.getDoc(); });
  await page.evaluate(function () { return window.WriteOnApp.getState().recoveryReady; });
  await show(page, md);
  return page;
}

function show(page, md) {
  return page.evaluate(function (given) {
    var piece = window.WriteOnCore.parseWorkingMarkdown(given, { title: 'Report' });
    window.WriteOnApp.getState().docs.unshift(piece);
    window.WriteOnApp.switchDraft(piece.id);
  }, md);
}

function words(page, i) {
  return page.evaluate(function (n) {
    var b = window.WriteOnApp.getDoc().blocks[n];
    return b.variants[b.activeVariant].replace(/\u00a0/g, ' ');
  }, i);
}

/** What a paragraph shows, as a reader sees it. */
function seen(page, i, selector) {
  return page.locator(selector || EDITABLE).nth(i).evaluate(function (box) { return box.innerText.replace(/[\u200B\u2060]/g, '').replace(/\u00a0/g, ' '); });
}

async function caretAtEnd(page, i, selector) {
  await page.locator(selector || EDITABLE).nth(i).evaluate(function (box) {
    box.focus();
    window.getSelection().selectAllChildren(box);
    window.getSelection().collapseToEnd();
  });
}

/** Select from the start of `from` to the end of `until` in the nth paragraph. */
function select(page, n, from, until, selector) {
  return page.locator(selector || EDITABLE).nth(n).evaluate(function (box, a) {
    box.focus();
    var at = [];
    var walker = document.createTreeWalker(box, NodeFilter.SHOW_TEXT);
    for (var node = walker.nextNode(); node; node = walker.nextNode()) {
      for (var i = 0; i < node.nodeValue.length; i += 1) at.push([node, i]);
    }
    var start = box.textContent.indexOf(a[0]);
    var end = box.textContent.indexOf(a[1], start) + a[1].length;
    var range = document.createRange();
    range.setStart(at[start][0], at[start][1]);
    range.setEnd(at[end - 1][0], at[end - 1][1] + 1);
    window.getSelection().removeAllRanges();
    window.getSelection().addRange(range);
  }, [from, until]);
}

async function clipboard(page) {
  return page.evaluate(async function () {
    var item = (await navigator.clipboard.read())[0];
    var html = item.types.indexOf('text/html') === -1 ? '' : await (await item.getType('text/html')).text();
    var shown = new DOMParser().parseFromString(html, 'text/html').body.textContent;
    return { text: (await navigator.clipboard.readText()).replace(/\u00a0/g, ' '), html: shown.replace(/\u00a0/g, ' ') };
  });
}

test('both are typed without stopping, show as typed until the caret leaves, and are typed on beside', async function () {
  var page = await open('Start\n\nNext');
  await caretAtEnd(page, 0);
  await page.keyboard.type(' at the [= thermal bridge] [? find a reference]');
  assert.equal(await seen(page, 0), 'Start at the [= thermal bridge] [? find a reference]');
  await page.keyboard.press('ArrowDown');
  assert.equal(await seen(page, 0), 'Start at the thermal bridge [? find a reference]', 'the term\'s brackets go, the note stays in sight');
  await page.keyboard.press('ArrowUp');
  await page.keyboard.press('End');
  assert.equal(await seen(page, 0), 'Start at the [= thermal bridge] [? find a reference]', 'as typed again, back in the paragraph');
  await page.keyboard.type(' then more');
  assert.equal(await words(page, 0), 'Start at the [= thermal bridge] [? find a reference] then more');
  assert.equal(await page.locator('.wo-develop').first().textContent(), '[? find a reference]', 'what is typed after the note is not in it');
  await select(page, 0, 'a ref', 'a ref');
  await page.keyboard.type('the ref');
  assert.equal(await words(page, 0), 'Start at the [= thermal bridge] [? find the reference] then more');
  await select(page, 0, 'thermal', 'thermal');
  await page.keyboard.press('ArrowLeft');
  await page.keyboard.type('cold ');
  assert.equal(await words(page, 0), 'Start at the [= cold thermal bridge] [? find the reference] then more');
  await caretAtEnd(page, 1);
  assert.equal(await seen(page, 0), 'Start at the cold thermal bridge [? find the reference] then more');
  await page.context().close();
});

test('a closing bracket deleted and typed again, and a paste in a note, lose nothing', async function () {
  var page = await open('Cold [? find it]\n\nNext');
  await caretAtEnd(page, 0);
  await page.keyboard.press('Backspace');
  await page.keyboard.type(' now]');
  assert.equal(await words(page, 0), 'Cold [? find it now]');
  await page.keyboard.press('ArrowDown');
  assert.equal(await page.locator('.wo-develop').textContent(), '[? find it now]');
  await page.evaluate(function () { return navigator.clipboard.writeText('quickly '); });
  await select(page, 0, 'now', 'now');
  await page.keyboard.press('ArrowLeft');
  await page.keyboard.press('Control+v');
  assert.equal(await words(page, 0), 'Cold [? find it quickly now]');
  await page.context().close();
});

test('words copied leave their notes and brackets behind elsewhere, and pasted back have them', async function () {
  var page = await open('A cold corner [? find a reference], at the [= sill] here [? where?].\n\nAfter:\n\nIn code `[? x]` too.');
  await select(page, 0, 'A cold', 'here [? where?].');
  await page.keyboard.press('Control+c');
  assert.deepEqual(await clipboard(page), { text: 'A cold corner, at the sill here.', html: 'A cold corner, at the sill here.' });
  assert.equal(await page.locator('.wo-develop').count(), 2, 'the page is left as it was');
  await caretAtEnd(page, 1);
  await page.keyboard.press('Control+v');
  assert.equal(await words(page, 1), 'After:A cold corner [? find a reference], at the [= sill] here [? where?].');
  await select(page, 0, 'find a', 'reference');
  await page.keyboard.press('Control+c');
  assert.equal((await clipboard(page)).text, 'find a reference', 'words chosen in a note are words');
  await select(page, 2, 'In code', 'too.');
  await page.keyboard.press('Control+c');
  assert.equal((await clipboard(page)).text, 'In code [? x] too.', 'and code is code');
  await page.context().close();
});

test('marks just typed, not yet drawn, are left behind by a copy too', async function () {
  var page = await open('One\n\nTwo');
  await caretAtEnd(page, 0);
  await page.keyboard.type(' cold [= sill] [? find it] here');
  await select(page, 0, 'One', 'here');
  await page.keyboard.press('Control+c');
  assert.deepEqual(await clipboard(page), { text: 'One cold sill here', html: 'One cold sill here' });
  await page.context().close();
});

test('words dragged to another app leave their notes and brackets behind', async function () {
  var page = await open('A cold corner [? find it], at the [= sill].');
  await select(page, 0, 'A cold', '].');
  var given = await page.evaluate(function () {
    var data = new DataTransfer();
    data.setData('text/plain', window.getSelection().toString());
    document.querySelector('#editorContainer .wo-editable').firstChild.parentElement.dispatchEvent(new DragEvent('dragstart', { bubbles: true, dataTransfer: data }));
    return [data.getData('text/plain'), new DOMParser().parseFromString(data.getData('text/html'), 'text/html').body.textContent];
  });
  assert.deepEqual(given, ['A cold corner, at the sill.', 'A cold corner, at the sill.']);
  await page.context().close();
});

test('a note cut by itself or with its sentence is pasted back whole, and so are whole paragraphs', async function () {
  var page = await open('Cold [? find it] here at the [= sill].\n\nAfter\n\n[? only a note]\n\nLast');
  await select(page, 0, '[? find it]', '[? find it]');
  await page.keyboard.press('Control+x');
  assert.equal((await words(page, 0)).replace(/ +/g, ' '), 'Cold here at the [= sill].');
  await caretAtEnd(page, 1);
  await page.keyboard.press('Control+v');
  assert.equal(await words(page, 1), 'After[? find it]');
  await select(page, 0, 'here', '].');
  await page.keyboard.press('Control+x');
  assert.equal((await clipboard(page)).text, 'here at the sill.');
  await caretAtEnd(page, 3);
  await page.keyboard.press('Control+v');
  assert.equal(await words(page, 3), 'Lasthere at the [= sill].');
  await page.evaluate(function () {
    var blocks = window.WriteOnApp.getDoc().blocks;
    window.WriteOnApp.setMultiBlockSelection(blocks[1].id, blocks[2].id);
  });
  await page.keyboard.press('Control+c');
  assert.equal((await clipboard(page)).text.trim(), 'After');
  await caretAtEnd(page, 3);
  await page.keyboard.press('Enter');
  await page.keyboard.press('Control+v');
  assert.deepEqual([await words(page, 4), await words(page, 5)], ['After[? find it]', '[? only a note]']);
  await page.context().close();
});

/** The page as it is printed, or as it is on the screen, once the browser has said so to the page. */
async function media(page, name) {
  await page.emulateMedia({ media: name });
  await page.evaluate(function () { return new Promise(function (done) { requestAnimationFrame(function () { requestAnimationFrame(done); }); }); });
}

/** What each block of the page shows, those that show nothing left out. */
function shownBlocks(page) {
  return page.evaluate(function () {
    return Array.from(document.querySelectorAll('#editorContainer .wo-block')).filter(function (block) { return block.checkVisibility(); }).map(function (block) {
      return Array.from(block.querySelectorAll('.wo-editable, .wo-cell'), function (box) { return box.innerText.replace(/[\u200B\u2060]/g, '').replace(/\u00a0/g, ' '); }).join('|');
    });
  });
}

test('on paper there is no note, no bracket and no gap, and the page is as it was afterwards', async function () {
  var page = await open(draft.MD);
  await page.setViewportSize({ width: 1280, height: 3000 }); // a block far down the page has no words until it is near
  await media(page, 'screen');
  var onScreen = await shownBlocks(page);
  assert.ok(onScreen.join().indexOf('[? find a reference]') !== -1);
  await media(page, 'print');
  var noted = await shownBlocks(page);
  await media(page, 'screen');
  assert.deepEqual(await shownBlocks(page), onScreen);
  assert.equal(await page.locator('.wo-develop-gap').count(), 0);
  await show(page, draft.PLAIN);
  await media(page, 'print');
  assert.deepEqual(noted, await shownBlocks(page));
  await page.context().close();
});

test('a ghosted list item does not print, as no ghosted text does', async function () {
  var page = await open('- one\n\n:::ghost\n- set aside\n:::\n\n- three');
  await media(page, 'print');
  assert.deepEqual(await shownBlocks(page), ['one', 'three']);
  await page.context().close();
});

test('a note still being typed, in a paragraph or in a cell, is kept off paper too, and typing goes on', async function () {
  var page = await open('One\n\n| a | b |\n| --- | --- |\n| c | d |');
  await caretAtEnd(page, 0);
  await page.keyboard.type(' [= two] [? three]');
  await media(page, 'print');
  assert.equal((await seen(page, 0)).trim(), 'One two');
  await media(page, 'screen');
  await page.keyboard.type(' four');
  assert.equal(await words(page, 0), 'One [= two] [? three] four');
  await caretAtEnd(page, 0, CELL);
  await page.keyboard.type(' [? five]');
  await media(page, 'print');
  assert.equal((await seen(page, 0, CELL)).trim(), 'a');
  await page.context().close();
});

test('a cell shows its note once the caret has left it', async function () {
  var page = await open('| a | b |\n| --- | --- |\n| c | d |');
  await caretAtEnd(page, 0, CELL);
  await page.keyboard.type(' [? units] [= m]');
  await page.keyboard.press('Tab');
  assert.equal(await seen(page, 0, CELL), 'a [? units] m');
  assert.equal(await words(page, 0), '| a [? units] [= m] | b |\n|---|---|\n| c | d |');
  await page.context().close();
});

test('Find marks the words of a note and of a term where they stand', async function () {
  var page = await open('A cold [= **thermal** bridge] [? find a {b || c} reference] by [= an {old || new} wall] here');
  for (var query of ['reference', 'thermal', 'old', 'wall', 'here']) {
    var found = await page.evaluate(function (q) {
      document.getElementById('menuFind').click();
      var input = document.getElementById('findInput');
      input.value = q;
      input.dispatchEvent(new Event('input', { bubbles: true }));
      return Array.from(CSS.highlights.get('wo-find-current') || [], String);
    }, query);
    assert.deepEqual(found, [query]);
  }
  await page.context().close();
});

test('in the four themes a note is quieter than the text and can be read, and a term is told from a take', async function () {
  await Promise.all(Object.keys(SIZES).map(async function (size) {
    var page = await open('A {cold || warm} corner at the [= thermal bridge] [? find a reference] and {~~ghosted~~} words.', size);
    for (var theme of THEMES) {
      await page.evaluate(function (id) { document.querySelector('#settingTheme input[value="' + id + '"]').click(); }, theme);
      for (var mode of ['edits', 'review', 'write']) {
        await page.evaluate(function (m) { window.WriteOnApp.setViewMode(m); }, mode);
        await lookSettled(page);
        var look = await page.evaluate(function () {
          function css(selector) { return getComputedStyle(document.querySelector('#editorContainer ' + selector)); }
          function light(color) {
            var c = color.match(/[\d.]+/g).slice(0, 3).map(function (v) { v /= 255; return v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); });
            return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
          }
          function contrast(a, b) { return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05); }
          var ground = document.querySelector('.wo-develop');
          while (/, 0\)$|transparent/.test(getComputedStyle(ground).backgroundColor)) ground = ground.parentElement;
          var paper = light(getComputedStyle(ground).backgroundColor);
          return {
            note: contrast(light(css('.wo-develop').color), paper), text: contrast(light(css('.wo-editable').color), paper), shown: css('.wo-develop').display,
            term: css('.wo-term').textDecorationLine + ' ' + css('.wo-term').textDecorationStyle, brackets: css('.wo-term-mark').display,
            take: [css('.wo-alt').borderBottomStyle, css('.wo-alt').textDecorationLine, css('.wo-alt').backgroundImage]
          };
        });
        var where = [size, theme, mode, JSON.stringify(look)].join(' ');
        assert.equal(look.shown, mode === 'write' ? 'none' : 'inline', where); // tucked away in Write: tests/tucked-notes.journey.test.js
        assert.ok(look.note >= 4.5 && look.note < look.text * 0.75, where);
        assert.equal(look.brackets, 'none', where);
        assert.equal(look.term, mode === 'write' ? 'none solid' : 'underline double', where);
        assert.ok(look.take.indexOf('double') === -1 && look.take[1] === 'none', where);
      }
    }
    await page.context().close();
  }));
});
