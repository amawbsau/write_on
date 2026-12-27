'use strict';

// The Drafts list (design review DR2, issue #21; findings 3, 8 and 9), in jsdom: a row's title has
// a line to itself, with its words, edited time, marks and tags on the line under it; the tag chips
// show only the tags of the drafts on the list shown; Drafts, Finished and Recently deleted are one
// switch under the search, and "Back up all drafts" stays at the foot. Layout in Chromium:
// tests/drafts-list.journey.test.js.
var test = require('node:test');
var assert = require('node:assert/strict');
var appDom = require('./helpers/app-dom.js');

function seed(ctx) {
  var state = ctx.App.getState();
  var current = state.activeDocId;
  var harbour = ctx.Core.parseWorkingMarkdown('# Harbour\n\nThe boats came {in late || >home} tonight.', { title: 'Harbour' });
  var recipes = ctx.Core.parseWorkingMarkdown('# Recipes\n\nBread needs time.', { title: 'Recipes' });
  harbour.meta.tags = ['sea'];
  recipes.meta.tags = ['food'];
  state.docs.push(harbour, recipes);
  ctx.App.switchDraft(current);
  ctx.doc.getElementById('draftsMenuBtn').click();
  return { harbour: harbour, recipes: recipes };
}

function $(ctx, sel) {
  return ctx.doc.querySelector(sel);
}

function rowFor(ctx, title) {
  return Array.prototype.filter.call(ctx.doc.querySelectorAll('#draftsList .wo-draft-row'), function (r) {
    return r.querySelector('.wo-draft-select-title').textContent === title;
  })[0];
}

function chipNames(ctx) {
  return Array.prototype.map.call(ctx.doc.querySelectorAll('#draftTagChips .wo-tag-filter'), function (b) { return b.textContent; });
}

function chipItem(ctx, name) {
  return $(ctx, '#draftTagChips [aria-label="Filter by tag ' + name + '"]').parentNode;
}

function menu(ctx) {
  return $(ctx, '.wo-popup-menu');
}

function menuLabels(ctx) {
  return Array.prototype.map.call(menu(ctx).querySelectorAll('.wo-menu-item'), function (b) { return b.textContent; });
}

function menuItem(ctx, text) {
  var m = menu(ctx);
  return m && Array.prototype.filter.call(m.querySelectorAll('.wo-menu-item'), function (b) { return b.textContent === text; })[0];
}

function more(ctx, title) {
  return $(ctx, '[aria-label="Actions for ' + title + '"]');
}

function key(ctx, target, name) {
  target.dispatchEvent(new ctx.win.KeyboardEvent('keydown', { key: name, bubbles: true, cancelable: true }));
}

function toastButton(ctx, text) {
  return Array.prototype.filter.call(ctx.doc.querySelectorAll('#toastContainer .wo-toast button'), function (b) { return b.textContent === text; })[0];
}

function titles(ctx) {
  return Array.prototype.map.call(ctx.doc.querySelectorAll('#draftsList .wo-draft-select-title'), function (t) { return t.textContent; });
}

test('a row\'s title has a line to itself; words, edited time, marks and tags share the line under it', async function () {
  var ctx = appDom.open();
  seed(ctx);
  var button = rowFor(ctx, 'Harbour').querySelector('.wo-draft-select');
  var first = button.firstElementChild;
  assert.ok(first.classList.contains('wo-draft-select-title'), 'the title comes first');
  assert.equal(first.children.length, 0, 'nothing sits beside the title');
  var line = first.nextElementSibling;
  assert.ok(line.classList.contains('wo-draft-select-line'), 'the line under the title');
  assert.match(line.querySelector('.wo-draft-select-meta').textContent, /^\d+ words · /);
  assert.ok(line.querySelector('.wo-draft-mark-alt'), 'the takes mark moves off the title\'s line');
  assert.equal(line.querySelector('.wo-draft-tags').textContent, '#sea');
  assert.equal(button.querySelector('.wo-draft-first-line').textContent, 'The boats came home tonight.', 'the first line stays');
  await appDom.closeApp(ctx.dom);
});

test('the chips show only the tags of the drafts on the list shown', async function () {
  var ctx = appDom.open();
  seed(ctx);
  assert.deepEqual(chipNames(ctx), ['food (1)', 'sea (1)']);
  $(ctx, '[aria-label="Mark as finished: Harbour"]').click();
  assert.deepEqual(chipNames(ctx), ['food (1)'], 'Drafts: no chip for a tag only Finished uses');
  $(ctx, '#draftsLists [data-list="finished"]').click();
  assert.deepEqual(chipNames(ctx), ['sea (1)'], 'Finished shows Finished\'s tags');
  $(ctx, '#draftTagChips [aria-label="Filter by tag sea"]').click();
  assert.deepEqual(titles(ctx), ['Harbour']);
  $(ctx, '#draftsLists [data-list="drafts"]').click();
  assert.equal(titles(ctx).length, 2, 'a chip the list doesn\'t show doesn\'t filter it');
  $(ctx, '#draftsLists [data-list="finished"]').click();
  assert.equal($(ctx, '#draftTagChips [aria-label="Filter by tag sea"]').getAttribute('aria-pressed'), 'false');
  await appDom.closeApp(ctx.dom);
});

test('a chip tap filters and never deletes', async function () {
  var ctx = appDom.open();
  var d = seed(ctx);
  var count = ctx.App.getState().docs.length;
  $(ctx, '#draftTagChips [aria-label="Filter by tag sea"]').click();
  assert.deepEqual(titles(ctx), ['Harbour']);
  assert.equal(ctx.App.getState().docs.length, count);
  assert.deepEqual(JSON.parse(JSON.stringify(d.harbour.meta.tags)), ['sea']);
  assert.equal($(ctx, '#draftTagChips [aria-label="Delete tag sea"]'), null, 'the chip has no × (DR2b)');
  chipItem(ctx, 'sea').dispatchEvent(new ctx.win.MouseEvent('contextmenu', { bubbles: true, cancelable: true }));
  assert.ok(menuItem(ctx, 'Delete tag sea'), 'Delete tag is in the chip\'s context menu');
  await appDom.closeApp(ctx.dom);
});

test('Drafts, Finished and Recently deleted are one switch under the search; the backup stays at the foot', async function () {
  var ctx = appDom.open();
  seed(ctx);
  var shelves = $(ctx, '#draftsLists');
  assert.equal($(ctx, '#draftsSearchInput').nextElementSibling, shelves, 'the switch sits right under the search');
  assert.equal(shelves.getAttribute('aria-label'), 'Draft lists');
  assert.ok(shelves.classList.contains('wo-segmented'), 'drawn as one segmented switch');
  var order = Array.prototype.map.call(shelves.querySelectorAll('[data-list]'), function (b) { return b.getAttribute('data-list'); });
  assert.deepEqual(order, ['drafts', 'finished', 'deleted']);
  var sidebar = $(ctx, '#draftsSidebar');
  // The button and "Last backed up…" beside it share the foot (EN-01, tests/backups.e2e.test.js).
  var foot = $(ctx, '#backupDraftsBtn').parentNode;
  assert.equal(sidebar.lastElementChild, foot, 'Back up all drafts at the foot');
  var apart = $(ctx, '#draftsList').nextElementSibling;
  assert.deepEqual([apart.id, apart.classList.contains('wo-hidden')], ['draftsApart', true], 'nothing of another account is here (ADR 0086)');
  assert.equal(apart.nextElementSibling, foot, 'the list takes the height above it');
  shelves.querySelector('[data-list="deleted"]').click();
  assert.equal(shelves.querySelector('[data-list="deleted"]').getAttribute('aria-current'), 'true');
  await appDom.closeApp(ctx.dom);
});

test('a row\'s actions sit in one wrapper, with an `…` button for touch beside them', async function () {
  var ctx = appDom.open();
  seed(ctx);
  ctx.App.getState().settings.draftFolders = ['Poems'];
  $(ctx, '#draftsLists [data-list="drafts"]').click();
  var row = rowFor(ctx, 'Harbour');
  var acts = row.querySelector('.wo-draft-acts');
  assert.deepEqual(Array.prototype.map.call(acts.children, function (c) { return c.getAttribute('aria-label'); }),
    ['Folder for Harbour', 'Tags for Harbour', 'Mark as finished: Harbour', 'Delete draft Harbour'], 'every inline action is kept');
  var btn = more(ctx, 'Harbour');
  assert.equal(btn.parentNode, row);
  assert.equal(btn.getAttribute('aria-haspopup'), 'menu');
  assert.equal(btn.getAttribute('aria-expanded'), 'false');
  await appDom.closeApp(ctx.dom);
});

test('every row action through `…`: folder, tags, finished, move back, delete with Undo; Esc closes and focus returns', async function () {
  var ctx = appDom.open();
  var d = seed(ctx);
  ctx.App.getState().settings.draftFolders = ['Poems'];
  $(ctx, '#draftsLists [data-list="drafts"]').click();
  more(ctx, 'Harbour').click();
  assert.equal(more(ctx, 'Harbour').getAttribute('aria-expanded'), 'true');
  assert.equal(menu(ctx).getAttribute('role'), 'menu');
  assert.deepEqual(menuLabels(ctx), ['Folder ▸', 'Tags…', 'Copy link', 'Mark as finished', 'Delete']);
  assert.equal(ctx.doc.activeElement, menu(ctx).querySelector('.wo-menu-item'), 'focus goes to the first item');
  key(ctx, ctx.doc.activeElement, 'ArrowDown');
  assert.equal(ctx.doc.activeElement.textContent, 'Tags…', 'arrows move through the items');
  key(ctx, ctx.doc.activeElement, 'ArrowUp');
  key(ctx, ctx.doc.activeElement, 'ArrowUp');
  assert.equal(ctx.doc.activeElement.textContent, 'Delete', 'and wrap round');
  key(ctx, ctx.doc.activeElement, 'Escape');
  assert.equal(menu(ctx), null, 'Esc closes it');
  assert.equal(ctx.doc.activeElement, more(ctx, 'Harbour'), 'and gives focus back to `…`');
  assert.equal(more(ctx, 'Harbour').getAttribute('aria-expanded'), 'false');

  more(ctx, 'Harbour').click();
  menuItem(ctx, 'Folder ▸').click();
  assert.deepEqual(menuLabels(ctx), ['✓ No folder', 'Poems'], 'the folders, the current one marked');
  assert.equal(menuItem(ctx, '✓ No folder').getAttribute('aria-checked'), 'true');
  menuItem(ctx, 'Poems').click();
  assert.equal(menu(ctx), null, 'an action closes it');
  assert.equal(d.harbour.meta.folder, 'Poems');
  assert.equal(ctx.doc.activeElement, more(ctx, 'Harbour'), 'focus back on the row\'s `…`');

  more(ctx, 'Harbour').click();
  menuItem(ctx, 'Tags…').click();
  assert.equal(ctx.doc.activeElement, $(ctx, '[aria-label="Add a tag to Harbour"]'), 'Tags… opens the row\'s tag field');

  more(ctx, 'Harbour').click();
  menuItem(ctx, 'Mark as finished').click();
  assert.equal(d.harbour.meta.finished, true);
  $(ctx, '#draftsLists [data-list="finished"]').click();
  more(ctx, 'Harbour').click();
  assert.deepEqual(menuLabels(ctx), ['Folder ▸', 'Tags…', 'Copy link', 'Move back', 'Delete'], 'Finished: Move back in place of Mark as finished');
  menuItem(ctx, 'Move back').click();
  assert.ok(!d.harbour.meta.finished, 'moved back to Drafts');

  $(ctx, '#draftsLists [data-list="drafts"]').click();
  more(ctx, 'Recipes').click();
  menuItem(ctx, 'Delete').click();
  assert.ok(d.recipes.meta.deletedAt, 'Delete moves it to Recently deleted');
  toastButton(ctx, 'Undo').click();
  assert.ok(!d.recipes.meta.deletedAt, 'and Undo brings it back (WH17)');
  await appDom.closeApp(ctx.dom);
});

test('with no folders the `…` menu has no Folder item; a tap outside closes it', async function () {
  var ctx = appDom.open();
  seed(ctx);
  more(ctx, 'Harbour').click();
  assert.deepEqual(menuLabels(ctx), ['Tags…', 'Copy link', 'Mark as finished', 'Delete']);
  more(ctx, 'Recipes').click();
  assert.equal(ctx.doc.querySelectorAll('.wo-popup-menu').length, 1, 'one menu at a time');
  assert.equal(menu(ctx).getAttribute('aria-label'), 'Actions for Recipes');
  menu(ctx).querySelector('.wo-menu-item').dispatchEvent(new ctx.win.Event('pointerdown', { bubbles: true }));
  key(ctx, ctx.doc.activeElement, 'x');
  assert.ok(menu(ctx), 'a tap inside or another key leaves it open');
  $(ctx, '#draftsSearchInput').dispatchEvent(new ctx.win.Event('pointerdown', { bubbles: true }));
  assert.equal(menu(ctx), null, 'a tap outside closes it');
  more(ctx, 'Recipes').click();
  more(ctx, 'Recipes').click();
  assert.equal(menu(ctx), null, '`…` again closes it');
  assert.equal(ctx.doc.activeElement, more(ctx, 'Recipes'));
  more(ctx, 'Recipes').click();
  key(ctx, ctx.doc.activeElement, 'Tab');
  assert.equal(menu(ctx), null, 'Tab closes it');
  assert.equal(ctx.doc.activeElement, more(ctx, 'Recipes'));
  await appDom.closeApp(ctx.dom);
});

test('a chip\'s context menu holds Delete tag, which deletes with Undo; a chip click never deletes', async function () {
  var ctx = appDom.open();
  var d = seed(ctx);
  var ev = new ctx.win.MouseEvent('contextmenu', { bubbles: true, cancelable: true });
  chipItem(ctx, 'sea').dispatchEvent(ev);
  assert.ok(ev.defaultPrevented, 'the browser\'s own menu doesn\'t show');
  assert.deepEqual(menuLabels(ctx), ['Delete tag sea']);
  menuItem(ctx, 'Delete tag sea').click();
  assert.deepEqual(JSON.parse(JSON.stringify(d.harbour.meta.tags || [])), []);
  assert.equal(menu(ctx), null);
  toastButton(ctx, 'Undo').click();
  assert.deepEqual(JSON.parse(JSON.stringify(d.harbour.meta.tags)), ['sea'], 'Undo as before');
  chipItem(ctx, 'food').dispatchEvent(new ctx.win.MouseEvent('contextmenu', { bubbles: true, cancelable: true }));
  key(ctx, ctx.doc.activeElement, 'Escape');
  assert.equal(menu(ctx), null);
  assert.equal(ctx.doc.activeElement, $(ctx, '#draftTagChips [aria-label="Filter by tag food"]'), 'focus back on the chip');
  assert.deepEqual(JSON.parse(JSON.stringify(d.recipes.meta.tags)), ['food'], 'nothing deleted');
  await appDom.closeApp(ctx.dom);
});

function pointer(ctx, target, type, x, y) {
  var ev = new ctx.win.MouseEvent(type, { bubbles: true, cancelable: true, clientX: x || 0, clientY: y || 0 });
  Object.defineProperty(ev, 'pointerType', { value: 'touch' });
  target.dispatchEvent(ev);
}

function wait(ms) {
  return new Promise(function (resolve) { setTimeout(resolve, ms); });
}

test('a long-press on a chip opens Delete tag, and the tap it ends with doesn\'t filter', async function () {
  var ctx = appDom.open();
  seed(ctx);
  var filter = $(ctx, '#draftTagChips [aria-label="Filter by tag sea"]');
  pointer(ctx, filter, 'pointerdown', 10, 10);
  pointer(ctx, filter, 'pointerup', 10, 10);
  await wait(600);
  assert.equal(menu(ctx), null, 'a short tap opens nothing');
  pointer(ctx, filter, 'pointerdown', 10, 10);
  pointer(ctx, filter, 'pointermove', 30, 10);
  await wait(600);
  assert.equal(menu(ctx), null, 'a drag (scrolling the chips) opens nothing');
  pointer(ctx, filter, 'pointerdown', 10, 10);
  await wait(600);
  assert.deepEqual(menuLabels(ctx), ['Delete tag sea'], 'a long-press opens the chip\'s menu');
  pointer(ctx, filter, 'pointerup', 10, 10);
  $(ctx, '#draftTagChips [aria-label="Filter by tag sea"]').click();
  assert.equal(titles(ctx).length, 3, 'the click after the press doesn\'t filter');
  assert.ok(menu(ctx), 'the menu stays open');
  key(ctx, ctx.doc.activeElement, 'Escape');
  $(ctx, '#draftTagChips [aria-label="Filter by tag sea"]').click();
  assert.deepEqual(titles(ctx), ['Harbour'], 'the next tap filters again');
  await appDom.closeApp(ctx.dom);
});
