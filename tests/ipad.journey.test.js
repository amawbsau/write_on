'use strict';

// The iPad look (slice 14, docs/reviews/2026-12-11-ui-slices.md): journeys in Chromium at iPad
// sizes, with touch (a coarse pointer and no hover) or a trackpad (a fine pointer), the safe
// areas of a home-screen app, and iPadOS's hardware keyboard. WRITE_ON_CHROMIUM names a Chromium
// binary when Playwright's own build isn't installed.
var test = require('node:test');
var assert = require('node:assert/strict');
var fs = require('node:fs');
var http = require('node:http');
var path = require('node:path');
var chromium = require('playwright').chromium;
var withoutTour = require('./helpers/no-tour.js').withoutTour;

var HTML = path.resolve(__dirname, '..', 'write_on.html');

// iPad Pro 12.9" and iPad Air, both ways up, and the Split View and Slide Over widths.
var IPAD = [
  { name: 'portrait', width: 1024, height: 1366 },
  { name: 'landscape', width: 1366, height: 1024 },
  { name: 'Air portrait', width: 820, height: 1180 },
  { name: 'Air landscape', width: 1180, height: 820 },
  { name: 'Split View 1/2', width: 678, height: 1024 },
  { name: 'Split View 2/3', width: 981, height: 1024 },
  { name: 'Split View 1/3', width: 375, height: 1024 },
  { name: 'Slide Over', width: 320, height: 1024 }
];
// A home-screen app on iPad: the status bar above, the home indicator below.
var SAFE = { top: 24, bottom: 20, left: 0, right: 0 };
var IPAD_UA = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Safari/605.1.15';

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

/**
 * The app at an iPad size. `touch` makes the pointer coarse with no hover; `safe` sets the safe
 * area insets; `ipados` makes the page see iPadOS as Safari reports it (a Mac with touch points).
 */
async function openIpad(viewport, opts) {
  var o = opts || {};
  var context = await browser.newContext({
    viewport: { width: viewport.width, height: viewport.height },
    hasTouch: Boolean(o.touch),
    userAgent: o.ipados ? IPAD_UA : undefined
  });
  if (o.init) await context.addInitScript(o.init);
  if (o.ipados) {
    await context.addInitScript(function () {
      Object.defineProperty(Navigator.prototype, 'platform', { get: function () { return 'MacIntel'; } });
      Object.defineProperty(Navigator.prototype, 'maxTouchPoints', { get: function () { return 5; } });
    });
  }
  var page = await context.newPage();
  if (o.safe) {
    var cdp = await context.newCDPSession(page);
    await cdp.send('Emulation.setSafeAreaInsetsOverride', { insets: o.safe });
  }
  var errors = [];
  page.on('pageerror', function (err) { errors.push(err.message); });
  await page.goto(baseUrl);
  await page.waitForSelector('.wo-editable');
  await page.evaluate(function () { return window.WriteOnApp.getState().recoveryReady; });
  await page.evaluate(function () {
    var doc = window.WriteOnApp.getDoc();
    doc.blocks.push(window.WriteOnCore.createBlock('p', ['A paragraph with its handles']));
    window.WriteOnApp.switchDraft(doc.id);
  });
  return { context: context, page: page, errors: errors };
}

/** Open a place by clicking its control, wherever the layout has put it. */
function clickById(page, id) {
  return page.evaluate(function (i) { document.getElementById(i).click(); }, id);
}

/**
 * The controls a finger can reach (shown, on top where they are, not scrolled out of sight)
 * that fail `bad(rect, viewport)`, as "id left,top,right,bottom". Every scroller is first scrolled
 * to its end, so what sits at the foot of a list or drawer is checked where it stops.
 */
function reachableControls(page, check) {
  return page.evaluate(function (c) {
    // `r` is the control's box; `v` the part of it its scrolling ancestors show (a tab half
    // scrolled in Settings' sideways row on a phone, DR12, is clipped by the row, not the screen).
    var bad = new Function('r', 'W', 'H', 'v', 'return ' + c);
    var W = window.innerWidth;
    var H = window.innerHeight;
    document.querySelectorAll('*').forEach(function (n) {
      if (n.scrollHeight > n.clientHeight + 1 && /auto|scroll/.test(getComputedStyle(n).overflowY)) n.scrollTop = n.scrollHeight;
    });
    function scrolledAway(n, r) {
      for (var p = n.parentElement; p && p !== document.body; p = p.parentElement) {
        var st = getComputedStyle(p);
        if (!/auto|scroll|hidden/.test(st.overflowX + st.overflowY)) continue;
        var pr = p.getBoundingClientRect();
        if (r.bottom <= pr.top + 1 || r.top >= pr.bottom - 1 || r.right <= pr.left + 1 || r.left >= pr.right - 1) return true;
      }
      return false;
    }
    function shownPart(n, r) {
      var v = { left: r.left, top: r.top, right: r.right, bottom: r.bottom };
      for (var p = n.parentElement; p && p !== document.body; p = p.parentElement) {
        var st = getComputedStyle(p);
        var pr = p.getBoundingClientRect();
        if (/auto|scroll/.test(st.overflowX)) { v.left = Math.max(v.left, pr.left); v.right = Math.min(v.right, pr.right); }
        if (/auto|scroll/.test(st.overflowY)) { v.top = Math.max(v.top, pr.top); v.bottom = Math.min(v.bottom, pr.bottom); }
      }
      return v;
    }
    var controls = document.querySelectorAll('button, input, select, textarea, [role="button"], [role="tab"]');
    return Array.prototype.filter.call(controls, function (n) {
      if (!n.checkVisibility({ visibilityProperty: true })) return false;
      var r = n.getBoundingClientRect();
      if (!r.width || !r.height || scrolledAway(n, r)) return false;
      var x = Math.min(W - 1, Math.max(0, r.left + r.width / 2));
      var y = Math.min(H - 1, Math.max(0, r.top + r.height / 2));
      var top = document.elementFromPoint(x, y);
      if (!top || !(top === n || n.contains(top) || top.contains(n))) return false;
      // A control drawn small by touch keeps its 44 px target as an invisible ::after (DR9): its size counts.
      var hit = getComputedStyle(n, '::after');
      var drawn = hit.content === 'none' || hit.position !== 'absolute';
      var size = { width: drawn ? r.width : Math.max(r.width, parseFloat(hit.width) || 0), height: drawn ? r.height : Math.max(r.height, parseFloat(hit.height) || 0) };
      return bad({ left: r.left, top: r.top, right: r.right, bottom: r.bottom, width: size.width, height: size.height }, W, H, shownPart(n, r));
    }).map(function (n) {
      var r = n.getBoundingClientRect();
      return (n.id || n.className) + ' ' + [r.left, r.top, r.right, r.bottom].map(Math.round).join(',');
    });
  }, check);
}

var SMALL = 'r.width < 44 || r.height < 44';
var OUTSIDE_SAFE_AREA = 'v.left < -0.5 || v.right > W + 0.5 || v.top < ' + SAFE.top + ' - 0.5 || v.bottom > H - ' + SAFE.bottom + ' + 0.5';

IPAD.forEach(function (vp) {
  test('iPad ' + vp.name + ' (' + vp.width + ' px), by touch: every control is a 44 px target and nothing is off screen', async function () {
    var s = await openIpad(vp, { touch: true });
    try {
      var p = s.page;
      assert.equal(await p.evaluate(function () { return document.documentElement.scrollWidth; }), vp.width, 'no sideways scroll');
      assert.deepEqual(await reachableControls(p, SMALL + ' || r.left < -0.5 || r.right > W + 0.5'), [], 'on the page');
      if (await p.evaluate(function () { return document.getElementById('mobileMoreBtn').checkVisibility(); })) {
        await clickById(p, 'mobileMoreBtn');
        assert.deepEqual(await reachableControls(p, SMALL + ' || r.right > W + 0.5'), [], 'in More');
        await p.keyboard.press('Escape');
      }
      await clickById(p, 'draftsMenuBtn');
      assert.deepEqual(await reachableControls(p, SMALL + ' || r.right > W + 0.5'), [], 'in the drafts sidebar');
      assert.deepEqual(s.errors, []);
    } finally {
      await s.context.close();
    }
  });
});

// What opens over the page, and how it is opened.
var PLACES = [
  ['the page', null],
  ['the drafts sidebar', function (p) { return clickById(p, 'draftsMenuBtn'); }],
  ['the palette', async function (p) { await p.click('.wo-editable'); await p.keyboard.press('Control+K'); }],
  ['the find bar', async function (p) { await p.click('.wo-editable'); await p.keyboard.press('Control+F'); }],
  ['the Lab', async function (p) { await p.click('.wo-editable'); await p.keyboard.press('Control+Shift+L'); }],
  ['Overflow', async function (p) { await p.click('.wo-editable'); await p.keyboard.press('Control+Shift+D'); }],
  ['Settings', function (p) { return clickById(p, 'settingsBtn'); }],
  ['More', function (p) { return clickById(p, 'mobileMoreBtn'); }]
];

[IPAD[0], IPAD[1], IPAD[4], IPAD[7]].forEach(function (vp) {
  test('iPad ' + vp.name + ' as a home-screen app: ' + PLACES.map(function (pl) { return pl[0]; }).join(', ') + ' keep clear of the status bar and home indicator', async function () {
    var failures = [];
    for (var i = 0; i < PLACES.length; i += 1) {
      var s = await openIpad(vp, { touch: true, safe: SAFE });
      try {
        if (PLACES[i][1]) await PLACES[i][1](s.page);
        await s.page.waitForTimeout(150);
        var out = await reachableControls(s.page, OUTSIDE_SAFE_AREA);
        if (out.length) failures.push(PLACES[i][0] + ': ' + out.join('; '));
        assert.deepEqual(s.errors, []);
      } finally {
        await s.context.close();
      }
    }
    assert.deepEqual(failures, []);
  });
});

test('every hover style is kept for a pointer that hovers, so a tap leaves nothing lit', async function () {
  var s = await openIpad(IPAD[0], { touch: true });
  try {
    var loose = await s.page.evaluate(function () {
      var found = [];
      function walk(rules, hoverMedia) {
        Array.prototype.forEach.call(rules, function (rule) {
          if (rule.cssRules && rule.media) {
            walk(rule.cssRules, hoverMedia || /\(hover: hover\) and \(pointer: fine\)/.test(rule.media.mediaText));
          } else if (rule.selectorText && rule.selectorText.indexOf(':hover') !== -1 && !hoverMedia) {
            found.push(rule.selectorText);
          }
        });
      }
      Array.prototype.forEach.call(document.styleSheets, function (sheet) { walk(sheet.cssRules, false); });
      return found;
    });
    assert.deepEqual(loose, []);
  } finally {
    await s.context.close();
  }
});

/** The settings button's background with the pointer over it and away from it. */
async function settingsHover(page) {
  var box = await page.locator('#settingsBtn').boundingBox();
  await page.mouse.move(2, box.y + box.height + 200);
  var away = await page.$eval('#settingsBtn', function (n) { return getComputedStyle(n).backgroundColor; });
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  var over = await page.$eval('#settingsBtn', function (n) { return getComputedStyle(n).backgroundColor; });
  return { away: away, over: over };
}

test('with a trackpad, a toolbar button lights under the pointer; by touch it does not stay lit', async function () {
  var trackpad = await openIpad(IPAD[1], {});
  var finger = await openIpad(IPAD[1], { touch: true });
  try {
    var t = await settingsHover(trackpad.page);
    assert.notEqual(t.over, t.away, 'lit under the trackpad pointer');
    var f = await settingsHover(finger.page);
    assert.equal(f.over, f.away, 'not lit after a touch');
  } finally {
    await trackpad.context.close();
    await finger.context.close();
  }
});

test('with a hardware keyboard on iPadOS, ⌘ runs the shortcuts and the palette shows ⌘', async function () {
  var s = await openIpad(IPAD[1], { ipados: true, touch: true });
  try {
    var p = s.page;
    await p.click('.wo-editable');
    await p.keyboard.press('Meta+K');
    await p.waitForSelector('#paletteInput', { state: 'visible' });
    var keys = await p.$$eval('.wo-palette-item kbd', function (ns) { return ns.map(function (n) { return n.textContent; }); });
    assert.ok(keys.some(function (k) { return k.indexOf('⌘') !== -1; }), 'shortcuts read with ⌘: ' + keys.join(' '));
    assert.ok(!keys.some(function (k) { return k.indexOf('Ctrl') !== -1; }), 'and never Ctrl');
    await p.keyboard.press('Escape');
    await p.click('.wo-editable');
    await p.keyboard.press('Meta+F');
    await p.waitForSelector('#findBar', { state: 'visible' });
    await p.keyboard.press('Escape');
    await p.click('.wo-editable');
    await p.keyboard.press('Meta+Shift+L');
    await p.waitForFunction(function () { return document.getElementById('labToggleBtn').getAttribute('aria-expanded') === 'true' || window.WriteOnApp.getState().labOpen; });
    assert.deepEqual(s.errors, []);
  } finally {
    await s.context.close();
  }
});

test('the page carries the home-screen app\'s status bar style, an embedded touch icon and launch colours that follow the theme', async function () {
  var s = await openIpad(IPAD[0], { touch: true });
  try {
    var head = await s.page.evaluate(function () {
      function attr(sel, a) { var n = document.querySelector(sel); return n ? n.getAttribute(a) : null; }
      return {
        viewport: attr('meta[name="viewport"]', 'content'),
        capable: attr('meta[name="apple-mobile-web-app-capable"]', 'content'),
        statusBar: attr('meta[name="apple-mobile-web-app-status-bar-style"]', 'content'),
        icon: attr('link[rel="apple-touch-icon"]', 'href'),
        theme: attr('meta[name="theme-color"]', 'content'),
        sheet: getComputedStyle(document.body).backgroundColor
      };
    });
    assert.match(head.viewport, /viewport-fit=cover/);
    assert.equal(head.capable, 'yes');
    assert.equal(head.statusBar, 'default');
    assert.match(head.icon, /^data:image\/png;base64,/, 'the icon is embedded, not fetched');
    await s.page.evaluate(function () { document.querySelector('#settingTheme input[value="dark"]').click(); });
    var dark = await s.page.$eval('meta[name="theme-color"]', function (n) { return n.getAttribute('content'); });
    assert.notEqual(dark, head.theme, 'the status bar takes the dark theme\'s colour');
  } finally {
    await s.context.close();
  }
});

// Slice 15f: the top bar's view switch shows only from 1280 px, so on a phone and an iPad in
// More's widths the More sheet has it as a row: on screen, 44 px targets, and it sets the mode.
[{ name: 'phone', width: 390, height: 844 }, IPAD[2], IPAD[5], IPAD[0], IPAD[3]].forEach(function (vp) {
  test('the More sheet\'s view switch at ' + vp.width + ' px (' + vp.name + '), by touch, sets the mode', async function () {
    var s = await openIpad(vp, { touch: true });
    try {
      assert.equal(await s.page.evaluate(function () { return document.getElementById('viewModeSwitch').checkVisibility(); }), false, 'the top bar\'s switch is hidden');
      await s.page.tap('#mobileMoreBtn');
      var row = await s.page.evaluate(function () {
        var W = window.innerWidth;
        var H = window.innerHeight;
        return Array.prototype.map.call(document.querySelectorAll('#mobileViewModeSwitch [role="radio"]'), function (b) {
          var r = b.getBoundingClientRect();
          return { mode: b.getAttribute('data-mode'), w: r.width, h: r.height, inside: r.left >= 0 && r.right <= W && r.top >= 0 && r.bottom <= H };
        });
      });
      assert.deepEqual(row.map(function (b) { return b.mode; }), ['write', 'edits', 'review']);
      row.forEach(function (b) {
        assert.ok(b.w >= 44 && b.h >= 44, b.mode + ' is a 44 px target: ' + JSON.stringify(b));
        assert.ok(b.inside, b.mode + ' is on screen');
      });
      await s.page.tap('#mobileViewModeSwitch [data-mode="write"]');
      var after = await s.page.evaluate(function () {
        return {
          root: document.documentElement.classList.contains('wo-mode-write'),
          checked: document.querySelector('#mobileViewModeSwitch [aria-checked="true"]').getAttribute('data-mode'),
          stored: JSON.parse(localStorage.getItem('writeon_settings_v1') || '{}').viewMode
        };
      });
      assert.deepEqual(after, { root: true, checked: 'write', stored: 'write' });
      assert.deepEqual(s.errors, []);
    } finally {
      await s.context.close();
    }
  });
});

// Slice T1 (issue #63): on an iPad, a tap on the floating selection toolbar runs the button once.
// Each button keeps the selection by cancelling touchstart, which also cancels the tap's click.
var TOOLBAR_TAPS = [
  ['selAltBtn', '+ Take makes a take', function (o) { return o.text === 'Walking {clears || clears} the head'; }],
  ['selSuggestBtn', '?? suggests alternatives', function (o) { return /^Walking \{clears \|\| [^{}]+\} the head$/.test(o.text); }],
  ['selGhostBtn', 'Ghost ghosts the selection', function (o) { return o.text === 'Walking {~~clears~~} the head'; }],
  ['selOverflowBtn', '→ Overflow sweeps it to the overflow', function (o) { return o.text === 'Walking the head' && o.swept === 1; }],
  ['selBoldBtn', 'B bolds it', function (o) { return o.text === 'Walking **clears** the head'; }],
  ['selItalicBtn', 'I italicises it', function (o) { return o.text === 'Walking *clears* the head'; }],
  ['selQuoteBtn', '“ makes the paragraph a quote', function (o) { return o.text === 'Walking clears the head' && o.type === 'quote'; }],
  // By touch ∑ is left off the toolbar (owner, 13 December, slice M1): ••• then the menu's ∑.
  ['selMoreBtn', '••• then ∑ makes it an equation', function (o) { return o.text === 'Walking $clears$ the head'; }, '#ctxInsertMathBtn'],
  ['selMoreBtn', '••• opens the menu', function (o) { return o.text === 'Walking clears the head' && o.menu; }]
];

// Slice T2: at Slide Over's 320 px and a phone's 390 px the toolbar wraps inside the viewport.
var PHONE = { name: 'phone', width: 390, height: 844 };
var TAP_SIZES = [IPAD[0], IPAD[7], PHONE];

/** Select "clears" in "Walking clears the head", the only paragraph, so the toolbar shows. */
function selectClears(page) {
  return page.evaluate(function () {
    var doc = window.WriteOnApp.getDoc();
    doc.blocks = [window.WriteOnCore.createBlock('p', ['Walking clears the head'])];
    window.WriteOnApp.switchDraft(doc.id);
    var ed = document.querySelector('.wo-editable');
    ed.focus();
    var r = document.createRange();
    r.setStart(ed.firstChild, 8);
    r.setEnd(ed.firstChild, 14);
    window.getSelection().removeAllRanges();
    window.getSelection().addRange(r);
  });
}

TAP_SIZES.forEach(function (vp) {
  test('at ' + vp.width + ' px (' + vp.name + '), by touch, every selection toolbar button is on screen, on top and clear of the selection', async function () {
    var s = await openIpad(vp, { touch: true });
    try {
      await selectClears(s.page);
      await s.page.waitForSelector('#selectionToolbar:not(.wo-hidden)');
      var out = await s.page.evaluate(function () {
        var W = window.innerWidth;
        var H = window.innerHeight;
        var bad = [];
        var bar = document.getElementById('selectionToolbar').getBoundingClientRect();
        // The buttons shown: by touch the toolbar leaves ∑ off and adds the headings (slice M1).
        var shown = Array.prototype.filter.call(document.querySelectorAll('#selectionToolbar button'), function (b) { return b.getClientRects().length > 0; });
        shown.forEach(function (b) {
          var r = b.getBoundingClientRect();
          var hit = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
          if (r.left < 0 || r.top < 0 || r.right > W || r.bottom > H) bad.push(b.id + ' off screen ' + [r.left, r.top, r.right, r.bottom].map(Math.round));
          else if (!hit || hit.closest('button') !== b) bad.push(b.id + ' covered');
        });
        var sel = window.getSelection().getRangeAt(0).getBoundingClientRect();
        var overlaps = bar.left < sel.right && sel.left < bar.right && bar.top < sel.bottom && sel.top < bar.bottom;
        return { bad: bad, count: shown.length, overlaps: overlaps };
      });
      assert.deepEqual(out, { bad: [], count: 14, overlaps: false });
      assert.deepEqual(s.errors, []);
    } finally {
      await s.context.close();
    }
  });
});

TAP_SIZES.forEach(function (vp) {
  TOOLBAR_TAPS.forEach(function (t) {
    test('by touch at ' + vp.width + ' px (' + vp.name + '), tapping the selection toolbar\'s ' + t[1] + ', once', async function () {
        var s = await openIpad(vp, { touch: true });
      try {
        await selectClears(s.page);
        await s.page.waitForSelector('#selectionToolbar:not(.wo-hidden)');
        await s.page.tap('#' + t[0]);
        await s.page.waitForTimeout(150);
        if (t[3]) {
          await s.page.tap(t[3]);
          await s.page.waitForTimeout(150);
        }
        var after = await s.page.evaluate(function () {
          var doc = window.WriteOnApp.getDoc();
          return {
            text: doc.blocks.map(function (b) { return b.variants[0]; }).join('\n'),
            type: doc.blocks[0].type,
            swept: (doc.overflow || []).filter(function (o) { return o.text === 'clears'; }).length,
            menu: !document.getElementById('contextMenu').classList.contains('wo-hidden')
          };
        });
        assert.ok(t[2](after), t[1] + ': ' + JSON.stringify(after));
        assert.deepEqual(s.errors, []);
      } finally {
        await s.context.close();
      }
    });
  });
});

// Every button's label stays inside the button, in every place, by touch and with a mouse. By
// touch the 44 px min-width replaced flex's own floor (never narrower than the label), so a button
// in a crowded row shrank until its label spilled out, as "Return to Page View" did on an iPad.
function clickIn(ids) {
  return function (p) {
    return p.evaluate(function (list) { list.forEach(function (i) { document.getElementById(i).click(); }); }, ids);
  };
}
function evaluateIn(fn) { return function (p) { return p.evaluate(fn); }; }
var LABEL_PLACES = [
  ['the page', null],
  ['the source view', clickIn(['sourceToggleBtn'])],
  ['the drafts sidebar', clickIn(['draftsMenuBtn'])],
  ['Tools', clickIn(['toolsMenuBtn'])],
  ['File', clickIn(['fileMenuBtn'])],
  ['More', clickIn(['mobileMoreBtn'])],
  ['the statistics', clickIn(['statsPillBtn'])],
  ['the Lab', clickIn(['labToggleBtn'])],
  ['the brief', clickIn(['labToggleBtn', 'labBriefBtn'])],
  ['Overflow', clickIn(['overflowToggleBtn'])],
  ['Publish', clickIn(['publishModalBtn'])],
  ['the writing chain', clickIn(['chainCalendarBtn'])],
  ['the palette', evaluateIn(function () { document.dispatchEvent(new KeyboardEvent('keydown', { key: 'k', ctrlKey: true, bubbles: true })); })],
  ['the find bar', evaluateIn(function () { document.dispatchEvent(new KeyboardEvent('keydown', { key: 'f', ctrlKey: true, bubbles: true })); })],
  ['an alternative', evaluateIn(function () { document.querySelector('.wo-alt').click(); })],
  ['a ghost', evaluateIn(function () { document.querySelector('.wo-ghost').click(); })],
  ['a paragraph\'s menu', evaluateIn(function () { document.querySelector('.wo-gutter-btn').click(); })],
  ['the right-click menu', evaluateIn(function () {
    var ed = document.querySelector('.wo-editable');
    var r = ed.getBoundingClientRect();
    ed.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: r.left + 20, clientY: r.top + 10 }));
  })],
  ['the selection toolbar', evaluateIn(function () {
    var ed = document.querySelector('.wo-editable');
    ed.focus();
    var r = document.createRange();
    r.setStart(ed.firstChild, 0);
    r.setEnd(ed.firstChild, 4);
    window.getSelection().removeAllRanges();
    window.getSelection().addRange(r);
  })]
].concat(['appearance', 'writing', 'goals', 'checks', 'ai', 'publishing', 'shortcuts', 'drafts'].map(function (tab) {
  return ['Settings > ' + tab, clickIn(['settingsBtn', 'settingsTab-' + tab])];
}));

/** The shown buttons whose label runs outside them, as 'id "label"'. Text an inner box clips (an ellipsis) counts only where it shows. */
function spilledLabels(page) {
  return page.evaluate(function () {
    function clipOf(node, button) {
      var c = { left: -Infinity, right: Infinity, top: -Infinity, bottom: Infinity };
      for (var e = node.parentElement; e && e !== button; e = e.parentElement) {
        var st = getComputedStyle(e);
        if (!/hidden|clip|auto|scroll/.test(st.overflowX + st.overflowY)) continue;
        var q = e.getBoundingClientRect();
        c = { left: Math.max(c.left, q.left), right: Math.min(c.right, q.right), top: Math.max(c.top, q.top), bottom: Math.min(c.bottom, q.bottom) };
      }
      return c;
    }
    function spills(button) {
      var b = button.getBoundingClientRect();
      var walker = document.createTreeWalker(button, NodeFilter.SHOW_TEXT);
      for (var t = walker.nextNode(); t; t = walker.nextNode()) {
        if (!t.nodeValue.trim()) continue;
        var c = clipOf(t, button);
        var range = document.createRange();
        range.selectNodeContents(t);
        var out = Array.prototype.some.call(range.getClientRects(), function (q) {
          var L = Math.max(q.left, c.left);
          var R = Math.min(q.right, c.right);
          var T = Math.max(q.top, c.top);
          var B = Math.min(q.bottom, c.bottom);
          return R - L > 0.5 && B - T > 0.5 && (L < b.left - 1 || R > b.right + 1 || T < b.top - 1 || B > b.bottom + 1);
        });
        if (out) return true;
      }
      return false;
    }
    var buttons = document.querySelectorAll('button, [role="button"], [role="tab"], [role="menuitem"], [role="option"], [role="radio"]');
    return Array.prototype.filter.call(buttons, function (n) {
      var r = n.getBoundingClientRect();
      return n.checkVisibility({ visibilityProperty: true }) && r.width && r.height && spills(n);
    }).map(function (n) { return (n.id || n.className) + ' "' + n.textContent.trim().replace(/\s+/g, ' ') + '"'; });
  });
}

[
  { vp: IPAD[7], touch: true }, { vp: { name: 'phone', width: 390, height: 844 }, touch: true }, { vp: IPAD[2], touch: true },
  { vp: IPAD[1], touch: true }, { vp: { name: 'desktop', width: 1440, height: 900 }, touch: false }
].forEach(function (c) {
  test('at ' + c.vp.width + ' px (' + c.vp.name + ')' + (c.touch ? ', by touch' : ', with a mouse') + ', every button\'s label fits inside it, in ' + LABEL_PLACES.length + ' places', async function () {
    var failures = [];
    for (var i = 0; i < LABEL_PLACES.length; i += 1) {
      var s = await openIpad(c.vp, { touch: c.touch });
      try {
        if (LABEL_PLACES[i][1]) await LABEL_PLACES[i][1](s.page);
        await s.page.waitForTimeout(120);
        var spilled = await spilledLabels(s.page);
        if (spilled.length) failures.push(LABEL_PLACES[i][0] + ': ' + spilled.join('; '));
        assert.deepEqual(s.errors, [], LABEL_PLACES[i][0]);
      } finally {
        await s.context.close();
      }
    }
    assert.deepEqual(failures, []);
  });
});

// Slice T2 (issue #63, the owner's Android screenshot of 13 December 2026): the phone's bottom bar
// names its five places in one type, and sits directly on the on-screen keyboard.
[IPAD[7], PHONE].forEach(function (vp) {
  test('at ' + vp.width + ' px (' + vp.name + '), the bottom bar\'s five labels share one type', async function () {
    var s = await openIpad(vp, { touch: true });
    try {
      var fonts = await s.page.evaluate(function () {
        return Array.prototype.map.call(document.querySelectorAll('#mobileBar > button'), function (b) {
          var cs = getComputedStyle(b);
          return b.textContent.trim() + ': ' + [cs.fontSize, cs.fontWeight, cs.fontFamily].join(' ');
        });
      });
      assert.equal(fonts.length, 5, fonts.join('; '));
      var type = fonts[0].replace(/^[^:]*: /, '');
      assert.deepEqual(fonts.filter(function (f) { return f.indexOf(': ' + type) === -1; }), [], 'all in ' + type);
      assert.deepEqual(s.errors, []);
    } finally {
      await s.context.close();
    }
  });
});

// The iPad full-screen tip (issue #21, slice U13): iPad Safari leaves element full screen when the
// keyboard comes up, so there the Full screen button also says how to get full screen that stays.
var FULL_SCREEN_TIP = 'On iPad, Add to Home Screen for full screen that stays while you type';

/** Tap Tools › Full screen; return whether the page is then full screen and the toasts' words. */
async function tapFullScreen(page) {
  await page.tap('#toolsMenuBtn');
  await page.tap('#menuFullScreen');
  await page.waitForFunction(function () { return document.querySelectorAll('.wo-toast').length > 0 || document.fullscreenElement; });
  await page.waitForTimeout(150);
  return page.evaluate(function () {
    return {
      full: Boolean(document.fullscreenElement),
      toasts: Array.prototype.map.call(document.querySelectorAll('.wo-toast'), function (n) {
        var r = n.getBoundingClientRect();
        return { text: n.textContent, inView: r.top >= 0 && r.left >= 0 && r.bottom <= window.innerHeight && r.right <= window.innerWidth };
      })
    };
  });
}

test('on iPadOS Safari, by touch, Full screen still goes full screen and also gives the Add to Home Screen tip; leaving it gives none', async function () {
  var s = await openIpad(IPAD[3], { touch: true, ipados: true });
  try {
    var entered = await tapFullScreen(s.page);
    assert.equal(entered.full, true, 'the button still enters full screen');
    assert.deepEqual(entered.toasts, [{ text: FULL_SCREEN_TIP, inView: true }]);
    await s.page.evaluate(function () { document.querySelectorAll('.wo-toast').forEach(function (n) { n.remove(); }); });
    await s.page.tap('#toolsMenuBtn');
    await s.page.tap('#menuFullScreen');
    await s.page.waitForFunction(function () { return !document.fullscreenElement; });
    await s.page.waitForTimeout(150);
    assert.equal(await s.page.locator('.wo-toast').count(), 0, 'leaving full screen says nothing');
    assert.deepEqual(s.errors, []);
  } finally {
    await s.context.close();
  }
});

[
  ['in another browser (not an iPad)', { touch: true }],
  ['on a Mac with a trackpad', { init: function () { Object.defineProperty(Navigator.prototype, 'platform', { get: function () { return 'MacIntel'; } }); } }],
  ['in the home-screen app on iPadOS', { touch: true, ipados: true, init: function () { Object.defineProperty(Navigator.prototype, 'standalone', { get: function () { return true; } }); } }]
].forEach(function (c) {
  test('Full screen ' + c[0] + ' goes full screen with no tip', async function () {
    var s = await openIpad(IPAD[3], c[1]);
    try {
      var tap = c[1].touch ? tapFullScreen : async function (page) {
        await page.click('#toolsMenuBtn');
        await page.click('#menuFullScreen');
        await page.waitForFunction(function () { return document.fullscreenElement; });
        return page.evaluate(function () {
          return { full: Boolean(document.fullscreenElement), toasts: Array.prototype.map.call(document.querySelectorAll('.wo-toast'), function (n) { return n.textContent; }) };
        });
      };
      var entered = await tap(s.page);
      assert.equal(entered.full, true);
      assert.deepEqual(entered.toasts, []);
      assert.deepEqual(s.errors, []);
    } finally {
      await s.context.close();
    }
  });
});

test('the viewport asks Chromium on Android to resize the page for the keyboard, so nothing else lifts the bar', async function () {
  var s = await openIpad(PHONE, { touch: true });
  try {
    var content = await s.page.getAttribute('meta[name="viewport"]', 'content');
    assert.match(content, /(^|,)\s*interactive-widget=resizes-content\s*(,|$)/);
    assert.match(content, /viewport-fit=cover/);
  } finally {
    await s.context.close();
  }
});

/** A stand-in visual viewport the test moves, as the keyboard would: Chromium's own can't be shrunk alone. */
function fakeVisualViewport() {
  var vv = new EventTarget();
  vv.offsetTop = 0;
  vv.scale = 1;
  Object.defineProperty(vv, 'height', { get: function () { return vv.h === undefined ? window.innerHeight : vv.h; } });
  Object.defineProperty(window, 'visualViewport', { configurable: true, get: function () { return vv; } });
}

/** Move the stand-in visual viewport to `h` px tall and report where the bar's foot is. */
function keyboardTo(page, h) {
  return page.evaluate(function (height) {
    window.visualViewport.h = height === null ? undefined : height;
    window.visualViewport.dispatchEvent(new Event('resize'));
    var r = document.getElementById('mobileBar').getBoundingClientRect();
    return { barBottom: Math.round(r.bottom), innerHeight: window.innerHeight };
  }, h);
}

test('on an iPad in Slide Over, the bottom bar sits on the keyboard while it is open and at the foot once it closes', async function () {
  var s = await openIpad(IPAD[7], { touch: true, init: fakeVisualViewport });
  try {
    assert.deepEqual(await keyboardTo(s.page, 1024 - 398), { barBottom: 626, innerHeight: 1024 });
    assert.deepEqual(await keyboardTo(s.page, null), { barBottom: 1024, innerHeight: 1024 });
    assert.deepEqual(s.errors, []);
  } finally {
    await s.context.close();
  }
});

test('on an Android phone, where the keyboard resizes the page, the bottom bar sits on it with no gap', async function () {
  var s = await openIpad(PHONE, { touch: true, init: fakeVisualViewport });
  try {
    await s.page.setViewportSize({ width: 390, height: 844 - 300 });
    assert.deepEqual(await keyboardTo(s.page, null), { barBottom: 544, innerHeight: 544 });
    await s.page.setViewportSize({ width: 390, height: 844 });
    assert.deepEqual(await keyboardTo(s.page, null), { barBottom: 844, innerHeight: 844 });
    assert.deepEqual(s.errors, []);
  } finally {
    await s.context.close();
  }
});

// Slice T3 of issue #21's tutorial: the tour of the controls and the tutorial draft on the iPad's
// builds. These pages are first runs, so their browser is not passed through withoutTour().
var os = require('node:os');
var tourLook = require('./helpers/tour-look.js');
var serveIpad = require('../scripts/serve-ipad.js');
var pwaBuild = require('../scripts/build-ipad-pwa.js');

var AIR_ACROSS = { width: 1180, height: 820 };

async function withTourBrowser(run) {
  var b = await chromium.launch({ executablePath: process.env.WRITE_ON_CHROMIUM || undefined });
  try {
    return await run(b);
  } finally {
    await b.close();
  }
}

/** Scriptable's WebView: the page as its bridge script leaves it, `boot` as read from write_on_state.json (null on the first launch). */
function scriptableBridge(boot) {
  window.__WRITE_ON_SCRIPTABLE_BOOT__ = boot;
  window.__scriptableSaves = [];
  window.scriptableAPI = {
    saveState: function (data) { window.__scriptableSaves.push(data); return Promise.resolve(true); },
    httpRequest: function () { return Promise.reject(new Error('offline')); },
    exportFile: function () { return Promise.resolve(true); },
    openExternal: function () { return Promise.resolve(true); }
  };
}

/** Tap through the open tour to its last step, checking each card stays inside and off its control. */
async function tapToLastStep(page, where) {
  for (var i = 0; i < 9; i += 1) {
    var look = await tourLook.lookAtStep(page);
    assert.ok(look.card.left >= 0 && look.card.top >= 0 && look.card.right <= look.viewport.width && look.card.bottom <= look.viewport.height, where + ', ' + look.title + ': inside');
    if (look.ring) assert.ok(!tourLook.overlaps(look.card, look.ring), where + ', ' + look.title + ': off its control');
    assert.doesNotMatch(look.words, /Ctrl|⌘|Alt/, where + ': by touch, no key names');
    if (look.last) return look;
    await page.tap('#tourNextBtn');
  }
  throw new Error(where + ': no last step');
}

function draftText(page) {
  return page.evaluate(function () {
    return window.WriteOnApp.getDoc().blocks.map(function (b) { return b.variants[b.activeVariant || 0]; }).join('\n');
  });
}

test('on Scriptable, the first launch (no saved state) is a first run and opens the tour; a launch with drafts is not', async function () {
  await withTourBrowser(async function (b) {
    var first = await b.newContext({ viewport: AIR_ACROSS, hasTouch: true });
    await first.addInitScript(scriptableBridge, null);
    var page = await first.newPage();
    var errors = [];
    page.on('pageerror', function (err) { errors.push(err.message); });
    await page.goto(baseUrl);
    await page.waitForSelector('#tourCard:not(.wo-hidden)');
    assert.equal((await tourLook.lookAtStep(page)).count.slice(0, 2), '1 ');
    await page.waitForFunction(function () { return window.__scriptableSaves.length > 0; });
    var saved = await page.evaluate(function () { return window.__scriptableSaves[window.__scriptableSaves.length - 1]; });
    assert.deepEqual(saved.docs.map(function (d) { return d.title; }), ['Settling Into the Right Words'], 'the Welcome draft goes to Scriptable, as before');

    var last = await tapToLastStep(page, 'Scriptable');
    assert.equal(last.title, 'Bold, takes and ghosts');
    await page.tap('#tourTutorialBtn');
    await page.waitForFunction(function () { return window.WriteOnApp.getDoc().title === 'Learn Write_On by doing'; });
    var text = await draftText(page);
    assert.doesNotMatch(text, /Ghost refuses this page/, 'no CORS help on Scriptable');
    assert.doesNotMatch(text, /Ctrl|⌘|Alt\+/, 'made by touch, it names no key');
    await page.waitForFunction(function () {
      var s = window.__scriptableSaves[window.__scriptableSaves.length - 1];
      return s.docs.some(function (d) { return d.title === 'Learn Write_On by doing'; });
    });
    assert.deepEqual(errors, []);

    // The next launch reads those drafts back: not a first run.
    var again = await b.newContext({ viewport: AIR_ACROSS, hasTouch: true });
    await again.addInitScript(scriptableBridge, { docs: saved.docs, activeDocId: saved.activeDocId, settings: saved.settings });
    var next = await again.newPage();
    await next.goto(baseUrl);
    await next.waitForSelector('.wo-editable');
    await next.waitForTimeout(300);
    assert.equal(await next.isVisible('#tourCard'), false, 'drafts from Scriptable: no tour');
    assert.equal(await next.evaluate(function () { return window.WriteOnApp.getDoc().title; }), 'Settling Into the Right Words');
    await Promise.all([first.close(), again.close()]);
  });
});

test('the home-screen app served by serve:ipad runs the tour on its first load, and offline takes it again and opens the tutorial draft', async function () {
  var dir = fs.mkdtempSync(path.join(os.tmpdir(), 'write-on-pwa-'));
  pwaBuild.writePwaFiles(dir);
  var pwa = serveIpad.createIpadServer(dir);
  await new Promise(function (resolve) { pwa.listen(0, '127.0.0.1', resolve); });
  var url = 'http://127.0.0.1:' + pwa.address().port + '/index.html';
  try {
    await withTourBrowser(async function (b) {
      var context = await b.newContext({ viewport: AIR_ACROSS, hasTouch: true, userAgent: IPAD_UA });
      var page = await context.newPage();
      var errors = [];
      page.on('pageerror', function (err) { errors.push(err.message); });
      await page.goto(url);
      await page.waitForSelector('#tourCard:not(.wo-hidden)');
      await tapToLastStep(page, 'the PWA, first load');
      await page.tap('#tourNextBtn');
      assert.equal(await page.isVisible('#tourCard'), false, 'Done ends it');
      await page.evaluate(function () {
        return navigator.serviceWorker.ready.then(function () {
          if (navigator.serviceWorker.controller) return null;
          return new Promise(function (resolve) { navigator.serviceWorker.addEventListener('controllerchange', resolve); });
        });
      });

      await context.setOffline(true);
      await page.reload();
      await page.waitForSelector('.wo-editable');
      await page.evaluate(function () { return window.WriteOnApp.getState().recoveryReady; });
      await page.waitForTimeout(200);
      assert.equal(await page.isVisible('#tourCard'), false, 'not a first run any more');
      var via = await page.evaluate(function () {
        var tools = document.getElementById('toolsMenuBtn');
        return tools.checkVisibility() ? ['#toolsMenuBtn', '#menuTour'] : ['#mobileMoreBtn', '#mobileTourBtn'];
      });
      await page.tap(via[0]);
      await page.tap(via[1]);
      await page.waitForSelector('#tourCard:not(.wo-hidden)');
      assert.equal((await tourLook.lookAtStep(page)).count.slice(0, 2), '1 ', 'offline, from ' + via[1] + ', at step 1');
      await tapToLastStep(page, 'the PWA, offline');
      await page.tap('#tourTutorialBtn');
      await page.waitForFunction(function () { return window.WriteOnApp.getDoc().title === 'Learn Write_On by doing'; });
      var share = await page.evaluate(function () { return window.WriteOnToolbar.canShare(navigator); });
      var text = await draftText(page);
      assert.equal(/Share/.test(text), share, 'lesson 5 names Share only where the page can share');
      assert.doesNotMatch(text, /Ghost refuses this page/, 'no CORS help served over http');
      assert.deepEqual(errors, []);
      await context.close();
    });
  } finally {
    pwa.close();
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
