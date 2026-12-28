'use strict';

// The Board, in real Chromium (docs/adr/0052, stream #259 slice G3; finding DR-03 B). Opened as a
// file with the network refused: Tools › Board… opens a canvas with a card for each paragraph under
// its heading; the writer pins a note, moves a card, sees what it would change and applies it to
// the draft; an arrow tied to a card goes with it when Undo puts the paragraphs back; the board is
// still there after the page is opened again, and is in no export. At a phone's width the place
// fits and the keyboard leaves it. A copy of the page without the bundle says where the Board
// opens and keeps a stored board. Served by the hosted app, it all works under its
// Content-Security-Policy as it stands.
var test = require('node:test');
var assert = require('node:assert/strict');
var fs = require('node:fs');
var os = require('node:os');
var path = require('node:path');
var pathToFileURL = require('node:url').pathToFileURL;
var kit = require('./helpers/chromium.js');
var moves = require('./helpers/board-moves.js');
var heldAtLargest = require('./helpers/text-size.js').heldAtLargest;

var app = kit.hostedApp();
var PAGE = path.resolve(__dirname, '..', 'write_on.html');
var FILE = pathToFileURL(PAGE).href;
var BUNDLE = new URL('drawing/write-on-drawing.js', FILE).href;
var WHERE = /^The Board opens in the desktop app, the hosted app and the iPad home-screen app\./;
var AS_WRITTEN = ['Tides', 'The tide was out when we came.', 'The wall', 'Gulls sat along the wall.', 'Nets were drying on it.', 'The boats', 'Two boats were in.'];
var MOVED = ['Tides', 'The tide was out when we came.', 'The wall', 'Two boats were in.', 'Gulls sat along the wall.', 'Nets were drying on it.', 'The boats'];

/** The page at `url`, watched: every request that isn't data, and everything that went wrong. */
async function openPage(url, home, viewport) {
  var context = await app.browser.newContext({ viewport: viewport || { width: 1280, height: 800 } });
  var page = await context.newPage();
  var seen = { requests: [], elsewhere: [], problems: [] };
  // Nothing but the app's own files may answer: anything else is refused, as with no network.
  await context.route(function (target) { return !target.href.startsWith(home); }, function (route) { return route.abort(); });
  page.on('pageerror', function (err) { seen.problems.push(err.message); });
  page.on('console', function (msg) { if (msg.type() === 'error') seen.problems.push(msg.text()); });
  page.on('request', function (req) {
    var target = req.url();
    if (/^(data|blob|about):/.test(target)) return;
    seen.requests.push(target);
    if (!target.startsWith(home)) seen.elsewhere.push(target);
  });
  await page.goto(url);
  await page.waitForSelector('.wo-editable');
  await moves.seedPiece(page);
  return { context: context, page: page, seen: seen };
}

function focused(page) {
  return page.evaluate(function () { return document.activeElement.id || document.activeElement.className; });
}

function panel(page) {
  return page.evaluate(function () {
    var box = document.getElementById('boardChange');
    return box.classList.contains('wo-hidden') ? null : [document.getElementById('boardChangeTitle').textContent, document.getElementById('boardChangeDetail').textContent];
  });
}

/** "Two boats were in." dragged to the top of "The wall", above the gulls. */
async function moveBoatsToTheWall(page) {
  var at = await moves.spots(page);
  var boats = at['Two boats were in.'];
  var gulls = at['Gulls sat along the wall.'];
  await moves.drag(page, [boats.x, boats.y], [gulls.x, gulls.y - gulls.height / 2 - 4]);
}

test('opened as a file with no network: cards under their headings, a note, a card moved and applied, undone, and kept across a reload', async function () {
  var s = await openPage(FILE, 'file:');
  try {
    var page = s.page;
    assert.deepEqual(s.seen.requests, [FILE], 'the page asks for nothing until the Board is opened');

    await page.click('#toolsMenuBtn');
    assert.equal(await page.isVisible('#boardBtn'), true);
    await page.keyboard.press('Escape');
    await moves.openBoard(page);
    assert.deepEqual((await heldAtLargest(page, 'the Board\'s bar', '.wo-board-bar', false)).concat(await heldAtLargest(page, 'the Board\'s panel', '#boardPanel', false)), []); // Q2 (OQ-06 A); the canvas is the drawing bundle's own
    assert.deepEqual(await page.evaluate(function () {
      var view = document.getElementById('boardView').getBoundingClientRect();
      var host = document.getElementById('boardHost').getBoundingClientRect();
      var side = document.getElementById('boardPanel').getBoundingClientRect();
      return {
        title: document.getElementById('boardTitle').textContent,
        fills: [view.left, view.top, view.width, view.height],
        canvas: [host.left, host.top, host.width, host.height],
        panel: [side.left, side.width],
        draft: getComputedStyle(document.getElementById('appRoot')).visibility,
        bar: document.querySelectorAll('#boardHost [data-wo-drawing]').length,
        picture: document.querySelectorAll('#boardHost [data-testid="toolbar-image"]').length
      };
    }), { title: 'Board · “Tides”', fills: [0, 0, 1280, 800], canvas: [0, 52, 980, 748], panel: [980, 300], draft: 'hidden', bar: 0, picture: 0 },
    'the draft steps aside; the canvas and the panel have the window; no Done bar and no picture tool');
    assert.deepEqual(s.seen.requests, [FILE, BUNDLE], 'one script, from beside the page');
    assert.equal(await panel(page), null);
    assert.equal(await page.evaluate(function () { return window.WriteOnApp.getDoc().meta.board; }), undefined, 'a board nobody touched is not stored');

    // A note pinned at the foot of the board: stored a moment later, and nothing for the draft.
    await moves.draw(page, 'r', [80, 660], [200, 730]);
    await moves.settle(page);
    var scene = await moves.storedScene(page);
    assert.equal(scene.filter(function (e) { return e.type === 'rectangle' && !e.customData; }).length, 1);
    assert.equal(await panel(page), null);
    var at = await moves.spots(page);
    assert.deepEqual(Object.keys(at), ['1 · Tides', 'The tide was out when we came.', '2 · The wall', 'Gulls sat along the wall.', 'Nets were drying on it.', '3 · The boats', 'Two boats were in.']);
    assert.ok(at['2 · The wall'].x > at['1 · Tides'].x + 250 && at['3 · The boats'].x > at['2 · The wall'].x + 250, 'a column for each heading');
    assert.ok(Math.abs(at['Gulls sat along the wall.'].x - at['2 · The wall'].x) < 2, 'cards under their heading');
    assert.ok(at['Nets were drying on it.'].y > at['Gulls sat along the wall.'].y + at['Gulls sat along the wall.'].height / 2, 'in the draft\'s order, not overlapping');
    var words = scene.filter(function (e) { return e.type === 'text'; }).map(function (e) { return e.originalText; });
    assert.equal(words[1], '¶ 1\nThe tide was out when we came.');

    await moveBoatsToTheWall(page);
    assert.deepEqual(await panel(page), ['1 paragraph moved', '¶ 4 now comes first under “The wall”.']);
    assert.deepEqual(await moves.lines(page), AS_WRITTEN, 'the draft waits for Apply');
    await page.click('#boardApplyBtn');
    assert.deepEqual(await moves.lines(page), MOVED);
    assert.deepEqual(await panel(page), ['Applied to the draft', 'The draft’s paragraphs are in the order of the cards. Undo puts them back.']);
    assert.equal(await focused(page), 'boardUndoBtn');

    // An arrow from the gulls to the boats, tied to both cards.
    at = await moves.spots(page);
    var gulls = at['Gulls sat along the wall.'];
    var boats = at['Two boats were in.'];
    assert.ok(boats.y < gulls.y, 'the moved card stays where the writer put it');
    await page.mouse.click(30, 420); // the keyboard was on Undo: back to the canvas, on a bare part of it
    await moves.draw(page, 'a', [gulls.x + gulls.width / 2 - 6, gulls.y + gulls.height / 2 - 5], [boats.x + boats.width / 2 - 6, boats.y - boats.height / 4]);
    await moves.settle(page);
    scene = await moves.storedScene(page);
    var arrow = scene.filter(function (e) { return e.type === 'arrow'; }).pop();
    assert.equal(arrow.startBinding && arrow.startBinding.elementId, gulls.id);
    assert.equal(arrow.endBinding && arrow.endBinding.elementId, boats.id);
    assert.equal(await panel(page), null, 'drawing after Apply: nothing waits');

    // The cards put where the draft has them by the page take their arrows along. (Apply's own
    // Undo went when the arrow was drawn; the page's undo after leaving is checked below.)
    await moveBoatsToTheWall(page);
    at = await moves.spots(page);
    await moves.drag(page, [at['Two boats were in.'].x, at['Two boats were in.'].y], [at['The tide was out when we came.'].x, at['The tide was out when we came.'].y + 150]);
    assert.deepEqual((await panel(page))[0], '1 paragraph moved');
    await page.click('#boardUndoBtn');
    assert.equal(await panel(page), null, 'Undo before Apply puts the cards back');
    assert.equal(await focused(page), 'boardTitle');
    scene = await moves.storedScene(page);
    arrow = scene.filter(function (e) { return e.type === 'arrow'; }).pop();
    var card = scene.filter(function (e) { return e.id === boats.id; })[0];
    var tip = [arrow.x + arrow.points[arrow.points.length - 1][0], arrow.y + arrow.points[arrow.points.length - 1][1]];
    assert.ok(tip[0] > card.x - 30 && tip[0] < card.x + card.width + 30 && tip[1] > card.y - 30 && tip[1] < card.y + card.height + 30,
      'the arrow\'s end is at its card: ' + JSON.stringify([tip, card.x, card.y]));
    assert.deepEqual(await moves.lines(page), MOVED);

    // Back to the draft: the keyboard is in the paragraph it left, and the page's own undo undoes Apply.
    await page.click('#boardCloseBtn');
    assert.equal(await page.isVisible('#boardView'), false);
    assert.equal(await page.evaluate(function () { return getComputedStyle(document.getElementById('appRoot')).visibility; }), 'visible');
    assert.match(await focused(page), /wo-editable/);
    await page.evaluate(function () { window.WriteOnApp.performUndo(); });
    assert.deepEqual(await moves.lines(page), AS_WRITTEN);
    assert.equal((await moves.storedScene(page)).filter(function (e) { return e.type === 'arrow'; }).length, 1, 'undo is for the words: the board keeps its arrow');

    // In no export, file or count.
    var out = await page.evaluate(function () {
      var doc = window.WriteOnApp.getDoc();
      return {
        md: window.WriteOnCore.serializeWorkingMarkdown(doc),
        clean: window.WriteOnCore.serializeCleanMarkdown(doc),
        html: window.WriteOnNotes.html(doc, window.WriteOnCore, window.WriteOnPublish.renderHtmlRuns),
        words: window.WriteOnCore.computeDocumentStats(doc).activeWords
      };
    });
    assert.equal(/woBoard|excalidraw|¶/.test(out.md + out.clean + out.html), false);
    assert.equal(out.words, 26, 'the draft\'s own words, and no card\'s');

    // Opened again: the board is there, and its cards follow the draft as it now is.
    await page.waitForTimeout(400);
    await page.reload();
    await page.waitForSelector('.wo-editable');
    await moves.openBoard(page);
    assert.equal(await panel(page), null);
    await page.mouse.click(500, 700);
    await moves.draw(page, 'r', [300, 600], [380, 660]);
    await moves.settle(page);
    scene = await moves.storedScene(page);
    assert.deepEqual([scene.filter(function (e) { return e.type === 'arrow'; }).length, scene.filter(function (e) { return e.type === 'rectangle' && !e.customData; }).length], [1, 2]);
    at = await moves.spots(page);
    assert.ok(Math.abs(at['Two boats were in.'].x - at['3 · The boats'].x) < 2, 'the boats are back under their own heading');

    assert.deepEqual(s.seen.elsewhere, [], 'nothing was asked of anywhere else');
    assert.deepEqual(s.seen.problems, []);
  } finally {
    await s.context.close();
  }
});

test('at 390 px the Board fits the window, the panel is a short strip under the canvas that grows while a move waits, and Esc on the bar leaves', async function () {
  var s = await openPage(FILE, 'file:', { width: 390, height: 780 });
  try {
    var page = s.page;
    await page.evaluate(function () { document.getElementById('mobileBoardBtn').click(); });
    await moves.openBoard(page);
    assert.deepEqual((await heldAtLargest(page, 'the Board\'s bar at 390 px', '.wo-board-bar', false)).concat(await heldAtLargest(page, 'the Board\'s panel at 390 px', '#boardPanel', false)), []); // Q2 (OQ-06 A): the bar and the panel follow the text size
    var fits = await page.evaluate(function () {
      function box(id) { var r = document.getElementById(id).getBoundingClientRect(); return [Math.round(r.left), Math.round(r.top), Math.round(r.right), Math.round(r.bottom)]; }
      return { close: box('boardCloseBtn'), title: box('boardTitle'), host: box('boardHost'), panel: box('boardPanel'), list: document.getElementById('boardCards').open,
        fresh: box('boardNewBtn'), summary: box('boardCardsSummary'), wide: document.documentElement.scrollWidth };
    });
    assert.equal(fits.wide, 390, 'nothing runs off the side');
    assert.ok(fits.close[2] <= 390 && fits.close[3] - fits.close[1] >= 24 && fits.title[2] <= fits.close[0], 'the title stops short of the button, which is whole');
    assert.deepEqual(fits.host.slice(0, 3), [0, 52, 390]);
    assert.ok(fits.host[3] >= 700, 'the canvas has the room: ' + JSON.stringify(fits));
    assert.deepEqual([fits.panel[1], fits.panel[3]], [fits.host[3], 780], 'the panel is a strip under it');
    assert.equal(fits.list, false, 'the list is closed until asked for');
    assert.ok(fits.fresh[2] <= 390 && fits.fresh[3] <= 780 && fits.summary[3] <= 780, 'New card and the list\'s heading are whole in the strip');

    await moves.draw(page, 'r', [20, 520], [60, 560]);
    await moves.settle(page);
    var at = await moves.spots(page);
    await moves.drag(page, [at['Nets were drying on it.'].x, at['Nets were drying on it.'].y], [at['Gulls sat along the wall.'].x, at['Gulls sat along the wall.'].y - at['Gulls sat along the wall.'].height / 2 - 3]);
    assert.deepEqual(await panel(page), ['1 paragraph moved', '¶ 2 now comes after ¶ 3.']);
    var strip = await page.evaluate(function () {
      var r = document.getElementById('boardPanel').getBoundingClientRect();
      var apply = document.getElementById('boardApplyBtn').getBoundingClientRect();
      return { top: r.top, bottom: Math.round(r.bottom), apply: [apply.left >= 0, apply.right <= 390, apply.height >= 24] };
    });
    assert.ok(strip.top > 450 && strip.bottom === 780, 'a strip under the canvas: ' + JSON.stringify(strip));
    assert.deepEqual(strip.apply, [true, true, true]);

    await page.focus('#boardCloseBtn');
    await page.keyboard.press('Shift+Tab');
    await page.keyboard.press('Tab');
    assert.equal(await focused(page), 'boardCloseBtn');
    await page.keyboard.press('Escape');
    assert.equal(await page.isVisible('#boardView'), false);
    assert.deepEqual(await moves.lines(page), AS_WRITTEN, 'a move not applied leaves the draft as it was');
    await moves.openBoard(page);
    assert.deepEqual(await panel(page), ['1 paragraph moved', '¶ 2 now comes after ¶ 3.'], 'and waits on the board');
    assert.deepEqual(s.seen.problems, []);
  } finally {
    await s.context.close();
  }
});

test('a copy of the page without the bundle says where the Board opens, and keeps a stored board as it is', async function () {
  var dir = fs.mkdtempSync(path.join(os.tmpdir(), 'write-on-bare-'));
  fs.copyFileSync(PAGE, path.join(dir, 'write_on.html'));
  var s = await openPage(pathToFileURL(path.join(dir, 'write_on.html')).href, 'file:');
  try {
    var page = s.page;
    var stored = { v: 1, scene: { elements: [{ id: 'made-elsewhere', type: 'rectangle' }], files: {} }, order: ['x'], leads: { x: 'a lead' } };
    await page.evaluate(function (board) { window.WriteOnApp.getDoc().meta.board = board; }, stored);
    await page.click('#toolsMenuBtn');
    await page.click('#boardBtn');
    await page.waitForSelector('#toastContainer .wo-toast');
    assert.match(await page.textContent('#toastContainer .wo-toast >> nth=-1'), WHERE);
    assert.equal(await page.isVisible('#boardView'), false);
    assert.equal(await page.evaluate(function () { return getComputedStyle(document.getElementById('appRoot')).visibility; }), 'visible');
    // Through Source and back, and stored: the board is as it was made.
    await page.evaluate(function () { window.WriteOnApp.toggleSourceMode(); window.WriteOnApp.toggleSourceMode(); });
    assert.deepEqual(await page.evaluate(function () { return window.WriteOnApp.getDoc().meta.board; }), stored);
    assert.deepEqual(s.seen.elsewhere, []);
    assert.deepEqual(s.seen.problems.filter(function (p) { return !/ERR_FILE_NOT_FOUND/.test(p); }), [], 'only the missing bundle is reported');
  } finally {
    await s.context.close();
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('served by the hosted app under its Content-Security-Policy: the Board opens, a card is moved and applied', async function () {
  var s = await openPage(app.running.url + '/', app.running.url);
  try {
    var page = s.page;
    await moves.openBoard(page);
    await moves.draw(page, 'r', [80, 660], [200, 730]);
    await moves.settle(page);
    await moveBoatsToTheWall(page);
    assert.deepEqual(await panel(page), ['1 paragraph moved', '¶ 4 now comes first under “The wall”.']);
    await page.click('#boardApplyBtn');
    assert.deepEqual(await moves.lines(page), MOVED);
    await page.click('#boardUndoBtn');
    assert.deepEqual(await moves.lines(page), AS_WRITTEN);
    await page.click('#boardCloseBtn');
    assert.equal((await moves.storedScene(page)).filter(function (e) { return e.customData && e.customData.woBoard; }).length, 7);
    assert.deepEqual(s.seen.requests.filter(function (r) { return /\/drawing\//.test(r); }), [app.running.url + '/drawing/write-on-drawing.js'], 'one request for the canvas');
    assert.deepEqual(s.seen.elsewhere, []);
    assert.deepEqual(s.seen.problems, [], 'no Content-Security-Policy violation, no error');
  } finally {
    await s.context.close();
  }
});

/* Slice G4: the cards as a list for the keyboard, new cards, the looks, and "Board" in the view switch. */

function active(page) {
  return page.evaluate(function () {
    var on = document.activeElement;
    return { id: on.id, label: on.getAttribute('aria-label'), text: on.textContent.trim().slice(0, 40), inPanel: Boolean(on.closest('#boardPanel')), inCanvas: Boolean(on.closest('#boardHost')) };
  });
}

/** Tab (or Shift+Tab) until `is` is true of what has the keyboard; the path it took. Never through the canvas. */
async function tabTo(page, is, key) {
  var path = [];
  for (var i = 0; i < 40; i += 1) {
    await page.keyboard.press(key || 'Tab');
    var on = await active(page);
    path.push(on.label || on.id || on.text);
    assert.equal(on.inCanvas, false, 'the list is reached without crossing the canvas: ' + path.join(' > '));
    if (is(on)) return path;
  }
  throw new Error('not reached: ' + path.join(' > '));
}

function said(page) {
  return page.evaluate(function () { return document.getElementById('boardSaid').textContent; });
}

/** The stored board's card for a paragraph, by its words: the rectangle and its words. */
async function storedCard(page, words) {
  var scene = await moves.storedScene(page);
  var label = scene.filter(function (e) { return e.type === 'text' && e.containerId && e.originalText.indexOf(words) !== -1; })[0];
  return label ? { rect: scene.filter(function (e) { return e.id === label.containerId; })[0], label: label } : null;
}

test('with the keyboard alone: Board from the view switch, two paragraphs reordered in the list, applied, and a new card written', async function () {
  var s = await openPage(FILE, 'file:');
  try {
    var page = s.page;
    await page.evaluate(function () {
      var doc = window.WriteOnApp.getDoc();
      doc.blocks[doc.blocks.length - 1].ghosted = true;
    });
    var view = await page.evaluate(function () { return document.querySelector('#viewModeSwitch [aria-checked="true"]').getAttribute('data-mode'); });
    assert.deepEqual(await page.evaluate(function () {
      return Array.prototype.map.call(document.querySelectorAll('#viewModeSwitch button'), function (b) {
        return [b.textContent, b.getAttribute('role'), b.getBoundingClientRect().width > 0];
      });
    }), [['Write', 'radio', true], ['Edits', 'radio', true], ['Review', 'radio', true], ['Board', null, true]]);
    await page.focus('#viewModeSwitch [data-mode="review"]');
    await page.keyboard.press('Tab');
    assert.equal((await active(page)).id, 'viewBoardBtn', 'the fourth entry of the switch');
    await page.keyboard.press('Enter');
    await page.waitForSelector('#boardHost canvas.interactive');
    await page.waitForFunction(function () { return document.querySelectorAll('#boardList [data-card]').length === 4; });
    await moves.openBoard(page);
    assert.equal((await active(page)).inCanvas, true, 'the canvas has the keyboard, for its tools');

    // The panel comes before the canvas: Shift+Tab steps straight out of the canvas into the list,
    // and Tab from the bar reaches New card and the list without crossing the canvas's controls.
    await page.keyboard.press('Shift+Tab');
    assert.equal((await active(page)).inPanel, true);
    await tabTo(page, function (on) { return on.id === 'boardCloseBtn'; }, 'Shift+Tab');
    var path = await tabTo(page, function (on) { return on.label === 'Move ¶ 3 up'; });
    assert.deepEqual(path.slice(0, 2), ['boardNewBtn', 'boardCardsSummary']);
    await page.keyboard.press('Enter');
    assert.equal(await said(page), '¶ 3 is 1 of 2 under “The wall”.');
    assert.deepEqual(await panel(page), ['1 paragraph moved', '¶ 2 now comes after ¶ 3.']);
    assert.equal((await active(page)).label, 'Move ¶ 3 up', 'the keyboard stays on the control');
    assert.deepEqual(await moves.lines(page), AS_WRITTEN, 'the draft waits for Apply');

    // While the move waits its card has the accent outline and says where it came from; a ghosted card is grey.
    await moves.settle(page);
    var moved = await storedCard(page, 'Gulls sat along the wall.') ;
    var nets = await storedCard(page, 'Nets were drying on it.');
    var dressed = [moved, nets].filter(function (c) { return c.rect.strokeColor === '#b4571a'; });
    assert.equal(dressed.length, 1);
    assert.equal(dressed[0].rect.strokeWidth, 2);
    assert.match(dressed[0].label.originalText, /^¶ \d · moved from \d\n/);
    assert.ok(nets.rect.y < moved.rect.y, 'the canvas followed the list');
    var ghost = await storedCard(page, 'Two boats were in.');
    assert.equal(ghost.label.originalText, '¶ 4 · ghosted\nTwo boats were in.');
    assert.deepEqual([ghost.rect.opacity, ghost.label.strokeColor, nets.label.strokeColor], [45, '#6b675f', '#1b1b1f']);

    await tabTo(page, function (on) { return on.id === 'boardApplyBtn'; }, 'Shift+Tab');
    await page.keyboard.press('Enter');
    assert.deepEqual(await moves.lines(page), ['Tides', 'The tide was out when we came.', 'The wall', 'Nets were drying on it.', 'Gulls sat along the wall.', 'The boats', 'Two boats were in.']);
    assert.equal((await active(page)).id, 'boardUndoBtn');
    assert.deepEqual(await panel(page), ['Applied to the draft', 'The draft’s paragraphs are in the order of the cards. Undo puts them back.']);

    // A new card: its line typed in the list, moved to another column, applied.
    await tabTo(page, function (on) { return on.id === 'boardNewBtn'; });
    await page.keyboard.press('Enter');
    assert.equal((await active(page)).label, 'New card, not written yet: what its paragraph will do');
    await page.keyboard.type('Where the boats go in winter');
    await page.keyboard.press('Tab');
    assert.equal(await page.evaluate(function () { return document.getElementById('boardFreshTitle').textContent + ' / ' + document.getElementById('boardFreshDetail').textContent; }),
      '1 card not written yet / “Where the boats go in winter” becomes an empty paragraph with that note.');
    await tabTo(page, function (on) { return on.label === 'Move New card to column…'; });
    await page.keyboard.press('ArrowDown');
    await page.keyboard.press('ArrowDown');
    await page.keyboard.press('Enter'); // the arrows choose a column, Enter moves the card there (fq-32, slice K4)
    await page.waitForFunction(function () { return /under “The wall”\.$/.test(document.getElementById('boardSaid').textContent); });
    assert.equal(await said(page), 'New card is 3 of 3 under “The wall”.');
    await moves.settle(page);
    var fresh = await storedCard(page, 'Where the boats go in winter');
    assert.deepEqual([fresh.rect.strokeStyle, fresh.rect.customData.woBoard.kind, fresh.label.originalText], ['dashed', 'new', 'new · not written yet\nWhere the boats go in winter']);

    await tabTo(page, function (on) { return on.id === 'boardApplyBtn'; }, 'Shift+Tab');
    await page.keyboard.press('Enter');
    var after = await page.evaluate(function () {
      var doc = window.WriteOnApp.getDoc();
      return { lines: doc.blocks.map(function (b) { return window.WriteOnCore.shownVariant(b); }), notes: doc.meta.paragraphNotes.map(function (n) { return n.note; }), md: window.WriteOnCore.serializeWorkingMarkdown(doc) };
    });
    assert.equal(after.lines[after.lines.indexOf('Gulls sat along the wall.') + 1], '', 'an empty paragraph at the card\'s place');
    assert.deepEqual(after.notes, ['Where the boats go in winter']);
    assert.equal(after.md.indexOf('Where the boats go in winter'), -1, 'not in the file');
    var card = await storedCard(page, 'Where the boats go in winter');
    assert.deepEqual([card.rect.customData.woBoard.kind, card.rect.strokeStyle, card.label.originalText], ['card', 'dashed', '¶ 4 · not written yet\nWhere the boats go in winter']);

    // Undo is the page's own: the empty paragraph and its note go, and the card is a new card again.
    assert.equal((await active(page)).id, 'boardUndoBtn');
    await page.keyboard.press('Enter');
    var undone = await page.evaluate(function () {
      var doc = window.WriteOnApp.getDoc();
      return { empty: doc.blocks.filter(function (b) { return window.WriteOnCore.shownVariant(b) === ''; }).length, notes: doc.meta.paragraphNotes || null, fresh: document.getElementById('boardFreshTitle').textContent };
    });
    assert.deepEqual(undone, { empty: 0, notes: null, fresh: '1 card not written yet' });
    var back = await storedCard(page, 'Where the boats go in winter');
    assert.deepEqual([back.rect.customData.woBoard.kind, back.label.originalText], ['new', 'new · not written yet\nWhere the boats go in winter']);

    // Leaving returns the switch to the view it had.
    assert.equal((await active(page)).id, 'boardTitle');
    await page.keyboard.press('Tab');
    assert.equal((await active(page)).id, 'boardCloseBtn');
    await page.keyboard.press('Enter');
    assert.equal(await page.isVisible('#boardView'), false);
    assert.equal(await page.evaluate(function () { return document.querySelector('#viewModeSwitch [aria-checked="true"]').getAttribute('data-mode'); }), view);
    assert.deepEqual(s.seen.elsewhere, []);
    assert.deepEqual(s.seen.problems, []);
  } finally {
    await s.context.close();
  }
});

test('a selected card does not bring the canvas\'s panel of looks over the first column; a shape of the writer\'s does', async function () {
  var s = await openPage(FILE, 'file:');
  try {
    var page = s.page;
    await moves.openBoard(page);
    await moves.draw(page, 'r', [600, 600], [680, 660]);
    await moves.settle(page);
    function looks() { return page.evaluate(function () { var p = document.querySelector('#boardHost .selected-shape-actions'); return Boolean(p) && p.getBoundingClientRect().width > 0; }); }
    await page.mouse.click(600, 630);
    await page.waitForTimeout(200);
    assert.equal(await looks(), true, 'the writer\'s own shape has its looks');
    var at = await moves.spots(page);
    await page.mouse.click(at['The tide was out when we came.'].x, at['The tide was out when we came.'].y);
    await page.waitForTimeout(200);
    assert.equal(await looks(), false);
    assert.deepEqual(s.seen.problems, []);
  } finally {
    await s.context.close();
  }
});

test('at 390 px: Board in the More sheet\'s switch, the list opened and a card moved by keyboard, New card in reach', async function () {
  var s = await openPage(FILE, 'file:', { width: 390, height: 780 });
  try {
    var page = s.page;
    await page.click('#mobileMoreBtn');
    assert.deepEqual(await page.evaluate(function () {
      return Array.prototype.map.call(document.querySelectorAll('#mobileViewModeSwitch button'), function (b) { return b.textContent; });
    }), ['Write', 'Edits', 'Review', 'Board']);
    await page.click('#mobileBoardBtn');
    await moves.openBoard(page);
    assert.equal(await page.isVisible('#mobileActions'), false);
    await page.focus('#boardCardsSummary');
    await page.keyboard.press('Enter');
    await tabTo(page, function (on) { return on.label === 'Move ¶ 3 up'; });
    var size = await page.evaluate(function () {
      var r = document.activeElement.getBoundingClientRect();
      var panelBox = document.getElementById('boardPanel').getBoundingClientRect();
      var host = document.getElementById('boardHost').getBoundingClientRect();
      return { w: r.width, h: r.height, shown: r.top >= panelBox.top && r.bottom <= panelBox.bottom, host: host.height, wide: document.documentElement.scrollWidth };
    });
    assert.ok(size.w >= 40 && size.h >= 40, 'a control a thumb can hit: ' + JSON.stringify(size));
    assert.equal(size.shown, true, 'scrolled into the strip');
    assert.ok(size.host >= 380, 'the canvas keeps most of the window: ' + JSON.stringify(size));
    assert.equal(size.wide, 390);
    await page.keyboard.press('Enter');
    assert.deepEqual(await panel(page), ['1 paragraph moved', '¶ 2 now comes after ¶ 3.']);
    await page.click('#boardApplyBtn');
    assert.deepEqual(await moves.lines(page), ['Tides', 'The tide was out when we came.', 'The wall', 'Nets were drying on it.', 'Gulls sat along the wall.', 'The boats', 'Two boats were in.']);
    assert.deepEqual(s.seen.problems, []);
  } finally {
    await s.context.close();
  }
});
