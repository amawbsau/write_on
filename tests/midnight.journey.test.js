'use strict';

// Midnight blue (slice 15, docs/reviews/2026-12-11-ui-slices.md): the theme measured from a
// reference writing tool's demo, rendered at that demo's viewport (1548 × 976 CSS px, a 2x
// capture of 3096 × 1952). The numbers asserted here are the measurements; the PR body has the
// table. The sample text is our own. WRITE_ON_CHROMIUM names a Chromium binary when Playwright's
// own build isn't installed.
var test = require('node:test');
var assert = require('node:assert/strict');
var fs = require('node:fs');
var http = require('node:http');
var path = require('node:path');
var chromium = require('playwright').chromium;
var withoutTour = require('./helpers/no-tour.js').withoutTour;

var HTML = path.resolve(__dirname, '..', 'write_on.html');
var VIEWPORT = { width: 1548, height: 976 };

var SAMPLE = {
  title: 'Notes on Keeping a Garden Log',
  paras: [
    'A garden log is the cheapest tool a grower owns. It costs a notebook and a few minutes at dusk, and it pays back every spring when memory fails about which bed flooded and which seed came up thin.',
    'Write down the plain facts first: the date, the weather, what went into the ground and where. Opinions can wait. A log full of feelings and short on dates is a diary, and a diary will not tell you when to plant beans.',
    'Over a few seasons the pages start to argue with you. The tomatoes you were sure did well last year turn out to have been late, and the lettuce you gave up on was only ever planted too deep.'
  ]
};

// The measurements (CSS px; colours as the page computes them).
var M = {
  page: 'rgb(7, 10, 30)',
  sidebar: 'rgb(11, 14, 32)',
  sidebarBorder: 'rgb(28, 31, 49)',
  body: 'rgb(236, 200, 183)',
  title: 'rgb(243, 204, 189)',
  dimmed: 'rgb(83, 76, 87)',
  selection: 'rgb(38, 43, 84)',
  menu: 'rgb(18, 20, 36)',
  fontSize: 20,
  advance: 12,
  lineHeight: 36.3,
  columnLeft: 384,
  columnWidth: 780,
  titleTop: 212.5,
  sidebarWidth: 280,
  bar: 52, // Write_On's toolbar, which the reference doesn't have: the sidebars start under it
  menuItemFont: 13,
  menuRow: 31,
  // Slice 15b, from the same frames. Positions in the sidebars are from the title's line top,
  // since the reference scrolls: its title glyphs start 9.5 px below the line top, as ours do.
  countInk: 'rgb(149, 140, 150)', // slice U10: the measured rgb(38, 41, 59) was too faint on the owner's iPad
  countSize: 12,
  countLeft: 24,
  countMid: 31.25,
  headingMid: 8, // the sidebar headings (Word Sentence Paragraph, Overflow), centre from title line top
  takeSize: 15,
  takeRow: 31.75,
  firstTakeMid: 50,
  cardSize: 15,
  cardLine: 22.5,
  cardGap: 67.5, // three blank lines between Overflow cards
  lab: { width: 45, height: 25, centreX: 774, centreY: 950 },
  // Slice 15c, from the frames at 10, 80 and 236 s.
  accent: 'rgb(127, 121, 207)',
  muted: 'rgb(149, 140, 150)', // slice DR8: L1's lighter muted ink for the whole theme (was the measured rgb(121, 112, 122), 4.0:1)
  iconInk: 'rgb(92, 86, 93)',
  headingFace: 'Caveat', // Word 37, Sentence 60, Paragraph 71 px wide: Caveat at 20 px
  // The owner's decision of 13 December 2026 (slice U11a): the sidebars' headings 28 px, the tabs
  // 24 px (Word 44.4 and Sentence 72 px wide) with 10 px between them.
  headingSize: 28,
  tabSize: 24,
  tabLefts: [24.5, 78.9, 160.9], // Word, Sentence, Paragraph: the glyphs' left edges
  overflowHeadingLeft: 1293,
  hintSize: 11,
  hintMid: 897.5, // glyphs 893.5 to 901.5 (no descenders): the line's middle
  takesHintLeft: 20.5,
  overflowHintLeft: 1291.5,
  // Icon boxes (glyph extents), centre and size.
  icons: {
    minMarksBtn: { cx: 753, cy: 32.5, w: 26, h: 17 },
    minSourceBtn: { cx: 795.25, cy: 32.5, w: 25.5, h: 18 },
    minPaletteBtn: { cx: 1513, cy: 32.25, w: 25, h: 17.5 },
    minSaveBtn: { cx: 31.25, cy: 944.25, w: 17.5, h: 17.5 },
    minOpenBtn: { cx: 65.5, cy: 944.25, w: 17.5, h: 17.5 },
    minLinkedinBtn: { cx: 100.75, cy: 944.25, w: 17.5, h: 17.5 }, // his third slot is X, which Write_On doesn't post to
    minOverflowBtn: { cx: 1513, cy: 944.25, w: 25, h: 17.5 } // his XYZ box, lit while Overflow is open
  }
};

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

/** The sample in a theme chosen as a person chooses it, from Settings > Appearance. */
async function openSample(theme, mode) {
  var context = await browser.newContext({ viewport: VIEWPORT });
  var page = await context.newPage();
  var errors = [];
  page.on('pageerror', function (err) { errors.push(err.message); });
  await page.goto(baseUrl);
  await page.waitForSelector('.wo-editable');
  await page.evaluate(function () { return window.WriteOnApp.getState().recoveryReady; });
  await page.evaluate(function (a) {
    var C = window.WriteOnCore;
    var doc = window.WriteOnApp.getDoc();
    doc.title = a.s.title;
    doc.blocks = [C.createBlock('h1', [a.s.title])].concat(a.s.paras.map(function (p) { return C.createBlock('p', [p]); }));
    window.WriteOnApp.switchDraft(doc.id);
    document.querySelector('#settingTheme input[value="' + a.theme + '"]').click();
    if (a.mode) window.WriteOnApp.setViewMode(a.mode);
  }, { s: SAMPLE, theme: theme, mode: mode || null });
  await page.evaluate(function () {
    return document.fonts.load('20px "IBM Plex Mono"').then(function () { return document.fonts.ready; }).then(function () { return true; });
  });
  return { context: context, page: page, errors: errors };
}

function near(actual, expected, tolerance, what) {
  assert.ok(Math.abs(actual - expected) <= tolerance, what + ': ' + actual + ', expected ' + expected + ' ± ' + tolerance);
}

/** The text column: the first paragraph's editable and the title's, as boxes and styles. */
function column(page) {
  return page.evaluate(function () {
    var title = document.querySelector('.wo-block[data-type="h1"] .wo-editable');
    var paras = document.querySelectorAll('.wo-block[data-type="p"] .wo-editable');
    var ts = getComputedStyle(title);
    var ps = getComputedStyle(paras[0]);
    var probe = document.createElement('span');
    probe.textContent = 'mmmmmmmmmm';
    paras[0].appendChild(probe);
    var advance = probe.getBoundingClientRect().width / 10;
    probe.remove();
    var r0 = paras[0].getBoundingClientRect();
    var r1 = paras[1].getBoundingClientRect();
    return {
      bg: getComputedStyle(document.body).backgroundColor,
      titleColor: ts.color,
      titleWeight: ts.fontWeight,
      titleSize: parseFloat(ts.fontSize),
      titleTop: title.getBoundingClientRect().top,
      titleDecoration: ts.textDecorationLine,
      color: ps.color,
      family: ps.fontFamily,
      size: parseFloat(ps.fontSize),
      lineHeight: parseFloat(ps.lineHeight),
      plexLoaded: Array.from(document.fonts).some(function (f) { return f.family.replace(/"/g, '') === 'IBM Plex Mono' && f.status === 'loaded'; }),
      advance: advance,
      left: r0.left,
      width: r0.width,
      gap: r1.top - r0.bottom,
      titleGap: r0.top - title.getBoundingClientRect().bottom,
      selection: getComputedStyle(paras[0], '::selection').backgroundColor
    };
  });
}

test('Midnight blue sets the page, the type and the column as measured', async function () {
  var s = await openSample('jason-midnight');
  try {
    var c = await column(s.page);
    assert.equal(c.bg, M.page, 'page background');
    assert.equal(c.color, M.body, 'body ink');
    assert.equal(c.titleColor, M.title, 'title ink');
    assert.equal(c.titleWeight, '700', 'title weight');
    near(c.titleSize, M.fontSize * 4 / 3, 0.01, 'the title, an H1, a fourth up (slice U10, the owner, 13 December 2026)');
    assert.equal(c.titleDecoration, 'none', 'the title is not underlined');
    assert.match(c.family, /^"IBM Plex Mono"/, 'the writing is in IBM Plex Mono');
    assert.ok(c.plexLoaded, 'IBM Plex Mono is embedded and loaded');
    assert.equal(c.size, M.fontSize, 'body size');
    near(c.advance, M.advance, 0.05, 'character advance');
    near(c.lineHeight, M.lineHeight, 0.1, 'line height');
    near(c.left, M.columnLeft, 1, 'column left edge');
    near(c.width, M.columnWidth, 1, 'column width (65 characters)');
    near(c.gap, M.lineHeight, 1, 'one blank line between paragraphs');
    near(c.titleGap, M.lineHeight, 1, 'one blank line under the title');
    near(c.titleTop, M.titleTop, 1, 'title line top');
    assert.equal(c.selection, M.selection, 'selection colour');
    assert.deepEqual(s.errors, []);
  } finally {
    await s.context.close();
  }
});

test('Midnight blue: the sidebars are 280 px over the page, and the column stays put', async function () {
  var s = await openSample('jason-midnight', 'edits');
  try {
    await s.page.evaluate(function () { document.getElementById('overflowToggleBtn').click(); });
    await s.page.waitForSelector('#overflowDrawer:not(.wo-hidden)');
    var o = await s.page.evaluate(function () {
      var d = document.getElementById('overflowDrawer');
      var r = d.getBoundingClientRect();
      var cs = getComputedStyle(d);
      return {
        left: r.left, right: r.right, width: r.width, top: r.top, bottom: r.bottom, bg: cs.backgroundColor, border: cs.borderLeftColor,
        column: document.querySelector('.wo-block[data-type="p"] .wo-editable').getBoundingClientRect().left
      };
    });
    near(o.width, M.sidebarWidth, 0.5, 'Overflow width');
    near(o.right, VIEWPORT.width, 0.5, 'Overflow sits at the right edge');
    near(o.top, M.bar, 0.5, 'Overflow starts under the bar');
    near(o.bottom, VIEWPORT.height, 0.5, 'Overflow reaches the foot of the window');
    assert.equal(o.bg, M.sidebar, 'sidebar background');
    assert.equal(o.border, M.sidebarBorder, 'sidebar rule');
    near(o.column, M.columnLeft, 1, 'the column does not move for Overflow');

    await s.page.evaluate(function () { document.getElementById('closeOverflowBtn').click(); });
    await s.page.evaluate(function () {
      var doc = window.WriteOnApp.getDoc();
      doc.blocks[1].variants = ['A garden log is the {cheapest || humblest || plainest} tool a grower owns.'];
      window.WriteOnApp.switchDraft(doc.id);
    });
    await s.page.click('.wo-alt');
    await s.page.waitForSelector('#altPopover:not(.wo-hidden)');
    var a = await s.page.evaluate(function () {
      var p = document.getElementById('altPopover');
      var r = p.getBoundingClientRect();
      var alt = document.querySelector('.wo-alt');
      var dots = alt.querySelector('.wo-alt-dots');
      var ar = alt.getBoundingClientRect();
      var dr = dots.getBoundingClientRect();
      return {
        left: r.left, top: r.top, width: r.width, height: r.height, bg: getComputedStyle(p).backgroundColor,
        column: document.querySelector('.wo-block[data-type="p"] .wo-editable').getBoundingClientRect().left,
        inks: Array.prototype.map.call(document.querySelectorAll('.wo-block .wo-editable'), function (n) { return getComputedStyle(n).color; }),
        dotsBelow: dr.top >= ar.bottom - 1, dotsCentred: Math.abs((dr.left + dr.right) / 2 - (ar.left + ar.right) / 2)
      };
    });
    near(a.left, 0, 0.5, 'alternatives sidebar at the left edge');
    near(a.top, M.bar, 0.5, 'alternatives sidebar from under the bar');
    near(a.width, M.sidebarWidth, 0.5, 'alternatives sidebar width');
    near(a.top + a.height, VIEWPORT.height, 0.5, 'alternatives sidebar to the foot of the window');
    assert.equal(a.bg, M.sidebar, 'alternatives sidebar background');
    near(a.column, M.columnLeft, 1, 'the column does not move for the alternatives');
    assert.deepEqual(a.inks, [M.dimmed, M.body, M.dimmed, M.dimmed], 'the rest of the page steps back while the takes are open');
    assert.ok(a.dotsBelow, 'the takes dots sit under the word');
    near(a.dotsCentred, 0, 1.5, 'the takes dots are centred under the word');
    assert.deepEqual(s.errors, []);
  } finally {
    await s.context.close();
  }
});

test('Midnight blue: the right-click menu is dark, in the writing face, 31 px a row', async function () {
  var s = await openSample('jason-midnight');
  try {
    var box = await s.page.locator('.wo-block[data-type="p"] .wo-editable').first().boundingBox();
    await s.page.mouse.click(box.x + 40, box.y + 10, { button: 'right' });
    await s.page.waitForSelector('#contextMenu:not(.wo-hidden)');
    var m = await s.page.evaluate(function () {
      var menu = document.getElementById('contextMenu');
      var item = Array.prototype.find.call(menu.querySelectorAll('.wo-menu-item'), function (n) { return n.offsetParent; });
      var cs = getComputedStyle(item);
      return { bg: getComputedStyle(menu).backgroundColor, size: parseFloat(cs.fontSize), family: cs.fontFamily, height: item.getBoundingClientRect().height };
    });
    assert.equal(m.bg, M.menu, 'menu background');
    assert.equal(m.size, M.menuItemFont, 'menu item size');
    assert.match(m.family, /^"IBM Plex Mono"/, 'menu items in the writing face');
    near(m.height, M.menuRow, 0.5, 'menu row height');
  } finally {
    await s.context.close();
  }
});

/** Into focus mode, where the page is the reference's: no toolbar, the count line at the top left. */
async function focusMode(page) {
  await page.click('#chromeToggleBtn');
  await page.waitForSelector('#minimalHud:not(.wo-hidden)');
}

function textBox(page, selector) {
  return page.evaluate(function (sel) {
    var node = document.querySelector(sel);
    var range = document.createRange();
    range.selectNodeContents(node);
    var r = range.getBoundingClientRect();
    var cs = getComputedStyle(node);
    return { left: r.left, top: r.top, mid: (r.top + r.bottom) / 2, width: r.width, height: r.height, size: parseFloat(cs.fontSize), color: cs.color, text: node.textContent };
  }, selector);
}

function titleLineTop(page) {
  return page.evaluate(function () { return document.querySelector('.wo-block[data-type="h1"] .wo-editable').getBoundingClientRect().top; });
}

test('Midnight blue in focus mode: the count line at the top left, the draft\'s or the selection\'s', async function () {
  var s = await openSample('jason-midnight');
  try {
    await focusMode(s.page);
    var stats = await s.page.evaluate(function () { return window.WriteOnCore.computeDocumentStats(window.WriteOnApp.getDoc()); });
    var line = await textBox(s.page, '#minCountText');
    assert.equal(line.text, stats.activeWords + ' words ' + stats.activeChars + ' chars');
    assert.equal(line.color, M.countInk, 'count line ink');
    assert.equal(line.size, M.countSize, 'count line size');
    near(line.left, M.countLeft, 1, 'count line left');
    near(line.mid, M.countMid, 1.5, 'count line height on the page');
    var others = await s.page.evaluate(function () {
      return ['minWordsText', 'minSessionTime', 'minWordsAdded', 'minSavedText'].filter(function (id) { return document.getElementById(id).getClientRects().length; });
    });
    assert.deepEqual(others, [], 'only the count line shows at the top');

    await s.page.evaluate(function () {
      var text = document.querySelector('.wo-block[data-type="p"] .wo-editable').firstChild;
      var range = document.createRange();
      range.setStart(text, 2);
      range.setEnd(text, 8);
      var sel = window.getSelection();
      sel.removeAllRanges();
      sel.addRange(range);
    });
    await s.page.waitForFunction(function () { return /selected$/.test(document.getElementById('minCountText').textContent); });
    assert.equal((await textBox(s.page, '#minCountText')).text, '1 word 6 chars selected');
    await s.page.evaluate(function () { window.getSelection().removeAllRanges(); });
    await s.page.waitForFunction(function () { return !/selected$/.test(document.getElementById('minCountText').textContent); });

    var lab = await s.page.evaluate(function () {
      var b = document.getElementById('minLabBtn');
      var r = b.getBoundingClientRect();
      var cs = getComputedStyle(b);
      return { width: r.width, height: r.height, cx: (r.left + r.right) / 2, cy: (r.top + r.bottom) / 2, border: cs.borderTopStyle, transform: cs.textTransform, dock: getComputedStyle(document.getElementById('minDock')).backgroundColor };
    });
    near(lab.width, M.lab.width, 1, 'LAB width');
    near(lab.height, M.lab.height, 1, 'LAB height');
    near(lab.cx, M.lab.centreX, 1, 'LAB centred under the page');
    near(lab.cy, M.lab.centreY, 1.5, 'LAB at the foot');
    assert.equal(lab.border, 'dashed', 'LAB is a dashed box');
    assert.equal(lab.transform, 'uppercase', 'LAB in capitals');
    assert.equal(lab.dock, 'rgba(0, 0, 0, 0)', 'the foot has no bar behind it');
    assert.deepEqual(s.errors, []);
  } finally {
    await s.context.close();
  }
});

test('Midnight blue: a word\'s takes are a plain list of words, level with the title', async function () {
  var s = await openSample('jason-midnight');
  try {
    await focusMode(s.page);
    await s.page.evaluate(function () {
      var doc = window.WriteOnApp.getDoc();
      doc.blocks[1].variants = ['A garden log is the {cheapest || humblest || plainest || most patient} tool a grower owns.'];
      window.WriteOnApp.switchDraft(doc.id);
    });
    await s.page.click('.wo-alt');
    await s.page.waitForSelector('#altPopover:not(.wo-hidden)');
    var top = await titleLineTop(s.page);
    var t = await s.page.evaluate(function () {
      var rows = Array.prototype.slice.call(document.querySelectorAll('#altOptionsList .wo-alt-option-row'));
      var tab = document.getElementById('altTabWord');
      var range = document.createRange();
      range.selectNodeContents(tab);
      var tr = range.getBoundingClientRect();
      var shown = function (sel) { return Array.prototype.filter.call(document.querySelectorAll(sel), function (n) { return n.getClientRects().length; }).length; };
      return {
        mids: rows.map(function (r) { var b = r.getBoundingClientRect(); return (b.top + b.bottom) / 2; }),
        sizes: rows.map(function (r) { return parseFloat(getComputedStyle(r.querySelector('.wo-alt-option-input')).fontSize); }),
        words: rows.map(function (r) { return r.querySelector('.wo-alt-option-input').value; }),
        context: shown('#altOptionsList .wo-alt-context'),
        labels: shown('#altOptionsList .wo-alt-prov'),
        tabMid: (tr.top + tr.bottom) / 2,
        title: shown('#altPopoverTitle')
      };
    });
    assert.deepEqual(t.words, ['cheapest', 'humblest', 'plainest', 'most patient']);
    assert.equal(t.context, 0, 'the words around the take are not shown');
    assert.equal(t.labels, 0, 'no source labels');
    assert.equal(t.title, 0, 'no count heading above the list');
    t.sizes.forEach(function (size) { assert.equal(size, M.takeSize, 'take size'); });
    for (var i = 1; i < t.mids.length; i += 1) near(t.mids[i] - t.mids[i - 1], M.takeRow, 0.5, 'take row pitch');
    near(t.mids[0] - top, M.firstTakeMid, 2, 'the first take beside the first line');
    near(t.tabMid - top, M.headingMid, 2, 'the tabs level with the title');
    assert.deepEqual(s.errors, []);
  } finally {
    await s.context.close();
  }
});

test('Midnight blue: Overflow cards are plain text, three blank lines apart, their actions on hover', async function () {
  var s = await openSample('jason-midnight');
  try {
    await focusMode(s.page);
    await s.page.evaluate(function () {
      var doc = window.WriteOnApp.getDoc();
      doc.overflow = [
        { id: 'o1', text: 'Seed packets keep better in a tin than a drawer, and the dates on them are worth copying into the log.' },
        { id: 'o2', text: 'A frost date is a guess with a long memory behind it.' }
      ];
      window.WriteOnApp.switchDraft(doc.id);
      document.getElementById('minOverflowBtn').click();
    });
    await s.page.waitForSelector('#overflowDrawer:not(.wo-hidden)');
    var top = await titleLineTop(s.page);
    var o = await s.page.evaluate(function () {
      var cards = document.querySelectorAll('#overflowList .wo-card');
      var text = cards[0].querySelector('.wo-card-text');
      var cs = getComputedStyle(text);
      var h = document.querySelector('#overflowDrawer .wo-overflow-title');
      var range = document.createRange();
      range.selectNodeContents(h);
      var hr = range.getBoundingClientRect();
      var visible = function (n) { return n.getClientRects().length > 0 && getComputedStyle(n).opacity !== '0'; };
      return {
        size: parseFloat(cs.fontSize), line: parseFloat(cs.lineHeight), color: cs.color, cardTop: text.getBoundingClientRect().top,
        gap: cards[1].querySelector('.wo-card-text').getBoundingClientRect().top - text.getBoundingClientRect().bottom,
        headingMid: (hr.top + hr.bottom) / 2,
        noteTop: document.getElementById('overflowAddForm').getBoundingClientRect().top,
        noteBottom: document.getElementById('overflowAddForm').getBoundingClientRect().bottom,
        headingBottom: hr.bottom,
        actions: visible(cards[0].querySelector('.wo-card-actions')),
        sub: visible(document.querySelector('#overflowDrawer .wo-drawer-sub')),
        squiggle: visible(document.querySelector('#overflowDrawer .wo-overflow-squiggle'))
      };
    });
    assert.equal(o.size, M.cardSize, 'card text size');
    near(o.line, M.cardLine, 0.1, 'card line');
    assert.equal(o.color, M.body, 'cards in the body ink');
    // U2: "Write a note…" sits between the heading and the cards (the owner types into Overflow here
    // on the phone), so the first card is under the box rather than 31.5 px under the title line.
    assert.ok(o.noteTop >= o.headingBottom && o.noteTop - o.headingBottom <= 24, '"Write a note…" just under the heading: ' + JSON.stringify(o));
    assert.ok(o.cardTop >= o.noteBottom, 'the first card under it');
    near(o.gap, M.cardGap, 1, 'three blank lines between cards');
    near(o.headingMid - top, M.headingMid, 2, 'the heading level with the title');
    assert.equal(o.actions, false, 'a card\'s actions wait for the pointer');
    assert.equal(o.sub, false, 'no description under the heading');
    assert.equal(o.squiggle, false, 'no squiggle under the heading');

    await s.page.hover('#overflowList .wo-card .wo-card-text');
    var shown = await s.page.evaluate(function () { return getComputedStyle(document.querySelector('#overflowList .wo-card-actions')).opacity; });
    assert.equal(shown, '1', 'hovering a card shows its actions');
    await s.page.mouse.move(774, 600);
    await s.page.focus('#overflowList .wo-card .wo-card-actions .wo-btn');
    shown = await s.page.evaluate(function () { return getComputedStyle(document.querySelector('#overflowList .wo-card-actions')).opacity; });
    assert.equal(shown, '1', 'the keyboard reaches a card\'s actions too');
    assert.deepEqual(s.errors, []);
  } finally {
    await s.context.close();
  }
});

test('Midnight blue: Overflow is "Write a note…" and the cards; "notes" on the hint line brings up the margin notes', async function () {
  var s = await openSample('jason-midnight');
  try {
    await focusMode(s.page);
    await s.page.evaluate(function () {
      var doc = window.WriteOnApp.getDoc();
      doc.overflow = [{ id: 'o1', text: 'A frost date is a guess with a long memory behind it.' }];
      window.WriteOnApp.switchDraft(doc.id);
      document.getElementById('minOverflowBtn').click();
    });
    await s.page.waitForSelector('#overflowDrawer:not(.wo-hidden)');
    var parts = function () { return box(s.page, '#overflowAddForm, #overflowDrawer .wo-overflow-scratch-wrap'); };
    var first = await parts();
    assert.deepEqual(first.map(function (p) { return p.shown; }), [true, false], '"Write a note…" shows at first (U2), the margin notes wait');
    assert.ok(first[0].bottom <= (await box(s.page, '#overflowList .wo-card'))[0].top, '"Write a note…" above the cards');
    var hint = await textBox(s.page, '#overflowDrawer .wo-mid-hint');
    near(hint.left, M.overflowHintLeft, 1, 'the hint stays where it was measured');
    var btn = (await box(s.page, '#overflowExtrasBtn'))[0];
    assert.ok(btn.shown);
    assert.equal(btn.size, M.hintSize, 'in the hint\'s size');
    assert.equal(btn.color, M.muted, 'and its ink');

    await s.page.click('#overflowExtrasBtn');
    var shown = await parts();
    assert.deepEqual(shown.map(function (p) { return p.shown; }), [true, true], '"notes" brings the margin notes up');
    var card = (await box(s.page, '#overflowList .wo-card'))[0];
    assert.ok(shown[1].top >= card.bottom, 'the margin notes under the cards');
    assert.equal((await box(s.page, '#overflowExtrasBtn'))[0].color, M.accent, 'lit while they are up');
    assert.equal(await s.page.evaluate(function () { return document.activeElement.id; }), 'overflowInput');
    await s.page.keyboard.type('Beans after the last frost.');
    await s.page.click('#overflowAddForm button[type="submit"]');
    assert.equal(await s.page.evaluate(function () { return window.WriteOnApp.getDoc().overflow[0].text; }), 'Beans after the last frost.');
    assert.deepEqual(s.errors, []);
  } finally {
    await s.context.close();
  }
});

/** A text node's glyph box (its range), for the element matched by selector. */
function rangeBox(page, selector) {
  return page.evaluate(function (sel) {
    var node = document.querySelector(sel);
    var range = document.createRange();
    range.selectNodeContents(node);
    var r = range.getBoundingClientRect();
    var cs = getComputedStyle(node);
    return { left: r.left, mid: (r.top + r.bottom) / 2, family: cs.fontFamily, size: parseFloat(cs.fontSize), color: cs.color, text: node.textContent.trim(), shown: node.getClientRects().length > 0 };
  }, selector);
}

async function openTakes(page) {
  await page.evaluate(function () {
    var doc = window.WriteOnApp.getDoc();
    doc.blocks[1].variants = ['A garden log is the {cheapest || humblest || plainest || most patient} tool a grower owns.'];
    window.WriteOnApp.switchDraft(doc.id);
  });
  await page.click('.wo-alt');
  await page.waitForSelector('#altPopover:not(.wo-hidden)');
  // The tabs are in Caveat, which loads on first use: its line is 2 px taller than the fallback's,
  // so measure once it has loaded, or the list can move between two measurements (slice 15f).
  await page.evaluate(function () { return document.fonts.ready.then(function () { return true; }); });
}

test('Midnight blue: the sidebar headings are handwritten, Caveat at 28 px and the tabs at 24 px, embedded', async function () {
  var s = await openSample('jason-midnight');
  try {
    await focusMode(s.page);
    await openTakes(s.page);
    var loaded = await s.page.evaluate(function () {
      return document.fonts.load('20px Caveat').then(function (faces) { return faces.length > 0 && document.fonts.check('20px Caveat'); });
    });
    assert.equal(loaded, true, 'Caveat is embedded and loads without the network');
    var tabs = [];
    for (var id of ['#altTabWord', '#altTabSentence', '#altTabParagraph']) tabs.push(await rangeBox(s.page, id));
    tabs.forEach(function (t, i) {
      assert.match(t.family, /^Caveat\b/, t.text + ' in Caveat');
      assert.equal(t.size, M.tabSize, t.text + ' size');
      near(t.left, M.tabLefts[i], 2, t.text + ' left');
    });
    assert.equal(tabs[0].color, M.accent, 'the open tab in the accent');
    assert.equal(tabs[1].color, M.muted, 'the others muted');

    await s.page.evaluate(function () { document.getElementById('minOverflowBtn').click(); });
    await s.page.waitForSelector('#overflowDrawer:not(.wo-hidden)');
    var h = await rangeBox(s.page, '#overflowDrawer .wo-overflow-title');
    assert.match(h.family, /^Caveat\b/, 'Overflow in Caveat');
    assert.equal(h.size, M.headingSize, 'Overflow heading size');
    assert.equal(h.color, M.accent, 'Overflow heading in the accent');
    near(h.left, M.overflowHeadingLeft, 2, 'Overflow heading left');
    assert.deepEqual(s.errors, []);
  } finally {
    await s.context.close();
  }
});

test('Midnight blue: the sidebars end with short hints, and the count line shows over the takes', async function () {
  var s = await openSample('jason-midnight');
  try {
    await focusMode(s.page);
    await openTakes(s.page);
    var hint = await rangeBox(s.page, '#altPopover .wo-mid-hint');
    assert.equal(hint.text, 'return adds · esc closes');
    assert.equal(hint.size, M.hintSize, 'hint size');
    assert.equal(hint.color, M.muted, 'hint ink');
    near(hint.left, M.takesHintLeft, 1.5, 'takes hint left');
    near(hint.mid, M.hintMid, 1.5, 'takes hint height');
    assert.equal((await rangeBox(s.page, '#altKeys')).shown, false, 'Write_On\'s key list gives way to the hint');

    var over = await s.page.evaluate(function (m) {
      var r = document.getElementById('minCountText').getBoundingClientRect();
      var hit = document.elementFromPoint(r.left + 10, m);
      return Boolean(hit && hit.closest('#minCountText'));
    }, M.countMid);
    assert.equal(over, true, 'the count line is over the open takes sidebar');

    await s.page.keyboard.press('Escape');
    await s.page.evaluate(function () { document.getElementById('minOverflowBtn').click(); });
    await s.page.waitForSelector('#overflowDrawer:not(.wo-hidden)');
    hint = await rangeBox(s.page, '#overflowDrawer .wo-mid-hint');
    assert.equal(hint.text, 'drag into the page to use · notes', 'the hint, then "notes" (slice 15f)');
    assert.equal(hint.size, M.hintSize);
    assert.equal(hint.color, M.muted);
    near(hint.left, M.overflowHintLeft, 1.5, 'Overflow hint left');
    near(hint.mid, M.hintMid, 1.5, 'Overflow hint height');
    assert.deepEqual(s.errors, []);
  } finally {
    await s.context.close();
  }
});

test('Midnight blue in focus mode: his icons, where his are, in his inks', async function () {
  var s = await openSample('jason-midnight');
  try {
    await focusMode(s.page);
    var boxes = await s.page.evaluate(function (ids) {
      var out = {};
      ids.forEach(function (id) {
        var b = document.getElementById(id);
        var svg = b.querySelector('svg');
        var r = svg.getBoundingClientRect();
        out[id] = { cx: (r.left + r.right) / 2, cy: (r.top + r.bottom) / 2, w: r.width, h: r.height, color: getComputedStyle(b).color, hit: Boolean(document.elementFromPoint((r.left + r.right) / 2, (r.top + r.bottom) / 2).closest('#' + id)) };
      });
      return out;
    }, Object.keys(M.icons));
    Object.keys(M.icons).forEach(function (id) {
      var m = M.icons[id];
      var b = boxes[id];
      near(b.cx, m.cx, 1.5, id + ' centre x');
      near(b.cy, m.cy, 1.5, id + ' centre y');
      near(b.w, m.w, 1, id + ' width');
      near(b.h, m.h, 1, id + ' height');
      assert.equal(b.hit, true, id + ' can be clicked');
    });
    assert.equal(boxes.minSaveBtn.color, M.accent, 'save in the accent');
    assert.equal(boxes.minMarksBtn.color, M.accent, 'the view modes\' dots in the accent');
    ['minSourceBtn', 'minPaletteBtn', 'minOpenBtn', 'minLinkedinBtn', 'minOverflowBtn'].forEach(function (id) {
      assert.equal(boxes[id].color, M.iconInk, id + ' in the icon ink');
    });
    // Slice 16: the dots are the view modes, Write, Edits, Review; the mode's dot is filled.
    var fills = function () {
      return s.page.evaluate(function () {
        return Array.prototype.map.call(document.querySelectorAll('#minMarksBtn .wo-mid-dot'), function (c) { return getComputedStyle(c).fill !== 'none'; });
      });
    };
    assert.deepEqual(await fills(), [true, false, false], 'Midnight starts plain, in Write');
    await s.page.click('#minMarksBtn');
    assert.deepEqual(await fills(), [false, true, false], 'Edits');
    await s.page.click('#minMarksBtn');
    assert.deepEqual(await fills(), [false, false, true], 'Review');
    await s.page.mouse.move(774, 600);
    // XYZ opens Overflow and is lit while it's open; the sidebars' × stay clear of the icons.
    var closeHit = function (id) {
      return s.page.evaluate(function (i) {
        var r = document.getElementById(i).getBoundingClientRect();
        var hit = document.elementFromPoint((r.left + r.right) / 2, (r.top + r.bottom) / 2);
        return Boolean(hit && hit.closest('#' + i));
      }, id);
    };
    await s.page.click('#minOverflowBtn');
    await s.page.waitForSelector('#overflowDrawer:not(.wo-hidden)');
    await s.page.mouse.move(774, 600);
    await s.page.waitForFunction(function (c) { return getComputedStyle(document.getElementById('minOverflowBtn')).color === c; }, M.accent, { timeout: 2000 })
      .catch(function () { assert.fail('XYZ lit while Overflow is open'); });
    assert.equal(await closeHit('closeOverflowBtn'), true, 'Overflow\'s × can be clicked');
    await s.page.click('#closeOverflowBtn');
    await s.page.click('#minLabBtn'); // LAB opens the Lab menu (slice 15e); its head opens the sidebar
    await s.page.click('#labGuideFullBtn');
    await s.page.waitForSelector('#labDrawer:not(.wo-hidden)');
    assert.equal(await closeHit('closeLabBtn'), true, 'the Lab\'s × can be clicked');
    await s.page.click('#closeLabBtn');
    await s.page.click('#minPaletteBtn');
    await s.page.waitForSelector('#commandPalette:not(.wo-hidden)');
    assert.deepEqual(s.errors, []);
  } finally {
    await s.context.close();
  }
});

test('The other themes keep their own look', async function () {
  var s = await openSample('dark');
  try {
    var c = await column(s.page);
    assert.equal(c.bg, 'rgb(22, 21, 19)', 'Dark paper background');
    assert.doesNotMatch(c.family, /IBM Plex Mono/, 'Dark paper keeps its face');
    assert.notEqual(c.selection, M.selection, 'Dark paper keeps its selection');
    await focusMode(s.page);
    var other = await s.page.evaluate(function () {
      var shown = function (sel) { return Array.prototype.filter.call(document.querySelectorAll(sel), function (n) { return n.getClientRects().length; }).length; };
      return { icons: shown('#minMidViews svg, #minMidFoot svg, #minPaletteBtn svg, #minOverflowBtn svg'), hints: shown('.wo-mid-hint'), tab: getComputedStyle(document.getElementById('altTabWord')).fontFamily, palette: shown('#minPaletteKey') };
    });
    assert.equal(other.icons, 0, 'Dark paper has no Midnight icons');
    assert.equal(other.hints, 0, 'Dark paper has no Midnight hints');
    assert.doesNotMatch(other.tab, /Caveat/, 'Dark paper\'s headings keep their face');
    assert.equal(other.palette, 1, 'Dark paper\'s dock keeps its palette key');
  } finally {
    await s.context.close();
  }
});

// Slice 15d, from the frames at 101 and 195 s: who wrote each take, and ghosted text.
var TAKES = {
  markCentreX: 25.75, // both marks, x 49–54 and 43–60 device px
  author: { w: 3, h: 3 }, // a square bullet
  bot: { w: 9, h: 9.5 }, // his robot ("bot point")
  wordLeft: 41, // the word's glyphs start at 82 device px
  ghostInk: [38, 41, 59] // ghosted text's brightest ink: about 13 % of the body ink on the page
};

test('Midnight blue: the takes list marks the author\'s takes with a bullet and suggestions with a robot', async function () {
  var s = await openSample('jason-midnight');
  try {
    await focusMode(s.page);
    await s.page.evaluate(function () {
      var doc = window.WriteOnApp.getDoc();
      doc.blocks[1].variants = ['A garden log is the {cheapest || >humblest || plainest} tool a grower owns.'];
      doc.meta.botOptions = { humblest: 'ai', plainest: 'offline' };
      window.WriteOnApp.switchDraft(doc.id);
    });
    await s.page.click('.wo-alt');
    await s.page.waitForSelector('#altPopover:not(.wo-hidden)');
    var rows = await s.page.evaluate(function () {
      return Array.prototype.map.call(document.querySelectorAll('#altOptionsList .wo-alt-option-row'), function (row) {
        var mark = row.querySelector('.wo-alt-radio');
        var input = row.querySelector('.wo-alt-option-input');
        var m = mark.getBoundingClientRect();
        var i = input.getBoundingClientRect();
        var r = row.getBoundingClientRect();
        var cs = getComputedStyle(mark);
        return {
          source: row.getAttribute('data-source'), w: m.width, h: m.height, cx: m.left + m.width / 2,
          midOff: (m.top + m.bottom) / 2 - (r.top + r.bottom) / 2,
          ink: cs.backgroundColor, masked: (cs.maskImage || cs.webkitMaskImage || 'none') !== 'none',
          wordLeft: i.left + parseFloat(getComputedStyle(input).paddingLeft) + parseFloat(getComputedStyle(input).borderLeftWidth),
          title: mark.title,
          wordInk: getComputedStyle(input).color
        };
      });
    });
    assert.deepEqual(rows.map(function (r) { return r.source; }), ['you', 'ai', 'offline']);
    rows.forEach(function (r) {
      var size = r.source === 'you' ? TAKES.author : TAKES.bot;
      near(r.w, size.w, 0.25, r.source + ' mark width');
      near(r.h, size.h, 0.25, r.source + ' mark height');
      near(r.cx, TAKES.markCentreX, 0.75, r.source + ' mark centre');
      near(r.midOff, 0, 1, r.source + ' mark beside the word');
      near(r.wordLeft, TAKES.wordLeft, 1, r.source + ' word left');
      assert.equal(r.masked, r.source !== 'you', r.source + ': the robot is drawn only for suggestions');
    });
    assert.equal(rows[0].ink, M.iconInk, 'the author\'s bullet in the icon ink');
    assert.equal(rows[1].ink, M.accent, 'the showing take\'s mark in the accent');
    assert.equal(rows[2].ink, M.iconInk);
    assert.deepEqual(rows.map(function (r) { return r.wordInk; }), [M.muted, M.body, M.muted], 'the showing take in the body ink, the rest muted');
    assert.deepEqual(rows.map(function (r) { return r.title; }), ['Written by you', 'Suggested by AI', 'Suggested by the offline generator']);
    assert.deepEqual(s.errors, []);
  } finally {
    await s.context.close();
  }
});

test('Midnight blue: ghosted text and a trim\'s cuts fall to about a tenth of the ink; other themes keep theirs', async function () {
  var s = await openSample('jason-midnight');
  try {
    var ink = await s.page.evaluate(function () {
      var doc = window.WriteOnApp.getDoc();
      doc.blocks[1].variants = ['A garden log is the cheapest tool a grower owns. {~~It costs a notebook.~~}'];
      window.WriteOnApp.switchDraft(doc.id);
      var ghost = document.querySelector('.wo-ghost');
      var cs = getComputedStyle(ghost);
      return { color: cs.color, opacity: parseFloat(cs.opacity) };
    });
    var rgb = ink.color.match(/\d+/g).map(Number);
    var page = [7, 10, 30];
    var seen = rgb.map(function (c, i) { return page[i] + (c - page[i]) * ink.opacity; });
    seen.forEach(function (c, i) { near(c, TAKES.ghostInk[i], 4, 'ghost ink channel ' + i); });
    assert.deepEqual(s.errors, []);
  } finally {
    await s.context.close();
  }
  var d = await openSample('dark');
  try {
    var o = await d.page.evaluate(function () {
      var doc = window.WriteOnApp.getDoc();
      doc.blocks[1].variants = ['A garden log. {~~It costs a notebook.~~}'];
      window.WriteOnApp.switchDraft(doc.id);
      return parseFloat(getComputedStyle(document.querySelector('.wo-ghost')).opacity);
    });
    near(o, 0.58, 0.01, 'Dark paper keeps the ghost visibility setting as it was');
  } finally {
    await d.context.close();
  }
});

// Slice 15e, from the frames at 300 and 318 s (the Lab menu) and 83 to 87 s (a take typed in the
// list). Edges are the panel's rules and the rows' hover bands; text edges are glyph extents.
var LAB_MENU = {
  left: 464, right: 1084, top: 636, bottom: 963, // the panel, its 1 px rule included
  rule: 'rgb(33, 34, 53)',
  bandLeft: 472, bandRight: 1076, // rows are 32.5 px bands, 7 px in
  row: 32.5,
  headTop: 647, // "The Lab guide…", its band
  firstLensTop: 692.5, // six lenses, 32.5 px apart
  textLeft: 481, textSize: 14,
  hintRight: 1066, hintSize: 12,
  trimTop: 902.5, trimHeight: 45, trimsLeft: 479, trimsRight: 1067,
  trimNameSize: 13, trimPctSize: 11
};

function box(page, selector) {
  return page.evaluate(function (sel) {
    return Array.prototype.map.call(document.querySelectorAll(sel), function (node) {
      var r = node.getBoundingClientRect();
      var range = document.createRange();
      range.selectNodeContents(node);
      var t = range.getBoundingClientRect();
      var cs = getComputedStyle(node);
      return {
        left: r.left, right: r.right, top: r.top, bottom: r.bottom, height: r.height,
        textLeft: t.left, textRight: t.right, size: parseFloat(cs.fontSize), color: cs.color, bg: cs.backgroundColor,
        border: cs.borderTopColor, family: cs.fontFamily, shown: node.getClientRects().length > 0
      };
    });
  }, selector);
}

test('Midnight blue in focus mode: LAB opens the Lab as his menu, the trims a row of takes', async function () {
  var s = await openSample('jason-midnight');
  try {
    await focusMode(s.page);
    await s.page.click('#minLabBtn');
    await s.page.waitForSelector('#labGuideOverlay:not(.wo-hidden)');
    assert.equal((await box(s.page, '#labDrawer'))[0].shown, false, 'not the Lab sidebar');

    var panel = (await box(s.page, '#labGuideOverlay'))[0];
    near(panel.left, LAB_MENU.left, 1, 'menu left');
    near(panel.right, LAB_MENU.right, 1, 'menu right');
    near(panel.top, LAB_MENU.top, 1.5, 'menu top');
    near(panel.bottom, LAB_MENU.bottom, 1, 'menu bottom');
    assert.equal(panel.bg, M.menu, 'the menus\' slab');
    assert.equal(panel.border, LAB_MENU.rule, 'the menus\' rule');

    var head = (await box(s.page, '#labGuideFullBtn'))[0];
    near(head.top, LAB_MENU.headTop, 1, 'head row top');
    near(head.height, LAB_MENU.row, 0.5, 'head row height');
    near(head.left, LAB_MENU.bandLeft, 1, 'head band left');
    near(head.right, LAB_MENU.bandRight, 1, 'head band right');
    assert.match(head.family, /^"IBM Plex Mono"/);
    var headText = await textBox(s.page, '#labGuideFullBtn');
    near(headText.left, LAB_MENU.textLeft, 1.5, 'head text left');
    assert.equal(headText.size, LAB_MENU.textSize);
    assert.equal(headText.color, M.body);
    var hint = (await box(s.page, '#labGuideFullBtn small'))[0];
    near(hint.textRight, LAB_MENU.hintRight, 2, 'hint right edge');
    assert.equal(hint.size, LAB_MENU.hintSize);
    assert.equal(hint.color, M.muted);
    var hidden = await box(s.page, '#labGuideOverlay .wo-lab-guide-head > :not(#labGuideFullBtn)');
    assert.deepEqual(hidden.map(function (h) { return h.shown; }), [false, false, false], 'Write_On\'s title, line and × give way');

    var lenses = await box(s.page, '#labGuideOverlay .wo-guide-check');
    assert.equal(lenses.length, 6);
    lenses.forEach(function (l, i) {
      near(l.top, LAB_MENU.firstLensTop + i * LAB_MENU.row, 1, 'lens ' + i + ' top');
      near(l.height, LAB_MENU.row, 0.5, 'lens ' + i + ' height');
      near(l.left, LAB_MENU.bandLeft, 1, 'lens ' + i + ' band left');
      assert.equal(l.size, LAB_MENU.textSize);
      assert.equal(l.color, M.body);
    });
    near((await textBox(s.page, '#labGuideOverlay .wo-guide-check span')).left, LAB_MENU.textLeft, 1.5, 'lens text left');

    var trims = await box(s.page, '#labGuideOverlay .js-guide-trim');
    assert.equal(trims.length, 5);
    trims.forEach(function (t, i) {
      near(t.top, LAB_MENU.trimTop, 1, 'trim ' + i + ' top');
      near(t.height, LAB_MENU.trimHeight, 1, 'trim ' + i + ' height');
    });
    near(trims[0].left, LAB_MENU.trimsLeft, 1.5, 'first trim left');
    near(trims[4].right, LAB_MENU.trimsRight, 1.5, 'last trim right');
    assert.equal(trims[0].border, M.accent, 'the original, on the page, outlined in the accent');
    assert.equal(trims[1].border, LAB_MENU.rule);
    var names = await box(s.page, '#labGuideOverlay .wo-guide-trim-name');
    var pcts = await box(s.page, '#labGuideOverlay .wo-guide-trim-pct');
    assert.equal(names[0].color, M.accent);
    assert.equal(names[1].color, M.body);
    assert.equal(names[1].size, LAB_MENU.trimNameSize);
    assert.equal(pcts[0].size, LAB_MENU.trimPctSize);
    assert.equal(pcts[0].color, M.muted);
    assert.ok(pcts[0].top > names[1].bottom - 1, 'the cut under the name');
    assert.deepEqual(s.errors, []);
  } finally {
    await s.context.close();
  }
});

test('Midnight blue: a take is typed in the list\'s last row; Keep, Blind A/B and More leave the sidebar', async function () {
  var s = await openSample('jason-midnight');
  try {
    await focusMode(s.page);
    await openTakes(s.page);
    var rows = await box(s.page, '#altOptionsList .wo-alt-option-row');
    var add = (await box(s.page, '#altAddForm'))[0];
    near(add.top, rows[rows.length - 1].bottom, 0.5, 'the typing row follows the last take');
    near(add.height, M.takeRow, 0.25, 'on the takes\' pitch');
    var row = await s.page.evaluate(function () {
      var input = document.getElementById('altNewInput');
      var cs = getComputedStyle(input);
      var mark = getComputedStyle(document.getElementById('altAddForm'), '::before');
      return {
        wordLeft: input.getBoundingClientRect().left + parseFloat(cs.paddingLeft) + parseFloat(cs.borderLeftWidth),
        size: parseFloat(cs.fontSize), color: cs.color, border: cs.borderTopStyle, bg: cs.backgroundColor,
        markW: parseFloat(mark.width), markH: parseFloat(mark.height), mark: mark.backgroundColor
      };
    });
    near(row.wordLeft, TAKES.wordLeft, 1, 'typed word left');
    assert.equal(row.size, M.takeSize);
    assert.equal(row.color, M.body);
    assert.equal(row.border, 'none', 'no box');
    assert.equal(row.bg, 'rgba(0, 0, 0, 0)');
    assert.equal(row.markW, TAKES.author.w, 'the author\'s bullet');
    assert.equal(row.markH, TAKES.author.h);
    assert.equal(row.mark, M.iconInk);

    var gone = await box(s.page, '#altAddForm button, #altSettleBtn, #altBlindSettleBtn, #altMoreBtn');
    assert.deepEqual(gone.map(function (g) { return g.shown; }), [false, false, false, false, false], 'Add, ?? Suggest, Keep, Blind A/B and More leave');

    await s.page.click('#altNewInput');
    assert.equal(await s.page.evaluate(function () { return getComputedStyle(document.getElementById('altAddForm'), '::before').backgroundColor; }), M.accent, 'typing, the bullet is lit');
    await s.page.keyboard.type('thriftiest');
    await s.page.keyboard.press('Enter');
    var after = await s.page.evaluate(function () {
      return Array.prototype.map.call(document.querySelectorAll('#altOptionsList .wo-alt-option-row'), function (r) {
        return r.querySelector('.wo-alt-option-input').value + ':' + r.getAttribute('data-source') + (r.classList.contains('is-active') ? ':showing' : '');
      });
    });
    assert.equal(after[after.length - 1], 'thriftiest:you:showing', 'Return adds the author\'s take, showing on the page');
    assert.match(await s.page.evaluate(function () { return document.querySelectorAll('.wo-block .wo-editable')[1].textContent; }), /the thriftiest/);
    assert.deepEqual(s.errors, []);
  } finally {
    await s.context.close();
  }
});

test('Midnight blue: a take shows on the page as it is typed, and is added only on Return', async function () {
  var s = await openSample('jason-midnight', 'edits');
  try {
    await focusMode(s.page);
    await openTakes(s.page);
    var before = await s.page.evaluate(function () { return window.WriteOnCore.serializeWorkingMarkdown(window.WriteOnApp.getDoc()); });
    var word = (await box(s.page, '.wo-block .wo-alt .wo-alt-label'))[0];
    await s.page.click('#altNewInput');
    await s.page.keyboard.type('thrifti');
    var typed = await s.page.evaluate(function () {
      return {
        page: document.querySelector('.wo-block .wo-alt .wo-alt-label').textContent,
        rows: document.querySelectorAll('#altOptionsList .wo-alt-option-row').length,
        md: window.WriteOnCore.serializeWorkingMarkdown(window.WriteOnApp.getDoc())
      };
    });
    assert.equal(typed.page, 'thrifti', 'the page shows the take being typed');
    assert.equal(typed.rows, 4, 'no take yet');
    assert.equal(typed.md, before, 'the draft is unchanged');
    var shown = (await box(s.page, '.wo-block .wo-alt .wo-alt-label'))[0];
    near(shown.textLeft, word.textLeft, 0.5, 'the typed take sits where the word was');
    near(shown.top, word.top, 0.5, 'on its line');
    assert.equal(shown.color, word.color, 'in the word\'s ink');

    await s.page.keyboard.press('Escape');
    assert.equal(await s.page.evaluate(function () { return document.querySelector('.wo-block .wo-alt .wo-alt-label').textContent; }), 'cheapest', 'Esc puts the showing take back');
    assert.deepEqual(s.errors, []);
  } finally {
    await s.context.close();
  }
});

test('Midnight blue: a paragraph\'s take typed in the list shows in the paragraph\'s place', async function () {
  var s = await openSample('jason-midnight', 'edits');
  try {
    await focusMode(s.page);
    await s.page.evaluate(function () {
      var doc = window.WriteOnApp.getDoc();
      doc.blocks[2].variants.push('Write the facts first.');
      window.WriteOnApp.switchDraft(doc.id);
    });
    var para = (await box(s.page, '.wo-block .wo-editable'))[2];
    await s.page.evaluate(function () { document.querySelectorAll('.wo-gutter-btn.has-alts')[0].click(); });
    await s.page.waitForSelector('#altPopover:not(.wo-hidden)');
    await s.page.click('#altNewInput');
    await s.page.keyboard.type('Facts first, feelings later.');
    var preview = (await box(s.page, '.wo-take-preview'))[0];
    assert.ok(preview && preview.shown, 'the preview shows');
    near(preview.left, para.left, 0.5, 'in the paragraph\'s column');
    near(preview.top, para.top, 0.5, 'at the paragraph\'s top');
    assert.equal(preview.size, para.size);
    assert.equal(preview.color, para.color);
    assert.equal(preview.family, para.family);
    assert.equal(await s.page.evaluate(function () { return document.querySelector('.wo-take-preview').textContent; }), 'Facts first, feelings later.');
    await s.page.keyboard.press('Enter');
    var after = await s.page.evaluate(function () {
      return { preview: document.querySelectorAll('.wo-take-preview').length, text: document.querySelectorAll('.wo-block .wo-editable')[2].textContent };
    });
    assert.deepEqual(after, { preview: 0, text: 'Facts first, feelings later.' }, 'Return adds it, showing');
    assert.deepEqual(s.errors, []);
  } finally {
    await s.context.close();
  }
});

test('The other themes keep the Lab guide and the takes\' buttons as they were', async function () {
  var s = await openSample('dark');
  try {
    // "?? Suggest" is offered only when it has a take (writing help item 6, the owner's decision of
    // 13 December 2026): offline there is no synonym for "cheapest", so an AI provider is set up.
    await s.page.evaluate(function () {
      var settings = window.WriteOnApp.getState().settings;
      settings.provider = 'openai';
      settings.apiKey = 'sk-takes-buttons-test';
    });
    await openTakes(s.page);
    var kept = await box(s.page, '#altAddForm button, #altSettleBtn, #altBlindSettleBtn, #altMoreBtn');
    assert.deepEqual(kept.map(function (g) { return g.shown; }), [true, true, true, true, true]);
    await s.page.keyboard.press('Escape');
    await focusMode(s.page);
    await s.page.click('#minLabBtn');
    await s.page.waitForSelector('#labDrawer:not(.wo-hidden)');
    await s.page.evaluate(function () { window.WriteOnApp.openLabGuideOverlay(true); });
    assert.equal((await box(s.page, '#labGuideFullBtn'))[0].shown, false, 'no Midnight head row');
    assert.equal((await box(s.page, '#closeLabGuideBtn'))[0].shown, true);
  } finally {
    await s.context.close();
  }
});
