'use strict';

// Pasting into a code block in real Chromium (stream #188, code-paste): by Ctrl+V and by the
// right-click menu the code goes in exactly as it was copied, and a saved .md gives it back whole.
var test = require('node:test');
var assert = require('node:assert/strict');
var app = require('./helpers/chromium.js').staticPage();

var HOWS = ['the menu', 'Ctrl+V'];
var CODE = 'let a = 1;\n  go(a);\nend';
var LINES = '# one\n\ntwo';

// [what, the code, selection start, selection end, copied, the code after]; the offsets are into the code.
var CASES = [
  ['several lines at the start', CODE, 0, 0, LINES, LINES + CODE],
  ['several lines in the middle', CODE, 13, 13, LINES, 'let a = 1;\n  ' + LINES + 'go(a);\nend'],
  ['several lines at the end', CODE, CODE.length, CODE.length, LINES, CODE + LINES],
  ['one line at the start', CODE, 0, 0, 'x', 'x' + CODE],
  ['one line in the middle', CODE, 4, 4, 'x', 'let xa = 1;\n  go(a);\nend'],
  ['one line at the end', CODE, CODE.length, CODE.length, 'x', CODE + 'x'],
  ['one line in an empty block', '', 0, 0, 'x', 'x'],
  ['several lines in an empty block', '', 0, 0, LINES, LINES],
  ['several lines over a selection', CODE, 4, 15, LINES, 'let ' + LINES + '(a);\nend'],
  ['over all the code', CODE, 0, CODE.length, LINES, LINES],
  ['tabs and leading spaces', CODE, 0, 0, '\tif (x) {\n\t\ty();\n    z();\n', '\tif (x) {\n\t\ty();\n    z();\n' + CODE],
  ['blank lines at either end of one line', CODE, 11, 11, '\n\nx\n\n', 'let a = 1;\n\n\nx\n\n  go(a);\nend'],
  ['blank lines at either end, at the end', CODE, CODE.length, CODE.length, '\n\nx\ny\n\n', CODE + '\n\nx\ny\n\n'],
  ['only a line break', CODE, 3, 3, '\n', 'let\n a = 1;\n  go(a);\nend'],
  ['an address over a selection', CODE, 4, 5, 'https://example.com/a', 'let https://example.com/a = 1;\n  go(a);\nend'],
  ['a spreadsheet\'s rows', CODE, 0, 0, 'a\tb\n1\t2', 'a\tb\n1\t2' + CODE],
  ['a fence in the code', CODE, 11, 11, '```js\nx\n```\n', 'let a = 1;\n```js\nx\n```\n  go(a);\nend'],
  ['takes\' marks', CODE, 11, 11, 'if {a || b} {~~c~~}\n---\n', 'let a = 1;\nif {a || b} {~~c~~}\n---\n  go(a);\nend'],
  ['Windows line breaks', CODE, 11, 11, 'a\r\n\r\nb\r\n', 'let a = 1;\na\n\nb\n  go(a);\nend']
];

async function open(code) {
  var context = await app.browser.newContext({ viewport: { width: 1280, height: 860 }, permissions: ['clipboard-read', 'clipboard-write'] });
  var page = await context.newPage();
  await page.goto(app.baseUrl);
  await page.waitForSelector('.wo-editable');
  await page.evaluate(function () { return window.WriteOnApp.getState().recoveryReady; });
  await show(page, code);
  return page;
}

/** A new draft: words, the code, words. */
function show(page, code) {
  return page.evaluate(function (text) {
    var draft = window.WriteOnCore.parseWorkingMarkdown('Before.\n\nCODE\n\nAfter.', { title: 'Code' });
    draft.blocks[1].type = 'code';
    draft.blocks[1].variants = [text];
    window.WriteOnApp.getState().docs.push(draft);
    window.WriteOnApp.switchDraft(draft.id);
  }, code);
}

function blocks(page) {
  return page.evaluate(function () {
    return window.WriteOnApp.getDoc().blocks.map(function (b) { return b.type + ':' + b.variants[b.activeVariant]; });
  });
}

/** The draft's blocks as its saved .md gives them back. */
function reopened(page) {
  return page.evaluate(function () {
    var md = window.WriteOnCore.serializeWorkingMarkdown(window.WriteOnApp.getDoc());
    return window.WriteOnCore.parseWorkingMarkdown(md).blocks.map(function (b) { return b.type + ':' + b.variants[b.activeVariant]; });
  });
}

function around(code) { return ['p:Before.', 'code:' + code, 'p:After.']; }

/** Select the code from `start` to `end`; the middle of what is selected, on the screen. */
function select(page, start, end) {
  return page.evaluate(function (at) {
    var editable = document.querySelector('#editorContainer .wo-code');
    editable.focus();
    var range = document.createRange();
    range.setStart(editable.firstChild, at[0]);
    range.setEnd(editable.firstChild, at[1]);
    var sel = window.getSelection();
    sel.removeAllRanges();
    sel.addRange(range);
    var box = range.getClientRects()[0] || editable.getBoundingClientRect();
    return { x: box.left + box.width / 2, y: box.top + box.height / 2 };
  }, [start, end]);
}

async function paste(page, how, start, end, clip) {
  await page.evaluate(function (t) { return navigator.clipboard.writeText(t); }, clip);
  var place = await select(page, start, end);
  var was = (await blocks(page))[1];
  if (how === 'Ctrl+V') {
    await page.keyboard.press('Control+V');
  } else {
    await page.mouse.click(place.x, place.y, { button: 'right' });
    await page.locator('#ctxPasteBtn').click();
    // Reading the clipboard takes a moment, and "Pasted" may still be showing from the last time.
    await page.waitForFunction(function (code) {
      var b = window.WriteOnApp.getDoc().blocks[1];
      return b.type + ':' + b.variants[b.activeVariant] !== code;
    }, was);
  }
}

HOWS.forEach(function (how) {
  test('code goes into a code block exactly as it was copied, by ' + how, async function (t) {
    var page = await open('');
    for (var c of CASES) {
      await t.test(c[0], async function () {
        await show(page, c[1]);
        await paste(page, how, c[2], c[3], c[4]);
        assert.deepEqual(await blocks(page), around(c[5]));
        assert.deepEqual(await reopened(page), around(c[5]), 'whole after saving and reopening');
        // The caret is after the pasted words: what is typed next goes there.
        await page.keyboard.type('@');
        var end = c[2] + c[4].replace(/\r\n/g, '\n').length;
        assert.deepEqual(await blocks(page), around(c[5].slice(0, end) + '@' + c[5].slice(end)), 'the caret');
        await show(page, c[1]);
        await paste(page, how, c[2], c[3], c[4]);
        await page.keyboard.press('Control+Z');
        assert.deepEqual(await blocks(page), around(c[1]), 'one Undo');
      });
    }
    await page.context().close();
  });

  test('pasting one line twice into code adds no empty line, by ' + how, async function () {
    var page = await open('a');
    await paste(page, how, 1, 1, 'b');
    await paste(page, how, 2, 2, 'c');
    assert.deepEqual(await blocks(page), around('abc'));
    await page.context().close();
  });
});
