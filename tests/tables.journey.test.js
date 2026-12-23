'use strict';

// A table on the page (review of 23 December 2026, EN-04 C; ADR 0053), in real Chromium: started
// from a typed row of pipes and from Tools › Insert, typed in with real keys, Tab and Enter moving
// the caret, the block menu's tools, what a screen reader is told, and a page that never scrolls
// sideways at 320 px. The rules are in jsdom: tests/tables.e2e.test.js.
var test = require('node:test');
var assert = require('node:assert/strict');
var staticPage = require('./helpers/chromium.js').staticPage;

var app = staticPage();

var WIDE = '| Quarter | Revenue in thousands | Costs in thousands | Margin | Headcount | Notes |\n|---|--:|--:|:--:|--:|---|\n' +
  '| First | 1,204 | 980 | 18.6% | 41 | A slow start to the year |\n| Second | 1,560 | 1,010 | 35.3% | 44 | The new contract began |';

async function openPage(viewport) {
  var context = await app.browser.newContext({ viewport: viewport || { width: 1280, height: 860 } });
  var page = await context.newPage();
  var errors = [];
  page.on('pageerror', function (err) { errors.push(err.message); });
  await page.goto(app.baseUrl);
  await page.waitForSelector('.wo-editable');
  return { context: context, page: page, errors: errors };
}

function seed(page, md) {
  return page.evaluate(function (text) {
    var draft = window.WriteOnCore.parseWorkingMarkdown(text, { title: 'Figures' });
    window.WriteOnApp.getState().docs.unshift(draft);
    window.WriteOnApp.switchDraft(draft.id);
  }, md);
}

function working(page) {
  return page.evaluate(function () { return window.WriteOnCore.serializeWorkingMarkdown(window.WriteOnApp.getDoc()); });
}

/** The caret's cell as 'r,c', or '' when it is somewhere else. */
function caretCell(page) {
  return page.evaluate(function () {
    var a = document.activeElement;
    return a && a.classList.contains('wo-cell') ? a.getAttribute('data-r') + ',' + a.getAttribute('data-c') : '';
  });
}

test('a typed row of pipes becomes a table; Tab, typing and Enter fill it; Tab in the last cell adds a row', async function () {
  var session = await openPage();
  var page = session.page;
  await seed(page, '# Figures\n\nThe year so far.\n');
  await page.locator('#editorContainer .wo-block .wo-editable').nth(1).click();
  await page.keyboard.press('End');
  await page.keyboard.press('Enter');
  await page.keyboard.type('| Quarter | Revenue |');
  await page.keyboard.press('Enter');
  assert.equal(await caretCell(page), '1,0');
  await page.keyboard.type('First');
  await page.keyboard.press('Tab');
  assert.equal(await caretCell(page), '1,1');
  await page.keyboard.type('1,204');
  await page.keyboard.press('Tab');
  assert.equal(await caretCell(page), '2,0', 'a new row');
  await page.keyboard.type('Second');
  await page.keyboard.press('Shift+Tab');
  assert.equal(await caretCell(page), '1,1');
  await page.keyboard.press('Enter');
  assert.equal(await caretCell(page), '2,1');
  await page.keyboard.type('1,560');
  await page.keyboard.press('Enter');
  assert.equal(await caretCell(page), '', 'Enter in the last row leaves the table');
  await page.keyboard.type('More below.');
  assert.equal(await working(page),
    '# Figures\n\nThe year so far.\n\n| Quarter | Revenue |\n|---|---|\n| First | 1,204 |\n| Second | 1,560 |\n\nMore below.\n');
  assert.deepEqual(session.errors, []);
  await session.context.close();
});

test('Tools › Insert › Table, bold typed in a cell, and the menu\'s tools by keyboard', async function () {
  var session = await openPage();
  var page = session.page;
  await seed(page, '# Figures\n\nThe year so far.\n');
  await page.locator('#editorContainer .wo-block .wo-editable').nth(1).click();
  await page.click('#toolsMenuBtn');
  await page.click('#insertTableBtn');
  assert.equal(await caretCell(page), '0,0');
  await page.keyboard.type('Quarter');
  await page.keyboard.press('Tab');
  await page.keyboard.type('**Revenue**');
  await page.keyboard.press('Tab');
  assert.equal(await page.locator('.wo-cell[data-r="0"][data-c="1"] strong').textContent(), 'Revenue');
  // Back in the cell it shows its Markdown, the caret at its end.
  await page.keyboard.press('Shift+Tab');
  assert.equal(await page.locator('.wo-cell[data-r="0"][data-c="1"]').textContent(), '**Revenue**');
  await page.keyboard.type('!');
  // The tools: delete the third column, right-align the second, from the gutter's menu.
  await page.keyboard.press('Tab');
  await page.locator('.wo-block[data-type="table"] .wo-gutter-btn').click();
  assert.equal(await page.locator('#blkTableWhere').textContent(), 'Heading row, column 3');
  await page.locator('[data-table-op="col-delete"]').focus();
  await page.keyboard.press('Enter');
  assert.equal(await caretCell(page), '0,1');
  await page.locator('.wo-block[data-type="table"] .wo-gutter-btn').click();
  await page.locator('[data-table-op="align-right"]').click();
  assert.equal(await page.evaluate(function () {
    return getComputedStyle(document.querySelector('.wo-cell[data-r="1"][data-c="1"]')).textAlign;
  }), 'right');
  var md = await working(page);
  assert.ok(md.indexOf('| Quarter | **Revenue**! |\n|---|--:|\n|  |  |\n|  |  |') !== -1, md);
  assert.deepEqual(session.errors, []);
  await session.context.close();
});

test('a screen reader is told a table: its name, its column headings, its rows and each cell\'s text box', async function () {
  var session = await openPage();
  var page = session.page;
  await seed(page, '# Figures\n\n' + WIDE + '\n\nAfter.\n');
  var table = page.getByRole('table', { name: /^Table: Quarter, Revenue in thousands/ });
  assert.equal(await table.count(), 1);
  assert.equal(await table.getByRole('columnheader').count(), 6);
  assert.equal(await table.getByRole('row').count(), 3);
  assert.equal(await table.getByRole('cell').count(), 12);
  assert.equal(await table.getByRole('textbox', { name: 'Margin, row 2' }).textContent(), '35.3%');
  await table.getByRole('textbox', { name: 'Column 1 heading' }).focus();
  assert.equal(await caretCell(page), '0,0');
  var ring = await page.evaluate(function () { return getComputedStyle(document.activeElement).boxShadow; });
  assert.notEqual(ring, 'none', 'the caret\'s cell shows focus');
  await session.context.close();
});

test('at 320 px a wide table scrolls inside its own container and the page does not scroll sideways', async function () {
  var session = await openPage({ width: 320, height: 640 });
  var page = session.page;
  await seed(page, '# Figures\n\nThe year so far.\n\n' + WIDE + '\n\nAfter.\n');
  var sizes = await page.evaluate(function () {
    var wrap = document.querySelector('.wo-table-wrap');
    var root = document.scrollingElement;
    return { page: root.scrollWidth, view: root.clientWidth, wrapScroll: wrap.scrollWidth, wrapWidth: wrap.clientWidth,
      right: wrap.getBoundingClientRect().right, overflow: getComputedStyle(wrap).overflowX };
  });
  assert.ok(sizes.page <= sizes.view, 'the page is ' + sizes.page + ' px wide in a ' + sizes.view + ' px window');
  assert.ok(sizes.right <= 320, 'the container ends at ' + sizes.right);
  assert.ok(sizes.wrapScroll > sizes.wrapWidth, 'the table is wider than its container');
  assert.equal(sizes.overflow, 'auto');
  // The last cell is reached by Tab and brought into view inside the container.
  await page.locator('.wo-cell[data-r="2"][data-c="4"]').focus();
  await page.keyboard.press('Tab');
  assert.equal(await caretCell(page), '2,5');
  var cell = await page.evaluate(function () {
    var r = document.activeElement.getBoundingClientRect();
    return { left: r.left, scrolled: document.querySelector('.wo-table-wrap').scrollLeft, page: document.scrollingElement.scrollLeft };
  });
  assert.ok(cell.scrolled > 0 && cell.left < 320, JSON.stringify(cell));
  assert.equal(cell.page, 0);
  assert.deepEqual(session.errors, []);
  await session.context.close();
});
