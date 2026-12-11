'use strict';

// The drafts sidebar (slice 4 of docs/reviews/2026-12-11-ui-slices.md, mockup 2), in jsdom: the
// drafts toggle opens a left sidebar in place of the old menu, each draft shows what it is, search
// narrows the list, a row opens its draft, and "Back up all drafts" writes one working .md per
// draft into a .zip. Layout and painting are checked in Chromium (tests/browser.journey.test.js).
var test = require('node:test');
var assert = require('node:assert/strict');
var appDom = require('./helpers/app-dom.js');

function open() {
  var dom = appDom.openApp({ beforeParse: appDom.stubBrowserServices });
  var win = dom.window;
  return { dom: dom, win: win, doc: win.document, App: win.WriteOnApp, Core: win.WriteOnCore };
}

function shown(doc, id) {
  var node = doc.getElementById(id);
  return Boolean(node) && !node.closest('.wo-hidden');
}

/** Two more drafts: one with an alternative and a ghost, one plain; the first stays current. */
function seedDrafts(ctx) {
  var state = ctx.App.getState();
  var current = state.activeDocId;
  state.docs.push(ctx.Core.parseWorkingMarkdown('# Harbour\n\nThe boats came {in late || >home} tonight. {~~Very.~~}', { title: 'Harbour' }));
  state.docs.push(ctx.Core.parseWorkingMarkdown('# Recipes\n\nBread needs time.', { title: 'Recipes' }));
  ctx.App.switchDraft(current);
}

function rows(doc) {
  return Array.prototype.slice.call(doc.querySelectorAll('#draftsList .wo-draft-row'));
}

function rowTitles(doc) {
  return rows(doc).map(function (r) { return r.querySelector('.wo-draft-select-title').textContent; });
}

function rowFor(doc, title) {
  return rows(doc).filter(function (r) { return r.querySelector('.wo-draft-select-title').textContent === title; })[0];
}

function type(ctx, id, value) {
  var input = ctx.doc.getElementById(id);
  input.value = value;
  input.dispatchEvent(new ctx.win.Event('input', { bubbles: true }));
}

/** The names and text of the files in a stored (uncompressed) .zip. */
function unzip(bytes) {
  var view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  var files = [];
  var at = 0;
  while (view.getUint32(at, true) === 0x04034b50) {
    var size = view.getUint32(at + 18, true);
    var nameLen = view.getUint16(at + 26, true);
    var extraLen = view.getUint16(at + 28, true);
    var nameStart = at + 30;
    var dataStart = nameStart + nameLen + extraLen;
    files.push({
      name: Buffer.from(bytes.slice(nameStart, nameStart + nameLen)).toString('utf8'),
      text: Buffer.from(bytes.slice(dataStart, dataStart + size)).toString('utf8')
    });
    at = dataStart + size;
  }
  return files;
}

test('the drafts toggle opens a sidebar with search and + New, in place of the old menu', async function () {
  var ctx = open();
  assert.equal(ctx.doc.getElementById('draftsMenu'), null, 'the old drafts menu is gone');
  var toggle = ctx.doc.getElementById('draftsMenuBtn');
  assert.equal(toggle.getAttribute('aria-controls'), 'draftsSidebar');
  assert.equal(shown(ctx.doc, 'draftsSidebar'), false);
  toggle.click();
  assert.equal(shown(ctx.doc, 'draftsSidebar'), true, 'the sidebar opens');
  assert.equal(toggle.getAttribute('aria-expanded'), 'true');
  assert.equal(shown(ctx.doc, 'draftsSearchInput'), true, 'it has a search box');
  assert.equal(shown(ctx.doc, 'newDraftBtn'), true, 'and + New');
  assert.match(ctx.doc.getElementById('newDraftBtn').textContent, /\+ New/);

  ctx.doc.getElementById('editorContainer').click();
  assert.equal(shown(ctx.doc, 'draftsSidebar'), true, 'a click on the page leaves it open');

  toggle.click();
  assert.equal(shown(ctx.doc, 'draftsSidebar'), false, 'the toggle closes it');
  assert.equal(toggle.getAttribute('aria-expanded'), 'false');
  await appDom.closeApp(ctx.dom);
});

test('each draft shows its title, first line, words, when edited and its marks; the current one is highlighted', async function () {
  var ctx = open();
  seedDrafts(ctx);
  ctx.doc.getElementById('draftsMenuBtn').click();
  assert.equal(rows(ctx.doc).length, 3);
  assert.match(ctx.doc.getElementById('draftsCountLabel').textContent, /3/);

  var harbour = rowFor(ctx.doc, 'Harbour');
  assert.equal(harbour.querySelector('.wo-draft-first-line').textContent, 'The boats came home tonight.');
  assert.match(harbour.querySelector('.wo-draft-select-meta').textContent, /\d+ words · (just now|\d+ min ago)/);
  assert.ok(harbour.querySelector('.wo-draft-mark-alt'), 'a mark for open alternatives');
  assert.ok(harbour.querySelector('.wo-draft-mark-ghost'), 'a mark for ghosts');

  var recipes = rowFor(ctx.doc, 'Recipes');
  assert.equal(recipes.querySelector('.wo-draft-mark-alt'), null, 'no marks on a plain draft');
  assert.equal(recipes.querySelector('.wo-draft-mark-ghost'), null);

  var current = rows(ctx.doc).filter(function (r) { return r.classList.contains('is-current'); });
  assert.equal(current.length, 1, 'one draft is highlighted');
  assert.equal(current[0].querySelector('.wo-draft-select').getAttribute('aria-current'), 'true');
  assert.equal(current[0].querySelector('.wo-draft-select-title').textContent, ctx.App.getDoc().title || 'Untitled');
  await appDom.closeApp(ctx.dom);
});

test('search narrows the list by title and by text, and a row opens its draft', async function () {
  var ctx = open();
  seedDrafts(ctx);
  ctx.doc.getElementById('draftsMenuBtn').click();
  type(ctx, 'draftsSearchInput', 'recipes');
  assert.deepEqual(rowTitles(ctx.doc), ['Recipes'], 'by title');
  type(ctx, 'draftsSearchInput', 'BOATS tonight');
  assert.deepEqual(rowTitles(ctx.doc), ['Harbour'], 'by text, every word, any case');
  type(ctx, 'draftsSearchInput', 'zebra');
  assert.deepEqual(rowTitles(ctx.doc), []);
  assert.match(ctx.doc.getElementById('draftsList').textContent, /No drafts match/);
  type(ctx, 'draftsSearchInput', 'boats');

  rowFor(ctx.doc, 'Harbour').querySelector('.wo-draft-select').click();
  assert.equal(ctx.App.getDoc().title, 'Harbour', 'the row opens its draft');
  assert.ok(rowFor(ctx.doc, 'Harbour').classList.contains('is-current'), 'and it becomes the highlighted one');
  await appDom.closeApp(ctx.dom);
});

test('+ New starts a draft, and Escape in the sidebar closes it and returns to the toggle', async function () {
  var ctx = open();
  ctx.doc.getElementById('draftsMenuBtn').click();
  ctx.doc.getElementById('newDraftBtn').click();
  assert.equal(ctx.App.getState().docs.length, 2);
  assert.equal(rows(ctx.doc).length, 2, 'the list shows the new draft');

  ctx.doc.getElementById('draftsSearchInput').focus();
  ctx.doc.getElementById('draftsSearchInput').dispatchEvent(new ctx.win.KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
  assert.equal(shown(ctx.doc, 'draftsSidebar'), false);
  assert.equal(ctx.doc.activeElement.id, 'draftsMenuBtn');

  ctx.doc.getElementById('draftsMenuBtn').click();
  ctx.doc.getElementById('closeDraftsBtn').click();
  assert.equal(shown(ctx.doc, 'draftsSidebar'), false, 'the close button closes it');
  await appDom.closeApp(ctx.dom);
});

test('in minimal chrome, Drafts in the HUD opens the sidebar too', async function () {
  var ctx = open();
  ctx.App.toggleMinimalChrome(true);
  ctx.doc.getElementById('minDraftsBtn').click();
  assert.equal(shown(ctx.doc, 'draftsSidebar'), true);
  ctx.doc.getElementById('minDraftsBtn').click();
  assert.equal(shown(ctx.doc, 'draftsSidebar'), false);
  await appDom.closeApp(ctx.dom);
});

test('"Back up all drafts" writes one working .md per draft into a .zip, and stores nothing new', async function () {
  var ctx = open();
  seedDrafts(ctx);
  var content = function () {
    return JSON.stringify(ctx.App.getState().docs.map(function (d) { return [d.id, d.title, d.blocks, d.overflow]; }));
  };
  var stored = content();
  ctx.doc.getElementById('draftsMenuBtn').click();
  assert.match(ctx.doc.getElementById('backupDraftsBtn').textContent, /Back up all drafts \(\.zip\)/);
  ctx.doc.getElementById('backupDraftsBtn').click();
  await new Promise(function (r) { setTimeout(r, 0); });

  var out = ctx.App.getState().lastExport;
  assert.equal(out.kind, 'drafts-zip');
  assert.match(out.filename, /^write-on-drafts-\d{4}-\d{2}-\d{2}\.zip$/);
  var files = unzip(out.data);
  var docs = ctx.App.getState().docs;
  assert.equal(files.length, docs.length, 'one file per draft');
  docs.forEach(function (d, i) {
    assert.match(files[i].name, /\.md$/);
    assert.equal(files[i].text, ctx.Core.serializeWorkingMarkdown(d), files[i].name + ' is the working .md');
  });
  assert.ok(files.some(function (f) { return f.text.indexOf('{in late || >home}') !== -1; }), 'alternatives are kept');
  assert.ok(files.some(function (f) { return f.text.indexOf('{~~Very.~~}') !== -1; }), 'ghosts are kept');
  assert.equal(content(), stored, 'the drafts are unchanged');
  await appDom.closeApp(ctx.dom);
});
