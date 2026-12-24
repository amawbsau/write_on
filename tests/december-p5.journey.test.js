'use strict';

// The December review's page for the keyboard and a screen reader (stream #259, P5; ADR 0062), in
// real Chromium: Tab from the top of the page to what follows it (the foot's Review, since FW-05 took
// "+ Add paragraph" off the page) stops once in the draft, however
// many paragraphs it has, and Alt+Enter opens a paragraph's menu (ED-07); the view switch is one
// stop the arrows move, with Board its own stop beside it (ED-08); headings are headings of their
// level in the accessibility tree, each round its text box, and still typed in (ED-09); a new take
// shows its word once and Esc leaves none behind (ED-05); and Tab goes right round the Board and
// the drawing place without leaving them (#273's handover). The rules are in jsdom
// (tests/page-keys.e2e.test.js) and in tests/focus-loop.test.js.
var test = require('node:test');
var assert = require('node:assert/strict');
var path = require('node:path');
var pathToFileURL = require('node:url').pathToFileURL;
var staticPage = require('./helpers/chromium.js').staticPage;
var moves = require('./helpers/board-moves.js');

var app = staticPage();
var FILE = pathToFileURL(path.resolve(__dirname, '..', 'write_on.html')).href;

var TEN = '# Ten paragraphs\n\n' + [1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map(function (n) { return 'Paragraph number ' + n + ' is here.'; }).join('\n\n') + '\n';
var SECTIONS = '# The harbour\n\nBoats came in.\n\n## The wall\n\nGulls sat along it.\n\n### Its far end\n\nNets were drying.\n';

async function openPage(markdown, url) {
  var context = await app.browser.newContext({ viewport: { width: 1280, height: 860 } });
  var page = await context.newPage();
  var errors = [];
  page.on('pageerror', function (err) { errors.push(err.message); });
  await page.goto(url || app.baseUrl);
  await page.waitForSelector('.wo-editable');
  await page.evaluate(function () { return window.WriteOnApp.getState().recoveryReady; });
  await page.evaluate(function (md) {
    var draft = window.WriteOnCore.parseWorkingMarkdown(md, { title: 'P5' });
    window.WriteOnApp.getState().docs.unshift(draft);
    window.WriteOnApp.switchDraft(draft.id);
  }, markdown);
  return { context: context, page: page, errors: errors };
}

/** What has the focus: its id, else its place in the page (block and kind), else its class. */
function focused(page) {
  return page.evaluate(function () {
    var a = document.activeElement;
    var block = a.closest('#editorContainer .wo-block');
    if (block) {
      var at = Array.prototype.indexOf.call(document.querySelectorAll('#editorContainer .wo-block'), block) + 1;
      return 'page:' + at + ':' + (a.classList.contains('wo-editable') ? 'text' : a.className);
    }
    return a.id || a.className || a.tagName;
  });
}

function blockText(page, i) {
  return page.evaluate(function (n) {
    var b = window.WriteOnApp.getDoc().blocks[n];
    return b.variants[b.activeVariant];
  }, i);
}

/** Tab from the very top of the document until `untilId` has the focus: every stop on the way. */
async function tabStopsTo(page, untilId) {
  // Chromium starts Tab from where the focus or the last click was: start from the document's first control.
  await page.evaluate(function () {
    window.getSelection().removeAllRanges();
    var first = window.WriteOnFocusLoop.stops(document.body)[0];
    first.focus();
  });
  var stops = [await focused(page)];
  for (var i = 0; i < 120; i += 1) {
    await page.keyboard.press('Tab');
    var at = await focused(page);
    stops.push(at);
    if (at === untilId) return stops;
  }
  throw new Error('never reached #' + untilId + ': ' + stops.join(', '));
}

function inPage(stops) {
  return stops.filter(function (s) { return s.indexOf('page:') === 0; });
}

test('Tab from the top to what follows the page stops once in a ten-paragraph draft, in the paragraph the caret was last in (ED-07)', async function () {
  var t = await openPage(TEN);
  var page = t.page;
  var stops = await tabStopsTo(page, 'pageFootReviewBtn');
  assert.deepEqual(inPage(stops), ['page:1:text'], 'one stop for the page, on its first block: ' + stops.join(', '));

  // With the caret left in the sixth paragraph, that is where Tab lands, and Tab again leaves the page.
  await page.click('#editorContainer .wo-block:nth-child(7) .wo-editable');
  stops = await tabStopsTo(page, 'pageFootReviewBtn');
  assert.deepEqual(inPage(stops), ['page:7:text']);
  await page.keyboard.press('Shift+Tab');
  assert.equal(await focused(page), 'page:7:text', 'and Shift+Tab from what follows comes back to it');

  // The arrows still move between paragraphs, and the stop goes with the caret.
  await page.keyboard.press('Control+End');
  await page.keyboard.press('ArrowDown');
  assert.equal(await focused(page), 'page:8:text');
  await page.keyboard.press('Tab');
  assert.equal(await focused(page), 'pageFootReviewBtn');

  // The handles are still there for the pointer, each with its paragraph's name.
  await page.hover('#editorContainer .wo-block:nth-child(4) .wo-editable');
  var handle = page.locator('#editorContainer .wo-block:nth-child(4) .wo-gutter-btn');
  assert.equal(await handle.getAttribute('aria-label'), 'Actions for paragraph 4');
  assert.equal(await page.getByRole('button', { name: 'Actions for paragraph 4' }).count(), 1);
  await handle.click();
  assert.equal(await page.isVisible('#blockMenu'), true, 'a click on a handle opens its menu as before');
  await page.keyboard.press('Escape');
  assert.deepEqual(t.errors, []);
  await t.context.close();
});

test('Alt+Enter opens the paragraph\'s menu beside its handle; Esc returns to the caret, and typing carries on there (ED-07)', async function () {
  var t = await openPage(TEN);
  var page = t.page;
  await page.click('#editorContainer .wo-block:nth-child(3) .wo-editable');
  await page.keyboard.press('Control+End');
  await page.keyboard.press('Alt+Enter');
  await page.waitForSelector('#blockMenu:not(.wo-hidden)');
  assert.equal(await focused(page), 'blkAddAltBtn');
  assert.equal((await page.evaluate(function () { return window.WriteOnApp.getDoc().blocks.length; })), 11, 'no paragraph was made by the Enter');
  var near = await page.evaluate(function () {
    var menu = document.getElementById('blockMenu').getBoundingClientRect();
    var handle = document.querySelector('#editorContainer .wo-block:nth-child(3) .wo-gutter-btn').getBoundingClientRect();
    return Math.abs(menu.top - handle.bottom) < 80 || Math.abs(menu.bottom - handle.top) < 80;
  });
  assert.equal(near, true, 'the menu is by the paragraph\'s handle');
  await page.keyboard.press('ArrowDown');
  assert.equal(await focused(page), 'blkGhostToggleBtn');
  await page.keyboard.press('Escape');
  assert.equal(await page.isHidden('#blockMenu'), true);
  assert.equal(await focused(page), 'page:3:text');
  await page.keyboard.type(' More.');
  assert.equal(await blockText(page, 2), 'Paragraph number 2 is here. More.');

  // Ghost from the menu, by key: done, and the focus is back in the paragraph.
  await page.keyboard.press('Alt+Enter');
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('Enter');
  assert.equal(await page.evaluate(function () { return window.WriteOnApp.getDoc().blocks[2].ghosted; }), true);
  assert.equal(await focused(page), 'page:3:text');

  // The palette lists it, with its key.
  await page.keyboard.press('Control+k');
  await page.keyboard.type('paragraph actions');
  var row = page.locator('#commandPalette [role="option"]').first();
  assert.match(await row.textContent(), /Paragraph actions…/);
  assert.match(await row.textContent(), /Alt\+Enter/);
  await page.keyboard.press('Escape');
  assert.deepEqual(t.errors, []);
  await t.context.close();
});

test('Tab in a list item indents it and Tab in a table moves between its cells, as before (ED-07)', async function () {
  var t = await openPage('# Mixed\n\n- one\n- two\n\n| A | B |\n|---|---|\n| 1 | 2 |\n\nAfter the table comes a closing paragraph that is long enough for the foot of the draft to speak, which it does from forty words on, so that Tab has somewhere to land once it has left the page behind it.\n');
  // (The closing paragraph is long enough for the foot of the draft to speak: what follows the page, FW-09.)
  var page = t.page;
  await page.click('#editorContainer .wo-block:nth-child(3) .wo-editable');
  await page.keyboard.press('Tab');
  assert.equal(await page.getAttribute('#editorContainer .wo-block:nth-child(3)', 'data-indent'), '1');
  assert.equal(await focused(page), 'page:3:text', 'the caret stays in the item');

  await page.click('.wo-cell[data-r="0"][data-c="0"]');
  await page.keyboard.press('Tab');
  assert.equal(await page.evaluate(function () { return document.activeElement.getAttribute('data-r') + ',' + document.activeElement.getAttribute('data-c'); }), '0,1');
  await page.keyboard.press('Shift+Tab');
  assert.equal(await page.evaluate(function () { return document.activeElement.getAttribute('data-r') + ',' + document.activeElement.getAttribute('data-c'); }), '0,0');

  // Tab in a table is the table's (its last cell adds a row, ADR 0053): Down leaves it, and from the
  // paragraph after it the page is one stop again.
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('ArrowDown');
  assert.equal(await focused(page), 'page:5:text');
  var stops = await tabStopsTo(page, 'pageFootReviewBtn');
  assert.deepEqual(inPage(stops), ['page:5:text'], 'the page is one stop with a table and a list in it');
  assert.deepEqual(t.errors, []);
  await t.context.close();
});

test('the view switch is one Tab stop; the arrows move and choose; Board beside it is its own stop (ED-08)', async function () {
  var t = await openPage(TEN);
  var page = t.page;
  await page.click('#viewModeSwitch [data-mode="review"]');
  var stops = await tabStopsTo(page, 'pageFootReviewBtn');
  var names = await page.evaluate(function () {
    return Array.prototype.map.call(document.querySelectorAll('#viewModeSwitch button'), function (b) { return b.className + '|' + b.tabIndex; });
  });
  assert.equal(names.filter(function (n) { return /\|0$/.test(n); }).length, 2, 'the chosen view and Board: ' + names.join(', '));
  assert.ok(stops.indexOf('viewBoardBtn') !== -1, 'Board is a stop');

  await page.focus('#viewModeSwitch [data-mode="review"]');
  await page.keyboard.press('ArrowLeft');
  assert.equal(await page.evaluate(function () { return document.activeElement.getAttribute('data-mode'); }), 'edits');
  assert.equal(await page.evaluate(function () { return window.WriteOnApp.getViewMode(); }), 'edits');
  assert.equal(await page.getByRole('radio', { name: 'Edits' }).first().getAttribute('aria-checked'), 'true');
  await page.keyboard.press('ArrowRight');
  await page.keyboard.press('ArrowRight');
  assert.equal(await page.evaluate(function () { return window.WriteOnApp.getViewMode(); }), 'write', 'Right from the last wraps to the first');
  await page.keyboard.press('End');
  assert.equal(await page.evaluate(function () { return window.WriteOnApp.getViewMode(); }), 'review');
  await page.keyboard.press('Home');
  assert.equal(await page.evaluate(function () { return window.WriteOnApp.getViewMode(); }), 'write');
  await page.keyboard.press('ArrowDown');
  assert.equal(await page.evaluate(function () { return window.WriteOnApp.getViewMode(); }), 'edits');
  await page.keyboard.press('Tab');
  assert.equal(await focused(page), 'viewBoardBtn', 'Tab leaves the group for Board');
  await page.keyboard.press('Shift+Tab');
  assert.equal(await page.evaluate(function () { return document.activeElement.getAttribute('data-mode'); }), 'edits', 'and Shift+Tab comes back to the chosen view');

  // A click still chooses.
  await page.click('#viewModeSwitch [data-mode="review"]');
  assert.equal(await page.evaluate(function () { return window.WriteOnApp.getViewMode(); }), 'review');
  assert.deepEqual(t.errors, []);
  await t.context.close();
});

test('headings are headings of their level in the accessibility tree, each round its text box (ED-09)', async function () {
  var t = await openPage(SECTIONS);
  var page = t.page;
  var tree = await page.locator('#editorContainer').ariaSnapshot();
  assert.equal(tree, [
    '- button "Actions for heading 1": ⋮',
    '- heading "The harbour" [level=1]:',
    '  - textbox "Heading 1"',
    '- button "Actions for paragraph 2": ⋮',
    '- textbox "Paragraph 2"',
    '- button "Actions for heading 3": ⋮',
    '- heading "The wall" [level=2]:',
    '  - textbox "Heading 3"',
    '- button "Actions for paragraph 4": ⋮',
    '- textbox "Paragraph 4"',
    '- button "Actions for heading 5": ⋮',
    '- heading "Its far end" [level=3]:',
    '  - textbox "Heading 5"',
    '- button "Actions for paragraph 6": ⋮',
    '- textbox "Paragraph 6"'
  ].join('\n'));
  assert.equal(await page.getByRole('heading').filter({ has: page.locator('.wo-editable') }).count(), 3, 'three headings to list and jump between');
  assert.equal(await page.locator('#editorContainer').getByRole('heading', { name: 'The wall', level: 2 }).count(), 1);

  // A heading sits where it sat: its text starts at the paragraphs' left edge and fills the column.
  var boxes = await page.evaluate(function () {
    return Array.prototype.map.call(document.querySelectorAll('#editorContainer .wo-editable'), function (n) {
      var r = n.getBoundingClientRect();
      return { left: Math.round(r.left), width: Math.round(r.width) };
    });
  });
  boxes.forEach(function (b) {
    assert.equal(b.left, boxes[1].left);
    assert.equal(b.width, boxes[1].width);
  });
  assert.deepEqual(t.errors, []);
  await t.context.close();
});

test('typing, a take and the selection toolbar still work in a heading (ED-09)', async function () {
  var t = await openPage(SECTIONS);
  var page = t.page;
  var heading = page.locator('#editorContainer .wo-block:nth-child(3) .wo-editable');
  await heading.click();
  await page.keyboard.press('Control+End');
  await page.keyboard.type(' by the sea');
  assert.equal(await blockText(page, 2), 'The wall by the sea');
  assert.equal(await page.locator('#editorContainer').getByRole('heading', { name: 'The wall by the sea', level: 2 }).count(), 1, 'the heading\'s name follows its words');

  await page.locator('#editorContainer .wo-block:nth-child(3) .wo-editable').dblclick({ position: { x: 60, y: 12 } });
  await page.waitForSelector('#selectionToolbar:not(.wo-hidden)');
  var picked = await page.evaluate(function () { return window.getSelection().toString().trim(); });
  assert.equal(picked, 'wall');
  await page.keyboard.press('Control+/');
  await page.waitForSelector('#altPopover:not(.wo-hidden)');
  assert.equal(await focused(page), 'altNewInput');
  await page.keyboard.type('quay');
  await page.keyboard.press('Enter');
  assert.match(await blockText(page, 2), /^The \{wall \|\| >?quay\} by the sea$/);
  await page.keyboard.press('Escape');
  assert.equal(await page.locator('#editorContainer .wo-block:nth-child(3)').getByRole('heading', { level: 2 }).count(), 1, 'still a heading with a take in it');

  // Enter at the end of a heading still starts a paragraph under it.
  await heading.click();
  await page.keyboard.press('Control+End');
  await page.keyboard.press('Enter');
  await page.keyboard.type('New words.');
  assert.equal(await blockText(page, 3), 'New words.');
  assert.deepEqual(t.errors, []);
  await t.context.close();
});

test('a new take shows the word once with the box focused beneath it; Esc leaves no take behind (ED-05)', async function () {
  var t = await openPage('# Notes\n\nIt was a nice morning by the water.\n');
  var page = t.page;
  await page.evaluate(function () {
    var box = document.querySelectorAll('#editorContainer .wo-editable')[1];
    var text = box.firstChild;
    var range = document.createRange();
    range.setStart(text, text.nodeValue.indexOf('nice'));
    range.setEnd(text, text.nodeValue.indexOf('nice') + 4);
    box.focus();
    var sel = window.getSelection();
    sel.removeAllRanges();
    sel.addRange(range);
  });
  await page.keyboard.press('Control+/');
  await page.waitForSelector('#altPopover:not(.wo-hidden)');
  assert.equal(await page.locator('#altOptionsList .wo-alt-option-row').count(), 1, 'the word once');
  assert.equal(await page.inputValue('#altOptionsList .wo-alt-option-input'), 'nice');
  assert.equal(await focused(page), 'altNewInput');
  var order = await page.evaluate(function () {
    var row = document.querySelector('#altOptionsList .wo-alt-option-row').getBoundingClientRect();
    var box = document.getElementById('altNewInput').getBoundingClientRect();
    return box.top >= row.bottom - 1;
  });
  assert.equal(order, true, 'the box is beneath the word');
  await page.keyboard.press('Escape');
  assert.equal(await blockText(page, 1), 'It was a nice morning by the water.');
  assert.equal(await page.locator('#editorContainer .wo-alt').count(), 0);
  assert.equal(await page.evaluate(function () { return window.WriteOnApp.getStats().openAlternatives || 0; }), 0);

  // Typed, the take is made as before.
  await page.keyboard.press('Control+/');
  await page.waitForSelector('#altPopover:not(.wo-hidden)');
  await page.keyboard.type('fine');
  await page.keyboard.press('Enter');
  assert.match(await blockText(page, 1), /^It was a \{nice \|\| >?fine\} morning by the water\.$/);
  assert.equal(await page.locator('#altOptionsList .wo-alt-option-row').count(), 2);
  assert.deepEqual(t.errors, []);
  await t.context.close();
});

/** Tab `presses` times from where the focus is: where each landed, and whether all were inside `viewId`. */
async function tabRound(page, viewId, key) {
  var seen = [];
  for (var i = 0; i < 150; i += 1) {
    await page.keyboard.press(key);
    var at = await page.evaluate(function (id) {
      var a = document.activeElement;
      var view = document.getElementById(id);
      var all = Array.prototype.slice.call(view.querySelectorAll('*'));
      return { inside: view.contains(a) && a !== document.body, n: all.indexOf(a) };
    }, viewId);
    assert.equal(at.inside, true, key + ' ' + (i + 1) + ' left #' + viewId);
    if (seen.indexOf(at.n) !== -1) return seen; // right round: back at a control already visited
    seen.push(at.n);
  }
  throw new Error(key + ' never came round in #' + viewId);
}

test('Tab goes right round the Board and never leaves it; Shift+Tab from its title stays in too (#273)', async function () {
  var t = await openPage(SECTIONS, FILE);
  var page = t.page;
  await moves.openBoard(page);
  var forward = await tabRound(page, 'boardView', 'Tab');
  assert.ok(forward.length > 5, 'the bar, the panel, the list and the canvas\'s controls: ' + forward.length);
  await page.focus('#boardTitle');
  await page.keyboard.press('Shift+Tab');
  assert.equal(await page.evaluate(function () { return document.getElementById('boardView').contains(document.activeElement) && document.activeElement !== document.getElementById('boardTitle'); }), true);
  var back = await tabRound(page, 'boardView', 'Shift+Tab');
  assert.ok(back.length > 5);
  await page.click('#boardCloseBtn');
  assert.equal(await page.isHidden('#boardView'), true);
  assert.deepEqual(t.errors, []);
  await t.context.close();
});

test('Tab goes right round the drawing place and never leaves it (#273)', async function () {
  var t = await openPage(SECTIONS, FILE);
  var page = t.page;
  await page.click('#editorContainer .wo-block:nth-child(2) .wo-editable');
  await page.evaluate(function () { document.getElementById('insertDrawingBtn').click(); });
  await page.waitForSelector('#drawingHost canvas.interactive');
  await page.waitForTimeout(350);
  var forward = await tabRound(page, 'drawingView', 'Tab');
  assert.ok(forward.length > 3, 'Done, Cancel and the canvas\'s controls: ' + forward.length);
  await page.focus('#drawingTitle');
  await page.keyboard.press('Shift+Tab');
  assert.equal(await page.evaluate(function () { return document.getElementById('drawingView').contains(document.activeElement) && document.activeElement !== document.getElementById('drawingTitle'); }), true);
  await tabRound(page, 'drawingView', 'Shift+Tab');
  assert.deepEqual(t.errors, []);
  await t.context.close();
});
