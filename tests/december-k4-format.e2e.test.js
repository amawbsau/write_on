'use strict';

// Stream #259 slice K4, fq-40: three formatting gaps left by format-words (#390), in jsdom. In a
// table's cell a format given again goes off; bold, italic and strikethrough work on paragraphs
// chosen by dragging over them; and in Source a format across several paragraphs is put on each
// paragraph's own words, so no marks are left showing. No word is changed by any of them: each test
// holds the words against the words before.
var test = require('node:test');
var assert = require('node:assert/strict');
var appDom = require('./helpers/app-dom.js');

var TABLE = '| Name | Role | Start |\n|---|:--:|--:|\n| Ada Lovelace | **Engineer** | 1843 |\n| Grace | Admiral | 1952 |';
var PIECE = '# Pioneers\n\nTwo of them were first.\n\n' + TABLE + '\n\nAnd more are to come.\n\nA third line stands here.\n';

async function open(md) {
  var ctx = appDom.open();
  await ctx.App.getState().recoveryReady;
  var piece = ctx.Core.parseWorkingMarkdown(md || PIECE, { title: 'Pioneers' });
  ctx.App.getState().docs.unshift(piece);
  ctx.App.switchDraft(piece.id);
  await new Promise(function (resolve) { setTimeout(resolve, 20); });
  return ctx;
}

function blocks(ctx) { return ctx.App.getDoc().blocks; }
function stored(ctx) { return Array.from(blocks(ctx), function (b) { return b.variants[b.activeVariant]; }); }
/** The words alone: no star, tilde or table rule, so a format can be told from a change of words. */
function letters(ctx) { return stored(ctx).join('\n').replace(/[*~]/g, ''); }
function tableText(ctx) { return stored(ctx).filter(function (md) { return md.charAt(0) === '|'; })[0]; }
function row(ctx, n) { return tableText(ctx).split('\n')[n]; }
function cell(ctx, r, c) { return ctx.doc.querySelector('#editorContainer .wo-cell[data-r="' + r + '"][data-c="' + c + '"]'); }

function selectIn(ctx, box, from, to) {
  var node = box.firstChild;
  var r = ctx.doc.createRange();
  r.setStart(node, from);
  r.setEnd(node, to);
  var sel = ctx.win.getSelection();
  sel.removeAllRanges();
  sel.addRange(r);
}

function ask(ctx, box, inputType) {
  var ev = new ctx.win.InputEvent('beforeinput', { bubbles: true, cancelable: true, inputType: inputType });
  box.dispatchEvent(ev);
  return ev;
}

function chosen(ctx) { return String(ctx.win.getSelection()); }

// A cell -----------------------------------------------------------------------------------------

test('in a table\'s cell bold and italic go on and, given again, off; the same words stay chosen (fq-40)', async function () {
  var ctx = await open();
  var before = letters(ctx);
  var box = cell(ctx, 1, 0);
  box.focus();
  selectIn(ctx, box, 4, 12);
  assert.equal(chosen(ctx), 'Lovelace');
  assert.equal(ask(ctx, box, 'formatBold').defaultPrevented, true);
  assert.equal(row(ctx, 2), '| Ada **Lovelace** | **Engineer** | 1843 |');
  assert.equal(chosen(ctx), 'Lovelace', 'the words are still chosen, so the key again acts on them');
  ask(ctx, box, 'formatBold');
  assert.equal(row(ctx, 2), '| Ada Lovelace | **Engineer** | 1843 |', 'bold again: off');
  assert.equal(chosen(ctx), 'Lovelace');
  ask(ctx, box, 'formatItalic');
  assert.equal(row(ctx, 2), '| Ada *Lovelace* | **Engineer** | 1843 |');
  ask(ctx, box, 'formatBold');
  assert.equal(row(ctx, 2), '| Ada ***Lovelace*** | **Engineer** | 1843 |');
  ask(ctx, box, 'formatItalic');
  assert.equal(row(ctx, 2), '| Ada **Lovelace** | **Engineer** | 1843 |', 'italic off, bold stays');
  ask(ctx, box, 'formatBold');
  assert.equal(row(ctx, 2), '| Ada Lovelace | **Engineer** | 1843 |');
  assert.equal(letters(ctx), before, 'no word changed');
  await appDom.closeApp(ctx.dom);
});

test('a cell written bold already: its words chosen with or without their marks, bold goes off (fq-40)', async function () {
  var ctx = await open();
  var before = letters(ctx);
  var box = cell(ctx, 1, 1);
  box.focus();
  assert.equal(box.textContent, '**Engineer**', 'the cell with the caret shows its Markdown');
  selectIn(ctx, box, 2, 10);
  ask(ctx, box, 'formatBold');
  assert.equal(row(ctx, 2), '| Ada Lovelace | Engineer | 1843 |');
  assert.equal(chosen(ctx), 'Engineer');
  ask(ctx, box, 'formatBold');
  selectIn(ctx, box, 0, box.textContent.length);
  assert.equal(chosen(ctx), '**Engineer**');
  ask(ctx, box, 'formatBold');
  assert.equal(row(ctx, 2), '| Ada Lovelace | Engineer | 1843 |');
  // No words chosen, or a selection that is not this cell's: nothing is marked.
  ctx.win.getSelection().removeAllRanges();
  ask(ctx, box, 'formatBold');
  selectIn(ctx, cell(ctx, 2, 0), 0, 5);
  ask(ctx, box, 'formatBold');
  assert.equal(row(ctx, 2), '| Ada Lovelace | Engineer | 1843 |');
  assert.equal(row(ctx, 3), '| Grace | Admiral | 1952 |');
  assert.equal(letters(ctx), before);
  await appDom.closeApp(ctx.dom);
});

// Source ------------------------------------------------------------------------------------------

test('in Source, bold over several paragraphs goes on each one\'s words and comes off again; the page shows no stray mark (fq-40)', async function () {
  var ctx = await open('# Pioneers\n\nTwo of them were first.\n\nAnd more are to come.\n\n- one\n- two\n');
  var before = letters(ctx);
  ctx.App.toggleSourceMode();
  var field = ctx.doc.getElementById('sourceTextarea');
  var from = field.value.indexOf('# Pioneers');
  var to = field.value.indexOf('- two') + 5;
  field.focus();
  field.setSelectionRange(from, to);
  ctx.doc.getElementById('selBoldBtn').click();
  assert.equal(field.value.slice(from, field.selectionEnd), '# **Pioneers**\n\n**Two of them were first.**\n\n**And more are to come.**\n\n- **one**\n\n- **two**');
  assert.equal(field.selectionStart, from, 'the same lines are still chosen');
  ctx.App.toggleSourceMode();
  assert.deepEqual(stored(ctx), ['**Pioneers**', '**Two of them were first.**', '**And more are to come.**', '**one**', '**two**']);
  assert.equal(ctx.doc.getElementById('editorContainer').textContent.indexOf('*'), -1, 'no mark shows on the page');
  assert.equal(ctx.doc.querySelectorAll('#editorContainer .wo-editable strong').length, 5);
  assert.equal(letters(ctx), before, 'no word changed');

  ctx.App.toggleSourceMode();
  field.focus();
  field.setSelectionRange(field.value.indexOf('# **Pioneers'), field.value.indexOf('- **two**') + 9);
  ctx.doc.getElementById('selBoldBtn').click();
  ctx.App.toggleSourceMode();
  assert.deepEqual(stored(ctx), ['Pioneers', 'Two of them were first.', 'And more are to come.', 'one', 'two'], 'given again: off them all');
  await appDom.closeApp(ctx.dom);
});

// Several paragraphs ------------------------------------------------------------------------------

test('strikethrough goes on each of several paragraphs, and given again off them all; code and tables are left alone, one Undo step each (typing-fixes-3)', async function () {
  var ctx = await open('# Pioneers\n\nTwo of **them** were.\n\n' + TABLE + '\n\n```\nx = 1\n```\n\n~~Struck~~ and not.\n\nThe last.');
  var before = stored(ctx);
  var all = blocks(ctx);
  var button = ctx.doc.getElementById('selStrikeBtn');
  ctx.App.setMultiBlockSelection(all[0].id, all[4].id);
  button.click();
  assert.deepEqual(stored(ctx), ['~~Pioneers~~', '~~Two of **them** were.~~', before[2], before[3], '~~Struck and not.~~', 'The last.']);
  assert.equal(ctx.doc.querySelectorAll('.wo-block.is-multi-selected').length, 5, 'still chosen');
  button.click();
  assert.deepEqual(stored(ctx), ['Pioneers', 'Two of **them** were.', before[2], before[3], 'Struck and not.', 'The last.']);
  ctx.App.performUndo();
  ctx.App.performUndo();
  assert.deepEqual(stored(ctx), before, 'two presses, two steps');
  await appDom.closeApp(ctx.dom);
});
