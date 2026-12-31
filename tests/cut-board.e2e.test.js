'use strict';

// The Board is cut (stream #420, removal 14; docs/CUT.md), in jsdom: no place, no entry in the view
// switch, the More sheet, Tools or the palette. A draft's stored board (meta.board, ADR 0052) is
// carried untouched: on the device, through Source view and Undo, across windows, to the account.
var test = require('node:test');
var assert = require('node:assert/strict');
var appDom = require('./helpers/app-dom.js');
var fakeServer = require('./helpers/fake-drafts-server.js').fakeServer;
var Windows = require('../src/windows.js');
var byId = appDom.byId;

var WRITER = { id: 'u1', name: 'Writer', admin: false };
var BOARD = {
  v: 1,
  scene: { elements: [{ id: 'wo-board-b1', type: 'rectangle', x: 0, y: 40, customData: { woBoard: { kind: 'p', block: 'b1' } } }], files: {}, background: '#ffffff' },
  order: ['b0', 'b1', 'b2'],
  leads: { b1: 'The tide was out' }
};
var CARDS = [{ id: 'gone1', text: 'Set aside.', createdAt: 1, deletedAt: Date.now() }]; // "Recently deleted"
var NOTES = [{ blockId: 'b2', lead: 'gulls sat along the', note: 'What the wall was for' }];

function draft() {
  return {
    id: 'doc-a', title: 'Tides', updatedAt: 2, overflow: [],
    meta: { board: BOARD, deletedCards: CARDS, paragraphNotes: NOTES },
    blocks: [['h1', 'Tides'], ['p', 'The tide was out.'], ['p', 'Gulls sat along the wall.']]
      .map(function (t, i) { return { id: 'b' + i, type: t[0], variants: [t[1]], activeVariant: 0 }; })
  };
}

function open(extra) { return appDom.open(Object.assign({ drafts: [draft()] }, extra)); }

async function storedDoc(ctx) {
  await appDom.settle(ctx);
  return JSON.parse(ctx.win.localStorage.getItem(appDom.KEYS.docs)).docs[0];
}

/** Stored as it was, with what shares the draft's meta with it: deleted cards and paragraph notes. */
function carried(meta) {
  assert.deepEqual(meta.board, BOARD);
  assert.deepEqual(meta.deletedCards, CARDS);
  assert.deepEqual(meta.paragraphNotes.map(function (n) { return n.note; }), [NOTES[0].note]);
}

test('nothing of the Board is in the app', async function () {
  var ctx = open();
  try {
    assert.equal(ctx.doc.querySelector('#viewBoardBtn, #mobileBoardBtn, #boardBtn, #boardView, .wo-mode-place, [data-place="board"]'), null);
    assert.equal(ctx.win.WriteOnBoard, undefined);
    assert.equal(ctx.win.WriteOnBoardUi, undefined);
    ['viewModeSwitch', 'mobileViewModeSwitch'].forEach(function (id) {
      var names = Array.from(byId(ctx, id).querySelectorAll('button'), function (b) { return b.getAttribute('data-mode'); });
      assert.deepEqual(names, ['write', 'edits', 'review'], id);
    });
    ctx.win.WriteOnCommands.COMMANDS.forEach(function (c) {
      assert.doesNotMatch(c.id + ' ' + c.name, /board(?!ing)/i);
    });
  } finally {
    await appDom.closeApp(ctx.dom);
  }
});

test('a stored board is carried through the device, Source view and Undo', async function () {
  var ctx = open();
  try {
    byId(ctx, 'sourceToggleBtn').click();
    var source = byId(ctx, 'sourceTextarea');
    source.value = source.value.replace('was out', 'was in');
    source.dispatchEvent(new ctx.win.Event('input', { bubbles: true }));
    byId(ctx, 'sourceToggleBtn').click();
    var doc = await storedDoc(ctx);
    assert.match(JSON.stringify(doc.blocks), /was in/);
    carried(doc.meta);
    assert.doesNotMatch(ctx.win.WriteOnCore.serializeWorkingMarkdown(ctx.App.getDoc()), /woBoard|wo-board/, 'in no file');
    assert.equal(ctx.App.performUndo(), true);
    doc = await storedDoc(ctx);
    assert.match(JSON.stringify(doc.blocks), /was out/);
    carried(doc.meta);
  } finally {
    await appDom.closeApp(ctx.dom);
  }
});

test('a stored board goes to the account with its draft', async function () {
  var server = fakeServer(WRITER);
  var ctx = open({ beforeParse: function (win) { win.fetch = server.fetch; } });
  try {
    await ctx.App.getState().accountReady;
    await ctx.App.syncNow();
    await appDom.settle(ctx);
    var sent = Object.values(server.drafts);
    assert.equal(sent.length, 1, 'the draft was sent');
    carried(sent[0].meta);
  } finally {
    await appDom.closeApp(ctx.dom);
  }
});

test('two windows: a board another window stored is taken, and one stored here stays through its change of words', function () {
  var none = draft();
  delete none.meta.board;
  var other = draft();
  other.updatedAt = 900;
  var ways = { copyId: function () { return 'copy'; }, holds: function () { return false; } };
  function join(ours, stored, base) { return Windows.join([ours], [stored], { base: [base], seen: [], writes: [] }, ways).docs; }

  assert.deepEqual(join(none, other, none)[0].meta.board, BOARD, 'taken from the window that has it');

  var there = draft();
  there.updatedAt = 900;
  there.blocks[1].variants = ['The tide was in.'];
  there.meta.editedAt = 900;
  var docs = join(draft(), there, draft());
  assert.equal(docs.length, 1);
  carried(docs[0].meta);
});
