'use strict';

// The focused-writing review's three Lab cards (docs/reviews/2026-12-24-focused-writing.md; stream
// #259, F2), in real Chromium at 1440 and 390 px. FW-10: a long sentence's card quotes it and lights
// that sentence alone, in view; on a phone the Lab folds to one card above the bar with the lit
// sentence in the page above it. FW-12: Ghost these leaves "every kind of weather", says how many
// words went with Undo and lights each ghost. FW-11: the shorter take's copy opens for rewriting,
// in the window, with the caret in it. The rules and every branch are in jsdom
// (tests/december-f2.e2e.test.js) and the unit tests.
var test = require('node:test');
var assert = require('node:assert/strict');
var staticPage = require('./helpers/chromium.js').staticPage;

var app = staticPage();

var DESK = { width: 1440, height: 900 };
var PHONE = { width: 390, height: 844 };
var HERON = 'There is a heron that stands on the same lock gate nearly every day, and a man who paints the same bridge in every kind of weather.';
var DRAFT = [
  '# The case for the slow walk',
  'Most mornings I walk to work the long way, along the canal, and it costs me eleven minutes I could spend at my desk. For years I thought of those minutes as lost.',
  'The short way runs beside the ring road. It is quick and loud and it asks nothing of you. You can do it while reading your phone, and most people do. The day has begun without you.',
  'The long way is basically different. ' + HERON + ' In 2019 the council counted 1,400 people a day on the towpath. I would guess that most of them, like me, are not really in a hurry.',
  '## What the ankle taught me',
  'When I broke my ankle in March I took the bus for nine weeks. I arrived earlier and got less done. A whole morning was wasted by the council on a form.'
].join('\n\n') + '\n';

async function openAt(viewport, touch) {
  var context = await app.browser.newContext({ viewport: viewport, hasTouch: Boolean(touch), isMobile: Boolean(touch) });
  var page = await context.newPage();
  var errors = [];
  page.on('pageerror', function (err) { errors.push(err.message); });
  await page.goto(app.baseUrl);
  await page.waitForSelector('.wo-editable');
  await page.evaluate(function () { return window.WriteOnApp.getState().recoveryReady; });
  await page.evaluate(function (md) {
    var draft = window.WriteOnCore.parseWorkingMarkdown(md, { title: 'The case for the slow walk' });
    window.WriteOnApp.getState().docs.unshift(draft);
    window.WriteOnApp.switchDraft(draft.id);
    window.WriteOnApp.toggleLabDrawer(true);
  }, DRAFT);
  return { context: context, page: page, errors: errors };
}

function settle(page) {
  return page.waitForTimeout(900);
}

function card(page, start, within) {
  return page.locator((within || '#labFindingsList') + ' .wo-finding-card').filter({ hasText: start }).first();
}

/** The lit lines and the sentence's own lines (a Range over its words), in the window's px. */
function litAndSentence(page, sentence, block) {
  return page.evaluate(function (a) {
    function box(r) { return { left: r.left, top: r.top, right: r.right, bottom: r.bottom }; }
    var editable = document.querySelectorAll('#editorContainer .wo-block')[a.block].querySelector('.wo-editable');
    var node = editable.firstChild;
    var at = node.nodeValue.indexOf(a.sentence);
    var range = document.createRange();
    range.setStart(node, at);
    range.setEnd(node, at + a.sentence.length);
    var before = document.createRange();
    before.setStart(node, 0);
    before.setEnd(node, at - 1);
    return {
      lit: Array.prototype.map.call(document.querySelectorAll('#shownWords .wo-shown-fill'), function (r) { return box(r.getBoundingClientRect()); }),
      sentence: Array.prototype.filter.call(range.getClientRects(), function (r) { return r.width > 0; }).map(box),
      before: Array.prototype.map.call(before.getClientRects(), box),
      pulsed: document.querySelectorAll('.wo-block.is-pulse').length,
      layout: document.getElementById('shownWords').getAttribute('data-layout')
    };
  }, { sentence: sentence, block: block });
}

function assertLitIsSentence(found) {
  assert.equal(found.layout, 'A', 'the fill alone');
  assert.equal(found.pulsed, 0, 'the paragraph is not lit');
  assert.equal(found.lit.length, found.sentence.length, 'a lit line for each of the sentence\'s lines');
  found.lit.forEach(function (lit, i) {
    var line = found.sentence[i];
    assert.ok(Math.abs(lit.top - line.top) < 2 && Math.abs(lit.bottom - line.bottom) < 2, 'line ' + i + ' is the sentence\'s');
    assert.ok(Math.abs(lit.left - line.left) < 4 && Math.abs(lit.right - line.right) < 4, 'line ' + i + ' is as wide as its words: ' + JSON.stringify([lit, line]));
  });
  // The sentence before it shares a line with it: none of its words is under the light.
  var first = found.before[0];
  assert.ok(found.lit.every(function (lit) { return lit.top > first.bottom - 2 || lit.left > first.right - 4 || lit.bottom < first.top + 2; }),
    'the words before the sentence are not lit');
}

test('at 1440 px a long sentence\'s card quotes it, and choosing it lights that sentence only, in view (FW-10)', async function () {
  var opened = await openAt(DESK);
  var page = opened.page;
  var long = card(page, 'A long sentence: 27 words.');
  assert.equal(await long.locator('q.wo-finding-quote').textContent(), 'There is a heron that stands on the same lock gate nearly…');
  await long.locator('.wo-card-text').click();
  await settle(page);
  var found = await litAndSentence(page, HERON, 3);
  assertLitIsSentence(found);
  assert.ok(found.lit[0].top > 52 && found.lit[found.lit.length - 1].bottom < DESK.height, 'the sentence is in the window');
  assert.equal(await page.locator('#labDrawer.is-folded').count(), 0);
  assert.equal(await page.locator('#labFold').isVisible(), false);
  assert.deepEqual(opened.errors, []);
  await opened.context.close();
});

test('at 390 px choosing a card folds the Lab to one card above the bar, the lit sentence in the page above it (FW-10)', async function () {
  var opened = await openAt(PHONE, true);
  var page = opened.page;
  var total = await page.locator('#labFindingsList .wo-finding-card').count();
  await card(page, 'A long sentence: 27 words.').locator('.wo-card-text').tap();
  await settle(page);
  var fold = page.locator('#labFold');
  assert.equal(await fold.isVisible(), true);
  assert.equal(await fold.locator('.wo-lab-folded-count').textContent(), '1 of ' + total);
  assert.deepEqual(await fold.locator('button').allTextContents(), ['Try a shorter take', 'Ignore', 'All ' + total, 'Next ›']);
  assert.equal(await page.evaluate(function () { return document.activeElement.className.indexOf('wo-lab-folded-next') !== -1; }), true, 'the focus is on Next');

  var boxes = await page.evaluate(function () {
    function box(n) { var r = n.getBoundingClientRect(); return { left: r.left, top: r.top, right: r.right, bottom: r.bottom, height: r.height }; }
    return {
      fold: box(document.querySelector('#labFold .wo-finding-card')),
      bar: box(document.querySelector('.wo-mobile-bar')),
      list: document.getElementById('labFindingsList').getClientRects().length,
      head: document.querySelector('#labDrawer .wo-drawer-header').getClientRects().length,
      // What a tap in the middle of the page would reach: the page, not the Lab.
      under: document.elementFromPoint(195, 300).closest('#labDrawer') === null
    };
  });
  assert.ok(boxes.fold.bottom <= boxes.bar.top, 'the card sits above the bar');
  assert.ok(boxes.fold.left >= 0 && boxes.fold.right <= PHONE.width, 'and inside the window');
  assert.ok(boxes.fold.height < 260, 'one card, not a sheet: ' + boxes.fold.height);
  assert.equal(boxes.list + boxes.head, 0, 'the rest of the Lab is put away');
  assert.equal(boxes.under, true, 'the page is there to be read and tapped');

  var found = await litAndSentence(page, HERON, 3);
  assertLitIsSentence(found);
  assert.ok(found.lit[0].top >= 58, 'the sentence starts under the top bar: ' + found.lit[0].top);
  assert.ok(found.lit[found.lit.length - 1].bottom <= boxes.fold.top, 'and ends above the card: ' + found.lit[found.lit.length - 1].bottom + ' / ' + boxes.fold.top);

  await page.waitForTimeout(6500);
  assert.equal(await page.locator('#shownWords .wo-shown-fill').count(), found.lit.length, 'the sentence stays lit while the card is there');

  await fold.locator('.wo-lab-folded-next').tap();
  await settle(page);
  assert.equal(await fold.locator('.wo-lab-folded-count').textContent(), '2 of ' + total);
  assert.equal(await page.evaluate(function () { return document.activeElement.className.indexOf('wo-lab-folded-next') !== -1; }), true);

  await fold.locator('.wo-lab-folded-all').tap();
  assert.equal(await fold.isVisible(), false);
  assert.equal(await page.locator('#labFindingsList').isVisible(), true);
  assert.equal(await page.evaluate(function () {
    var second = document.querySelectorAll('#labFindingsList .wo-finding-card')[1];
    var r = second.getBoundingClientRect();
    return second.contains(document.activeElement) && r.top >= 0 && r.bottom <= window.innerHeight;
  }), true, 'the list is back at the card that was folded, the focus in it');

  // The Lab's button in the bar closes the Lab from the fold, and it opens on its list again.
  await card(page, 'A long sentence: 27 words.').locator('.wo-card-text').tap();
  assert.equal(await fold.isVisible(), true);
  await page.evaluate(function () { window.WriteOnApp.toggleLabDrawer(false); window.WriteOnApp.toggleLabDrawer(true); });
  assert.equal(await fold.isVisible(), false);
  assert.equal(await page.locator('#labFindingsList').isVisible(), true);
  assert.deepEqual(opened.errors, []);
  await opened.context.close();
});

test('Ghost these leaves "every kind of weather", lights each ghost, and its Undo brings the words back in one step (FW-12)', async function () {
  var opened = await openAt(DESK);
  var page = opened.page;
  var filler = card(page, 'Filler: “basically”');
  assert.equal(await filler.locator('.wo-card-text').textContent(), 'Filler: “basically”, “really”. Cut them and see if it reads better.');
  var before = await page.evaluate(function () { var b = window.WriteOnApp.getDoc().blocks[3]; return b.variants[b.activeVariant]; });
  await filler.getByRole('button', { name: 'Ghost these' }).click();
  var toast = page.locator('#toastContainer .wo-toast').filter({ hasText: 'ghosted' });
  assert.equal(await toast.evaluate(function (n) { return n.firstChild.nodeValue; }), '2 words ghosted');
  await page.waitForTimeout(500);
  var lit = await page.evaluate(function () {
    return Array.prototype.map.call(document.querySelectorAll('#editorContainer .wo-ghost'), function (g) {
      return { text: g.textContent, lit: g.classList.contains('is-just-ghosted'), background: getComputedStyle(g).backgroundColor };
    });
  });
  assert.deepEqual(lit.map(function (g) { return g.text + ':' + g.lit; }), ['basically:true', 'really:true']);
  lit.forEach(function (g) { assert.notEqual(g.background, 'rgba(0, 0, 0, 0)', 'a lit ghost has a ground of its own'); });
  assert.ok((await page.locator('#editorContainer .wo-block').nth(3).textContent()).indexOf('in every kind of weather') !== -1);
  await toast.getByRole('button', { name: 'Undo' }).click();
  assert.equal(await page.evaluate(function () { var b = window.WriteOnApp.getDoc().blocks[3]; return b.variants[b.activeVariant]; }), before);
  assert.equal(await page.locator('#editorContainer .wo-ghost').count(), 0);
  assert.deepEqual(opened.errors, []);
  await opened.context.close();
});

[DESK, PHONE].forEach(function (viewport) {
  test('at ' + viewport.width + ' px the shorter take opens its copy for rewriting, in the window, the caret in it (FW-11)', async function () {
    var opened = await openAt(viewport, viewport === PHONE);
    var page = opened.page;
    await card(page, 'A long sentence: 27 words.').getByRole('button', { name: 'Try a shorter take' }).click();
    await page.waitForTimeout(300);
    var pop = page.locator('#altPopover');
    assert.equal(await pop.isVisible(), true);
    assert.equal(await page.locator('#altShorterNote').textContent(), 'Shorten the copy. The first stays as it is until you keep one.');
    assert.deepEqual(await pop.locator('.wo-alt-prov').allTextContents(), ['as written · 27 words', 'yours · 27 words · showing']);
    var seen = await page.evaluate(function () {
      var popBox = document.getElementById('altPopover').getBoundingClientRect();
      var copy = document.querySelectorAll('#altOptionsList .wo-alt-option-input')[1];
      var first = document.querySelectorAll('#altOptionsList .wo-alt-option-input')[0];
      return {
        inWindow: popBox.left >= 0 && popBox.top >= 0 && popBox.right <= window.innerWidth && popBox.bottom <= window.innerHeight,
        focused: document.activeElement === copy,
        caret: copy.selectionStart,
        clipped: [first, copy].map(function (t) { return t.scrollHeight > t.clientHeight + 1 || t.scrollWidth > t.clientWidth + 1; }),
        lines: Math.round(copy.clientHeight / parseFloat(getComputedStyle(copy).lineHeight)),
        note: document.getElementById('altShorterNote').getClientRects().length,
        keep: document.getElementById('altSettleBtn').textContent,
        cancel: document.getElementById('altCancelBtn').getClientRects().length
      };
    });
    assert.equal(seen.inWindow, true, 'the list is inside the window');
    assert.equal(seen.focused, true, 'the caret is in the copy');
    assert.equal(seen.caret, HERON.length);
    assert.deepEqual(seen.clipped, [false, false], 'both sentences are shown whole');
    assert.ok(seen.lines >= 2, 'the copy runs to as many lines as it needs: ' + seen.lines);
    assert.equal(seen.note, 1);
    assert.equal(seen.keep, 'Keep the shorter take');
    assert.equal(seen.cancel, 1);

    await page.keyboard.press('ControlOrMeta+A');
    await page.keyboard.type('A heron stands on the lock gate most days.');
    assert.deepEqual(await pop.locator('.wo-alt-prov').allTextContents(), ['as written · 27 words', 'yours · 9 words · showing']);
    assert.ok((await page.locator('#editorContainer .wo-block').nth(3).textContent()).indexOf('A heron stands on the lock gate most days.') !== -1, 'the page shows the copy as it is typed');
    assert.equal(await page.evaluate(function () { return document.activeElement === document.querySelectorAll('#altOptionsList .wo-alt-option-input')[1]; }), true, 'typing keeps the caret in the copy');

    await page.locator('#altCancelBtn').click();
    assert.equal(await pop.isVisible(), false);
    assert.ok((await page.locator('#editorContainer .wo-block').nth(3).textContent()).indexOf(HERON) !== -1, 'Cancel: the sentence as written');
    assert.equal(await page.locator('#editorContainer .wo-alt').count(), 0, 'and no take left');

    await card(page, 'A long sentence: 27 words.').getByRole('button', { name: 'Try a shorter take' }).click();
    await page.keyboard.press('Escape');
    assert.equal(await pop.isVisible(), false);
    assert.equal(await page.locator('#editorContainer .wo-alt').count(), 0, 'Esc on an unchanged copy leaves no take');
    assert.deepEqual(opened.errors, []);
    await opened.context.close();
  });
});
