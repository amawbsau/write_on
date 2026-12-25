'use strict';

// The drafts sidebar (slice 4 of docs/reviews/2026-12-11-ui-slices.md, mockup 2), in jsdom: the
// drafts toggle opens a left sidebar in place of the old menu, each draft shows what it is, search
// narrows the list, a row opens its draft, and "Back up all drafts" writes one working .md per
// draft into a .zip. Layout and painting are checked in Chromium (tests/browser.journey.test.js).
var test = require('node:test');
var assert = require('node:assert/strict');
var appDom = require('./helpers/app-dom.js');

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
  var ctx = appDom.open();
  assert.equal(ctx.doc.getElementById('draftsMenu'), null, 'the old drafts menu is gone');
  var toggle = ctx.doc.getElementById('draftsMenuBtn');
  assert.equal(toggle.getAttribute('aria-controls'), 'draftsSidebar');
  assert.equal(appDom.shown(ctx, 'draftsSidebar'), false);
  toggle.click();
  assert.equal(appDom.shown(ctx, 'draftsSidebar'), true, 'the sidebar opens');
  assert.equal(toggle.getAttribute('aria-expanded'), 'true');
  assert.equal(appDom.shown(ctx, 'draftsSearchInput'), true, 'it has a search box');
  assert.equal(appDom.shown(ctx, 'newDraftBtn'), true, 'and + New');
  assert.match(ctx.doc.getElementById('newDraftBtn').textContent, /\+ New/);

  ctx.doc.getElementById('editorContainer').click();
  assert.equal(appDom.shown(ctx, 'draftsSidebar'), true, 'a click on the page leaves it open');

  toggle.click();
  assert.equal(appDom.shown(ctx, 'draftsSidebar'), false, 'the toggle closes it');
  assert.equal(toggle.getAttribute('aria-expanded'), 'false');
  await appDom.closeApp(ctx.dom);
});

test('each draft shows its title, first line, words, when edited and its marks; the current one is highlighted', async function () {
  var ctx = appDom.open();
  seedDrafts(ctx);
  ctx.doc.getElementById('draftsMenuBtn').click();
  assert.equal(rows(ctx.doc).length, 3);
  assert.match(ctx.doc.getElementById('draftsCountLabel').textContent, /3/);

  var harbour = rowFor(ctx.doc, 'Harbour');
  assert.equal(harbour.querySelector('.wo-draft-first-line').textContent, 'The boats came home tonight.');
  assert.match(harbour.querySelector('.wo-draft-select-meta').textContent, /\d+ words · (just now|\d+ minutes? ago)/);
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
  var ctx = appDom.open();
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
  assert.equal(appDom.shown(ctx, 'draftsSidebar'), false, 'and the Library closes (FW-03)');
  ctx.doc.getElementById('draftsMenuBtn').click();
  assert.ok(rowFor(ctx.doc, 'Harbour').classList.contains('is-current'), 'and it becomes the highlighted one');
  await appDom.closeApp(ctx.dom);
});

test('+ New starts a draft and closes the sidebar; Escape in the sidebar closes it and returns to the caret, or to the toggle', async function () {
  var ctx = appDom.open();
  ctx.doc.getElementById('draftsMenuBtn').click();
  ctx.doc.getElementById('draftsSearchInput').focus();
  ctx.doc.getElementById('draftsSearchInput').dispatchEvent(new ctx.win.KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
  assert.equal(appDom.shown(ctx, 'draftsSidebar'), false);
  assert.equal(ctx.doc.activeElement.id, 'draftsMenuBtn', 'no caret was in the page: back to the toggle');

  ctx.doc.getElementById('draftsMenuBtn').click();
  ctx.doc.getElementById('newDraftBtn').click();
  assert.equal(ctx.App.getState().docs.length, 2);
  assert.equal(appDom.shown(ctx, 'draftsSidebar'), false, '+ New closes it (FW-03)');
  ctx.doc.getElementById('draftsMenuBtn').click();
  assert.equal(rows(ctx.doc).length, 2, 'the list shows the new draft');

  ctx.doc.getElementById('draftsSearchInput').focus();
  ctx.doc.getElementById('draftsSearchInput').dispatchEvent(new ctx.win.KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
  assert.equal(appDom.shown(ctx, 'draftsSidebar'), false);
  assert.ok(ctx.doc.activeElement.closest('#editorContainer .wo-block[data-type="h1"]'), 'back to the caret, in the new draft\'s title');

  ctx.doc.getElementById('draftsMenuBtn').click();
  ctx.doc.getElementById('closeDraftsBtn').click();
  assert.equal(appDom.shown(ctx, 'draftsSidebar'), false, 'the close button closes it');
  await appDom.closeApp(ctx.dom);
});

test('in minimal chrome, Drafts in the HUD opens the sidebar too', async function () {
  var ctx = appDom.open();
  ctx.App.toggleMinimalChrome(true);
  ctx.doc.getElementById('minDraftsBtn').click();
  assert.equal(appDom.shown(ctx, 'draftsSidebar'), true);
  ctx.doc.getElementById('minDraftsBtn').click();
  assert.equal(appDom.shown(ctx, 'draftsSidebar'), false);
  await appDom.closeApp(ctx.dom);
});

test('"Back up all drafts" writes one working .md per draft into a .zip, and stores nothing new', async function () {
  var ctx = appDom.open();
  seedDrafts(ctx);
  var content = function () {
    return JSON.stringify(ctx.App.getState().docs.map(function (d) { return [d.id, d.title, d.blocks, d.overflow]; }));
  };
  // One draft has source cards (ADR 0069): they go beside its .md, as stored.
  var cards = { sources: [{ id: 's1', title: 'Wanderlust', author: 'Solnit, Rebecca', year: '2000', url: '' }], cards: [{ id: 'c1', sourceId: 's1', excerpt: 'Walking keeps the body busy.', page: 'p. 14', note: '', createdAt: 1 }] };
  ctx.App.getState().docs[1].meta.sourceCards = cards;
  var stored = content();
  ctx.doc.getElementById('draftsMenuBtn').click();
  assert.match(ctx.doc.getElementById('backupDraftsBtn').textContent, /Back up all drafts \(\.zip\)/);
  ctx.doc.getElementById('backupDraftsBtn').click();
  await new Promise(function (r) { setTimeout(r, 0); });

  var out = ctx.App.getState().lastExport;
  assert.equal(out.kind, 'drafts-zip');
  assert.match(out.filename, /^write-on-drafts-\d{4}-\d{2}-\d{2}\.zip$/);
  var all = unzip(out.data);
  var files = all.filter(function (f) { return /\.md$/.test(f.name); });
  var docs = ctx.App.getState().docs;
  assert.equal(files.length, docs.length, 'one file per draft');
  var beside = all.filter(function (f) { return files.indexOf(f) === -1; });
  assert.deepEqual(beside.map(function (f) { return f.name; }), [files[1].name.replace(/\.md$/, '.sources.json')], 'and the cards of the draft that has some');
  assert.deepEqual(JSON.parse(beside[0].text), cards);
  assert.doesNotMatch(files[1].text, /Walking keeps/, 'never in the .md');
  assert.match(ctx.doc.querySelector('.wo-toast').textContent, new RegExp('^Backed up ' + docs.length + ' drafts'));
  docs.forEach(function (d, i) {
    assert.match(files[i].name, /\.md$/);
    assert.equal(files[i].text, ctx.Core.serializeWorkingMarkdown(d), files[i].name + ' is the working .md');
  });
  assert.ok(files.some(function (f) { return f.text.indexOf('{in late || >home}') !== -1; }), 'alternatives are kept');
  assert.ok(files.some(function (f) { return f.text.indexOf('{~~Very.~~}') !== -1; }), 'ghosts are kept');
  assert.equal(content(), stored, 'the drafts are unchanged');
  await appDom.closeApp(ctx.dom);
});

// "Last edited" (slice 16b, owner's decision of 12 December): the time moves only when the text
// itself changes. Each draft is stored as if last edited three days ago; "Legacy" was stored
// before there was an editedAt, so its updatedAt stands in for it.
var DAY = 24 * 60 * 60 * 1000;
var EDITED = Date.now() - 3 * DAY;
var CoreNode = require('../src/core.js');
var Days = require('../src/days.js');

function storedDraft(md, id, title, times) {
  var d = CoreNode.parseWorkingMarkdown(md, { id: id, title: title });
  d.updatedAt = times.updatedAt;
  if (times.editedAt) d.editedAt = times.editedAt;
  return d;
}

function editedStorage() {
  var docs = [
    storedDraft('# Harbour\n\nThe boats came in late.', 'doc_harbour', 'Harbour', { editedAt: EDITED, updatedAt: EDITED + 60000 }),
    storedDraft('# Legacy\n\nWritten before editedAt.', 'doc_legacy', 'Legacy', { updatedAt: EDITED }),
    storedDraft('# Takes\n\nThe boats came {in late || home} tonight.', 'doc_takes', 'Takes', { editedAt: EDITED, updatedAt: EDITED }),
    storedDraft('# Ghosts\n\nGulls followed them.', 'doc_ghosts', 'Ghosts', { editedAt: EDITED, updatedAt: EDITED }),
    storedDraft('# Source\n\nA line in Markdown.', 'doc_source', 'Source', { editedAt: EDITED, updatedAt: EDITED })
  ];
  return { [appDom.KEYS.docs]: JSON.stringify({ activeDocId: 'doc_harbour', docs: docs }) };
}

async function openEdited() {
  var ctx = appDom.open({ storage: editedStorage() });
  await ctx.App.getState().recoveryReady;
  return ctx;
}

function settle() {
  return new Promise(function (r) { setTimeout(r, 300); });
}

function storedDoc(ctx, id) {
  var payload = JSON.parse(ctx.win.localStorage.getItem(appDom.KEYS.docs));
  return payload.docs.filter(function (d) { return d.id === id; })[0];
}

function paragraph(ctx) {
  return ctx.doc.querySelectorAll('.wo-block .wo-editable')[1];
}

function typeInto(ctx, editable, text, inputType) {
  editable.textContent = text;
  editable.dispatchEvent(new ctx.win.InputEvent('input', { bubbles: true, inputType: inputType }));
}

test('opening, switching drafts and modes, a Source round trip and a save of the same text keep "last edited"', async function () {
  var ctx = await openEdited();
  ctx.App.switchDraft('doc_legacy');
  ctx.App.switchDraft('doc_harbour');
  ['write', 'edits', 'review'].forEach(function (mode) { ctx.App.setViewMode(mode); });
  ctx.App.toggleSourceMode();
  ctx.App.toggleSourceMode();
  typeInto(ctx, paragraph(ctx), 'The boats came in late.', 'insertText');
  await settle();

  var harbour = storedDoc(ctx, 'doc_harbour');
  assert.ok(harbour.updatedAt > EDITED + 60000, 'the draft was saved again');
  assert.equal(harbour.editedAt, EDITED, 'but its text did not change, so neither did its time');
  assert.equal(storedDoc(ctx, 'doc_legacy').editedAt, EDITED, 'a draft stored before editedAt keeps its updatedAt as its time');

  ctx.doc.getElementById('draftsMenuBtn').click();
  rows(ctx.doc).forEach(function (row) {
    assert.ok(row.querySelector('.wo-draft-select-meta').textContent.endsWith(' · ' + Days.when(EDITED, Date.now())), 'every row still says the moment three days back');
  });
  await appDom.closeApp(ctx.dom);
});

test('typing, a paste, a take chosen, ghosting and a Source edit that changes the text move "last edited"', async function () {
  var ctx = await openEdited();
  var start = Date.now();
  function movedNow(id, what) {
    assert.ok(storedDoc(ctx, id).editedAt >= start, what + ' moves the time to now');
  }

  typeInto(ctx, paragraph(ctx), 'The boats came in very late.', 'insertText');
  await settle();
  movedNow('doc_harbour', 'typing');

  ctx.App.switchDraft('doc_legacy');
  typeInto(ctx, paragraph(ctx), 'Written before editedAt. Pasted words.', 'insertFromPaste');
  await settle();
  movedNow('doc_legacy', 'a paste');

  ctx.App.switchDraft('doc_takes');
  var alt = ctx.doc.querySelector('.wo-alt');
  ctx.App.cycleInlineAlt(alt.closest('.wo-editable').getAttribute('data-block-id'), alt.getAttribute('data-alt-id'), 1);
  await settle();
  movedNow('doc_takes', 'choosing another take');

  ctx.App.switchDraft('doc_ghosts');
  ctx.App.toggleGhostBlock(ctx.App.getDoc().blocks[1].id);
  await settle();
  movedNow('doc_ghosts', 'ghosting');

  ctx.App.switchDraft('doc_source');
  ctx.App.toggleSourceMode();
  ctx.doc.getElementById('sourceTextarea').value = '# Source\n\nA line in Markdown, changed.';
  ctx.App.toggleSourceMode();
  await settle();
  movedNow('doc_source', 'a Source edit');
  await appDom.closeApp(ctx.dom);
});
