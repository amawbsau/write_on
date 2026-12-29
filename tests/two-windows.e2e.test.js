'use strict';

// drafti.ng open in two windows at once (ADR 0081), in jsdom: one localStorage and one IndexedDB between
// them (tests/helpers/shared-storage.js, memory-idb.js). No save writes over another window's words, a
// draft changed in both is kept twice and once told, an idle window follows, and the page being written
// in doesn't move. In any order, at random: tests/windows-any-order.test.js. Real tabs:
// tests/two-windows.journey.test.js.
var test = require('node:test');
var assert = require('node:assert/strict');
var appDom = require('./helpers/app-dom.js');
var memoryIdb = require('./helpers/memory-idb.js').memoryIdb;
var sharedStorage = require('./helpers/shared-storage.js').sharedStorage;
var fakeServer = require('./helpers/fake-drafts-server.js').fakeServer;
var core = require('../src/core.js');

var DOCS = appDom.KEYS.docs;
var FOLLOWED = 700; // an idle window follows 0.4 s after the other's last save

function pause(ms) { return new Promise(function (r) { setTimeout(r, ms); }); }

function draft(id, words, more) {
  var doc = core.createDocument({ id: id, title: id, updatedAt: 5, blocks: [
    { id: id + '-0', type: 'h1', variants: [id], activeVariant: 0 }, { id: id + '-1', type: 'p', variants: [words], activeVariant: 0 }] });
  return Object.assign(doc, { createdAt: 1, editedAt: 5 }, more);
}

/** What the windows share: the stored drafts, in both copies. */
function place(drafts, options) {
  var raw = JSON.stringify({ activeDocId: drafts[0].id, docs: drafts });
  var data = {};
  data[DOCS] = raw;
  var idb = memoryIdb();
  idb.data.set(DOCS, raw);
  return { shared: sharedStorage(Object.assign({ data: data }, options)), idb: idb, windows: [] };
}

async function open(at, options) {
  var opts = options || {};
  var ctx = appDom.open(Object.assign({}, opts, { beforeParse: function (win) {
    at.shared.install(win);
    if (at.idb) at.idb.install(win);
    if (opts.beforeParse) opts.beforeParse(win);
  } }));
  ctx.state = ctx.App.getState();
  at.windows.push(ctx);
  await ctx.state.recoveryReady;
  await ctx.state.snapshotsReady;
  return ctx;
}

async function two(drafts, options) {
  var at = place(drafts || [draft('Harbour', 'The boats.'), draft('Quay', 'The quay.')], options);
  return { at: at, a: await open(at), b: await open(at) };
}

async function close(at) {
  for (var i = 0; i < at.windows.length; i += 1) {
    await at.windows[i].state.snapshotQueue;
    await appDom.closeApp(at.windows[i].dom);
    at.shared.leave(at.windows[i].win);
  }
}

function text(doc) { return doc.blocks.map(function (b) { return b.variants[b.activeVariant]; }).join(' | '); }
function here(ctx) { return Array.from(ctx.state.docs, text).sort(); }
function stored(at) { return JSON.parse(at.shared.data[DOCS]).docs; }
function storedTexts(at) { return stored(at).map(text).sort(); }
function backup(at) { return JSON.parse(at.idb.data.get(DOCS)).docs.map(text).sort(); }
function byTitle(ctx, id) { return ctx.state.docs.filter(function (d) { return d.id === id; })[0]; }
function toasts(ctx) { return Array.from(ctx.doc.querySelectorAll('#toastContainer .wo-toast')).map(function (n) { return n.firstChild.textContent; }); }
function page(ctx) { return Array.from(ctx.doc.querySelectorAll('#editorContainer .wo-editable')).map(function (n) { return n.textContent; }).join(' | '); }

/** Typed on the page's first paragraph as a browser does it: an Undo step, the words in the field, then its input event. */
function type(ctx, words) {
  ctx.App.formatDocumentTypography(); // an Undo step, as an edit makes
  var editable = ctx.doc.querySelectorAll('#editorContainer .wo-editable')[1];
  editable.focus();
  editable.textContent = words;
  ctx.win.getSelection().collapse(editable.firstChild, words.length);
  editable.dispatchEvent(new ctx.win.Event('input', { bubbles: true }));
  return editable;
}

async function write(ctx, words) {
  type(ctx, words);
  await ctx.App.saveNow();
}

/* Saving safely -------------------------------------------------------------------------------- */

test('different drafts written in two windows at the same time: both are kept, in both copies and both windows', async function () {
  var w = await two();
  w.b.App.switchDraft('Quay');
  type(w.a, 'Written in A.');
  type(w.b, 'Written in B.');
  await Promise.all([w.a.App.saveNow(), w.b.App.saveNow()]);
  var both = ['Harbour | Written in A.', 'Quay | Written in B.'];
  assert.deepEqual(storedTexts(w.at), both);
  await pause(FOLLOWED);
  assert.deepEqual([here(w.a), here(w.b), backup(w.at)], [both, both, both]);
  assert.deepEqual([w.a.App.getDoc().id, w.b.App.getDoc().id], ['Harbour', 'Quay'], 'each window shows the draft it showed');
  assert.deepEqual(toasts(w.a).concat(toasts(w.b)).filter(function (t) { return /two windows/.test(t); }), [], 'nothing to tell');
  await close(w.at);
});

test('the same draft written in both: both versions are kept, told once, and writing on makes no more copies', async function () {
  var w = await two();
  type(w.a, 'The boats, says A.');
  var typed = type(w.b, 'The boats, says B.');
  await w.a.App.saveNow();
  await w.b.App.saveNow();
  var mine = w.b.App.getDoc();
  assert.notEqual(mine.id, 'Harbour', 'B goes on in a draft of its own');
  assert.equal(text(mine), 'Harbour | The boats, says B.');
  assert.ok(w.b.doc.contains(typed) && w.b.doc.activeElement === typed, 'on the same page, the caret where it was');
  assert.equal(w.b.win.getSelection().focusOffset, 'The boats, says B.'.length);
  assert.deepEqual(toasts(w.b).filter(function (t) { return /two windows/.test(t); }), ['Changed in two windows, so both versions are in the Library: Harbour. You are writing in your own.']);
  for (var turn = 0; turn < 3; turn += 1) {
    await write(w.a, 'The boats, says A. ' + turn);
    await write(w.b, 'The boats, says B. ' + turn);
  }
  await pause(FOLLOWED);
  assert.deepEqual(storedTexts(w.at), ['Harbour | The boats, says A. 2', 'Harbour | The boats, says B. 2', 'Quay | The quay.']);
  assert.deepEqual([here(w.a), here(w.b), backup(w.at)], [storedTexts(w.at), storedTexts(w.at), storedTexts(w.at)]);
  assert.equal(toasts(w.a).concat(toasts(w.b)).filter(function (t) { return /two windows/.test(t); }).length, 1, 'told once');
  await close(w.at);
});

test('after a draft is kept twice, Undo in the window that moved takes back its own words', async function () {
  var w = await two();
  type(w.b, 'B’s first words.');
  await write(w.a, 'A’s words.');
  await w.b.App.saveNow();
  var id = w.b.App.getDoc().id;
  assert.notEqual(id, 'Harbour');
  w.b.App.performUndo();
  assert.equal(w.b.App.getDoc().id, id);
  assert.equal(text(w.b.App.getDoc()), 'Harbour | The boats.');
  assert.equal(text(byTitle(w.b, 'Harbour')), 'Harbour | A’s words.', 'A’s are not touched');
  await close(w.at);
});

test('a new draft, a folder, finished, deleted, restored and deleted for good are not undone by the other window’s next save', async function () {
  var w = await two([draft('Harbour', 'The boats.'), draft('Quay', 'The quay.'), draft('Mole', 'The mole.'), draft('Pier', 'The pier.')]);
  w.a.App.createNewDraft();
  await write(w.a, 'New in A.');
  byTitle(w.a, 'Quay').meta.folder = 'Coast';
  w.a.App.markDraftFinished('Mole');
  w.a.App.removeDraft('Pier');
  await write(w.b, 'The boats, in B.');
  function list(id) { var m = stored(w.at).filter(function (d) { return d.id === id; })[0].meta; return [m.folder, m.finished, Boolean(m.deletedAt)]; }
  assert.deepEqual([list('Quay'), list('Mole'), list('Pier')], [['Coast', undefined, false], [undefined, true, false], [undefined, undefined, true]]);
  assert.ok(storedTexts(w.at).indexOf(' | New in A.') !== -1);
  await pause(FOLLOWED);
  w.b.App.restoreDraft('Pier');
  w.b.App.moveDraftBack('Mole');
  await write(w.a, 'New in A, and more.');
  assert.deepEqual([list('Mole'), list('Pier')], [[undefined, undefined, false], [undefined, undefined, false]]);
  w.a.App.deleteDraft('Pier');
  await write(w.b, 'The boats, in B again.');
  await write(w.a, 'New in A, the end.');
  assert.deepEqual(storedTexts(w.at), [' | New in A, the end.', 'Harbour | The boats, in B again.', 'Mole | The mole.', 'Quay | The quay.']);
  assert.deepEqual(backup(w.at), storedTexts(w.at));
  await close(w.at);
});

test('a window that is closed as another saves loses nothing: its last words are only in localStorage', async function () {
  var w = await two();
  w.b.App.switchDraft('Quay');
  await w.b.App.saveNow();
  type(w.a, 'The last words of A.');
  w.a.win.dispatchEvent(new w.a.win.Event('pagehide'));
  await write(w.b, 'Written in B.');
  assert.deepEqual(storedTexts(w.at), ['Harbour | The last words of A.', 'Quay | Written in B.']);
  // And with nobody saving after it, the window left brings the recovery copy up to it.
  var closing = JSON.parse(w.at.shared.data[DOCS]);
  closing.docs[0].blocks[1].variants[0] += ' The very last.';
  closing.docs[0].editedAt = closing.docs[0].updatedAt = Date.now() + 1000;
  w.a.win.localStorage.setItem(DOCS, JSON.stringify(closing));
  w.at.shared.leave(w.a.win);
  await pause(FOLLOWED);
  assert.deepEqual(backup(w.at), storedTexts(w.at));
  assert.match(backup(w.at)[0], /The very last/);
  await close(w.at);
});

test('localStorage full: the windows meet in the recovery copy, and neither’s words are lost', async function () {
  var w = await two();
  w.at.shared.limit = 10;
  w.b.App.switchDraft('Quay');
  await write(w.a, 'Written in A.');
  await write(w.b, 'Written in B.');
  await write(w.a, 'Written in A, and on.');
  assert.deepEqual(backup(w.at), ['Harbour | Written in A, and on.', 'Quay | Written in B.']);
  await write(w.a, 'Written in A, the end.');
  w.b.win.dispatchEvent(new w.b.win.Event('focus'));
  await pause(60);
  assert.deepEqual(here(w.b), ['Harbour | Written in A, the end.', 'Quay | Written in B.'], 'and B has them when the writer comes back to it');
  await close(w.at);
});

test('a save that fails everywhere claims nothing: the words are still saved by the next', async function () {
  var w = await two();
  w.at.shared.limit = 10;
  w.at.idb.failWrites = true;
  type(w.a, 'Hard to save.');
  assert.equal(await w.a.App.saveNow(), false);
  w.at.shared.limit = Infinity;
  w.at.idb.failWrites = false;
  w.b.App.switchDraft('Quay');
  await write(w.b, 'Written in B.');
  await pause(FOLLOWED);
  await w.a.App.saveNow();
  assert.deepEqual(storedTexts(w.at), ['Harbour | Hard to save.', 'Quay | Written in B.']);
  await close(w.at);
});

test('without IndexedDB, localStorage alone keeps both windows’ words', async function () {
  var at = place([draft('Harbour', 'The boats.'), draft('Quay', 'The quay.')]);
  at.idb = null;
  var a = await open(at);
  var b = await open(at);
  b.App.switchDraft('Quay');
  await write(a, 'Written in A.');
  await write(b, 'Written in B.');
  assert.deepEqual(storedTexts(at), ['Harbour | Written in A.', 'Quay | Written in B.']);
  await close(at);
});

test('the writer goes to the other window straight after a word: it is saved at once, and is there before they type', async function () {
  var w = await two();
  type(w.a, 'The boats, from A.');
  w.a.win.dispatchEvent(new w.a.win.Event('blur'));
  w.b.win.dispatchEvent(new w.b.win.Event('focus'));
  assert.match(page(w.b), /from A/);
  w.a.win.dispatchEvent(new w.a.win.Event('blur'));
  await close(w.at);
});

/* An idle window follows ------------------------------------------------------------------------ */

/** The typing's own delayed save has been made: saveNow() doesn't call it off, so it may still be to come. */
async function savedTyping(ctx) {
  while (ctx.state.dirtySaveTimer) await pause(10);
}

test('an idle window shows what the other saved, keeps its draft, focus and caret, and saves nothing itself', async function () {
  var w = await two();
  var editable = w.b.doc.querySelectorAll('#editorContainer .wo-editable')[1];
  editable.focus();
  w.b.win.getSelection().collapse(editable.firstChild, 3);
  await write(w.a, 'The boats came in.');
  await savedTyping(w.a); // counted below: every write of A's, so that one more is B's
  var writes = w.at.shared.writes[DOCS];
  await pause(FOLLOWED);
  assert.match(page(w.b), /The boats came in\./);
  var now = w.b.doc.querySelectorAll('#editorContainer .wo-editable')[1];
  assert.equal(w.b.doc.activeElement, now, 'the caret is in the same paragraph');
  assert.equal(w.b.win.getSelection().focusOffset, 3);
  assert.equal(w.at.shared.writes[DOCS], writes);
  assert.equal(w.b.App.getWritingLog().days ? JSON.stringify(w.b.App.getWritingLog()) : '', JSON.stringify(w.a.App.getWritingLog()), 'the words count once');
  await close(w.at);
});

test('a phone’s Library menu stays open, and the keyboard stays on a draft’s row, while another window’s words come in', async function () {
  var w = await two();
  var d = w.b.doc;
  d.getElementById('draftsMenuBtn').click();
  d.getElementById('libraryMoreBtn').click();
  var entry = d.activeElement;
  assert.equal(entry.id, 'backupDraftsBtn');
  await write(w.a, 'From A.');
  await pause(FOLLOWED);
  assert.match(page(w.b), /From A\./);
  assert.ok(d.getElementById('draftsBackup').classList.contains('is-open'));
  assert.equal(d.activeElement, entry, 'the same button, not drawn again');
  d.querySelector('[aria-label="Delete draft Quay"]').focus();
  await write(w.a, 'From A, more.');
  await pause(FOLLOWED);
  assert.equal(d.activeElement.getAttribute('aria-label'), 'Delete draft Quay');
  await close(w.at);
});

test('Undo in a window that followed doesn’t bring its older draft back over the other’s words', async function () {
  var w = await two();
  await write(w.b, 'The boats, from B.');
  await pause(FOLLOWED);
  await write(w.a, 'The boats, from B, then A.');
  await pause(FOLLOWED);
  assert.match(page(w.b), /then A/);
  w.b.App.performUndo();
  assert.equal(text(w.b.App.getDoc()), 'Harbour | The boats, from B, then A.');
  await close(w.at);
});

test('a draft finished in one window is read-only in the other, and what was being typed there is a draft of its own', async function () {
  var w = await two();
  w.a.App.markDraftFinished('Harbour');
  await pause(FOLLOWED);
  assert.ok(w.b.doc.documentElement.classList.contains('wo-finished-page'));
  w.a.App.moveDraftBack('Harbour');
  await pause(FOLLOWED);
  assert.ok(!w.b.doc.documentElement.classList.contains('wo-finished-page'));
  type(w.b, 'Still writing.');
  w.a.App.markDraftFinished('Harbour');
  await w.b.App.saveNow();
  assert.deepEqual(stored(w.at).map(function (d) { return text(d) + (d.meta.finished ? ' (finished)' : ''); }).sort(), ['Harbour | Still writing.', 'Harbour | The boats. (finished)', 'Quay | The quay.']);
  assert.equal(w.b.App.getDoc().meta.finished, undefined);
  await close(w.at);
});

test('the draft shown, deleted in the other window: another is shown, and it says why', async function () {
  var w = await two();
  w.a.App.removeDraft('Harbour');
  await pause(FOLLOWED);
  assert.equal(w.b.App.getDoc().id, 'Quay');
  assert.ok(toasts(w.b).indexOf('The draft shown here was deleted in another window.') !== -1);
  await close(w.at);
});

test('Source open in one window: the other’s words are stored and wait; left unchanged they show, changed both are kept', async function () {
  var w = await two();
  w.b.App.toggleSourceMode();
  await write(w.a, 'From A.');
  await pause(FOLLOWED);
  assert.match(w.b.doc.getElementById('sourceTextarea').value, /The boats\./);
  await w.b.App.saveNow();
  assert.deepEqual(storedTexts(w.at), ['Harbour | From A.', 'Quay | The quay.'], 'B’s save has A’s words, not its own older ones');
  w.b.App.toggleSourceMode();
  await pause(1200);
  assert.match(page(w.b), /From A\./);
  w.b.App.toggleSourceMode();
  await write(w.a, 'From A again.');
  await pause(FOLLOWED);
  w.b.doc.getElementById('sourceTextarea').value = '# Harbour\n\nTyped in Source.\n';
  w.b.App.toggleSourceMode();
  await w.b.App.saveNow();
  assert.deepEqual(storedTexts(w.at), ['Harbour | From A again.', 'Harbour | Typed in Source.', 'Quay | The quay.']);
  await close(w.at);
});

test('read aloud in one window: the other’s words wait while it reads, and come in once it stops', async function () {
  var w = await two();
  w.b.App.startEarPass();
  await write(w.a, 'From A.');
  await pause(FOLLOWED);
  assert.match(page(w.b), /The boats\./);
  w.b.App.stopEarPass();
  await pause(1200);
  assert.match(page(w.b), /From A\./);
  await close(w.at);
});

test('read aloud goes on where the draft it reads only takes a new id, its stumbles with it', async function () {
  var w = await two();
  w.b.App.startEarPass();
  w.b.App.dropEarStumble();
  type(w.b, 'From B.');
  await write(w.a, 'From A.');
  await w.b.App.saveNow();
  var id = w.b.state.activeDocId;
  assert.notEqual(id, 'Harbour', 'B’s version is kept apart');
  assert.equal(w.b.state.earState.active, true);
  assert.equal(w.b.state.earState.docId, id);
  assert.deepEqual(Object.keys(w.b.state.keptStumbles), [id]);
  w.b.App.stopEarPass();
  await close(w.at);
});

test('read aloud: the draft deleted in the other window waits too, and another is shown once it stops', async function () {
  var w = await two();
  w.b.App.startEarPass();
  w.a.App.switchDraft('Quay');
  w.a.state.docs.filter(function (d) { return d.id === 'Harbour'; })[0].meta.deletedAt = Date.now();
  await w.a.App.saveNow();
  await pause(FOLLOWED);
  assert.equal(w.b.state.activeDocId, 'Harbour');
  w.b.App.stopEarPass();
  await pause(1200);
  assert.equal(w.b.state.activeDocId, 'Quay');
  assert.equal(w.b.state.earState.active, false);
  await close(w.at);
});

/* Settings, the log and the account ------------------------------------------------------------- */

test('settings: each window stores what was changed in it; a folder and a shelf added in both are kept', async function () {
  var w = await two();
  function save(ctx, change) { change(ctx.state.settings); ctx.doc.getElementById('settingFontSize').dispatchEvent(new ctx.win.Event('input', { bubbles: true })); }
  save(w.a, function (s) { s.theme = 'sepia'; s.draftFolders = ['Coast']; });
  w.a.App.toggleMinimalChrome();
  w.b.state.settings.draftFolders = w.b.state.settings.draftFolders.concat('Shed');
  w.b.App.toggleMinimalChrome();
  w.b.App.toggleMinimalChrome();
  await pause(50);
  var kept = JSON.parse(w.at.shared.data[appDom.KEYS.settings]);
  assert.equal(kept.theme, 'sepia', 'B did not put its own theme back');
  assert.deepEqual(kept.draftFolders, ['Coast', 'Shed']);
  assert.deepEqual([Array.from(w.a.state.settings.draftFolders), Array.from(w.b.state.settings.draftFolders)], [['Coast', 'Shed'], ['Coast', 'Shed']]);
  assert.notEqual(w.b.state.settings.theme, 'sepia', 'and how B looks doesn’t change under the writer');
  await close(w.at);
});

/** The browser's locks between the windows: one holder at a time. */
function locks() {
  var tail = Promise.resolve();
  return { request: function (name, work) { return (tail = tail.then(work, work)); } };
}

test('signed in, two windows syncing at once send each draft once, never an older one, and a deletion in either is sent', async function () {
  var server = fakeServer({ id: 'u1', name: 'Writer', admin: false });
  var one = locks();
  var at = place([draft('Harbour', 'The boats.'), draft('Quay', 'The quay.')]);
  function signedIn(win) {
    win.fetch = server.fetch;
    Object.defineProperty(win.navigator, 'locks', { value: one });
  }
  var a = await open(at, { beforeParse: signedIn });
  var b = await open(at, { beforeParse: signedIn });
  await Promise.all([a.state.accountReady, b.state.accountReady]);
  await Promise.all([a.App.syncNow(), b.App.syncNow()]);
  assert.equal(server.texts().length, 2, 'each once');
  await write(a, 'The boats, and more.');
  await a.App.syncNow();
  await b.App.syncNow();
  assert.ok(server.texts().some(function (t) { return /and more/.test(t); }));
  assert.equal(server.texts().length, 2);
  assert.deepEqual(here(b), ['Harbour | The boats, and more.', 'Quay | The quay.']);
  await Promise.all([a.App.syncNow(), (async function () { b.App.deleteDraft('Quay'); await b.App.syncNow(); })()]);
  await a.App.syncNow();
  assert.equal(server.texts().length, 1, 'and stays deleted');
  assert.deepEqual([here(a), here(b)], [['Harbour | The boats, and more.'], ['Harbour | The boats, and more.']]);
  await close(at);
});

/* Where the browser's storage is refused --------------------------------------------------------- */

/** As in Scriptable's web view, a page with no address of its own: storage, channels and locks throw when touched. */
function refused(win) {
  function refuse() { throw new win.DOMException('The operation is insecure.', 'SecurityError'); }
  Object.defineProperty(win, 'localStorage', { get: refuse });
  win.BroadcastChannel = refuse;
  Object.defineProperty(win.navigator, 'locks', { get: refuse });
  win.indexedDB = { open: refuse };
}

test('on Scriptable with storage refused, the page opens on its drafts, and a save and a setting both reach its store', async function () {
  var saves = [];
  var errors = [];
  var ctx = appDom.open({ beforeParse: function (win) {
    refused(win);
    win.addEventListener('error', function (ev) { errors.push(ev.message); });
    win.__WRITE_ON_SCRIPTABLE_BOOT__ = { activeDocId: 'Harbour', docs: [draft('Harbour', 'The boats.')], settings: { theme: 'sepia' } };
    win.scriptableAPI = { saveState: function (kept) { saves.push(JSON.parse(JSON.stringify(kept))); return Promise.resolve(true); } };
  } });
  assert.equal(ctx.doc.documentElement.getAttribute('data-booted'), 'true');
  assert.match(page(ctx), /The boats\./);
  type(ctx, 'The boats came in.');
  assert.equal(await ctx.App.saveNow(), true);
  assert.equal(text(saves[saves.length - 1].docs[0]), 'Harbour | The boats came in.');
  assert.match(ctx.doc.getElementById('saveStatus').textContent, /^Saved/);
  var chrome = saves[saves.length - 1].settings.chrome;
  ctx.App.toggleMinimalChrome();
  assert.notEqual(saves[saves.length - 1].settings.chrome, chrome);
  assert.deepEqual(errors, []);
  await appDom.closeApp(ctx.dom);
});

test('with storage refused and no other store, the page still opens and says that the save failed', async function () {
  var ctx = appDom.open({ beforeParse: refused });
  assert.equal(ctx.doc.documentElement.getAttribute('data-booted'), 'true');
  type(ctx, 'Nowhere to keep it.');
  assert.equal(await ctx.App.saveNow(), false);
  assert.match(ctx.doc.getElementById('saveStatus').textContent, /Save failed/);
  ctx.win.close();
});

test('locks refused: the sync goes on without them', async function () {
  var server = fakeServer({ id: 'u1', name: 'Writer', admin: false });
  var at = place([draft('Harbour', 'The boats.')]);
  var ctx = await open(at, { beforeParse: function (win) {
    win.fetch = server.fetch;
    Object.defineProperty(win.navigator, 'locks', { value: { request: function () { return Promise.reject(new Error('SecurityError')); } } });
  } });
  await ctx.state.accountReady;
  await ctx.App.syncNow();
  assert.equal(server.texts().length, 1);
  await close(at);
});
