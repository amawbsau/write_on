'use strict';

// The page for the keyboard and a screen reader (review of 23 December 2026, ED-05, ED-07, ED-08,
// ED-09; stream #259, P5; ADR 0062), in jsdom: the page is one Tab stop and its handles are named
// and out of the Tab order; Alt+Enter opens a paragraph's menu and Esc returns to the caret; the
// view switch is a radio group the arrows move; a heading block is a heading round its text box;
// a new take shows its word once and Esc leaves no take behind. The Tab order itself, focus and
// the accessibility tree are checked in Chromium (tests/december-p5.journey.test.js).
var test = require('node:test');
var assert = require('node:assert/strict');
var appDom = require('./helpers/app-dom.js');
var byId = appDom.byId;
var shown = appDom.shown;

var TEN = '# Ten\n\n' + [1, 2, 3, 4, 5, 6, 7, 8, 9].map(function (n) { return 'Paragraph number ' + n + ' is here.'; }).join('\n\n') + '\n';

function wait(ms) {
  return new Promise(function (resolve) { setTimeout(resolve, ms); });
}

async function open(md) {
  var ctx = appDom.open({ width: 1400 });
  await ctx.App.getState().recoveryReady;
  var piece = ctx.Core.parseWorkingMarkdown(md || TEN, { title: 'Ten' });
  ctx.App.getState().docs.unshift(piece);
  ctx.App.switchDraft(piece.id);
  await wait(20);
  return ctx;
}

function blocks(ctx) {
  return ctx.App.getDoc().blocks;
}

function text(ctx, i) {
  var b = blocks(ctx)[i];
  return b.variants[b.activeVariant];
}

function blockNodes(ctx) {
  return Array.from(ctx.doc.querySelectorAll('#editorContainer .wo-block'));
}

function editable(ctx, i) {
  return blockNodes(ctx)[i].querySelector('.wo-editable');
}

function handle(ctx, i) {
  return blockNodes(ctx)[i].querySelector('.wo-gutter-btn');
}

/** The page's Tab stops: what Tab can land on among its text boxes, cells and block controls. */
function pageStops(ctx) {
  return Array.from(ctx.doc.querySelectorAll('#editorContainer .wo-editable, #editorContainer .wo-cell, #editorContainer .wo-block-gutter button, #editorContainer .wo-spine-controls button'))
    .filter(function (n) { return n.tabIndex === 0; });
}

function press(ctx, target, key, mods) {
  var ev = new ctx.win.KeyboardEvent('keydown', Object.assign({ key: key, bubbles: true, cancelable: true }, mods));
  target.dispatchEvent(ev);
  return ev;
}

function caretIn(ctx, node, word) {
  node.focus();
  var walker = ctx.doc.createTreeWalker(node, ctx.win.NodeFilter.SHOW_TEXT);
  var t = walker.nextNode();
  while (t && t.nodeValue.indexOf(word) === -1) t = walker.nextNode();
  var range = ctx.doc.createRange();
  range.setStart(t, t.nodeValue.indexOf(word));
  range.setEnd(t, t.nodeValue.indexOf(word) + word.length);
  var sel = ctx.win.getSelection();
  sel.removeAllRanges();
  sel.addRange(range);
  ctx.doc.dispatchEvent(new ctx.win.Event('selectionchange'));
  return range;
}

function command(ctx, id) {
  return ctx.win.WriteOnCommands.COMMANDS.filter(function (c) { return c.id === id; })[0];
}

function rows(ctx) {
  return Array.from(ctx.doc.querySelectorAll('#altOptionsList .wo-alt-option-row'));
}

/* ED-07: one Tab stop ---------------------------------------------------------------------------- */

test('a ten-paragraph draft is one Tab stop: the first paragraph, then the one the caret was last in (ED-07)', async function () {
  var ctx = await open();
  assert.equal(blockNodes(ctx).length, 10);
  assert.deepEqual(pageStops(ctx), [editable(ctx, 0)], 'one stop, on the first block');
  blockNodes(ctx).forEach(function (node, i) {
    assert.equal(handle(ctx, i).tabIndex, -1, 'handle ' + (i + 1) + ' is out of the Tab order');
  });

  editable(ctx, 4).focus();
  assert.deepEqual(pageStops(ctx), [editable(ctx, 4)], 'the stop follows the caret');
  ctx.App.toggleGhostBlock(blocks(ctx)[7].id);
  assert.deepEqual(pageStops(ctx), [editable(ctx, 4)], 'and is kept when a paragraph is drawn again');
  byId(ctx, 'viewModeSwitch').querySelector('[data-mode="write"]').click();
  var from = ctx.App.getDoc().id;
  ctx.App.switchDraft(ctx.App.getState().docs[1].id);
  assert.equal(pageStops(ctx).length, 1, 'another draft has its one stop');
  ctx.App.switchDraft(from);
  assert.equal(pageStops(ctx).length, 1);
  await appDom.closeApp(ctx.dom);
});

test('each handle says which paragraph it acts on, and its takes when it has them (ED-07)', async function () {
  var ctx = await open('# Ten\n\nOne here.\n\nTwo here.\n');
  assert.equal(handle(ctx, 0).getAttribute('aria-label'), 'Actions for heading 1');
  assert.equal(handle(ctx, 2).getAttribute('aria-label'), 'Actions for paragraph 3');
  assert.equal(handle(ctx, 2).textContent, '⋮', 'what the pointer sees is as it was');

  blocks(ctx)[2].variants.push('Two, again.');
  ctx.App.cycleBlockAlt(blocks(ctx)[2].id, 1);
  assert.equal(handle(ctx, 2).getAttribute('aria-label'), 'Takes of paragraph 3: 2 of 2 showing');
  assert.equal(handle(ctx, 2).tabIndex, -1);
  await appDom.closeApp(ctx.dom);
});

test('a rule, a table and a code block: the stop is still one, and a table\'s cell takes it when the caret goes there', async function () {
  var ctx = await open('# Mixed\n\nWords.\n\n---\n\n| A | B |\n|---|---|\n| 1 | 2 |\n\nAfter.\n');
  assert.equal(pageStops(ctx).length, 1);
  assert.equal(blockNodes(ctx)[2].querySelector('.wo-gutter-btn').getAttribute('aria-label'), 'Actions for paragraph 3', 'a rule has a handle too');
  var cell = ctx.doc.querySelector('.wo-cell[data-r="1"][data-c="1"]');
  cell.focus();
  assert.deepEqual(pageStops(ctx), [cell]);
  var tab = press(ctx, cell, 'Tab', { shiftKey: true });
  assert.equal(tab.defaultPrevented, true, 'Shift+Tab in a table still steps back a cell');
  assert.equal(ctx.doc.activeElement.getAttribute('data-c'), '0');
  assert.equal(pageStops(ctx).length, 1);
  await appDom.closeApp(ctx.dom);
});

test('Tab in a list item still indents it (ED-07)', async function () {
  var ctx = await open('# List\n\n- one\n- two\n');
  var item = editable(ctx, 2);
  caretIn(ctx, item, 'two');
  var tab = press(ctx, item, 'Tab');
  assert.equal(tab.defaultPrevented, true);
  assert.equal(blockNodes(ctx)[2].getAttribute('data-indent'), '1');
  assert.equal(pageStops(ctx).length, 1);
  await appDom.closeApp(ctx.dom);
});

/* ED-07: the handle's menu from the paragraph ---------------------------------------------------- */

test('Alt+Enter opens the paragraph\'s menu on its first action; the arrows walk it; Esc returns to the caret (ED-07)', async function () {
  var ctx = await open();
  var range = caretIn(ctx, editable(ctx, 3), 'number');
  var ev = press(ctx, editable(ctx, 3), 'Enter', { altKey: true });
  assert.equal(ev.defaultPrevented, true);
  assert.equal(shown(ctx, 'blockMenu'), true);
  assert.equal(ctx.App.getState().blockMenuId, blocks(ctx)[3].id);
  assert.equal(ctx.doc.activeElement.id, 'blkAddAltBtn');

  press(ctx, ctx.doc.activeElement, 'ArrowDown');
  assert.equal(ctx.doc.activeElement.id, 'blkGhostToggleBtn', 'the takes actions a single take cannot use are stepped over');
  press(ctx, ctx.doc.activeElement, 'ArrowUp');
  assert.equal(ctx.doc.activeElement.id, 'blkAddAltBtn');
  press(ctx, ctx.doc.activeElement, 'End');
  var last = ctx.doc.activeElement;
  assert.ok(byId(ctx, 'blockMenu').contains(last) && last.id !== 'blkAddAltBtn');
  press(ctx, last, 'ArrowDown');
  assert.equal(ctx.doc.activeElement.id, 'blkAddAltBtn', 'Down from the last is the first');
  press(ctx, ctx.doc.activeElement, 'Home');
  assert.equal(ctx.doc.activeElement.id, 'blkAddAltBtn');
  assert.equal(press(ctx, ctx.doc.activeElement, 'a').defaultPrevented, false, 'other keys are left alone');

  var esc = press(ctx, ctx.doc.activeElement, 'Escape');
  assert.equal(esc.defaultPrevented, true);
  assert.equal(shown(ctx, 'blockMenu'), false);
  assert.equal(ctx.doc.activeElement, editable(ctx, 3), 'back in the paragraph');
  var sel = ctx.win.getSelection();
  assert.equal(sel.toString(), range.toString(), 'with the selection it had');
  await appDom.closeApp(ctx.dom);
});

test('an action chosen from the menu by key returns to the paragraph; Tab closes the menu the same way', async function () {
  var ctx = await open();
  caretIn(ctx, editable(ctx, 2), 'number');
  ctx.App.runCommand(command(ctx, 'block.menu'));
  byId(ctx, 'blkGhostToggleBtn').focus();
  byId(ctx, 'blkGhostToggleBtn').click();
  assert.equal(blocks(ctx)[2].ghosted, true);
  assert.equal(shown(ctx, 'blockMenu'), false);
  assert.equal(ctx.doc.activeElement, editable(ctx, 2), 'the focus is back in the paragraph that was ghosted');

  ctx.App.runCommand(command(ctx, 'block.menu'));
  assert.equal(byId(ctx, 'blkGhostToggleBtn').textContent, 'Restore paragraph');
  var tab = press(ctx, ctx.doc.activeElement, 'Tab');
  assert.equal(tab.defaultPrevented, true);
  assert.equal(shown(ctx, 'blockMenu'), false);
  assert.equal(ctx.doc.activeElement, editable(ctx, 2));

  // An action that takes the focus itself keeps it: + Paragraph take opens the takes.
  ctx.App.runCommand(command(ctx, 'block.menu'));
  byId(ctx, 'blkAddAltBtn').click();
  assert.equal(shown(ctx, 'altPopover'), true);
  press(ctx, ctx.doc.body, 'Escape');

  // Deleting the paragraph leaves nothing to return to.
  caretIn(ctx, editable(ctx, 2), 'number');
  ctx.App.runCommand(command(ctx, 'block.menu'));
  byId(ctx, 'blkDeleteBtn').click();
  assert.equal(blockNodes(ctx).length, 9);
  await appDom.closeApp(ctx.dom);
});

test('the key is in the registry: the palette lists it and Settings shows Alt+Enter; with no paragraph it does nothing', async function () {
  var ctx = await open();
  var cmd = command(ctx, 'block.menu');
  assert.equal(cmd.keys, 'Alt+Enter');
  assert.equal(ctx.win.WriteOnCommands.keyLabel(cmd.keys, false), 'Alt+Enter');
  assert.equal(ctx.win.WriteOnCommands.keyLabel(cmd.keys, true), '⌥↩\uFE0E');
  assert.ok(ctx.win.WriteOnCommands.inPalette(cmd));
  assert.ok(ctx.win.WriteOnCommands.shortcuts(ctx.win.WriteOnCommands.COMMANDS).some(function (s) { return s.id === 'block.menu'; }));

  ctx.App.getState().activeBlockId = null;
  ctx.App.runCommand(cmd);
  assert.equal(shown(ctx, 'blockMenu'), false);
  ctx.App.getState().activeBlockId = 'gone';
  ctx.App.runCommand(cmd);
  assert.equal(shown(ctx, 'blockMenu'), false);
  await appDom.closeApp(ctx.dom);
});

test('a handle pressed with the pointer opens the menu as before: the menu\'s keys are the page\'s, and the focus is not moved', async function () {
  var ctx = await open();
  handle(ctx, 2).click();
  assert.equal(shown(ctx, 'blockMenu'), true);
  assert.notEqual(ctx.doc.activeElement.id, 'blkAddAltBtn', 'a click does not move the focus into the menu');
  assert.equal(press(ctx, byId(ctx, 'blkAddAltBtn'), 'ArrowDown').defaultPrevented, false);
  byId(ctx, 'blkGhostToggleBtn').click();
  assert.equal(blocks(ctx)[2].ghosted, true);

  // Opened by key on one paragraph, then by the pointer on another: the pointer's ways again.
  caretIn(ctx, editable(ctx, 4), 'number');
  ctx.App.runCommand(command(ctx, 'block.menu'));
  handle(ctx, 6).click();
  assert.equal(ctx.App.getState().blockMenuId, blocks(ctx)[6].id);
  assert.equal(press(ctx, byId(ctx, 'blkAddAltBtn'), 'ArrowDown').defaultPrevented, false);
  await appDom.closeApp(ctx.dom);
});

test('with no caret to go back to, the focus goes to the end of the paragraph', async function () {
  var ctx = await open();
  editable(ctx, 2).focus();
  ctx.win.getSelection().removeAllRanges();
  ctx.App.runCommand(command(ctx, 'block.menu'));
  press(ctx, byId(ctx, 'blkAddAltBtn'), 'Escape');
  assert.equal(ctx.doc.activeElement, editable(ctx, 2));
  assert.equal(ctx.win.getSelection().rangeCount, 1, 'the caret is put in it');
  await appDom.closeApp(ctx.dom);
});

/* ED-08: the view switch ------------------------------------------------------------------------- */

function radios(ctx, id) {
  return Array.from(byId(ctx, id).querySelectorAll('[role="radio"]'));
}

function chosen(ctx, id) {
  return radios(ctx, id).filter(function (r) { return r.getAttribute('aria-checked') === 'true'; }).map(function (r) { return r.getAttribute('data-mode'); });
}

function tabStops(ctx, id) {
  return radios(ctx, id).filter(function (r) { return r.tabIndex === 0; }).map(function (r) { return r.getAttribute('data-mode'); });
}

test('the view switch is one Tab stop, on the chosen view; the arrows, Home and End move and choose (ED-08)', async function () {
  var ctx = await open();
  byId(ctx, 'viewModeSwitch').querySelector('[data-mode="review"]').click();
  assert.deepEqual(tabStops(ctx, 'viewModeSwitch'), ['review']);
  assert.deepEqual(tabStops(ctx, 'mobileViewModeSwitch'), ['review'], 'the More sheet\'s row is the same');

  var review = byId(ctx, 'viewModeSwitch').querySelector('[data-mode="review"]');
  review.focus();
  var right = press(ctx, review, 'ArrowRight');
  assert.equal(right.defaultPrevented, true);
  assert.deepEqual(chosen(ctx, 'viewModeSwitch'), ['write'], 'Right from the last wraps to the first');
  assert.equal(ctx.doc.activeElement.getAttribute('data-mode'), 'write');
  assert.deepEqual(tabStops(ctx, 'viewModeSwitch'), ['write']);
  assert.ok(ctx.doc.documentElement.classList.contains(ctx.win.WriteOnViewMode.rootClass('write')), 'the page follows');

  press(ctx, ctx.doc.activeElement, 'ArrowDown');
  assert.deepEqual(chosen(ctx, 'viewModeSwitch'), ['edits']);
  press(ctx, ctx.doc.activeElement, 'ArrowLeft');
  assert.deepEqual(chosen(ctx, 'viewModeSwitch'), ['write']);
  press(ctx, ctx.doc.activeElement, 'ArrowUp');
  assert.deepEqual(chosen(ctx, 'viewModeSwitch'), ['review']);
  press(ctx, ctx.doc.activeElement, 'Home');
  assert.deepEqual(chosen(ctx, 'viewModeSwitch'), ['write']);
  press(ctx, ctx.doc.activeElement, 'End');
  assert.deepEqual(chosen(ctx, 'viewModeSwitch'), ['review']);
  assert.equal(ctx.doc.activeElement.getAttribute('data-mode'), 'review');
  await appDom.closeApp(ctx.dom);
});

test('Board beside the switch is its own stop and no radio; a held modifier and other keys are left alone (ED-08)', async function () {
  var ctx = await open();
  var board = byId(ctx, 'viewBoardBtn');
  assert.equal(board.getAttribute('role'), null);
  assert.equal(board.tabIndex, 0);
  var before = chosen(ctx, 'viewModeSwitch');
  assert.equal(press(ctx, board, 'ArrowLeft').defaultPrevented, false);
  var on = byId(ctx, 'viewModeSwitch').querySelector('[aria-checked="true"]');
  assert.equal(press(ctx, on, 'ArrowRight', { ctrlKey: true }).defaultPrevented, false);
  assert.equal(press(ctx, on, 'x').defaultPrevented, false);
  assert.deepEqual(chosen(ctx, 'viewModeSwitch'), before);
  await appDom.closeApp(ctx.dom);
});

/* ED-09: headings -------------------------------------------------------------------------------- */

test('a heading block is a heading of its level round its text box; a paragraph is not (ED-09)', async function () {
  var ctx = await open('# Title\n\nWords.\n\n## A section\n\n### A smaller one\n\nMore words.\n');
  var levels = blockNodes(ctx).map(function (node) {
    var heading = node.querySelector('[role="heading"]');
    return heading ? heading.getAttribute('aria-level') + ':' + heading.textContent : '';
  });
  assert.deepEqual(levels, ['1:Title', '', '2:A section', '3:A smaller one', '']);
  var box = editable(ctx, 2);
  assert.equal(box.parentNode.getAttribute('role'), 'heading');
  assert.equal(box.getAttribute('role'), 'textbox', 'the text box is still a text box');
  assert.equal(box.getAttribute('contenteditable'), 'true');

  ctx.App.toggleGhostBlock(blocks(ctx)[2].id);
  assert.equal(blockNodes(ctx)[2].querySelectorAll('[role="heading"]').length, 1, 'drawn again, it is wrapped once');
  await appDom.closeApp(ctx.dom);
});

test('typing in a heading, and a take on a word of it, work as in a paragraph (ED-09)', async function () {
  var ctx = await open('# Title\n\n## A section here\n\nWords.\n');
  var box = editable(ctx, 1);
  box.focus();
  box.textContent = 'A longer section here';
  box.dispatchEvent(new ctx.win.Event('input', { bubbles: true }));
  assert.equal(text(ctx, 1), 'A longer section here');
  caretIn(ctx, editable(ctx, 1), 'longer');
  ctx.App.runCommand({ run: 'inlineAlt' });
  assert.equal(text(ctx, 1), 'A {longer || longer} section here');
  assert.equal(shown(ctx, 'altPopover'), true);
  assert.equal(blockNodes(ctx)[1].querySelector('[role="heading"] .wo-alt') !== null, true);
  await appDom.closeApp(ctx.dom);
});

test('a paragraph made a heading from its menu becomes one, and back', async function () {
  var ctx = await open();
  caretIn(ctx, editable(ctx, 2), 'number');
  ctx.App.runCommand(command(ctx, 'block.menu'));
  byId(ctx, 'blockMenu').querySelector('.js-blk-type[data-type="h2"]').click();
  assert.equal(blockNodes(ctx)[2].querySelector('[role="heading"]').getAttribute('aria-level'), '2');
  assert.equal(handle(ctx, 2).getAttribute('aria-label'), 'Actions for heading 3');
  ctx.App.runCommand(command(ctx, 'block.menu'));
  byId(ctx, 'blockMenu').querySelector('.js-blk-type[data-type="p"]').click();
  assert.equal(blockNodes(ctx)[2].querySelector('[role="heading"]'), null);
  await appDom.closeApp(ctx.dom);
});

/* ED-05: a new take ------------------------------------------------------------------------------ */

test('a new take shows the word once, with the box for another take focused beneath it (ED-05)', async function () {
  var ctx = await open('# Notes\n\nA nice morning came.\n');
  caretIn(ctx, editable(ctx, 1), 'nice');
  ctx.App.runCommand({ run: 'inlineAlt' });
  assert.equal(text(ctx, 1), 'A {nice || nice} morning came.', 'what is stored is as it was');
  assert.equal(rows(ctx).length, 1, 'one row, not two the same');
  assert.equal(rows(ctx)[0].querySelector('.wo-alt-option-input').value, 'nice');
  assert.equal(rows(ctx)[0].querySelector('.wo-alt-prov').textContent, 'you · showing');
  assert.equal(ctx.doc.activeElement.id, 'altNewInput');

  byId(ctx, 'altNewInput').value = 'fine';
  byId(ctx, 'altAddForm').dispatchEvent(new ctx.win.Event('submit', { cancelable: true }));
  assert.match(text(ctx, 1), /^A \{nice \|\| >?fine\} morning came\.$/);
  assert.equal(rows(ctx).length, 2, 'the first take typed takes the kept place');
  press(ctx, ctx.doc.activeElement, 'Escape');
  assert.match(text(ctx, 1), /^A \{nice \|\| >?fine\} morning came\.$/, 'a take with a second option stays');
  await appDom.closeApp(ctx.dom);
});

test('Esc on a take that never got a second option leaves no take behind (ED-05, FW-11)', async function () {
  var ctx = await open('# Notes\n\nA nice morning came.\n');
  caretIn(ctx, editable(ctx, 1), 'nice');
  ctx.App.runCommand({ run: 'inlineAlt' });
  press(ctx, byId(ctx, 'altNewInput'), 'Escape');
  assert.equal(shown(ctx, 'altPopover'), false);
  assert.equal(text(ctx, 1), 'A nice morning came.');
  assert.equal(ctx.doc.querySelector('#editorContainer .wo-alt'), null);

  // Esc with no takes open changes nothing.
  press(ctx, ctx.doc.body, 'Escape');
  assert.equal(text(ctx, 1), 'A nice morning came.');
  await appDom.closeApp(ctx.dom);

  // A take already in the draft with one word twice is the same thing: opened and left, it goes.
  var kept = await open('# Notes\n\nA {nice || >nice} morning came.\n');
  kept.doc.querySelector('#editorContainer .wo-alt').click();
  assert.equal(rows(kept).length, 1);
  assert.equal(rows(kept)[0].querySelector('.wo-alt-prov').textContent, 'you · showing');
  press(kept, kept.doc.body, 'Escape');
  assert.equal(text(kept, 1), 'A nice morning came.');
  await appDom.closeApp(kept.dom);
});

var LONG = 'There is a heron that stands on the same post by the weir every single morning of the week and watches the brown water go past it without ever once moving at all.';

function labButton(ctx, label) {
  ctx.App.toggleLabDrawer(true);
  return Array.from(ctx.doc.querySelectorAll('#labFindingsList .wo-finding-card button')).filter(function (b) { return b.textContent === label; })[0];
}

// F2 (stream #259) built the rest of FW-11: the copy is a row of its own with the caret in it
// (tests/december-f2.e2e.test.js); Esc on it, unchanged, still leaves the sentence as it was.
test('the Lab\'s "Try a shorter take" opens the copy with the caret in it, and Esc leaves the sentence as it was (FW-11)', async function () {
  var ctx = await open('# Heron\n\n' + LONG + '\n');
  labButton(ctx, 'Try a shorter take').click();
  assert.equal(shown(ctx, 'altPopover'), true);
  assert.equal(rows(ctx).length, 2);
  assert.equal(ctx.doc.activeElement, rows(ctx)[1].querySelector('.wo-alt-option-input'));
  assert.notEqual(text(ctx, 1), LONG, 'the take is in the draft while the list is open');
  assert.equal(ctx.Core.computeDocumentStats(ctx.App.getDoc()).alternativeCount, 1);
  press(ctx, ctx.doc.activeElement, 'Escape');
  assert.equal(text(ctx, 1), LONG);
  assert.equal(ctx.Core.computeDocumentStats(ctx.App.getDoc()).alternativeCount, 0);
  await appDom.closeApp(ctx.dom);
});

test('a paragraph\'s untouched copy goes with Esc too; a copy that was changed stays (FW-11)', async function () {
  var bold = LONG.replace('heron', '**heron**');
  var ctx = await open('# Heron\n\n' + bold + '\n');
  labButton(ctx, 'Try a shorter take').click();
  assert.equal(blocks(ctx)[1].variants.length, 2, 'the paragraph\'s copy is made');
  press(ctx, ctx.doc.activeElement, 'Escape');
  assert.equal(blocks(ctx)[1].variants.length, 1);
  assert.equal(text(ctx, 1), bold);

  labButton(ctx, 'Try a shorter take').click();
  blocks(ctx)[1].variants[1] = 'A heron stands by the weir.';
  press(ctx, ctx.doc.body, 'Escape');
  assert.equal(blocks(ctx)[1].variants.length, 2);
  await appDom.closeApp(ctx.dom);
});
