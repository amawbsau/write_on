'use strict';

// Slice DR1 (issue #21, the design review of 14 December; findings 2, 12 and 16): on the iPad held
// upright (641 to 960 px) no side panel covers the text, in any theme (the owner's U9 decision, "no
// text may sit under the panel", at every width where a panel sits beside the page); on a phone a
// problem's words stay whole in the top bar; and the bars don't jump as the app starts.
var test = require('node:test');
var assert = require('node:assert/strict');
var fs = require('node:fs');
var http = require('node:http');
var path = require('node:path');
var chromium = require('playwright').chromium;
var withoutTour = require('./helpers/no-tour.js').withoutTour;

var HTML = path.resolve(__dirname, '..', 'write_on.html');
var THEMES = ['light', 'dark', 'jason-midnight', 'gwilym-light', 'gwilym-dark'];
var UPRIGHT = [{ width: 820, height: 1180 }, { width: 900, height: 1200 }];
var PHONE = { width: 390, height: 844 };
var PANELS = [
  { name: 'the Lab', id: 'labDrawer', toggle: 'toggleLabDrawer' },
  { name: 'Overflow', id: 'overflowDrawer', toggle: 'toggleOverflowDrawer' },
  { name: 'the Outline', id: 'outlineDrawer', toggle: 'toggleOutlineDrawer' }
];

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

/** The app by touch in theme at viewport, page errors collected; options.beforeLoad runs first. */
async function openIn(theme, viewport, options) {
  var context = await browser.newContext({ viewport: viewport, hasTouch: true, isMobile: true });
  var page = await context.newPage();
  var errors = [];
  page.on('pageerror', function (err) { errors.push(err.message); });
  if (theme) {
    await page.addInitScript(function (t) {
      if (!localStorage.getItem('writeon_settings_v1')) localStorage.setItem('writeon_settings_v1', JSON.stringify({ theme: t }));
    }, theme);
  }
  if (options && options.beforeLoad) await page.addInitScript(options.beforeLoad);
  await page.goto(baseUrl);
  await page.waitForSelector('.wo-editable');
  await page.evaluate(function () { return window.WriteOnApp.getState().recoveryReady; });
  return { context: context, page: page, errors: errors };
}

function frames(page) {
  return page.evaluate(function () { return new Promise(function (r) { requestAnimationFrame(function () { requestAnimationFrame(r); }); }); });
}

/** Opens or closes a panel the way its button does, and says where it and every line of text are. */
async function togglePanel(page, panel) {
  await page.evaluate(function (fn) { window.WriteOnApp[fn](); }, panel.toggle);
  await frames(page);
  return page.evaluate(function (id) {
    function box(r) { return { left: r.left, right: r.right, top: r.top, bottom: r.bottom }; }
    var drawer = document.getElementById(id);
    var shown = !drawer.classList.contains('wo-hidden') && drawer.getBoundingClientRect().width > 0;
    var lines = [];
    document.querySelectorAll('#editorContainer .wo-editable').forEach(function (e) {
      var range = document.createRange();
      range.selectNodeContents(e);
      Array.prototype.forEach.call(range.getClientRects(), function (r) { if (r.width > 0) lines.push(box(r)); });
    });
    var editables = Array.prototype.map.call(document.querySelectorAll('#editorContainer .wo-editable'), function (e) {
      return box(e.getBoundingClientRect());
    });
    return {
      drawer: shown ? box(drawer.getBoundingClientRect()) : null,
      lines: lines,
      editables: editables,
      pageFits: document.documentElement.scrollWidth <= window.innerWidth
    };
  }, panel.id);
}

function overlaps(a, b) {
  return a.left < b.right - 0.5 && b.left < a.right - 0.5 && a.top < b.bottom - 0.5 && b.top < a.bottom - 0.5;
}

test('on an iPad held upright, at 820 and 900 px in every theme, no side panel covers the text', async function () {
  for (var s = 0; s < UPRIGHT.length; s += 1) {
    for (var t = 0; t < THEMES.length; t += 1) {
      var opened = await openIn(THEMES[t], UPRIGHT[s]);
      try {
        for (var p = 0; p < PANELS.length; p += 1) {
          var where = PANELS[p].name + ', ' + THEMES[t] + ' at ' + UPRIGHT[s].width;
          var look = await togglePanel(opened.page, PANELS[p]);
          assert.ok(look.drawer, where + ': opens');
          assert.ok(look.lines.length > 0, where + ': text on the page');
          var under = look.editables.filter(function (e) { return overlaps(e, look.drawer); });
          assert.equal(under.length, 0, where + ': ' + under.length + ' paragraphs under the panel (' + JSON.stringify(look.drawer) + ')');
          var lines = look.lines.filter(function (l) { return overlaps(l, look.drawer); });
          assert.equal(lines.length, 0, where + ': ' + lines.length + ' lines under the panel');
          assert.ok(look.drawer.right <= UPRIGHT[s].width + 0.5, where + ': the panel inside the window');
          assert.ok(look.pageFits, where + ': nothing wider than the window');
          var shut = await togglePanel(opened.page, PANELS[p]);
          assert.equal(shut.drawer, null, where + ': closes');
        }
        assert.deepEqual(opened.errors, []);
      } finally {
        await opened.context.close();
      }
    }
  }
});

test('on a phone the panels still take the whole width', async function () {
  var opened = await openIn('light', PHONE);
  try {
    var look = await togglePanel(opened.page, PANELS[0]);
    assert.ok(look.drawer, 'the Lab opens');
    assert.equal(Math.round(look.drawer.left), 0, 'from the left edge');
    assert.equal(Math.round(look.drawer.right), PHONE.width, 'to the right edge');
  } finally {
    await opened.context.close();
  }
});

/** Offline with changes waiting, as the sync says it (Toolbar.saveStatus), then a keystroke shows it. */
async function goOffline(page) {
  await page.evaluate(function () { window.WriteOnApp.getState().syncShown = { status: 'offline', waiting: 2, kept: [] }; });
  await page.click('.wo-block[data-type="p"] .wo-editable');
  await page.keyboard.press('End');
  await page.keyboard.type(' more');
  await page.waitForFunction(function () { return /Offline/.test(document.getElementById('saveStatus').textContent); });
}

test('on a phone, offline, the save status keeps its words whole and the title gives way', async function () {
  for (var t = 0; t < THEMES.length; t += 1) {
    var opened = await openIn(THEMES[t], PHONE);
    try {
      var page = opened.page;
      var calmTitle = await page.$eval('#docTitleInput', function (n) { return n.getBoundingClientRect().width; });
      await goOffline(page);
      var look = await page.evaluate(function () {
        var s = document.getElementById('saveStatus');
        var r = s.getBoundingClientRect();
        var title = document.getElementById('docTitleInput').getBoundingClientRect();
        return { text: s.textContent, scroll: s.scrollWidth, client: s.clientWidth, right: r.right, height: r.height, title: title.width, titleRight: title.right, left: r.left, vw: innerWidth };
      });
      var where = THEMES[t] + ': ' + JSON.stringify(look);
      assert.equal(look.text, 'Offline: changes waiting');
      assert.ok(look.scroll <= look.client, 'the words whole, not cut: ' + where);
      assert.ok(look.right <= look.vw, 'inside the screen: ' + where);
      assert.ok(look.height >= 44, 'a 44 px target: ' + where);
      assert.ok(look.titleRight <= look.left + 0.5, 'the title ends before the status: ' + where);
      assert.ok(look.title < calmTitle, 'the title gave way: ' + where + ' was ' + calmTitle);
      assert.ok(look.title >= 44, 'the title still there to tap: ' + where);
      assert.deepEqual(opened.errors, []);
    } finally {
      await opened.context.close();
    }
  }
});

// Every shift counts: Chromium's phone emulation marks the first one as after input, though none was.
test('on a phone the bars and the title row do not jump as the app starts (layout shift under 0.1)', async function () {
  var firstOpen = [null].concat(THEMES);
  for (var t = 0; t < firstOpen.length; t += 1) {
    var opened = await openIn(firstOpen[t], PHONE, {
      beforeLoad: function () {
        window.__shifts = [];
        new PerformanceObserver(function (list) {
          list.getEntries().forEach(function (e) {
            window.__shifts.push({ value: e.value, nodes: (e.sources || []).map(function (s) { return s.node && (s.node.id || s.node.className || s.node.nodeName); }) });
          });
        }).observe({ type: 'layout-shift', buffered: true });
      }
    });
    try {
      await opened.page.waitForTimeout(600);
      var shifts = await opened.page.evaluate(function () { return window.__shifts; });
      var total = shifts.reduce(function (sum, e) { return sum + e.value; }, 0);
      assert.ok(total < 0.1, (firstOpen[t] || 'first open') + ': layout shift ' + total.toFixed(3) + ' ' + JSON.stringify(shifts));
    } finally {
      await opened.context.close();
    }
  }
});
