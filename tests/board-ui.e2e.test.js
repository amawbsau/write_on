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
  var bridge = { opens: [], closed: 0, extra: [], busy: false, made: 0 };
  bridge.openBoard = function (options) {
    bridge.opens.push(options);
    var cards = {};
    ((options.scene && options.scene.elements) || []).forEach(function (e) {
      if (e.block) cards[(options.renames && options.renames[e.block]) || e.block] = { kind: e.kind, x: e.x, y: e.y, text: e.text, line: e.line };
      else bridge.extra.push(e);
    });
    function places(fresh) {
      return Object.keys(cards).map(function (id) {
        var place = { id: id, kind: cards[id].kind, x: cards[id].x, y: cards[id].y, width: 260, height: 60, fresh: Boolean(fresh[id]) };
        if (place.kind === 'new') place.text = cards[id].text;
        return place;
      });
    }
    function addNew(card) {
      bridge.made += 1;
      cards[Board.NEW + bridge.made] = { kind: 'new', x: card.x, y: card.y, text: card.text };
    }
    bridge.cards = cards;
    bridge.handle = {
      leftOut: Boolean(bridge.leftOut),
      setCards: function (items) {
        var fresh = {};
        var next = {};
        var wanted = {};
        items.forEach(function (item) {
          wanted[item.id] = true;
          if (!cards[item.id]) fresh[item.id] = true;
          next[item.id] = Object.assign({ x: 0, y: 0 }, cards[item.id], { kind: item.kind, text: item.text, faded: item.faded, moved: Boolean(item.moved), line: item.planned ? item.words : undefined });
        });
        var kept = Object.keys(cards).filter(function (id) { return !wanted[id] && (cards[id].kind === 'new' || typeof cards[id].line === 'string'); })
          .map(function (id) { return cards[id]; });
        Object.keys(cards).forEach(function (id) { delete cards[id]; });
        Object.assign(cards, next);
        // The writer's new cards stay; one whose paragraph has gone is a new card again.
        kept.forEach(function (card) { addNew(card.kind === 'new' ? card : { x: card.x, y: card.y, text: options.labels.newCard + '\n' + card.line }); });
        return places(fresh);
      },
      move: function (moves) {
        moves.forEach(function (m) { cards[m.id].x = m.x; cards[m.id].y = m.y; });
        return places({});
      },
      addCard: function (card) { addNew(card); return places({}); },
      setWords: function (id, text) { cards[id].text = text; return places({}); },
      remove: function (id) { delete cards[id]; return places({}); },
      adopt: function (list) {
        list.forEach(function (a) {
          cards[a.block] = Object.assign(cards[a.from], { kind: 'card', line: a.line });
          delete cards[a.from];
        });
      },
      busy: function () { return bridge.busy; },
      scene: function () {
        var elements = Object.keys(cards).map(function (id) { return { block: id, kind: cards[id].kind, x: cards[id].x, y: cards[id].y, text: cards[id].text, line: cards[id].line }; });
        return { elements: elements.concat(bridge.extra), files: {}, background: '#faf8f4' };
      },
      fit: function () { bridge.fitted = (bridge.fitted || 0) + 1; },
      close: function () { bridge.closed += 1; }
    };
    /** The writer drags a card (or draws: no id), or types in one. */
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

  // A paragraph written since, in the column the moved card came from: its card is added there, the
  // move still waits (slice K4, fq-32, after the review of #400), and the note stays.
  var doc = draft(ctx);
  doc.blocks.push(ctx.Core.createBlock('p', ['A paragraph written since.']));
  await openBoard(ctx);
  assert.deepEqual([ctx.bridge.cards[boats].x, ctx.bridge.cards[boats].y], [0, 30], 'the moved card is where the writer left it');
  assert.equal(byId(ctx, 'boardChangeTitle').textContent, '1 paragraph moved');
  assert.equal(ctx.bridge.cards[cardId(ctx, 'A paragraph written since.')].x, 2 * (260 + Board.GAP_X), 'the new card is under its heading');
  assert.deepEqual(here(ctx.bridge.extra.pop()), { note: 'ask Priya for the chart' });
  byId(ctx, 'boardCloseBtn').click();

  // The draft's own order changed (two paragraphs of a column swapped): there the draft wins.
  var wall = doc.blocks.findIndex(function (b) { return words(ctx, b) === 'Gulls sat along the wall.'; });
  var nets = doc.blocks.findIndex(function (b) { return words(ctx, b) === 'Nets were drying on it.'; });
  var moved = doc.blocks.splice(nets, 1)[0];
  doc.blocks.splice(wall, 0, moved);
  await openBoard(ctx);
  assert.ok(ctx.bridge.cards[cardId(ctx, 'Nets were')].y < ctx.bridge.cards[cardId(ctx, 'Gulls sat')].y, 'that column is stacked in the draft\'s order');
});

function cardIdIn(doc, id) {
  return doc.blocks.some(function (b) { return b.id === id; });
}

test('the board is kept through Source; a card finds its paragraph again when its id is new, and a ghosted paragraph\'s card is faded', async function () {
  var ctx = await open();
  await openBoard(ctx);
  var nets = cardId(ctx, 'Nets');
  ctx.bridge.drag(nets, { x: 400, y: 777 });
  byId(ctx, 'boardCloseBtn').click();
  ctx.App.toggleSourceMode();
  ctx.App.toggleSourceMode();
  assert.equal(draft(ctx).meta.board.v, 1, 'the board is kept through Source');
  assert.equal(cardIdIn(draft(ctx), nets), true, 'and so are the paragraphs\' ids');
  draft(ctx).blocks.forEach(function (b) { b.id += '-elsewhere'; }); // as another device's copy of the draft has them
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

/* Slice G4: the cards as a list, new cards, the moved card's look, and "Board" in the view switch. */

function listed(ctx) {
  return here(Array.prototype.map.call(byId(ctx, 'boardList').querySelectorAll('.wo-board-col'), function (col) {
    return [col.querySelector('h4').textContent].concat(Array.prototype.map.call(col.querySelectorAll('[data-card]'), function (row) {
      var line = row.querySelector('input');
      return line ? 'new: ' + line.value : row.querySelector('.wo-board-words').textContent;
    }));
  }));
}

function named(ctx, label) {
  return Array.prototype.filter.call(byId(ctx, 'boardList').querySelectorAll('[aria-label]'), function (node) {
    return node.getAttribute('aria-label') === label;
  })[0];
}

function choose(ctx, control, value) {
  control.value = value;
  control.dispatchEvent(new ctx.win.Event('change', { bubbles: true }));
}

test('the cards are a list in the panel: each column with its cards, each card with ways to move it', async function () {
  var ctx = await open();
  await openBoard(ctx);
  assert.deepEqual(listed(ctx), [
    ['1 · Tides', '¶ 1 The tide was out when we came.'],
    ['2 · The wall', '¶ 2 Gulls sat along the wall.', '¶ 3 Nets were drying on it.'],
    ['3 · The boats', '¶ 4 Two boats were in.']
  ]);
  assert.equal(byId(ctx, 'boardCardsSummary').textContent, 'Cards (4)');
  assert.equal(byId(ctx, 'boardCards').open, true);
  assert.equal(byId(ctx, 'boardSaid').getAttribute('role'), 'status');
  assert.equal(named(ctx, 'Move ¶ 2 up').getAttribute('aria-disabled'), 'true', 'first in its column');
  assert.equal(named(ctx, 'Move ¶ 3 down').getAttribute('aria-disabled'), 'true');
  assert.equal(named(ctx, 'Move ¶ 3 up').hasAttribute('aria-disabled'), false);
  assert.deepEqual(here(Array.prototype.map.call(named(ctx, 'Move ¶ 3 to column…').options, function (o) { return o.textContent; })),
    ['To column…', '1 · Tides', '3 · The boats']);
});

test('a card moved in the list moves on the canvas, is said, and is applied to the draft; focus stays on the control', async function () {
  var ctx = await open();
  await openBoard(ctx);
  var gulls = cardId(ctx, 'Gulls');
  var nets = cardId(ctx, 'Nets');
  var up = named(ctx, 'Move ¶ 3 up');
  up.focus();
  up.click();
  assert.equal(ctx.bridge.cards[nets].y < ctx.bridge.cards[gulls].y, true, 'the canvas followed');
  assert.deepEqual(listed(ctx)[1], ['2 · The wall', '¶ 3 Nets were drying on it.', '¶ 2 Gulls sat along the wall.']);
  assert.equal(byId(ctx, 'boardSaid').textContent, '¶ 3 is 1 of 2 under “The wall”.');
  assert.equal(byId(ctx, 'boardChangeTitle').textContent, '1 paragraph moved');
  assert.equal(ctx.doc.activeElement, named(ctx, 'Move ¶ 3 up'), 'the keyboard is where it was');
  assert.equal(ctx.bridge.cards[nets].moved || ctx.bridge.cards[gulls].moved, true, 'the moved card is dressed at once');

  named(ctx, 'Move ¶ 3 up').click();
  assert.equal(byId(ctx, 'boardSaid').textContent, '¶ 3 is 1 of 2 under “The wall”. It cannot go further that way.');
  named(ctx, 'Move ¶ 3 down').click();
  assert.equal(byId(ctx, 'boardSaid').textContent, '¶ 3 is 2 of 2 under “The wall”. The cards are in the draft’s order.');
  assert.equal(shown(ctx, 'boardChange'), false);

  var to = named(ctx, 'Move ¶ 4 to column…');
  choose(ctx, to, '');
  assert.equal(shown(ctx, 'boardChange'), false, 'the prompt is no column');
  choose(ctx, to, to.options[2].value);
  assert.deepEqual(listed(ctx)[1], ['2 · The wall', '¶ 2 Gulls sat along the wall.', '¶ 3 Nets were drying on it.', '¶ 4 Two boats were in.']);
  assert.deepEqual(listed(ctx)[2], ['3 · The boats']);
  assert.equal(byId(ctx, 'boardList').querySelectorAll('.wo-board-none').length, 1);
  assert.equal(byId(ctx, 'boardSaid').textContent, '¶ 4 is 3 of 3 under “The wall”.');
  assert.equal(ctx.doc.activeElement, named(ctx, 'Move ¶ 4 to column…'));
  byId(ctx, 'boardApplyBtn').click();
  assert.deepEqual(here(paragraphs(ctx)).slice(-3), ['Nets were drying on it.', 'Two boats were in.', 'The boats']);
  await tick(1600);
  assert.equal(draft(ctx).meta.board.v, 1);
});

test('New card: a card not written yet, its line typed in the list; Apply makes it an empty paragraph with that note, and Undo takes it back', async function () {
  var ctx = await open();
  await openBoard(ctx);
  var before = markdown(ctx);
  byId(ctx, 'boardNewBtn').click();
  var id = Board.NEW + '1';
  assert.equal(ctx.bridge.cards[id].text, Board.newText(''));
  assert.equal(ctx.bridge.cards[id].x, 2 * (260 + Board.GAP_X), 'at the foot of the last column');
  assert.equal(ctx.bridge.cards[id].y > ctx.bridge.cards[cardId(ctx, 'Two boats')].y, true);
  assert.deepEqual(listed(ctx)[2], ['3 · The boats', '¶ 4 Two boats were in.', 'new: ']);
  var line = byId(ctx, 'boardList').querySelector('input');
  assert.equal(ctx.doc.activeElement, line, 'ready for its line');
  assert.equal(byId(ctx, 'boardSaid').textContent, 'New card added. New card is 2 of 2 under “The boats”.');
  assert.equal(byId(ctx, 'boardFreshTitle').textContent, '1 card not written yet');
  assert.equal(byId(ctx, 'boardFreshDetail').textContent, 'It becomes an empty paragraph.');
  assert.equal(byId(ctx, 'boardChangeTitle').textContent, '');
  assert.equal(shown(ctx, 'boardApplyBtn'), true);
  assert.equal(shown(ctx, 'boardUndoBtn'), false, 'nothing moved: nothing to undo');

  choose(ctx, line, '  Where the boats  go in winter ');
  assert.equal(ctx.bridge.cards[id].text, 'new · not written yet\nWhere the boats go in winter');
  assert.equal(byId(ctx, 'boardFreshDetail').textContent, '“Where the boats go in winter” becomes an empty paragraph with that note.');
  assert.equal(byId(ctx, 'boardList').querySelector('input'), line, 'the list is not made again under the writer\'s hands');
  named(ctx, 'Move New card up').click();
  assert.deepEqual(listed(ctx)[2], ['3 · The boats', 'new: Where the boats go in winter', '¶ 4 Two boats were in.']);
  assert.equal(markdown(ctx), before, 'the draft waits for Apply');

  byId(ctx, 'boardApplyBtn').click();
  var blocks = draft(ctx).blocks;
  var boats = blocks.findIndex(function (b) { return words(ctx, b) === 'Two boats were in.'; });
  var made = blocks[boats - 1];
  assert.equal(words(ctx, made), '');
  assert.equal(made.type, 'p');
  assert.deepEqual(here(draft(ctx).meta.paragraphNotes), [{ blockId: made.id, lead: '', note: 'Where the boats go in winter' }]);
  assert.equal(ctx.bridge.cards[id], undefined);
  assert.equal(ctx.bridge.cards[made.id].text, '¶ 4 · not written yet\nWhere the boats go in winter', 'the card is that paragraph\'s card');
  assert.deepEqual(listed(ctx)[2], ['3 · The boats', '¶ 4 · not written yet Where the boats go in winter', '¶ 5 Two boats were in.']);
  assert.equal(byId(ctx, 'boardChangeTitle').textContent, 'Applied to the draft');
  assert.equal(byId(ctx, 'boardFreshTitle').textContent, '');
  assert.equal(markdown(ctx).indexOf('Where the boats go in winter'), -1, 'the note is not in the file');

  byId(ctx, 'boardUndoBtn').click();
  assert.equal(markdown(ctx), before);
  assert.equal(draft(ctx).meta.paragraphNotes, undefined);
  assert.equal(ctx.bridge.cards[made.id], undefined);
  assert.equal(ctx.bridge.cards[Board.NEW + '2'].text, 'new · not written yet\nWhere the boats go in winter', 'a new card again');
  assert.equal(byId(ctx, 'boardFreshTitle').textContent, '1 card not written yet');

  named(ctx, 'Remove this new card').click();
  assert.equal(ctx.bridge.cards[Board.NEW + '2'], undefined);
  assert.equal(shown(ctx, 'boardChange'), false);
  assert.equal(byId(ctx, 'boardSaid').textContent, 'New card removed.');
  assert.equal(ctx.doc.activeElement, byId(ctx, 'boardNewBtn'));
});

test('a new card typed in on the canvas shows in the list, and is kept with the board', async function () {
  var ctx = await open();
  byId(ctx, 'boardBtn').click();
  byId(ctx, 'boardNewBtn').click();
  assert.equal(byId(ctx, 'boardList').children.length, 0, 'no canvas yet: no card');
  await openBoard(ctx);
  byId(ctx, 'boardNewBtn').click();
  ctx.bridge.drag(Board.NEW + '1', { text: 'new · not written yet\nWhy the nets' });
  assert.equal(byId(ctx, 'boardList').querySelector('input').value, 'Why the nets');
  byId(ctx, 'boardCloseBtn').click();
  await openBoard(ctx);
  assert.equal(byId(ctx, 'boardFreshTitle').textContent, '1 card not written yet');
  assert.equal(byId(ctx, 'boardList').querySelector('input').value, 'Why the nets');
});

test('while one move waits its card is dressed as moved, a moment after the writer lets go', async function () {
  var ctx = await open();
  await openBoard(ctx);
  var boats = cardId(ctx, 'Two boats');
  var gulls = ctx.bridge.cards[cardId(ctx, 'Gulls')];
  ctx.bridge.busy = true;
  ctx.bridge.drag(boats, { x: gulls.x, y: gulls.y - 10 });
  await tick(320);
  assert.equal(ctx.bridge.cards[boats].moved, false, 'not under the writer\'s hand');
  ctx.bridge.busy = false;
  await tick(320);
  assert.equal(ctx.bridge.cards[boats].moved, true);
  assert.equal(ctx.bridge.cards[boats].text, '¶ 2 · moved from 4\nTwo boats were in.');
  byId(ctx, 'boardUndoBtn').click();
  assert.equal(ctx.bridge.cards[boats].moved, false);
  assert.equal(ctx.bridge.cards[boats].text, '¶ 4\nTwo boats were in.');
});

test('"Board" in the view switch opens the place and is no view of the page: the switch keeps the view it had', async function () {
  var ctx = await open();
  var entry = byId(ctx, 'viewModeSwitch').querySelector('[data-place="board"]');
  assert.equal(entry.textContent, 'Board');
  assert.equal(entry.hasAttribute('role'), false, 'a button that opens a place, not a radio');
  assert.equal(entry.getAttribute('aria-haspopup'), 'dialog');
  var view = ctx.App.getState().settings.viewMode;
  var checked = byId(ctx, 'viewModeSwitch').querySelector('[aria-checked="true"]').getAttribute('data-mode');
  entry.click();
  await tick();
  assert.equal(shown(ctx, 'boardView'), true);
  assert.equal(ctx.App.getState().settings.viewMode, view);
  byId(ctx, 'boardCloseBtn').click();
  assert.equal(byId(ctx, 'viewModeSwitch').querySelector('[aria-checked="true"]').getAttribute('data-mode'), checked);
  assert.equal(byId(ctx, 'viewModeSwitch').querySelectorAll('[role="radio"]').length, 3);

  byId(ctx, 'mobileMoreBtn').click();
  assert.equal(shown(ctx, 'mobileActions'), true);
  assert.equal(byId(ctx, 'mobileBoardBtn').parentNode, byId(ctx, 'mobileViewModeSwitch'), 'the More sheet\'s one way to the Board is in its switch');
  byId(ctx, 'mobileBoardBtn').click();
  await tick();
  assert.equal(shown(ctx, 'boardView'), true);
  assert.equal(shown(ctx, 'mobileActions'), false, 'the More sheet closes');
  assert.equal(byId(ctx, 'mobileMoreBtn').getAttribute('aria-expanded'), 'false');
});

test('Tab stays in the Board: from its last control to its first, and Shift+Tab from its title to its last (P5)', async function () {
  var ctx = await open();
  await openBoard(ctx);
  // jsdom lays nothing out: say that the place's controls are on screen, as a browser would.
  ctx.win.Element.prototype.getClientRects = function () { return [{}]; };
  var view = byId(ctx, 'boardView');
  var stops = ctx.win.WriteOnFocusLoop.stops(view);
  assert.ok(stops.length > 2, 'the bar, the panel and the list');
  assert.equal(stops[0], byId(ctx, 'boardCloseBtn'));
  function tab(target, shift) {
    target.focus();
    var ev = new ctx.win.KeyboardEvent('keydown', { key: 'Tab', shiftKey: Boolean(shift), bubbles: true, cancelable: true });
    target.dispatchEvent(ev);
    return ev.defaultPrevented;
  }
  assert.equal(tab(stops[stops.length - 1]), true);
  assert.equal(ctx.doc.activeElement, stops[0], 'Tab past the last control comes round to the first');
  assert.equal(tab(byId(ctx, 'boardTitle'), true), true);
  assert.equal(ctx.doc.activeElement, stops[stops.length - 1], 'Shift+Tab from the title goes to the last, not to the page behind');
  assert.equal(tab(stops[1]), false, 'in between, Tab is the browser\'s');
  assert.equal(shown(ctx, 'boardView'), true);
  await appDom.closeApp(ctx.dom);
});

test('a board opened without something it held says so, stores nothing by opening, and gives a shape\'s link to the app (ADR 0084)', async function () {
  var ctx = await open();
  ctx.bridge.leftOut = true;
  await openBoard(ctx);
  assert.ok(toasts(ctx).includes(Board.LEFT_OUT));
  assert.equal(draft(ctx).meta.board, undefined);
  var went = [];
  ctx.win.open = function (url) { went.push(url); };
  ctx.bridge.opens[0].openLink('https://example.com/a');
  ctx.bridge.opens[0].openLink('beside.html');
  assert.deepEqual(went, ['https://example.com/a']);
  byId(ctx, 'boardCloseBtn').click();
  assert.equal(draft(ctx).meta.board, undefined);
  await appDom.closeApp(ctx.dom);
});

// Stream #259 slice K4, fq-32: the Board's three smaller faults.
function key(ctx, node, name) {
  var ev = new ctx.win.KeyboardEvent('keydown', { key: name, bubbles: true, cancelable: true });
  node.dispatchEvent(ev);
  return ev;
}

/** An arrow on the closed list, as Chromium on Windows and Linux answers it: the choice changes at once. */
function arrowTo(ctx, pick, value) {
  key(ctx, pick, 'ArrowDown');
  choose(ctx, pick, value);
}

test('"To column…" by the arrow keys waits for Enter: the card moves once, to the column chosen (fq-32)', async function () {
  var ctx = await open();
  await openBoard(ctx);
  var tide = cardId(ctx, 'The tide');
  var was = Object.assign({}, ctx.bridge.cards[tide]);
  var to = named(ctx, 'Move ¶ 1 to column…');
  to.focus();
  arrowTo(ctx, to, to.options[1].value);
  assert.equal(ctx.bridge.cards[tide].x, was.x, 'passing "The wall" moves nothing');
  assert.equal(shown(ctx, 'boardChange'), false);
  assert.equal(byId(ctx, 'boardSaid').textContent, '2 · The wall: press Enter to move ¶ 1 there, Esc to leave it.');
  assert.equal(named(ctx, 'Move ¶ 1 to column…'), to, 'the list is not made again under the writer\'s hands');
  arrowTo(ctx, to, to.options[2].value);
  assert.equal(ctx.bridge.cards[tide].x, was.x);
  assert.equal(byId(ctx, 'boardSaid').textContent, '3 · The boats: press Enter to move ¶ 1 there, Esc to leave it.');
  var enter = key(ctx, to, 'Enter');
  assert.equal(enter.defaultPrevented, true);
  assert.deepEqual(listed(ctx), [['1 · Tides'], ['2 · The wall', '¶ 2 Gulls sat along the wall.', '¶ 3 Nets were drying on it.'], ['3 · The boats', '¶ 4 Two boats were in.', '¶ 1 The tide was out when we came.']]);
  assert.equal(byId(ctx, 'boardSaid').textContent, '¶ 1 is 2 of 2 under “The boats”.');
  assert.equal(ctx.doc.activeElement, named(ctx, 'Move ¶ 1 to column…'), 'the keyboard is where it was');
  assert.equal(ctx.bridge.cards[tide].x, 2 * (260 + Board.GAP_X));
});

test('a column passed with the arrows is let go by Esc or by leaving; a choice from the open list moves at once (fq-32)', async function () {
  var ctx = await open();
  await openBoard(ctx);
  var tide = cardId(ctx, 'The tide');
  var to = named(ctx, 'Move ¶ 1 to column…');
  to.focus();
  arrowTo(ctx, to, to.options[1].value);
  var esc = key(ctx, to, 'Escape');
  assert.equal(to.value, '', 'back to "To column…"');
  assert.equal(ctx.bridge.cards[tide].x, 0);
  assert.equal(shown(ctx, 'boardView'), true, 'Esc let the choice go; it did not leave the Board');
  assert.equal(esc.defaultPrevented, true);
  assert.equal(byId(ctx, 'boardSaid').textContent, '¶ 1 stays where it is.');
  key(ctx, to, 'Enter');
  assert.equal(ctx.bridge.cards[tide].x, 0, 'Enter with no column chosen moves nothing');

  arrowTo(ctx, to, to.options[2].value);
  named(ctx, 'Move ¶ 2 down').focus();
  to.dispatchEvent(new ctx.win.FocusEvent('focusout', { bubbles: true }));
  assert.equal(to.value, '', 'left without Enter: nothing chosen');
  assert.equal(ctx.bridge.cards[tide].x, 0);

  // The open list (a pointer, or a Mac's menu, opened by a key some time before): choosing is the move.
  key(ctx, to, 'ArrowDown');
  await tick();
  choose(ctx, to, to.options[1].value);
  assert.equal(ctx.bridge.cards[tide].x, 260 + Board.GAP_X);
  assert.equal(byId(ctx, 'boardSaid').textContent, '¶ 1 is 3 of 3 under “The wall”.');

  key(ctx, byId(ctx, 'boardCloseBtn'), 'Escape');
  assert.equal(shown(ctx, 'boardView'), false, 'Esc with nothing held leaves the Board as before');
});

function addParagraph(ctx, after, text) {
  var doc = draft(ctx);
  var at = doc.blocks.findIndex(function (b) { return words(ctx, b) === after; });
  doc.blocks.splice(at + 1, 0, ctx.Core.createBlock('p', [text]));
}

test('a move not yet applied waits through a change to another part of the draft (fq-32)', async function () {
  var ctx = await open();
  await openBoard(ctx);
  var boats = cardId(ctx, 'Two boats');
  ctx.bridge.drag(boats, { x: 0, y: 30 });
  assert.equal(byId(ctx, 'boardChangeTitle').textContent, '1 paragraph moved');
  byId(ctx, 'boardCloseBtn').click();
  addParagraph(ctx, 'Nets were drying on it.', 'Written since, under The wall.');
  await openBoard(ctx);
  assert.deepEqual([ctx.bridge.cards[boats].x, ctx.bridge.cards[boats].y], [0, 30], 'the card is where the writer left it');
  assert.equal(byId(ctx, 'boardChangeTitle').textContent, '1 paragraph moved', 'and its move still waits');
  assert.deepEqual(listed(ctx)[1], ['2 · The wall', '¶ 2 Gulls sat along the wall.', '¶ 3 Nets were drying on it.', '¶ 4 Written since, under The wall.']);
  byId(ctx, 'boardApplyBtn').click();
  assert.deepEqual(here(paragraphs(ctx)), ['Tides', 'Two boats were in.', 'The tide was out when we came.', 'The wall', 'Gulls sat along the wall.', 'one gull', 'Nets were drying on it.', 'Written since, under The wall.', 'The boats']);
});

test('a new card is not left under a paragraph written since, when its column is stacked again (fq-32)', async function () {
  var ctx = await open();
  await openBoard(ctx);
  byId(ctx, 'boardNewBtn').click();
  var fresh = Board.NEW + '1';
  var boats = cardId(ctx, 'Two boats');
  byId(ctx, 'boardCloseBtn').click();
  addParagraph(ctx, 'Two boats were in.', 'A third came in at dusk.');
  await openBoard(ctx);
  var third = cardId(ctx, 'A third came');
  var made = Object.keys(ctx.bridge.cards).filter(function (id) { return ctx.bridge.cards[id].kind === 'new'; })[0];
  assert.equal(Boolean(made || fresh), true);
  var ys = [ctx.bridge.cards[boats].y, ctx.bridge.cards[third].y, ctx.bridge.cards[made].y];
  assert.equal(ys[0] < ys[1] && ys[1] + 60 <= ys[2], true, 'each below the one before, the new card last: ' + ys.join(', '));
  assert.deepEqual(listed(ctx)[2], ['3 · The boats', '¶ 4 Two boats were in.', '¶ 5 A third came in at dusk.', 'new: ']);
});
