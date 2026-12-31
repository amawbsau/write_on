'use strict';

// Superscript and subscript on the way out, in Chromium (stream #420, brief S2; ADR 0096): words cut and copied
// with the browser's own clipboard are m² and CO₂ elsewhere and m^2^ and CO~2~ pasted back; the exported HTML
// page's lines are no taller for them; and they print, in both looks, on A4 and on US Letter.
var test = require('node:test');
var assert = require('node:assert/strict');
var app = require('./helpers/chromium.js').staticPage();
var lookSettled = require('./helpers/look-settled.js').lookSettled;
var draft = require('./helpers/marked-draft.js');

var EDITABLE = '#editorContainer .wo-editable';
var CELL = '#editorContainer .wo-cell';
var CHARACTERS = /[\u00b2\u00b3\u00b9\u2070-\u209f]/;

async function open(viewport) {
  var context = await app.browser.newContext({ viewport: viewport || { width: 1280, height: 900 }, permissions: ['clipboard-read', 'clipboard-write'] });
  var page = await context.newPage();
  page.setDefaultTimeout(8000);
  var problems = [];
  page.on('pageerror', function (err) { problems.push(err.message); });
  await page.goto(app.baseUrl);
  await page.waitForSelector(EDITABLE);
  await page.evaluate(function () { return window.WriteOnApp.getState().recoveryReady; });
  return { context: context, page: page, problems: problems };
}

function show(page, md) {
  return page.evaluate(function (given) {
    var piece = window.WriteOnCore.parseWorkingMarkdown(given, { title: 'Report' });
    window.WriteOnApp.getState().docs.unshift(piece);
    window.WriteOnApp.switchDraft(piece.id);
  }, md);
}

function words(page) {
  return page.evaluate(function () {
    return window.WriteOnApp.getDoc().blocks.map(function (b) { return b.variants[b.activeVariant]; });
  });
}

/** Select from the start of `from` to the end of `until` in the nth place to write. */
function select(page, selector, n, from, until) {
  return page.evaluate(function (a) {
    var box = document.querySelectorAll(a.selector)[a.n];
    box.focus(); // a table's cell shows its Markdown once it has the focus
    var at = [];
    var walker = document.createTreeWalker(box, NodeFilter.SHOW_TEXT);
    for (var node = walker.nextNode(); node; node = walker.nextNode()) {
      for (var i = 0; i < node.nodeValue.length; i += 1) at.push([node, i]);
    }
    var text = box.textContent;
    var start = text.indexOf(a.from);
    var end = text.indexOf(a.until, start) + a.until.length;
    var range = document.createRange();
    range.setStart(at[start][0], at[start][1]);
    range.setEnd(at[end - 1][0], at[end - 1][1] + 1);
    window.getSelection().removeAllRanges();
    window.getSelection().addRange(range);
  }, { selector: selector, n: n, from: from, until: until });
}

function caretAtEnd(page, selector, n) {
  return page.evaluate(function (a) {
    var box = document.querySelectorAll(a[0])[a[1]];
    box.focus();
    window.getSelection().selectAllChildren(box);
    window.getSelection().collapseToEnd();
  }, [selector, n]);
}

function clipboard(page) {
  return page.evaluate(function () { return navigator.clipboard.readText(); }).then(function (text) { return text.replace(/\u00a0/g, ' '); });
}

async function menu(page, id) {
  var at = await page.evaluate(function () {
    var r = Array.from(window.getSelection().getRangeAt(0).getClientRects()).pop();
    return { x: r.right - 2, y: r.top + r.height / 2 };
  });
  await page.mouse.click(at.x, at.y, { button: 'right' });
  await page.locator(id).click();
  await page.waitForTimeout(100);
}

var LINE = 'At 15 kWh/m^2^a the CO~2~ is 10^-3^ on the 1^st^.';
var SHOWN = 'At 15 kWh/m\u00b2a the CO\u2082 is 10\u207b\u00b3 on the 1st.';

test('words copied are m\u00b2 and CO\u2082 elsewhere, and pasted back they keep their marks', async function () {
  var s = await open();
  var page = s.page;
  await show(page, LINE + '\n\nAfter:\n\n**Bold m^2^** and {drink H~2~O || water} here.');
  await select(page, EDITABLE, 0, 'At', '1st.');
  await page.keyboard.press('Control+c');
  assert.equal(await clipboard(page), SHOWN);
  var html = await page.evaluate(async function () {
    var items = await navigator.clipboard.read();
    return (await items[0].getType('text/html')).text();
  });
  assert.ok(/<sup[^>]*>2<\/sup>/.test(html) && /<sub[^>]*>2<\/sub>/.test(html), 'rich text keeps them raised and lowered');
  assert.equal(await page.locator(EDITABLE).nth(0).innerHTML().then(function (h) { return CHARACTERS.test(h); }), false, 'the page is left as it was');
  await caretAtEnd(page, EDITABLE, 1);
  await page.keyboard.press('Control+v');
  assert.equal((await words(page))[1].replace(/\u00a0/g, ' '), 'After:' + LINE);

  // A word out of a take, which is not kept whole.
  await select(page, EDITABLE, 2, 'H2O', 'H2O');
  await page.keyboard.press('Control+c');
  assert.equal(await clipboard(page), 'H\u2082O');
  await caretAtEnd(page, EDITABLE, 1);
  await page.keyboard.press('Control+v');
  assert.ok((await words(page))[1].endsWith('1^st^.H~2~O'), (await words(page))[1]);

  // The right-click menu copies the same, and a mark partly chosen is as the whole mark is.
  await select(page, EDITABLE, 2, 'Bold', 'm2');
  await menu(page, '#ctxCopyBtn');
  assert.equal(await clipboard(page), 'Bold m\u00b2');
  await select(page, EDITABLE, 0, '-', '-');
  await page.keyboard.press('Control+c');
  assert.equal(await clipboard(page), '\u207b');
  await select(page, EDITABLE, 0, 's', 's');
  await page.keyboard.press('Control+c');
  assert.equal(await clipboard(page), 's', 'a mark with a letter that has no character stays flat');
  assert.deepEqual(s.problems, []);
  await s.context.close();
});

test('words cut from a paragraph go the same way, a table\'s cell gives its Markdown, and no character is written', async function () {
  var s = await open();
  var page = s.page;
  await show(page, 'Cut CO~2~ here.\n\nTo:\n\n| m^2^ now | b |\n| --- | --- |\n| x | y |');
  await select(page, EDITABLE, 0, 'CO2', 'CO2');
  await page.keyboard.press('Control+x');
  assert.equal(await clipboard(page), 'CO\u2082');
  await caretAtEnd(page, EDITABLE, 1);
  await page.keyboard.press('Control+v');
  assert.equal((await words(page))[1], 'To:CO~2~');

  // A table's cell shows its Markdown while it is worked in, so its words are copied as they are written there.
  await select(page, CELL, 0, 'm^2^', 'm^2^');
  await page.keyboard.press('Control+x');
  assert.equal(await clipboard(page), 'm^2^');
  await caretAtEnd(page, CELL, 2);
  await page.keyboard.press('Control+v');
  await caretAtEnd(page, EDITABLE, 0);
  assert.ok((await words(page))[2].indexOf('xm^2^') !== -1, (await words(page))[2]);
  assert.equal(CHARACTERS.test((await words(page)).join()), false);
  assert.deepEqual(s.problems, []);
  await s.context.close();
});

/** The height of each block of an HTML export of the draft, drawn in a page of its own. */
async function exportedHeights(s, md) {
  var html = await s.page.evaluate(function (given) {
    return window.WriteOnNotes.html(window.WriteOnCore.parseWorkingMarkdown(given), window.WriteOnCore, window.WriteOnPublish.renderHtmlRuns);
  }, md);
  var page = await s.context.newPage();
  await page.setContent(html.replace('</style>', 'body{text-rendering:geometricPrecision}</style>'));
  var seen = await page.evaluate(function () {
    return Array.from(document.querySelectorAll('article p, article li, article td, article th, article blockquote, article h1'), function (node) {
      var mark = node.querySelector('sup, sub');
      var shift = 0;
      if (mark) {
        var line = document.createRange();
        line.selectNodeContents(node.firstChild);
        var up = mark.getBoundingClientRect();
        var base = line.getClientRects()[0];
        shift = mark.tagName === 'SUP' ? base.top - up.top : up.bottom - base.bottom;
      }
      return { tag: node.tagName, height: Math.round(node.getBoundingClientRect().height), shift: shift };
    });
  });
  await page.close();
  return seen;
}

test('the exported HTML page\'s lines are no taller for raised and lowered words', async function () {
  var s = await open();
  var marked = draft.MD.replace('~~H~2~O~~ stays.', 'x y^2^ z~2~.');
  var flat = marked.replace(/(\^|~)(-?[0-9a-z]+)\1/g, '$2');
  var withMarks = await exportedHeights(s, marked);
  var without = await exportedHeights(s, flat);
  assert.deepEqual(withMarks.map(function (b) { return [b.tag, b.height]; }), without.map(function (b) { return [b.tag, b.height]; }));
  assert.ok(withMarks.filter(function (b) { return b.shift > 1; }).length >= 6, 'and they stand off the line: ' + JSON.stringify(withMarks));
  await s.context.close();
});

// The paper's width inside the margins the stylesheet asks for (tests/print.journey.test.js).
var PAPER = { A4: { width: 643, height: 971 }, Letter: { width: 665, height: 905 } };

/** For each place with words in the printed page: its height, and how far its marks stand above and below. */
function printed(page) {
  return page.evaluate(async function () {
    await document.fonts.ready;
    var boxes = Array.from(document.querySelectorAll('#editorContainer .wo-editable, #editorContainer .wo-cell'));
    boxes.forEach(function (box) { box.style.textRendering = 'geometricPrecision'; });
    return boxes.map(function (box) {
      var marks = Array.from(box.querySelectorAll('sup:not([class]), sub'), function (mark) {
        var own = mark.getBoundingClientRect();
        var around = mark.parentElement.getBoundingClientRect();
        return {
          tag: mark.tagName, size: parseFloat(getComputedStyle(mark).fontSize) / parseFloat(getComputedStyle(mark.parentElement).fontSize),
          align: parseFloat(getComputedStyle(mark).verticalAlign), shown: own.width > 0 && own.height > 0,
          onPaper: own.right <= window.innerWidth + 1, ink: getComputedStyle(mark).color, around: around.height > 0
        };
      });
      return { height: Math.round(box.getBoundingClientRect().height), marks: marks };
    });
  });
}

['tock-light', 'gwilym-light'].forEach(function (theme) {
  Object.keys(PAPER).forEach(function (paper) {
    test('raised and lowered words print: ' + theme + ' on ' + paper, async function () {
      var s = await open(PAPER[paper]);
      var page = s.page;
      var marked = draft.MD.replace('~~H~2~O~~ stays.', 'End.');
      async function print(md) {
        await show(page, md);
        await page.evaluate(function (name) {
          var select = document.getElementById('settingTheme');
          select.value = name;
          select.dispatchEvent(new Event('change', { bubbles: true }));
          window.WriteOnApp.setViewMode('write');
        }, theme);
        await lookSettled(page);
        await page.emulateMedia({ media: 'print' });
        var seen = await printed(page);
        var pdf = await page.pdf({ format: paper });
        await page.emulateMedia({ media: 'screen' });
        assert.ok(pdf.length > 1000);
        return seen;
      }
      var withMarks = await print(marked);
      var without = await print(marked.replace(/(\^|~)(-?[0-9a-z]+)\1/g, '$2'));
      assert.deepEqual(withMarks.map(function (b) { return b.height; }), without.map(function (b) { return b.height; }), 'no line is taller');
      var marks = withMarks.reduce(function (all, b) { return all.concat(b.marks); }, []);
      assert.ok(marks.filter(function (m) { return m.tag === 'SUP'; }).length >= 8 && marks.filter(function (m) { return m.tag === 'SUB'; }).length >= 6, JSON.stringify(marks.length));
      marks.forEach(function (m) {
        assert.ok(m.shown && m.onPaper && Math.abs(m.size - 0.7) < 0.01, JSON.stringify(m));
        assert.ok(m.tag === 'SUP' ? m.align > 0 : m.align < 0, JSON.stringify(m));
      });
      assert.deepEqual(s.problems, []);
      await s.context.close();
    });
  });
});
