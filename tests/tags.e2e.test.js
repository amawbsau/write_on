'use strict';

// Tags (writing help WH19, #91 item 1, ADR 0015), in jsdom: a draft's row and the draft itself take
// tags, suggesting the tags already used; the Drafts list's chips filter it with the search box (two
// chips mean drafts with both); deleting a tag (from its chip\'s context menu, DR2b) takes it off every draft, deletes none, and Undo puts
// it back; a finished draft keeps its tags; a .md export starts with `tags: [a, b]` and opening it
// reads them back; "Back up all drafts" carries them; they survive a Source round trip.
// Reloads in Chromium: tests/tags.journey.test.js.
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

function tagsOf(doc) {
  return JSON.parse(JSON.stringify(doc.meta.tags || []));
}

/** Types into a tag field and presses Enter (the field's form submits). */
function typeTag(ctx, label, text) {
  var input = $(ctx, '[aria-label="' + label + '"]');
  assert.ok(input, label + ' is there');
  input.value = text;
  input.form.dispatchEvent(new ctx.win.Event('submit', { cancelable: true }));
}

function tagRow(ctx, title, text) {
  if (!$(ctx, '[aria-label="Add a tag to ' + title + '"]')) $(ctx, '[aria-label="Tags for ' + title + '"]').click();
  typeTag(ctx, 'Add a tag to ' + title, text);
}

function titles(ctx) {
  return Array.prototype.map.call(ctx.doc.querySelectorAll('#draftsList .wo-draft-select-title'), function (t) { return t.textContent; });
}

function chip(ctx, name) {
  return $(ctx, '#draftTagChips [aria-label="Filter by tag ' + name + '"]');
}

function chipNames(ctx) {
  return Array.prototype.map.call(ctx.doc.querySelectorAll('#draftTagChips .wo-tag-filter'), function (b) { return b.textContent; });
}

function toastButton(ctx, text) {
  return Array.prototype.slice.call(ctx.doc.querySelectorAll('#toastContainer .wo-toast button')).filter(function (b) {
    return b.textContent === text;
  })[0];
}

test('with no tags the list has no chips and the page no tag bar', async function () {
  var ctx = open();
  seed(ctx);
  assert.equal($(ctx, '#draftTagChips').classList.contains('wo-hidden'), true);
  assert.equal($(ctx, '#draftTags').classList.contains('wo-hidden'), true);
  assert.equal(ctx.doc.querySelectorAll('.wo-draft-tags').length, 0);
  await appDom.closeApp(ctx.dom);
});

test('a row takes tags (several at once), shows them, and suggests the tags already used', async function () {
  var ctx = open();
  var d = seed(ctx);
  tagRow(ctx, 'Harbour', '#sea, Poetry');
  assert.deepEqual(tagsOf(d.harbour), ['sea', 'Poetry'], 'stored in the draft\'s meta');
  assert.equal($(ctx, '[aria-label="Add a tag to Harbour"]'), ctx.doc.activeElement, 'the field stays open for more');
  assert.equal($(ctx, '[aria-label="Add a tag to Harbour"]').getAttribute('list'), 'tagSuggestions');
  assert.deepEqual(chipNames(ctx), ['Poetry (1)', 'sea (1)']);
  $(ctx, '[aria-label="Tags for Harbour"]').click();
  assert.equal($(ctx, '[aria-label="Add a tag to Harbour"]'), null, 'the field closes');
  assert.equal($(ctx, '.wo-draft-tags').textContent, '#sea #Poetry');
  tagRow(ctx, 'Recipes', 'poetry');
  assert.deepEqual(tagsOf(d.recipes), ['Poetry'], 'a used tag keeps its spelling');
  var options = Array.prototype.map.call(ctx.doc.querySelectorAll('#tagSuggestions option'), function (o) { return o.value; });
  assert.deepEqual(options, ['sea'], 'suggests the tags used, less the draft\'s own');
  $(ctx, '[aria-label="Remove tag Poetry from Recipes"]').click();
  assert.deepEqual(tagsOf(d.recipes), []);
  await appDom.closeApp(ctx.dom);
});

test('chips filter the list with the search box; two chips mean drafts with both', async function () {
  var ctx = open();
  seed(ctx);
  tagRow(ctx, 'Harbour', 'sea, poetry');
  tagRow(ctx, 'Recipes', 'poetry');
  chip(ctx, 'poetry').click();
  assert.equal(chip(ctx, 'poetry').getAttribute('aria-pressed'), 'true');
  assert.deepEqual(titles(ctx), ['Harbour', 'Recipes']);
  chip(ctx, 'sea').click();
  assert.deepEqual(titles(ctx), ['Harbour']);
  var search = $(ctx, '#draftsSearchInput');
  search.value = 'bread';
  search.dispatchEvent(new ctx.win.Event('input'));
  assert.deepEqual(titles(ctx), [], 'the search and the chips together');
  assert.equal($(ctx, '#draftsList').textContent, 'No drafts match.');
  search.value = '';
  search.dispatchEvent(new ctx.win.Event('input'));
  chip(ctx, 'sea').click();
  chip(ctx, 'poetry').click();
  assert.equal(titles(ctx).length, 3, 'no chip chosen: every draft');
  await appDom.closeApp(ctx.dom);
});

test('a chip opens the folder holding a match', async function () {
  var ctx = open();
  var d = seed(ctx);
  ctx.App.getState().settings.draftFoldersClosed = ['Poems'];
  d.harbour.meta.folder = 'Poems';
  tagRow(ctx, 'Recipes', 'sea');
  d.harbour.meta.tags = ['sea'];
  chip(ctx, 'sea').click();
  assert.deepEqual(titles(ctx), ['Recipes', 'Harbour']);
  await appDom.closeApp(ctx.dom);
});

test('deleting a tag (from its chip\'s context menu, DR2b) takes it off every draft, deletes none, and Undo puts it back', async function () {
  var ctx = open();
  var d = seed(ctx);
  var count = ctx.App.getState().docs.length;
  tagRow(ctx, 'Harbour', 'sea, poetry');
  tagRow(ctx, 'Recipes', 'poetry');
  chip(ctx, 'poetry').click();
  chip(ctx, 'poetry').dispatchEvent(new ctx.win.MouseEvent('contextmenu', { bubbles: true, cancelable: true }));
  Array.prototype.filter.call(ctx.doc.querySelectorAll('.wo-popup-menu .wo-menu-item'), function (b) {
    return b.textContent === 'Delete tag poetry';
  })[0].click();
  assert.equal(ctx.App.getState().docs.length, count, 'no draft is deleted');
  assert.deepEqual(tagsOf(d.harbour), ['sea']);
  assert.deepEqual(tagsOf(d.recipes), []);
  assert.deepEqual(chipNames(ctx), ['sea (1)']);
  assert.equal(titles(ctx).length, 3, 'a deleted chip no longer filters');
  toastButton(ctx, 'Undo').click();
  assert.deepEqual(tagsOf(d.harbour), ['sea', 'poetry']);
  assert.deepEqual(tagsOf(d.recipes), ['poetry']);
  await appDom.closeApp(ctx.dom);
});

test('the draft itself takes tags: the palette opens its tag bar, which stays while it has tags', async function () {
  var ctx = open();
  seed(ctx);
  var cmd = ctx.win.WriteOnCommands.COMMANDS.filter(function (c) { return c.id === 'drafts.tags'; })[0];
  ctx.App.runCommand(cmd);
  var title = ctx.win.WriteOnDraftShelf.title(ctx.App.getDoc().title);
  assert.equal($(ctx, '#draftTags').classList.contains('wo-hidden'), false);
  assert.equal(ctx.doc.activeElement, $(ctx, '#draftTags input'));
  typeTag(ctx, 'Add a tag to ' + title, 'notes');
  assert.deepEqual(tagsOf(ctx.App.getDoc()), ['notes']);
  assert.equal($(ctx, '#draftTags .wo-tag-chip').textContent.indexOf('#notes'), 0, 'the editor stays open while tags are added');
  assert.equal(ctx.doc.activeElement, $(ctx, '#draftTags input'), 'its field keeps the focus');
  assert.ok(chip(ctx, 'notes'), 'the Drafts list has its chip');
  $(ctx, '[aria-label="Remove tag notes from ' + title + '"]').click();
  assert.deepEqual(tagsOf(ctx.App.getDoc()), []);
  ctx.App.switchDraft(ctx.App.getState().docs[1].id);
  assert.equal($(ctx, '#draftTags').classList.contains('wo-hidden'), true, 'another draft with no tags shows no bar');
  await appDom.closeApp(ctx.dom);
});

test('a finished draft keeps its tags', async function () {
  var ctx = open();
  var d = seed(ctx);
  tagRow(ctx, 'Harbour', 'sea');
  $(ctx, '[aria-label="Mark as finished: Harbour"]').click();
  assert.deepEqual(tagsOf(d.harbour), ['sea']);
  $(ctx, '#draftsShelves [data-shelf="finished"]').click();
  chip(ctx, 'sea').click();
  assert.deepEqual(titles(ctx), ['Harbour']);
  await appDom.closeApp(ctx.dom);
});

test('a .md export starts with its tags as front matter, and opening it reads them back', async function () {
  var ctx = open();
  var d = seed(ctx);
  tagRow(ctx, 'Harbour', 'sea, short story');
  ctx.App.switchDraft(d.harbour.id);
  var md = await ctx.App.exportCleanMarkdown();
  assert.equal(md.indexOf('---\ntags: [sea, short story]\n---\n\n# Harbour'), 0);
  var input = ctx.doc.getElementById('browserFileInput');
  var file = new ctx.win.File([md], 'harbour.md', { type: 'text/markdown' });
  Object.defineProperty(input, 'files', { value: [file], configurable: true });
  input.dispatchEvent(new ctx.win.Event('change', { bubbles: true }));
  await new Promise(function (r) { setTimeout(r, 50); });
  var opened = ctx.App.getDoc();
  assert.notEqual(opened.id, d.harbour.id);
  assert.deepEqual(tagsOf(opened), ['sea', 'short story']);
  assert.equal(opened.title, 'Harbour');
  assert.equal(await ctx.App.exportCleanMarkdown(), md, 'open, then export: the same file');
  await appDom.closeApp(ctx.dom);
});

test('"Back up all drafts" carries each draft\'s tags as front matter', async function () {
  var ctx = open();
  seed(ctx);
  tagRow(ctx, 'Harbour', 'sea');
  $(ctx, '#backupDraftsBtn').click();
  await new Promise(function (r) { setTimeout(r, 0); });
  var text = Buffer.from(ctx.App.getState().lastExport.data).toString('utf8');
  assert.ok(text.indexOf('---\ntags: [sea]\n---\n\n# Harbour') !== -1);
  await appDom.closeApp(ctx.dom);
});

test('tags survive a trip through Source', async function () {
  var ctx = open();
  var d = seed(ctx);
  tagRow(ctx, 'Harbour', 'sea');
  ctx.App.switchDraft(d.harbour.id);
  $(ctx, '#sourceToggleBtn').click();
  $(ctx, '#sourceToggleBtn').click();
  assert.deepEqual(tagsOf(ctx.App.getDoc()), ['sea']);
  await appDom.closeApp(ctx.dom);
});

function pageLine(ctx) {
  return $(ctx, '#draftTags .wo-page-tags-line');
}

function key(ctx, target, name) {
  target.dispatchEvent(new ctx.win.KeyboardEvent('keydown', { key: name, bubbles: true, cancelable: true }));
}

/** The page's own draft, tagged twice from its row. */
function tagCurrent(ctx) {
  var doc = ctx.App.getDoc();
  doc.meta.tags = ['council', 'roads'];
  ctx.App.switchDraft(doc.id);
  return doc;
}

test('DR9: a tagged draft shows its tags as one quiet line, a button that opens the editor', async function () {
  var ctx = open();
  seed(ctx);
  var doc = tagCurrent(ctx);
  var line = pageLine(ctx);
  assert.ok(line, 'the line is there');
  assert.equal(line.tagName, 'BUTTON');
  assert.equal(line.textContent, '#council #roads');
  assert.equal(line.getAttribute('aria-label'), 'Tags: council, roads. Edit');
  assert.equal($(ctx, '#draftTags').querySelectorAll('input, .wo-tag-act').length, 0, 'no field and no × until asked for');
  line.click();
  var field = $(ctx, '#draftTags .wo-tag-input');
  assert.ok(field, 'a click opens today\'s editor in place');
  assert.equal(ctx.doc.activeElement, field, 'with the focus in its field');
  assert.equal(ctx.doc.querySelectorAll('#draftTags .wo-tag-act').length, 2, 'each tag with its ×');
  assert.equal(pageLine(ctx), null, 'the line gives way to the editor');
  key(ctx, field, 'Escape');
  assert.ok(pageLine(ctx), 'Esc closes it back to the line');
  assert.equal(ctx.doc.activeElement, pageLine(ctx), 'and the focus goes back to the line');
  assert.deepEqual(tagsOf(doc), ['council', 'roads'], 'nothing about the tags changes');
  await appDom.closeApp(ctx.dom);
});

test('DR9: Enter on an empty field, or a press outside, closes the editor; Enter with a tag adds it', async function () {
  var ctx = open();
  seed(ctx);
  var doc = tagCurrent(ctx);
  var title = ctx.win.WriteOnDraftShelf.title(doc.title);
  pageLine(ctx).click();
  typeTag(ctx, 'Add a tag to ' + title, 'parking');
  assert.deepEqual(tagsOf(doc), ['council', 'roads', 'parking']);
  assert.ok($(ctx, '#draftTags .wo-tag-input'), 'adding a tag keeps the editor open');
  typeTag(ctx, 'Add a tag to ' + title, '   ');
  assert.equal(pageLine(ctx).textContent, '#council #roads #parking', 'Enter on an empty field closes it');
  pageLine(ctx).click();
  var inside = $(ctx, '#draftTags .wo-tag-chip');
  inside.dispatchEvent(new ctx.win.Event('pointerdown', { bubbles: true }));
  assert.ok($(ctx, '#draftTags .wo-tag-input'), 'a press inside the editor keeps it open');
  $(ctx, '#editorContainer').dispatchEvent(new ctx.win.Event('pointerdown', { bubbles: true }));
  assert.ok(pageLine(ctx), 'a press outside closes it back to the line');
  await appDom.closeApp(ctx.dom);
});

test('DR9: the palette\'s "Tags for this draft" opens the editor on a tagged draft too; a draft with no tags shows no line', async function () {
  var ctx = open();
  seed(ctx);
  tagCurrent(ctx);
  var cmd = ctx.win.WriteOnCommands.COMMANDS.filter(function (c) { return c.id === 'drafts.tags'; })[0];
  ctx.App.runCommand(cmd);
  assert.equal(ctx.doc.activeElement, $(ctx, '#draftTags .wo-tag-input'));
  ctx.App.switchDraft(ctx.App.getState().docs[1].id);
  assert.equal($(ctx, '#draftTags').classList.contains('wo-hidden'), true, 'an untagged draft shows nothing');
  assert.equal(pageLine(ctx), null);
  await appDom.closeApp(ctx.dom);
});
