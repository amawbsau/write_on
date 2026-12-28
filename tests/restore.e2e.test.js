'use strict';

// "Restore from a backup…" at the Library's foot, beside "Back up all drafts" (stream #259, slice
// Q4; the owner's OQ-25), in jsdom on one shared page: a backup's .zip, or a draft's .md with its
// .sources.json, brings a draft back with its cards as a new draft; a .sources.json alone adds its
// cards to the draft on the page; nothing is replaced, and Undo takes it all back. The zip's
// reader: bytes.test.js. The plan and the words: drafts.test.js. A real browser with empty
// storage: source-cards.journey.test.js.
var test = require('node:test');
var assert = require('node:assert/strict');
var appDom = require('./helpers/app-dom.js');
var Bytes = require('../src/bytes.js');

var ctx;
var zip; // the backup made in the first test
var ESSAY = '# Essay on walking\n\nA first paragraph about the towpath.\n';

test.before(async function () {
  ctx = appDom.open();
  await appDom.settle(ctx);
});
test.after(async function () { await appDom.closeApp(ctx.dom); });

function $(id) { return ctx.doc.getElementById(id); }
function state() { return ctx.App.getState(); }
function activeDoc() { return state().docs.filter(function (d) { return d.id === state().activeDocId; })[0]; }
function titles() { return state().docs.map(function (d) { return d.title; }); }
function toast() { var all = ctx.doc.querySelectorAll('.wo-toast'); return all[all.length - 1]; }
function said() { return toast().firstChild.textContent; }
function undo() { return toast().querySelector('button'); }
function cardsOf(doc) { return Array.from(ctx.win.WriteOnSourceCards.read(doc).cards, function (c) { return c.excerpt; }); }
function file(name, data) { return new ctx.win.File([data], name); }

async function choose(files) {
  var input = $('restoreBackupInput');
  Object.defineProperty(input, 'files', { value: files, configurable: true });
  input.dispatchEvent(new ctx.win.Event('change', { bubbles: true }));
  await new Promise(function (resolve) { setTimeout(resolve, 80); });
}

function essayWithCards() {
  var Cards = ctx.win.WriteOnSourceCards;
  var doc = ctx.Core.parseWorkingMarkdown(ESSAY);
  ctx.win.WriteOnFolders.moveTo(doc, 'Walks');
  ctx.win.WriteOnTags.addTo(doc, 'towpath, draft');
  var source = { title: 'Wanderlust', author: 'Rebecca Solnit', year: '2000', url: '' };
  Cards.add(doc, { excerpt: 'Walking keeps the body busy.', page: '14', note: 'For the opening', sourceId: '', source: source }, 1, ctx.Core.nextId);
  Cards.add(doc, { excerpt: 'A city walked through.', page: '', note: '', sourceId: Cards.read(doc).sources[0].id, source: source }, 2, ctx.Core.nextId);
  return doc;
}

test('the Library\'s foot has "Restore from a backup…" beside "Back up all drafts", and it asks for files', function () {
  var foot = $('backupDraftsBtn').parentNode;
  assert.equal($('restoreBackupBtn').parentNode, foot);
  assert.equal($('restoreBackupBtn').textContent, 'Restore from a backup\u2026');
  assert.match($('restoreBackupBtn').title, /Nothing here is replaced/);
  assert.equal($('restoreBackupInput').multiple, true);
  var asked = 0;
  $('restoreBackupInput').click = function () { asked += 1; };
  $('restoreBackupBtn').click();
  assert.equal(asked, 1);
});

test('a backup\'s .zip brings a lost draft back as a new draft with its cards, folder and tags; drafts still here are not made twice', async function () {
  var essay = essayWithCards();
  state().docs.unshift(essay);
  var was = state().activeDocId;
  var count = state().docs.length;
  $('backupDraftsBtn').click();
  await appDom.settle(ctx);
  zip = ctx.App.getLastExport().data;
  assert.deepEqual(Bytes.readStoredZip(zip).map(function (f) { return f.name; }).filter(function (n) { return /essay/.test(n); }), ['Walks/essay-on-walking.md', 'Walks/essay-on-walking.sources.json']);
  ctx.App.deleteDraft(essay.id);
  assert.equal(titles().indexOf('Essay on walking'), -1);

  await choose([file('write-on-drafts-2026-12-25.zip', zip)]);
  assert.equal(said(), 'Restored \u201cEssay on walking\u201d with 2 cards \u00b7 ' + (count - 1) + (count === 2 ? ' was' : ' were') + ' already here');
  assert.equal(state().docs.length, count);
  var back = activeDoc();
  assert.equal(back.title, 'Essay on walking', 'the one draft recovered is on the page');
  assert.notEqual(back.id, essay.id, 'a new draft');
  assert.deepEqual(cardsOf(back), ['Walking keeps the body busy.', 'A city walked through.']);
  assert.equal(ctx.win.WriteOnSourceCards.read(back).sources.length, 1);
  assert.equal(back.meta.folder, 'Walks');
  assert.deepEqual(Array.from(back.meta.tags), ['towpath', 'draft']);
  assert.match($('editorContainer').textContent, /A first paragraph about the towpath/);
  await appDom.settle(ctx);
  assert.match(ctx.win.localStorage.getItem(appDom.KEYS.docs), /A city walked through/, 'stored');

  undo().click();
  assert.equal(titles().indexOf('Essay on walking'), -1, 'Undo takes the restored draft away');
  assert.equal(state().activeDocId, was, 'and shows the draft that was on the page');
  assert.equal(state().docs.length, count - 1);
});

test('the same backup twice makes nothing twice, and says so with no Undo', async function () {
  await choose([file('backup.zip', zip)]);
  assert.match(said(), /^Restored \u201cEssay on walking\u201d with 2 cards/);
  var count = state().docs.length;
  await choose([file('backup.zip', zip)]);
  assert.equal(said(), 'Everything in that backup is already here');
  assert.equal(undo(), null);
  assert.equal(state().docs.length, count);
});

test('a draft here whose cards were lost gets them from the backup; nothing of it is replaced', async function () {
  var essay = activeDoc();
  delete essay.meta.sourceCards;
  await choose([file('backup.zip', zip)]);
  assert.match(said(), /^Added 2 cards to \u201cEssay on walking\u201d/);
  assert.equal(cardsOf(essay).length, 2);
  // The page's Undo puts another object in a draft's place: the message's Undo finds the draft again.
  var docs = state().docs;
  var later = JSON.parse(JSON.stringify(essay));
  docs[docs.indexOf(essay)] = later;
  undo().click();
  assert.equal(cardsOf(later).length, 0, 'Undo takes the cards out again');
  assert.equal('sourceCards' in later.meta, false);
});

test('a backup made by 1.0.0 with ## alone in it is known for the draft here, not made twice', async function () {
  var here = ctx.Core.createDocument({ title: 'Signs', blocks: [ctx.Core.createBlock('h1', ['Signs']), ctx.Core.createBlock('p', ['##'])] });
  state().docs.unshift(here);
  var count = state().docs.length;
  await choose([file('signs.md', '# Signs\n\n##\n')]);
  assert.equal(said(), 'Everything in that backup is already here');
  assert.equal(state().docs.length, count);
  await choose([file('signs.md', ctx.Core.serializeWorkingMarkdown(here))]);
  assert.equal(state().docs.length, count, 'nor from a backup made now');
  state().docs.splice(state().docs.indexOf(here), 1);
});

test('a draft\'s .md and its .sources.json chosen together come back as one draft; several drafts are counted', async function () {
  var sources = Bytes.text(Bytes.readStoredZip(zip).filter(function (f) { return /sources\.json$/.test(f.name); })[0].data);
  var count = state().docs.length;
  var was = state().activeDocId;
  await choose([file('canal.sources.json', sources), file('canal.md', '# The canal\n\nSlow water.\n')]);
  assert.equal(said(), 'Restored \u201cThe canal\u201d with 2 cards');
  assert.equal(activeDoc().title, 'The canal');
  assert.equal(cardsOf(activeDoc()).length, 2);
  assert.equal(activeDoc().meta.folder, undefined, 'files chosen by hand have no folder');
  undo().click();
  assert.equal(state().docs.length, count);

  await choose([file('one.md', '# One\n\nFirst.\n'), file('two.md', '# Two\n\nSecond.\n'), file('two.sources.json', sources), file('notes.txt', 'x')]);
  assert.equal(said(), 'Restored 2 drafts and 2 cards');
  assert.equal(state().activeDocId, was, 'with several, the page stays where it was');
  assert.equal(state().docs.length, count + 2);
  undo().click();
  assert.equal(state().docs.length, count);
  assert.equal(state().activeDocId, was);
});

test('a .sources.json chosen alone adds its cards to the draft on the page, and says which', async function () {
  var sources = Bytes.text(Bytes.readStoredZip(zip).filter(function (f) { return /sources\.json$/.test(f.name); })[0].data);
  var fresh = ctx.Core.parseWorkingMarkdown('# Opened by hand\n\nFrom the backup\'s .md.\n');
  state().docs.unshift(fresh);
  ctx.App.switchDraft(fresh.id);
  $('sourcesToggleBtn').click();
  await choose([file('essay-on-walking.sources.json', sources)]);
  assert.equal(said(), 'Added 2 cards to \u201cOpened by hand\u201d');
  assert.equal(ctx.doc.querySelectorAll('#sourceCardsList .wo-source-card').length, 2, 'the open panel shows them');
  assert.equal($('sourcesBadge').textContent, '2');
  await choose([file('essay-on-walking.sources.json', sources)]);
  assert.equal(said(), 'Everything in that backup is already here');
  assert.equal(cardsOf(fresh).length, 2);
  $('closeOverflowBtn').click();
});

test('what is not a backup is refused and said: a file that is no zip, cards that are not cards, a compressed zip, nothing chosen', async function () {
  var count = state().docs.length;
  await choose([file('holiday.zip', 'not a zip at all')]);
  assert.equal(said(), 'Nothing was restored \u00b7 1 file could not be read');
  await choose([file('essay.sources.json', '{"sources":[],"cards":"all of them"}')]);
  assert.equal(said(), 'Nothing was restored \u00b7 1 file could not be read');
  await choose([file('later.md', '# Later\n\nKept.\n'), file('later.sources.json', 'nonsense')]);
  assert.equal(said(), 'Restored \u201cLater\u201d \u00b7 1 file could not be read', 'the draft comes back without the cards that could not be read');
  undo().click();

  var squeezed = Bytes.buildStoredZip([{ name: 'a.md', data: '# A\n' }, { name: 'picture.png', data: 'x' }]);
  var view = new DataView(squeezed.buffer);
  view.setUint16(view.getUint32(squeezed.length - 22 + 16, true) + 10, 8, true);
  await choose([file('made-elsewhere.zip', squeezed)]);
  assert.equal(said(), 'Nothing was restored \u00b7 That .zip was compressed by another program: unzip it and choose the files inside');

  await choose([file('picture.png', 'x')]);
  assert.match(said(), /^Nothing to restore there: choose a backup\u2019s .zip/);
  // A new message goes last. They aren't counted: an earlier one may reach the end of its time meanwhile.
  var last = toast();
  await choose([]);
  assert.ok(toast() === last, 'a cancelled choice says nothing');
  assert.equal(state().docs.length, count);
});

test('a file too large to be a backup of drafts is not read', async function () {
  var big = file('huge.md', '# Huge\n');
  Object.defineProperty(big, 'size', { value: 200000001 });
  await choose([big]);
  assert.equal(said(), 'Nothing was restored \u00b7 1 file could not be read');
});

/* Settings › Library & backup: the same control, a second way in (slice Q8) ------------------ */

function settingsOpen() { return !$('settingsModal').classList.contains('wo-hidden'); }

test('Settings › Library & backup has the same "Restore from a backup…" beside its "Back up all drafts", asking through the same picker', function () {
  var mine = $('settingsRestoreBtn');
  assert.equal(mine.parentNode, $('settingsBackupBtn').parentNode);
  assert.equal(mine.previousElementSibling, $('settingsBackupBtn'));
  assert.equal(mine.closest('[role="tabpanel"]').id, 'settingsPanel-drafts');
  assert.equal(mine.textContent, $('restoreBackupBtn').textContent, 'the same words');
  assert.equal(mine.title, $('restoreBackupBtn').title);
  assert.equal(mine.type, 'button');
  assert.equal(ctx.doc.querySelectorAll('input[type="file"][accept*=".zip"]').length, 1, 'one picker for both');
  var asked = 0;
  $('restoreBackupInput').click = function () { asked += 1; };
  mine.click();
  assert.equal(asked, 1);
});

test('from Settings: a picker closed with nothing chosen leaves Settings open; a restore closes it, with the same message and Undo', async function () {
  $('settingsBtn').focus(); // as a press does in a browser
  $('settingsBtn').click();
  assert.equal(settingsOpen(), true);
  var before = titles().length;
  $('settingsRestoreBtn').click();
  await choose([]);
  assert.equal(settingsOpen(), true, 'nothing chosen: Settings stays');
  assert.equal(titles().length, before);

  $('settingsRestoreBtn').click();
  await choose([file('the-weir.md', '# The weir\n\nWhite water under the footbridge.\n')]);
  assert.equal(settingsOpen(), false, 'restored: Settings is closed, so the draft and the message are seen');
  assert.equal(said(), 'Restored \u201cThe weir\u201d');
  assert.equal(activeDoc().title, 'The weir');
  assert.equal(ctx.doc.activeElement, $('settingsBtn'), 'the focus is back where Settings was opened from');
  undo().click();
  assert.equal(titles().length, before);
  assert.equal(titles().indexOf('The weir'), -1);
});

test('from Settings: a file that cannot be read says so and closes Settings too; the Library\'s own button closes nothing it did not open', async function () {
  $('settingsBtn').click();
  $('settingsRestoreBtn').click();
  await choose([file('notes.txt', 'not a backup')]);
  assert.equal(settingsOpen(), false);
  assert.match(said(), /could not be read|backup/i);
  await choose([file('the-pound.md', '# The pound\n\nStill water between two locks.\n')]);
  assert.equal(said(), 'Restored \u201cThe pound\u201d');
  assert.equal(settingsOpen(), false);
});
