'use strict';

// Slice U15 (issue #21, the owner's decision of 15 December 2026, from iPad Safari screenshots in
// Midnight blue): (1) the Library's handwritten heading has clear space before "+ New", with
// "+ New", "+ Folder" and × still inside the sidebar and 44 px by touch; (2) in focus mode, the
// count line at the top left never lies over a sidebar open on the left (the Library, and from
// 961 px a word's takes); (3) with Skim view on, focus mode's dots are four, Skim's lit in Skim.
// iPad sizes both ways, by touch, and the desktop by mouse. WRITE_ON_CHROMIUM names a Chromium
// binary when Playwright's own build isn't installed.
var test = require('node:test');
var assert = require('node:assert/strict');
var fs = require('node:fs');
var http = require('node:http');
var path = require('node:path');
var chromium = require('playwright').chromium;
var withoutTour = require('./helpers/no-tour.js').withoutTour;

var HTML = path.resolve(__dirname, '..', 'write_on.html');
var SIZES = [
  { name: 'iPad landscape', viewport: { width: 1180, height: 820 }, touch: true },
  { name: 'iPad portrait', viewport: { width: 820, height: 1180 }, touch: true },
  { name: 'iPad mini portrait', viewport: { width: 768, height: 1024 }, touch: true },
  { name: 'iPad Pro landscape', viewport: { width: 1366, height: 1024 }, touch: true },
  { name: 'desktop', viewport: { width: 1440, height: 900 }, touch: false }
];
var GAP = 12; // the least room between the heading's ink and "+ New"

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

/** The app at a size, in Midnight blue, with a word that has takes. */
async function open(size) {
  var context = await browser.newContext({ viewport: size.viewport, hasTouch: size.touch });
  var page = await context.newPage();
  var errors = [];
  page.on('pageerror', function (err) { errors.push(err.message); });
  await page.goto(baseUrl);
  await page.waitForSelector('.wo-editable');
  await page.evaluate(function () {
    var C = window.WriteOnCore;
    var doc = window.WriteOnApp.getDoc();
    doc.title = 'A garden log';
    doc.blocks = [C.createBlock('p', ['A garden log is the {cheapest || humblest} tool a grower owns.'])];
    window.WriteOnApp.switchDraft(doc.id);
    document.querySelector('#settingTheme input[value="jason-midnight"]').click();
  });
  await page.evaluate(function () { return document.fonts.ready.then(function () { return true; }); });
  await settled(page);
  return { context: context, page: page, errors: errors };
}

/** Waits out running transitions, so boxes are read where they end (U7's lesson). */
function settled(page) {
  return page.waitForFunction(function () {
    return document.getAnimations().every(function (a) { return a.playState !== 'running'; });
  });
}

async function focusMode(page) {
  await page.evaluate(function () { document.getElementById('chromeToggleBtn').click(); });
  await page.waitForSelector('#minimalHud:not(.wo-hidden)');
}

async function openLibrary(page) {
  await page.evaluate(function () { document.getElementById('minDraftsBtn').click(); });
  await page.waitForSelector('#draftsSidebar:not(.wo-hidden)');
  await settled(page);
}

/** The header's boxes: the heading's ink (its text, not its box), the three buttons and the sidebar. */
function header(page) {
  return page.evaluate(function () {
    function box(r) { return { left: r.left, top: r.top, right: r.right, bottom: r.bottom, width: r.width, height: r.height }; }
    function hit(el) {
      var after = getComputedStyle(el, '::after');
      var r = el.getBoundingClientRect();
      var h = Math.max(r.height, parseFloat(after.height) || 0);
      var w = Math.max(r.width, parseFloat(after.width) || 0);
      return { width: w, height: h };
    }
    var h2 = document.querySelector('#draftsSidebar .wo-drawer-header h2');
    var range = document.createRange();
    range.selectNodeContents(h2);
    var out = { ink: box(range.getBoundingClientRect()), side: box(document.getElementById('draftsSidebar').getBoundingClientRect()) };
    ['newDraftBtn', 'newFolderBtn', 'closeDraftsBtn'].forEach(function (id) {
      var el = document.getElementById(id);
      out[id] = box(el.getBoundingClientRect());
      out[id].hit = hit(el);
      var r = el.getBoundingClientRect();
      var at = document.elementFromPoint((r.left + r.right) / 2, (r.top + r.bottom) / 2);
      out[id].reachable = Boolean(at && at.closest('#' + id));
    });
    out.font = getComputedStyle(h2).fontFamily + ' ' + getComputedStyle(h2).fontSize;
    return out;
  });
}

function overlaps(a, b) {
  return a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;
}

/** Room between two boxes, across or down: 0 or less when they touch or overlap. */
function room(a, b) {
  var across = Math.max(b.left - a.right, a.left - b.right);
  var down = Math.max(b.top - a.bottom, a.top - b.bottom);
  return Math.max(across, down);
}

SIZES.forEach(function (size) {
  test('Midnight blue, ' + size.name + ': "Library" has 12 px or more before "+ New", and every header button fits the sidebar', async function () {
    var s = await open(size);
    try {
      await openLibrary(s.page);
      var h = await header(s.page);
      assert.match(h.font, /Caveat.* 28px/, 'the heading stays handwritten at 28 px');
      assert.ok(!overlaps(h.ink, h.newDraftBtn), 'the heading and + New don\'t overlap');
      assert.ok(room(h.ink, h.newDraftBtn) >= GAP, 'room between "Library" and + New: ' + room(h.ink, h.newDraftBtn).toFixed(1) + ' px');
      ['newDraftBtn', 'newFolderBtn', 'closeDraftsBtn'].forEach(function (id) {
        var b = h[id];
        assert.ok(b.left >= h.side.left && b.right <= h.side.right, id + ' inside the sidebar (' + b.left + '–' + b.right + ')');
        assert.ok(!overlaps(b, h.ink), id + ' clear of the heading');
        assert.ok(b.reachable, id + ' can be tapped');
        if (size.touch) assert.ok(b.hit.height >= 44 && b.hit.width >= 44, id + ' is 44 px by touch: ' + b.hit.width + ' × ' + b.hit.height);
      });
      assert.ok(!overlaps(h.newDraftBtn, h.newFolderBtn) && !overlaps(h.newFolderBtn, h.closeDraftsBtn), 'the buttons don\'t overlap');
      assert.ok(h.closeDraftsBtn.top < h.newDraftBtn.top + 1 || h.closeDraftsBtn.left > h.newFolderBtn.right, '× stays at the top or the row\'s end');
      assert.deepEqual(s.errors, []);
    } finally {
      await s.context.close();
    }
  });

  test('Midnight blue, ' + size.name + ': in focus mode the count line never lies over the open Library', async function () {
    var s = await open(size);
    try {
      await focusMode(s.page);
      await openLibrary(s.page);
      var boxes = await s.page.evaluate(function () {
        function box(id) { var r = document.getElementById(id).getBoundingClientRect(); return { left: r.left, top: r.top, right: r.right, bottom: r.bottom }; }
        return { line: box('minFocusLine'), count: box('minCountText'), side: box('draftsSidebar'), marks: box('minMarksBtn'), width: innerWidth };
      });
      assert.ok(!overlaps(boxes.line, boxes.side), 'the count line (' + boxes.line.left + '–' + boxes.line.right + ') is clear of the Library (to ' + boxes.side.right + ')');
      assert.ok(boxes.count.right > boxes.count.left && boxes.count.right <= boxes.width, 'the count is still shown, on screen');
      assert.ok(!overlaps(boxes.count, boxes.marks), 'and clear of the view dots');
      await s.page.evaluate(function () { document.getElementById('closeDraftsBtn').click(); });
      await settled(s.page);
      var back = await s.page.evaluate(function () { return document.getElementById('minFocusLine').getBoundingClientRect().left; });
      assert.ok(Math.abs(back - 24) < 1, 'closed, it is back at the top left: ' + back);
      assert.deepEqual(s.errors, []);
    } finally {
      await s.context.close();
    }
  });
});

test('Midnight blue at 1180: in focus mode the count line is clear of a word\'s takes, the other sidebar on the left', async function () {
  var s = await open(SIZES[0]);
  try {
    await focusMode(s.page);
    await s.page.tap('.wo-alt');
    await s.page.waitForSelector('#altPopover:not(.wo-hidden)');
    await settled(s.page);
    var boxes = await s.page.evaluate(function () {
      function box(id) { var r = document.getElementById(id).getBoundingClientRect(); return { left: r.left, top: r.top, right: r.right, bottom: r.bottom }; }
      return { line: box('minFocusLine'), side: box('altPopover') };
    });
    assert.ok(boxes.side.left < 1, 'the takes sit on the left');
    assert.ok(!overlaps(boxes.line, boxes.side), 'the count line (' + boxes.line.left + ') is clear of the takes (to ' + boxes.side.right + ')');
  } finally {
    await s.context.close();
  }
});

test('Midnight blue at 1180: with Skim view on, focus mode shows four dots, Skim\'s lit in Skim and none drawn over the Source icon', async function () {
  var s = await open(SIZES[0]);
  try {
    await focusMode(s.page);
    await s.page.evaluate(function () {
      var box = document.getElementById('settingSkimView');
      box.checked = true;
      box.dispatchEvent(new Event('change', { bubbles: true }));
      window.WriteOnApp.setViewMode('skim');
    });
    var dots = await s.page.evaluate(function () {
      var svg = document.querySelector('#minMarksBtn svg').getBoundingClientRect();
      var src = document.getElementById('minSourceBtn').getBoundingClientRect();
      return {
        fills: Array.prototype.map.call(document.querySelectorAll('#minMarksBtn .wo-mid-dot'), function (c) { return c.getAttribute('data-dot') + ':' + (getComputedStyle(c).fill !== 'none'); }),
        svgWidth: svg.width,
        clear: svg.right <= src.left
      };
    });
    assert.deepEqual(dots.fills, ['write:false', 'edits:false', 'review:false', 'skim:true']);
    assert.ok(Math.abs(dots.svgWidth - 34.5) < 0.5, 'one more step wide: ' + dots.svgWidth);
    assert.ok(dots.clear, 'the Source icon moves along');
  } finally {
    await s.context.close();
  }
});

// Slice U16 (issue #21, the same rule as the owner's U15 decision: nothing in focus mode overlaps
// an open sidebar): the foot's icons (save, open, LinkedIn) and the dock (Library, LAB, the XYZ
// box, the keyboard) stay clear of whichever sidebar is open, on the left (the Library, and from
// 961 px a word's takes) or on the right (Overflow, the Lab), each still on screen and apart.
// Slice U17 adds the top row: the view dots, M↓ and "Leave focus ×", and the count line's text.
var FOCUS_CONTROLS = ['minSaveBtn', 'minOpenBtn', 'minLinkedinBtn', 'minDraftsBtn', 'minLabBtn', 'minOverflowBtn', 'minPaletteBtn',
  'minMarksBtn', 'minSourceBtn', 'minExpandChromeBtn', 'minFocusLine'];
var SIDEBARS = [
  { id: 'draftsSidebar', open: function (page) { return page.evaluate(function () { document.getElementById('minDraftsBtn').click(); }); } },
  { id: 'altPopover', from: 961, open: function (page) { return page.tap('.wo-alt'); } },
  { id: 'overflowDrawer', open: function (page) { return page.evaluate(function () { document.getElementById('minOverflowBtn').click(); }); } },
  { id: 'labDrawer', open: function (page) { return page.evaluate(function () { document.getElementById('labToggleBtn').click(); }); } }
];

function focusBoxes(page, sideId) {
  return page.evaluate(function (args) {
    function box(el) { var r = el.getBoundingClientRect(); return { left: r.left, top: r.top, right: r.right, bottom: r.bottom }; }
    var out = { side: box(document.getElementById(args.side)), width: innerWidth, height: innerHeight, controls: {} };
    args.ids.forEach(function (id) {
      var el = document.getElementById(id);
      if (el.tagName !== 'P') { out.controls[id] = box(el); return; }
      // The count line is a block as wide as the row: what matters is its text.
      var range = document.createRange();
      range.selectNodeContents(el);
      out.controls[id] = box(range);
    });
    return out;
  }, { side: sideId, ids: FOCUS_CONTROLS });
}

SIZES.slice(0, 2).forEach(function (size) {
  SIDEBARS.forEach(function (sidebar) {
    if (sidebar.from && size.viewport.width < sidebar.from) return;
    test('Midnight blue, ' + size.name + ': in focus mode the foot and the dock are clear of the open ' + sidebar.id, async function () {
      var s = await open(size);
      try {
        await focusMode(s.page);
        await sidebar.open(s.page);
        await s.page.waitForSelector('#' + sidebar.id + ':not(.wo-hidden)');
        await settled(s.page);
        var b = await focusBoxes(s.page, sidebar.id);
        FOCUS_CONTROLS.forEach(function (id, i) {
          var c = b.controls[id];
          assert.ok(c.right > c.left, id + ' is shown');
          assert.ok(c.left >= 0 && c.right <= b.width && c.bottom <= b.height, id + ' is on screen');
          assert.ok(!overlaps(c, b.side), id + ' (' + c.left.toFixed(1) + '–' + c.right.toFixed(1) + ') is clear of ' + sidebar.id + ' (' + b.side.left + '–' + b.side.right + ')');
          FOCUS_CONTROLS.slice(i + 1).forEach(function (other) {
            assert.ok(!overlaps(c, b.controls[other]), id + ' and ' + other + ' don\'t overlap');
          });
        });
        assert.deepEqual(s.errors, []);
      } finally {
        await s.context.close();
      }
    });
  });

  test('Midnight blue, ' + size.name + ': with the Library closed again the foot is back at the bottom left', async function () {
    var s = await open(size);
    try {
      await focusMode(s.page);
      await openLibrary(s.page);
      await s.page.evaluate(function () { document.getElementById('closeDraftsBtn').click(); });
      await settled(s.page);
      var left = await s.page.evaluate(function () { return document.getElementById('minSaveBtn').getBoundingClientRect().left; });
      assert.ok(Math.abs(left - 22.5) < 1, 'save is at 22.5 px: ' + left);
    } finally {
      await s.context.close();
    }
  });
});

// Slice U17: with no sidebar open the top row's controls are apart too (at 820 px "Leave focus ×"
// lay over the dots, and M↓ over the keyboard), and on a wide window the dots stay where they were.
SIZES.forEach(function (size) {
  test('Midnight blue, ' + size.name + ': in focus mode with no sidebar open the controls don\'t overlap', async function () {
    var s = await open(size);
    try {
      await focusMode(s.page);
      await settled(s.page);
      var b = await focusBoxes(s.page, 'minimalHud');
      FOCUS_CONTROLS.forEach(function (id, i) {
        var c = b.controls[id];
        assert.ok(c.left >= 0 && c.right <= b.width, id + ' is on screen');
        FOCUS_CONTROLS.slice(i + 1).forEach(function (other) {
          assert.ok(!overlaps(c, b.controls[other]), id + ' and ' + other + ' don\'t overlap');
        });
      });
      if (size.viewport.width >= 1000) assert.ok(Math.abs(b.controls.minMarksBtn.left - 740) < 1, 'the dots stay at 740 px: ' + b.controls.minMarksBtn.left);
    } finally {
      await s.context.close();
    }
  });
});
