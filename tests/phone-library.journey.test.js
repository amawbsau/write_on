'use strict';

// More drafts on a phone's Library (stream #259, slice L1; the owner's request of 26 December 2026,
// from a phone in Midnight blue that showed two drafts of fourteen; mock-up E with two adjustments,
// docs/reviews/2026-12-26-phone-library/). In real Chromium at a phone's size, by touch:
//   A  Back up, Restore and "Last backed up…" are behind one "•••" in the Library's head, which
//      carries a cue (a dot and a name) when a backup is due; the list runs to the phone's bar.
//   B  the head is one line: Library, the search, + New, the folder button, "•••" and ×; the three
//      lists are drawn about 36 px tall and keep a 44 px target; the weekly line is not shown, and
//      the week's law is opened from the "•••" menu.
//   C  a draft's row is its title and one line (words, the day, its marks, its tags).
// And the count: how many rows are wholly in view at the owner's size, so the room can't be given
// away again without this test noticing. Wider than a phone the Library is as it was.
var test = require('node:test');
var assert = require('node:assert/strict');
var staticPage = require('./helpers/chromium.js').staticPage;

var app = staticPage();

var OWNER = { width: 384, height: 685 }; // the owner's phone, in CSS px of page
var THEMES = ['light', 'dark', 'gwilym-light', 'gwilym-dark', 'jason-midnight', 'tock-light', 'tock-dark', 'fizzy-light', 'fizzy-dark'];
var WIDTHS = [360, 384, 412];
var DAY = 24 * 3600 * 1000;
// Room the search keeps beyond its placeholder, in every theme and size: another machine's or a
// phone's text is a few px wider than this one's (GitHub's runner measured 3.3 px less room).
var SEARCH_SPARE = 8;
var ROWS_FLOOR = 8; // 9 are in view as built, in Midnight blue and in light; today's Library showed 2

var TITLES = [
  'Summer Comfort and Metrics', 'Ventilation: too much and too little', 'AI and the future of building physics',
  'What a damp wall is telling you', 'The case for the slow walk', 'Notes on thermal mass', 'Daylight is not a number',
  'Why heat pumps hum', 'Overheating: a short history', 'The comfort of draughts', 'A year of logging the loft',
  'Against the average day', 'What the meter cannot see', 'Windows, honestly'
];

function daysBefore(n) {
  var keys = [];
  for (var i = n; i >= 1; i -= 1) {
    var d = new Date(Date.now() - i * DAY);
    keys.push(d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'));
  }
  return keys;
}

/**
 * The app at a size with fourteen drafts, the third one open. options: theme, fontSize, touch
 * (default true), due (a backup is due), course (a law a week is on).
 */
async function open(size, options) {
  var opts = options || {};
  var touch = opts.touch !== false;
  var context = await app.browser.newContext({ viewport: { width: size.width, height: size.height }, hasTouch: touch, isMobile: touch });
  var page = await context.newPage();
  var errors = [];
  page.on('pageerror', function (err) { errors.push(err.message); });
  var settings = { theme: opts.theme || 'light', fontSize: opts.fontSize || 20 };
  if (opts.due) settings.backup = { at: Date.now() - 12 * DAY, changedDays: daysBefore(7), nudgedOn: today() };
  await page.addInitScript(function (stored) {
    if (!localStorage.getItem('writeon_settings_v1')) localStorage.setItem('writeon_settings_v1', JSON.stringify(stored));
  }, settings);
  await page.goto(app.baseUrl);
  await page.waitForSelector('.wo-editable');
  await page.evaluate(function (seed) {
    var App = window.WriteOnApp;
    var C = window.WriteOnCore;
    var state = App.getState();
    var made = seed.titles.map(function (title, i) {
      var body = i % 3 === 1 ? 'A {first || second} look at ' + title.toLowerCase() + '.' : 'Current methods for ' + title.toLowerCase() + ' are based on habit.';
      if (i === 3) body = 'Words {~~taken out~~} and kept.';
      var d = C.parseWorkingMarkdown('# ' + title + '\n\n' + body + '\n', { title: title });
      d.editedAt = seed.now - (i + 2) * seed.day - i * 3700000;
      d.updatedAt = d.editedAt;
      if (i === 4) d.meta.tags = ['walking', 'method'];
      return d;
    });
    state.docs.splice(0, state.docs.length);
    made.forEach(function (d) { state.docs.push(d); });
    App.switchDraft(made[2].id);
  }, { titles: TITLES, now: Date.now(), day: DAY });
  if (opts.course) await page.evaluate(function () { document.getElementById('settingLawWeek').click(); });
  await page.evaluate(function () { return document.fonts.ready.then(function () { return true; }); });
  return { context: context, page: page, errors: errors, touch: touch };
}

function today() {
  var d = new Date();
  return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
}

function settled(page) {
  return page.waitForFunction(function () {
    return document.getAnimations().every(function (a) { return a.playState !== 'running'; });
  });
}

async function press(s, selector) {
  if (s.touch) await s.page.tap(selector);
  else await s.page.click(selector);
}

async function openLibrary(s) {
  await press(s, '#draftsMenuBtn');
  await s.page.waitForSelector('#draftsSidebar:not(.wo-hidden) .wo-draft-row');
  await settled(s.page);
}

/** The Library as drawn: every part's box, its target (the box or its ::after), and whether it shows. */
function library(page) {
  return page.evaluate(function () {
    function shown(n) { return Boolean(n) && n.getClientRects().length > 0 && n.checkVisibility({ checkVisibilityCSS: true, checkOpacity: true }); }
    function box(n) {
      var r = n.getBoundingClientRect();
      var after = getComputedStyle(n, '::after');
      var hit = after.content !== 'none' && after.position === 'absolute' && after.width !== 'auto' && parseFloat(after.height) >= 40;
      var w = hit ? Math.max(r.width, parseFloat(after.width) || 0) : r.width;
      var h = hit ? Math.max(r.height, parseFloat(after.height) || 0) : r.height;
      var cx = (r.left + r.right) / 2;
      var cy = (r.top + r.bottom) / 2;
      return {
        left: r.left, top: r.top, right: r.right, bottom: r.bottom, width: r.width, height: r.height, shown: shown(n),
        target: { left: cx - w / 2, right: cx + w / 2, top: cy - h / 2, bottom: cy + h / 2, width: w, height: h }
      };
    }
    function part(sel) { var n = document.querySelector(sel); return n ? box(n) : { shown: false }; }
    var list = document.getElementById('draftsList');
    var listBox = list.getBoundingClientRect();
    var bar = document.querySelector('.wo-mobile-bar');
    var rows = Array.prototype.map.call(list.querySelectorAll('.wo-draft-row'), function (row) {
      var b = box(row);
      var title = row.querySelector('.wo-draft-select-title');
      var more = row.querySelector('.wo-draft-more');
      b.title = title.textContent;
      b.titleClipped = title.scrollHeight > title.clientHeight + 1;
      b.titleLines = Math.round(title.getBoundingClientRect().height / parseFloat(getComputedStyle(title).lineHeight));
      b.whole = b.top >= listBox.top - 0.5 && b.bottom <= Math.min(listBox.bottom, innerHeight) + 0.5;
      b.words = Array.prototype.filter.call(row.querySelectorAll('.wo-draft-select-title, .wo-draft-select-meta, .wo-draft-mark, .wo-draft-tags, .wo-draft-first-line'), shown)
        .map(function (n) { return n.innerText; });
      b.more = more ? box(more) : null;
      b.select = box(row.querySelector('.wo-draft-select, .wo-draft-gone'));
      return b;
    });
    var search = document.getElementById('draftsSearchInput');
    var h2 = document.querySelector('#draftsSidebar .wo-drawer-header h2');
    var ink = document.createRange();
    ink.selectNodeContents(h2);
    var inkBox = ink.getBoundingClientRect();
    return {
      side: part('#draftsSidebar'),
      ink: { left: inkBox.left, right: inkBox.right, top: inkBox.top, bottom: inkBox.bottom },
      heading: part('#draftsSidebar .wo-drawer-header h2'),
      search: part('#draftsSearchInput'),
      placeholder: search.placeholder,
      placeholderRoom: (function () {
        var cs = getComputedStyle(search);
        var pen = document.createElement('canvas').getContext('2d');
        pen.font = cs.fontSize + ' ' + cs.fontFamily;
        var inside = search.getBoundingClientRect().width - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight) - parseFloat(cs.borderLeftWidth) - parseFloat(cs.borderRightWidth);
        return inside - pen.measureText(search.placeholder).width;
      })(),
      searchName: search.getAttribute('aria-label'),
      searchSize: parseFloat(getComputedStyle(search).fontSize),
      newDraft: part('#newDraftBtn'),
      newFolder: part('#newFolderBtn'),
      newName: document.getElementById('newDraftBtn').textContent,
      folderName: document.getElementById('newFolderBtn').textContent.trim(),
      folderIcon: part('#newFolderBtn svg'),
      more: part('#libraryMoreBtn'),
      moreName: (document.getElementById('libraryMoreBtn') || document.body).getAttribute('aria-label'),
      moreExpanded: (document.getElementById('libraryMoreBtn') || document.body).getAttribute('aria-expanded'),
      close: part('#closeDraftsBtn'),
      tabs: Array.prototype.map.call(document.querySelectorAll('.wo-drafts-list-tab'), box),
      shelves: part('#draftsLists'),
      week: part('#lawWeekLine'),
      weekEntry: part('#lawWeekMenuBtn'),
      weekEntryText: (document.getElementById('lawWeekMenuBtn') || document.body).textContent,
      backup: part('#backupDraftsBtn'),
      restore: part('#restoreBackupBtn'),
      when: part('#backupLastLine'),
      whenText: document.getElementById('backupLastLine').textContent,
      whenWeight: getComputedStyle(document.getElementById('backupLastLine')).fontWeight,
      menu: part('#draftsBackup'),
      list: { top: listBox.top, bottom: listBox.bottom },
      barTop: bar && shown(bar) ? bar.getBoundingClientRect().top : innerHeight,
      rows: rows,
      width: innerWidth,
      sideways: document.documentElement.scrollWidth > innerWidth + 1,
      focus: document.activeElement && document.activeElement.id
    };
  });
}

function overlap(a, b) {
  return a.left < b.right - 0.5 && b.left < a.right - 0.5 && a.top < b.bottom - 0.5 && b.top < a.bottom - 0.5;
}

['jason-midnight', 'light'].forEach(function (theme) {
  test('the count, ' + theme + ' at 384 × 685 with fourteen drafts: ' + ROWS_FLOOR + ' rows or more are wholly in view', async function () {
    var s = await open(OWNER, { theme: theme, course: true });
    try {
      await openLibrary(s);
      var lib = await library(s.page);
      var whole = lib.rows.filter(function (r) { return r.whole; });
      assert.equal(lib.rows.length, 14, 'fourteen drafts');
      assert.ok(whole.length >= ROWS_FLOOR, whole.length + ' rows wholly in view');
      assert.ok(lib.barTop - lib.list.bottom <= 1, 'the list runs to the phone\'s bar (' + (lib.barTop - lib.list.bottom) + ' px short)');
      assert.deepEqual(s.errors, []);
    } finally {
      await s.context.close();
    }
  });
});

test('A: Back up, Restore and the last backup are behind "•••"; Esc and a tap outside close it', async function () {
  var s = await open(OWNER, { theme: 'jason-midnight' });
  try {
    await openLibrary(s);
    var shut = await library(s.page);
    assert.equal(shut.backup.shown || shut.restore.shown || shut.when.shown, false, 'nothing of the backup block at the foot');
    assert.equal(shut.more.shown, true, '"•••" in the head');
    assert.equal(shut.moreName, 'Library options');
    assert.equal(shut.moreExpanded, 'false');

    await press(s, '#libraryMoreBtn');
    var open1 = await library(s.page);
    assert.equal(open1.moreExpanded, 'true');
    [open1.backup, open1.restore, open1.when].forEach(function (b, i) {
      assert.equal(b.shown, true, 'menu part ' + i + ' shows');
      assert.ok(b.left >= open1.menu.left && b.right <= open1.menu.right + 0.5 && b.top >= open1.menu.top && b.bottom <= open1.menu.bottom + 0.5, 'part ' + i + ' inside the menu');
    });
    assert.ok(open1.backup.height >= 44 && open1.restore.height >= 44, 'each entry 44 px to tap');
    assert.ok(open1.backup.bottom <= open1.restore.top + 0.5 && open1.restore.bottom <= open1.when.top + 0.5, 'one under another');
    assert.ok(open1.menu.left >= 0 && open1.menu.right <= open1.width && open1.menu.bottom <= open1.barTop, 'the menu is on the screen');
    assert.equal(open1.whenText, 'Never backed up');
    assert.equal(open1.focus, 'backupDraftsBtn', 'the focus is on its first entry');

    await s.page.keyboard.press('Escape');
    var afterEsc = await library(s.page);
    assert.equal(afterEsc.backup.shown, false, 'Esc closes the menu');
    assert.equal(afterEsc.side.shown, true, 'and not the Library');
    assert.equal(afterEsc.focus, 'libraryMoreBtn', 'the focus is back on "•••"');

    await press(s, '#libraryMoreBtn');
    await s.page.tap('#draftsSidebar .wo-drawer-header h2');
    assert.equal((await library(s.page)).backup.shown, false, 'a tap outside closes it');

    await press(s, '#libraryMoreBtn');
    var download = s.page.waitForEvent('download');
    await press(s, '#backupDraftsBtn');
    assert.match((await download).suggestedFilename(), /\.zip$/, 'Back up all drafts makes the .zip');
    var done = await library(s.page);
    assert.equal(done.backup.shown, false, 'and the menu closes');
    await press(s, '#libraryMoreBtn');
    assert.match((await library(s.page)).whenText, /^Last backed up /);

    var chooser = s.page.waitForEvent('filechooser');
    await press(s, '#restoreBackupBtn');
    assert.ok(await chooser, 'Restore from a backup… asks for the files');
    assert.deepEqual(s.errors, []);
  } finally {
    await s.context.close();
  }
});

test('A, adjustment 1: when a backup is due "•••" carries a dot and says so, and the menu shows the nudge', async function () {
  var s = await open(OWNER, { theme: 'light', due: true });
  try {
    await openLibrary(s);
    var lib = await library(s.page);
    assert.equal(lib.moreName, 'Library options, backup due');
    var dot = await s.page.evaluate(function () {
      var d = getComputedStyle(document.getElementById('libraryMoreBtn'), '::after');
      return { content: d.content, width: parseFloat(d.width), height: parseFloat(d.height), colour: d.backgroundColor };
    });
    assert.ok(dot.content !== 'none' && dot.width >= 6 && dot.height >= 6, 'a dot on the button: ' + JSON.stringify(dot));
    assert.notEqual(dot.colour, 'rgba(0, 0, 0, 0)');
    await press(s, '#libraryMoreBtn');
    var opened = await library(s.page);
    assert.match(opened.whenText, /^Last backed up 12 days ago · drafts have changed on 7 days since$/);
    assert.ok(Number(opened.whenWeight) >= 600, 'the line is bold when a backup is due');
    assert.deepEqual(s.errors, []);
  } finally {
    await s.context.close();
  }

  var calm = await open(OWNER, { theme: 'light' });
  try {
    await openLibrary(calm);
    var none = await calm.page.evaluate(function () { return getComputedStyle(document.getElementById('libraryMoreBtn'), '::after').content; });
    assert.equal(none, 'none', 'no dot when none is due');
  } finally {
    await calm.context.close();
  }
});

THEMES.forEach(function (theme) {
  test('B, ' + theme + ': the head is one line at 360, 384 and 412 px, at the usual text size and the largest', async function () {
    for (var w = 0; w < WIDTHS.length; w += 1) {
      for (var f = 0; f < 2; f += 1) {
        var fontSize = [19, 23][f];
        var where = theme + ' at ' + WIDTHS[w] + ' px, text ' + fontSize;
        var s = await open({ width: WIDTHS[w], height: 685 }, { theme: theme, fontSize: fontSize, course: true, due: true });
        try {
          await openLibrary(s);
          var lib = await library(s.page);
          var row = [lib.heading, lib.search, lib.newDraft, lib.newFolder, lib.more, lib.close];
          var names = ['Library', 'the search', '+ New', 'the folder button', '•••', '×'];
          var mid = (lib.search.top + lib.search.bottom) / 2;
          row.forEach(function (b, i) {
            assert.equal(b.shown, true, where + ': ' + names[i] + ' shows');
            assert.ok(b.top < mid && b.bottom > mid, where + ': ' + names[i] + ' is on the head\'s one line');
            assert.ok(b.left >= lib.side.left && b.right <= lib.side.right + 0.5, where + ': ' + names[i] + ' inside the Library (' + b.left + '–' + b.right + ')');
            if (i > 0) assert.ok(b.target.width >= 44 && b.target.height >= 44, where + ': ' + names[i] + ' is a 44 px target (' + b.target.width + ' × ' + b.target.height + ')');
            if (i > 0) assert.ok(row[i - 1].right <= b.left + 0.5, where + ': ' + names[i] + ' comes after ' + names[i - 1]);
          });
          assert.ok(lib.ink.right <= lib.search.left, where + ': the heading\'s ink ends before the search');
          for (var a = 1; a < row.length; a += 1) {
            for (var b2 = a + 1; b2 < row.length; b2 += 1) assert.ok(!overlap(row[a].target, row[b2].target), where + ': the targets of ' + names[a] + ' and ' + names[b2] + ' don\'t overlap');
          }
          assert.ok(lib.searchSize >= 16, where + ': the search is ' + lib.searchSize + ' px, so iOS does not zoom when it takes the focus');
          if (theme === 'jason-midnight') assert.ok(lib.search.left - lib.ink.right >= 8, where + ': room between "Library" and the search (' + (lib.search.left - lib.ink.right).toFixed(1) + ' px)');
          assert.equal(lib.placeholder, 'Search…', where);
          assert.ok(lib.placeholderRoom >= SEARCH_SPARE && lib.search.width >= 64, where + ': the search (' + lib.search.width + ' px) has room for its word, ' + lib.placeholderRoom.toFixed(1) + ' px to spare');
          assert.equal(lib.newName, '+ New', where + ': + New keeps its name');
          assert.equal(lib.searchName, 'Search drafts by title and text', where);
          assert.equal(lib.folderName, '+ Folder', where + ': the folder button keeps its name');
          assert.equal(lib.folderIcon.shown, true, where + ': and is drawn as an icon');
          assert.ok(lib.newFolder.width <= 48, where + ': the folder button is an icon\'s width (' + lib.newFolder.width + ')');
          assert.equal(lib.week.shown, false, where + ': the weekly line is not shown');
          lib.tabs.forEach(function (t) {
            assert.ok(t.height <= 38, where + ': a list\'s tab is drawn ' + t.height + ' px tall');
            assert.ok(t.target.height >= 44 && t.target.width >= 44, where + ': and is a 44 px target');
            row.slice(1).concat(lib.rows.filter(function (r) { return r.whole; }).map(function (r) { return r.select; })).forEach(function (other) {
              assert.ok(!overlap(t.target, other.target), where + ': a tab\'s target overlaps nothing above or below it');
            });
          });
          assert.ok(lib.shelves.height <= 44, where + ': the lists\' row is ' + lib.shelves.height + ' px');
          assert.equal(lib.sideways, false, where + ': nothing scrolls sideways');
          assert.deepEqual(s.errors, [], where);
        } finally {
          await s.context.close();
        }
      }
    }
  });
});

test('B, adjustment 2: the week\'s law is opened from "•••", and closing it puts the focus back there', async function () {
  var s = await open(OWNER, { theme: 'jason-midnight', course: true });
  try {
    await openLibrary(s);
    await press(s, '#libraryMoreBtn');
    var lib = await library(s.page);
    assert.equal(lib.weekEntry.shown, true);
    assert.match(lib.weekEntryText, /^This week: .+…$/);
    assert.ok(lib.weekEntry.height >= 44);
    assert.ok(lib.restore.bottom <= lib.weekEntry.top + 0.5 && lib.weekEntry.bottom <= lib.when.top + 0.5, 'between Restore and the last backup');
    await press(s, '#lawWeekMenuBtn');
    await s.page.waitForSelector('#lawWeekModal:not(.wo-hidden)');
    assert.match(await s.page.textContent('#lawWeekWhere'), /^Week 1 of 22 · /);
    await press(s, '#closeLawWeekBtn');
    var back = await library(s.page);
    assert.equal(back.focus, 'libraryMoreBtn');
    assert.equal(back.backup.shown, false, 'the menu is closed');
    assert.deepEqual(s.errors, []);
  } finally {
    await s.context.close();
  }

  var off = await open(OWNER, { theme: 'light' });
  try {
    await openLibrary(off);
    await press(off, '#libraryMoreBtn');
    assert.equal((await library(off.page)).weekEntry.shown, false, 'no entry while the course is off');
  } finally {
    await off.context.close();
  }
});

test('C: a row is its title and one line; a long title wraps and is not clipped; every mark is kept', async function () {
  var s = await open(OWNER, { theme: 'gwilym-light' });
  try {
    await s.page.evaluate(function () {
      var App = window.WriteOnApp;
      var docs = App.getState().docs;
      docs[0].title = 'A title long enough that a phone must give it a second line to be read whole';
      App.switchDraft(docs[2].id);
    });
    await openLibrary(s);
    var lib = await library(s.page);
    var plain = lib.rows[5];
    assert.deepEqual(plain.words.length, 2, 'a plain row shows two things: ' + JSON.stringify(plain.words));
    assert.equal(plain.words[0], 'Notes on thermal mass');
    assert.match(plain.words[1], /^\d+ words · \d+ \w{3}$/, 'words and the day, without the time of day');
    lib.rows.forEach(function (r) {
      assert.ok(r.height >= 44, '"' + r.title + '" is ' + r.height + ' px to tap');
      assert.equal(r.titleClipped, false, '"' + r.title + '" is not clipped');
      assert.ok(r.more && r.more.shown && r.more.width >= 44 && r.more.height >= 44, 'its "…" is a 44 px target');
      assert.ok(r.more.top >= r.top - 0.5 && r.more.bottom <= r.bottom + 0.5, 'inside its row');
    });
    assert.equal(lib.rows[0].titleLines, 2, 'the long title takes two lines');
    assert.ok(lib.rows[0].height > plain.height + 10, 'and its row is taller');
    assert.ok(plain.height <= 50, 'a row is ' + plain.height + ' px');
    for (var i = 1; i < lib.rows.length; i += 1) {
      var gap = lib.rows[i].top - lib.rows[i - 1].bottom;
      assert.ok(gap >= 3.5 && gap <= 8, 'air between rows: ' + gap + ' px');
    }
    assert.ok(lib.rows[1].words.indexOf('⇄ 1') !== -1, 'the takes badge: ' + JSON.stringify(lib.rows[1].words));
    assert.ok(lib.rows[3].words.indexOf('ghosts') !== -1, 'the ghosts word: ' + JSON.stringify(lib.rows[3].words));
    assert.ok(lib.rows[4].words.indexOf('#walking #method') !== -1, 'the tags: ' + JSON.stringify(lib.rows[4].words));

    await s.page.tap('.wo-draft-row:nth-child(6) .wo-draft-more');
    await s.page.waitForSelector('.wo-popup-menu');
    assert.deepEqual(await s.page.$$eval('.wo-popup-menu .wo-menu-item', function (n) { return n.map(function (b) { return b.textContent; }); }), ['Tags…', 'Copy link', 'Mark as finished', 'Delete']);
    await s.page.tap('.wo-popup-menu .wo-menu-item:text-is("Mark as finished")');
    await s.page.tap('.wo-drafts-list-tab[data-list="finished"]');
    var finished = await library(s.page);
    assert.deepEqual(finished.rows.map(function (r) { return r.title; }), ['Notes on thermal mass']);
    assert.ok(finished.rows[0].more.shown, 'a finished row keeps its "…"');

    await s.page.tap('.wo-draft-row .wo-draft-more');
    await s.page.tap('.wo-popup-menu .wo-menu-danger');
    await s.page.tap('.wo-drafts-list-tab[data-list="deleted"]');
    var gone = await library(s.page);
    assert.equal(gone.rows.length, 1);
    assert.ok(gone.rows[0].height >= 44 && gone.rows[0].height <= 52, 'a deleted row is as short as the others (' + gone.rows[0].height + ' px)');
    assert.equal(gone.rows[0].words.length, 2, 'its title and one line: ' + JSON.stringify(gone.rows[0].words));
    assert.ok(gone.rows[0].more && gone.rows[0].more.shown && gone.rows[0].more.width >= 44 && gone.rows[0].more.height >= 44, 'its "…" is a 44 px target');
    var bare = await s.page.$$eval('#draftsList .wo-draft-row .wo-draft-act:not(.wo-draft-more)', function (n) {
      return n.filter(function (b) { return b.getClientRects().length > 0; }).length;
    });
    assert.equal(bare, 0, 'Restore and Delete now are behind "…"');
    await s.page.tap('.wo-draft-row .wo-draft-more');
    assert.deepEqual(await s.page.$$eval('.wo-popup-menu .wo-menu-item', function (n) { return n.map(function (b) { return b.textContent; }); }), ['Restore', 'Delete now']);
    await s.page.tap('.wo-popup-menu .wo-menu-item:text-is("Restore")');
    assert.equal((await library(s.page)).rows.length, 0, 'restored: gone from the list');
    await s.page.tap('.wo-drafts-list-tab[data-list="drafts"]');
    await s.page.tap('.wo-draft-row:has-text("Against the average day") .wo-draft-more');
    await s.page.tap('.wo-popup-menu .wo-menu-danger');
    await s.page.tap('.wo-drafts-list-tab[data-list="deleted"]');
    await s.page.tap('.wo-draft-row .wo-draft-more');
    await s.page.tap('.wo-popup-menu .wo-menu-item:text-is("Delete now")');
    assert.equal(await s.page.evaluate(function () {
      return window.WriteOnApp.getState().docs.filter(function (d) { return d.title === 'Against the average day'; }).length;
    }), 0, 'deleted for good');

    await s.page.tap('.wo-drafts-list-tab[data-list="drafts"]');
    await s.page.fill('#draftsSearchInput', 'no such words anywhere');
    assert.equal(await s.page.textContent('#draftsList'), 'No drafts match.');
    await s.page.fill('#draftsSearchInput', 'heat pumps');
    assert.deepEqual((await library(s.page)).rows.map(function (r) { return r.title; }), ['Why heat pumps hum']);
    assert.deepEqual(s.errors, []);
  } finally {
    await s.context.close();
  }
});

test('folders on a phone: + Folder\'s form opens under the head, and a folder\'s rows are the same rows', async function () {
  var s = await open(OWNER, { theme: 'tock-light' });
  try {
    await openLibrary(s);
    await press(s, '#newFolderBtn');
    var form = await s.page.evaluate(function () {
      var r = document.getElementById('newFolderForm').getBoundingClientRect();
      var tabs = document.getElementById('draftsLists').getBoundingClientRect();
      var list = document.getElementById('draftsList').getBoundingClientRect();
      return { top: r.top, bottom: r.bottom, right: r.right, tabsBottom: tabs.bottom, listTop: list.top, width: innerWidth };
    });
    assert.ok(form.top >= form.tabsBottom && form.bottom <= form.listTop && form.right <= form.width, 'the form sits between the lists and the list');
    await s.page.fill('#newFolderInput', 'Physics');
    await s.page.keyboard.press('Enter');
    await s.page.tap('.wo-draft-row:nth-child(1) .wo-draft-more');
    await s.page.tap('.wo-popup-menu .wo-menu-item:nth-child(1)');
    await s.page.tap('.wo-popup-menu .wo-menu-item:nth-child(2)');
    var lib = await library(s.page);
    var filed = await s.page.$eval('.wo-folder .wo-draft-row', function (row) { return row.getBoundingClientRect().height; });
    assert.ok(filed >= 44 && filed <= 52, 'a row in a folder is ' + filed + ' px');
    assert.equal(lib.rows.length, 14);
    assert.equal(lib.sideways, false);
    assert.deepEqual(s.errors, []);
  } finally {
    await s.context.close();
  }
});

test('a narrow window with a mouse has the same Library, and "•••" opens by a click', async function () {
  var s = await open({ width: 600, height: 700 }, { theme: 'light', touch: false, fontSize: 19 });
  try {
    await openLibrary(s);
    var lib = await library(s.page);
    assert.equal(lib.backup.shown, false);
    assert.equal(lib.more.shown, true);
    assert.equal(lib.placeholder, 'Search…');
    assert.ok(lib.rows[0].height <= 50, 'rows are the phone\'s: ' + lib.rows[0].height);
    await s.page.click('#libraryMoreBtn');
    assert.equal((await library(s.page)).backup.shown, true);
    await s.page.mouse.click(100, 400);
    assert.equal((await library(s.page)).backup.shown, false);
    await s.page.hover('.wo-draft-row:nth-child(1)');
    await s.page.waitForFunction(function () { return getComputedStyle(document.querySelector('.wo-draft-row .wo-draft-acts')).opacity === '1'; });
    assert.deepEqual(s.errors, []);
  } finally {
    await s.context.close();
  }
});

[{ width: 820, height: 1180, touch: true }, { width: 1366, height: 900, touch: false }].forEach(function (size) {
  test('wider than a phone (' + size.width + ' px) the Library is as it was: the foot, the weekly line, three-line rows', async function () {
    var s = await open(size, { theme: 'light', touch: size.touch, course: true, fontSize: 19 });
    try {
      await openLibrary(s);
      var lib = await library(s.page);
      assert.equal(lib.more.shown, false, 'no "•••"');
      assert.equal(lib.weekEntry.shown, false, 'no entry for the week at the foot');
      assert.equal(lib.week.shown, true, 'the weekly line');
      assert.equal(lib.placeholder, 'Search drafts…');
      assert.equal(lib.folderIcon.shown, false);
      assert.ok(lib.newFolder.width > 50, '+ Folder in words');
      [lib.backup, lib.restore, lib.when].forEach(function (b) {
        assert.equal(b.shown, true);
        assert.ok(b.top >= lib.list.bottom - 0.5, 'at the foot, under the list');
      });
      assert.ok(lib.search.top >= lib.newDraft.bottom, 'the search under the head');
      assert.equal(lib.rows[0].words.length, 3, 'title, line and first line: ' + JSON.stringify(lib.rows[0].words));
      assert.match(lib.rows[0].words[1], / at \d\d:\d\d$/, 'with the time of day');
      assert.deepEqual(s.errors, []);
    } finally {
      await s.context.close();
    }
  });
});
