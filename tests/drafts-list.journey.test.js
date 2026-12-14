'use strict';

// The Drafts list (design review DR2, issue #21; findings 3, 8 and 9), in real Chromium at 1366,
// 1180 (touch), 820 (touch) and 390 (touch), in light and Midnight blue: every title under 40
// characters shows whole, on a line of its own, with every row action still beside it and each a
// 44 px target by touch; the tag chips keep to one row that scrolls sideways; Drafts, Finished and
// Recently deleted are one switch under the search; a chip tap filters and never deletes; a row's
// actions are reached by Tab and pressed with Enter. The rules are checked in jsdom
// (tests/drafts-list.e2e.test.js).
var test = require('node:test');
var assert = require('node:assert/strict');
var fs = require('node:fs');
var http = require('node:http');
var path = require('node:path');
var chromium = require('playwright').chromium;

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
  browser = await chromium.launch({ executablePath: process.env.WRITE_ON_CHROMIUM || undefined });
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
      var acts = Array.prototype.filter.call(row.children, function (c) { return !c.classList.contains('wo-draft-select') && !c.classList.contains('wo-draft-gone'); });
      return {
        title: title.textContent,
        titleBox: box(title),
        rowBox: box(row),
        fits: title.scrollWidth <= title.clientWidth && title.scrollHeight <= title.clientHeight + 1,
        acts: acts.map(function (a) { return { label: a.getAttribute('aria-label'), box: box(a) }; })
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
        return { box: box(b), fits: b.scrollWidth <= b.clientWidth };
      }),
      chips: Array.prototype.map.call(chips.querySelectorAll('.wo-tag-chip'), box),
      chipsBox: box(chips),
      chipsScroll: getComputedStyle(chips).overflowX
    };
  });
}

function checkRows(m, where, touch) {
  assert.ok(m.rows.length >= 1, where + ': rows shown');
  m.rows.forEach(function (r) {
    var at = where + ', "' + r.title + '"';
    assert.ok(r.fits, at + ': the whole title shows');
    assert.ok(r.titleBox.width >= r.rowBox.width - 40, at + ': the title has the row\'s width (' + Math.round(r.titleBox.width) + ' of ' + Math.round(r.rowBox.width) + ')');
    r.acts.forEach(function (a) {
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
      var labels = m.rows[0].acts.map(function (a) { return a.label; });
      assert.deepEqual(labels.map(function (l) { return l.split(/ |:/)[0]; }), ['Folder', 'Tags', 'Mark', 'Delete'], where + ': every row action is still there');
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
        if (SIZES[s].touch) assert.ok(b.box.height >= 44, where + ': a 44 px target by touch');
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
