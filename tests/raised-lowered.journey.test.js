'use strict';

// Superscript and subscript in Chromium (stream #420, brief S1; ADR 0096), with real keys: m^2^ and CO~2~ typed
// and drawn on leaving the paragraph, typed on at either edge of them, put right, and undone; and lines no
// taller for them in the four themes, on a phone and a desktop.
var test = require('node:test');
var assert = require('node:assert/strict');
var app = require('./helpers/chromium.js').staticPage();
var lookSettled = require('./helpers/look-settled.js').lookSettled;

var SIZES = { desktop: { width: 1280, height: 900 }, phone: { width: 390, height: 844 } };
var THEMES = ['tock-light', 'tock-dark', 'gwilym-light', 'gwilym-dark'];

async function open(lines, size) {
  var context = await app.browser.newContext({ viewport: SIZES[size || 'desktop'] });
  var page = await context.newPage();
  await page.goto(app.baseUrl);
  await page.waitForFunction(function () { return window.WriteOnApp && window.WriteOnApp.getDoc(); });
  await page.evaluate(function (md) {
    var App = window.WriteOnApp;
    var piece = window.WriteOnCore.parseWorkingMarkdown(md, { title: 'Report' });
    App.getState().docs.unshift(piece);
    App.switchDraft(piece.id);
  }, lines.join('\n\n'));
  return page;
}

function words(page, i) {
  return page.evaluate(function (n) {
    var b = window.WriteOnApp.getDoc().blocks[n];
    return b.variants[b.activeVariant];
  }, i);
}

/** The paragraph's own elements and words, the places for the caret aside. */
function drawn(page, i) {
  return page.evaluate(function (n) {
    return document.querySelectorAll('#editorContainer .wo-editable')[n].innerHTML.replace(/\u200B/g, '');
  }, i);
}

/** The caret in a paragraph after its first `at` letters, put there by the arrows from its start. */
async function caret(page, i, at) {
  await page.evaluate(function (n) { window.WriteOnApp.getState(); document.querySelectorAll('#editorContainer .wo-editable')[n].focus(); }, i);
  await page.keyboard.press('Control+Home');
  for (var k = 0; k < at; k += 1) await page.keyboard.press('ArrowRight');
}

test('marks typed are drawn when the caret leaves the paragraph, and typing on there loses nothing', async function () {
  var page = await open(['Start', 'Next']);
  await caret(page, 0, 5);
  await page.keyboard.type(': 15 kWh/m^2^a and CO~2~');
  assert.equal(await drawn(page, 0), 'Start: 15 kWh/m^2^a and CO~2~', 'not while the word is typed');
  await page.keyboard.press('ArrowDown');
  assert.equal(await drawn(page, 0), 'Start: 15 kWh/m<sup>2</sup>a and CO<sub>2</sub>');
  await page.keyboard.press('ArrowUp');
  await page.keyboard.press('End');
  await page.waitForTimeout(1300); // typing after a pause is a step of its own for Undo
  await page.keyboard.type(', then more');
  assert.equal(await drawn(page, 0), 'Start: 15 kWh/m<sup>2</sup>a and CO<sub>2</sub>, then more');
  assert.equal(await words(page, 0), 'Start: 15 kWh/m^2^a and CO~2~, then more');
  await page.keyboard.press('Control+z');
  assert.equal(await words(page, 0), 'Start: 15 kWh/m^2^a and CO~2~');
  await page.context().close();
});

test('letters typed at either edge of a raised or lowered word stand beside it', async function () {
  var page = await open(['m^2^', '^14^C', 'H~2~O', '**m^2^**']);
  await caret(page, 0, 2);
  await page.keyboard.type('a');
  assert.equal(await words(page, 0), 'm^2^a');
  await caret(page, 1, 0);
  await page.keyboard.type('The ');
  assert.equal(await words(page, 1), 'The ^14^C');
  await caret(page, 2, 2);
  await page.keyboard.type('S');
  assert.equal(await words(page, 2), 'H~2~SO');
  await page.keyboard.press('Backspace');
  assert.equal(await words(page, 2), 'H~2~O');
  await caret(page, 3, 2);
  await page.keyboard.type('a');
  assert.equal(await words(page, 3), '**m^2^a**', 'still in the bold it was in');
  await page.context().close();
});

test('letters typed inside one, or in place of what was just deleted in it, are raised', async function () {
  var page = await open(['10^-34^ J', 'm^3^ of it']);
  await caret(page, 0, 4);
  await page.keyboard.type('2');
  assert.equal(await words(page, 0), '10^-324^ J');
  await caret(page, 0, 6);
  await page.keyboard.press('Backspace');
  await page.keyboard.type('5s');
  assert.equal(await words(page, 0), '10^-325^s J');
  await caret(page, 0, 4);
  await page.keyboard.type(' ');
  assert.equal(await words(page, 0), '10^-3^ 25s J', 'a raised word ends at its first space');
  await caret(page, 1, 2);
  await page.keyboard.press('Backspace');
  assert.equal(await words(page, 1), 'm of it');
  await page.context().close();
});

test('Enter, Backspace, a take and a paste beside the marks keep them', async function () {
  var page = await open(['kWh/m^2^a of CO~2~', 'H~2~O']);
  await caret(page, 0, 6);
  await page.keyboard.press('Enter');
  assert.deepEqual([await words(page, 0), await words(page, 1)], ['kWh/m^2^', 'a of CO~2~']);
  await page.keyboard.press('Backspace');
  assert.equal(await words(page, 0), 'kWh/m^2^a of CO~2~');
  await caret(page, 1, 3);
  await page.keyboard.down('Shift');
  for (var i = 0; i < 3; i += 1) await page.keyboard.press('ArrowLeft');
  await page.keyboard.up('Shift');
  await page.keyboard.press('Control+b');
  assert.equal(await words(page, 1), '**H~2~O**');
  await page.keyboard.press('Control+c');
  await page.keyboard.press('ArrowRight');
  await page.keyboard.type(' ');
  await page.keyboard.press('Control+v');
  assert.equal(await words(page, 1), '**H~2~O H~2~O**');
  await page.context().close();
});

test('the window left and come back to keeps the caret where it was', async function () {
  var page = await open(['Area', 'Next']);
  await caret(page, 0, 4);
  await page.keyboard.type(' m^2^');
  await page.evaluate(function () {
    var box = document.activeElement;
    box.dispatchEvent(new FocusEvent('focusout', { bubbles: true })); // as Chromium says it when another window is chosen: the paragraph is still the active element
  });
  await page.keyboard.type(' more');
  assert.equal(await words(page, 0), 'Area m^2^ more');
  await page.context().close();
});

/** Each block's height with the marks and without, in letters whose size is not rounded, in the embedded face. */
function heights(page) {
  return page.evaluate(async function () {
    await document.fonts.ready;
    var face = new CSSStyleSheet();
    face.replaceSync('* { text-rendering: geometricPrecision !important; }');
    document.adoptedStyleSheets = document.adoptedStyleSheets.concat(face);
    var family = getComputedStyle(document.querySelector('.wo-editable')).fontFamily.split(',')[0];
    var loaded = document.fonts.check('16px ' + family);
    var sizes = Array.from(document.querySelectorAll('#editorContainer .wo-editable, #editorContainer tr')).map(function (box) {
      return { marks: box.querySelectorAll('sup, sub').length, height: box.getBoundingClientRect().height };
    });
    return { family: family, loaded: loaded, sizes: sizes };
  });
}

test('a line is no taller for them, in the four themes on a phone and a desktop', async function () {
  var kinds = ['', '# ', '## ', '### ', '> ', '- ', '1. '];
  var lines = [];
  kinds.forEach(function (k) { lines.push(k + 'x^2^ H~2~O', k + 'x2 H2O'); });
  lines.push('One line x^2^ H~2~O\\\nand x^2^ H~2~O\\\nand x^2^ H~2~O', 'One line x2 H2O\\\nand x2 H2O\\\nand x2 H2O');
  lines.push('| A | B |\n| --- | --- |\n| x^2^ | H~2~O |\n| x2 | H2O |');
  await Promise.all(Object.keys(SIZES).map(async function (size) {
    var page = await open(lines, size);
    for (var theme of THEMES) {
      await page.evaluate(function (id) { document.querySelector('#settingTheme input[value="' + id + '"]').click(); }, theme);
      await lookSettled(page);
      var seen = await heights(page);
      assert.match(seen.family, theme.startsWith('tock') ? /Inter/ : /Alegreya/, theme);
      assert.ok(seen.loaded, 'the embedded face is there');
      var at = seen.sizes.slice(0, 2 * kinds.length + 2);
      for (var i = 0; i < at.length; i += 2) {
        assert.ok(at[i].marks >= 2 && at[i + 1].marks === 0);
        assert.ok(Math.abs(at[i].height - at[i + 1].height) < 0.01, [size, theme, lines[i], at[i].height, at[i + 1].height].join(' '));
      }
      var rows = seen.sizes.slice(-2);
      assert.equal(rows[0].marks, 2, 'the cells are drawn with them');
      assert.ok(Math.abs(rows[0].height - rows[1].height) < 1.01, [size, theme, 'a row', rows[0].height, rows[1].height].join(' '));
    }
    await page.context().close();
  }));
});
