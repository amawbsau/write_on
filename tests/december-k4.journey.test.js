'use strict';

// Stream #259 slice K4 (the owner's last answers of 27 December), in real Chromium. fq-32: "To
// column…" by the arrow keys moves a card once, at Enter. fq-33: a heading with a take is named by
// its words alone, and the count still shows. fq-34's takes-list part is left: what main does is held. fq-37: on a finished page the Lab's, Overflow's and
// the Board's changing actions are greyed, say why, and are still Tab stops, at 1440 and 390 px and
// in every theme. fq-40: a format in a table's cell goes on and off; in Source a format over
// several paragraphs leaves no mark showing. The branches are in jsdom (tests/december-k4-*.e2e.test.js).
var test = require('node:test');
var assert = require('node:assert/strict');
var path = require('node:path');
var pathToFileURL = require('node:url').pathToFileURL;
var staticPage = require('./helpers/chromium.js').staticPage;
var moves = require('./helpers/board-moves.js');

var app = staticPage();
var FILE = pathToFileURL(path.resolve(__dirname, '..', 'write_on.html')).href;
var NOTICE = 'This piece is finished. Move back to Drafts to change it.';
var THEMES = ['light', 'dark', 'jason-midnight', 'gwilym-light', 'gwilym-dark', 'tock-light', 'tock-dark'];

var SECTIONS = '# The harbour\n\nBoats came in.\n\n## The wall\n\nGulls sat along it.\n\n### Its far end\n\nNets were drying.\n';
var QUAY = '# The {quay || >harbour} by the sea\n\nThe {old || >new || grey} boat came in at dusk.\n\nNets were drying on the wall.\n';
var WALK = '# The slow walk\n\nMost mornings I really just walk to work the long way, basically.\n\nThe short way is very quick and loud, and in order to take it you ask nothing.\n';
var TABLE = '# Pioneers\n\nTwo of them were first.\n\n| Name | Role |\n|---|---|\n| Ada Lovelace | Engineer |\n\nAnd more are to come.\n';

async function openPage(markdown, options) {
  var o = options || {};
  var context = await app.browser.newContext({ viewport: o.viewport || { width: 1280, height: 860 }, hasTouch: Boolean(o.touch), isMobile: Boolean(o.touch) });
  var page = await context.newPage();
  var errors = [];
  page.on('pageerror', function (err) { errors.push(err.message); });
  await page.goto(o.url || app.baseUrl);
  await page.waitForSelector('.wo-editable');
  await page.evaluate(function () { return window.WriteOnApp.getState().recoveryReady; });
  await page.evaluate(function (seed) {
    var draft = window.WriteOnCore.parseWorkingMarkdown(seed.md, { title: 'K4' });
    Object.assign(draft.meta, seed.meta || {});
    if (seed.overflow) draft.overflow = seed.overflow;
    window.WriteOnApp.getState().docs.unshift(draft);
    window.WriteOnApp.switchDraft(draft.id);
  }, { md: markdown, meta: o.meta, overflow: o.overflow });
  return { context: context, page: page, errors: errors };
}

function words(page) {
  return page.evaluate(function () { return window.WriteOnCore.serializeWorkingMarkdown(window.WriteOnApp.getDoc()); });
}

function blockText(page, i) {
  return page.evaluate(function (n) {
    var b = window.WriteOnApp.getDoc().blocks[n];
    return b.variants[b.activeVariant];
  }, i);
}

// fq-32 -----------------------------------------------------------------------------------------

test('fq-32: an arrow on "To column…" moves no card; Enter moves it once, to the column showing', async function () {
  var t = await openPage(SECTIONS, { url: FILE });
  var page = t.page;
  await moves.openBoard(page);
  var before = await moves.lines(page);
  var pick = page.locator('#boardList select[aria-label="Move ¶ 1 to column…"]');
  await pick.focus();
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('ArrowDown');
  var held = await pick.evaluate(function (node) { return { value: node.options[node.selectedIndex].textContent, held: node.hasAttribute('data-held') }; });
  // Chromium on Linux and Windows changes a closed list at each arrow; a Mac opens it, and then nothing is held.
  if (held.held) {
    assert.equal(held.value, '3 · Its far end');
    assert.equal(await page.isHidden('#boardChange'), true, 'two arrows have moved nothing');
    assert.match(await page.textContent('#boardSaid'), /^3 · Its far end: press Enter to move ¶ 1 there, Esc to leave it\.$/);
    await page.keyboard.press('Enter');
  } else {
    await page.keyboard.press('Enter');
  }
  await page.waitForFunction(function () { return /is 2 of 2 under “Its far end”\.$/.test(document.getElementById('boardSaid').textContent); });
  assert.equal(await page.textContent('#boardChangeTitle'), '1 paragraph moved');
  assert.equal(await page.evaluate(function () { return document.activeElement.getAttribute('aria-label'); }), 'Move ¶ 1 to column…', 'the keyboard is where it was');
  // Esc lets a held column go and stays in the Board.
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('Escape');
  assert.equal(await page.isVisible('#boardView'), true);
  assert.equal(await page.locator('#boardList select[aria-label="Move ¶ 1 to column…"]').inputValue(), '');
  await page.click('#boardApplyBtn');
  var after = await moves.lines(page);
  assert.deepEqual(after.slice().sort(), before.slice().sort(), 'every line of the draft is still there');
  assert.deepEqual(after, ['The harbour', 'The wall', 'Gulls sat along it.', 'Its far end', 'Nets were drying.', 'Boats came in.']);
  assert.deepEqual(t.errors, []);
  await t.context.close();
});

// fq-33 -----------------------------------------------------------------------------------------

test('fq-33: a heading with a take is named by its words alone; its count still shows beside the take', async function () {
  var t = await openPage(QUAY);
  var page = t.page;
  await page.evaluate(function () { window.WriteOnApp.setViewMode('review'); });
  // The joiner that keeps a take's dots with its word has no width and no sound; it was there before.
  assert.equal(await page.locator('#editorContainer').getByRole('heading', { name: /^The harbour\u2060? by the sea$/, level: 1 }).count(), 1);
  var tree = await page.locator('#editorContainer').ariaSnapshot();
  assert.doesNotMatch(tree, /\d\/\d/, 'no count anywhere in what a screen reader is given: ' + tree);
  var seen = await page.evaluate(function () {
    return Array.prototype.map.call(document.querySelectorAll('#editorContainer .wo-alt-badge'), function (badge) {
      var style = getComputedStyle(badge, '::after');
      return { drawn: style.content, shown: badge.getBoundingClientRect().width > 4 && getComputedStyle(badge).display !== 'none' };
    });
  });
  assert.equal(seen.length, 2);
  assert.match(seen[0].drawn, /2\/2/);
  assert.match(seen[1].drawn, /2\/3/);
  // Copied, a paragraph with a take is its words: the count is no part of them.
  var copied = await page.evaluate(function () {
    var box = document.querySelectorAll('#editorContainer .wo-editable')[1];
    var range = document.createRange();
    range.selectNodeContents(box);
    return range.toString().replace(/\u2060/g, '');
  });
  assert.equal(copied, 'The new boat came in at dusk.');
  assert.deepEqual(t.errors, []);
  await t.context.close();
});

// fq-37 -----------------------------------------------------------------------------------------

[{ name: 'a desk', viewport: { width: 1440, height: 900 }, touch: false }, { name: 'a phone', viewport: { width: 390, height: 844 }, touch: true }].forEach(function (size) {
  test('fq-37: on ' + size.name + ' a finished page greys the Lab\'s and Overflow\'s changing actions, says why, and keeps them Tab stops', async function () {
    var t = await openPage(WALK, { viewport: size.viewport, touch: size.touch, meta: { finished: true, finishedAt: Date.UTC(2026, 11, 27) }, overflow: [{ id: 'card1', text: 'Words set aside.', createdAt: 1 }] });
    var page = t.page;
    var before = await words(page);
    await page.evaluate(function () { window.WriteOnApp.toggleLabDrawer(true); });
    var ghost = page.locator('#labDrawer button[data-changes-text]', { hasText: 'Ghost these' }).first();
    await ghost.waitFor();
    var look = await ghost.evaluate(function (btn) {
      var style = getComputedStyle(btn);
      var why = document.getElementById(btn.getAttribute('aria-describedby'));
      var box = btn.getBoundingClientRect();
      return { off: btn.getAttribute('aria-disabled'), title: btn.title, why: why && why.textContent, line: style.textDecorationLine, cursor: style.cursor, tab: btn.tabIndex, height: box.height, disabled: btn.disabled };
    });
    assert.deepEqual([look.off, look.title, look.why, look.line, look.cursor, look.tab, look.disabled], ['true', NOTICE, NOTICE, 'line-through', 'not-allowed', 0, false]);
    if (size.touch) assert.ok(look.height >= 44, 'still 44 px by touch: ' + look.height);
    assert.equal(await page.getByRole('button', { name: 'Ghost these', disabled: true }).first().isVisible(), true, 'a screen reader is told it is off');
    await ghost.click({ force: true });
    assert.equal(await words(page), before, 'pressed, it changes no word');
    assert.equal(await page.locator('#toastContainer .wo-toast', { hasText: NOTICE }).count(), 1);

    await page.evaluate(function () { window.WriteOnApp.toggleLabDrawer(false); window.WriteOnApp.toggleOverflowDrawer(true); });
    var use = page.locator('#overflowDrawer .wo-card-use');
    assert.equal(await use.getAttribute('aria-disabled'), 'true');
    assert.equal(await page.locator('#overflowDrawer button', { hasText: /^Copy$/ }).first().getAttribute('aria-disabled'), null, 'Copy changes no word');
    await use.click({ force: true });
    assert.equal(await words(page), before);
    assert.equal(await page.getAttribute('#boardApplyBtn', 'aria-disabled'), 'true');

    // Greyed is told from live in every theme: its words are not the colour of a control that works.
    for (var i = 0; i < THEMES.length; i += 1) {
      var colours = await page.evaluate(function (theme) {
        document.documentElement.setAttribute('data-theme', theme);
        var use = document.querySelector('#overflowDrawer .wo-card-use');
        var copy = Array.prototype.filter.call(document.querySelectorAll('#overflowDrawer .wo-card-actions button'), function (b) { return b.textContent === 'Copy'; })[0];
        return { use: getComputedStyle(use).textDecorationLine, copy: getComputedStyle(copy).textDecorationLine };
      }, THEMES[i]);
      assert.deepEqual(colours, { use: 'line-through', copy: 'none' }, THEMES[i]);
    }

    // Moved back to Drafts, each is a control again and works.
    await page.evaluate(function () { document.getElementById('finishedMoveBackBtn').click(); });
    await page.waitForFunction(function () { return !document.querySelector('[data-changes-text][aria-disabled]'); });
    await page.evaluate(function () { window.WriteOnApp.toggleOverflowDrawer(false); window.WriteOnApp.toggleLabDrawer(true); });
    var live = page.locator('#labDrawer button[data-changes-text]', { hasText: 'Ghost these' }).first();
    await live.waitFor();
    assert.equal(await live.getAttribute('title'), null);
    await live.click({ force: true });
    await page.waitForFunction(function (was) { return window.WriteOnCore.serializeWorkingMarkdown(window.WriteOnApp.getDoc()) !== was; }, before);
    assert.deepEqual(t.errors, []);
    await t.context.close();
  });
});

// fq-40 -----------------------------------------------------------------------------------------

test('fq-40: in a table\'s cell Ctrl+B puts bold on the chosen word and, pressed again, takes it off', async function () {
  var t = await openPage(TABLE);
  var page = t.page;
  var cell = page.locator('#editorContainer .wo-cell[data-r="1"][data-c="0"]');
  await cell.click();
  await page.keyboard.press('End');
  for (var i = 0; i < 8; i += 1) await page.keyboard.press('Shift+ArrowLeft');
  assert.equal(await page.evaluate(function () { return String(getSelection()); }), 'Lovelace');
  await page.keyboard.press('Control+b');
  assert.equal((await blockText(page, 2)).split('\n')[2], '| Ada **Lovelace** | Engineer |');
  assert.equal(await page.evaluate(function () { return String(getSelection()); }), 'Lovelace');
  await page.keyboard.press('Control+b');
  assert.equal((await blockText(page, 2)).split('\n')[2], '| Ada Lovelace | Engineer |');
  await page.keyboard.press('Control+i');
  await page.keyboard.press('Control+b');
  assert.equal((await blockText(page, 2)).split('\n')[2], '| Ada ***Lovelace*** | Engineer |');
  await page.keyboard.press('Control+i');
  await page.keyboard.press('Control+b');
  assert.equal((await blockText(page, 2)).split('\n')[2], '| Ada Lovelace | Engineer |', 'as it began: no word changed');
  // Typing goes on in the cell, over the chosen word as anywhere.
  await page.keyboard.press('ArrowRight');
  await page.keyboard.type('!');
  assert.equal((await blockText(page, 2)).split('\n')[2], '| Ada Lovelace! | Engineer |');
  assert.deepEqual(t.errors, []);
  await t.context.close();
});

test('fq-40: in Source, Ctrl+B over everything puts bold on each paragraph\'s words; the page shows no mark; again takes it off', async function () {
  var t = await openPage('# Pioneers\n\nTwo of them were first.\n\nAnd more are to come.\n');
  var page = t.page;
  var before = await words(page);
  await page.evaluate(function () { window.WriteOnApp.toggleSourceMode(); });
  await page.focus('#sourceTextarea');
  await page.keyboard.press('Control+a');
  await page.keyboard.press('Control+b');
  var source = await page.inputValue('#sourceTextarea');
  assert.match(source, /# \*\*Pioneers\*\*\n\n\*\*Two of them were first\.\*\*\n\n\*\*And more are to come\.\*\*/);
  await page.evaluate(function () { window.WriteOnApp.toggleSourceMode(); });
  assert.equal(await page.locator('#editorContainer .wo-editable strong').count(), 3);
  assert.equal(await page.evaluate(function () { return document.getElementById('editorContainer').innerText.indexOf('*'); }), -1, 'no mark shows');
  await page.evaluate(function () { window.WriteOnApp.toggleSourceMode(); });
  await page.focus('#sourceTextarea');
  await page.keyboard.press('Control+a');
  await page.keyboard.press('Control+b');
  await page.evaluate(function () { window.WriteOnApp.toggleSourceMode(); });
  assert.equal(await words(page), before, 'on and off again: the draft is word for word as it was');
  assert.deepEqual(t.errors, []);
  await t.context.close();
});

test('fq-40: bold and italic on paragraphs dragged over go on each, and off again (on main since #393: held here)', async function () {
  var t = await openPage('# Pioneers\n\nTwo of them were first.\n\nAnd more are to come.\n\nA third line stands here.\n');
  var page = t.page;
  var before = await words(page);
  async function drag() {
    var a = await page.locator('#editorContainer .wo-block:nth-child(2) .wo-editable').boundingBox();
    var b = await page.locator('#editorContainer .wo-block:nth-child(3) .wo-editable').boundingBox();
    await page.mouse.move(a.x + 60, a.y + a.height / 2);
    await page.mouse.down();
    await page.mouse.move(b.x + 90, b.y + b.height / 2, { steps: 8 });
    await page.mouse.up();
    await page.waitForFunction(function () { return document.querySelectorAll('#editorContainer .wo-block.is-multi-selected, #editorContainer .wo-block.is-selected').length >= 2 || String(getSelection()).length > 10; });
  }
  await drag();
  await page.keyboard.press('Control+b');
  assert.deepEqual([await blockText(page, 1), await blockText(page, 2), await blockText(page, 3)], ['**Two of them were first.**', '**And more are to come.**', 'A third line stands here.']);
  await drag();
  await page.keyboard.press('Control+b');
  assert.equal(await words(page), before, 'bold again: off both, word for word as it was');
  await drag();
  await page.keyboard.press('Control+i');
  assert.deepEqual([await blockText(page, 1), await blockText(page, 2)], ['*Two of them were first.*', '*And more are to come.*']);
  await drag();
  await page.keyboard.press('Control+i');
  assert.equal(await words(page), before);
  assert.deepEqual(t.errors, []);
  await t.context.close();
});

// The review of #400 ------------------------------------------------------------------------------

// After a takes list closes (fq-34's takes-list part, left out of K4 after three reviews: see the
// pull request's "Next slice"). What is stored once a letter is typed after closing is held as it is
// on main today, for the cases the reviews found hardest: a take at the paragraph's end, inside bold,
// against a ghost or another take, and linked takes. After Keep, or a pick and ×, the key types
// nothing; after Esc on a take made by Ctrl+/ and never written, it types after the word.
var AFTER_A_LIST = [
  { name: 'a take at the paragraph\'s end, Keep', md: 'Boats came {early || >late}', open: 'click', close: 'Keep', stored: 'Boats came late' },
  { name: 'Ctrl+/ on the last word, Esc', md: 'The old boat came late', open: 'late', close: 'Esc', stored: 'The old boat came lateX' },
  { name: 'a paragraph that is one take, Keep', md: '{Old boat || >New boat}', open: 'click', close: 'Keep', stored: 'New boat' },
  { name: 'a take inside bold, Keep', md: 'The **{old || >new}** boat.', open: 'click', close: 'Keep', stored: 'The **new** boat.' },
  { name: 'a take against another take, Keep', md: 'The {old || >new}{low || >high} tide.', open: 'click', close: 'Keep', stored: 'The new{low || >high} tide.' },
  { name: 'Ctrl+/ on a word against a ghost, Esc', md: 'The boat{~~gone~~} came.', open: 'boat', close: 'Esc', stored: 'The boatX{~~gone~~} came.' },
  { name: 'linked takes, a pick then ×', md: 'The {#g:old || >new} boat and the {#g:elderly || >x} tide.', open: 'click', close: 'pick', stored: 'The {#g:old || new} boat and the {#g:elderly || x} tide.' }
];

test('after a takes list closes, a letter typed stores what it does on main today: never inside a word (fq-34, held as it is)', async function () {
  for (var one of AFTER_A_LIST) {
    var t = await openPage('# Boats\n\n' + one.md + '\n');
    var page = t.page;
    if (one.open === 'click') await page.locator('#editorContainer .wo-block:nth-child(2) .wo-alt').first().click();
    else {
      await page.evaluate(function (word) {
        var box = document.querySelectorAll('#editorContainer .wo-editable')[1];
        box.focus();
        var walker = document.createTreeWalker(box, NodeFilter.SHOW_TEXT);
        var node = walker.nextNode();
        while (node.nodeValue.indexOf(word) === -1 || node.parentElement.closest('[contenteditable="false"]')) node = walker.nextNode();
        var range = document.createRange();
        range.setStart(node, node.nodeValue.indexOf(word) + 2);
        range.collapse(true);
        getSelection().removeAllRanges();
        getSelection().addRange(range);
      }, one.open);
      await page.keyboard.press('Control+/');
    }
    await page.waitForSelector('#altPopover:not(.wo-hidden)');
    if (one.close === 'Keep') await page.click('#altSettleBtn');
    if (one.close === 'Esc') await page.keyboard.press('Escape');
    if (one.close === 'pick') {
      await page.keyboard.press('ArrowUp');
      await page.click('#altCloseBtn');
    }
    await page.waitForSelector('#altPopover', { state: 'hidden' });
    await page.keyboard.type('X');
    await page.waitForTimeout(250);
    assert.equal(await blockText(page, 1), one.stored, one.name);
    assert.deepEqual(t.errors, []);
    await t.context.close();
  }
});

test('fq-33: a take says its count once, as its own description, and the heading\'s name is still its words', async function () {
  var t = await openPage(QUAY);
  var page = t.page;
  var said = await page.evaluate(function () {
    return Array.prototype.map.call(document.querySelectorAll('#editorContainer .wo-alt'), function (take) { return take.getAttribute('aria-description'); });
  });
  assert.deepEqual(said, ['take 2 of 2', 'take 2 of 3']);
  assert.equal(await page.locator('#editorContainer').getByRole('heading', { name: /^The harbour\u2060? by the sea$/, level: 1 }).count(), 1);
  assert.deepEqual(t.errors, []);
  await t.context.close();
});
