'use strict';

// P6 of stream #259 (the owner's decisions of 24 December 2026): touch and small screens, in real
// Chromium. Each finding is in docs/reviews/2026-12-23-full-review.md.
//   ED-10 B: on a phone the rows the review lists (the Lab's and Overflow's card actions, the
//            Library's three lists, the takes' Word / Sentence / Paragraph, a paragraph's handle)
//            are 44 px tall, and in each place nothing a finger presses is under 24 px either way.
//   ED-11 A: from 641 to 1099 px the bar holds the Lab and Overflow with their counts; Focus mode,
//            Settings and File are in More.
//   ED-12 A: on a phone Settings is a list of its sections first; a tap opens one, Back returns.
// ED-17 B (More with a mouse on a touch device) is in tests/more-sheet.journey.test.js.
var test = require('node:test');
var assert = require('node:assert/strict');
var staticPage = require('./helpers/chromium.js').staticPage;

var app = staticPage();

var PHONE = { width: 390, height: 844 };
var SEED = '# Roads and the council\n\n' +
  'The {first || >opening || plainest} line of the piece, which is very really quite long and in order to be found by the Lab ' +
  'it is basically made up of a great many words that go on and on without any end in sight at all.\n\n' +
  'A second paragraph that was written by the council.\n\n## A heading\n\n- one\n- two\n';

/** The app in `theme` at `viewport`, by touch or with a mouse, on a draft with takes, tags, findings and two Overflow cards. */
async function open(theme, viewport, touch) {
  var context = await app.browser.newContext({ viewport: viewport, hasTouch: touch, isMobile: touch });
  await context.addInitScript(function (t) {
    if (!localStorage.getItem('writeon_settings_v1')) localStorage.setItem('writeon_settings_v1', JSON.stringify({ theme: t, viewMode: 'review' }));
  }, theme);
  var page = await context.newPage();
  var errors = [];
  page.on('pageerror', function (err) { errors.push(err.message); });
  await page.goto(app.baseUrl);
  await page.waitForSelector('.wo-editable');
  await page.evaluate(function (md) {
    var App = window.WriteOnApp;
    var d = window.WriteOnCore.parseWorkingMarkdown(md, { title: 'Roads and the council' });
    d.meta.tags = ['council', 'roads'];
    d.overflow = [{ id: 'c1', text: 'A card set aside.' }, { id: 'c2', text: 'Another card.' }];
    var last = d.blocks.filter(function (b) { return b.type === 'p'; })[1];
    last.variants = [last.variants[0], 'A second take on it.'];
    last.activeVariant = 0;
    App.getState().docs.unshift(d);
    App.switchDraft(d.id);
    App.setViewMode('review');
  }, SEED);
  return { context: context, page: page, errors: errors };
}

/** Press a control by its id, by touch or with the mouse, wherever the layout has put it. */
function press(page, touch, selector) {
  return touch ? page.tap(selector) : page.click(selector);
}

/**
 * In the page: every control a finger could press that is shown and not behind a dialog, whose
 * target is under 24 px wide or tall, as "name WxH". A target is the control's own box, or the
 * invisible hit area it carries as ::after (the app's "draw small, hit big", DR9), and a checkbox's
 * or radio's is its label's too. A link in a sentence is left out (WCAG 2.2 2.5.8, inline).
 */
var SMALL_TARGETS = function () {
  var SEL = 'button, a[href], input:not([type="hidden"]), select, textarea, summary, [role="button"], [role="tab"], [role="radio"], [role="checkbox"], [role="switch"], [role="menuitem"], [role="menuitemradio"], [role="option"]';
  function hitArea(n) {
    var s = getComputedStyle(n, '::after');
    if (s.content === 'none' || s.position !== 'absolute') return { w: 0, h: 0 };
    return { w: parseFloat(s.width) || 0, h: parseFloat(s.height) || 0 };
  }
  function target(n) {
    var r = n.getBoundingClientRect();
    var a = hitArea(n);
    var w = Math.max(r.width, a.w);
    var h = Math.max(r.height, a.h);
    if (n.matches('input[type="checkbox"], input[type="radio"]')) {
      var label = n.closest('label') || (n.id && document.querySelector('label[for="' + n.id + '"]'));
      if (label) {
        var l = label.getBoundingClientRect();
        w = Math.max(w, l.width);
        h = Math.max(h, l.height);
      }
    }
    return { w: w, h: h, r: r };
  }
  function shown(n, s, r) {
    if (!n.getClientRects().length || r.width === 0 || r.height === 0) return false;
    if (s.visibility === 'hidden' || s.pointerEvents === 'none' || s.opacity === '0' || n.disabled) return false;
    if (n.closest('[inert]')) return false;
    return r.right > 0 && r.bottom > 0 && r.left < innerWidth && r.top < innerHeight;
  }
  var out = [];
  Array.prototype.forEach.call(document.querySelectorAll(SEL), function (n) {
    var s = getComputedStyle(n);
    var t = target(n);
    if (!shown(n, s, t.r)) return;
    if (n.matches('a') && s.display === 'inline') return;
    if (t.w < 24 || t.h < 24) {
      var name = n.id ? '#' + n.id : n.tagName.toLowerCase() + '.' + String(n.className).split(' ').join('.');
      out.push(name + ' "' + (n.getAttribute('aria-label') || n.textContent.trim()).slice(0, 24) + '" ' + Math.round(t.w) + 'x' + Math.round(t.h));
    }
  });
  return out;
};

/** The drawn height of each shown control matching `selector`, as { name, height, width }. */
function drawn(page, selector) {
  return page.evaluate(function (sel) {
    return Array.prototype.filter.call(document.querySelectorAll(sel), function (n) { return n.getClientRects().length > 0; }).map(function (n) {
      var r = n.getBoundingClientRect();
      return { name: (n.getAttribute('aria-label') || n.textContent.trim()).slice(0, 30), height: r.height, width: r.width };
    });
  }, selector);
}

async function settle(page) {
  await page.waitForTimeout(150);
}

/** Every place a phone has, each opened in turn; `look(name)` is called with the place on screen. */
async function visitPlaces(page, look) {
  async function esc() { await page.keyboard.press('Escape'); await settle(page); }
  await look('the page');

  await page.tap('#draftsMenuBtn');
  await page.waitForSelector('#draftsSidebar:not(.wo-hidden) .wo-drafts-list-tab');
  await look('the Library');
  await page.tap('#closeDraftsBtn');

  await page.tap('#mobileBarLabBtn');
  await page.waitForSelector('#labDrawer:not(.wo-hidden)');
  await settle(page);
  await look('the Lab');
  await page.tap('#mobileBarLabBtn');

  await page.tap('#mobileBarOverflowBtn');
  await page.waitForSelector('#overflowDrawer:not(.wo-hidden) .wo-card');
  await look('Overflow');
  await page.tap('#mobileBarOverflowBtn');

  await page.tap('.wo-alt');
  await page.waitForSelector('#altPopover:not(.wo-hidden) .wo-alt-option-row');
  await look('the takes');
  await esc();

  await page.tap('.wo-gutter-btn:not(.has-badge)');
  await page.waitForSelector('#blockMenu:not(.wo-hidden)');
  await look('a paragraph\'s menu');
  await esc();

  await page.tap('#mobileMoreBtn');
  await page.waitForSelector('#mobileActions:not(.wo-hidden)');
  await look('More');
  await page.tap('#mobileFileBtn');
  await page.waitForSelector('#fileMenu:not(.wo-hidden)');
  await look('the File menu');
  await esc();

  await page.tap('#mobileMoreBtn');
  await page.tap('#mobileStatsBtn');
  await page.waitForSelector('#statsPopover:not(.wo-hidden)');
  await look('words and target');
  await esc();

  await page.tap('#mobileMoreBtn');
  await page.tap('#mobileSettingsBtn');
  await page.waitForSelector('#settingsModal:not(.wo-hidden)');
  await look('Settings, its list');
  var sections = await page.evaluate(function () {
    return Array.prototype.map.call(document.querySelectorAll('#settingsSections [role="tab"]:not(.wo-hidden)'), function (t) { return t.id; });
  });
  for (var i = 0; i < sections.length; i += 1) {
    await page.tap('#' + sections[i]);
    await settle(page);
    await look('Settings, ' + sections[i].replace('settingsTab-', ''));
    await page.tap('#settingsBackBtn');
  }
  await page.tap('#closeSettingsBtn');

  await page.tap('#mobileMoreBtn');
  await page.tap('#mobilePublishBtn'); // a phone's Publish is in More (slice phone-bar)
  await page.waitForSelector('#publishModal:not(.wo-hidden)');
  var tabs = await page.evaluate(function () {
    return Array.prototype.filter.call(document.querySelectorAll('#publishModal .wo-pub-tabs button'), function (t) { return t.getClientRects().length > 0; }).map(function (t) { return t.id; });
  });
  if (tabs.length < 2) throw new Error('Publish shows its destinations as tabs: ' + tabs.join(' '));
  for (var k = 0; k < tabs.length; k += 1) {
    await page.tap('#' + tabs[k]);
    await settle(page);
    await look('Publish, ' + tabs[k]);
  }
  await esc();

  await page.keyboard.press('Control+k');
  await page.waitForSelector('#paletteModal:not(.wo-hidden), .wo-palette-backdrop:not(.wo-hidden)');
  await look('the palette');
  await esc();

  await page.keyboard.press('Control+f');
  await settle(page);
  await look('Find');
  await esc();
}

['light', 'jason-midnight'].forEach(function (theme) {
  test('ED-10: at 390 px by touch in ' + theme + ', no control is under 24 px in any place', async function () {
    var s = await open(theme, PHONE, true);
    try {
      var small = [];
      var places = [];
      await visitPlaces(s.page, async function (name) {
        places.push(name);
        (await s.page.evaluate(SMALL_TARGETS)).forEach(function (t) { small.push(name + ': ' + t); });
      });
      assert.ok(places.length >= 22, 'every place was visited (' + places.length + '): ' + places.join(', '));
      assert.deepEqual(small, [], 'targets under 24 px');
      assert.deepEqual(s.errors, []);
    } finally {
      await s.context.close();
    }
  });
});

test('ED-10: at 390 px by touch the rows the review lists are 44 px tall, in the type they had', async function () {
  var s = await open('light', PHONE, true);
  try {
    var page = s.page;
    function tall(found, where, least) {
      assert.ok(found.length >= least, where + ': ' + found.length + ' shown');
      found.forEach(function (f) { assert.ok(f.height >= 44, where + ', "' + f.name + '" is ' + f.height + ' px tall'); });
    }
    tall(await drawn(page, '.wo-gutter-btn'), 'a paragraph\'s handle', 3);
    (await drawn(page, '.wo-gutter-btn')).forEach(function (f) { assert.ok(f.width >= 24, 'a handle is ' + f.width + ' px wide'); });

    await page.tap('#draftsMenuBtn');
    await page.waitForSelector('#draftsSidebar:not(.wo-hidden) .wo-drafts-list-tab');
    // The Library's three lists were among these until 26 December 2026, when the owner chose more
    // drafts in view (slice L1): drawn about 36 px tall, over a 44 px target.
    var lists = await drawn(page, '.wo-drafts-list-tab');
    assert.equal(lists.length, 3, 'the Library\'s lists');
    lists.forEach(function (f) { assert.ok(f.height <= 38, 'the Library\'s lists, "' + f.name + '" is drawn ' + f.height + ' px tall'); });
    var listTargets = await page.$$eval('.wo-drafts-list-tab', function (tabs) { return tabs.map(function (t) { return getComputedStyle(t, '::after').height; }); });
    assert.deepEqual(listTargets, ['44px', '44px', '44px'], 'each a 44 px target');
    await page.tap('#closeDraftsBtn');

    await page.tap('#mobileBarLabBtn');
    await page.waitForSelector('#labDrawer:not(.wo-hidden) .wo-btn-quiet');
    var lab = await drawn(page, '#labDrawer .wo-btn-quiet');
    tall(lab, 'the Lab\'s actions', 3);
    assert.ok(lab.some(function (f) { return f.name === 'Ignore'; }), 'Ignore among them');
    var labType = await page.evaluate(function () { return getComputedStyle(document.querySelector('#labDrawer .wo-btn-quiet')).fontSize; });
    await page.tap('#mobileBarLabBtn');

    await page.tap('#mobileBarOverflowBtn');
    await page.waitForSelector('#overflowDrawer:not(.wo-hidden) .wo-card');
    var cards = await drawn(page, '#overflowDrawer .wo-card .wo-btn');
    tall(cards, 'Overflow\'s card actions', 8);
    var rowTops = await page.evaluate(function () {
      return Array.prototype.map.call(document.querySelector('#overflowDrawer .wo-card').querySelectorAll('.wo-btn'), function (b) { return Math.round(b.getBoundingClientRect().top); });
    });
    assert.equal(rowTops.filter(function (t) { return t !== rowTops[0]; }).length, 0, 'Use, Edit, Copy and Delete stay one row');
    await page.tap('#mobileBarOverflowBtn');

    await page.tap('.wo-alt');
    await page.waitForSelector('#altPopover:not(.wo-hidden) .wo-alt-option-row');
    tall(await drawn(page, '#altPopover .wo-alt-scope-tabs .wo-alt-tab'), 'the takes\' Word, Sentence, Paragraph', 3);
    var pop = await page.evaluate(function () { var r = document.getElementById('altPopover').getBoundingClientRect(); return { left: r.left, right: r.right, bottom: r.bottom, vw: innerWidth, vh: innerHeight }; });
    assert.ok(pop.left >= 0 && pop.right <= pop.vw && pop.bottom <= pop.vh, 'the takes still fit the screen: ' + JSON.stringify(pop));

    // Padding, not bigger type: a quiet action is still in the card's small size.
    assert.ok(parseFloat(labType) <= 13, 'the Lab\'s actions keep their small type (' + labType + ')');
    assert.deepEqual(s.errors, []);
  } finally {
    await s.context.close();
  }
});

// ED-11 ---------------------------------------------------------------------------------------

/** The top bar: each shown control's box, and whether any two overlap or leave the bar. */
function barLook(page) {
  return page.evaluate(function () {
    var bar = document.querySelector('.wo-topbar');
    var box = bar.getBoundingClientRect();
    var shown = Array.prototype.filter.call(bar.querySelectorAll('button, input, [role="radio"]'), function (n) {
      return n.getClientRects().length > 0 && getComputedStyle(n).visibility !== 'hidden' && !n.closest('.wo-menu, .wo-popover');
    }).map(function (n) {
      var r = n.getBoundingClientRect();
      return { id: n.id || n.className, left: r.left, right: r.right, top: r.top, bottom: r.bottom, width: r.width };
    });
    var overlaps = [];
    shown.forEach(function (a, i) {
      shown.slice(i + 1).forEach(function (b) {
        if (a.left < b.right - 0.5 && b.left < a.right - 0.5 && a.top < b.bottom - 0.5 && b.top < a.bottom - 0.5) overlaps.push(a.id + ' over ' + b.id);
      });
    });
    return {
      ids: shown.map(function (c) { return c.id; }),
      outside: shown.filter(function (c) { return c.left < box.left - 0.5 || c.right > innerWidth + 0.5; }).map(function (c) { return c.id; }),
      overlaps: overlaps,
      title: (shown.filter(function (c) { return c.id === 'docTitleInput'; })[0] || { width: 0 }).width,
      lab: document.getElementById('labToggleBtn').textContent.replace(/\s+/g, ' ').trim(),
      overflow: document.getElementById('overflowToggleBtn').textContent.replace(/\s+/g, ' ').trim(),
      scrolls: document.documentElement.scrollWidth > innerWidth
    };
  });
}

var TABLET_CASES = [
  { width: 641, height: 900, touch: true, theme: 'light' },
  { width: 768, height: 1024, touch: true, theme: 'light' },
  { width: 768, height: 1024, touch: true, theme: 'jason-midnight' },
  { width: 820, height: 1180, touch: false, theme: 'light' },
  { width: 1099, height: 800, touch: true, theme: 'gwilym-dark' }
];

TABLET_CASES.forEach(function (c) {
  var where = 'at ' + c.width + ' px ' + (c.touch ? 'by touch' : 'with a mouse') + ' in ' + c.theme;
  test('ED-11: ' + where + ' the bar holds the Lab and Overflow with their counts; Focus mode, Settings and File are in More', async function () {
    var s = await open(c.theme, { width: c.width, height: c.height }, c.touch);
    try {
      var page = s.page;
      var look = await barLook(page);
      ['labToggleBtn', 'overflowToggleBtn', 'mobileMoreBtn', 'draftsMenuBtn', 'docTitleInput'].forEach(function (id) {
        assert.ok(look.ids.indexOf(id) >= 0, id + ' is in the bar: ' + look.ids.join(' '));
      });
      ['chromeToggleBtn', 'settingsBtn', 'fileMenuBtn', 'sourceToggleBtn', 'toolsMenuBtn', 'publishModalBtn'].forEach(function (id) {
        assert.equal(look.ids.indexOf(id), -1, id + ' has left the bar');
      });
      assert.match(look.lab, /^Lab \d+$/, 'the Lab with its count: ' + look.lab);
      assert.equal(look.overflow, 'Overflow 2', 'Overflow with its count');
      assert.deepEqual(look.outside, [], 'nothing off the bar');
      assert.deepEqual(look.overlaps, [], 'nothing over anything else');
      assert.equal(look.scrolls, false, 'the page doesn\'t scroll sideways');
      assert.ok(look.title >= 120, 'the title keeps room (' + look.title + ' px)');

      // The bar's own buttons open their places.
      await press(page, c.touch, '#overflowToggleBtn');
      await page.waitForSelector('#overflowDrawer:not(.wo-hidden)');
      await press(page, c.touch, '#overflowToggleBtn');

      // More: no Lab or Overflow of its own; Focus mode, Settings and File instead.
      await press(page, c.touch, '#mobileMoreBtn');
      await page.waitForSelector('#mobileActions:not(.wo-hidden)');
      var entries = await page.evaluate(function () {
        return Array.prototype.filter.call(document.querySelectorAll('#mobileActions button'), function (b) { return b.getClientRects().length > 0; }).map(function (b) { return b.id || b.textContent.trim(); });
      });
      ['mobileFocusBtn', 'mobileSettingsBtn', 'mobileFileBtn', 'mobileSourceBtn', 'mobilePublishBtn'].forEach(function (id) {
        assert.ok(entries.indexOf(id) >= 0, id + ' is in More: ' + entries.join(' '));
      });
      ['mobileLabBtn', 'mobileOverflowBtn'].forEach(function (id) {
        assert.equal(entries.indexOf(id), -1, id + ' is not in More as well as the bar');
      });

      await press(page, c.touch, '#mobileFileBtn');
      await page.waitForSelector('#fileMenu:not(.wo-hidden)');
      var menu = await page.evaluate(function () {
        var r = document.getElementById('fileMenu').getBoundingClientRect();
        var more = document.getElementById('mobileMoreBtn').getBoundingClientRect();
        var first = document.getElementById('menuOpenMd').getBoundingClientRect();
        var hit = document.elementFromPoint(first.left + 20, first.top + first.height / 2);
        return { left: r.left, right: r.right, top: r.top, vw: innerWidth, moreBottom: more.bottom, onTop: Boolean(hit && hit.closest('#fileMenu')) };
      });
      assert.ok(menu.left >= 0 && menu.right <= menu.vw, 'the File menu is on the screen: ' + JSON.stringify(menu));
      assert.ok(menu.top >= menu.moreBottom - 1, 'under the bar');
      assert.equal(menu.onTop, true, 'and can be pressed');
      await page.keyboard.press('Escape');

      await press(page, c.touch, '#mobileMoreBtn');
      await press(page, c.touch, '#mobileSettingsBtn');
      await page.waitForSelector('#settingsModal:not(.wo-hidden)');
      assert.equal(await page.getAttribute('#settingsModal', 'data-face'), 'section', 'Settings shows a section beside its list here');
      assert.equal(await page.isVisible('#settingsTab-writing'), true);
      assert.equal(await page.isVisible('#settingsPanel-appearance'), true);
      await press(page, c.touch, '#closeSettingsBtn');
      assert.equal(await page.evaluate(function () { return document.activeElement.id; }), 'mobileMoreBtn', 'closing Settings returns to More');

      await press(page, c.touch, '#mobileMoreBtn');
      await press(page, c.touch, '#mobileFocusBtn');
      assert.equal(await page.getAttribute('html', 'data-chrome'), 'minimal', 'Focus mode from More');
      await page.keyboard.press('Escape');
      assert.notEqual(await page.getAttribute('html', 'data-chrome'), 'minimal', 'Esc leaves it');
      assert.deepEqual(s.errors, []);
    } finally {
      await s.context.close();
    }
  });
});

test('ED-11: at 1100 px the bar is as it was (File, Settings and Focus mode in it), and a phone\'s More has Focus mode too', async function () {
  var wide = await open('light', { width: 1100, height: 800 }, false);
  try {
    var look = await barLook(wide.page);
    ['labToggleBtn', 'overflowToggleBtn', 'sourceToggleBtn', 'chromeToggleBtn', 'settingsBtn', 'fileMenuBtn', 'toolsMenuBtn'].forEach(function (id) {
      assert.ok(look.ids.indexOf(id) >= 0, id + ' is in the bar at 1100 px');
    });
  } finally {
    await wide.context.close();
  }
  var phone = await open('light', PHONE, true);
  try {
    await phone.page.tap('#mobileMoreBtn');
    await phone.page.tap('#mobileFocusBtn');
    assert.equal(await phone.page.getAttribute('html', 'data-chrome'), 'minimal');
    assert.deepEqual(phone.errors, []);
  } finally {
    await phone.context.close();
  }
});

// ED-12 ---------------------------------------------------------------------------------------

/** Settings as a phone shows it: which of the list, the section and Back are on screen, and the rows. */
function settingsLook(page) {
  return page.evaluate(function () {
    function seen(n) { return Boolean(n) && n.getClientRects().length > 0; }
    var modal = document.querySelector('#settingsModal .wo-modal').getBoundingClientRect();
    var rows = Array.prototype.filter.call(document.querySelectorAll('#settingsSections [role="tab"]'), seen).map(function (t) {
      var r = t.getBoundingClientRect();
      return { text: t.textContent.trim(), top: r.top, bottom: r.bottom, left: r.left, right: r.right, height: r.height };
    });
    var panel = Array.prototype.filter.call(document.querySelectorAll('#settingsModal [role="tabpanel"]'), seen)[0];
    return {
      face: document.getElementById('settingsModal').getAttribute('data-face'),
      rows: rows,
      panel: panel ? panel.id : '',
      back: seen(document.getElementById('settingsBackBtn')),
      name: seen(document.getElementById('settingsSectionName')) ? document.getElementById('settingsSectionName').textContent : '',
      modal: { top: modal.top, bottom: modal.bottom, left: modal.left, right: modal.right },
      vw: innerWidth,
      vh: innerHeight,
      focus: document.activeElement.id,
      pageScrolls: document.documentElement.scrollWidth > innerWidth
    };
  });
}

['light', 'jason-midnight'].forEach(function (theme) {
  test('ED-12: at 390 px in ' + theme + ' Settings is a list of all its sections; a tap opens one, Back returns', async function () {
    var s = await open(theme, PHONE, true);
    try {
      var page = s.page;
      await page.tap('#mobileMoreBtn');
      await page.tap('#mobileSettingsBtn');
      await page.waitForSelector('#settingsModal:not(.wo-hidden)');
      var list = await settingsLook(page);
      assert.equal(list.face, 'list');
      assert.deepEqual(list.rows.map(function (r) { return r.text; }),
        ['Appearance', 'Writing', 'Goals & habits', 'Checks', 'Suggestions & AI', 'Publishing', 'Shortcuts', 'Library & backup'], 'all eight, in order');
      list.rows.forEach(function (r, i) {
        assert.ok(r.height >= 44, r.text + ' is a ' + r.height + ' px row');
        assert.ok(r.left >= list.modal.left && r.right <= list.modal.right + 0.5, r.text + ' is whole, not cut off');
        assert.ok(r.bottom <= list.modal.bottom + 0.5 && r.bottom <= list.vh, r.text + ' is in sight without scrolling');
        if (i) assert.ok(r.top >= list.rows[i - 1].bottom - 0.5, r.text + ' is under the row before it');
      });
      assert.equal(list.panel, '', 'no section under the list');
      assert.equal(list.back, false, 'no Back on the list');
      assert.equal(list.pageScrolls, false);

      await page.tap('#settingsTab-ai');
      var section = await settingsLook(page);
      assert.equal(section.face, 'section');
      assert.equal(section.panel, 'settingsPanel-ai', 'the section it tapped');
      assert.equal(section.rows.length, 0, 'the list has given way to it');
      assert.equal(section.back, true, 'Back is shown');
      assert.equal(section.name, 'Suggestions & AI', 'with the section\'s name');
      assert.equal(section.focus, 'settingsBackBtn');
      var backBox = await page.locator('#settingsBackBtn').boundingBox();
      assert.ok(backBox.height >= 44 && backBox.width >= 44, 'Back is a 44 px target: ' + JSON.stringify(backBox));

      await page.tap('#settingsBackBtn');
      var again = await settingsLook(page);
      assert.equal(again.face, 'list');
      assert.equal(again.rows.length, 8);
      assert.equal(again.focus, 'settingsTab-ai', 'the focus is on the row it came from');

      // A setting changed in a section is kept as before, and the dialog closes from either face.
      await page.tap('#settingsTab-appearance');
      await page.tap('label[for="settingHighContrast"]');
      assert.equal(await page.getAttribute('html', 'data-high-contrast'), 'on');
      await page.tap('#saveSettingsBtn');
      assert.equal(await page.isVisible('#settingsModal'), false);
      assert.deepEqual(s.errors, []);
    } finally {
      await s.context.close();
    }
  });
});

test('ED-12: turned from a phone\'s width to a tablet\'s with the list showing, Settings shows the section beside it', async function () {
  var s = await open('light', PHONE, true);
  try {
    var page = s.page;
    await page.tap('#mobileMoreBtn');
    await page.tap('#mobileSettingsBtn');
    await page.waitForSelector('#settingsModal:not(.wo-hidden)');
    await page.setViewportSize({ width: 844, height: 390 });
    var look = await settingsLook(page);
    assert.equal(look.rows.length, 8, 'the list');
    assert.equal(look.panel, 'settingsPanel-appearance', 'and the section beside it');
    assert.equal(look.back, false, 'no Back');
    assert.deepEqual(s.errors, []);
  } finally {
    await s.context.close();
  }
});
