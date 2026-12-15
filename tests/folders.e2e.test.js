'use strict';

// Folders (writing help WH18, #91 item 1, ADR 0013), in jsdom: "+ Folder" adds an empty folder; a
// draft's row puts it in a folder; the Drafts list shows unfiled drafts at the top and each folder
// as a group that opens and closes; the search opens a folder with a match; deleting a folder moves
// its drafts to the top level (with Undo) and deletes none; a finished draft keeps its folder;
// "Back up all drafts" files each draft in its folder; the folder survives a Source round trip.
// Reloads in Chromium: tests/folders.journey.test.js.
var test = require('node:test');
var assert = require('node:assert/strict');
var appDom = require('./helpers/app-dom.js');

function open() {
  var dom = appDom.openApp({ beforeParse: appDom.stubBrowserServices });
  var win = dom.window;
  return { dom: dom, win: win, doc: win.document, App: win.WriteOnApp, Core: win.WriteOnCore };
}

function seed(ctx) {
  var state = ctx.App.getState();
  var current = state.activeDocId;
  var harbour = ctx.Core.parseWorkingMarkdown('# Harbour\n\nThe boats came in late tonight.', { title: 'Harbour' });
  var recipes = ctx.Core.parseWorkingMarkdown('# Recipes\n\nBread needs time.', { title: 'Recipes' });
  state.docs.push(harbour, recipes);
  ctx.App.switchDraft(current);
  ctx.doc.getElementById('draftsMenuBtn').click();
  return { harbour: harbour, recipes: recipes };
}

function $(ctx, sel) {
  return ctx.doc.querySelector(sel);
}

function addFolder(ctx, name) {
  $(ctx, '#newFolderBtn').click();
  assert.equal($(ctx, '#newFolderForm').classList.contains('wo-hidden'), false, 'the name field shows');
  $(ctx, '#newFolderInput').value = name;
  $(ctx, '#newFolderForm').dispatchEvent(new ctx.win.Event('submit', { cancelable: true }));
}

function pick(ctx, title, folder) {
  var select = $(ctx, '[aria-label="Folder for ' + title + '"]');
  select.value = folder;
  select.dispatchEvent(new ctx.win.Event('change'));
}

/** The list as it reads: loose titles, then "[Folder]" and its titles. */
function layout(ctx) {
  var out = [];
  Array.prototype.forEach.call($(ctx, '#draftsList').children, function (node) {
    if (node.classList.contains('wo-draft-row')) {
      out.push(node.querySelector('.wo-draft-select-title').textContent);
      return;
    }
    if (!node.classList.contains('wo-folder')) return;
    out.push('[' + node.querySelector('.wo-folder-toggle').textContent + ']');
    node.querySelectorAll('.wo-draft-select-title').forEach(function (t) { out.push('  ' + t.textContent); });
  });
  return out;
}

/** A setting, as plain JSON (arrays from the page's realm fail deepEqual against Node's). */
function setting(ctx, key) {
  return JSON.parse(JSON.stringify(ctx.App.getState().settings[key]));
}

function toggle(ctx, name) {
  return $(ctx, '.wo-folder[aria-label="Folder ' + name + '"] .wo-folder-toggle');
}

function toastButton(ctx, text) {
  return Array.prototype.slice.call(ctx.doc.querySelectorAll('#toastContainer .wo-toast button')).filter(function (b) {
    return b.textContent === text;
  })[0];
}

test('with no folders the list is as it was, and no row offers a folder', async function () {
  var ctx = open();
  seed(ctx);
  assert.equal(ctx.doc.querySelectorAll('.wo-folder').length, 0);
  assert.equal(ctx.doc.querySelectorAll('.wo-draft-folder').length, 0);
  assert.deepEqual(layout(ctx).slice(1), ['Harbour', 'Recipes']);
  await appDom.closeApp(ctx.dom);
});

test('"+ Folder" adds an empty folder below the unfiled drafts; a row puts a draft in it', async function () {
  var ctx = open();
  var d = seed(ctx);
  addFolder(ctx, '  Poems ');
  assert.equal($(ctx, '#newFolderForm').classList.contains('wo-hidden'), true, 'the field closes');
  assert.deepEqual(setting(ctx, 'draftFolders'), ['Poems'], 'the folder is a setting');
  assert.deepEqual(layout(ctx).slice(-1), ['[▾ Poems (0)]']);
  assert.ok($(ctx, '.wo-folder-empty'), 'an empty folder says so');
  pick(ctx, 'Harbour', 'Poems');
  assert.equal(d.harbour.meta.folder, 'Poems', 'stored as a path in the draft\'s meta');
  assert.deepEqual(layout(ctx).slice(-3), ['Recipes', '[▾ Poems (1)]', '  Harbour']);
  assert.equal($(ctx, '[aria-label="Folder for Harbour"]').value, 'Poems');
  pick(ctx, 'Harbour', '');
  assert.equal('folder' in d.harbour.meta, false, 'No folder takes it out');
  addFolder(ctx, '   ');
  assert.deepEqual(setting(ctx, 'draftFolders'), ['Poems'], 'a blank name adds nothing');
  $(ctx, '#newFolderCancelBtn').click();
  assert.equal($(ctx, '#newFolderForm').classList.contains('wo-hidden'), true);
  await appDom.closeApp(ctx.dom);
});

test('a folder closes and opens, remembered; the search opens one with a match', async function () {
  var ctx = open();
  seed(ctx);
  addFolder(ctx, 'Poems');
  addFolder(ctx, 'Kitchen');
  pick(ctx, 'Harbour', 'Poems');
  pick(ctx, 'Recipes', 'Kitchen');
  toggle(ctx, 'Poems').click();
  assert.equal(toggle(ctx, 'Poems').getAttribute('aria-expanded'), 'false');
  assert.deepEqual(layout(ctx).slice(-3), ['[▸ Poems (1)]', '[▾ Kitchen (1)]', '  Recipes']);
  assert.deepEqual(setting(ctx, 'draftFoldersClosed'), ['Poems']);
  var search = $(ctx, '#draftsSearchInput');
  search.value = 'boats';
  search.dispatchEvent(new ctx.win.Event('input'));
  assert.deepEqual(layout(ctx), ['[▾ Poems (1)]', '  Harbour'], 'only the folder with a match, open');
  search.value = '';
  search.dispatchEvent(new ctx.win.Event('input'));
  toggle(ctx, 'Poems').click();
  assert.deepEqual(setting(ctx, 'draftFoldersClosed'), []);
  assert.deepEqual(layout(ctx).slice(-4), ['[▾ Poems (1)]', '  Harbour', '[▾ Kitchen (1)]', '  Recipes']);
  await appDom.closeApp(ctx.dom);
});

test('deleting a folder moves its drafts to the top level, deletes none, and Undo puts it back', async function () {
  var ctx = open();
  var d = seed(ctx);
  var count = ctx.App.getState().docs.length;
  addFolder(ctx, 'Poems');
  pick(ctx, 'Harbour', 'Poems');
  $(ctx, '[aria-label="Delete folder Poems"]').click();
  assert.equal(ctx.App.getState().docs.length, count, 'no draft is deleted');
  assert.equal('folder' in d.harbour.meta, false);
  assert.deepEqual(setting(ctx, 'draftFolders'), []);
  assert.equal(ctx.doc.querySelectorAll('.wo-folder').length, 0);
  assert.deepEqual(layout(ctx).slice(1), ['Harbour', 'Recipes']);
  toastButton(ctx, 'Undo').click();
  assert.equal(d.harbour.meta.folder, 'Poems');
  assert.deepEqual(setting(ctx, 'draftFolders'), ['Poems']);
  assert.deepEqual(layout(ctx).slice(-2), ['[▾ Poems (1)]', '  Harbour']);
  await appDom.closeApp(ctx.dom);
});

test('a finished draft keeps its folder: Finished shows it grouped, Move back puts it back in the folder', async function () {
  var ctx = open();
  var d = seed(ctx);
  addFolder(ctx, 'Poems');
  addFolder(ctx, 'Empty');
  pick(ctx, 'Harbour', 'Poems');
  $(ctx, '[aria-label="Mark as finished: Harbour"]').click();
  $(ctx, '#draftsShelves [data-shelf="finished"]').click();
  assert.deepEqual(layout(ctx), ['[▾ Poems (1)]', '  Harbour'], 'empty folders show on Drafts only');
  $(ctx, '[aria-label="Move back to Library: Harbour"]').click();
  $(ctx, '#draftsShelves [data-shelf="drafts"]').click();
  assert.equal(d.harbour.meta.folder, 'Poems');
  assert.deepEqual(layout(ctx).slice(-3), ['[▾ Poems (1)]', '  Harbour', '[▾ Empty (0)]']);
  await appDom.closeApp(ctx.dom);
});

test('a draft from another device in a folder this one doesn\'t know shows that folder', async function () {
  var ctx = open();
  var d = seed(ctx);
  d.recipes.meta.folder = 'Kitchen';
  $(ctx, '#draftsSearchInput').dispatchEvent(new ctx.win.Event('input'));
  assert.deepEqual(layout(ctx).slice(-2), ['[▾ Kitchen (1)]', '  Recipes']);
  await appDom.closeApp(ctx.dom);
});

test('"Back up all drafts" puts each draft in its folder inside the zip', async function () {
  var ctx = open();
  seed(ctx);
  addFolder(ctx, 'Poems');
  pick(ctx, 'Harbour', 'Poems');
  $(ctx, '#backupDraftsBtn').click();
  await new Promise(function (r) { setTimeout(r, 0); });
  var bytes = ctx.App.getState().lastExport.data;
  var text = Buffer.from(bytes).toString('latin1');
  assert.ok(text.indexOf('Poems/harbour.md') !== -1, 'Harbour is in Poems/');
  assert.ok(text.indexOf('recipes.md') !== -1 && text.indexOf('Poems/recipes.md') === -1, 'Recipes is at the top');
  await appDom.closeApp(ctx.dom);
});

test('the folder survives a trip through Source', async function () {
  var ctx = open();
  var d = seed(ctx);
  addFolder(ctx, 'Poems');
  pick(ctx, 'Harbour', 'Poems');
  ctx.App.switchDraft(d.harbour.id);
  $(ctx, '#sourceToggleBtn').click();
  $(ctx, '#sourceToggleBtn').click();
  assert.equal(ctx.App.getDoc().meta.folder, 'Poems');
  await appDom.closeApp(ctx.dom);
});
