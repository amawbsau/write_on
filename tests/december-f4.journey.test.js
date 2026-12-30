'use strict';

// F4 of stream #259 (the focused writing review's cards on typing and the way into review; ADR
// 0068), in real Chromium at 1440 and 390 px. One page a width, a real first launch, taken through
// the journey the review walked: a draft typed past the first screen (nothing under the line, the
// line off the bottom edge), the bar resting after two seconds of typing and coming back (a pause,
// the mouse, Esc, Tab into the bar; by touch a tap on the dimmed title and on the page's edge),
// the foot of the draft, Review as one move and back, and focus mode. Then the three line lengths
// counted in characters, and reduced motion. The two seconds and the pause are a clock the test
// moves (Playwright's), never a sleep. Branches and wiring: december-f4.e2e.test.js.
var test = require('node:test');
var lookSettled = require('./helpers/look-settled.js').lookSettled;
var assert = require('node:assert/strict');
var staticPage = require('./helpers/chromium.js').staticPage;

var app = staticPage({ firstRun: true });

var TITLE = 'The case for the slow walk';
var LINE = 'Most mornings I walk to work the long way, along the canal, and it costs me eleven minutes I could spend at my desk. For years I thought of those minutes as lost.';

async function open(width, height, options) {
  var o = options || {};
  var context = await app.browser.newContext({
    viewport: { width: width, height: height },
    hasTouch: Boolean(o.touch),
    isMobile: Boolean(o.touch),
    reducedMotion: o.reducedMotion ? 'reduce' : 'no-preference'
  });
  await context.clock.install({ time: new Date(2026, 11, 24, 10, 0, 0) });
  var page = await context.newPage();
  var problems = [];
  page.on('pageerror', function (err) { problems.push(err.message); });
  page.on('console', function (msg) { if (msg.type() === 'error') problems.push(msg.text()); });
  await page.goto(app.baseUrl);
  await page.waitForSelector('#startOffer:not(.wo-hidden)');
  return { context: context, page: page, problems: problems };
}

/** A first draft: its title typed with no click, then `paragraphs` of text put in as a paste would. */
async function write(page, paragraphs) {
  await page.keyboard.type(TITLE);
  await page.keyboard.press('Enter');
  for (var i = 0; i < paragraphs; i += 1) {
    await page.keyboard.insertText(LINE);
    await page.keyboard.press('Enter');
  }
  await page.keyboard.type('The long way is different.');
}

function resting(page) {
  return page.evaluate(function () { return document.documentElement.classList.contains('wo-bar-resting'); });
}

/** Two seconds of typing, on the test's clock: a key, two seconds, a key. */
async function typeUntilItRests(page) {
  await page.keyboard.type(' a');
  await page.clock.fastForward(2100);
  await page.keyboard.type('b');
}

/** How the bar looks: each part's opacity once its fade is over, and what Tab can still reach in it. */
function barLook(page) {
  return page.evaluate(function () {
    function seen(node) {
      var o = 1;
      for (var n = node; n && n.nodeType === 1; n = n.parentNode) o *= Number(getComputedStyle(n).opacity);
      return Math.round(o * 100) / 100;
    }
    var bar = document.querySelector('.wo-topbar');
    return {
      title: seen(document.getElementById('docTitleInput')),
      settings: seen(document.getElementById('settingsBtn')),
      library: seen(document.getElementById('draftsMenuBtn')),
      stops: window.WriteOnFocusLoop.stops(bar).length,
      fade: getComputedStyle(document.getElementById('draftsMenuBtn')).transitionDuration
    };
  });
}

function settled(page, id, opacity) {
  return page.waitForFunction(function (a) {
    var o = 1;
    for (var n = document.getElementById(a.id); n && n.nodeType === 1; n = n.parentNode) o *= Number(getComputedStyle(n).opacity);
    return Math.abs(o - a.opacity) < 0.001;
  }, { id: id, opacity: opacity });
}

/** Where the caret's line is in the writing area, and how much room the scroll area keeps under the text. */
function lineLook(page) {
  return page.evaluate(function () {
    var sel = window.getSelection();
    var rects = sel.getRangeAt(0).getClientRects();
    var caret = rects.length ? rects[rects.length - 1] : sel.focusNode.parentNode.getBoundingClientRect();
    var top = document.querySelector('.wo-topbar').getBoundingClientRect().bottom;
    var bar = document.getElementById('mobileBar');
    var bottom = bar.getClientRects().length ? bar.getBoundingClientRect().top : window.innerHeight;
    var scroller = document.getElementById('pageContainer');
    return {
      caretBottom: Math.round(caret.bottom),
      band: Math.round(top + 0.6 * (bottom - top)),
      room: parseFloat(getComputedStyle(scroller).paddingBottom),
      window: window.innerHeight,
      scrolled: scroller.scrollTop > 0,
      sideways: document.documentElement.scrollWidth > window.innerWidth
    };
  });
}

/** The room's scroll is smooth: wait until the caret's line has been lifted out of the band. */
async function lineLifted(page) {
  await page.waitForFunction(function () {
    var sel = window.getSelection();
    var rects = sel.rangeCount ? sel.getRangeAt(0).getClientRects() : [];
    var caret = rects.length ? rects[rects.length - 1] : sel.focusNode.parentNode.getBoundingClientRect();
    var top = document.querySelector('.wo-topbar').getBoundingClientRect().bottom;
    var bar = document.getElementById('mobileBar');
    var bottom = bar.getClientRects().length ? bar.getBoundingClientRect().top : window.innerHeight;
    return caret.bottom <= top + 0.6 * (bottom - top) + 2;
  });
  return lineLook(page);
}

function shown(page, selector) {
  return page.evaluate(function (sel) {
    var node = document.querySelector(sel);
    return Boolean(node) && node.checkVisibility() && getComputedStyle(node).visibility !== 'hidden';
  }, selector);
}

function inText(page) {
  return page.evaluate(function () { return Boolean(document.activeElement.closest('#editorContainer .wo-editable')); });
}

function view(page) {
  return page.evaluate(function () { return window.WriteOnApp.getViewMode(); });
}

/** The longest line of the page's second block, in characters: what "about 70" counts. */
function measure(page) {
  return page.evaluate(function () {
    var node = document.querySelectorAll('#editorContainer .wo-block .wo-editable')[1].firstChild;
    var range = document.createRange();
    var lines = {};
    for (var i = 0; i < node.length; i += 1) {
      range.setStart(node, i);
      range.setEnd(node, i + 1);
      var top = Math.round(range.getBoundingClientRect().top);
      lines[top] = (lines[top] || 0) + 1;
    }
    return Math.max.apply(null, Object.keys(lines).map(function (k) { return lines[k]; }));
  });
}

async function chooseLength(page, value) {
  await page.evaluate(function (v) {
    var select = document.getElementById('settingLineLength');
    select.value = v;
    select.dispatchEvent(new Event('change', { bubbles: true }));
  }, value);
}

test('at 1440 px: typing a draft, the bar rests and comes back, room under the line, the foot, Review and back, focus mode (FW-05, FW-06, FW-07, FW-09, FW-16)', async function () {
  var t = await open(1440, 900);
  var page = t.page;
  await write(page, 9);

  // FW-05: nothing but the draft's own foot follows the text.
  assert.equal(await page.locator('#addParagraphBtn, .wo-hint-inline').count(), 0);

  // FW-16: past the first screen, the line being written is above the bottom two-fifths, with room under it.
  var line = await lineLifted(page);
  assert.equal(line.scrolled, true, 'the draft is longer than the window');
  assert.ok(line.caretBottom <= line.band + 2, 'the line is above the band: ' + JSON.stringify(line));
  assert.ok(Math.abs(line.room - 0.4 * line.window) <= 1, 'two-fifths of the window under the last block: ' + JSON.stringify(line));

  // FW-06: two seconds of typing rest the bar: the title stays, dimmed; every control is still a Tab stop.
  var lit = await barLook(page);
  assert.equal(await resting(page), false, 'a first sentence rests nothing');
  await typeUntilItRests(page);
  assert.equal(await resting(page), true);
  await settled(page, 'settingsBtn', 0);
  var rested = await barLook(page);
  assert.deepEqual([rested.title, rested.settings, rested.library], [0.5, 0, 0], JSON.stringify(rested));
  assert.equal(rested.stops, lit.stops, 'nothing leaves the Tab order');
  assert.notEqual(rested.fade, '0s', 'it fades');
  await settled(page, 'pageFoot', 0); // the foot of the draft rests with it

  // A pause of three seconds brings it back.
  await page.clock.fastForward(3100);
  assert.equal(await resting(page), false, 'a pause');
  await settled(page, 'settingsBtn', 1);

  // The mouse brings it back at once.
  await typeUntilItRests(page);
  assert.equal(await resting(page), true);
  await page.mouse.move(700, 300);
  assert.equal(await resting(page), false, 'the mouse');

  // Esc brings it back, and the caret stays in the text.
  await typeUntilItRests(page);
  await page.keyboard.press('Escape');
  assert.equal(await resting(page), false, 'Esc');
  assert.equal(await inText(page), true);

  // Tab into the bar brings it back: the focus is never on a control that cannot be seen.
  await typeUntilItRests(page);
  assert.equal(await resting(page), true);
  await page.keyboard.press('Shift+Tab');
  assert.equal(await page.evaluate(function () { return Boolean(document.activeElement.closest('.wo-topbar')); }), true);
  assert.equal(await resting(page), false, 'Tab into the bar');

  // FW-09: the foot says the length and offers the ways to read it back, on a pause.
  await page.clock.fastForward(400);
  assert.equal(await shown(page, '#pageFoot'), true);
  assert.match(await page.textContent('#pageFootCount'), /^\d+ words · \d minutes? to read$/);
  var foot = await page.evaluate(function () {
    var box = document.getElementById('pageFoot').getBoundingClientRect();
    var sheet = document.getElementById('pageView').getBoundingClientRect();
    var last = document.getElementById('editorContainer').lastElementChild.getBoundingClientRect();
    return { inSheet: box.left >= sheet.left && box.right <= sheet.right, underText: box.top >= last.bottom, twoLinesAtMost: box.height < 72 };
  });
  assert.deepEqual(foot, { inSheet: true, underText: true, twoLinesAtMost: true });

  // Review is one move: the marks on and the Lab beside the page, not over it.
  await page.click('#pageFootReviewBtn');
  assert.equal(await view(page), 'review');
  assert.equal(await shown(page, '#labDrawer'), true);
  var beside = await page.evaluate(function () {
    return document.getElementById('labDrawer').getBoundingClientRect().left >= document.getElementById('pageView').getBoundingClientRect().right;
  });
  assert.equal(beside, true, 'the Lab is beside the page');
  // Back to writing undoes both, and the caret is back in the text.
  await page.click('#labBackBtn');
  assert.equal(await view(page), 'write');
  assert.equal(await shown(page, '#labDrawer'), false);
  assert.equal(await inText(page), true, 'the caret is back in the text');
  // The view switch does the same.
  await page.click('#viewModeSwitch [data-mode="review"]');
  assert.equal(await shown(page, '#labDrawer'), true);
  await page.click('#viewModeSwitch [data-mode="write"]');
  assert.equal(await shown(page, '#labDrawer'), false);

  // FW-07: focus mode opens with no notice, dimmed to the paragraph; the first key leaves only the page.
  await page.click('#editorContainer .wo-block:last-child .wo-editable');
  await page.keyboard.press('Control+End');
  await page.evaluate(function () { document.getElementById('toastContainer').textContent = ''; });
  await page.keyboard.press('Control+Shift+M');
  await page.waitForSelector('#minimalHud:not(.wo-hidden)');
  assert.equal(await page.locator('#toastContainer .wo-toast').count(), 0, 'no notice over the text');
  assert.equal(await page.getAttribute('html', 'data-focus-dim'), 'paragraph');
  assert.equal(await shown(page, '#minExpandChromeBtn'), true);
  assert.equal(await shown(page, '#minLabCount'), false, 'the dock keeps no counts');
  await page.mouse.move(600, 320); // entering by the keyboard leaves the corners lit
  await page.keyboard.type('x');
  assert.equal(await resting(page), true, 'the first key');
  await settled(page, 'minDock', 0);
  await settled(page, 'minFocusLine', 0);
  await settled(page, 'minExpandChromeBtn', 0);
  await page.mouse.move(620, 340);
  assert.equal(await resting(page), false, 'the corners and the dock return with the mouse');
  await page.keyboard.type('y');
  assert.equal(await resting(page), true);
  await page.keyboard.press('Escape');
  assert.equal(await page.getAttribute('html', 'data-chrome'), 'full', 'Esc still leaves, from the page alone');
  assert.equal(await resting(page), false, 'and the bar is there');

  assert.deepEqual(t.problems, []);
  await t.context.close();
});

test('at 1440 px: a draft that ends in a rule: a click on the empty page under it gives a paragraph to type in (FW-05)', async function () {
  var t = await open(1440, 900);
  var page = t.page;
  await page.keyboard.type('Harbour');
  await page.keyboard.press('Enter');
  await page.keyboard.type('The boats came in late.');
  await page.evaluate(function () {
    var doc = window.WriteOnApp.getDoc();
    doc.blocks.push(window.WriteOnCore.createBlock('hr', ['']));
    window.WriteOnApp.switchDraft(doc.id);
  });
  var under = await page.evaluate(function () {
    var last = document.getElementById('editorContainer').lastElementChild.getBoundingClientRect();
    var sheet = document.getElementById('pageView').getBoundingClientRect();
    return { x: sheet.left + sheet.width / 2, y: Math.min(sheet.bottom - 6, last.bottom + 24), sheetBottom: sheet.bottom, lastBottom: last.bottom };
  });
  await page.mouse.click(under.x, under.y);
  assert.equal(await inText(page), true, JSON.stringify(under));
  await page.keyboard.type('And nobody waited.');
  var types = await page.evaluate(function () { return window.WriteOnApp.getDoc().blocks.map(function (b) { return b.type; }); });
  assert.deepEqual(types, ['h1', 'p', 'hr', 'p']);
  // Under the sheet, in the room the page keeps: the caret goes to the end of what was just typed.
  await page.evaluate(function () { document.activeElement.blur(); });
  await page.mouse.click(under.x, 860);
  assert.equal(await inText(page), true);
  await page.keyboard.type(' Twice.');
  var last = await page.evaluate(function () { var b = window.WriteOnApp.getDoc().blocks; return b[b.length - 1].variants[0]; });
  assert.equal(last, 'And nobody waited. Twice.');
  assert.deepEqual(t.problems, []);
  await t.context.close();
});

test('at 1440 px: the three line lengths in characters, at the usual and the largest text, and in Midnight blue (FW-08)', async function () {
  var t = await open(1440, 900);
  var page = t.page;
  await page.keyboard.type(TITLE);
  await page.keyboard.press('Enter');
  await page.keyboard.insertText(LINE + ' ' + LINE + ' ' + LINE);

  var medium = await measure(page);
  assert.equal(await page.getAttribute('html', 'data-measure'), 'medium', 'the default');
  assert.ok(medium >= 66 && medium <= 74, 'medium is about 70: ' + medium);
  await chooseLength(page, 'narrow');
  var narrow = await measure(page);
  assert.ok(narrow >= 58 && narrow <= 66, 'narrow is about 62: ' + narrow);
  await chooseLength(page, 'wide');
  var wide = await measure(page);
  assert.ok(wide >= 76 && wide <= 86, 'wide is as it was, about 80: ' + wide);
  assert.equal(await page.evaluate(function () { return document.getElementById('pageView').getBoundingClientRect().width; }), 740);

  // The measure follows the text size: at 23 px a medium line still holds about 70.
  await chooseLength(page, 'medium');
  await page.evaluate(function () {
    var size = document.getElementById('settingFontSize');
    size.value = '23';
    size.dispatchEvent(new Event('input', { bubbles: true }));
  });
  var large = await measure(page);
  assert.ok(Math.abs(large - medium) <= 3, 'at 23 px: ' + large + ' against ' + medium);

  // Midnight blue counts its column in characters: 65 is its medium, as it was; 62 and 80 beside it.
  await page.evaluate(function () {
    document.querySelector('#settingTheme input[value="jason-midnight"]').click();
  });
  await page.waitForFunction(function () { return document.documentElement.getAttribute('data-theme') === 'jason-midnight'; });
  await lookSettled(page);
  var columns = {};
  for (var id of ['narrow', 'medium', 'wide']) {
    await chooseLength(page, id);
    columns[id] = await page.evaluate(function () {
      var sheet = document.getElementById('pageView');
      var probe = document.createElement('span');
      probe.textContent = '0';
      probe.style.cssText = 'position:absolute;visibility:hidden;font:inherit';
      sheet.appendChild(probe);
      var ch = probe.getBoundingClientRect().width;
      probe.remove();
      return Math.round(sheet.clientWidth / ch);
    });
  }
  assert.deepEqual(columns, { narrow: 62, medium: 65, wide: 80 });
  assert.deepEqual(t.problems, []);
  await t.context.close();
});

test('at 1440 px with reduced motion: the bar is hidden at once, with no fade (FW-06)', async function () {
  var t = await open(1440, 900, { reducedMotion: true });
  var page = t.page;
  await write(page, 1);
  await typeUntilItRests(page);
  assert.equal(await resting(page), true);
  var look = await barLook(page);
  assert.ok(parseFloat(look.fade) < 0.001, 'no fade: ' + look.fade); // accessibility.css leaves 0.01 ms
  assert.deepEqual([look.title, look.settings, look.library], [0.5, 0, 0], 'the hiding still happens: ' + JSON.stringify(look));
  await page.mouse.move(500, 300);
  await settled(page, 'settingsBtn', 1);
  assert.equal((await barLook(page)).settings, 1);
  assert.deepEqual(t.problems, []);
  await t.context.close();
});

test('at 390 px by touch: the bar rests; a tap on the dimmed title or the page\'s edge brings it back; the foot, Review and back (FW-06, FW-09, FW-16)', async function () {
  var t = await open(390, 844, { touch: true });
  var page = t.page;
  await page.tap('#editorContainer .wo-editable');
  await write(page, 6);

  var line = await lineLifted(page);
  assert.ok(line.caretBottom <= line.band + 2, 'the line is above the band: ' + JSON.stringify(line));
  assert.equal(line.sideways, false);

  await typeUntilItRests(page);
  assert.equal(await resting(page), true);
  assert.equal(await shown(page, '#mobileBar'), true, 'the phone\'s own bar, where Format is, does not rest');
  // A tap on the dimmed title brings the bar back and does nothing else: the caret stays in the text.
  // (By its place on the screen, as a finger does: Playwright's own tap waits until the title takes presses.)
  var title = await page.evaluate(function () {
    var box = document.getElementById('docTitleInput').getBoundingClientRect();
    return { x: box.left + box.width / 2, y: box.top + box.height / 2 };
  });
  await page.touchscreen.tap(title.x, title.y);
  assert.equal(await resting(page), false, 'the dimmed title');
  assert.equal(await inText(page), true, 'the tap pressed nothing');
  // Now the title is lit, a tap on it is a tap on it.
  await page.tap('#docTitleInput');
  assert.equal(await page.evaluate(function () { return document.activeElement.id; }), 'docTitleInput');

  // A tap in the text is writing still; a tap on the page's edge brings the bar back; so does the pause.
  await page.tap('#editorContainer .wo-block:last-child .wo-editable');
  await typeUntilItRests(page);
  assert.equal(await resting(page), true);
  await page.tap('#editorContainer .wo-block:last-child .wo-editable');
  assert.equal(await resting(page), true, 'a tap in the text');
  await page.touchscreen.tap(6, 420);
  assert.equal(await resting(page), false, 'the page\'s edge');
  await page.tap('#editorContainer .wo-block:last-child .wo-editable');
  await typeUntilItRests(page);
  await page.clock.fastForward(3100);
  assert.equal(await resting(page), false, 'the pause');

  // The foot fits the phone, and Review opens the Lab; Back to writing closes it.
  await page.clock.fastForward(400);
  await page.locator('#pageFootReviewBtn').scrollIntoViewIfNeeded();
  var foot = await page.evaluate(function () {
    var box = document.getElementById('pageFoot').getBoundingClientRect();
    var smallest = Math.min.apply(null, Array.prototype.map.call(document.querySelectorAll('#pageFoot button'), function (b) {
      return Math.floor(b.getBoundingClientRect().height);
    }));
    return { inWindow: box.left >= 0 && box.right <= window.innerWidth, smallest: smallest, sideways: document.documentElement.scrollWidth > window.innerWidth };
  });
  assert.deepEqual(foot, { inWindow: true, smallest: 44, sideways: false });
  await page.tap('#pageFootReviewBtn');
  assert.equal(await view(page), 'review');
  assert.equal(await shown(page, '#labDrawer'), true);
  await page.tap('#labBackBtn');
  assert.equal(await shown(page, '#labDrawer'), false);
  assert.equal(await view(page), 'write');

  assert.deepEqual(t.problems, []);
  await t.context.close();
});
