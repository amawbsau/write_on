'use strict';

// A table on the page (review of 23 December 2026, EN-04 C; ADR 0053), in jsdom: a table block is
// a real table whose cells are typed in; Tab, Shift+Tab, Enter and the arrows move through it; the
// block menu adds, removes and moves rows and columns and aligns a column; Tools › Insert › Table,
// a typed row of pipes and a paste each start one; a take and a ghost work as for any block.
// Layout, focus and the 320 px page are checked in Chromium (tests/tables.journey.test.js).
var test = require('node:test');
var assert = require('node:assert/strict');
var appDom = require('./helpers/app-dom.js');
var byId = appDom.byId;
var shown = appDom.shown;

var TABLE = '| Name | Role | Start |\n|---|:--:|--:|\n| Ada | **Engineer** | 1843 |\n| Grace | Admiral | 1952 |';
var PIECE = '# Pioneers\n\nTwo of them.\n\n' + TABLE + '\n\nAnd more to come.\n';

function wait(ms) {
  return new Promise(function (resolve) { setTimeout(resolve, ms); });
}

async function open(md) {
  var ctx = appDom.open();
  await ctx.App.getState().recoveryReady;
  var piece = ctx.Core.parseWorkingMarkdown(md || PIECE, { title: 'Pioneers' });
  ctx.App.getState().docs.unshift(piece);
  ctx.App.switchDraft(piece.id);
  await wait(20);
  return ctx;
}

function blocks(ctx) {
  return ctx.App.getDoc().blocks;
}

function types(ctx) {
  return Array.from(blocks(ctx), function (b) { return b.type; });
}

function tableBlock(ctx) {
  return Array.from(blocks(ctx)).filter(function (b) { return b.type === 'table'; })[0];
}

function text(ctx) {
  var b = tableBlock(ctx);
  return b.variants[b.activeVariant];
}

function blockNode(ctx, block) {
  return ctx.doc.querySelector('.wo-block[data-block-id="' + block.id + '"]');
}

function cell(ctx, r, c) {
  return blockNode(ctx, tableBlock(ctx)).querySelector('.wo-cell[data-r="' + r + '"][data-c="' + c + '"]');
}

/** Which cell holds the caret, as 'r,c'; or what else does. */
function at(ctx) {
  var a = ctx.doc.activeElement;
  if (a && a.classList.contains('wo-cell')) return a.getAttribute('data-r') + ',' + a.getAttribute('data-c');
  return a ? a.className : '';
}

function editable(ctx, block) {
  return blockNode(ctx, block).querySelector('.wo-editable');
}

function caretAtEnd(ctx, node) {
  node.focus();
  var r = ctx.doc.createRange();
  r.selectNodeContents(node);
  r.collapse(false);
  var sel = ctx.win.getSelection();
  sel.removeAllRanges();
  sel.addRange(r);
}

function typeInto(ctx, node, words) {
  node.focus();
  node.textContent = words;
  caretAtEnd(ctx, node);
  node.dispatchEvent(new ctx.win.InputEvent('input', { bubbles: true, inputType: 'insertText', data: words }));
}

function press(ctx, key, init) {
  var ev = new ctx.win.KeyboardEvent('keydown', Object.assign({ key: key, bubbles: true, cancelable: true }, init));
  ctx.doc.activeElement.dispatchEvent(ev);
  return ev;
}

function paste(ctx, node, words) {
  var ev = new ctx.win.Event('paste', { bubbles: true, cancelable: true });
  ev.clipboardData = { items: [], getData: function (type) { return type === 'text/plain' ? words : ''; } };
  node.dispatchEvent(ev);
  return ev;
}

/** The block menu opened from the table's gutter, with the caret last in cell (r, c). */
function menuFrom(ctx, r, c) {
  if (r !== undefined) cell(ctx, r, c).focus();
  blockNode(ctx, tableBlock(ctx)).querySelector('.wo-gutter-btn').dispatchEvent(new ctx.win.MouseEvent('click', { bubbles: true, shiftKey: true }));
}

function tool(ctx, op) {
  return ctx.doc.querySelector('[data-table-op="' + op + '"]');
}

function run(ctx, r, c, op) {
  menuFrom(ctx, r, c);
  tool(ctx, op).click();
}

test('a table block is a real table: headings, rows and cells, each cell a named text box', async function () {
  var ctx = await open();
  var node = blockNode(ctx, tableBlock(ctx));
  assert.equal(node.getAttribute('data-type'), 'table');
  assert.equal(node.querySelector('.wo-editable'), null);
  var table = node.querySelector('.wo-table-wrap > table.wo-table');
  assert.equal(table.getAttribute('aria-label'), 'Table: Name, Role, Start. 2 rows');
  assert.equal(table.querySelectorAll('thead > tr > th[scope="col"]').length, 3);
  assert.equal(table.querySelectorAll('tbody > tr').length, 2);
  assert.equal(table.querySelectorAll('tbody > tr > td').length, 6);
  assert.equal(table.querySelector('th:nth-child(2)').getAttribute('data-align'), 'center');
  assert.equal(table.querySelector('td:nth-child(3)').getAttribute('data-align'), 'right');
  assert.equal(table.querySelector('td').hasAttribute('data-align'), false);
  var box = cell(ctx, 1, 2);
  assert.equal(box.getAttribute('contenteditable'), 'true');
  assert.equal(box.getAttribute('role'), 'textbox');
  assert.equal(box.getAttribute('aria-label'), 'Start, row 1');
  assert.equal(cell(ctx, 0, 1).getAttribute('aria-label'), 'Column 2 heading');
  assert.equal(cell(ctx, 1, 1).innerHTML, '<strong>Engineer</strong>');
});

test('typing in a cell changes that cell in the draft; the count follows after the pause; the rest of the .md is as it was', async function () {
  var ctx = await open();
  var before = ctx.App.getStats().activeWords;
  typeInto(ctx, cell(ctx, 2, 1), 'Rear Admiral');
  assert.equal(text(ctx), TABLE.replace('Admiral', 'Rear Admiral'));
  assert.equal(ctx.App.getState().activeBlockId, tableBlock(ctx).id);
  assert.ok(blockNode(ctx, tableBlock(ctx)).classList.contains('is-caret'));
  await wait(360);
  assert.equal(byId(ctx, 'statActiveWords').textContent.replace(/\D+/g, ''), String(before + 1));
  assert.equal(ctx.Core.serializeWorkingMarkdown(ctx.App.getDoc()), PIECE.replace('Admiral', 'Rear Admiral'));
});

test('a pipe typed in a cell stays in that cell', async function () {
  var ctx = await open();
  typeInto(ctx, cell(ctx, 1, 0), 'Ada | Lovelace');
  assert.equal(text(ctx).split('\n')[2], '| Ada \\| Lovelace | **Engineer** | 1843 |');
  assert.equal(cell(ctx, 1, 1).textContent, 'Engineer');
});

test('with the caret in it a cell shows its Markdown; without, its words as they will read', async function () {
  var ctx = await open(PIECE.replace('Admiral', '{Admiral || >Rear Admiral}').replace('Grace', '[Grace](https://example.com/g)'));
  var bold = cell(ctx, 1, 1);
  bold.focus();
  assert.equal(bold.textContent, '**Engineer**');
  cell(ctx, 2, 1).focus();
  assert.equal(bold.innerHTML, '<strong>Engineer</strong>');
  assert.equal(cell(ctx, 2, 1).textContent, '{Admiral || >Rear Admiral}');
  cell(ctx, 2, 0).focus();
  assert.equal(cell(ctx, 2, 1).textContent, 'Rear Admiral', 'the chosen take');
  cell(ctx, 1, 0).focus();
  var link = cell(ctx, 2, 0).querySelector('a');
  var click = new ctx.win.MouseEvent('click', { bubbles: true, cancelable: true });
  link.dispatchEvent(click);
  assert.equal(click.defaultPrevented, true, 'the editor never follows a link');
  var plain = new ctx.win.MouseEvent('click', { bubbles: true, cancelable: true });
  cell(ctx, 1, 0).dispatchEvent(plain);
  assert.equal(plain.defaultPrevented, false);
});

test('Tab and Shift+Tab step through the cells; Tab in the last cell adds a row; Shift+Tab in the first leaves the table', async function () {
  var ctx = await open();
  cell(ctx, 0, 0).focus();
  assert.equal(press(ctx, 'Tab').defaultPrevented, true);
  assert.equal(at(ctx), '0,1');
  press(ctx, 'Tab');
  press(ctx, 'Tab');
  assert.equal(at(ctx), '1,0');
  press(ctx, 'Tab', { shiftKey: true });
  assert.equal(at(ctx), '0,2');
  cell(ctx, 0, 0).focus();
  assert.equal(press(ctx, 'Tab', { shiftKey: true }).defaultPrevented, false);
  cell(ctx, 2, 2).focus();
  assert.equal(press(ctx, 'Tab').defaultPrevented, true);
  assert.equal(text(ctx), TABLE + '\n|  |  |  |');
  assert.equal(at(ctx), '3,0');
  assert.equal(blockNode(ctx, tableBlock(ctx)).querySelector('table').getAttribute('aria-label'), 'Table: Name, Role, Start. 3 rows');
});

test('Enter and the arrows move by row, and out of the table at its ends', async function () {
  var ctx = await open();
  cell(ctx, 0, 1).focus();
  assert.equal(press(ctx, 'Enter').defaultPrevented, true);
  assert.equal(at(ctx), '1,1');
  press(ctx, 'ArrowDown');
  assert.equal(at(ctx), '2,1');
  press(ctx, 'ArrowUp');
  assert.equal(at(ctx), '1,1');
  cell(ctx, 2, 1).focus();
  press(ctx, 'Enter');
  assert.equal(ctx.doc.activeElement, editable(ctx, blocks(ctx)[3]), 'on to the paragraph below');
  cell(ctx, 0, 2).focus();
  press(ctx, 'ArrowUp');
  assert.equal(ctx.doc.activeElement, editable(ctx, blocks(ctx)[1]), 'up to the paragraph above');
  assert.equal(text(ctx), TABLE, 'moving changes nothing');
});

test('a table that ends the draft: Enter in its last row starts a paragraph; Down stays; a rule is stepped over', async function () {
  var ctx = await open('Before.\n\n---\n\n' + TABLE + '\n');
  cell(ctx, 2, 0).focus();
  assert.equal(press(ctx, 'ArrowDown').defaultPrevented, false);
  assert.equal(at(ctx), '2,0');
  cell(ctx, 0, 0).focus();
  press(ctx, 'ArrowUp');
  assert.equal(ctx.doc.activeElement, editable(ctx, blocks(ctx)[0]), 'over the rule');
  cell(ctx, 2, 0).focus();
  press(ctx, 'Enter');
  assert.deepEqual(types(ctx), ['p', 'hr', 'table', 'p']);
  assert.equal(ctx.doc.activeElement, editable(ctx, blocks(ctx)[3]));
});

test('keys with Ctrl, and keys the table has no use for, are left alone', async function () {
  var ctx = await open();
  cell(ctx, 0, 0).focus();
  assert.equal(press(ctx, 'Enter', { ctrlKey: true }).defaultPrevented, false);
  assert.equal(press(ctx, 'a').defaultPrevented, false);
  assert.equal(at(ctx), '0,0');
});

test('the arrows reach a table from the paragraphs around it: its first cell from above, its last from below', async function () {
  var ctx = await open();
  caretAtEnd(ctx, editable(ctx, blocks(ctx)[1]));
  press(ctx, 'ArrowDown');
  assert.equal(at(ctx), '0,0');
  var below = editable(ctx, blocks(ctx)[3]);
  below.focus();
  var r = ctx.doc.createRange();
  r.selectNodeContents(below);
  r.collapse(true);
  ctx.win.getSelection().removeAllRanges();
  ctx.win.getSelection().addRange(r);
  press(ctx, 'ArrowUp');
  assert.equal(at(ctx), '2,2');
});

test('the block menu shows the table tools for a table and the block formats for anything else', async function () {
  var ctx = await open();
  menuFrom(ctx, 1, 1);
  assert.equal(shown(ctx, 'blkTableTools'), true);
  assert.equal(shown(ctx, 'blkTypesRow'), false);
  assert.equal(byId(ctx, 'blkTableWhere').textContent, 'Row 1, column 2');
  assert.equal(tool(ctx, 'row-up').disabled, true, 'the first row can\'t go above the heading');
  assert.equal(tool(ctx, 'row-down').disabled, false);
  assert.equal(tool(ctx, 'align-center').getAttribute('aria-pressed'), 'true');
  assert.equal(tool(ctx, 'align-right').getAttribute('aria-pressed'), 'false');
  menuFrom(ctx, 0, 0);
  assert.equal(byId(ctx, 'blkTableWhere').textContent, 'Heading row, column 1');
  ['row-up', 'row-down', 'row-delete', 'col-move-left'].forEach(function (op) { assert.equal(tool(ctx, op).disabled, true, op); });
  assert.equal(tool(ctx, 'col-delete').disabled, false);
  blockNode(ctx, blocks(ctx)[1]).querySelector('.wo-gutter-btn').click();
  assert.equal(shown(ctx, 'blkTableTools'), false);
  assert.equal(shown(ctx, 'blkTypesRow'), true);
});

test('rows are added, moved and deleted from the menu, the caret following', async function () {
  var ctx = await open();
  run(ctx, 1, 0, 'row-above');
  assert.equal(text(ctx).split('\n')[2], '|  |  |  |');
  assert.equal(at(ctx), '1,0');
  assert.equal(shown(ctx, 'blockMenu'), false);
  run(ctx, 1, 0, 'row-delete');
  assert.equal(text(ctx), TABLE);
  run(ctx, 1, 1, 'row-below');
  assert.equal(text(ctx).split('\n')[3], '|  |  |  |');
  assert.equal(at(ctx), '2,1');
  run(ctx, 2, 1, 'row-delete');
  run(ctx, 1, 2, 'row-down');
  assert.deepEqual(text(ctx).split('\n').slice(2), ['| Grace | Admiral | 1952 |', '| Ada | **Engineer** | 1843 |']);
  assert.equal(at(ctx), '2,2');
  run(ctx, 2, 2, 'row-up');
  assert.equal(text(ctx), TABLE);
  assert.equal(at(ctx), '1,2');
  run(ctx, 0, 0, 'row-above');
  assert.equal(text(ctx).split('\n')[2], '|  |  |  |', 'above the heading is under it');
  assert.equal(at(ctx), '1,0');
});

test('columns are added, moved and deleted, and a column aligned', async function () {
  var ctx = await open();
  run(ctx, 1, 0, 'col-right');
  assert.equal(text(ctx).split('\n')[0], '| Name |  | Role | Start |');
  assert.equal(text(ctx).split('\n')[1], '|---|---|:--:|--:|');
  assert.equal(at(ctx), '1,1');
  run(ctx, 1, 1, 'col-delete');
  assert.equal(text(ctx), TABLE);
  run(ctx, 2, 0, 'col-left');
  assert.equal(text(ctx).split('\n')[3], '|  | Grace | Admiral | 1952 |');
  assert.equal(at(ctx), '2,0');
  run(ctx, 2, 0, 'col-delete');
  run(ctx, 0, 2, 'col-move-left');
  assert.equal(text(ctx).split('\n')[0], '| Name | Start | Role |');
  assert.equal(text(ctx).split('\n')[1], '|---|--:|:--:|');
  assert.equal(at(ctx), '0,1');
  run(ctx, 0, 1, 'col-move-right');
  assert.equal(text(ctx), TABLE);
  run(ctx, 1, 0, 'align-right');
  assert.equal(text(ctx).split('\n')[1], '|--:|:--:|--:|');
  assert.equal(cell(ctx, 1, 0).parentNode.getAttribute('data-align'), 'right');
  run(ctx, 1, 0, 'align-left');
  run(ctx, 1, 1, 'align-none');
  assert.equal(text(ctx).split('\n')[1], '|:--|---|--:|');
  run(ctx, 1, 0, 'align-center');
  assert.equal(text(ctx).split('\n')[1], '|:--:|---|--:|');
});

test('with no caret in the table yet, the menu acts on its last cell; Undo takes a change back', async function () {
  var ctx = await open();
  menuFrom(ctx);
  assert.equal(byId(ctx, 'blkTableWhere').textContent, 'Row 2, column 3');
  tool(ctx, 'row-delete').click();
  assert.equal(text(ctx).split('\n').length, 3);
  assert.equal(at(ctx), '1,2');
  ctx.App.runCommand({ run: 'undo' });
  assert.equal(text(ctx), TABLE);
  assert.equal(blockNode(ctx, tableBlock(ctx)).querySelectorAll('tbody tr').length, 2);
});

test('Tools › Insert › Table puts a three-column table after the caret\'s paragraph, the caret in its first heading', async function () {
  var ctx = await open();
  caretAtEnd(ctx, editable(ctx, blocks(ctx)[3]));
  byId(ctx, 'insertTableBtn').click();
  assert.deepEqual(types(ctx), ['h1', 'p', 'table', 'p', 'table', 'p']);
  var made = blocks(ctx)[4];
  assert.equal(made.variants[0], '|  |  |  |\n|---|---|---|\n|  |  |  |\n|  |  |  |');
  assert.equal(ctx.doc.activeElement, blockNode(ctx, made).querySelector('.wo-cell[data-r="0"][data-c="0"]'));
  assert.equal(blockNode(ctx, made).querySelector('table').getAttribute('aria-label'), 'Table, 3 columns. 2 rows');
  assert.equal(blocks(ctx)[5].variants[0], '', 'a paragraph follows it');
});

test('Insert table takes the place of an empty paragraph, and the palette offers it', async function () {
  var ctx = await open('# T\n\nWords.\n');
  blocks(ctx).push(ctx.Core.createBlock('p', ['']));
  ctx.App.getState().activeBlockId = blocks(ctx)[2].id;
  ctx.App.runCommand(ctx.win.WriteOnCommands.COMMANDS.filter(function (c) { return c.id === 'insert.table'; })[0]);
  assert.deepEqual(types(ctx), ['h1', 'p', 'table', 'p']);
  ctx.App.getState().activeBlockId = null;
  ctx.App.runCommand(ctx.win.WriteOnCommands.COMMANDS.filter(function (c) { return c.id === 'insert.table'; })[0]);
  assert.deepEqual(types(ctx), ['h1', 'p', 'table', 'p', 'table', 'p'], 'with no caret, at the end');
});

test('a typed row of pipes becomes a table at Enter, the caret in its first empty row', async function () {
  var ctx = await open('# T\n\nWords.\n');
  var ed = editable(ctx, blocks(ctx)[1]);
  typeInto(ctx, ed, '| Name | Role |');
  assert.equal(press(ctx, 'Enter').defaultPrevented, true);
  assert.deepEqual(types(ctx), ['h1', 'table', 'p']);
  assert.equal(text(ctx), '| Name | Role |\n|---|---|\n|  |  |');
  assert.equal(at(ctx), '1,0');
  var p = editable(ctx, blocks(ctx)[2]);
  typeInto(ctx, p, 'a | b');
  press(ctx, 'Enter');
  assert.deepEqual(types(ctx), ['h1', 'table', 'p', 'p'], 'words with a pipe in them are words');
});

test('rows copied from a spreadsheet, and a Markdown table, are pasted as a table', async function () {
  var ctx = await open('# T\n\nBefore after.\n');
  var ed = editable(ctx, blocks(ctx)[1]);
  ed.focus();
  var r = ctx.doc.createRange();
  r.setStart(ed.firstChild, 7);
  r.collapse(true);
  ctx.win.getSelection().removeAllRanges();
  ctx.win.getSelection().addRange(r);
  paste(ctx, ed, 'Name\tRole\nAda\tEngineer\n');
  assert.deepEqual(types(ctx), ['h1', 'p', 'table', 'p']);
  assert.equal(blocks(ctx)[1].variants[0].trim(), 'Before');
  assert.equal(text(ctx), '| Name | Role |\n|---|---|\n| Ada | Engineer |');
  assert.equal(blocks(ctx)[3].variants[0], 'after.');
  var empty = ctx.Core.createBlock('p', ['']);
  blocks(ctx).push(empty);
  ctx.App.getState().docs[0] = ctx.App.getDoc();
  ctx.App.switchDraft(ctx.App.getDoc().id);
  var last = editable(ctx, blocks(ctx)[4]);
  caretAtEnd(ctx, last);
  paste(ctx, last, '| a | b |\n|---|---|\n| 1 | 2 |');
  assert.deepEqual(types(ctx), ['h1', 'p', 'table', 'p', 'table', 'p']);
  assert.equal(blocks(ctx)[4].variants[0], '| a | b |\n|---|---|\n| 1 | 2 |');
});

test('a paste into a cell is plain text on one line', async function () {
  var ctx = await open();
  var box = cell(ctx, 1, 0);
  caretAtEnd(ctx, box);
  assert.equal(paste(ctx, box, ' Lovelace\nof London').defaultPrevented, true);
  assert.equal(text(ctx).split('\n')[2], '| Ada Lovelace of London | **Engineer** | 1843 |');
  paste(ctx, box, '');
  ctx.win.getSelection().removeAllRanges();
  paste(ctx, box, 'nowhere to go');
  var bare = new ctx.win.Event('paste', { bubbles: true, cancelable: true });
  box.dispatchEvent(bare);
  assert.equal(text(ctx).split('\n')[2], '| Ada Lovelace of London | **Engineer** | 1843 |');
});

test('Ctrl+B and Ctrl+I put Markdown marks round the selected words of a cell; no other formatting is taken', async function () {
  var ctx = await open();
  var box = cell(ctx, 1, 0);
  box.focus();
  function ask(inputType) {
    var r = ctx.doc.createRange();
    r.selectNodeContents(box);
    ctx.win.getSelection().removeAllRanges();
    ctx.win.getSelection().addRange(r);
    var ev = new ctx.win.InputEvent('beforeinput', { bubbles: true, cancelable: true, inputType: inputType });
    box.dispatchEvent(ev);
    return ev;
  }
  assert.equal(ask('formatBold').defaultPrevented, true);
  assert.equal(text(ctx).split('\n')[2], '| **Ada** | **Engineer** | 1843 |');
  ask('formatItalic');
  assert.equal(text(ctx).split('\n')[2], '| ***Ada*** | **Engineer** | 1843 |');
  assert.equal(ask('formatUnderline').defaultPrevented, true);
  assert.equal(ask('insertText').defaultPrevented, false);
  ctx.win.getSelection().removeAllRanges();
  box.dispatchEvent(new ctx.win.InputEvent('beforeinput', { bubbles: true, cancelable: true, inputType: 'formatBold' }));
  assert.equal(text(ctx).split('\n')[2], '| ***Ada*** | **Engineer** | 1843 |', 'nothing selected, nothing marked');
  ctx.App.getState().blockMenuId = tableBlock(ctx).id;
  byId(ctx, 'blockMenu').querySelector('.js-blk-type[data-type="h1"]').click();
  assert.equal(tableBlock(ctx).type, 'table', 'a table is not made a heading');
});

test('a take of a whole table and a ghosted table work as for any block', async function () {
  var ctx = await open();
  var block = tableBlock(ctx);
  block.variants.push('| Name |\n|---|\n| Hedy |');
  ctx.App.cycleBlockAlt(block.id, 1);
  assert.equal(blockNode(ctx, block).querySelectorAll('.wo-cell').length, 2, 'the other take is drawn');
  assert.equal(cell(ctx, 1, 0).textContent, 'Hedy');
  var md = ctx.Core.serializeWorkingMarkdown(ctx.App.getDoc());
  assert.ok(md.indexOf(':::alt [2]\n' + TABLE + '\n---\n| Name |\n|---|\n| Hedy |\n:::') !== -1, md);
  ctx.App.toggleGhostBlock(block.id);
  assert.ok(blockNode(ctx, block).classList.contains('is-ghosted'));
  assert.equal(ctx.Core.serializeCleanMarkdown(ctx.App.getDoc()).indexOf('Hedy'), -1);
});

test('a take that is not a table is shown as one cell, so its words are never lost', async function () {
  var ctx = await open();
  var block = tableBlock(ctx);
  block.variants.push('Just words.');
  block.activeVariant = 1;
  ctx.App.refreshStatsAndLabIndicators();
  ctx.App.switchDraft(ctx.App.getDoc().id);
  assert.equal(blockNode(ctx, block).querySelectorAll('.wo-cell').length, 1);
  assert.equal(cell(ctx, 0, 0).textContent, 'Just words.');
});

test('what is done to paragraphs leaves a table whole: Backspace below it, Format typography, an equation', async function () {
  var ctx = await open();
  var below = editable(ctx, blocks(ctx)[3]);
  below.focus();
  var r = ctx.doc.createRange();
  r.selectNodeContents(below);
  r.collapse(true);
  ctx.win.getSelection().removeAllRanges();
  ctx.win.getSelection().addRange(r);
  press(ctx, 'Backspace');
  assert.deepEqual(types(ctx), ['h1', 'p', 'table', 'p']);
  byId(ctx, 'menuFormatTypography').click();
  assert.equal(text(ctx), TABLE);
  cell(ctx, 1, 0).focus();
  byId(ctx, 'insertMathBtn').click();
  assert.equal(text(ctx), TABLE);
  assert.deepEqual(types(ctx), ['h1', 'p', 'table', 'p', 'p'], 'the equation is in a paragraph of its own');
});

test('a cell whose table has gone does nothing', async function () {
  var ctx = await open();
  var box = cell(ctx, 1, 0);
  box.focus();
  blocks(ctx).splice(2, 1);
  box.textContent = 'late';
  box.dispatchEvent(new ctx.win.InputEvent('input', { bubbles: true }));
  assert.equal(press(ctx, 'Tab').defaultPrevented, false);
  box.dispatchEvent(new ctx.win.FocusEvent('blur'));
  assert.equal(box.innerHTML, '');
  assert.deepEqual(types(ctx), ['h1', 'p', 'p']);
});

test('a draft with a table is stored and opened again as it was', async function () {
  var ctx = await open();
  typeInto(ctx, cell(ctx, 1, 2), '1815');
  await appDom.settle(ctx);
  var stored = JSON.parse(ctx.win.localStorage.getItem(appDom.KEYS.docs));
  var kept = stored.docs.filter(function (d) { return d.title === 'Pioneers'; })[0];
  assert.equal(kept.blocks[2].type, 'table');
  assert.equal(kept.blocks[2].variants[0], TABLE.replace('1843', '1815'));
});
