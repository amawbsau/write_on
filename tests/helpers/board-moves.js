'use strict';

// What the Board's journeys share (tests/board.journey.test.js in Chromium, the Electron journey):
// a draft with headings, the Board opened from Tools, and cards moved as a writer moves them. Each
// takes a Playwright page (or an Electron window).

var PIECE = '# Tides\n\nThe tide was out when we came.\n\n## The wall\n\nGulls sat along the wall.\n\nNets were drying on it.\n\n## The boats\n\nTwo boats were in.\n';

/** A draft of three headings and four paragraphs, open in the page. */
function seedPiece(page) {
  return page.evaluate(function (text) {
    var piece = window.WriteOnCore.parseWorkingMarkdown(text, { title: 'Tides' });
    window.WriteOnApp.getState().docs.unshift(piece);
    window.WriteOnApp.switchDraft(piece.id);
  }, PIECE);
}

/** Tools › Board…, and the canvas there with its cards. */
async function openBoard(page) {
  await page.evaluate(function () { document.getElementById('boardBtn').click(); });
  await page.waitForSelector('#boardHost canvas.interactive');
  await page.waitForSelector('#boardHost .wo-drawing[data-wo-view]');
  await page.waitForFunction(function () { return document.getElementById('boardNote').textContent === ''; });
  await page.waitForTimeout(350);
}

/** The draft's lines with words, in order. */
function lines(page) {
  return page.evaluate(function () {
    return window.WriteOnApp.getDoc().blocks.map(function (b) { return window.WriteOnCore.shownVariant(b); }).filter(Boolean);
  });
}

/** The stored board's elements, once the board has been stored since `since` (a count of stores seen). */
async function storedScene(page) {
  await page.waitForFunction(function () { return Boolean(window.WriteOnApp.getDoc().meta.board); });
  return page.evaluate(function () { return window.WriteOnApp.getDoc().meta.board.scene.elements; });
}

/**
 * Where each card and heading is in the window, by its first words: { words: { x, y, width, height, id } }
 * (x, y its centre). Read from the stored board and the canvas's view, so the board must have been stored.
 */
async function spots(page) {
  await page.waitForTimeout(300);
  var elements = await storedScene(page);
  var view = await page.evaluate(function () {
    var host = document.querySelector('#boardHost .wo-drawing');
    var canvas = document.querySelector('#boardHost canvas.interactive').getBoundingClientRect();
    var parts = host.getAttribute('data-wo-view').split(' ').map(Number);
    return { left: canvas.left, top: canvas.top, scrollX: parts[0], scrollY: parts[1], zoom: parts[2] };
  });
  var out = {};
  elements.forEach(function (rect) {
    if (!rect.customData || !rect.customData.woBoard) return;
    var words = elements.filter(function (e) { return e.containerId === rect.id; })[0];
    out[words.originalText.split('\n').pop()] = {
      id: rect.id,
      x: view.left + (rect.x + rect.width / 2 + view.scrollX) * view.zoom,
      y: view.top + (rect.y + rect.height / 2 + view.scrollY) * view.zoom,
      width: rect.width * view.zoom,
      height: rect.height * view.zoom
    };
  });
  return out;
}

async function drag(page, from, to) {
  await page.mouse.move(from[0], from[1]);
  await page.mouse.down();
  await page.mouse.move((from[0] + to[0]) / 2, (from[1] + to[1]) / 2, { steps: 4 });
  await page.mouse.move(to[0], to[1], { steps: 4 });
  await page.mouse.up();
}

/** A shape drawn with a tool's key (r a rectangle, a an arrow), then back to the selection tool. */
async function draw(page, key, from, to) {
  await page.keyboard.press(key);
  await drag(page, from, to);
  await page.keyboard.press('Escape');
  await page.keyboard.press('1');
}

/** The board stored again after a change: waits out the page's pause before it stores. */
function settle(page) {
  return page.waitForTimeout(1900);
}

module.exports = { PIECE: PIECE, seedPiece: seedPiece, openBoard: openBoard, lines: lines, storedScene: storedScene, spots: spots, drag: drag, draw: draw, settle: settle };
