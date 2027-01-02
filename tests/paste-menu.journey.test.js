'use strict';

// Paste in the right-click menu against Ctrl+V in real Chromium (stream #188, paste-target): the
// pointer puts the caret, the clipboard is the browser's, and both leave the same words on the page.
var test = require('node:test');
var assert = require('node:assert/strict');
var app = require('./helpers/chromium.js').staticPage();

var MENU = 'the menu';
var KEYS = 'Ctrl+V';

async function open(md) {
  var context = await app.browser.newContext({ viewport: { width: 1280, height: 860 }, permissions: ['clipboard-read', 'clipboard-write'] });
  var page = await context.newPage();
  await page.goto(app.baseUrl);
  await page.waitForSelector('.wo-editable');
  await page.evaluate(function () { return window.WriteOnApp.getState().recoveryReady; });
  await page.evaluate(function (text) {
    var draft = window.WriteOnCore.parseWorkingMarkdown(text, { title: 'Paste' });
    window.WriteOnApp.getState().docs.push(draft);
    window.WriteOnApp.switchDraft(draft.id);
  }, md);
  return page;
}

function words(page) {
  return page.evaluate(function () {
    return window.WriteOnApp.getDoc().blocks.map(function (b) { return b.type + ':' + b.variants[b.activeVariant]; });
  });
}

function copy(page, text) {
  return page.evaluate(function (t) { return navigator.clipboard.writeText(t); }, text);
}

/** Paste at the place, by the menu or by Ctrl+V, and wait for the draft to change. */
async function paste(page, place, how) {
  var before = JSON.stringify(await words(page));
  if (how === MENU) {
    await place.click({ button: 'right' });
    await page.locator('#ctxPasteBtn').click();
  } else {
    await page.keyboard.press('Control+V');
  }
  await page.waitForFunction(function (was) {
    return JSON.stringify(window.WriteOnApp.getDoc().blocks.map(function (b) { return b.type + ':' + b.variants[b.activeVariant]; })) !== was;
  }, before);
  return words(page);
}

function undo(page) {
  return page.evaluate(function () { window.WriteOnApp.performUndo(); });
}

test('a paste on a take, maths or a picture keeps it and goes after it; on ghosted words it goes in them', async function () {
  var md = 'Say {one || two} now, keep {~~this one~~} here, an $x^2$ sum, a ![gull](data:image/gif;base64,R0lGODlhAQABAAAAACw=) here.';
  var page = await open(md);
  await copy(page, 'NEW');
  var before = await words(page);
  var ends = { '.wo-alt': '|| two}', '.wo-ghost': null, '.wo-math': 'x^2$', '.wo-inline-image': 'ACw=)' };
  for (var piece of Object.keys(ends)) {
    for (var how of [MENU, KEYS]) {
      var place = page.locator('#editorContainer ' + piece).first();
      if (how === KEYS) {
        await place.click();
        await page.keyboard.press('Escape');
        // Where a click on the piece puts the caret depends on the piece: put it inside, the case that lost it.
        await place.evaluate(function (node) {
          node.closest('.wo-editable').focus();
          window.getSelection().collapse(node, 0);
        });
      }
      var after = await paste(page, place, how);
      if (ends[piece]) {
        assert.deepEqual(after, [before[0].replace(ends[piece], ends[piece] + 'NEW')], piece + ' by ' + how);
      } else { // where they were pressed (ADR 0098, 8)
        assert.match(after[0], /\{~~[^~]*NEW[^~]*~~\}/, piece + ' by ' + how);
        assert.deepEqual([after[0].replace('NEW', '')], before, piece + ' by ' + how);
      }
      await undo(page);
      assert.deepEqual(await words(page), before, piece + ': one Undo');
    }
  }
  await page.context().close();
});

test('a paste over paragraphs selected by dragging replaces them, by the menu and by Ctrl+V', async function () {
  var page = await open('First one.\n\nSecond one.\n\nThird one.');
  var before = await words(page);
  for (var how of [MENU, KEYS]) {
    var first = await page.locator('#editorContainer .wo-editable').nth(0).boundingBox();
    var second = await page.locator('#editorContainer .wo-editable').nth(1).boundingBox();
    await page.mouse.move(first.x + 30, first.y + first.height / 2);
    await page.mouse.down();
    await page.mouse.move(second.x + 40, second.y + second.height / 2, { steps: 5 });
    await page.mouse.up();
    await copy(page, 'New.\n\n- item');
    var after = await paste(page, page.locator('#editorContainer .wo-editable').nth(0), how);
    assert.deepEqual(after, ['p:New.', 'ul:item', 'p:Third one.'], how);
    assert.equal(await page.locator('.is-multi-selected').count(), 0);
    await page.keyboard.type('!');
    assert.equal((await words(page))[1], 'ul:item!', 'the caret is after the pasted words');
    await undo(page);
    if ((await words(page)).length !== 3 || (await words(page))[0] !== 'p:First one.') await undo(page); // the typed mark's own step
    assert.deepEqual(await words(page), before, how + ': undone');
  }
  await page.context().close();
});

test('Paste in a table goes in the cell under the pointer', async function () {
  var page = await open('| a | b |\n|---|---|\n| one | two |');
  await copy(page, 'NEW');
  var after = await paste(page, page.locator('#editorContainer .wo-cell').nth(2), MENU);
  assert.match(after[0], /\n\| [^|]*NEW[^|]* \| two \|$/);
  await undo(page);
  assert.match((await words(page))[0], /\n\| one \| two \|$/);
  await page.context().close();
});
