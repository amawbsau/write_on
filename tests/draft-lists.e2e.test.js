'use strict';

// Leaving the Drafts list (writing help WH17, owner decisions of 14 December 2026), in jsdom: the
// × deletes with "Draft deleted · Undo" and Undo puts the draft back whole; a deleted draft waits
// in Recently deleted for 30 days (Restore, Delete now) and is then gone for good; Mark as finished
// moves a draft to Finished, where it opens and moves back; publishing offers "Mark as finished?";
// the last draft can't be deleted; and a new draft's title is an empty line with "Untitled draft"
// as its placeholder. Reloads in Chromium: tests/draft-lists.journey.test.js.
var test = require('node:test');
var assert = require('node:assert/strict');
var appDom = require('./helpers/app-dom.js');

var DAY = 24 * 60 * 60 * 1000;

function open(options) {
  return appDom.open(options);
}

function settle() { return new Promise(function (resolve) { setTimeout(resolve, 20); }); }

/** A draft with everything a draft holds: a take, a brief, a paragraph note and a snapshot. */
function seedHarbour(ctx) {
  var state = ctx.App.getState();
  var current = state.activeDocId;
  var harbour = ctx.Core.parseWorkingMarkdown('# Harbour\n\nThe boats came {in late || >home} tonight.', { title: 'Harbour' });
  harbour.meta.brief = { audience: 'Sailors' };
  harbour.meta.paragraphNotes = [{ blockId: harbour.blocks[1].id, lead: 'The boats came', note: 'Sets the scene' }];
  harbour.meta.historySnapshots = [{ id: 'snap-1', label: 'Start', at: 1, blocks: [] }];
  state.docs.push(harbour);
  state.docs.push(ctx.Core.parseWorkingMarkdown('# Recipes\n\nBread needs time.', { title: 'Recipes' }));
  ctx.App.switchDraft(current);
  return harbour;
}

function rows(ctx) {
  return Array.prototype.slice.call(ctx.doc.querySelectorAll('#draftsList .wo-draft-row'));
}

function rowTitles(ctx) {
  return rows(ctx).map(function (r) { return r.querySelector('.wo-draft-select-title').textContent; });
}

function button(ctx, label) {
  return ctx.doc.querySelector('[aria-label="' + label + '"]');
}

function shelfButton(ctx, shelf) {
  return ctx.doc.querySelector('#draftsLists [data-list="' + shelf + '"]');
}

function toastButton(ctx, text) {
  return Array.prototype.slice.call(ctx.doc.querySelectorAll('#toastContainer .wo-toast button')).filter(function (b) {
    return b.textContent === text;
  })[0];
}

function plain(x) {
  return JSON.parse(JSON.stringify(x));
}

test('× deletes at once with "Draft deleted · Undo", and Undo puts the draft back whole', async function () {
  var ctx = open();
  var harbour = seedHarbour(ctx);
  ctx.App.switchDraft(harbour.id);
  var before = plain(harbour);
  ctx.doc.getElementById('draftsMenuBtn').click();
  assert.deepEqual(rowTitles(ctx).slice(1), ['Harbour', 'Recipes']);
  button(ctx, 'Delete draft Harbour').click();
  assert.equal(rowTitles(ctx).indexOf('Harbour'), -1, 'it leaves Drafts');
  assert.notEqual(ctx.App.getState().activeDocId, harbour.id, 'another draft is shown');
  var toast = ctx.doc.querySelector('#toastContainer .wo-toast:last-child');
  assert.match(toast.textContent, /^Draft deleted/);
  assert.match(ctx.doc.getElementById('draftsCountLabel').textContent, /Library \(2\)/);
  toastButton(ctx, 'Undo').click();
  assert.deepEqual(rowTitles(ctx).slice(1), ['Harbour', 'Recipes'], 'Undo brings it back to Drafts');
  assert.equal(ctx.App.getState().activeDocId, harbour.id, 'and shows it again');
  var back = ctx.App.getState().docs.filter(function (d) { return d.id === harbour.id; })[0];
  var after = plain(back);
  delete before.updatedAt;
  delete after.updatedAt;
  delete before.editedAt;
  delete after.editedAt;
  assert.deepEqual(after, before, 'text, takes, brief, notes and snapshots all back');
  assert.equal(ctx.doc.querySelector('#toastContainer .wo-toast button'), null, 'the toast goes once used');
  await appDom.closeApp(ctx.dom);
});

test('a deleted draft waits in Recently deleted with Restore and Delete now; then it is gone for good', async function () {
  var ctx = open();
  var harbour = seedHarbour(ctx);
  ctx.doc.getElementById('draftsMenuBtn').click();
  assert.equal(shelfButton(ctx, 'deleted').textContent, 'Recently deleted');
  button(ctx, 'Delete draft Harbour').click();
  button(ctx, 'Delete draft Recipes').click();
  assert.equal(shelfButton(ctx, 'deleted').textContent, 'Recently deleted (2)');
  shelfButton(ctx, 'deleted').click();
  assert.equal(shelfButton(ctx, 'deleted').getAttribute('aria-current'), 'true');
  assert.deepEqual(rowTitles(ctx), ['Harbour', 'Recipes']);
  assert.match(rows(ctx)[0].textContent, /Gone for good in 30 days/);
  assert.equal(button(ctx, 'Delete draft Harbour'), null, 'no × here: Delete now instead');
  button(ctx, 'Restore Harbour').click();
  assert.deepEqual(rowTitles(ctx), ['Recipes']);
  button(ctx, 'Delete now Recipes').click();
  assert.equal(rows(ctx).length, 0);
  assert.match(ctx.doc.getElementById('draftsList').textContent, /Nothing deleted/);
  assert.deepEqual(plain(ctx.App.getState().docs.map(function (d) { return d.title; }).slice(1)), ['Harbour'], 'Recipes is gone for good');
  shelfButton(ctx, 'drafts').click();
  assert.equal(rowTitles(ctx).indexOf('Harbour') !== -1, true, 'Harbour is back in Drafts');
  assert.equal(harbour.meta.deletedAt, undefined);
  await appDom.closeApp(ctx.dom);
});

test('a draft deleted 30 days ago is purged when the app opens; one deleted two days ago waits', async function () {
  var seed = open();
  var harbour = seedHarbour(seed);
  var state = seed.App.getState();
  harbour.meta.deletedAt = Date.now() - 31 * DAY;
  var recent = state.docs[2];
  recent.meta.deletedAt = Date.now() - 2 * DAY;
  var stored = JSON.stringify({ activeDocId: state.docs[0].id, docs: state.docs });
  await appDom.closeApp(seed.dom);
  var ctx = open({ storage: { [appDom.KEYS.docs]: stored } });
  await settle();
  var titles = ctx.App.getState().docs.map(function (d) { return d.title; });
  assert.equal(titles.indexOf('Harbour'), -1, 'gone for good');
  assert.notEqual(titles.indexOf('Recipes'), -1, 'two days in: still in Recently deleted');
  await appDom.closeApp(ctx.dom);
});

test('Mark as finished moves a draft to Finished, where it opens, says so and moves back', async function () {
  var ctx = open();
  seedHarbour(ctx);
  ctx.doc.getElementById('draftsMenuBtn').click();
  button(ctx, 'Mark as finished: Harbour').click();
  assert.equal(rowTitles(ctx).indexOf('Harbour'), -1, 'it leaves Drafts');
  assert.equal(shelfButton(ctx, 'finished').textContent, 'Finished (1)');
  shelfButton(ctx, 'finished').click();
  assert.deepEqual(rowTitles(ctx), ['Harbour']);
  rows(ctx)[0].querySelector('.wo-draft-select').click();
  assert.equal(ctx.App.getDoc().title, 'Harbour', 'a finished draft opens to be read, copied or exported');
  assert.equal(appDom.shown(ctx, 'draftsSidebar'), false, 'choosing a draft closes the Library (FW-03)');
  ctx.doc.getElementById('draftsMenuBtn').click();
  var note = ctx.doc.getElementById('finishedNote');
  assert.equal(note.classList.contains('wo-hidden'), false, 'the page says it is finished');
  assert.ok(button(ctx, 'Delete draft Harbour'), 'and it can still be deleted');
  ctx.doc.getElementById('finishedMoveBackBtn').click();
  assert.equal(note.classList.contains('wo-hidden'), true);
  assert.deepEqual(rowTitles(ctx), [], 'Finished is empty');
  shelfButton(ctx, 'drafts').click();
  assert.notEqual(rowTitles(ctx).indexOf('Harbour'), -1, 'and Harbour is back in Drafts');
  await appDom.closeApp(ctx.dom);
});

test('the last draft that is not deleted keeps no ×', async function () {
  var ctx = open();
  ctx.doc.getElementById('draftsMenuBtn').click();
  assert.equal(rows(ctx).length, 1);
  assert.equal(rows(ctx)[0].querySelector('[aria-label^="Delete draft"]'), null);
  ctx.App.createNewDraft();
  ctx.doc.getElementById('draftsMenuBtn').click(); // a new draft closes the Library (FW-03)
  assert.equal(ctx.doc.querySelectorAll('#draftsList [aria-label^="Delete draft"]').length, 2);
  ctx.doc.querySelectorAll('#draftsList [aria-label^="Delete draft"]')[0].click();
  assert.equal(ctx.doc.querySelectorAll('#draftsList [aria-label^="Delete draft"]').length, 0, 'one left: no ×');
  await appDom.closeApp(ctx.dom);
});

test('publishing to Ghost offers "Mark as finished?" and never does it by itself', async function () {
  var ctx = open();
  seedHarbour(ctx);
  var harbour = ctx.App.getState().docs.filter(function (d) { return d.title === 'Harbour'; })[0];
  ctx.App.switchDraft(harbour.id);
  ctx.win.WriteOnPublish.publishToBlog = function () {
    return Promise.resolve({ status: 'published', url: 'https://blog.example/harbour', editorUrl: 'https://blog.example/ghost' });
  };
  ctx.doc.getElementById('sendBlogBtn').click();
  await settle();
  assert.equal(harbour.meta.finished, undefined, 'not by itself');
  toastButton(ctx, 'Mark as finished').click();
  assert.equal(harbour.meta.finished, true);
  await appDom.closeApp(ctx.dom);
});

test('a new draft\'s title is empty with "Untitled draft" as its placeholder, and is called that until named', async function () {
  var ctx = open();
  ctx.App.createNewDraft();
  ctx.doc.getElementById('draftsMenuBtn').click();
  var doc = ctx.App.getDoc();
  assert.equal(doc.title, '', 'nothing is stored as the title');
  assert.equal(doc.blocks[0].variants[0], '');
  var heading = ctx.doc.querySelector('#editorContainer .wo-block[data-type="h1"] .wo-editable');
  assert.equal(heading.textContent, '');
  assert.equal(heading.getAttribute('data-placeholder'), 'Untitled draft');
  var input = ctx.doc.getElementById('docTitleInput');
  assert.equal(input.value, '');
  assert.equal(input.placeholder, 'Untitled draft');
  assert.equal(rowTitles(ctx)[0], 'Untitled draft');
  assert.equal(ctx.App.exportName(doc.title, 'md'), 'untitled-draft.md', 'and so are its exports');
  input.value = 'Harbour lights';
  input.dispatchEvent(new ctx.win.Event('input', { bubbles: true }));
  assert.equal(rowTitles(ctx)[0], 'Harbour lights');
  input.value = '';
  input.dispatchEvent(new ctx.win.Event('input', { bubbles: true }));
  assert.equal(doc.title, '', 'emptied, it is untitled again');
  assert.equal(rowTitles(ctx)[0], 'Untitled draft');
  await appDom.closeApp(ctx.dom);
});

test('an old draft titled "Untitled Draft" opens with an empty title and the placeholder', async function () {
  var seed = open();
  var old = seed.Core.parseWorkingMarkdown('# Untitled Draft\n\nSome words.', { title: 'Untitled Draft' });
  var stored = JSON.stringify({ activeDocId: old.id, docs: [old] });
  await appDom.closeApp(seed.dom);
  var ctx = open({ storage: { [appDom.KEYS.docs]: stored } });
  await settle();
  var doc = ctx.App.getDoc();
  assert.equal(doc.title, '');
  assert.equal(doc.blocks[0].variants[0], '');
  assert.equal(ctx.doc.getElementById('docTitleInput').value, '');
  await appDom.closeApp(ctx.dom);
});

// A new draft starts in its title (stream #259, ED-04 A): the caret is in the heading, and Enter
// there moves to the first paragraph, which is already waiting.

function enter(ctx, target) {
  var ev = new ctx.win.KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true });
  target.dispatchEvent(ev);
  return ev;
}

function caretAtEnd(ctx, editable) {
  var range = ctx.doc.createRange();
  range.selectNodeContents(editable);
  range.collapse(false);
  var sel = ctx.win.getSelection();
  sel.removeAllRanges();
  sel.addRange(range);
}

test('a new draft puts the caret in its title; Enter moves to the first paragraph without adding one', async function () {
  var ctx = open();
  ctx.App.createNewDraft();
  var doc = ctx.App.getDoc();
  var editables = ctx.doc.querySelectorAll('#editorContainer .wo-block .wo-editable');
  assert.equal(ctx.doc.activeElement, editables[0], 'the caret is in the heading');
  assert.equal(ctx.App.getState().activeBlockId, doc.blocks[0].id);

  editables[0].textContent = 'Harbour lights';
  editables[0].dispatchEvent(new ctx.win.Event('input', { bubbles: true }));
  assert.equal(doc.title, 'Harbour lights', 'what is typed first is the title');
  caretAtEnd(ctx, editables[0]);
  var ev = enter(ctx, editables[0]);
  assert.ok(ev.defaultPrevented);
  assert.equal(doc.blocks.length, 2, 'no new paragraph: the empty one below is used');
  assert.equal(ctx.doc.activeElement, ctx.doc.querySelectorAll('#editorContainer .wo-block .wo-editable')[1], 'the caret is in the first paragraph');
  await appDom.closeApp(ctx.dom);
});

test('Enter in a title still splits it, or adds a paragraph, when the one below has words', async function () {
  var ctx = open();
  var draft = ctx.Core.parseWorkingMarkdown('# Harbour\n\nThe boats came home.', { title: 'Harbour' });
  ctx.App.getState().docs.push(draft);
  ctx.App.switchDraft(draft.id);
  var heading = ctx.doc.querySelector('#editorContainer .wo-block .wo-editable');
  heading.focus();
  caretAtEnd(ctx, heading);
  enter(ctx, heading);
  assert.equal(ctx.App.getDoc().blocks.length, 3, 'a new paragraph, as before');

  ctx.App.createNewDraft();
  var fresh = ctx.App.getDoc();
  var title = ctx.doc.querySelector('#editorContainer .wo-block .wo-editable');
  title.textContent = 'Harbour lights';
  title.dispatchEvent(new ctx.win.Event('input', { bubbles: true }));
  var range = ctx.doc.createRange();
  range.setStart(title.firstChild, 7);
  range.collapse(true);
  ctx.win.getSelection().removeAllRanges();
  ctx.win.getSelection().addRange(range);
  enter(ctx, title);
  assert.equal(fresh.blocks.length, 3, 'the caret mid-title: Enter splits it as before');
  assert.equal(fresh.blocks[1].variants[0].trim(), 'lights');
  await appDom.closeApp(ctx.dom);
});
