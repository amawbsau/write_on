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

test('at 390 px the Board fits the window, the panel shows only while a move waits, and Esc on the bar leaves', async function () {
  var s = await openPage(FILE, 'file:', { width: 390, height: 780 });
  try {
    var page = s.page;
    await page.evaluate(function () { document.getElementById('mobileBoardBtn').click(); });
    await moves.openBoard(page);
    var fits = await page.evaluate(function () {
      function box(id) { var r = document.getElementById(id).getBoundingClientRect(); return [Math.round(r.left), Math.round(r.top), Math.round(r.right), Math.round(r.bottom)]; }
      return { close: box('boardCloseBtn'), title: box('boardTitle'), host: box('boardHost'), panel: getComputedStyle(document.getElementById('boardPanel')).display, wide: document.documentElement.scrollWidth };
    });
    assert.equal(fits.wide, 390, 'nothing runs off the side');
    assert.ok(fits.close[2] <= 390 && fits.close[3] - fits.close[1] >= 24 && fits.title[2] <= fits.close[0], 'the title stops short of the button, which is whole');
    assert.deepEqual(fits.host, [0, 52, 390, 780]);
    assert.equal(fits.panel, 'none');

    await moves.draw(page, 'r', [20, 700], [60, 740]);
    await moves.settle(page);
    var at = await moves.spots(page);
    await moves.drag(page, [at['Nets were drying on it.'].x, at['Nets were drying on it.'].y], [at['Gulls sat along the wall.'].x, at['Gulls sat along the wall.'].y - at['Gulls sat along the wall.'].height / 2 - 3]);
    assert.deepEqual(await panel(page), ['1 paragraph moved', '¶ 2 now comes after ¶ 3.']);
    var strip = await page.evaluate(function () {
      var r = document.getElementById('boardPanel').getBoundingClientRect();
      var apply = document.getElementById('boardApplyBtn').getBoundingClientRect();
      return { top: r.top, bottom: Math.round(r.bottom), apply: [apply.left >= 0, apply.right <= 390, apply.height >= 24] };
    });
    assert.ok(strip.top > 500 && strip.bottom === 780, 'a strip under the canvas');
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
