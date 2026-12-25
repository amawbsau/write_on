'use strict';

// A finished page is read-only until it is moved back to Drafts (OQ-09 B; ADR 0065, amended
// 25 December 2026; src/finish.js, src/finish-ui.js), in jsdom: typing, paste, cut, drop, the
// formatting shortcuts, takes, ghosting, the paragraph's menu, a table's Tab, a source card's
// "Add to essay", Replace, Time-Lapse, Source and Undo all leave a finished draft as it was, and
// say once why, with the way to change it; copy, Find and every export still work. The rules are
// tests/finish.test.js; focus, the clipboard and print are tests/december-q1.journey.test.js.
var test = require('node:test');
var assert = require('node:assert/strict');
var appDom = require('./helpers/app-dom.js');
var byId = appDom.byId;
var fakeServer = require('./helpers/fake-drafts-server.js').fakeServer;

var WALK = '# The slow walk\n\nMost mornings I walk to work the long way.\n\n| Way | Minutes |\n| --- | --- |\n| Long | 40 |\n\nThe short way is quick and loud.\n';
var NOTICE = 'This piece is finished. Move back to Drafts to change it.';

function settle(ms) {
  return new Promise(function (resolve) { setTimeout(resolve, ms || 20); });
}

/** The app on "The slow walk", finished unless `meta` says otherwise. */
function open(meta) {
  var copied = [];
  var downloads = [];
  var ctx = appDom.open({
    width: 1400,
    beforeParse: function (win) {
      win.HTMLAnchorElement.prototype.click = function () { downloads.push(this.download); };
      win.navigator.clipboard = { writeText: async function (text) { copied.push(text); } };
    }
  });
  var draft = ctx.Core.parseWorkingMarkdown(WALK, { title: 'The slow walk' });
  Object.assign(draft.meta, meta || { finished: true, finishedAt: Date.now() });
  ctx.App.getState().docs.unshift(draft);
  ctx.App.switchDraft(draft.id);
  ctx.id = draft.id;
  ctx.copied = copied;
  ctx.downloads = downloads;
  return ctx;
}

function draft(ctx) {
  return ctx.App.getState().docs.filter(function (d) { return d.id === ctx.id; })[0];
}

function words(ctx) {
  return ctx.Core.serializeWorkingMarkdown(draft(ctx));
}

function storedWords(ctx) {
  var docs = JSON.parse(ctx.win.localStorage.getItem(appDom.KEYS.docs)).docs;
  return ctx.Core.serializeWorkingMarkdown(docs.filter(function (d) { return d.id === ctx.id; })[0]);
}

function notices(ctx) {
  return Array.prototype.filter.call(byId(ctx, 'toastContainer').children, function (t) { return t.firstChild.textContent === NOTICE; });
}

function clearNotices(ctx) {
  notices(ctx).forEach(function (t) { t.remove(); });
}

function editable(ctx, index) {
  return ctx.doc.querySelectorAll('#editorContainer .wo-editable')[index];
}

function fire(ctx, node, type, init) {
  var ev = new ctx.win.Event(type, { bubbles: true, cancelable: true });
  Object.assign(ev, init || {});
  node.dispatchEvent(ev);
  return ev;
}

function key(ctx, node, name, init) {
  var ev = new ctx.win.KeyboardEvent('keydown', Object.assign({ key: name, bubbles: true, cancelable: true }, init || {}));
  node.dispatchEvent(ev);
  return ev;
}

function command(ctx, id) {
  ctx.App.runCommand(ctx.win.WriteOnCommands.COMMANDS.filter(function (c) { return c.id === id; })[0]);
}

test('a finished page says it is read-only to a screen reader, keeps its caret and shows no keyboard; moved back, it is a page to type in', function () {
  var ctx = open();
  var para = editable(ctx, 1);
  assert.equal(para.getAttribute('aria-readonly'), 'true');
  assert.equal(para.getAttribute('inputmode'), 'none', 'a phone raises no keyboard over a page that is for reading');
  assert.equal(para.getAttribute('contenteditable'), 'true', 'the caret stays: the keyboard reads and selects with it');
  assert.equal(byId(ctx, 'docTitleInput').readOnly, true);
  var cell = ctx.doc.querySelector('#editorContainer .wo-table-cell-text, #editorContainer td [contenteditable]');
  assert.equal(cell.getAttribute('aria-readonly'), 'true', 'a table cell too');
  ctx.App.moveDraftBack(ctx.id);
  para = editable(ctx, 1);
  assert.equal(para.hasAttribute('aria-readonly'), false);
  assert.equal(para.hasAttribute('inputmode'), false);
  assert.equal(byId(ctx, 'docTitleInput').readOnly, false);
});

test('typing, deleting, Enter, paste, cut and drop are refused in a finished page, and the reason is said once, with the way to change it', async function () {
  var ctx = open();
  var before = words(ctx);
  var para = editable(ctx, 1);
  var typed = key(ctx, para, 'x');
  assert.equal(typed.defaultPrevented, true);
  assert.equal(notices(ctx).length, 1, 'said');
  ['Enter', 'Backspace', 'Delete'].forEach(function (name) {
    assert.equal(key(ctx, para, name).defaultPrevented, true, name);
  });
  ['beforeinput', 'paste', 'cut', 'drop'].forEach(function (type) {
    assert.equal(fire(ctx, para, type, { inputType: 'insertText', data: 'x' }).defaultPrevented, true, type);
  });
  assert.equal(notices(ctx).length, 1, 'once, however many times it is tried while it shows');
  assert.equal(key(ctx, para, 'ArrowDown').defaultPrevented, false, 'the arrows still move the caret');
  assert.equal(key(ctx, para, 'c', { ctrlKey: true }).defaultPrevented, false, 'copy is the browser\'s');
  await settle(260);
  assert.equal(words(ctx), before);
  assert.equal(storedWords(ctx), before);

  var notice = notices(ctx)[0];
  var back = notice.querySelector('button');
  assert.equal(back.textContent, 'Move back to Drafts');
  back.click();
  assert.equal(ctx.DraftLists ? ctx.DraftLists.listOf(draft(ctx)) : (draft(ctx).meta.finished ? 'finished' : 'drafts'), 'drafts');
  assert.equal(key(ctx, editable(ctx, 1), 'x').defaultPrevented, false, 'on Drafts it is typed in again');
});

test('words that reach a finished page all the same (an input method the browser cannot refuse) are taken out again', async function () {
  var ctx = open();
  var before = words(ctx);
  var para = editable(ctx, 1);
  para.textContent = 'Most evenings I take the bus.';
  fire(ctx, para, 'input', { inputType: 'insertCompositionText' });
  assert.equal(editable(ctx, 1).textContent, 'Most mornings I walk to work the long way.');
  assert.equal(notices(ctx).length, 1);
  await settle(260);
  assert.equal(words(ctx), before);
  assert.equal(storedWords(ctx), before);
});

test('the title of a finished piece is not changed', async function () {
  var ctx = open();
  var title = byId(ctx, 'docTitleInput');
  title.value = 'Another title';
  fire(ctx, title, 'input');
  await settle(260);
  assert.equal(draft(ctx).title, 'The slow walk');
  assert.equal(title.value, 'The slow walk');
  assert.equal(notices(ctx).length, 1);
});

test('the commands that change the text do nothing to a finished draft and say why: formatting, takes, ghosting, sweeping, inserting, Replace, the paragraph\'s menu, Undo and Redo', async function () {
  var ctx = open();
  var before = words(ctx);
  editable(ctx, 1).focus();
  ctx.App.getState().activeBlockId = draft(ctx).blocks[1].id;
  ['format.bold', 'format.italic', 'format.quote', 'format.link', 'alt.inline', 'alt.paragraph', 'edit.ghost', 'edit.sweep',
    'insert.table', 'insert.equation', 'insert.image', 'insert.drawing', 'insert.citation', 'tools.typography', 'edit.replace',
    'block.menu', 'notes.side', 'notes.margin', 'edit.undo', 'edit.redo'].forEach(function (id) {
    clearNotices(ctx);
    command(ctx, id);
    assert.equal(notices(ctx).length, 1, id + ' says why');
    assert.equal(words(ctx), before, id);
  });
  assert.equal(appDom.shown(ctx, 'blockMenu'), false, 'no menu of changes opens');
  assert.equal(byId(ctx, 'findBar').classList.contains('wo-hidden'), true, 'Replace does not open');
  clearNotices(ctx);
  byId(ctx, 'insertTableBtn').click();
  assert.equal(notices(ctx).length, 1, 'a command\'s own control is refused as the command is');
  await settle(260);
  assert.equal(words(ctx), before);
  assert.equal(storedWords(ctx), before);
});

test('reading still works on a finished page: Find, copy, a file, Read aloud\'s command and the views are not refused', async function () {
  var ctx = open();
  command(ctx, 'edit.find');
  assert.equal(byId(ctx, 'findBar').classList.contains('wo-hidden'), false, 'Find opens');
  byId(ctx, 'finishedCopyBtn').click();
  await settle();
  assert.match(ctx.copied[0], /Most mornings I walk to work the long way\./);
  command(ctx, 'export.md');
  await settle();
  assert.equal(ctx.downloads.length, 1, 'a file is still saved');
  assert.equal(notices(ctx).length, 0);
  // Read aloud's Space is its pause, not a letter typed.
  ctx.App.getState().earState.active = true;
  key(ctx, editable(ctx, 1), ' ');
  assert.equal(notices(ctx).length, 0, 'it is left to the page\'s own key handler: nothing is refused');
  ctx.App.getState().earState.active = false;
});

test('a change the gate did not meet is put back at the save, whole, and said: nothing can write to a finished draft', async function () {
  var ctx = open();
  var before = words(ctx);
  // A path that asks nothing: the blocks changed and saved directly.
  draft(ctx).blocks[1].variants[0] = 'Changed behind the page.';
  await ctx.App.saveNow();
  assert.equal(words(ctx), before);
  assert.equal(storedWords(ctx), before);
  assert.equal(editable(ctx, 1).textContent, 'Most mornings I walk to work the long way.', 'the page shows it as it is kept');
  assert.equal(notices(ctx).length, 1);

  // A path that takes an undo step first, as every change of the app's own does: put back in the same turn.
  clearNotices(ctx);
  var undoSteps = ctx.App.getState().undoStack.length;
  ctx.App.toggleGhostBlock(draft(ctx).blocks[1].id);
  await settle();
  assert.equal(words(ctx), before);
  assert.equal(ctx.App.getState().undoStack.length, undoSteps, 'and no undo step is left for a change that was not made');
  assert.equal(notices(ctx).length, 1);
});

test('a change made behind the page and not yet saved does not get out by opening another draft', async function () {
  var ctx = open();
  var before = words(ctx);
  draft(ctx).blocks[1].variants[0] = 'Changed, then left.';
  ctx.App.createNewDraft();
  await ctx.App.saveNow();
  assert.equal(words(ctx), before);
  assert.equal(storedWords(ctx), before);
});

test('what is not the text can still change on a finished draft: where it went, its tags', async function () {
  var ctx = open();
  draft(ctx).meta.tags = ['walking'];
  await ctx.App.saveNow();
  assert.deepEqual(draft(ctx).meta.tags, ['walking']);
  assert.equal(notices(ctx).length, 0);
});

test('Source shows a finished draft and cannot change it; Time-Lapse does not restore over it', async function () {
  var ctx = open();
  var before = words(ctx);
  ctx.App.toggleSourceMode();
  var source = byId(ctx, 'sourceTextarea');
  assert.equal(source.readOnly, true);
  source.value = '# Rewritten\n\nIn Source.\n';
  ctx.App.toggleSourceMode();
  await settle();
  assert.equal(words(ctx), before);
  ctx.App.recordHistorySnapshot('A version');
  clearNotices(ctx);
  ctx.App.restoreTimelapseState();
  assert.equal(notices(ctx).length, 1);
  assert.equal(words(ctx), before);
});

test('a draft typed in and then finished keeps what was typed; Undo does not reach back into it; moved back, it is changed again', async function () {
  var ctx = open({});
  var id = draft(ctx).blocks[1].id;
  ctx.App.toggleGhostBlock(id);
  var ghosted = words(ctx);
  ctx.App.markDraftFinished(ctx.id);
  assert.equal(ctx.App.performUndo(), false, 'Undo is refused while it is finished');
  assert.equal(words(ctx), ghosted);
  assert.equal(notices(ctx).length, 1);
  ctx.App.moveDraftBack(ctx.id);
  assert.equal(ctx.App.performUndo(), true, 'and is the page\'s again on Drafts');
  assert.notEqual(words(ctx), ghosted);
  assert.equal(draft(ctx).meta.finished, undefined, 'Undo does not finish it again');
  assert.equal(draft(ctx).meta.finishedAt, undefined);
  ctx.App.markDraftFinished(ctx.id);
  assert.equal(ctx.App.performRedo(), false, 'nor does Redo reach into it');
  assert.equal(draft(ctx).meta.finished, true, 'and it stays finished');
});

test('a finished draft that arrives changed from another device is taken as it comes, and is read-only here still', async function () {
  var server = fakeServer({ id: 'u1', name: 'hazel' });
  var walk = { id: 'doc-walk', title: 'The slow walk', updatedAt: 2, overflow: [], meta: { finished: true, finishedAt: 5 },
    blocks: [{ id: 'b0', type: 'h1', variants: ['The slow walk'], activeVariant: 0 }, { id: 'b1', type: 'p', variants: ['Most mornings I walk.'], activeVariant: 0 }] };
  var ctx = appDom.open({ drafts: [walk], beforeParse: function (win) { win.fetch = server.fetch; } });
  ctx.id = 'doc-walk';
  try {
    await ctx.App.getState().accountReady;
    await ctx.App.syncNow();
    var kept = server.drafts[Object.keys(server.drafts)[0]];
    assert.equal(kept.meta.finished, true);
    // Another device, on a version from before finished pages were read-only, changes it.
    server.save({ id: kept.id, base: kept.head, title: kept.title, text: kept.text.replace('mornings', 'evenings'), meta: kept.meta });
    await ctx.App.syncNow();
    await settle(60);
    assert.match(words(ctx), /Most evenings I walk\./);
    assert.match(storedWords(ctx), /Most evenings I walk\./);
    assert.equal(notices(ctx).length, 0, 'nothing was refused');
    assert.equal(key(ctx, editable(ctx, 1), 'x').defaultPrevented, true, 'still read-only here');
    await ctx.App.syncNow();
    assert.match(server.drafts[kept.id].text, /Most evenings/, 'and this device does not send the old words back');
  } finally { await appDom.closeApp(ctx.dom); }
});
