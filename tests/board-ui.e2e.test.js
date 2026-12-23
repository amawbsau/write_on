'use strict';

// The Board (docs/adr/0052, stream #259 slice G3) in jsdom, with a canvas that stands in for the
// drawing bundle's: Tools › Board… asks for the one script beside the page, the draft steps aside,
// each paragraph is a card under its heading, a moved card is said and can be applied to the draft
// and undone, the board is stored with the draft and in no file, and a copy of the app without the
// bundle says where the Board opens and keeps a stored board as it is. The real canvas, layout and
// focus are checked in Chromium and Electron (tests/board.journey.test.js).
var test = require('node:test');
var assert = require('node:assert/strict');
var appDom = require('./helpers/app-dom.js');
var Board = require('../src/board.js');
var byId = appDom.byId;
var shown = appDom.shown;

var PIECE = '# Tides\n\nThe tide was out when we came.\n\n## The wall\n\nGulls sat along the wall.\n\n- one gull\n\nNets were drying on it.\n\n## The boats\n\nTwo boats were in.\n';

function tick(ms) {
  return new Promise(function (resolve) { setTimeout(resolve, ms || 20); });
}

/** A value from the page's window as this one's, so it can be compared whole. */
function here(value) {
  return JSON.parse(JSON.stringify(value));
}

/**
 * A canvas that stands in for the bundle's: it keeps a place for each card (a new one at 0,0,
 * fresh), moves them as told, and lets the test move one as a writer would.
 */
function fakeBridge() {
  var bridge = { opens: [], closed: 0, extra: [] };
  bridge.openBoard = function (options) {
    bridge.opens.push(options);
    var cards = {};
    ((options.scene && options.scene.elements) || []).forEach(function (e) {
      if (e.block) cards[(options.renames && options.renames[e.block]) || e.block] = { kind: e.kind, x: e.x, y: e.y, text: e.text };
      else bridge.extra.push(e);
    });
    function places(fresh) {
      return Object.keys(cards).map(function (id) {
        return { id: id, kind: cards[id].kind, x: cards[id].x, y: cards[id].y, width: 260, height: 60, fresh: Boolean(fresh[id]) };
      });
    }
    bridge.cards = cards;
    bridge.handle = {
      setCards: function (items) {
        var fresh = {};
        var next = {};
        items.forEach(function (item) {
          if (!cards[item.id]) fresh[item.id] = true;
          next[item.id] = Object.assign({ x: 0, y: 0 }, cards[item.id], { kind: item.kind, text: item.text, faded: item.faded });
        });
        Object.keys(cards).forEach(function (id) { delete cards[id]; });
        Object.assign(cards, next);
        return places(fresh);
      },
      move: function (moves) {
        moves.forEach(function (m) { cards[m.id].x = m.x; cards[m.id].y = m.y; });
        return places({});
      },
      scene: function () {
        var elements = Object.keys(cards).map(function (id) { return { block: id, kind: cards[id].kind, x: cards[id].x, y: cards[id].y, text: cards[id].text }; });
        return { elements: elements.concat(bridge.extra), files: {}, background: '#faf8f4' };
      },
      fit: function () { bridge.fitted = (bridge.fitted || 0) + 1; },
      close: function () { bridge.closed += 1; }
    };
    /** The writer drags a card (or draws: no id). */
    bridge.drag = function (id, at) {
      if (id) Object.assign(cards[id], at);
      else bridge.extra.push(at);
      options.onChange(places({}));
    };
    return Promise.resolve(bridge.handle);
  };
  return bridge;
}

async function open(options) {
  var ctx = appDom.open(options);
  await ctx.App.getState().recoveryReady;
  var piece = ctx.Core.parseWorkingMarkdown(PIECE, { title: 'Tides' });
  ctx.App.getState().docs.unshift(piece);
  ctx.App.switchDraft(piece.id);
  await tick();
  ctx.bridge = fakeBridge();
  return ctx;
}

function draft(ctx) {
  var state = ctx.App.getState();
  return state.docs.filter(function (d) { return d.id === state.activeDocId; })[0];
}

function markdown(ctx) {
  return ctx.Core.serializeWorkingMarkdown(draft(ctx));
}

function bundleScript(ctx) {
  return ctx.doc.head.querySelector('script[src$="drawing/write-on-drawing.js"]');
}

/** Tools › Board…, with the bundle arriving as its script's load does in a browser. */
async function openBoard(ctx) {
  byId(ctx, 'boardBtn').click();
  await tick();
  if (!ctx.win.WriteOnDrawing) {
    ctx.win.WriteOnDrawing = ctx.bridge;
    bundleScript(ctx).onload();
  }
  await tick();
}

function words(ctx, block) {
  return ctx.Core.shownVariant(block);
}

function paragraphs(ctx) {
  return draft(ctx).blocks.map(function (b) { return words(ctx, b); }).filter(Boolean);
}

function cardId(ctx, words) {
  return Object.keys(ctx.bridge.cards).filter(function (id) { return ctx.bridge.cards[id].text.indexOf(words) !== -1; })[0];
}

function toasts(ctx) {
  return Array.prototype.map.call(ctx.doc.querySelectorAll('#toastContainer .wo-toast'), function (t) { return t.textContent; });
}

test('Tools › Board… opens the place on the one script beside the page, with a card for each paragraph under its heading', async function () {
  var ctx = await open();
  assert.equal(shown(ctx, 'boardView'), false);
  byId(ctx, 'boardBtn').click();
  await tick();
  assert.equal(shown(ctx, 'boardView'), true);
  assert.equal(ctx.doc.body.classList.contains('wo-drawing-open'), true, 'the draft steps aside');
  assert.equal(byId(ctx, 'boardTitle').textContent, 'Board · “Tides”');
  assert.equal(byId(ctx, 'boardNote').textContent, 'Opening the board…');
  assert.equal(ctx.doc.activeElement, byId(ctx, 'boardTitle'));
  assert.equal(bundleScript(ctx).src, 'http://localhost/drawing/write-on-drawing.js');
  byId(ctx, 'boardBtn').click();
  assert.equal(ctx.doc.head.querySelectorAll('script[src$="write-on-drawing.js"]').length, 1, 'asked for once');

  await openBoard(ctx);
  assert.equal(byId(ctx, 'boardNote').textContent, '');
  assert.equal(ctx.bridge.opens.length, 1);
  assert.equal(ctx.bridge.opens[0].host, byId(ctx, 'boardHost'));
  assert.equal(ctx.bridge.opens[0].scene, null, 'a new board');
  assert.equal(ctx.bridge.fitted, 1, 'a new board is shown whole');
  var texts = Object.keys(ctx.bridge.cards).map(function (id) { return ctx.bridge.cards[id].text; });
  assert.deepEqual(here(texts), ['1 · Tides', '¶ 1\nThe tide was out when we came.', '2 · The wall', '¶ 2\nGulls sat along the wall.',
    '¶ 3\nNets were drying on it.', '3 · The boats', '¶ 4\nTwo boats were in.']);
  var gulls = ctx.bridge.cards[cardId(ctx, 'Gulls')];
  var nets = ctx.bridge.cards[cardId(ctx, 'Nets')];
  assert.equal(gulls.x, 260 + Board.GAP_X, 'under the second column');
  assert.equal(nets.y > gulls.y, true, 'in the draft\'s order');
  assert.equal(shown(ctx, 'boardChange'), false, 'nothing to apply');
  assert.equal(draft(ctx).meta.board, undefined, 'a board nobody touched is not stored');

  byId(ctx, 'boardCloseBtn').click();
  assert.equal(shown(ctx, 'boardView'), false);
  assert.equal(ctx.doc.body.classList.contains('wo-drawing-open'), false);
  assert.equal(ctx.bridge.closed, 1);
  assert.equal(draft(ctx).meta.board, undefined);
});

test('a moved card is said; Apply reorders the draft, and Undo puts it back with the page\'s own undo', async function () {
  var ctx = await open();
  var before = markdown(ctx);
  await openBoard(ctx);
  var boats = cardId(ctx, 'Two boats');
  var gulls = ctx.bridge.cards[cardId(ctx, 'Gulls')];
  ctx.bridge.drag(boats, { x: gulls.x, y: gulls.y - 10 });
  assert.equal(shown(ctx, 'boardChange'), true);
  assert.equal(byId(ctx, 'boardChangeTitle').textContent, '1 paragraph moved');
  assert.equal(byId(ctx, 'boardChangeDetail').textContent, '¶ 4 now comes first under “The wall”.');
  assert.equal(shown(ctx, 'boardApplyBtn'), true);
  assert.equal(markdown(ctx), before, 'the draft waits for Apply');

  byId(ctx, 'boardApplyBtn').click();
  assert.deepEqual(here(paragraphs(ctx)), ['Tides', 'The tide was out when we came.', 'The wall', 'Two boats were in.',
    'Gulls sat along the wall.', 'one gull', 'Nets were drying on it.', 'The boats']);
  assert.equal(byId(ctx, 'boardChangeTitle').textContent, 'Applied to the draft');
  assert.equal(shown(ctx, 'boardApplyBtn'), false);
  assert.equal(ctx.doc.activeElement, byId(ctx, 'boardUndoBtn'));
  assert.equal(ctx.bridge.cards[boats].text, '¶ 2\nTwo boats were in.', 'the cards are numbered as the draft now is');
  assert.equal(ctx.bridge.cards[boats].y, gulls.y - 10, 'and stay where the writer put them');
  assert.deepEqual(here(draft(ctx).meta.board.order), here(Board.plan(draft(ctx).blocks.map(function (b) {
    return { id: b.id, type: b.type, text: words(ctx, b) };
  }), null).order), 'stored with the draft, in step with it');

  byId(ctx, 'boardUndoBtn').click();
  assert.equal(markdown(ctx), before, 'the page\'s undo');
  assert.equal(shown(ctx, 'boardChange'), false);
  assert.equal(ctx.bridge.cards[boats].text, '¶ 4\nTwo boats were in.');
  assert.equal(ctx.bridge.cards[boats].x, 2 * (260 + Board.GAP_X), 'the card is back under its own heading');
  assert.equal(ctx.App.getState().redoStack.length, 1);
});

test('Undo before Apply puts the cards back in the draft\'s order; the page\'s undo after closing undoes an applied move', async function () {
  var ctx = await open();
  var before = markdown(ctx);
  await openBoard(ctx);
  var tide = cardId(ctx, 'The tide');
  ctx.bridge.drag(tide, { x: 2 * (260 + Board.GAP_X), y: 900 });
  assert.equal(byId(ctx, 'boardChangeDetail').textContent, '¶ 1 now comes after ¶ 4.');
  byId(ctx, 'boardUndoBtn').click();
  assert.equal(shown(ctx, 'boardChange'), false);
  assert.equal(ctx.bridge.cards[tide].x, 0);
  assert.equal(markdown(ctx), before);

  ctx.bridge.drag(tide, { x: 2 * (260 + Board.GAP_X), y: 900 });
  byId(ctx, 'boardApplyBtn').click();
  byId(ctx, 'boardTitle').dispatchEvent(new ctx.win.KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
  assert.equal(shown(ctx, 'boardView'), false, 'Esc on the bar leaves');
  assert.notEqual(markdown(ctx), before);
  var board = here(draft(ctx).meta.board);
  ctx.App.performUndo();
  assert.equal(markdown(ctx), before);
  assert.deepEqual(here(draft(ctx).meta.board), board, 'undo is for the words: the board is as it was left');

  await openBoard(ctx);
  assert.equal(ctx.bridge.cards[tide].x, 0, 'opened again, the cards follow the draft');
  assert.equal(shown(ctx, 'boardChange'), false);
});

test('the board is stored as it changes, kept across a close, in no file, and a move not applied waits', async function () {
  var ctx = await open();
  await openBoard(ctx);
  var before = markdown(ctx);
  ctx.bridge.drag(null, { note: 'ask Priya for the chart' });
  assert.equal(shown(ctx, 'boardChange'), false, 'a note changes nothing in the draft');
  assert.equal(draft(ctx).meta.board, undefined);
  await tick(1700);
  assert.deepEqual(here(draft(ctx).meta.board.scene.elements.pop()), { note: 'ask Priya for the chart' }, 'stored a moment after the change');
  assert.equal(markdown(ctx), before, 'not in the working .md');
  assert.equal(ctx.Core.serializeCleanMarkdown(draft(ctx)).indexOf('Priya'), -1);

  var boats = cardId(ctx, 'Two boats');
  ctx.bridge.drag(boats, { x: 0, y: 30 });
  byId(ctx, 'boardCloseBtn').click();
  assert.equal(draft(ctx).meta.board.scene.elements.filter(function (e) { return e.block === boats; })[0].y, 30, 'stored on leaving');
  assert.equal(JSON.parse(ctx.win.localStorage.getItem('writeon_docs_v1')).docs[0].meta.board.v, 1);

  await openBoard(ctx);
  assert.equal(ctx.bridge.opens.length, 2);
  assert.equal(ctx.bridge.opens[1].scene.elements.length, 8);
  assert.equal(ctx.bridge.fitted, 1, 'a stored board opens where it was left');
  assert.equal(ctx.bridge.cards[boats].y, 30, 'the draft has not changed, so the arrangement is as it was left');
  assert.equal(byId(ctx, 'boardChangeTitle').textContent, '1 paragraph moved');
  byId(ctx, 'boardCloseBtn').click();

  // The draft changes elsewhere: the draft wins, and the note stays.
  var doc = draft(ctx);
  doc.blocks.push(ctx.Core.createBlock('p', ['A paragraph written since.']));
  await openBoard(ctx);
  assert.equal(ctx.bridge.cards[boats].x, 2 * (260 + Board.GAP_X), 'the cards are back in the draft\'s order');
  assert.equal(shown(ctx, 'boardChange'), false);
  assert.equal(Boolean(cardId(ctx, 'A paragraph written since.')), true);
  assert.deepEqual(here(ctx.bridge.extra.pop()), { note: 'ask Priya for the chart' });
});

test('a card finds its paragraph again after a trip through Source, and a ghosted paragraph\'s card is faded', async function () {
  var ctx = await open();
  await openBoard(ctx);
  var nets = cardId(ctx, 'Nets');
  ctx.bridge.drag(nets, { x: 400, y: 777 });
  byId(ctx, 'boardCloseBtn').click();
  ctx.App.toggleSourceMode();
  ctx.App.toggleSourceMode();
  assert.equal(draft(ctx).meta.board.v, 1, 'the board is kept through Source');
  var block = draft(ctx).blocks.filter(function (b) { return /Nets/.test(words(ctx, b)); })[0];
  block.ghosted = true;
  ctx.App.toggleSourceMode();
  await openBoard(ctx);
  assert.equal(ctx.App.getState().sourceMode, false, 'the Board leaves Source');
  var now = cardId(ctx, 'Nets');
  assert.equal(ctx.bridge.opens[1].renames[nets], now, 'the stored card is told its paragraph\'s new id');
  assert.equal(ctx.bridge.cards[now].y, 777);
  assert.equal(ctx.bridge.cards[now].text, '¶ 3 · ghosted\nNets were drying on it.');
  assert.equal(ctx.bridge.cards[now].faded, true);
});

test('a board over the limit is not stored, and the place says so', async function () {
  var ctx = await open();
  await openBoard(ctx);
  ctx.bridge.drag(null, { picture: new Array(2 * 1024 * 1024 + 10).join('x') });
  byId(ctx, 'boardApplyBtn').click();
  assert.equal(draft(ctx).meta.board, undefined, 'Apply with nothing waiting does nothing');
  await tick(1700);
  assert.match(byId(ctx, 'boardNote').textContent, /^This board is 2\.0 MB, and a board can be up to 2 MB\./);
  assert.equal(byId(ctx, 'boardNote').getAttribute('role'), 'alert');
  assert.equal(draft(ctx).meta.board, undefined);
  ctx.bridge.extra.pop();
  ctx.bridge.drag(null, { note: 'small' });
  await tick(1700);
  assert.equal(byId(ctx, 'boardNote').textContent, '');
  assert.equal(draft(ctx).meta.board.v, 1);
});

test('the palette and the phone\'s More menu open the Board; the page\'s shortcuts are off while it is open', async function () {
  var ctx = await open();
  ctx.App.runCommand(ctx.win.WriteOnCommands.COMMANDS.filter(function (c) { return c.id === 'tools.board'; })[0]);
  await tick();
  assert.equal(shown(ctx, 'boardView'), true);
  ctx.win.WriteOnDrawing = ctx.bridge;
  bundleScript(ctx).onload();
  await tick();
  ctx.doc.dispatchEvent(new ctx.win.KeyboardEvent('keydown', { key: 'k', ctrlKey: true, bubbles: true }));
  assert.equal(shown(ctx, 'commandPalette'), false, 'Ctrl+K belongs to the canvas');
  var canvas = ctx.doc.createElement('div');
  byId(ctx, 'boardHost').appendChild(canvas);
  canvas.dispatchEvent(new ctx.win.KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
  assert.equal(shown(ctx, 'boardView'), true, 'Esc on the canvas is the canvas\'s own');
  byId(ctx, 'boardCloseBtn').click();
  byId(ctx, 'boardCloseBtn').click();

  byId(ctx, 'mobileBoardBtn').click();
  await tick();
  assert.equal(shown(ctx, 'boardView'), true);
  assert.equal(ctx.bridge.opens.length, 2);
});

test('closed before the canvas arrives, the Board opens nothing behind the draft', async function () {
  var ctx = await open();
  byId(ctx, 'boardBtn').click();
  await tick();
  var held;
  ctx.bridge.openBoard = function () { return new Promise(function (resolve) { held = resolve; }); };
  ctx.win.WriteOnDrawing = ctx.bridge;
  bundleScript(ctx).onload();
  await tick();
  byId(ctx, 'boardCloseBtn').click();
  assert.equal(shown(ctx, 'boardView'), false);
  var closed = 0;
  held({ close: function () { closed += 1; } });
  await tick();
  assert.equal(closed, 1);
});

test('a copy of the app without the bundle says where the Board opens, and keeps a stored board as it is', async function () {
  var ctx = await open();
  var stored = { v: 1, scene: { elements: [{ note: 'made elsewhere' }], files: {} }, order: ['x'], leads: {} };
  draft(ctx).meta.board = stored;
  byId(ctx, 'boardBtn').click();
  await tick();
  bundleScript(ctx).onerror();
  await tick();
  assert.equal(shown(ctx, 'boardView'), false);
  assert.equal(ctx.doc.body.classList.contains('wo-drawing-open'), false);
  assert.deepEqual(toasts(ctx), [Board.WHERE]);
  assert.deepEqual(here(draft(ctx).meta.board), stored);

  // A bundle from before the Board (an older copy kept by a home-screen app) is told the same.
  ctx.win.WriteOnDrawing = { open: function () {} };
  byId(ctx, 'boardBtn').click();
  await tick();
  assert.equal(shown(ctx, 'boardView'), false);
  assert.equal(toasts(ctx).length, 2);
  assert.deepEqual(here(draft(ctx).meta.board), stored);

  var none = await open();
  none.App.getState().docs.length = 0;
  none.App.getState().activeDocId = null;
  byId(none, 'boardBtn').click();
  assert.equal(shown(none, 'boardView'), false, 'no draft, no board');
});
