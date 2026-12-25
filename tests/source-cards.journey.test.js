'use strict';

// Source cards, slice C1 of stream #293 (docs/adr/0069), in real Chromium. At 1440 px with a mouse
// and the keyboard: the panel beside the page, the tabs by the arrows with one Tab stop, a card
// made by hand from the keyboard, Overflow still working in its tab, the dark theme and Midnight
// blue read at 4.5:1 (Midnight's card actions only under the pointer or the keyboard), and print
// leaves the panel out. At 390 px by touch: the panel through the phone's Overflow button, 44 px
// targets, a card by hand, the tab remembered. Rules and wiring: source-cards.e2e.test.js.
var test = require('node:test');
var assert = require('node:assert/strict');
var staticPage = require('./helpers/chromium.js').staticPage;
var LOW_TEXTS = require('./helpers/low-texts.js').LOW_TEXTS;

var app = staticPage();

async function open(viewport, touch) {
  var context = await app.browser.newContext({ viewport: viewport, hasTouch: touch, isMobile: touch });
  var page = await context.newPage();
  var errors = [];
  page.on('pageerror', function (err) { errors.push(err.message); });
  await page.goto(app.baseUrl);
  await page.waitForSelector('html[data-booted="true"] .wo-editable');
  return { context: context, page: page, errors: errors };
}

function activeId(page) {
  return page.evaluate(function () { return document.activeElement.id; });
}

function sideways(page) {
  return page.evaluate(function () { return document.documentElement.scrollWidth - window.innerWidth; });
}

function theme(page, id) {
  return page.evaluate(function (t) {
    document.querySelector('#settingTheme input[value="' + t + '"]').click();
    return document.documentElement.dataset.theme;
  }, id);
}

function actionsOpacity(page) {
  return page.evaluate(function () { return getComputedStyle(document.querySelector('#sourceCardsList .wo-source-card-actions')).opacity; });
}

test('at 1440: the shared panel, the tabs by keyboard, a card by hand, Overflow, the dark themes and print', async function () {
  var s = await open({ width: 1440, height: 900 }, false);
  var page = s.page;
  try {
    await page.click('#sourcesToggleBtn');
    var box = await page.locator('#overflowDrawer').boundingBox();
    assert.equal(Math.round(box.x + box.width), 1440, 'the panel is beside the page, at the right');
    assert.equal(await page.locator('#sourcesPanel').isVisible(), true);

    // The tabs: the arrows move and open, and Tab leaves the tablist in one step.
    await page.focus('#sourcesTab');
    await page.keyboard.press('ArrowLeft');
    assert.equal(await activeId(page), 'overflowTab');
    assert.equal(await page.locator('#overflowInput').isVisible(), true);
    assert.equal(await page.locator('#sourcesPanel').isVisible(), false);
    await page.keyboard.press('ArrowRight');
    assert.equal(await activeId(page), 'sourcesTab');
    await page.keyboard.press('Tab');
    assert.equal(await activeId(page), 'closeOverflowBtn', 'one Tab stop for the two tabs');
    await page.keyboard.press('Tab');
    assert.equal(await activeId(page), 'newSourceCardBtn');

    // A card by hand, from the keyboard: Enter in a field adds it.
    await page.keyboard.press('Enter');
    assert.equal(await activeId(page), 'sourceCardExcerpt');
    await page.keyboard.type('Walking keeps the body busy enough that the mind is left free to wander.');
    await page.fill('#sourceCardTitle', 'Wanderlust');
    await page.fill('#sourceCardAuthor', 'Solnit, Rebecca');
    await page.fill('#sourceCardYear', '2000');
    await page.fill('#sourceCardPage', 'p. 14');
    await page.fill('#sourceCardNote', 'For the opening');
    await page.keyboard.press('Enter');
    assert.equal(await page.locator('#sourceCardsList .wo-source-card').count(), 1);
    assert.equal(await page.locator('.wo-source-card-line').innerText(), 'Solnit, Wanderlust (2000), p. 14');
    assert.equal(await page.locator('#sourcesBadge').innerText(), '1');
    assert.equal(await activeId(page), 'newSourceCardBtn');
    var card = await page.locator('.wo-source-card').boundingBox();
    assert.ok(card.x >= box.x && card.x + card.width <= box.x + box.width, 'the card is inside the panel');
    assert.equal(await sideways(page), 0);

    // Overflow still works, in its tab.
    await page.click('#overflowToggleBtn');
    var before = await page.locator('#overflowList .wo-card').count();
    await page.fill('#overflowInput', 'A line set aside.');
    await page.press('#overflowInput', 'Enter');
    assert.equal(await page.locator('#overflowList .wo-card').count(), before + 1);
    assert.equal(await page.locator('#overflowTabCount').innerText(), String(before + 1));
    await page.click('#sourcesToggleBtn');
    assert.equal(await page.locator('#sourceCardsList .wo-source-card').count(), 1);

    // The dark theme and Midnight blue, with the form open over the list.
    await page.click('#newSourceCardBtn');
    await page.mouse.move(400, 500);
    for (var id of ['dark', 'jason-midnight']) {
      assert.equal(await theme(page, id), id);
      await page.waitForTimeout(350); // the theme's colours fade in
      var low = await page.evaluate(LOW_TEXTS, { root: '#overflowDrawer', onlyIn: null });
      assert.deepEqual(low, [], id + ': every text in the panel reads at 4.5:1');
    }
    await page.click('#sourceCardCancel');
    await page.mouse.move(400, 500);
    assert.equal(await actionsOpacity(page), '0', 'Midnight blue: a card\'s actions wait');
    await page.hover('.wo-source-card');
    assert.equal(await actionsOpacity(page), '1', 'under the pointer');
    assert.deepEqual(await page.evaluate(LOW_TEXTS, { root: '#overflowDrawer', onlyIn: '#sourceCardsList' }), []);
    await page.mouse.move(400, 500);
    await page.focus('.wo-source-card-actions button');
    assert.equal(await actionsOpacity(page), '1', 'and with the keyboard on it');
    var mid = await page.evaluate(function () {
      var card = getComputedStyle(document.querySelector('.wo-source-card'));
      return {
        open: getComputedStyle(document.getElementById('sourcesTab')).boxShadow !== 'none',
        other: getComputedStyle(document.getElementById('overflowTab')).boxShadow !== 'none',
        box: card.borderTopWidth + ' ' + card.boxShadow,
        width: document.getElementById('overflowDrawer').getBoundingClientRect().width
      };
    });
    assert.deepEqual(mid, { open: true, other: false, box: '0px none', width: 280 }, 'Midnight blue: the open tab underlined, cards with no box, the panel 280 px');
    assert.equal(await theme(page, 'dark'), 'dark');
    assert.equal(await actionsOpacity(page), '1', 'other themes always show them');

    await page.emulateMedia({ media: 'print' });
    assert.equal(await page.locator('#overflowDrawer').isVisible(), false, 'print leaves the panel out');
    assert.deepEqual(s.errors, []);
  } finally {
    await s.context.close();
  }
});

test('at 390 by touch: the panel from the phone\'s bar, 44 px targets, a card by hand, the tab remembered', async function () {
  var s = await open({ width: 390, height: 844 }, true);
  var page = s.page;
  try {
    await page.tap('#mobileBarOverflowBtn');
    assert.equal(await page.locator('#overflowInput').isVisible(), true, 'Overflow first, until Sources is used');
    await page.tap('#sourcesTab');
    await page.tap('#newSourceCardBtn');
    await page.fill('#sourceCardExcerpt', 'A city walked through is a city read, one street at a time.');
    await page.fill('#sourceCardTitle', 'Wanderlust');
    await page.fill('#sourceCardAuthor', 'Solnit, Rebecca');
    await page.tap('#sourceCardSave');
    assert.equal(await page.locator('#sourceCardsList .wo-source-card').count(), 1);
    var box = await page.locator('#overflowDrawer').boundingBox();
    assert.deepEqual([box.x, box.width], [0, 390], 'the panel fills the phone\'s width');
    assert.equal(await sideways(page), 0);

    var small = await page.evaluate(function () {
      var nodes = document.querySelectorAll('.wo-panel-tab, #newSourceCardBtn, #closeOverflowBtn, .wo-source-card-actions button');
      return Array.prototype.filter.call(nodes, function (n) {
        var r = n.getBoundingClientRect();
        return r.width < 44 || r.height < 44;
      }).map(function (n) { return n.id || n.textContent; });
    });
    assert.deepEqual(small, [], 'every target is 44 px or more');

    await page.locator('.wo-source-card-actions button', { hasText: 'Note' }).tap();
    assert.equal(await activeId(page), 'sourceCardNote');
    var fields = await page.evaluate(function () {
      return Array.prototype.map.call(document.querySelectorAll('#sourceCardForm :is(input, select, textarea)'), function (n) { return parseFloat(getComputedStyle(n).fontSize); });
    });
    assert.ok(Math.min.apply(null, fields) >= 16, 'no field zooms the page');
    await page.fill('#sourceCardNote', 'For the ending');
    await page.tap('#sourceCardSave');
    assert.equal(await page.locator('.wo-source-card-note').innerText(), 'Note For the ending');

    await page.tap('#closeOverflowBtn');
    assert.equal(await page.locator('#overflowDrawer').isVisible(), false);
    await page.tap('#mobileBarOverflowBtn');
    assert.equal(await page.locator('#sourcesPanel').isVisible(), true, 'the tab last used');
    assert.deepEqual(s.errors, []);
  } finally {
    await s.context.close();
  }
});

test('the bar keeps the title\'s room: no Sources button at 700 px, nor in Midnight blue under 1400 px; the tab is in Overflow\'s panel', async function () {
  var s = await open({ width: 700, height: 900 }, false);
  var page = s.page;
  try {
    assert.equal(await page.locator('#sourcesToggleBtn').isVisible(), false);
    assert.equal(await page.locator('#overflowToggleBtn').isVisible(), true);
    await page.click('#overflowToggleBtn');
    await page.click('#sourcesTab');
    assert.equal(await page.locator('#newSourceCardBtn').isVisible(), true);
    await page.setViewportSize({ width: 760, height: 900 });
    assert.equal(await page.locator('#sourcesToggleBtn').isVisible(), true, 'from 741 px it is in the bar');
    assert.equal(await page.locator('#sourcesToggleBtn').getAttribute('aria-pressed'), 'true');
    assert.equal(await sideways(page), 0);

    // Where the bar changes (1100 and 1280 px) the title keeps 35 px or more over its least room (130 px),
    // for a machine whose fonts are wider: Midnight blue, the widest face, has no Sources button until 1400 px.
    var titleWidth = function () { return page.evaluate(function () { return document.getElementById('docTitleInput').getBoundingClientRect().width; }); };
    await page.evaluate(function () { window.WriteOnApp.setViewMode('review', true); });
    for (var id of ['light', 'jason-midnight']) {
      assert.equal(await theme(page, id), id);
      for (var width of [741, 1100, 1280, 1399, 1400]) {
        await page.setViewportSize({ width: width, height: 900 });
        var inBar = await page.locator('#sourcesToggleBtn').isVisible();
        assert.equal(inBar, id === 'light' || width === 1400, id + ' at ' + width + ': Sources in the bar');
        var room = await titleWidth();
        assert.ok(room >= 165, id + ' at ' + width + ': the title keeps room with a margin (' + room + ' px)');
      }
    }
    assert.deepEqual(s.errors, []);
  } finally {
    await s.context.close();
  }
});
