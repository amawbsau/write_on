'use strict';

// Find and replace (slice 6 of docs/reviews/2026-12-11-ui-slices.md), in jsdom: Ctrl+F finds and
// Ctrl+H replaces, in a bar at the top of the page, with a match count, next and previous, match
// case, whole word, and options to include alternatives and ghosted text (off by default).
// Replace and Replace all go through the app's undo.
var test = require('node:test');
var assert = require('node:assert/strict');
var appDom = require('./helpers/app-dom.js');

var DRAFT = [
  '# Harbour',
  '',
  'The boats came {in late || >home} to the harbour.',
  '',
  ':::alt [2]',
  'A harbour wall, first take.',
  '---',
  'A sea wall, second take.',
  ':::',
  '',
  'The Harbour master waved {~~at the harbour~~} twice.',
  '',
  ':::ghost',
  'A ghosted harbour paragraph.',
  ':::',
  ''
].join('\n');

function open() {
  var ctx = appDom.open();
  var state = ctx.App.getState();
  state.docs.unshift(ctx.Core.parseWorkingMarkdown(DRAFT, { title: 'Harbour' }));
  ctx.App.switchDraft(state.docs[0].id);
  return ctx;
}

function press(ctx, target, k, mods) {
  var m = mods || {};
  var ev = new ctx.win.KeyboardEvent('keydown', {
    key: k, ctrlKey: Boolean(m.ctrl), metaKey: Boolean(m.meta), shiftKey: Boolean(m.shift), bubbles: true, cancelable: true
  });
  (target || ctx.doc).dispatchEvent(ev);
  return ev;
}

function type(ctx, id, value) {
  var input = ctx.doc.getElementById(id);
  input.value = value;
  input.dispatchEvent(new ctx.win.Event('input', { bubbles: true }));
}

function tick(ctx, id) {
  ctx.doc.getElementById(id).click();
}

function count(ctx) {
  return ctx.doc.getElementById('findCount').textContent;
}

function current(ctx) {
  var node = ctx.doc.querySelector('.wo-block.wo-find-current');
  return node ? node.getAttribute('data-block-id') : null;
}

function blockIds(ctx) {
  return ctx.App.getDoc().blocks.map(function (b) { return b.id; });
}

function working(ctx) {
  return ctx.Core.serializeWorkingMarkdown(ctx.App.getDoc());
}

test('Ctrl+F opens the bar at the top of the page, counts the matches that show, and Esc closes it', async function () {
  var ctx = open();
  assert.equal(appDom.shown(ctx, 'findBar'), false);
  var ev = press(ctx, null, 'f', { ctrl: true });
  assert.equal(ev.defaultPrevented, true, 'the browser does not take Ctrl+F');
  assert.equal(appDom.shown(ctx, 'findBar'), true, 'the bar opens');
  assert.equal(appDom.shown(ctx, 'findReplaceRow'), false, 'without the replace row');
  assert.equal(ctx.doc.activeElement.id, 'findInput', 'the query has the focus');
  ['findCase', 'findWord', 'findAlts', 'findGhosts'].forEach(function (id) {
    assert.equal(ctx.doc.getElementById(id).checked, false, id + ' is off by default');
  });

  type(ctx, 'findInput', 'harbour');
  assert.equal(count(ctx), '1 of 3', 'the heading, the line and the master; not other takes or ghosts');
  assert.equal(current(ctx), blockIds(ctx)[0], 'the first match is marked');

  press(ctx, ctx.doc.activeElement, 'Escape');
  assert.equal(appDom.shown(ctx, 'findBar'), false, 'Esc closes it');
  assert.equal(current(ctx), null, 'and clears the mark');
  await appDom.closeApp(ctx.dom);
});

test('Enter and the arrows go to the next and previous match, wrapping', async function () {
  var ctx = open();
  press(ctx, null, 'f', { ctrl: true });
  type(ctx, 'findInput', 'harbour');
  var ids = blockIds(ctx);
  press(ctx, ctx.doc.getElementById('findInput'), 'Enter');
  assert.equal(count(ctx), '2 of 3');
  assert.equal(current(ctx), ids[1]);
  tick(ctx, 'findNextBtn');
  assert.equal(count(ctx), '3 of 3');
  assert.equal(current(ctx), ids[3]);
  tick(ctx, 'findNextBtn');
  assert.equal(count(ctx), '1 of 3', 'Next from the last wraps to the first');
  press(ctx, ctx.doc.getElementById('findInput'), 'Enter', { shift: true });
  assert.equal(count(ctx), '3 of 3', 'Shift+Enter goes back');
  tick(ctx, 'findPrevBtn');
  assert.equal(count(ctx), '2 of 3');
  await appDom.closeApp(ctx.dom);
});

test('match case, whole word, alternatives and ghosted text change what is found', async function () {
  var ctx = open();
  press(ctx, null, 'f', { ctrl: true });
  type(ctx, 'findInput', 'Harbour');
  tick(ctx, 'findCase');
  assert.equal(count(ctx), '1 of 2', 'match case');
  tick(ctx, 'findCase');
  type(ctx, 'findInput', 'harb');
  assert.equal(count(ctx), '1 of 3');
  tick(ctx, 'findWord');
  assert.equal(count(ctx), 'No matches', 'whole word');
  tick(ctx, 'findWord');
  type(ctx, 'findInput', 'harbour');
  tick(ctx, 'findAlts');
  assert.equal(count(ctx), '1 of 4', 'the other paragraph take');
  tick(ctx, 'findNextBtn');
  tick(ctx, 'findNextBtn');
  assert.equal(count(ctx), '3 of 4 · in a take', 'the count says it is in a take');
  tick(ctx, 'findGhosts');
  assert.equal(count(ctx), '1 of 6', 'the ghosted words and the ghosted paragraph');
  type(ctx, 'findInput', '');
  assert.equal(count(ctx), '', 'nothing to count with no query');
  await appDom.closeApp(ctx.dom);
});

test('Ctrl+H shows the replace row; Replace changes one match, Replace all the rest, and undo brings them back', async function () {
  var ctx = open();
  var before = working(ctx);
  var ev = press(ctx, null, 'h', { ctrl: true });
  assert.equal(ev.defaultPrevented, true);
  assert.equal(appDom.shown(ctx, 'findReplaceRow'), true, 'the replace row shows');
  type(ctx, 'findInput', 'harbour');
  type(ctx, 'replaceInput', 'port');

  tick(ctx, 'replaceBtn');
  assert.match(working(ctx), /^# port$/m, 'the first match is replaced');
  assert.equal(count(ctx), '1 of 2', 'the next match is chosen');
  assert.match(ctx.doc.getElementById('editorContainer').textContent, /port/, 'the page shows it');

  tick(ctx, 'replaceAllBtn');
  var after = working(ctx);
  assert.equal(count(ctx), 'No matches');
  assert.match(after, /The boats came \{in late \|\| >home\} to the port\./);
  assert.match(after, /The port master waved \{~~at the harbour~~\} twice\./, 'ghosted words are left alone');
  assert.match(after, /A harbour wall, first take\./, 'so is the other take');
  assert.match(after, /A ghosted harbour paragraph\./);

  ctx.App.performUndo();
  assert.match(working(ctx), /^# port$/m, 'one undo takes back Replace all');
  assert.doesNotMatch(working(ctx), /port master/);
  ctx.App.performUndo();
  assert.equal(working(ctx), before, 'and the next takes back the first Replace');
  await appDom.closeApp(ctx.dom);
});

test('Replace all reaches alternatives and ghosted text only when they are included', async function () {
  var ctx = open();
  press(ctx, null, 'h', { ctrl: true });
  type(ctx, 'findInput', 'harbour');
  tick(ctx, 'findAlts');
  tick(ctx, 'findGhosts');
  type(ctx, 'replaceInput', 'quay');
  press(ctx, ctx.doc.getElementById('replaceInput'), 'Enter');
  assert.equal(count(ctx), '1 of 5', 'Enter in the replace box replaces one');
  tick(ctx, 'replaceAllBtn');
  assert.doesNotMatch(JSON.stringify(ctx.App.getDoc().blocks), /harbour/i, 'every take and every ghost');
  await appDom.closeApp(ctx.dom);
});

test('find starts from the selected words, and the Tools menu and the palette open it too', async function () {
  var ctx = open();
  var editable = ctx.doc.querySelector('.wo-editable[data-block-id="' + blockIds(ctx)[3] + '"]');
  var range = ctx.doc.createRange();
  range.selectNodeContents(editable.firstChild);
  range.setStart(editable.firstChild, 4);
  range.setEnd(editable.firstChild, 11);
  ctx.win.getSelection().removeAllRanges();
  ctx.win.getSelection().addRange(range);
  press(ctx, null, 'f', { ctrl: true });
  assert.equal(ctx.doc.getElementById('findInput').value, 'Harbour', 'the selection becomes the query');
  assert.equal(count(ctx), '3 of 3', 'starting at the selected words');
  tick(ctx, 'findCloseBtn');
  assert.equal(appDom.shown(ctx, 'findBar'), false);

  tick(ctx, 'menuReplace');
  assert.equal(appDom.shown(ctx, 'findReplaceRow'), true, 'Tools › Replace…');
  tick(ctx, 'findCloseBtn');
  tick(ctx, 'menuFind');
  assert.equal(appDom.shown(ctx, 'findBar'), true, 'Tools › Find…');
  assert.equal(appDom.shown(ctx, 'findReplaceRow'), false);
  var Commands = ctx.win.WriteOnCommands;
  assert.deepEqual(Commands.search(Commands.COMMANDS, 'replace')[0].items.map(function (c) { return c.id; })[0], 'edit.replace');
  await appDom.closeApp(ctx.dom);
});

// Slice 6b: the match itself is marked on the page, not only its paragraph.

function stubHighlights(win) {
  win.CSS = win.CSS || {};
  win.CSS.highlights = new win.Map();
  win.Highlight = function () { this.ranges = []; };
  win.Highlight.prototype.add = function (r) { this.ranges.push(r); };
  return win.CSS.highlights;
}

test('without the Highlight API, the current match is selected on the page', async function () {
  var ctx = open();
  press(ctx, null, 'f', { ctrl: true });
  type(ctx, 'findInput', 'home');
  var sel = ctx.win.getSelection();
  assert.equal(sel.toString(), 'home', 'the shown take of an alternative');
  assert.ok(sel.anchorNode.parentElement.closest('.wo-alt-label'));
  type(ctx, 'findInput', 'harbour');
  tick(ctx, 'findNextBtn');
  assert.equal(count(ctx), '2 of 3');
  assert.equal(sel.toString(), 'harbour');
  assert.equal(sel.anchorNode.parentElement.closest('.wo-block').getAttribute('data-block-id'), current(ctx));
  assert.equal(ctx.doc.activeElement.id, 'findInput', 'the query keeps the focus');
  await appDom.closeApp(ctx.dom);
});

test('with the Highlight API, the current match is highlighted and the others more quietly', async function () {
  var ctx = open();
  var highlights = stubHighlights(ctx.win);
  press(ctx, null, 'f', { ctrl: true });
  type(ctx, 'findInput', 'harbour');
  tick(ctx, 'findNextBtn');
  var cur = highlights.get('wo-find-current').ranges;
  assert.equal(cur.length, 1);
  assert.equal(cur[0].toString(), 'harbour');
  assert.equal(cur[0].startContainer.parentElement.closest('.wo-block').getAttribute('data-block-id'), current(ctx));
  assert.deepEqual(highlights.get('wo-find-match').ranges.map(String), ['Harbour', 'Harbour']);
  tick(ctx, 'findAlts');
  tick(ctx, 'findNextBtn');
  tick(ctx, 'findNextBtn');
  assert.equal(count(ctx), '3 of 4 · in a take');
  assert.equal(highlights.get('wo-find-current').ranges.length, 0, 'a match in another take keeps only the paragraph mark');
  assert.ok(current(ctx));
  tick(ctx, 'findCloseBtn');
  assert.equal(highlights.has('wo-find-current'), false, 'closing clears the highlights');
  assert.equal(highlights.has('wo-find-match'), false);
  await appDom.closeApp(ctx.dom);
});

function typeInPage(ctx, blockIndex, text) {
  var block = ctx.App.getDoc().blocks[blockIndex];
  var editable = ctx.doc.querySelector('.wo-editable[data-block-id="' + block.id + '"]');
  editable.textContent = text;
  editable.dispatchEvent(new ctx.win.InputEvent('input', { bubbles: true, inputType: 'insertText' }));
}

function wait(ms) {
  return new Promise(function (r) { setTimeout(r, ms); });
}

test('with the bar open, typing in the page redraws the count and highlights a moment later, without moving the page', async function () {
  var ctx = open();
  var highlights = stubHighlights(ctx.win);
  press(ctx, null, 'f', { ctrl: true });
  type(ctx, 'findInput', 'harbour');
  tick(ctx, 'findNextBtn');
  assert.equal(count(ctx), '2 of 3');
  var scrolls = 0;
  ctx.win.HTMLElement.prototype.scrollIntoView = function () { scrolls += 1; };

  typeInPage(ctx, 0, 'Harbour and harbour');
  assert.equal(count(ctx), '2 of 3', 'not on every key: it waits for a pause');
  await wait(400);
  assert.equal(count(ctx), '3 of 4', 'the new match is counted and the current one kept');
  var all = highlights.get('wo-find-current').ranges.concat(highlights.get('wo-find-match').ranges);
  assert.equal(all.length, 4, 'and highlighted');
  assert.equal(highlights.get('wo-find-current').ranges.length, 1);
  assert.equal(scrolls, 0, 'the page stays where the author is typing');

  typeInPage(ctx, 0, 'Quay');
  typeInPage(ctx, 1, 'The boats came in.');
  typeInPage(ctx, 3, 'The master waved.');
  await wait(400);
  assert.equal(count(ctx), 'No matches');
  assert.equal(highlights.has('wo-find-current'), false, 'no match, no highlight');

  tick(ctx, 'findCloseBtn');
  typeInPage(ctx, 0, 'Harbour');
  await wait(400);
  assert.equal(highlights.has('wo-find-match'), false, 'a closed bar redraws nothing');
  await appDom.closeApp(ctx.dom);
});

test('without the Highlight API, redrawing while typing leaves the caret where it is', async function () {
  var ctx = open();
  press(ctx, null, 'f', { ctrl: true });
  type(ctx, 'findInput', 'harbour');
  var block = ctx.App.getDoc().blocks[0];
  var editable = ctx.doc.querySelector('.wo-editable[data-block-id="' + block.id + '"]');
  typeInPage(ctx, 0, 'Harbour wall');
  var sel = ctx.win.getSelection();
  var caret = ctx.doc.createRange();
  caret.setStart(editable.firstChild, 3);
  sel.removeAllRanges();
  sel.addRange(caret);
  await wait(400);
  assert.equal(count(ctx), '1 of 3');
  assert.equal(sel.isCollapsed, true, 'the match is not selected over the caret');
  assert.equal(sel.anchorOffset, 3);
  await appDom.closeApp(ctx.dom);
});

test('slice M3: in nested bold and italic, and after escaped marks, the match selected is the word found', async function () {
  var ctx = open();
  var state = ctx.App.getState();
  state.docs.unshift(ctx.Core.parseWorkingMarkdown('# Rope\n\n**Mend and *tar* the nets** \\*twice\\* daily.', { title: 'Rope' }));
  ctx.App.switchDraft(state.docs[0].id);
  press(ctx, null, 'f', { ctrl: true });
  var sel = ctx.win.getSelection();
  type(ctx, 'findInput', 'nets');
  assert.equal(sel.toString(), 'nets');
  type(ctx, 'findInput', 'daily');
  assert.equal(sel.toString(), 'daily');
  type(ctx, 'findInput', 'tar');
  assert.equal(sel.toString(), 'tar');
  assert.ok(sel.anchorNode.parentElement.closest('em'), 'inside the italic word');
  await appDom.closeApp(ctx.dom);
});

test('Replace leaves words a take can\'t hold as they are, says so, and goes on (takes-marks)', function () {
  var ctx = open();
  press(ctx, null, 'h', { ctrl: true });
  type(ctx, 'findInput', 'home');
  type(ctx, 'replaceInput', 'ho}me');
  var steps = ctx.App.getState().undoStack.length;
  tick(ctx, 'replaceBtn');
  tick(ctx, 'replaceAllBtn');
  var state = ctx.App.getState();
  assert.equal(state.docs[0].blocks[1].variants[0], 'The boats came {in late || >home} to the harbour.');
  assert.equal(state.undoStack.length, steps, 'nothing changed, so no step');
  var said = ctx.doc.getElementById('toastContainer').textContent;
  assert.match(said, /“ho}me” can’t be a take/);
  assert.match(said, /Replaced 0 matches; 1 is in a take/);
  type(ctx, 'findInput', 'a');
  type(ctx, 'replaceInput', '||');
  tick(ctx, 'findAlts');
  tick(ctx, 'replaceAllBtn');
  assert.match(ctx.doc.getElementById('findCount').textContent, /of/, 'the ones left are still found');
  assert.match(state.docs[0].blocks[1].variants[0], /\{in late \|\| >home\}/);
});
