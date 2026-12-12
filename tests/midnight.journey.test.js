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
  menuRow: 31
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
  browser = await chromium.launch({ executablePath: process.env.WRITE_ON_CHROMIUM || undefined });
});

test.after(async function () {
  if (browser) await browser.close();
  if (server) server.close();
});

/** The sample in a theme chosen as a person chooses it, from Settings > Appearance. */
async function openSample(theme) {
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
  }, { s: SAMPLE, theme: theme });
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
    assert.equal(c.titleSize, M.fontSize, 'the title is the body size');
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
  var s = await openSample('jason-midnight');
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

test('The other themes keep their own look', async function () {
  var s = await openSample('dark');
  try {
    var c = await column(s.page);
    assert.equal(c.bg, 'rgb(22, 21, 19)', 'Dark paper background');
    assert.doesNotMatch(c.family, /IBM Plex Mono/, 'Dark paper keeps its face');
    assert.notEqual(c.selection, M.selection, 'Dark paper keeps its selection');
  } finally {
    await s.context.close();
  }
});
