'use strict';

// Source keeps the draft (stream #188, `source-keeps`): opened and closed it changes nothing, and
// text changed there, or a file loaded into its draft, replaces only what the text says. The rules
// are src/source-text.js (tests/source-text.test.js); here is every way in and out of Source, what
// is stored, Time-Lapse and Undo.
var test = require('node:test');
var assert = require('node:assert/strict');
var appDom = require('./helpers/app-dom.js');
var byId = appDom.byId;
var shown = appDom.shown;
var KEYS = appDom.KEYS;

var PATH = '/work/report.md';
var OLD = Date.now() - 9 * 24 * 60 * 60 * 1000;

function block(id, type, text, more) {
  return Object.assign({ id: id, type: type, ghosted: false, variants: [].concat(text), activeVariant: 0 }, more);
}

/** A draft that holds something of every kind the text can't say, and words that don't read back the same. */
function harbour() {
  var blocks = [
    block('b-title', 'h1', 'Harbour'),
    block('b-one', 'p', 'The boats came in late.  Twice  '),
    block('b-gap', 'p', ''),
    block('b-two', 'p', ['The tide was out.', 'The tide had gone.'], { activeVariant: 1 }),
    block('b-three', 'p', 'Nobody waved.')
  ];
  return {
    id: 'doc-harbour', title: 'Harbour', createdAt: OLD, updatedAt: OLD + 5, editedAt: OLD + 5, filePath: null, laterField: { kept: true },
    blocks: blocks,
    overflow: [{ id: 'ov-1', text: 'A gull.', createdAt: OLD }, { id: 'ov-2', text: 'A rope.', createdAt: OLD }],
    meta: {
      targetWords: 750,
      botOptions: { 'The tide had gone.': 'ai' },
      overflowNotes: 'Ring the harbour master.\n',
      images: { pic: { id: 'pic', dataUri: 'data:image/png;base64,AAAA', alt: 'A quay', filename: 'quay.png' } },
      sessionStats: { drafted: 4, ghosted: 1, settled: 2 },
      historySnapshots: [{ id: 'hist-1', label: 'Initial draft', timestamp: OLD, words: 3, blocksJson: JSON.stringify(blocks.slice(0, 2)) }],
      paragraphNotes: [{ blockId: 'b-gap', lead: '', note: 'Say why.' }, { blockId: 'b-three', lead: 'Nobody waved', note: 'Cut?' }],
      backedClaims: ['twice'],
      folder: 'Clients',
      laterMeta: [1]
    }
  };
}

function other() {
  return { id: 'doc-other', title: 'Other', createdAt: OLD, updatedAt: OLD, editedAt: OLD, filePath: null, overflow: [], meta: {}, blocks: [block('o-1', 'h1', 'Other')] };
}

async function open(options) {
  var ctx = appDom.open(Object.assign({ drafts: [harbour(), other()] }, options));
  await appDom.settle(ctx);
  return ctx;
}

function source(ctx) { return byId(ctx, 'sourceTextarea'); }
function press(ctx, id) { byId(ctx, id).click(); }
function byDraft(ctx, id) { return ctx.App.getState().docs.filter(function (d) { return d.id === id; })[0]; }
function stored(ctx) { return ctx.win.localStorage.getItem(KEYS.docs); }
function storedDraft(ctx, id) { return JSON.parse(stored(ctx)).docs.filter(function (d) { return d.id === id; })[0]; }

function type(ctx, from, to) {
  var box = source(ctx);
  assert.ok(box.value.indexOf(from) !== -1, 'Source shows ' + from);
  box.value = box.value.replace(from, to);
  box.dispatchEvent(new ctx.win.Event('input', { bubbles: true }));
}

test('Source opened and closed leaves the draft as it was: the same object, the same bytes, nothing saved', async function () {
  var ctx = await open();
  var doc = ctx.App.getDoc();
  var before = JSON.stringify(doc);
  var onDisk = stored(ctx);
  var writes = 0;
  var setItem = ctx.win.Storage.prototype.setItem;
  ctx.win.Storage.prototype.setItem = function (key) {
    if (key === KEYS.docs) writes += 1;
    return setItem.apply(this, arguments);
  };
  press(ctx, 'sourceToggleBtn');
  assert.ok(shown(ctx, 'sourceView'));
  press(ctx, 'applySourceBtn');
  await appDom.settle(ctx);
  assert.ok(shown(ctx, 'pageView') && !shown(ctx, 'sourceView'));
  assert.equal(ctx.App.getDoc(), doc, 'the same draft, not a copy');
  assert.equal(JSON.stringify(doc), before);
  assert.equal(stored(ctx), onDisk);
  assert.equal(writes, 0, 'nothing to save, so nothing to sync');
  assert.equal(ctx.App.getState().undoStack.length, 0, 'and nothing to undo');
  await appDom.closeApp(ctx.dom);
});

test('line breaks the text area writes its own way are not a change', async function () {
  var ctx = await open();
  var doc = ctx.App.getDoc();
  doc.blocks[4].variants[0] = 'Nobody\r\nwaved.';
  var before = JSON.stringify(doc);
  press(ctx, 'sourceToggleBtn');
  press(ctx, 'sourceToggleBtn');
  assert.equal(JSON.stringify(ctx.App.getDoc()), before);
  await appDom.closeApp(ctx.dom);
});

test('text changed in Source changes only that: everything else in the draft stays, by id', async function () {
  var ctx = await open();
  var was = JSON.parse(JSON.stringify(ctx.App.getDoc()));
  press(ctx, 'sourceToggleBtn');
  type(ctx, 'Nobody waved.', 'Nobody waved back.');
  press(ctx, 'sourceToggleBtn');
  await appDom.settle(ctx);
  var now = storedDraft(ctx, 'doc-harbour');
  assert.deepEqual(now.blocks.slice(0, 4), was.blocks.slice(0, 4), 'unchanged paragraphs, to the space');
  assert.deepEqual(now.blocks[4], Object.assign({}, was.blocks[4], { variants: ['Nobody waved back.'] }), 'the changed one is still itself');
  assert.deepEqual(now.overflow, was.overflow);
  assert.equal(now.createdAt, was.createdAt);
  assert.deepEqual(now.laterField, was.laterField);
  assert.ok(now.editedAt > was.editedAt, 'the draft was edited');
  Object.keys(was.meta).forEach(function (key) {
    if (key === 'historySnapshots') return;
    assert.deepEqual(now.meta[key], was.meta[key], key + ' is kept');
  });
  assert.deepEqual(Object.keys(now.meta).sort(), Object.keys(was.meta).sort(), 'and nothing new is stored');
  await appDom.closeApp(ctx.dom);
});

test('Time-Lapse has the draft from before the Source edit, and one Undo brings it back', async function () {
  var ctx = await open();
  var was = JSON.parse(JSON.stringify(ctx.App.getDoc()));
  press(ctx, 'sourceToggleBtn');
  type(ctx, 'Nobody waved.', 'Nobody waved back.');
  press(ctx, 'sourceToggleBtn');
  var snaps = ctx.App.getDoc().meta.historySnapshots;
  assert.equal(snaps[0].id, 'hist-1', 'the snapshots it had');
  assert.equal(snaps[snaps.length - 1].blocksJson, JSON.stringify(was.blocks), 'and one of the words Source replaced');
  assert.ok(!snaps.some(function (s) { return s.label === 'Before an edit in Source'; }), 'the day\'s first snapshot already had them, so no second');

  ctx.App.performUndo();
  var back = JSON.parse(JSON.stringify(ctx.App.getDoc()));
  assert.deepEqual(back.blocks, was.blocks);
  assert.deepEqual(back.overflow, was.overflow);
  assert.equal(back.title, was.title);
  assert.equal(back.meta.historySnapshots[0].id, 'hist-1');
  assert.equal(ctx.App.getState().undoStack.length, 0, 'one step');
  await appDom.closeApp(ctx.dom);
});

test('a second Source edit in the session is snapshotted too', async function () {
  var ctx = await open();
  ['Nobody waved back.', 'Everybody waved.'].reduce(function (from, to) {
    press(ctx, 'sourceToggleBtn');
    type(ctx, from, to);
    press(ctx, 'sourceToggleBtn');
    return to;
  }, 'Nobody waved.');
  var last = ctx.App.getDoc().meta.historySnapshots.slice(-1)[0];
  assert.match(last.blocksJson, /Nobody waved back\./);
  assert.equal(last.label, 'Before an edit in Source');
  await appDom.closeApp(ctx.dom);
});

/* Every way out of Source ----------------------------------------------------------------------- */

var WAYS_OUT = {
  'a new draft': function (ctx) { ctx.App.createNewDraft(); },
  'another draft': function (ctx) { ctx.App.switchDraft('doc-other'); },
  'the draft deleted': function (ctx) { ctx.App.removeDraft('doc-harbour'); },
  'Save': function (ctx) { return ctx.App.saveWorkingMarkdown(false); },
  'an export': function (ctx) { return ctx.App.exportCleanMarkdown(); },
  'the board': function (ctx) { press(ctx, 'viewBoardBtn'); },
  'a file opened': function (ctx) {
    var input = byId(ctx, 'browserFileInput');
    Object.defineProperty(input, 'files', { value: [new ctx.win.File(['# Picked\n\nWords.\n'], 'picked.md')], configurable: true });
    input.dispatchEvent(new ctx.win.Event('change'));
    return new Promise(function (resolve) { setTimeout(resolve, 80); });
  },
  'the page closed or reloaded': function (ctx) { ctx.win.dispatchEvent(new ctx.win.Event('pagehide')); }
};

Object.keys(WAYS_OUT).forEach(function (name) {
  test('what was typed in Source is kept by ' + name, async function () {
    var ctx = await open();
    press(ctx, 'sourceToggleBtn');
    type(ctx, 'Nobody waved.', 'Nobody waved back.');
    await WAYS_OUT[name](ctx);
    assert.equal(storedDraft(ctx, 'doc-harbour').blocks[4].variants[0], 'Nobody waved back.');
    assert.equal(storedDraft(ctx, 'doc-harbour').blocks[4].id, 'b-three');
    await appDom.closeApp(ctx.dom);
  });
});

test('put away and come back to, Source is still open, and typing goes on from there', async function () {
  var ctx = await open();
  press(ctx, 'sourceToggleBtn');
  type(ctx, 'Nobody waved.', 'Nobody waved back.');
  ctx.win.dispatchEvent(new ctx.win.Event('pagehide'));
  assert.ok(shown(ctx, 'sourceView'));
  type(ctx, 'waved back.', 'waved back at all.');
  press(ctx, 'sourceToggleBtn');
  var blocks = ctx.App.getDoc().blocks;
  assert.equal(blocks.length, 5);
  assert.equal(blocks[4].variants[0], 'Nobody waved back at all.');
  assert.equal(blocks[4].id, 'b-three');
  await appDom.closeApp(ctx.dom);
});

test('typed in Source, the words go to the draft Source shows, whatever has become of the drafts meanwhile', async function () {
  var ctx = await open();
  var state = ctx.App.getState();
  // Another draft made current under Source (a sync that dropped or an undo that restored one).
  press(ctx, 'sourceToggleBtn');
  type(ctx, 'Nobody waved.', 'Nobody waved back.');
  state.activeDocId = 'doc-other';
  press(ctx, 'sourceToggleBtn');
  assert.equal(byDraft(ctx, 'doc-other').blocks[0].variants[0], 'Other');
  assert.equal(byDraft(ctx, 'doc-harbour').blocks[4].variants[0], 'Nobody waved back.');

  // The draft gone (deleted on another device): the words are a draft of their own, not lost.
  ctx.App.switchDraft('doc-harbour');
  press(ctx, 'sourceToggleBtn');
  type(ctx, 'waved back.', 'waved again.');
  state.docs = state.docs.filter(function (d) { return d.id !== 'doc-harbour'; });
  state.activeDocId = 'doc-other';
  press(ctx, 'sourceToggleBtn');
  assert.equal(state.docs.length, 2);
  assert.match(JSON.stringify(ctx.App.getDoc().blocks), /Nobody waved again\./);
  assert.equal(byDraft(ctx, 'doc-other').blocks[0].variants[0], 'Other');
  await appDom.closeApp(ctx.dom);
});

/* A file loaded into its draft (ADR 0058) -------------------------------------------------------- */

/** The desktop app with the harbour draft in its file, that file then changed outside. */
async function openInFile(change) {
  var desk = { files: {} };
  var draft = harbour();
  draft.filePath = PATH;
  var ctx = await open({
    drafts: [draft, other()],
    beforeParse: function (win) {
      win.electronAPI = {
        isElectron: true, platform: 'win32', onMenuAction: function () {},
        openFile: function () { return Promise.resolve({ canceled: true }); },
        saveFile: function (payload) {
          desk.files[PATH] = payload.content;
          return Promise.resolve({ ok: true, canceled: false, filePath: PATH });
        },
        exportFile: function () { return Promise.resolve({ canceled: true }); },
        activeFile: function () { return Promise.resolve({ known: true }); },
        showInFolder: function () {},
        loadChangedFile: function () { return Promise.resolve({ ok: true, canceled: false, filePath: PATH, content: desk.files[PATH] }); },
        onFileChanged: function (cb) { desk.changed = cb; }
      };
    }
  });
  await ctx.App.saveWorkingMarkdown(false);
  desk.files[PATH] = change(desk.files[PATH]);
  desk.changed({ filePath: PATH });
  ctx.load = async function () {
    byId(ctx, 'fileAlert').querySelector('button').click();
    await appDom.settle(ctx);
  };
  return ctx;
}

test('a file loaded into its draft replaces only what the file says, with a snapshot and one Undo', async function () {
  var ctx = await openInFile(function (text) { return '---\ntags: [sea]\n---\n\n' + text.replace('Nobody waved.', 'Somebody waved.'); });
  var was = JSON.parse(JSON.stringify(ctx.App.getDoc()));
  await ctx.load();
  var now = storedDraft(ctx, 'doc-harbour');
  assert.equal(ctx.App.getState().docs.length, 2, 'the same draft, not another');
  assert.equal(now.blocks[4].variants[0], 'Somebody waved.');
  assert.deepEqual(now.blocks.map(function (b) { return b.id; }), was.blocks.map(function (b) { return b.id; }));
  assert.deepEqual(now.overflow, was.overflow);
  assert.equal(now.createdAt, was.createdAt);
  ['targetWords', 'botOptions', 'sessionStats', 'paragraphNotes', 'backedClaims', 'laterMeta', 'images'].forEach(function (key) {
    assert.deepEqual(now.meta[key], was.meta[key], key + ' is kept');
  });
  assert.deepEqual(now.meta.tags, ['sea'], 'the file\'s tags are added');
  assert.match(now.meta.fileMark, /^[0-9a-f]+$/);
  var snaps = now.meta.historySnapshots;
  assert.equal(snaps[0].id, 'hist-1');
  assert.equal(snaps[snaps.length - 1].blocksJson, JSON.stringify(was.blocks));
  ctx.App.performUndo();
  assert.equal(ctx.App.getDoc().blocks[4].variants[0], 'Nobody waved.');
  await appDom.closeApp(ctx.dom);
});

test('words typed in Source since the file changed are changes of the draft\'s own: the file opens beside it', async function () {
  var ctx = await openInFile(function (text) { return text.replace('Nobody waved.', 'Somebody waved.'); });
  press(ctx, 'sourceToggleBtn');
  type(ctx, 'A gull.', 'Two gulls.');
  await ctx.load();
  var state = ctx.App.getState();
  assert.equal(state.sourceMode, false);
  assert.equal(state.docs.length, 3);
  assert.equal(byDraft(ctx, 'doc-harbour').overflow[0].text, 'Two gulls.');
  assert.match(JSON.stringify(ctx.App.getDoc().blocks), /Somebody waved\./);
  await appDom.closeApp(ctx.dom);
});
