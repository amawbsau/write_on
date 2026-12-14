'use strict';

// The Drafts list (design review DR2, issue #21; findings 3, 8 and 9), in real Chromium at 1366,
// 1180 (touch), 820 (touch) and 390 (touch), in light and Midnight blue: every title under 40
// characters shows whole, on a line of its own, with every row action still beside it and each a
// 44 px target by touch; the tag chips keep to one row that scrolls sideways; Drafts, Finished and
// Recently deleted are one switch under the search; a chip tap filters and never deletes; a row's
// actions are reached by Tab and pressed with Enter. DR2b: with a fine pointer a row's actions show
// on hover and focus (always on the open draft's row); by touch a 44 px `…` opens them as a menu; a
// long-press on a chip opens Delete tag. The rules are checked in jsdom
// (tests/drafts-list.e2e.test.js).
var test = require('node:test');
var assert = require('node:assert/strict');
var fs = require('node:fs');
var http = require('node:http');
var path = require('node:path');
var chromium = require('playwright').chromium;
var withoutTour = require('./helpers/no-tour.js').withoutTour;

var HTML = path.resolve(__dirname, '..', 'write_on.html');
var THEMES = ['light', 'jason-midnight'];
var SIZES = [
  { width: 1366, height: 900, touch: false },
  { width: 1180, height: 820, touch: true },
  { width: 820, height: 1180, touch: true },
  { width: 390, height: 844, touch: true }
];
var TITLES = ['On writing the long middle', 'Quiet harbour mornings', 'Letters to a young poet, again', 'Sunday bread'];
var TAGS = ['essay', 'harbour', 'letters', 'bread', 'poetry', 'notes', 'drafts', 'morning'];

var server;
var browser;
var baseUrl;

test.before(async function () {
  server = http.createServer(function (req, res) {
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
    res.end(fs.readFileSync(HTML));
  });
  await new Promise(function (resolve) { server.listen(0, '127.0.0.1', resolve); });
  baseUrl = 'http://127.0.0.1:' + server.address().port + '/';
  browser = withoutTour(await chromium.launch({ executablePath: process.env.WRITE_ON_CHROMIUM || undefined }));
});

test.after(async function () {
  if (browser) await browser.close();
  if (server) server.close();
});

/** The app in theme at size, with four drafts (the last one finished), a folder and eight tags; Drafts open. */
async function openIn(theme, size) {
  var context = await browser.newContext({
    viewport: { width: size.width, height: size.height },
    hasTouch: size.touch,
    isMobile: size.touch
  });
  var page = await context.newPage();
  var errors = [];
  page.on('pageerror', function (err) { errors.push(err.message); });
  await page.addInitScript(function (t) {
    if (!localStorage.getItem('writeon_settings_v1')) localStorage.setItem('writeon_settings_v1', JSON.stringify({ theme: t }));
  }, theme);
  await page.goto(baseUrl);
  await page.waitForSelector('.wo-editable');
  await page.evaluate(function (seed) {
    var App = window.WriteOnApp;
    var state = App.getState();
    var first = null;
    seed.titles.forEach(function (title, i) {
      var d = window.WriteOnCore.parseWorkingMarkdown('# ' + title + '\n\nThe {first || >opening} line of ' + title + '.\n', { title: title });
      d.meta.tags = seed.tags.slice(i * 2, i * 2 + 2);
      if (i === 1) d.meta.folder = 'Essays';
      if (i === seed.titles.length - 1) d.meta.finished = true;
      state.docs.unshift(d);
      if (!first) first = d;
    });
    state.settings.draftFolders = ['Essays'];
    App.switchDraft(first.id);
  }, { titles: TITLES, tags: TAGS });
  await page.evaluate(function () { document.getElementById('draftsMenuBtn').click(); });
  return { context: context, page: page, errors: errors };
}

/** Where the sidebar's parts are, and how each row's title and actions sit. */
function measure(page) {
  return page.evaluate(function () {
    function box(n) { var r = n.getBoundingClientRect(); return { left: r.left, right: r.right, top: r.top, bottom: r.bottom, width: r.width, height: r.height }; }
    var bar = document.getElementById('draftsSidebar');
    var rows = Array.prototype.map.call(document.querySelectorAll('#draftsList .wo-draft-row'), function (row) {
      var title = row.querySelector('.wo-draft-select-title');
      var wrap = row.querySelector('.wo-draft-acts');
      var acts = Array.prototype.slice.call(wrap ? wrap.children : row.querySelectorAll(':scope > button:not(.wo-draft-select)'));
      var more = row.querySelector('.wo-draft-more');
      if (more) acts.push(more);
      return {
        title: title.textContent,
        current: row.classList.contains('is-current'),
        titleBox: box(title),
        rowBox: box(row),
        fits: title.scrollWidth <= title.clientWidth && title.scrollHeight <= title.clientHeight + 1,
        actsShown: wrap ? Number(getComputedStyle(wrap).opacity) : 1,
        acts: acts.map(function (a) { return { label: a.getAttribute('aria-label'), box: box(a), shown: a.getClientRects().length > 0 }; })
      };
    });
    var shelves = document.getElementById('draftsShelves');
    var chips = document.getElementById('draftTagChips');
    return {
      bar: box(bar),
      rows: rows,
      search: box(document.getElementById('draftsSearchInput')),
      list: box(document.getElementById('draftsList')),
      backup: box(document.getElementById('backupDraftsBtn')),
      shelves: box(shelves),
      shelfButtons: Array.prototype.map.call(shelves.querySelectorAll('button'), function (b) {
        return { box: box(b), fits: b.scrollWidth <= b.clientWidth, hit: parseFloat(getComputedStyle(b, '::after').height) || 0 };
      }),
      chips: Array.prototype.map.call(chips.querySelectorAll('.wo-tag-chip'), box),
      chipsBox: box(chips),
      chipsScroll: getComputedStyle(chips).overflowX
    };
  });
}

/** Opens a row's `…` by tap and reads its menu: each item's label and box. */
async function openRowMenu(page, title) {
  await page.tap('[aria-label="Actions for ' + title + '"]');
  return page.evaluate(function () {
    var items = Array.prototype.map.call(document.querySelectorAll('.wo-popup-menu .wo-menu-item'), function (b) {
      var r = b.getBoundingClientRect();
      return { label: b.textContent, height: r.height, left: r.left, right: r.right, bottom: r.bottom };
    });
    return { labels: items.map(function (i) { return i.label; }), items: items };
  });
}

function checkRows(m, where, touch) {
  assert.ok(m.rows.length >= 1, where + ': rows shown');
  m.rows.forEach(function (r) {
    var at = where + ', "' + r.title + '"';
    assert.ok(r.fits, at + ': the whole title shows');
    var more = r.acts.filter(function (a) { return a.shown && /^Actions for/.test(a.label); })[0];
    if (touch && more) {
      // DR9: by touch the row's `…` sits at the end of the title's line; the title has the rest of it.
      assert.ok(r.titleBox.width >= r.rowBox.width - 40 - more.box.width, at + ': the title has its line\'s width up to `…` (' + Math.round(r.titleBox.width) + ' of ' + Math.round(r.rowBox.width) + ')');
      assert.ok(more.box.top <= r.titleBox.top + 4 && more.box.left >= r.titleBox.right - 0.5, at + ': `…` on the title\'s line, after it');
    } else {
      assert.ok(r.titleBox.width >= r.rowBox.width - 40, at + ': the title has the row\'s width (' + Math.round(r.titleBox.width) + ' of ' + Math.round(r.rowBox.width) + ')');
    }
    r.acts.filter(function (a) { return a.shown; }).forEach(function (a) {
      assert.ok(a.box.right <= m.bar.right + 0.5 && a.box.left >= m.bar.left - 0.5, at + ': ' + a.label + ' inside the sidebar');
      if (touch) assert.ok(a.box.width >= 44 && a.box.height >= 44, at + ': ' + a.label + ' a 44 px target (' + a.box.width + ' × ' + a.box.height + ')');
    });
  });
}

test('titles show whole on a line of their own, at four sizes in light and Midnight blue, every action kept', async function () {
  for (var s = 0; s < SIZES.length; s += 1) {
    for (var t = 0; t < THEMES.length; t += 1) {
      var where = THEMES[t] + ' at ' + SIZES[s].width;
      var opened = await openIn(THEMES[t], SIZES[s]);
      var page = opened.page;
      var m = await measure(page);
      checkRows(m, where + ', Drafts', SIZES[s].touch);
      var shown = m.rows[0].acts.filter(function (a) { return a.shown; }).map(function (a) { return a.label.split(/ |:/)[0]; });
      if (SIZES[s].touch) {
        assert.deepEqual(shown, ['Actions'], where + ': by touch only `…` shows');
        var more = m.rows[0].acts.filter(function (a) { return a.shown; })[0];
        assert.ok(more.box.width >= 44 && more.box.height >= 44, where + ': `…` is 44 × 44');
        var menu = await openRowMenu(page, m.rows[0].title);
        assert.deepEqual(menu.labels, ['Folder ▸', 'Tags…', 'Mark as finished', 'Delete'], where + ': every row action is still there, through `…`');
        menu.items.forEach(function (b) {
          assert.ok(b.height >= 44, where + ': ' + b.label + ' is 44 px tall (' + b.height + ')');
          assert.ok(b.left >= 0 && b.right <= SIZES[s].width && b.bottom <= SIZES[s].height, where + ': ' + b.label + ' inside the window');
        });
        await page.keyboard.press('Escape');
      } else {
        assert.deepEqual(shown, ['Folder', 'Tags', 'Mark', 'Delete'], where + ': every row action is still there');
      }
      await page.evaluate(function () { document.querySelector('#draftsShelves [data-shelf="finished"]').click(); });
      checkRows(await measure(page), where + ', Finished', SIZES[s].touch);
      assert.deepEqual(opened.errors, [], where + ': no page errors');
      await opened.context.close();
    }
  }
});

test('the chips keep to one row that scrolls sideways; the lists are one switch under the search; the backup at the foot', async function () {
  for (var s = 0; s < SIZES.length; s += 1) {
    for (var t = 0; t < THEMES.length; t += 1) {
      var where = THEMES[t] + ' at ' + SIZES[s].width;
      var opened = await openIn(THEMES[t], SIZES[s]);
      var m = await measure(opened.page);
      assert.equal(m.chips.length, 6, where + ': the Drafts list\'s six tags');
      m.chips.forEach(function (c) { assert.ok(Math.abs(c.top - m.chips[0].top) < 1, where + ': every chip on one row'); });
      assert.equal(m.chipsScroll, 'auto', where + ': the row scrolls sideways');
      assert.ok(m.shelves.top >= m.search.bottom - 0.5, where + ': the switch under the search');
      assert.ok(m.list.top >= m.shelves.bottom, where + ': the list under the switch');
      assert.ok(m.backup.top >= m.list.bottom - 0.5, where + ': Back up all drafts at the foot');
      m.shelfButtons.forEach(function (b) {
        assert.ok(Math.abs(b.box.top - m.shelfButtons[0].box.top) < 1, where + ': the switch is one row');
        assert.ok(b.fits, where + ': each list\'s name fits its segment');
        if (SIZES[s].touch) assert.ok(Math.max(b.box.height, b.hit) >= 44, where + ': a 44 px target by touch (drawn small with its target as ::after, DR9)');
      });
      assert.ok(m.shelves.height <= (SIZES[s].touch ? 52 : 32), where + ': a small switch (' + m.shelves.height + ' px)');
      await opened.context.close();
    }
  }
});

test('by touch, a chip tap filters the list and never deletes a tag or a draft', async function () {
  var opened = await openIn('light', SIZES[3]);
  var page = opened.page;
  var before = await page.evaluate(function () { return window.WriteOnApp.getState().docs.length; });
  await page.tap('#draftTagChips [aria-label="Filter by tag poetry"]');
  var after = await page.evaluate(function () {
    var state = window.WriteOnApp.getState();
    return {
      docs: state.docs.length,
      tagged: state.docs.filter(function (d) { return (d.meta.tags || []).indexOf('poetry') !== -1; }).length,
      titles: Array.prototype.map.call(document.querySelectorAll('#draftsList .wo-draft-select-title'), function (n) { return n.textContent; }),
      pressed: document.querySelector('#draftTagChips [aria-label="Filter by tag poetry"]').getAttribute('aria-pressed')
    };
  });
  assert.equal(after.docs, before);
  assert.equal(after.tagged, 1, 'the tag stays on its draft');
  assert.deepEqual(after.titles, ['Letters to a young poet, again']);
  assert.equal(after.pressed, 'true');
  assert.deepEqual(opened.errors, []);
  await opened.context.close();
});

test('a row\'s actions are reached by Tab and pressed with Enter', async function () {
  var opened = await openIn('light', SIZES[0]);
  var page = opened.page;
  var title = 'Sunday bread';
  await page.evaluate(function () { document.querySelector('#draftsShelves [data-shelf="finished"]').click(); });
  await page.evaluate(function () { document.querySelector('#draftsShelves [data-shelf="drafts"]').click(); });
  await page.locator('#draftsList .wo-draft-row', { hasText: 'On writing the long middle' }).locator('.wo-draft-select').focus();
  var seen = [];
  for (var i = 0; i < 5; i += 1) {
    await page.keyboard.press('Tab');
    seen.push(await page.evaluate(function () { return document.activeElement.getAttribute('aria-label'); }));
  }
  assert.deepEqual(seen.slice(0, 4), [
    'Folder for On writing the long middle',
    'Tags for On writing the long middle',
    'Mark as finished: On writing the long middle',
    'Delete draft On writing the long middle'
  ]);
  await page.focus('[aria-label="Mark as finished: On writing the long middle"]');
  await page.keyboard.press('Enter');
  await page.evaluate(function () { document.querySelector('#draftsShelves [data-shelf="finished"]').click(); });
  var finished = await page.$$eval('#draftsList .wo-draft-select-title', function (n) { return n.map(function (x) { return x.textContent; }); });
  assert.ok(finished.indexOf('On writing the long middle') !== -1 && finished.indexOf(title) !== -1, 'Enter marked it finished');
  assert.deepEqual(opened.errors, []);
  await opened.context.close();
});

test('with a fine pointer a row\'s actions show on hover and focus, and always on the open draft\'s row', async function () {
  var opened = await openIn('light', SIZES[0]);
  var page = opened.page;
  var m = await measure(page);
  var current = m.rows.filter(function (r) { return r.current; })[0];
  var other = m.rows.filter(function (r) { return !r.current; })[0];
  assert.equal(current.actsShown, 1, 'shown on the open draft\'s row');
  assert.equal(other.actsShown, 0, 'hidden on another row');
  assert.ok(other.acts.every(function (a) { return a.label.indexOf('Actions for') === 0 ? !a.shown : a.shown; }), 'still laid out (so Tab reaches them); `…` not shown');
  assert.ok(other.rowBox.height < current.rowBox.height, 'hidden, they take no line of their own (' + other.rowBox.height + ' < ' + current.rowBox.height + ')');
  await page.hover('#draftsList .wo-draft-row:not(.is-current) .wo-draft-select >> nth=0');
  assert.equal((await measure(page)).rows.filter(function (r) { return r.title === other.title; })[0].actsShown, 1, 'shown on hover');
  await page.mouse.move(1300, 880);
  await page.locator('#draftsList .wo-draft-row', { hasText: other.title }).locator('.wo-draft-select').focus();
  await page.keyboard.press('Tab');
  var focused = await page.evaluate(function () { return document.activeElement.getAttribute('aria-label'); });
  assert.match(focused, /^(Folder for|Tags for) /, 'Tab goes on to the row\'s first action');
  assert.equal((await measure(page)).rows.filter(function (r) { return r.title === other.title; })[0].actsShown, 1, 'shown while focus is within the row');
  await page.keyboard.press('Tab');
  await page.keyboard.press('Enter');
  assert.ok(await page.isVisible('#draftsList .wo-tag-editor-row'), 'Enter on # opens the row\'s tag field');
  assert.deepEqual(opened.errors, []);
  await opened.context.close();
});

test('by touch, `…` opens the row\'s menu; Folder ▸ moves the draft; Esc gives focus back', async function () {
  var opened = await openIn('jason-midnight', SIZES[2]);
  var page = opened.page;
  var title = TITLES[0];
  await openRowMenu(page, title);
  await page.tap('.wo-popup-menu .wo-menu-item >> text="Folder ▸"');
  var labels = await page.$$eval('.wo-popup-menu .wo-menu-item', function (n) { return n.map(function (x) { return x.textContent; }); });
  assert.deepEqual(labels, ['✓ No folder', 'Essays']);
  await page.tap('.wo-popup-menu .wo-menu-item >> text="Essays"');
  var folder = await page.evaluate(function (t) {
    return window.WriteOnApp.getState().docs.filter(function (d) { return d.title === t; })[0].meta.folder;
  }, title);
  assert.equal(folder, 'Essays');
  assert.equal(await page.$('.wo-popup-menu'), null, 'the menu closes after an action');
  await openRowMenu(page, title);
  await page.keyboard.press('Escape');
  assert.equal(await page.$('.wo-popup-menu'), null);
  assert.equal(await page.evaluate(function () { return document.activeElement.getAttribute('aria-label'); }), 'Actions for ' + title);
  assert.ok(await page.isVisible('#draftsSidebar'), 'Esc closed only the menu');
  assert.deepEqual(opened.errors, []);
  await opened.context.close();
});

test('by touch, a long-press on a chip opens Delete tag and doesn\'t filter; Delete tag deletes with Undo', async function () {
  var opened = await openIn('light', SIZES[3]);
  var page = opened.page;
  var chip = await page.$('#draftTagChips [aria-label="Filter by tag poetry"]');
  await chip.scrollIntoViewIfNeeded();
  var r = await chip.boundingBox();
  var cdp = await opened.context.newCDPSession(page);
  var at = { x: r.x + r.width / 2, y: r.y + r.height / 2 };
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [at] });
  await page.waitForTimeout(700);
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  await page.waitForTimeout(100);
  var labels = await page.$$eval('.wo-popup-menu .wo-menu-item', function (n) { return n.map(function (x) { return x.textContent; }); });
  assert.deepEqual(labels, ['Delete tag poetry']);
  assert.equal(await page.getAttribute('#draftTagChips [aria-label="Filter by tag poetry"]', 'aria-pressed'), 'false', 'the long-press didn\'t filter');
  await page.tap('.wo-popup-menu .wo-menu-item');
  var tagged = function () {
    return page.evaluate(function () {
      return window.WriteOnApp.getState().docs.filter(function (d) { return (d.meta.tags || []).indexOf('poetry') !== -1; }).length;
    });
  };
  assert.equal(await tagged(), 0, 'the tag is off every draft');
  await page.tap('#toastContainer .wo-toast button >> text="Undo"');
  assert.equal(await tagged(), 1, 'Undo puts it back');
  assert.deepEqual(opened.errors, []);
  await opened.context.close();
});
