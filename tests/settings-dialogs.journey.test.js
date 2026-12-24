'use strict';

// Slice DR6 (issue #21, design review of 14 December 2026, findings 7, 14, 15 and 19), in
// Chromium: a dialog's heading, focused on opening for screen readers, draws no focus ring while
// its controls keep theirs; the paragraph-takes badge and the title's placeholder read at 4.5:1 in
// all five themes; "Skip to the page" is the first tab stop, shown only when focused, and puts the
// caret in the first paragraph. The Settings tabs themselves are checked in tests/settings.e2e.test.js
// and, for contrast and painting, in tests/browser.journey.test.js. WRITE_ON_CHROMIUM names a
// Chromium binary when Playwright's own build isn't installed.
var test = require('node:test');
var assert = require('node:assert/strict');
var staticPage = require('./helpers/chromium.js').staticPage;

var app = staticPage();

var THEMES = ['light', 'dark', 'jason-midnight', 'gwilym-light', 'gwilym-dark'];
var DESKTOP = { width: 1280, height: 800 };



/** The app in `theme` at 1280 × 800, with the starter draft or `blocks` ([type, [takes…]] each). */
async function open(theme, blocks) {
  var context = await app.browser.newContext({ viewport: DESKTOP });
  var page = await context.newPage();
  var errors = [];
  page.on('pageerror', function (err) { errors.push(err.message); });
  await page.addInitScript(function (t) {
    // Edits, where a paragraph's takes and their badge show.
    if (!localStorage.getItem('writeon_settings_v1')) localStorage.setItem('writeon_settings_v1', JSON.stringify({ theme: t, viewMode: 'edits' }));
  }, theme);
  await page.goto(app.baseUrl);
  await page.waitForSelector('.wo-editable');
  await page.evaluate(function () { return window.WriteOnApp.getState().recoveryReady; });
  if (blocks) {
    await page.evaluate(function (list) {
      var doc = window.WriteOnApp.getDoc();
      doc.blocks = list.map(function (b) { return window.WriteOnCore.createBlock(b[0], b[1]); });
      window.WriteOnApp.switchDraft(doc.id);
    }, blocks);
  }
  return { context: context, page: page, errors: errors };
}

/** In the page: the contrast of `color` on what is painted under `node` (its backgrounds, laid over white). */
var CONTRAST = function (a) {
  var sel = a[0];
  var pseudo = a[1];
  function rgba(c) {
    var v = (c.replace(/^color\(srgb/, '').match(/[\d.]+/g) || []).map(Number);
    var k = /^color\(srgb/.test(c) ? 255 : 1;
    return [v[0] * k, v[1] * k, v[2] * k, v.length > 3 ? v[3] : 1];
  }
  function over(top, under) { return top.slice(0, 3).map(function (v, i) { return v * top[3] + under[i] * (1 - top[3]); }).concat([1]); }
  function lum(c) {
    return c.slice(0, 3).map(function (v) { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); })
      .reduce(function (sum, v, i) { return sum + v * [0.2126, 0.7152, 0.0722][i]; }, 0);
  }
  var node = document.querySelector(sel);
  var layers = [];
  for (var n = node; n; n = n.parentElement) layers.push(rgba(getComputedStyle(n).backgroundColor));
  var bg = layers.reverse().reduce(function (under, layer) { return over(layer, under); }, [255, 255, 255, 1]);
  var ink = over(rgba(getComputedStyle(node, pseudo || null).color), bg);
  var x = lum(ink);
  var y = lum(bg);
  return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
};

/** The focused node's id and whether it draws a ring (an outline or a box shadow). */
function focusLook(page) {
  return page.evaluate(function () {
    var a = document.activeElement;
    var cs = getComputedStyle(a);
    return { id: a.id, tag: a.tagName, ring: (cs.outlineStyle !== 'none' && parseFloat(cs.outlineWidth) > 0) || cs.boxShadow !== 'none' };
  });
}

test('a dialog opened from the keyboard focuses its heading with no ring, and its controls keep theirs', async function () {
  var s = await open('light');
  try {
    var dialogs = [['settingsBtn', 'settingsHeading'], ['publishModalBtn', 'publishHeading']];
    for (var i = 0; i < dialogs.length; i += 1) {
      await s.page.focus('#' + dialogs[i][0]);
      await s.page.keyboard.press('Enter');
      await s.page.waitForSelector('#' + dialogs[i][1]);
      var heading = await focusLook(s.page);
      assert.equal(heading.id, dialogs[i][1], dialogs[i][1] + ' has the focus, for screen readers');
      assert.equal(heading.ring, false, dialogs[i][1] + ' draws no focus ring, so it doesn\'t look like a field');
      await s.page.keyboard.press('Tab');
      var control = await focusLook(s.page);
      assert.notEqual(control.tag, 'H2');
      assert.equal(control.ring, true, 'the next control, ' + control.id + ', shows its ring');
      await s.page.keyboard.press('Escape');
    }
    assert.deepEqual(s.errors, []);
  } finally {
    await s.context.close();
  }
});

test('in all five themes, the paragraph-takes badge and the title\'s placeholder read at 4.5:1 or more', async function () {
  var low = [];
  for (var t = 0; t < THEMES.length; t += 1) {
    var s = await open(THEMES[t], [['p', ['The first take of this paragraph.', 'The second take of this paragraph.']]]);
    try {
      await s.page.waitForSelector('.wo-gutter-btn.has-badge');
      await s.page.fill('#docTitleInput', '');
      await s.page.mouse.move(640, 700);
      var badge = await s.page.evaluate(CONTRAST, ['.wo-gutter-btn.has-badge']);
      var placeholder = await s.page.evaluate(CONTRAST, ['#docTitleInput', '::placeholder']);
      if (badge < 4.5) low.push(THEMES[t] + ': badge ' + badge.toFixed(2));
      if (placeholder < 4.5) low.push(THEMES[t] + ': "Untitled draft" ' + placeholder.toFixed(2));
      assert.deepEqual(s.errors, []);
    } finally {
      await s.context.close();
    }
  }
  assert.deepEqual(low, [], 'below 4.5:1');
});

test('"Skip to the page" is the first tab stop, shown only when focused, and puts the caret in the first paragraph', async function () {
  var s = await open('light', [['h1', ['A title']], ['p', ['The first paragraph.']], ['p', ['The second paragraph.']]]);
  try {
    var skip = function () {
      return s.page.evaluate(function () {
        var n = document.getElementById('skipToPage');
        var r = n.getBoundingClientRect();
        return { text: n.textContent.trim(), onScreen: r.width > 1 && r.height > 1 && r.top >= 0 && r.left >= 0 && r.right <= window.innerWidth };
      });
    };
    var before = await skip();
    assert.equal(before.text, 'Skip to the page');
    assert.equal(before.onScreen, false, 'not shown until focused');
    await s.page.evaluate(function () { document.activeElement.blur(); window.getSelection().removeAllRanges(); });
    await s.page.keyboard.press('Tab');
    assert.equal((await focusLook(s.page)).id, 'skipToPage', 'the first stop');
    var focused = await skip();
    assert.equal(focused.onScreen, true, 'shown while focused');
    assert.equal((await focusLook(s.page)).ring, true, 'with its ring');
    await s.page.keyboard.press('Enter');
    var at = await s.page.evaluate(function () {
      var a = document.activeElement;
      var block = a.closest('.wo-block');
      var sel = window.getSelection();
      return { editable: a.classList.contains('wo-editable'), type: block && block.getAttribute('data-type'), text: a.textContent, inside: sel.rangeCount > 0 && a.contains(sel.anchorNode) };
    });
    assert.deepEqual(at, { editable: true, type: 'p', text: 'The first paragraph.', inside: true }, 'the caret is in the first paragraph');
    assert.equal((await skip()).onScreen, false, 'hidden again once used');
    await s.page.keyboard.type('Now ');
    assert.match(await s.page.evaluate(function () { return window.WriteOnApp.getDoc().blocks[1].variants[0]; }), /^Now The first paragraph\.|The first paragraph\.Now $/, 'typing goes into it');
    assert.deepEqual(s.errors, []);
  } finally {
    await s.context.close();
  }
});

// On a phone Settings is a list of its sections first; a tap opens one and Back returns (ED-12 A,
// stream #259, the owner's choice of 24 December 2026). It replaces DR12's one row that scrolled
// sideways (issue #21, design review 2, finding 12), which showed three and a half of eight. The
// arrow keys still walk every section, and Settings still opens where it was left.
async function phoneSettings(theme) {
  var context = await app.browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
  var page = await context.newPage();
  var errors = [];
  page.on('pageerror', function (err) { errors.push(err.message); });
  await page.addInitScript(function (t) {
    if (!localStorage.getItem('writeon_settings_v1')) localStorage.setItem('writeon_settings_v1', JSON.stringify({ theme: t }));
  }, theme);
  await page.goto(app.baseUrl);
  await page.waitForSelector('.wo-editable');
  await page.evaluate(function () { document.getElementById('settingsBtn').click(); });
  await page.waitForSelector('#settingsModal:not(.wo-hidden)');
  return { context: context, page: page, errors: errors };
}

function sectionList(page) {
  return page.evaluate(function () {
    var nav = document.getElementById('settingsSections');
    var box = nav.getBoundingClientRect();
    var tabs = Array.prototype.filter.call(nav.querySelectorAll('[role="tab"]'), function (t) { return t.getClientRects().length > 0; });
    var panel = Array.prototype.filter.call(document.querySelectorAll('#settingsModal [role="tabpanel"]'), function (p) { return p.getClientRects().length > 0; })[0];
    return {
      face: document.getElementById('settingsModal').getAttribute('data-face'),
      count: tabs.length,
      lefts: tabs.map(function (t) { return Math.round(t.getBoundingClientRect().left); }).filter(function (v, i, all) { return all.indexOf(v) === i; }),
      allInSight: tabs.every(function (t) { var r = t.getBoundingClientRect(); return r.top >= box.top - 1 && r.bottom <= box.bottom + 1 && r.right <= window.innerWidth; }),
      scrollsSideways: nav.scrollWidth > nav.clientWidth,
      pageScrolls: document.documentElement.scrollWidth > window.innerWidth,
      selectedId: nav.querySelector('[aria-selected="true"]').id,
      focusId: document.activeElement.id,
      panel: panel ? panel.id : ''
    };
  });
}

['light', 'jason-midnight'].forEach(function (theme) {
  test('at 390 by touch in ' + theme + ', Settings\' sections are a list, every one in sight and reachable', async function () {
    var s = await phoneSettings(theme);
    try {
      var list = await sectionList(s.page);
      assert.equal(list.face, 'list', 'Settings opens on its list of sections');
      assert.equal(list.count, 8, 'all eight');
      assert.equal(list.lefts.length, 1, 'one under another');
      assert.equal(list.allInSight, true, 'every section is in sight');
      assert.equal(list.scrollsSideways, false, 'nothing scrolls sideways');
      assert.equal(list.pageScrolls, false, 'the page itself doesn\'t');
      assert.equal(list.panel, '', 'no section shown under the list');
      await s.page.focus('#settingsSections [aria-selected="true"]');
      var seen = [list.focusId || list.selectedId];
      for (var i = 1; i < list.count; i += 1) {
        await s.page.keyboard.press('ArrowDown');
        var now = await sectionList(s.page);
        assert.equal(now.face, 'list', 'an arrow moves along the list and opens nothing');
        seen.push(now.focusId);
      }
      assert.equal(seen.filter(function (v, k, all) { return all.indexOf(v) === k; }).length, list.count, 'the arrows reach every section');
      var last = seen[seen.length - 1];
      await s.page.keyboard.press('Enter');
      var opened = await sectionList(s.page);
      assert.equal(opened.face, 'section', 'Enter opens the section');
      assert.equal(opened.selectedId, last);
      assert.equal(opened.panel, last.replace('settingsTab-', 'settingsPanel-'));
      await s.page.tap('#saveSettingsBtn');
      await s.page.evaluate(function () { document.getElementById('settingsBtn').click(); });
      await s.page.waitForSelector('#settingsModal:not(.wo-hidden)');
      var reopened = await sectionList(s.page);
      assert.equal(reopened.face, 'list', 'Settings opens on the list again');
      assert.equal(reopened.selectedId, last, 'with the section it was left on still the chosen one');
      await s.page.tap('#settingsSections [role="tab"]:not(.wo-hidden) >> nth=1');
      assert.equal((await sectionList(s.page)).panel, 'settingsPanel-writing', 'a tapped section opens');
      assert.deepEqual(s.errors, []);
    } finally {
      await s.context.close();
    }
  });
});
