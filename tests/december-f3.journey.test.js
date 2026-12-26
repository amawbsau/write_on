'use strict';

// F3 of stream #259 (the focused writing review's Starting cards; ADR 0067), in real Chromium with
// real storage and focus, at 1440, 820 and 390 px. One page a width, taken through the journey the
// review walked: a first launch (an empty page, the caret in its title, typing lands with no click,
// the line at the foot goes at the first key), the counts in Write, a return (the caret and the
// scroll where they were), + New and a chosen draft from the Library (it closes on every width and
// what is typed is in sight), and the Library closed by × and Esc (the caret back where it was); and
// T6: the line typed past is offered again at the reload and in a new window on the same storage.
// These pages are real first launches: the kit's flag is not set. Branches: december-f3.e2e.test.js.
var test = require('node:test');
var assert = require('node:assert/strict');
var staticPage = require('./helpers/chromium.js').staticPage;

var app = staticPage({ firstRun: true });

var TITLE = 'Notes from the towpath';
var PARAGRAPHS = 14;
var LINE = 'Most mornings I walk to work the long way, along the canal, and it costs me eleven minutes I could spend at my desk.';

async function open(width, height, touch) {
  var context = await app.browser.newContext({ viewport: { width: width, height: height }, hasTouch: Boolean(touch), isMobile: Boolean(touch) });
  var page = await context.newPage();
  var problems = [];
  page.on('pageerror', function (err) { problems.push(err.message); });
  page.on('console', function (msg) { if (msg.type() === 'error') problems.push(msg.text()); });
  await page.goto(app.baseUrl);
  await page.waitForSelector('#startOffer:not(.wo-hidden)');
  return { context: context, page: page, problems: problems };
}

/** Where the keyboard is: the paragraph's number on the page, how far into it the caret is, and whether it is in sight. */
function caret(page) {
  return page.evaluate(function () {
    var at = document.activeElement;
    var list = Array.prototype.slice.call(document.querySelectorAll('#editorContainer .wo-block .wo-editable'));
    var n = list.indexOf(at);
    if (n === -1) return { n: -1, id: at ? at.id || at.tagName : '' };
    var sel = window.getSelection();
    var range = document.createRange();
    range.selectNodeContents(at);
    range.setEnd(sel.focusNode, sel.focusOffset);
    var box = at.getBoundingClientRect();
    return { n: n, offset: range.toString().length, length: at.textContent.length, inSight: box.bottom > 0 && box.top < window.innerHeight };
  });
}

function shown(page, selector) {
  return page.evaluate(function (sel) {
    var node = document.querySelector(sel);
    return Boolean(node) && node.getClientRects().length > 0 && getComputedStyle(node).visibility !== 'hidden';
  }, selector);
}

function text(page, n) {
  return page.evaluate(function (i) {
    return document.querySelectorAll('#editorContainer .wo-block .wo-editable')[i].textContent;
  }, n);
}

/** The first launch's line: wholly in the window, clear of the phone's bar and of the page's text, nothing scrolling sideways. */
function lineLook(page) {
  return page.evaluate(function () {
    var line = document.getElementById('startOffer').getBoundingClientRect();
    var bar = document.getElementById('mobileBar');
    var barTop = bar && bar.getClientRects().length ? bar.getBoundingClientRect().top : window.innerHeight;
    var title = document.querySelector('#editorContainer .wo-editable').getBoundingClientRect();
    var note = document.getElementById('leftOffNote');
    var buttons = Array.prototype.map.call(document.querySelectorAll('#startOffer button'), function (b) {
      var box = b.getBoundingClientRect();
      return Math.floor(Math.min(box.width, box.height));
    });
    return {
      inWindow: line.left >= 0 && line.right <= window.innerWidth && line.bottom <= barTop,
      belowTitle: line.top > title.bottom,
      oneLine: line.height < 60,
      smallest: Math.min.apply(null, buttons),
      clearOfNote: !note.getClientRects().length || note.getBoundingClientRect().bottom <= line.top || note.getBoundingClientRect().top >= line.bottom,
      sideways: document.documentElement.scrollWidth > window.innerWidth
    };
  });
}

/** Whether the point in the middle of paragraph `n`'s first line is the paragraph itself: nothing lies over it. */
function uncovered(page, n) {
  return page.evaluate(function (i) {
    var node = document.querySelectorAll('#editorContainer .wo-block .wo-editable')[i];
    var box = node.getBoundingClientRect();
    var hit = document.elementFromPoint(box.left + Math.min(40, box.width / 2), box.top + Math.min(12, box.height / 2));
    return Boolean(hit) && (hit === node || node.contains(hit));
  }, n);
}

function saved(page, words) {
  return page.waitForFunction(function (w) {
    return (localStorage.getItem('writeon_docs_v1') || '').indexOf(w) !== -1;
  }, words);
}

async function openLibrary(page) {
  await page.click('#draftsMenuBtn');
  await page.waitForSelector('#draftsSidebar:not(.wo-hidden)');
}

/** The journey at one width. `bar` says whether the Lab's and Overflow's buttons are in the top bar. */
async function journey(width, height, opts) {
  var s = await open(width, height, opts.touch);
  var page = s.page;
  try {
    // A first launch: an empty page, the caret in its title, in Write, the line at the foot.
    assert.deepEqual(await caret(page), { n: 0, offset: 0, length: 0, inSight: true }, 'the caret is in the empty title');
    assert.equal(await page.evaluate(function () { return window.WriteOnApp.getViewMode(); }), 'write');
    assert.equal(await shown(page, '#tourCard'), false, 'no tour over the page');
    var look = await lineLook(page);
    assert.deepEqual([look.inWindow, look.belowTitle, look.oneLine, look.sideways], [true, true, true, false], 'the line: ' + JSON.stringify(look));
    assert.ok(look.smallest >= (opts.touch ? 44 : 24), 'its buttons can be pressed: ' + look.smallest + ' px');

    // Typing lands in the title with no click, and the line goes at the first key.
    await page.keyboard.type('N');
    assert.equal(await shown(page, '#startOffer'), false, 'gone at the first keystroke');
    await page.keyboard.type(TITLE.slice(1));
    assert.equal(await text(page, 0), TITLE);
    await page.keyboard.press('Enter');
    for (var i = 0; i < PARAGRAPHS; i += 1) {
      await page.keyboard.insertText('Paragraph ' + (i + 1) + '. ' + LINE);
      if (i < PARAGRAPHS - 1) await page.keyboard.press('Enter');
    }
    assert.match(await text(page, PARAGRAPHS), /^Paragraph 14\. /);

    // In Write nothing is counted: the Lab's and Overflow's buttons show no number. Review shows them.
    if (opts.bar) {
      assert.deepEqual([await shown(page, '#labToggleBtn'), await shown(page, '#overflowToggleBtn')], [true, true]);
      assert.deepEqual([await shown(page, '#labBadge'), await shown(page, '#overflowBadge')], [false, false], 'no counts in Write');
      await page.evaluate(function () { window.WriteOnApp.setViewMode('review', true); });
      assert.deepEqual([await shown(page, '#labBadge'), await shown(page, '#overflowBadge')], [true, true], 'the counts are back in Review');
      await page.evaluate(function () { window.WriteOnApp.setViewMode('write', true); });
    }

    // A return: the caret and the scroll where they were.
    await page.locator('#editorContainer .wo-block .wo-editable').nth(9).click();
    await page.keyboard.type(' Left here.');
    var before = await caret(page);
    assert.equal(before.n, 9);
    await saved(page, 'Left here.');
    await page.reload();
    await page.waitForSelector('#leftOffNote:not(.wo-hidden)');
    var back = await caret(page);
    assert.deepEqual([back.n, back.offset, back.inSight], [9, before.offset, true], 'the caret is where it was, in sight, with no click');
    // The line was typed past and never answered: it is offered again (T6), clear of "You left off at", and goes at the next word.
    await page.waitForSelector('#startOffer:not(.wo-hidden)');
    var again = await lineLook(page);
    assert.deepEqual([again.inWindow, again.oneLine, again.sideways, again.clearOfNote], [true, true, false, true], 'the line on a return: ' + JSON.stringify(again));
    assert.equal(await uncovered(page, 9), true, 'and nothing lies over the line being written');
    await page.keyboard.type(' And on.');
    assert.match(await text(page, 9), /Left here\. And on\./, 'typing carries on there');
    assert.equal(await shown(page, '#startOffer'), false, 'gone at the first word of this opening too');
    var kept = await caret(page);

    // + New from the Library: it closes, and the title typed is in sight.
    await openLibrary(page);
    await page.click('#newDraftBtn');
    assert.equal(await shown(page, '#draftsSidebar'), false, '+ New closes the Library at ' + width + ' px');
    assert.deepEqual(await caret(page), { n: 0, offset: 0, length: 0, inSight: true });
    await page.keyboard.type('Second piece');
    assert.equal(await text(page, 0), 'Second piece');
    assert.equal(await uncovered(page, 0), true, 'nothing lies over the title being typed');

    // Choosing a draft closes it too, the caret where the writer left off in that draft.
    await openLibrary(page);
    await page.locator('#draftsList .wo-draft-select', { hasText: TITLE }).click();
    assert.equal(await shown(page, '#draftsSidebar'), false, 'choosing a draft closes the Library at ' + width + ' px');
    var chosen = await caret(page);
    assert.deepEqual([chosen.n, chosen.offset, chosen.inSight], [9, kept.offset, true]);
    assert.equal(await uncovered(page, 9), true);

    // × and Esc put the caret back where it was.
    await openLibrary(page);
    await page.click('#closeDraftsBtn');
    var afterClose = await caret(page);
    assert.deepEqual([afterClose.n, afterClose.offset], [9, chosen.offset], 'after ×');
    await openLibrary(page); // the click leaves the focus on the Library's button: Esc works from there
    await page.keyboard.press('Escape');
    assert.equal(await shown(page, '#draftsSidebar'), false);
    var afterEsc = await caret(page);
    assert.deepEqual([afterEsc.n, afterEsc.offset], [9, chosen.offset], 'after Esc');
    await page.keyboard.type(' Still here.');
    assert.match(await text(page, 9), /And on\. Still here\./);
    await saved(page, 'Still here.');

    // Another day, a new window on the same storage (T6): the line a third time, in the window; × answers it for good.
    var store = await s.context.storageState();
    var later = await app.browser.newContext({ viewport: { width: width, height: height }, hasTouch: Boolean(opts.touch), isMobile: Boolean(opts.touch), storageState: store });
    try {
      var next = await later.newPage();
      await next.goto(app.baseUrl);
      await next.waitForSelector('#startOffer:not(.wo-hidden)');
      var third = await lineLook(next);
      assert.deepEqual([third.inWindow, third.oneLine, third.sideways, third.clearOfNote], [true, true, false, true], 'the line at a later opening: ' + JSON.stringify(third));
      assert.ok(third.smallest >= (opts.touch ? 44 : 24));
      await next.click('#startOfferCloseBtn');
      assert.equal(await shown(next, '#startOffer'), false);
      await next.reload();
      await next.waitForSelector('#leftOffNote:not(.wo-hidden)');
      await next.evaluate(function () { return window.WriteOnApp.getState().recoveryReady; }); // the line is decided once the recovery copy is read
      assert.equal(await shown(next, '#startOffer'), false, 'answered: a return is offered nothing');
    } finally {
      await later.close();
    }

    assert.deepEqual(s.problems, []);
  } finally {
    await s.context.close();
  }
}

test('at 1440 px: a first launch, the counts in Write, a return, + New and a chosen draft, the Library closed (FW-01 to FW-04)', async function () {
  await journey(1440, 900, { bar: true });
});

test('at 820 px by touch: the same journey; the Library never stays over the page (FW-01 to FW-04)', async function () {
  await journey(820, 1180, { bar: true, touch: true });
});

test('at 390 px by touch: the same journey; the title is typed in sight (FW-01 to FW-03)', async function () {
  await journey(390, 844, { touch: true });
});

test('at 1440 px: Esc from a take\'s list and from the right-click menu leaves the caret in the text (FW-03, P5)', async function () {
  var s = await open(1440, 900);
  var page = s.page;
  try {
    await page.click('#startOfferSampleBtn');
    assert.equal(await shown(page, '#startOffer'), false);
    var atSample = await caret(page);
    assert.deepEqual([atSample.n, atSample.offset], [1, 0], 'the sample opens with the caret at the start of its text');
    await page.evaluate(function () { window.WriteOnApp.setViewMode('edits', true); });
    await page.locator('#editorContainer .wo-alt').first().click();
    await page.waitForSelector('#altPopover:not(.wo-hidden)');
    await page.keyboard.press('Escape');
    assert.equal(await shown(page, '#altPopover'), false);
    assert.notEqual((await caret(page)).n, -1, 'after Esc from the takes the keyboard is in the text');

    await page.locator('#editorContainer .wo-block .wo-editable').nth(2).click({ button: 'right' });
    await page.waitForSelector('#contextMenu:not(.wo-hidden)');
    await page.keyboard.press('Escape');
    assert.equal(await shown(page, '#contextMenu'), false);
    assert.notEqual((await caret(page)).n, -1, 'after Esc from the right-click menu too');
    assert.deepEqual(s.problems, []);
  } finally {
    await s.context.close();
  }
});
