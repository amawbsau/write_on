'use strict';

// The tutorial draft (slice T2 of issue #21's tutorial), in real Chromium. By touch at 390 × 844
// and 820 × 1180 the lessons work as written: tapping the take's word opens its takes and picking
// one changes the page; selecting the marked phrase shows the selection toolbar with Ghost and
// + Take; the paragraph's menu has Sweep to Overflow. In all five themes at 1366 the draft shows
// in Edits with its takes and ghosts, nothing in it under 4.5:1. Offline: open, the Lab and the
// Markdown export all work.
var test = require('node:test');
var assert = require('node:assert/strict');
var fs = require('node:fs');
var http = require('node:http');
var path = require('node:path');
var chromium = require('playwright').chromium;
var withoutTour = require('./helpers/no-tour.js').withoutTour;

var HTML = path.resolve(__dirname, '..', 'write_on.html');
var THEMES = ['light', 'dark', 'jason-midnight', 'gwilym-light', 'gwilym-dark'];
var TOUCH_SIZES = [
  { name: '390 × 844', viewport: { width: 390, height: 844 } },
  { name: '820 × 1180', viewport: { width: 820, height: 1180 } }
];
var WIDE = { width: 1366, height: 768 };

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

async function open(theme, viewport, touch) {
  var context = await browser.newContext({ viewport: viewport, hasTouch: touch, isMobile: touch });
  await context.addInitScript(function (t) {
    if (!localStorage.getItem('writeon_settings_v1')) localStorage.setItem('writeon_settings_v1', JSON.stringify({ theme: t }));
  }, theme);
  var page = await context.newPage();
  var errors = [];
  page.on('pageerror', function (err) { errors.push(err.message); });
  await page.goto(baseUrl);
  await page.waitForFunction(function () { return window.WriteOnApp && document.querySelector('.wo-block'); });
  return { context: context, page: page, errors: errors };
}

/** Wait for the theme's fade and any other transitions to end before reading colours. */
function settled(page) {
  return page.waitForFunction(function () {
    return document.getAnimations().filter(function (a) { return a.playState === 'running'; }).length === 0;
  });
}

/** Open the tutorial draft from Help: More's by touch where More shows, else Tools'. */
async function openTutorial(page, touch) {
  var more = await page.isVisible('#mobileMoreBtn');
  var press = function (sel) { return touch ? page.tap(sel) : page.click(sel); };
  if (more) {
    await press('#mobileMoreBtn');
    await press('#mobileTutorialBtn');
  } else {
    await press('#toolsMenuBtn');
    await press('#menuTutorial');
  }
  await page.waitForFunction(function () { return window.WriteOnApp.getDoc().title === 'Learn Write_On by doing'; });
}

/** The centre of the first visible element matching `selector` that contains `text`. */
function find(page, selector, text) {
  return page.evaluate(function (a) {
    var node = Array.prototype.filter.call(document.querySelectorAll(a.selector), function (n) {
      return n.textContent.indexOf(a.text) !== -1 && n.getClientRects().length > 0;
    })[0];
    if (!node) return null;
    node.scrollIntoView({ block: 'center' });
    var r = node.getBoundingClientRect();
    return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
  }, { selector: selector, text: text });
}

/** Select words in the paragraph that shows them, as a long-press would. */
function selectWords(page, words) {
  return page.evaluate(function (w) {
    var ed = Array.prototype.filter.call(document.querySelectorAll('.wo-editable'), function (e) { return e.textContent.indexOf(w) !== -1; })[0];
    ed.scrollIntoView({ block: 'center' });
    ed.focus();
    var walker = document.createTreeWalker(ed, 4);
    for (var n = walker.nextNode(); n; n = walker.nextNode()) {
      var at = n.nodeValue.indexOf(w);
      if (at === -1) continue;
      var r = document.createRange();
      r.setStart(n, at);
      r.setEnd(n, at + w.length);
      window.getSelection().removeAllRanges();
      window.getSelection().addRange(r);
      return true;
    }
    return false;
  }, words);
}

TOUCH_SIZES.forEach(function (size) {
  test('by touch at ' + size.name + ', the takes, the selection toolbar and the paragraph menu work as the lessons say', async function () {
    var s = await open('light', size.viewport, true);
    try {
      await openTutorial(s.page, true);
      var text = await s.page.evaluate(function () { return document.getElementById('editorContainer').textContent; });
      assert.doesNotMatch(text, /Ctrl|⌘|Alt\+|Shift\+/, 'by touch the lessons name no key');
      assert.match(text, /tap the dotted word/);

      // 1. Tapping the take's word opens its takes; picking another changes the page.
      var word = await find(s.page, '.wo-alt', 'brisk');
      assert.ok(word, 'the take shows in Edits');
      await s.page.touchscreen.tap(word.x, word.y);
      await s.page.waitForSelector('#altPopover:not(.wo-hidden)');
      await s.page.tap('#altOptionsList .wo-alt-option-row:not(.is-active) .wo-alt-radio');
      await s.page.waitForFunction(function () {
        return !/\{quick \|\| >brisk/.test(window.WriteOnApp.getDoc().blocks.map(function (b) { return b.variants.join(); }).join());
      });
      var shown = await s.page.evaluate(function () {
        return Array.prototype.filter.call(document.querySelectorAll('.wo-block'), function (b) { return /The fox made/.test(b.textContent); })[0].textContent;
      });
      assert.doesNotMatch(shown, /made a brisk exit/, 'the page shows the other take');
      await s.page.keyboard.press('Escape');

      // 2. Selecting the marked phrase shows Ghost and + Take.
      assert.ok(await selectWords(s.page, 'on a Friday afternoon'));
      await s.page.waitForSelector('#selectionToolbar:not(.wo-hidden)');
      assert.ok(await s.page.isVisible('#selGhostBtn'), 'Ghost');
      assert.ok(await s.page.isVisible('#selAltBtn'), '+ Take');
      assert.equal((await s.page.textContent('#selAltBtn')).trim(), '+ Take');
      await s.page.tap('#selGhostBtn');
      await s.page.waitForFunction(function () {
        return window.WriteOnApp.getDoc().blocks.some(function (b) { return b.variants[0].indexOf('{~~on a Friday afternoon~~}') !== -1; });
      });

      // 3. The paragraph's menu (⋮ in its margin) has Sweep to Overflow.
      var gutter = await s.page.evaluate(function () {
        var block = Array.prototype.filter.call(document.querySelectorAll('.wo-block'), function (b) { return /This paragraph is spare/.test(b.textContent); })[0];
        block.scrollIntoView({ block: 'center' });
        var btn = block.querySelector('.wo-gutter-btn');
        var r = btn.getBoundingClientRect();
        return { x: r.left + r.width / 2, y: r.top + r.height / 2, shown: btn.getClientRects().length > 0 };
      });
      assert.ok(gutter.shown, 'the paragraph has its ⋮');
      await s.page.touchscreen.tap(gutter.x, gutter.y);
      await s.page.waitForSelector('#blockMenu:not(.wo-hidden)');
      assert.ok(await s.page.isVisible('#blkSweepOverflowBtn'));
      assert.equal((await s.page.textContent('#blkSweepOverflowBtn')).trim(), 'Sweep to Overflow');
      await s.page.tap('#blkSweepOverflowBtn');
      await s.page.waitForFunction(function () { return window.WriteOnApp.getDoc().overflow.length === 2; });
      assert.deepEqual(s.errors, []);
    } finally {
      await s.context.close();
    }
  });
});

test('at 1366, in all five themes, the draft shows its takes and ghosts in Edits, nothing under 4.5:1', async function () {
  for (var t = 0; t < THEMES.length; t += 1) {
    var s = await open(THEMES[t], WIDE, false);
    try {
      await s.page.evaluate(function () { window.WriteOnApp.setViewMode('write'); });
      await openTutorial(s.page, false);
      await settled(s.page);
      var look = await s.page.evaluate(function () {
        function rgba(c) { return (c.match(/[\d.]+/g) || []).map(Number); }
        function lum(c) {
          return rgba(c).slice(0, 3).map(function (v) { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); })
            .reduce(function (sum, v, i) { return sum + v * [0.2126, 0.7152, 0.0722][i]; }, 0);
        }
        function over(top, under) {
          var a = rgba(top);
          var alpha = a.length > 3 ? a[3] : 1;
          var b = rgba(under);
          return 'rgb(' + [0, 1, 2].map(function (i) { return Math.round(a[i] * alpha + b[i] * (1 - alpha)); }).join(',') + ')';
        }
        function background(node) {
          var layers = [];
          for (var n = node; n; n = n.parentElement) {
            var bg = getComputedStyle(n).backgroundColor;
            if (!bg || bg === 'transparent' || /rgba\(.*,\s*0\)$/.test(bg)) continue;
            layers.push(bg);
            if (rgba(bg).length === 3 || rgba(bg)[3] === 1) break;
          }
          var out = 'rgb(255,255,255)';
          for (var i = layers.length - 1; i >= 0; i -= 1) out = over(layers[i], out);
          return out;
        }
        function opacity(node) {
          var o = 1;
          for (var n = node; n; n = n.parentElement) o *= Number(getComputedStyle(n).opacity);
          return o;
        }
        function contrast(node) {
          var bg = background(node);
          var c = rgba(getComputedStyle(node).color);
          var alpha = (c.length > 3 ? c[3] : 1) * opacity(node);
          var fg = over('rgba(' + c.slice(0, 3).join(',') + ',' + alpha + ')', bg);
          var x = lum(fg), y = lum(bg);
          return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
        }
        var low = [];
        var ghostly = 0;
        var walker = document.createTreeWalker(document.getElementById('editorContainer'), 4);
        for (var n = walker.nextNode(); n; n = walker.nextNode()) {
          var holder = n.parentElement;
          if (!n.nodeValue.trim() || !holder.closest('.wo-editable') || !holder.getClientRects().length) continue;
          // Ghosted words are faint by design, in every draft: what ghosting looks like, not the tutorial's text.
          if (holder.closest('.wo-ghost, .is-ghosted')) { ghostly += 1; continue; }
          var ratio = contrast(holder);
          if (ratio < 4.5) low.push(ratio.toFixed(2) + ' ' + holder.className + ': ' + n.nodeValue.trim().slice(0, 30));
        }
        return {
          mode: window.WriteOnApp.getViewMode(),
          takes: document.querySelectorAll('#editorContainer .wo-alt').length,
          ghosts: ghostly,
          low: low
        };
      });
      var where = THEMES[t];
      assert.equal(look.mode, 'edits', where + ': Write turned to Edits');
      assert.ok(look.takes >= 1, where + ': a take shows');
      assert.ok(look.ghosts >= 1, where + ': ghosts show');
      assert.deepEqual(look.low, [], where + ': under 4.5:1');
      assert.deepEqual(s.errors, []);
    } finally {
      await s.context.close();
    }
  }
});

test('offline, it opens, the Lab lists its findings and the Markdown export works', async function () {
  var s = await open('light', WIDE, false);
  try {
    await s.context.setOffline(true);
    await openTutorial(s.page, false);
    await s.page.click('#labToggleBtn');
    await s.page.waitForSelector('#labDrawer:not(.wo-hidden)');
    var findings = await s.page.evaluate(function () {
      var doc = window.WriteOnApp.getDoc();
      var wordy = doc.blocks.filter(function (b) { return /In order to/.test(b.variants[0]); })[0].id;
      return window.WriteOnApp.getState().labReport.findings.filter(function (f) { return f.blockId === wordy; }).length;
    });
    assert.ok(findings >= 1, 'the Lab finds the wordy paragraph');
    // The Lab stays open, as it is after lesson 4: File's menu opens over it.
    await s.page.click('#fileMenuBtn');
    await s.page.click('#menuExportCleanMd');
    await s.page.waitForSelector('#preflightModal:not(.wo-hidden)');
    await s.page.click('#preflightGoBtn');
    await s.page.waitForFunction(function () { return window.WriteOnApp.getLastExport(); });
    var out = await s.page.evaluate(function () { return window.WriteOnApp.getLastExport(); });
    assert.equal(out.kind, 'clean-md');
    assert.doesNotMatch(out.data, /\|\||~~|:::/);
    assert.deepEqual(s.errors, []);
  } finally {
    await s.context.close();
  }
});
