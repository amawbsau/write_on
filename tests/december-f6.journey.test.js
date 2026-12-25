'use strict';

// F6 of stream #259, in real Chromium at 1440 px with a mouse and 390 px by touch: the page's text
// size reaches the menus and dialogs, a step at a time, as it reached the bar in P7 (ED-13).
// One page a width, taken through every place: the File and Tools menus (the More sheet on a
// phone), the right-click and paragraph menus, the popovers, Settings and Publish… tab by tab, the
// Library, the Lab's and Overflow's cards, the foot of the draft and the Lab's "Back to writing".
// Each place is opened once and measured at 19, 21 and 23 px of page text without closing it:
// its words are 1 px and then 2 px larger, never smaller; at the largest nothing leaves its place
// or the window, nothing scrolls sideways, no control's words wrap that did not wrap before, and
// no control is smaller to press than it was. Then the note a returning writer gets once, at the
// foot of the window, clear of "You left off at". Rules and wiring: december-f6.e2e.test.js.
var test = require('node:test');
var assert = require('node:assert/strict');
var staticPage = require('./helpers/chromium.js').staticPage;

var app = staticPage({ firstRun: true });

var LINE = 'Most mornings I walk to work the long way, along the canal, and it costs me eleven minutes I could spend at my desk.';
var DRAFT = '# The case for the slow walk\n\n' +
  'The {first || >opening || plainest} line of the piece, with {~~a hidden aside ~~}and a few very plain words after it.\n\n' +
  LINE + ' ' + LINE + '\n\n' + LINE + ' It was written by the council in order to be read.\n';

async function open(viewport, touch, stored) {
  var context = await app.browser.newContext({ viewport: viewport, hasTouch: touch, isMobile: touch });
  await context.addInitScript(function (s) {
    if (localStorage.getItem('writeon_docs_v1')) return;
    var d = { id: 'd1', title: 'Kept', blocks: [{ id: 'b0', type: 'h1', variants: ['Kept'], activeVariant: 0 }, { id: 'b1', type: 'p', variants: ['A line kept from before.'], activeVariant: 0 }] };
    localStorage.setItem('writeon_docs_v1', JSON.stringify({ activeDocId: 'd1', docs: [d] }));
    if (s) localStorage.setItem('writeon_settings_v1', JSON.stringify(s));
  }, stored || null);
  var page = await context.newPage();
  var errors = [];
  page.on('pageerror', function (err) { errors.push(err.message); });
  await page.goto(app.baseUrl);
  await page.waitForSelector('html[data-booted="true"] .wo-editable');
  return { context: context, page: page, errors: errors };
}

/** The draft the places are measured on: a take, ghosted words, things for the Lab to find, two cards set aside. */
function seed(page) {
  return page.evaluate(function (md) {
    var App = window.WriteOnApp;
    var d = window.WriteOnCore.parseWorkingMarkdown(md, { title: 'The case for the slow walk' });
    d.overflow = [{ id: 'c1', text: 'A card set aside for later.' }, { id: 'c2', text: 'Another card.' }];
    App.getState().docs.unshift(d);
    App.switchDraft(d.id);
  }, DRAFT);
}

/** The page's text size, set as Settings › Appearance sets it, with whatever is open left open. */
function textSize(page, px) {
  return page.evaluate(function (size) {
    var input = document.getElementById('settingFontSize');
    input.value = String(size);
    input.dispatchEvent(new Event('input', { bubbles: true }));
    return getComputedStyle(document.documentElement).getPropertyValue('--wo-chrome-step').trim();
  }, px);
}

/**
 * A place as drawn: every element in it that shows words of its own (its size, by a path that is
 * the same at every text size), every control (its box), and whether the place scrolls sideways or
 * leaves the window.
 */
function look(page, selector) {
  return page.evaluate(function (sel) {
    var root = document.querySelector(sel);
    var box = root.getBoundingClientRect();
    function seen(n) { return n.getClientRects().length > 0 && n.checkVisibility({ checkVisibilityCSS: true, checkOpacity: true }); }
    function path(n) {
      var parts = [];
      for (var at = n; at && at !== root; at = at.parentElement) {
        parts.unshift(at.id ? '#' + at.id : at.tagName.toLowerCase() + ':' + Array.prototype.indexOf.call(at.parentElement.children, at));
        if (at.id) break;
      }
      return parts.join('>');
    }
    function ownWords(n) {
      return Array.prototype.some.call(n.childNodes, function (c) { return c.nodeType === 3 && /[A-Za-z]{2}/.test(c.nodeValue); });
    }
    // Not words that follow the chrome: the page's own text shown as a sample, and glyphs drawn as letters.
    var NOT_CHROME = '.wo-size-sample, .wo-marker-sample, .wo-typeface-sample, .wo-typeface-note, .wo-blind-prose, .wo-icon-btn, .wo-icon-btn-sm, svg, option, .wo-sr-only, .wo-visually-hidden';
    var words = {};
    var fields = {};
    var controls = {};
    Array.prototype.forEach.call(root.querySelectorAll('*'), function (n) {
      if (!seen(n) || n.closest(NOT_CHROME)) return;
      var cs = getComputedStyle(n);
      var typed = /^(INPUT|SELECT|TEXTAREA)$/.test(n.tagName) && !/^(checkbox|radio|range|color|file)$/.test(n.type);
      if (ownWords(n) || typed) words[path(n)] = parseFloat(cs.fontSize);
      if (typed) fields[path(n)] = true;
      if (/^(BUTTON|SELECT|SUMMARY|A)$/.test(n.tagName) || typed || n.getAttribute('role') === 'menuitem') {
        var r = n.getBoundingClientRect();
        var clips = cs.textOverflow === 'ellipsis' || cs.overflowX !== 'visible';
        controls[path(n)] = {
          w: r.width, h: r.height, left: r.left, right: r.right, rows: n.tagName === 'TEXTAREA', // rows of text: taller with it, not wrapped
          spills: !clips && ownWords(n) && n.scrollWidth > n.clientWidth + 1,
          scroller: (function () { for (var p = n.parentElement; p && p !== root.parentElement; p = p.parentElement) { if (/auto|scroll/.test(getComputedStyle(p).overflowX) && p.scrollWidth > p.clientWidth + 1) return true; } return false; })()
        };
      }
    });
    var sideways = [];
    Array.prototype.forEach.call([root].concat(Array.prototype.slice.call(root.querySelectorAll('*'))), function (n) {
      if (!seen(n)) return;
      var cs = getComputedStyle(n);
      if (/auto|scroll/.test(cs.overflowX) && n.scrollWidth > n.clientWidth + 1 && !/^(TEXTAREA|INPUT|PRE)$/.test(n.tagName) && !n.closest('pre, .wo-code-box, [data-scrolls-sideways]')) sideways.push(n === root ? sel : path(n));
    });
    return {
      words: words,
      fields: fields,
      controls: controls,
      sideways: sideways,
      box: { left: box.left, right: box.right, width: box.width },
      windowScrolls: document.documentElement.scrollWidth > innerWidth + 1,
      vw: innerWidth
    };
  }, selector);
}

/**
 * Measure a place that is open at 19, 21 and 23 px of page text and say what is wrong with it;
 * an empty list is a place that took the step and held. `touch` asks that nothing is smaller to press.
 */
async function wrongWith(page, name, selector, touch) {
  var wrong = [];
  assert.equal(await textSize(page, 19), '0px');
  var usual = await look(page, selector);
  assert.equal(await textSize(page, 21), '1px');
  var middle = await look(page, selector);
  assert.equal(await textSize(page, 23), '2px');
  var large = await look(page, selector);
  var paths = Object.keys(usual.words);
  assert.ok(paths.length > 0, name + ' shows words');
  if (process.env.F6_DEBUG) console.log(name, paths.length, 'words,', Object.keys(large.controls).length, 'controls');
  paths.forEach(function (p) {
    if (!(p in large.words) || !(p in middle.words)) return; // drawn again with other words
    var by = [middle.words[p] - usual.words[p], large.words[p] - usual.words[p]].map(function (d) { return Math.round(d * 10) / 10; });
    // By touch a field is 16 px, the least iOS leaves unzoomed: already larger than the words by it, it stays (as the title does, P7).
    if (touch && usual.fields[p] && usual.words[p] === 16 && by[1] === 0) return;
    if (by[0] !== 1 || by[1] !== 2) wrong.push(p + ' grows by ' + by.join(' and ') + ' from ' + usual.words[p]);
  });
  Object.keys(large.controls).forEach(function (p) {
    var c = large.controls[p];
    var was = usual.controls[p];
    if (c.spills) wrong.push(p + ' spills its words' + (process.env.F6_DEBUG && was ? ' [19: ' + was.spills + ']' : ''));
    if (!c.scroller && (c.left < large.box.left - 1 || c.right > large.box.right + 1)) wrong.push(p + ' leaves the place: ' + Math.round(c.left) + ' to ' + Math.round(c.right) + ' in ' + Math.round(large.box.left) + ' to ' + Math.round(large.box.right) + (process.env.F6_DEBUG && was ? ' [19: ' + Math.round(was.left) + ' to ' + Math.round(was.right) + ']' : ''));
    if (!was) return;
    // A line more is 15 px or so: a control that was one line stays one line.
    if (!c.rows && c.h > was.h + 9) wrong.push(p + ' wraps: ' + Math.round(was.h) + ' px tall, now ' + Math.round(c.h));
    if (touch && (c.h < was.h - 0.5 || c.w < Math.min(was.w, 44) - 0.5)) wrong.push(p + ' is smaller to press: ' + [was.w, was.h, c.w, c.h].map(Math.round).join(' '));
  });
  large.sideways.forEach(function (p) { wrong.push(p + ' scrolls sideways' + (process.env.F6_DEBUG ? ' [19: ' + (usual.sideways.indexOf(p) !== -1) + ']' : '')); });
  if (large.box.left < -1 || large.box.right > large.vw + 1) wrong.push('the place leaves the window: ' + Math.round(large.box.left) + ' to ' + Math.round(large.box.right));
  if (large.windowScrolls) wrong.push('the window scrolls sideways');
  return wrong.map(function (w) { return name + ': ' + w; });
}

/** Esc until nothing is open; the text size back to the usual. */
async function closeAll(page) {
  for (var i = 0; i < 3; i += 1) await page.keyboard.press('Escape');
  await page.evaluate(function () {
    var App = window.WriteOnApp;
    if (App.getState().labOpen) document.getElementById('labToggleBtn').click();
    if (!document.getElementById('mobileActions').classList.contains('wo-hidden')) document.getElementById('mobileMoreBtn').click(); // Esc is a key; the sheet closes by its button
    ['draftsSidebar', 'overflowDrawer'].forEach(function (id) {
      var d = document.getElementById(id);
      if (!d.classList.contains('wo-hidden')) d.querySelector('[aria-label^="Close"], .wo-icon-btn').click();
    });
  });
}

function show(page, id) {
  return page.waitForSelector('#' + id + ':not(.wo-hidden)');
}

/** The places both widths have, each opened as a writer opens it; `press` clicks or taps. */
function rightClickPlaces(page) {
  return [
    { name: 'the right-click menu on a take', sel: '#contextMenu', open: async function () {
      await page.evaluate(function () {
        var alt = document.querySelector('#editorContainer .wo-alt');
        var r = alt.getBoundingClientRect();
        alt.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: r.left + 4, clientY: r.top + 4 }));
      });
      await show(page, 'contextMenu');
    } },
    { name: 'the right-click menu on plain text', sel: '#contextMenu', open: async function () {
      await page.evaluate(function () {
        var p = document.querySelectorAll('#editorContainer .wo-block[data-type="p"] .wo-editable')[1];
        var r = p.getBoundingClientRect();
        p.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: r.left + 30, clientY: r.top + 8 }));
      });
      await show(page, 'contextMenu');
    } }
  ];
}

function sharedPlaces(page, press) {
  var settingsTabs = ['appearance', 'writing', 'goals', 'checks', 'ai', 'publishing', 'shortcuts', 'drafts'];
  var places = [
    { name: 'the paragraph menu', sel: '#blockMenu', open: async function () {
      await page.evaluate(function () {
        var blocks = document.querySelectorAll('#editorContainer .wo-block[data-type="p"]');
        blocks[1].querySelector('.wo-gutter-btn').click();
      });
      await show(page, 'blockMenu');
    } },
    { name: 'a take\'s popover', sel: '#altPopover', open: async function () {
      await page.evaluate(function () { document.querySelector('#editorContainer .wo-alt').click(); });
      await show(page, 'altPopover');
    } },
    { name: 'the Library', sel: '#draftsSidebar', open: async function () {
      await page.evaluate(function () { document.getElementById('draftsMenuBtn').click(); });
      await show(page, 'draftsSidebar');
    } },
    { name: 'Overflow', sel: '#overflowDrawer', open: async function () {
      await page.evaluate(function () { window.WriteOnApp.toggleOverflowDrawer(true); });
      await show(page, 'overflowDrawer');
    } },
    { name: 'the Lab', sel: '#labDrawer', open: async function () {
      await page.evaluate(function () { document.getElementById('pageFootReviewBtn').click(); }); // Review is one move (FW-09)
      await show(page, 'labDrawer');
      await page.waitForSelector('#labDrawer .wo-lab-back');
    } },
    { name: 'the foot of the draft', sel: '#pageFoot', open: async function () {
      await page.evaluate(function () { window.WriteOnApp.setViewMode('write', true); });
      await show(page, 'pageFoot');
    } }
  ];
  settingsTabs.forEach(function (tab, i) {
    places.push({ name: 'Settings › ' + tab, sel: '#settingsModal .wo-modal', keep: i < settingsTabs.length - 1, open: async function () {
      if (i === 0) await page.evaluate(function () { document.getElementById('settingsBtn').click(); });
      await show(page, 'settingsModal');
      await page.evaluate(function (id) { document.getElementById(id).click(); }, 'settingsTab-' + tab);
    } });
  });
  ['pubTabFile', 'pubTabBlog', 'pubTabLinkedin', 'pubTabPage'].forEach(function (tab, i) {
    places.push({ name: 'Publish… › ' + tab, sel: '#publishModal .wo-modal', keep: i < 3, open: async function () {
      if (i === 0) await press('#publishModalBtn');
      await show(page, 'publishModal');
      await page.evaluate(function (id) { document.getElementById(id).click(); }, tab);
    } });
  });
  return places;
}

async function walk(page, places, touch) {
  var wrong = [];
  for (var i = 0; i < places.length; i += 1) {
    await places[i].open();
    wrong = wrong.concat(await wrongWith(page, places[i].name, places[i].sel, touch));
    if (!places[i].keep) await closeAll(page);
  }
  return wrong;
}

test('wide, with a mouse: every menu, popover, dialog and drawer takes the step, and holds at the largest text', async function () {
  var s = await open({ width: 1440, height: 900 }, false, { theme: 'light', viewMode: 'write' });
  try {
    var page = s.page;
    await seed(page);
    var places = [
      { name: 'the File menu', sel: '#fileMenu', open: async function () { await page.click('#fileMenuBtn'); await show(page, 'fileMenu'); } },
      { name: 'the Tools menu', sel: '#toolsMenu', open: async function () { await page.click('#toolsMenuBtn'); await show(page, 'toolsMenu'); } },
      { name: 'the counts', sel: '#statsPopover', open: async function () { await page.click('#statsPillBtn'); await show(page, 'statsPopover'); } }
    ].concat(rightClickPlaces(page), sharedPlaces(page, function (sel) { return page.click(sel); }));
    assert.deepEqual(await walk(page, places, false), []);
    assert.deepEqual(s.errors, []);
  } finally {
    await s.context.close();
  }
});

test('on a phone, by touch: the More sheet and every place take the step, and nothing is smaller to press', async function () {
  var s = await open({ width: 390, height: 844 }, true, { theme: 'light', viewMode: 'write' });
  try {
    var page = s.page;
    await seed(page);
    var places = [
      { name: 'the More sheet', sel: '#mobileActions', open: async function () { await page.evaluate(function () { document.getElementById('mobileMoreBtn').click(); }); await show(page, 'mobileActions'); } },
      { name: 'the File menu', sel: '#fileMenu', open: async function () {
        await page.evaluate(function () { document.getElementById('mobileMoreBtn').click(); });
        await show(page, 'mobileActions');
        await page.evaluate(function () { document.getElementById('mobileFileBtn').click(); });
        await show(page, 'fileMenu');
      } },
      { name: 'the menu the selection toolbar\'s More opens', sel: '#contextMenu', open: async function () {
        var para = page.locator('.wo-editable', { hasText: 'written by the council' });
        await para.tap({ position: { x: 6, y: 10 } });
        await para.selectText();
        await show(page, 'selectionToolbar');
        await page.tap('#selMoreBtn');
        await show(page, 'contextMenu');
      } }
    ].concat(sharedPlaces(page, function (sel) { return page.evaluate(function (q) { document.querySelector(q).click(); }, sel); }));
    assert.deepEqual(await walk(page, places, true), []);
    assert.deepEqual(s.errors, []);
  } finally {
    await s.context.close();
  }
});

// The note of the first launch after updating (ADR 0067, decision 16), where a writer sees it.
[{ width: 1440, height: 900, touch: false }, { width: 390, height: 844, touch: true }].forEach(function (v) {
  test('a returning writer who never chose a view reads "Showing Write · Review" on one line at ' + v.width + ' px, at the largest text, and Review is one press back', async function () {
    var s = await open({ width: v.width, height: v.height }, v.touch, { theme: 'paper', fontSize: 23 });
    try {
      var page = s.page;
      var toast = page.locator('#toastContainer .wo-toast');
      await toast.waitFor();
      var seen = await page.evaluate(function () {
        var t = document.querySelector('#toastContainer .wo-toast');
        var b = t.querySelector('.wo-toast-act');
        var r = t.getBoundingClientRect();
        var br = b.getBoundingClientRect();
        var hit = document.elementFromPoint(br.left + br.width / 2, br.top + br.height / 2);
        var others = Array.prototype.filter.call(document.querySelectorAll('.wo-left-off-note, #startOffer, .wo-mobile-bar'), function (n) { return n.getClientRects().length > 0; }).map(function (n) {
          var o = n.getBoundingClientRect();
          return { is: n.id || n.className, over: o.left < r.right && r.left < o.right && o.top < r.bottom && r.top < o.bottom };
        });
        return { text: t.firstChild.nodeValue, button: b.textContent, inWindow: r.left >= 0 && r.right <= innerWidth && r.bottom <= innerHeight, oneLine: Math.abs(br.top + br.height / 2 - (r.top + r.height / 2)) < 3 && r.height < 44, centred: Math.abs((r.left + r.right) / 2 - innerWidth / 2) < 2, pressable: hit === b, over: others.filter(function (o) { return o.over; }).map(function (o) { return o.is; }), mode: document.documentElement.className.match(/wo-mode-\w+/)[0] };
      });
      assert.deepEqual(seen, { text: 'Showing Write', button: 'Review', inWindow: true, oneLine: true, centred: true, pressable: true, over: [], mode: 'wo-mode-write' });
      if (v.touch) await toast.locator('.wo-toast-act').first().tap(); else await toast.locator('.wo-toast-act').first().click();
      assert.equal(await page.evaluate(function () { return document.documentElement.classList.contains('wo-mode-review') && !document.getElementById('labDrawer').classList.contains('wo-hidden'); }), true, 'Review, with the Lab opened as choosing it does (OQ-04 B)');
      await page.reload();
      await page.waitForSelector('html[data-booted="true"] .wo-editable');
      assert.equal(await page.locator('#toastContainer .wo-toast').count(), 0, 'said once');
      assert.deepEqual(s.errors, []);
    } finally {
      await s.context.close();
    }
  });
});
