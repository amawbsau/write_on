'use strict';

// Undo in an open take (stream #188, takes-edit-undo), in Chromium, where a field has an undo of its
// own (jsdom has none): in a take Ctrl+Z is the page's Undo, as in a paragraph, so it takes back the
// whole edit and never the field's last letter; and however the writer leaves the take, its edit is
// one step.
var test = require('node:test');
var assert = require('node:assert/strict');
var staticPage = require('./helpers/chromium.js').staticPage;

var app = staticPage();

/** The app with one paragraph for each list of takes in `paragraphs`. */
async function open(paragraphs) {
  var context = await app.browser.newContext({ viewport: { width: 1280, height: 800 } });
  var page = await context.newPage();
  var errors = [];
  page.on('pageerror', function (err) { errors.push(err.message); });
  await page.goto(app.baseUrl);
  await page.waitForSelector('.wo-editable');
  await page.evaluate(function () { return window.WriteOnApp.getState().recoveryReady; });
  await page.evaluate(function (lists) {
    var doc = window.WriteOnApp.getDoc();
    doc.blocks = lists.map(function (takes) { return window.WriteOnCore.createBlock('p', takes); });
    window.WriteOnApp.switchDraft(doc.id);
  }, paragraphs);
  return { context: context, page: page, errors: errors };
}

/** Each paragraph's takes, and how many steps Undo has. */
function draftNow(page) {
  return page.evaluate(function () {
    return {
      takes: window.WriteOnApp.getDoc().blocks.map(function (b) { return b.variants; }),
      steps: window.WriteOnApp.getState().undoStack.length
    };
  });
}

async function takes(page, i) {
  return (await draftNow(page)).takes[i];
}

async function done(s) {
  assert.deepEqual(s.errors, []);
  await s.context.close();
}

test('Ctrl+Z in an open take takes back the edit, then the page\'s earlier step; Redo brings both back', async function () {
  var s = await open([['Start.'], ['The {old || >new || grey} boat.']]);
  var page = s.page;
  var before = [['Start. More.'], ['The {old || >new || grey} boat.']];
  var after = [['Start. More.'], ['The {old || >newer || grey} boat.']];
  await page.locator('.wo-editable').first().click();
  await page.keyboard.press('End');
  await page.keyboard.type(' More.');
  await page.locator('#editorContainer .wo-alt').click();
  await page.locator('.wo-alt-option-input').nth(1).click();
  await page.keyboard.press('End');
  await page.keyboard.type('er');
  assert.deepEqual((await draftNow(page)).takes, after);

  await page.keyboard.press('Control+z');
  assert.deepEqual((await draftNow(page)).takes, before, 'the edit, whole');
  await page.keyboard.press('Control+z');
  assert.deepEqual((await draftNow(page)).takes, [['Start.'], before[1]], 'the typing before it');
  await page.keyboard.press('Control+Shift+z');
  await page.keyboard.press('Control+Shift+z');
  assert.deepEqual((await draftNow(page)).takes, after);
  await done(s);
});

test('a paragraph\'s take edited and left is one step, whichever way it is left', async function () {
  var leave = {
    'Return': function (page) { return page.keyboard.press('Enter'); },
    'another take': function (page) { return page.locator('.wo-alt-edit-btn').first().click(); },
    'Esc': function (page) { return page.keyboard.press('Escape'); },
    'the close button': function (page) { return page.locator('#altCloseBtn').click(); },
    'the page': function (page) { return page.locator('.wo-editable').first().click(); }
  };
  for (var way of Object.keys(leave)) {
    var s = await open([['Start.'], ['One.', 'Two.']]);
    var page = s.page;
    await page.evaluate(function () { window.WriteOnApp.openBlockAltPopover(window.WriteOnApp.getDoc().blocks[1].id); });
    await page.locator('.wo-alt-edit-btn').nth(1).click();
    await page.keyboard.press('End');
    await page.keyboard.type(' And');
    await page.keyboard.press('ArrowLeft');
    await page.keyboard.press('End');
    await page.keyboard.type(' more.');
    await leave[way](page);
    assert.deepEqual(await draftNow(page), { takes: [['Start.'], ['One.', 'Two. And more.']], steps: 1 }, way);
    await page.evaluate(function () { window.WriteOnApp.performUndo(); });
    assert.deepEqual(await takes(page, 1), ['One.', 'Two.'], way);
    await done(s);
  }
});

test('typing deleted again leaves no step behind when the take is left', async function () {
  var s = await open([['The {old || >new} boat.']]);
  await s.page.locator('#editorContainer .wo-alt').click();
  await s.page.locator('.wo-alt-option-input').nth(1).click();
  await s.page.keyboard.type('x');
  await s.page.keyboard.press('Backspace');
  await s.page.keyboard.press('Escape');
  assert.deepEqual(await draftNow(s.page), { takes: [['The {old || >new} boat.']], steps: 0 });
  await done(s);
});

test('typing a}bcd key by key never garbles the sentence, and the words are not lost (takes-marks)', async function () {
  var s = await open([['The {old || >new} boat.']]);
  var page = s.page;
  var input = page.locator('.wo-alt-option-input').nth(1);
  await page.locator('#editorContainer .wo-alt').click();
  await input.click();
  await page.keyboard.press('Control+a');
  for (var key of 'a}bcd') {
    await page.keyboard.press(key);
    assert.deepEqual(await takes(page, 0), ['The {old || >a} boat.'], 'after ' + key);
  }
  assert.equal(await input.inputValue(), 'a}bcd');
  var note = page.locator('.wo-alt-held');
  assert.equal(await note.count(), 1);
  assert.equal(await input.getAttribute('aria-describedby'), await note.getAttribute('id'));
  var row = await page.locator('.wo-alt-option-row').nth(1).boundingBox();
  var said = await note.boundingBox();
  assert.ok(said.y >= row.y + row.height && said.y < row.y + row.height + 20, 'under its field');
  assert.ok(said.height > 10 && said.width <= row.width + 1);

  // Undo here is the field's own: back to words that can be stored, then on typing.
  for (var i = 0; i < 9 && await input.getAttribute('aria-invalid'); i += 1) await page.keyboard.press('Control+z');
  assert.equal(await input.getAttribute('aria-invalid'), null);
  assert.equal(await note.count(), 0);
  await page.keyboard.press('Control+a');
  await page.keyboard.type('b{c');
  await page.keyboard.press('Escape');
  assert.equal(await page.locator('#altPopover').isVisible(), false);
  assert.equal(await page.evaluate(function () { return window.WriteOnApp.getDoc().overflow[0].text; }), 'b{c');
  assert.deepEqual(await takes(page, 0), ['The {old || >b} boat.']);
  await done(s);
});
