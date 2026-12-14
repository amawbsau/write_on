'use strict';

// The Drafts list (design review DR2, issue #21; findings 3, 8 and 9), in jsdom: a row's title has
// a line to itself, with its words, edited time, marks and tags on the line under it; the tag chips
// show only the tags of the drafts on the list shown; Drafts, Finished and Recently deleted are one
// switch under the search, and "Back up all drafts" stays at the foot. Layout in Chromium:
// tests/drafts-list.journey.test.js.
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

function titles(ctx) {
  return Array.prototype.map.call(ctx.doc.querySelectorAll('#draftsList .wo-draft-select-title'), function (t) { return t.textContent; });
}

test('a row\'s title has a line to itself; words, edited time, marks and tags share the line under it', async function () {
  var ctx = open();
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
  var ctx = open();
  seed(ctx);
  assert.deepEqual(chipNames(ctx), ['food (1)', 'sea (1)']);
  $(ctx, '[aria-label="Mark as finished: Harbour"]').click();
  assert.deepEqual(chipNames(ctx), ['food (1)'], 'Drafts: no chip for a tag only Finished uses');
  $(ctx, '#draftsShelves [data-shelf="finished"]').click();
  assert.deepEqual(chipNames(ctx), ['sea (1)'], 'Finished shows Finished\'s tags');
  $(ctx, '#draftTagChips [aria-label="Filter by tag sea"]').click();
  assert.deepEqual(titles(ctx), ['Harbour']);
  $(ctx, '#draftsShelves [data-shelf="drafts"]').click();
  assert.equal(titles(ctx).length, 2, 'a chip the list doesn\'t show doesn\'t filter it');
  $(ctx, '#draftsShelves [data-shelf="finished"]').click();
  assert.equal($(ctx, '#draftTagChips [aria-label="Filter by tag sea"]').getAttribute('aria-pressed'), 'false');
  await appDom.closeApp(ctx.dom);
});

test('a chip tap filters and never deletes', async function () {
  var ctx = open();
  var d = seed(ctx);
  var count = ctx.App.getState().docs.length;
  $(ctx, '#draftTagChips [aria-label="Filter by tag sea"]').click();
  assert.deepEqual(titles(ctx), ['Harbour']);
  assert.equal(ctx.App.getState().docs.length, count);
  assert.deepEqual(JSON.parse(JSON.stringify(d.harbour.meta.tags)), ['sea']);
  assert.ok($(ctx, '#draftTagChips [aria-label="Delete tag sea"]'), 'the chip\'s × still deletes the tag, as today');
  await appDom.closeApp(ctx.dom);
});

test('Drafts, Finished and Recently deleted are one switch under the search; the backup stays at the foot', async function () {
  var ctx = open();
  seed(ctx);
  var shelves = $(ctx, '#draftsShelves');
  assert.equal($(ctx, '#draftsSearchInput').nextElementSibling, shelves, 'the switch sits right under the search');
  assert.equal(shelves.getAttribute('aria-label'), 'Draft lists');
  assert.ok(shelves.classList.contains('wo-segmented'), 'drawn as one segmented switch');
  var order = Array.prototype.map.call(shelves.querySelectorAll('[data-shelf]'), function (b) { return b.getAttribute('data-shelf'); });
  assert.deepEqual(order, ['drafts', 'finished', 'deleted']);
  var sidebar = $(ctx, '#draftsSidebar');
  assert.equal(sidebar.lastElementChild, $(ctx, '#backupDraftsBtn'), 'Back up all drafts at the foot');
  assert.equal($(ctx, '#draftsList').nextElementSibling, $(ctx, '#backupDraftsBtn'), 'the list takes the height above it');
  shelves.querySelector('[data-shelf="deleted"]').click();
  assert.equal(shelves.querySelector('[data-shelf="deleted"]').getAttribute('aria-current'), 'true');
  await appDom.closeApp(ctx.dom);
});
