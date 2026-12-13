'use strict';

// Tufte side notes (writing help, item 14, issue #22), in jsdom. A command and the right-click
// menu add a side note or a margin note at the caret or around the selection, and open its editor;
// clicking a note opens it again. The page shows each note as one piece beside its words; typing
// keeps it; the clean text, the Lab and the counts leave it out. The exports that know notes keep
// them: Markdown in Pandoc's syntax, Word as footnotes, HTML in the margin, and the two Tufte LaTeX
// targets beside today's article, each behind the check before export.
var test = require('node:test');
var assert = require('node:assert/strict');
var appDom = require('./helpers/app-dom.js');

function open() {
  var dom = appDom.openApp({
    beforeParse: function (win) {
      appDom.stubBrowserServices(win);
      Object.defineProperty(win, 'innerWidth', { value: 1400, configurable: true });
    }
  });
  var win = dom.window;
  return { dom: dom, win: win, doc: win.document, App: win.WriteOnApp, Core: win.WriteOnCore };
}

function openDraft(ctx, markdown) {
  var draft = ctx.Core.parseWorkingMarkdown(markdown, { title: 'Margins' });
  ctx.App.getState().docs.unshift(draft);
  ctx.App.switchDraft(draft.id);
  return draft;
}

function editables(ctx) {
  return ctx.doc.querySelectorAll('.wo-block .wo-editable');
}

function textNodeWith(ctx, editable, words) {
  var walker = ctx.doc.createTreeWalker(editable, ctx.win.NodeFilter.SHOW_TEXT);
  var node = walker.nextNode();
  while (node && node.nodeValue.indexOf(words) === -1) node = walker.nextNode();
  return node;
}

function select(ctx, editable, words, collapseAfter) {
  var node = textNodeWith(ctx, editable, words);
  var at = node.nodeValue.indexOf(words);
  var range = ctx.doc.createRange();
  range.setStart(node, collapseAfter ? at + words.length : at);
  range.setEnd(node, at + words.length);
  var sel = ctx.win.getSelection();
  sel.removeAllRanges();
  sel.addRange(range);
  ctx.doc.dispatchEvent(new ctx.win.Event('selectionchange'));
}

function command(ctx, id) {
  ctx.App.runCommand(ctx.win.WriteOnCommands.COMMANDS.filter(function (c) { return c.id === id; })[0]);
}

function shown(ctx, id) {
  return !ctx.doc.getElementById(id).classList.contains('wo-hidden');
}

function settle() {
  return new Promise(function (r) { setTimeout(r, 20); });
}

test('a side note at the caret: the command adds it, its editor opens, and the page shows it beside its words', function () {
  var ctx = open();
  var draft = openDraft(ctx, '# Margins\n\nThe margin held the notes.\n');
  var editable = editables(ctx)[1];
  ctx.App.getState().activeBlockId = draft.blocks[1].id;
  select(ctx, editable, 'held', true);
  command(ctx, 'notes.side');

  assert.ok(shown(ctx, 'notePopover'), 'the note editor opens');
  assert.equal(ctx.doc.getElementById('noteInput').value, '');
  assert.equal(ctx.doc.getElementById('noteMarginCheck').checked, false);
  ctx.doc.getElementById('noteInput').value = 'A side note.';
  ctx.doc.getElementById('noteApplyBtn').click();

  assert.equal(draft.blocks[1].variants[0], 'The margin held^[A side note.] the notes.');
  assert.ok(!shown(ctx, 'notePopover'));
  var note = editables(ctx)[1].querySelector('.wo-note.wo-note-side');
  assert.equal(note.getAttribute('contenteditable'), 'false');
  assert.equal(note.querySelector('.wo-note-body').textContent, 'A side note.');
  assert.equal(ctx.Core.resolveCleanBlocks(draft)[1].text, 'The margin held the notes.', 'the clean text and the Lab leave it out');
  assert.equal(ctx.App.getStats().activeWords, 6);
});

test('a margin note around the selection, from the right-click menu', function () {
  var ctx = open();
  var draft = openDraft(ctx, '# Margins\n\nThe margin held the notes.\n');
  var editable = editables(ctx)[1];
  select(ctx, editable, 'the notes');
  editable.dispatchEvent(new ctx.win.MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: 200, clientY: 200 }));
  assert.ok(shown(ctx, 'contextMenu'));
  ctx.doc.getElementById('ctxMarginNoteBtn').click();

  assert.equal(draft.blocks[1].variants[0], 'The margin held[the notes]{.marginnote}.');
  assert.ok(shown(ctx, 'notePopover'));
  assert.equal(ctx.doc.getElementById('noteInput').value, 'the notes');
  assert.equal(ctx.doc.getElementById('noteMarginCheck').checked, true);
  assert.ok(editables(ctx)[1].querySelector('.wo-note.wo-note-margin'));
});

test('the right-click menu adds a side note at the caret, between words', function () {
  var ctx = open();
  var draft = openDraft(ctx, '# Margins\n\nThe margin held the notes.\n');
  var editable = editables(ctx)[1];
  select(ctx, editable, 'held ', true);
  editable.dispatchEvent(new ctx.win.MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: 0, clientY: 0 }));
  ctx.doc.getElementById('ctxSideNoteBtn').click();
  assert.equal(draft.blocks[1].variants[0], 'The margin held^[] the notes.');
  ctx.doc.getElementById('noteCloseBtn').click();
  assert.ok(!shown(ctx, 'notePopover'));
  assert.equal(draft.blocks[1].variants[0], 'The margin held^[] the notes.', 'closing leaves the empty note for the check before export');
});

test('clicking a note opens its editor; it can become a margin note, be undone, or be removed', function () {
  var ctx = open();
  var draft = openDraft(ctx, '# Margins\n\nWords^[first] and^[second] [ok]{.marginnote}.\n');
  editables(ctx)[1].querySelectorAll('.wo-note')[1].querySelector('.wo-note-body').click();
  assert.ok(shown(ctx, 'notePopover'));
  assert.equal(ctx.doc.getElementById('noteInput').value, 'second');
  ctx.doc.getElementById('noteMarginCheck').checked = true;
  ctx.doc.getElementById('noteInput').value = 'second, [now] in\nthe margin';
  ctx.doc.getElementById('noteApplyBtn').click();
  assert.equal(draft.blocks[1].variants[0], 'Words^[first] and[second, [now] in the margin]{.marginnote} [ok]{.marginnote}.');

  command(ctx, 'edit.undo');
  assert.equal(ctx.App.getDoc().blocks[1].variants[0], 'Words^[first] and^[second] [ok]{.marginnote}.');

  editables(ctx)[1].querySelectorAll('.wo-note')[0].click();
  ctx.doc.getElementById('noteDeleteBtn').click();
  assert.equal(ctx.App.getDoc().blocks[1].variants[0], 'Words and^[second] [ok]{.marginnote}.');
});

test('typing in the page keeps notes, new thoughts and full-width blocks: an older file reads and writes as before', function () {
  var ctx = open();
  var file = [
    '# Field notes', '', 'The plan is {quick || >fast} and {~~very~~} *cheap*.', '', ':::ghost', 'Gone.', ':::', '',
    '- one', '', '> A quotation [with brackets].', '', '---', '', 'A [link](https://example.com) and $x^2$.', ''
  ].join('\n');
  var noted = [
    '# Margins', '', '[In the beginning]{.newthought} the margin held^[A *side* note.] the notes[m]{.marginnote}.', '',
    '::: {.fullwidth}', 'A wide paragraph.', ':::', ''
  ].join('\n');
  [file, noted].forEach(function (md) {
    var draft = openDraft(ctx, md);
    Array.prototype.forEach.call(editables(ctx), function (ed) { ed.dispatchEvent(new ctx.win.Event('input', { bubbles: true })); });
    assert.equal(ctx.Core.serializeWorkingMarkdown(draft), md);
  });
  var blocks = ctx.doc.querySelectorAll('.wo-block');
  assert.ok(blocks[2].classList.contains('is-fullwidth'), 'a full-width block is marked on the page');
  assert.equal(ctx.doc.querySelector('.wo-newthought').textContent, 'In the beginning');
});

test('the full-width command turns a block wide and back', function () {
  var ctx = open();
  var draft = openDraft(ctx, '# Margins\n\nA paragraph.\n');
  ctx.App.getState().activeBlockId = draft.blocks[1].id;
  command(ctx, 'notes.fullwidth');
  assert.equal(draft.blocks[1].fullwidth, true);
  assert.ok(ctx.doc.querySelectorAll('.wo-block')[1].classList.contains('is-fullwidth'));
  assert.match(ctx.Core.serializeWorkingMarkdown(draft), /::: \{\.fullwidth\}\nA paragraph\.\n:::/);
  command(ctx, 'notes.fullwidth');
  assert.equal(draft.blocks[1].fullwidth, undefined);
});

var NOTED = '# Margins\n\n[Once]{.newthought} words^[A side note.] and more[A margin note.]{.marginnote}.\n';

test('the Tufte book and handout and HTML exports sit beside the article, each from the File menu', async function () {
  var ctx = open();
  openDraft(ctx, NOTED);
  ctx.doc.getElementById('menuExportTufteBook').click();
  await settle();
  var tex = ctx.App.getLastExport();
  assert.equal(tex.kind, 'tex-tufte-book');
  assert.equal(tex.filename, 'margins.tex');
  assert.match(tex.data, /\\documentclass\{tufte-book\}/);
  assert.match(tex.data, /\\newthought\{Once\} words\\sidenote\{A side note\.\} and more\\marginnote\{A margin note\.\}\./);

  ctx.doc.getElementById('menuExportTufteHandout').click();
  await settle();
  assert.match(ctx.App.getLastExport().data, /\\documentclass\{tufte-handout\}/);

  ctx.doc.getElementById('menuExportHtml').click();
  await settle();
  var html = ctx.App.getLastExport();
  assert.equal(html.kind, 'html');
  assert.equal(html.filename, 'margins.html');
  assert.match(html.data, /<span class="sidenote">A side note\.<\/span>/);
  assert.match(html.data, /<span class="marginnote">A margin note\.<\/span>/);

  ctx.doc.getElementById('menuExportLatex').click();
  await settle();
  assert.match(ctx.App.getLastExport().data, /\\documentclass\[11pt\]\{article\}/, 'the article is still there');
  assert.match(ctx.App.getLastExport().data, /words\\footnote\{A side note\.\}/);

  ctx.doc.getElementById('menuExportCleanMd').click();
  await settle();
  assert.equal(ctx.App.getLastExport().data, '# Margins\n\n[Once]{.newthought} words^[A side note.] and more[A margin note.]{.marginnote}.\n');

  ctx.doc.getElementById('menuExportDocx').click();
  await settle();
  var docx = Buffer.from(ctx.App.getLastExport().data).toString('latin1');
  assert.match(docx, /word\/footnotes\.xml/);
  assert.match(docx, /<w:footnoteReference w:id="2"\/>/);
});

test('the new exports go through the check before export, which lists an empty note', async function () {
  var ctx = open();
  openDraft(ctx, '# Margins\n\nWords^[] and {a || >b}.\n');
  var kinds = [];
  for (var id of ['menuExportTufteBook', 'menuExportTufteHandout', 'menuExportHtml']) {
    ctx.doc.getElementById(id).click();
    assert.ok(shown(ctx, 'preflightModal'), id + ' asks first');
    var lines = Array.prototype.map.call(ctx.doc.querySelectorAll('#preflightList .wo-preflight-text'), function (n) { return n.textContent; });
    assert.ok(lines.indexOf('¶ 2: an empty note') !== -1, lines.join(' | '));
    ctx.doc.getElementById('preflightGoBtn').click();
    await settle();
    kinds.push(ctx.App.getLastExport().kind);
  }
  assert.deepEqual(kinds, ['tex-tufte-book', 'tex-tufte-handout', 'html']);
});

test('the palette lists the note commands and the new exports', function () {
  var ctx = open();
  var labels = ctx.win.WriteOnCommands.COMMANDS.map(function (c) { return c.label; });
  ['Add a side note', 'Add a margin note', 'Full width on or off (Tufte layout)', 'Export HTML (.html)',
    'Export LaTeX, Tufte book (.tex)', 'Export LaTeX, Tufte handout (.tex)'].forEach(function (l) {
    assert.ok(labels.indexOf(l) !== -1, l);
  });
});
