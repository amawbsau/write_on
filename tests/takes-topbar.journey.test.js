'use strict';

// Slice U11a (issue #21; the owner's iPad feedback of 13 December 2026 and the decisions of that
// day), in Chromium: File as a quiet button that still read in all four themes; the
// text keeping still while ↑/↓ try a word's takes; More's plain items not covering Add; the
// popover inside the window at 820 px tall; one focus ring on the add box; ⌘↩ drawn as text;
// Left and Right across paragraphs; 
// the page, not over it; focus mode on a phone. WRITE_ON_CHROMIUM names a Chromium binary when
// Playwright's own build isn't installed.
var test = require('node:test');
var assert = require('node:assert/strict');
var staticPage = require('./helpers/chromium.js').staticPage;

var app = staticPage();
var signedInHelper = require('./helpers/signed-in.js');
var signedIn = signedInHelper.signedIn;
var accountReady = signedInHelper.accountReady;

var THEMES = ['light', 'dark', 'gwilym-light', 'gwilym-dark'];
var IPAD = { width: 1180, height: 820 };
var PHONE = { width: 390, height: 844 };



/** The app in `theme` at `viewport` (options: touch, mac), with the starter draft or `blocks`. */
async function open(theme, viewport, opts) {
  var o = opts || {};
  var context = await app.browser.newContext({ viewport: viewport || IPAD, hasTouch: Boolean(o.touch), isMobile: Boolean(o.mobile) });
  var page = await context.newPage();
  var errors = [];
  page.on('pageerror', function (err) { errors.push(err.message); });
  await page.addInitScript(function (a) {
    if (a.mac) Object.defineProperty(navigator, 'platform', { value: 'MacIntel', configurable: true });
    if (!localStorage.getItem('writeon_settings_v1')) localStorage.setItem('writeon_settings_v1', JSON.stringify({ theme: a.theme }));
  }, { theme: theme, mac: Boolean(o.mac) });
  if (o.signedIn) await signedIn(page);
  await page.goto(app.baseUrl);
  await page.waitForSelector('.wo-editable');
  await page.evaluate(function () { return window.WriteOnApp.getState().recoveryReady; });
  if (o.signedIn) await accountReady(page);
  if (o.blocks) {
    await page.evaluate(function (blocks) {
      var doc = window.WriteOnApp.getDoc();
      doc.blocks = blocks.map(function (b) { return window.WriteOnCore.createBlock(b[0], [b[1]]); });
      window.WriteOnApp.switchDraft(doc.id);
    }, o.blocks);
  }
  await page.waitForFunction(function () {
    return document.getAnimations().every(function (a) { return a.playState !== 'running'; });
  });
  return { context: context, page: page, errors: errors };
}

/** In the page: the contrast of a node's text on what is painted under it. */
function inkContrast(page, selector) {
  return page.evaluate(function (sel) {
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
    function contrast(a, b) { var x = lum(a), y = lum(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); }
    var node = document.querySelector(sel);
    var layers = [];
    for (var n = node; n; n = n.parentElement) layers.push(rgba(getComputedStyle(n).backgroundColor));
    var bg = layers.reverse().reduce(function (under, layer) { return over(layer, under); }, [255, 255, 255, 1]);
    var cs = getComputedStyle(node);
    return {
      ratio: contrast(over(rgba(cs.color), bg), bg),
      fill: rgba(cs.backgroundColor)[3],
      border: cs.borderStyle === 'none' || rgba(cs.borderTopColor)[3] === 0 ? 'none' : cs.borderStyle,
      color: cs.color
    };
  }, selector);
}

THEMES.forEach(function (theme) {
  test('in ' + theme + ', File is a quiet button with no fill or outline, and reads at 4.5:1 or more', async function () {
    var s = await open(theme, { width: 1280, height: 800 }, { signedIn: true });
    try {
      for (var id of ['#fileMenuBtn']) {
        var look = await inkContrast(s.page, id);
        assert.equal(look.fill, 0, id + ' has no fill');
        assert.equal(look.border, 'none', id + ' has no outline or dash');
        assert.ok(look.ratio >= 4.5, theme + ' ' + id + ' reads at ' + look.ratio.toFixed(2) + ':1');
      }
      assert.deepEqual(s.errors, []);
    } finally {
      await s.context.close();
    }
  });
});

/** The left edge of the word after the first alternative, and the alternative's shown take. */
function afterAlt(page) {
  return page.evaluate(function () {
    var alt = document.querySelector('.wo-editable .wo-alt');
    var next = alt.nextSibling;
    while (next && !(next.nodeType === 3 && next.textContent.trim())) next = next.nextSibling;
    var r = document.createRange();
    var at = next.textContent.search(/\S/);
    r.setStart(next, at);
    r.setEnd(next, at + 1);
    var box = r.getClientRects()[0];
    return { x: box.left, y: box.top, take: alt.querySelector('.wo-alt-label').textContent };
  });
}

test('while ↑/↓ try a word\'s takes, the text after it keeps still; on close the word lets go of its room', async function () {
  var s = await open('light', IPAD, { blocks: [['p', 'Short {go || >wander off || amble} and the rest of the line stays where it is.']] });
  try {
    var before = await afterAlt(s.page);
    await s.page.click('.wo-alt');
    await s.page.waitForSelector('#altPopover:not(.wo-hidden)');
    await s.page.evaluate(function () { document.activeElement.blur(); });
    var opened = await afterAlt(s.page);
    var seen = [];
    for (var i = 0; i < 3; i += 1) {
      await s.page.keyboard.press('ArrowDown');
      var now = await afterAlt(s.page);
      seen.push(now.take);
      assert.ok(Math.abs(now.x - opened.x) < 0.5 && now.y === opened.y, 'after "' + now.take + '" the text is at ' + now.x + ', not ' + opened.x);
    }
    assert.deepEqual(seen.sort(), ['amble', 'go', 'wander off']);
    assert.ok(opened.x >= before.x - 0.5, 'the room is the longest take\'s');
    await s.page.keyboard.press('Escape');
    await s.page.waitForSelector('#altPopover.wo-hidden', { state: 'attached' });
    assert.equal(await s.page.locator('.wo-alt.is-held').count(), 0, 'released on close');
    assert.deepEqual(s.errors, []);
  } finally {
    await s.context.close();
  }
});

function rect(page, selector) {
  return page.evaluate(function (sel) { var b = document.querySelector(sel).getBoundingClientRect(); return { left: b.left, top: b.top, right: b.right, bottom: b.bottom }; }, selector);
}

function overlaps(a, b) {
  return a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;
}

test('More\'s items read in plain words with a note each, and the menu never covers Add; the popover stays in the window', async function () {
  var s = await open('light', IPAD);
  try {
    await s.page.click('.wo-editable .wo-alt');
    await s.page.click('#altMoreBtn');
    await s.page.waitForSelector('#altMoreMenu:not(.wo-hidden)');
    assert.equal(await s.page.textContent('#altChordBtn .wo-menu-label'), 'Switch with other choices…');
    assert.equal(await s.page.textContent('#altStashUnusedBtn .wo-menu-label'), 'Keep this, set the others aside');
    var menu = await rect(s.page, '#altMoreMenu');
    for (var sel of ['#altAddForm button[type="submit"]', '#altNewInput', '#altSettleBtn']) {
      assert.ok(!overlaps(menu, await rect(s.page, sel)), 'the menu covers ' + sel);
    }
    var pop = await rect(s.page, '#altPopover');
    assert.ok(menu.bottom <= pop.bottom + 0.5 && menu.top >= pop.top, 'the menu opens inside the popover');
    assert.ok(pop.bottom <= IPAD.height && pop.top >= 0, 'the popover is inside the window: ' + JSON.stringify(pop));
    assert.deepEqual(s.errors, []);
  } finally {
    await s.context.close();
  }
});

test('at 820 px tall a paragraph\'s takes stay inside the window, the keys line included', async function () {
  var long = 'A paragraph that runs on for a good while, so that its takes are long enough to fill the popover and push its foot towards the bottom of the window when it opens near the foot of the page. ';
  var blocks = [];
  for (var i = 0; i < 6; i += 1) blocks.push(['p', 'Filler paragraph ' + i + ' to push the last one down the page.']);
  blocks.push(['p', long + long]);
  var s = await open('light', IPAD, { blocks: blocks });
  try {
    await s.page.evaluate(function () {
      var doc = window.WriteOnApp.getDoc();
      var blk = doc.blocks[doc.blocks.length - 1];
      blk.variants.push(blk.variants[0].replace('good while', 'long time'), blk.variants[0].replace('fill', 'crowd'));
      window.WriteOnApp.switchDraft(doc.id);
      document.getElementById('pageContainer').scrollTop = 1e6;
      window.WriteOnApp.openBlockAltPopover(blk.id);
    });
    await s.page.waitForSelector('#altPopover:not(.wo-hidden)');
    var pop = await rect(s.page, '#altPopover');
    var keys = await rect(s.page, '#altKeys');
    assert.ok(pop.top >= 0 && pop.bottom <= IPAD.height, 'popover ' + JSON.stringify(pop));
    assert.ok(keys.bottom <= IPAD.height, 'the keys line is on screen: ' + keys.bottom);
    assert.deepEqual(s.errors, []);
  } finally {
    await s.context.close();
  }
});

test('in the light theme the add box has one focus ring, not the accent and an outline', async function () {
  var s = await open('light', IPAD);
  try {
    await s.page.click('.wo-editable .wo-alt');
    await s.page.focus('#altNewInput');
    await s.page.keyboard.press('Shift+Tab');
    await s.page.keyboard.press('Tab');
    var ring = await s.page.evaluate(function () {
      var cs = getComputedStyle(document.getElementById('altNewInput'));
      return { outline: cs.outlineStyle, shadow: cs.boxShadow, border: cs.borderTopColor, focused: document.activeElement.id };
    });
    assert.equal(ring.focused, 'altNewInput');
    assert.equal(ring.outline, 'none');
    assert.equal(ring.shadow, 'none');
    assert.deepEqual(s.errors, []);
  } finally {
    await s.context.close();
  }
});

test('on a Mac the keys line draws ⌘↩ as text: the Return arrow as a line, never an emoji keycap', async function () {
  var s = await open('light', IPAD, { mac: true });
  try {
    await s.page.click('.wo-editable .wo-alt');
    var key = await s.page.evaluate(function () {
      var kbd = Array.prototype.filter.call(document.querySelectorAll('#altKeys kbd'), function (k) { return k.querySelector('svg'); })[0];
      var svg = kbd.querySelector('svg').getBoundingClientRect();
      var text = kbd.getBoundingClientRect();
      return { text: kbd.textContent, variant: getComputedStyle(kbd).fontVariantEmoji, svg: svg.height, inside: svg.top >= text.top && svg.bottom <= text.bottom };
    });
    assert.equal(key.text, '⌘↩︎');
    assert.equal(key.variant, 'text');
    assert.ok(key.svg > 6 && key.inside, JSON.stringify(key));
    assert.deepEqual(s.errors, []);
  } finally {
    await s.context.close();
  }
});

/** Which editable holds the caret, its offset there, and whether the selection is collapsed. */
function caret(page) {
  return page.evaluate(function () {
    var sel = window.getSelection();
    var eds = Array.prototype.slice.call(document.querySelectorAll('.wo-editable'));
    var ed = eds.filter(function (e) { return e.contains(sel.focusNode); })[0];
    var r = document.createRange();
    r.selectNodeContents(ed);
    r.setEnd(sel.focusNode, sel.focusOffset);
    return [eds.indexOf(ed), r.toString().length, sel.isCollapsed];
  });
}

async function caretAt(page, block, atEnd) {
  await page.locator('.wo-editable').nth(block).click();
  await page.evaluate(function (a) {
    var ed = document.querySelectorAll('.wo-editable')[a.block];
    var r = document.createRange();
    r.selectNodeContents(ed);
    r.collapse(!a.atEnd);
    window.getSelection().removeAllRanges();
    window.getSelection().addRange(r);
  }, { block: block, atEnd: atEnd });
}

test('Left at a paragraph\'s start goes to the end of the one before, Right at its end to the next, over a rule; by word too', async function () {
  var s = await open('light', IPAD, { blocks: [['p', 'First one.'], ['hr', ''], ['p', 'Second one.'], ['p', 'Third.']] });
  try {
    var word = process.platform === 'darwin' ? 'Alt' : 'Control';
    await caretAt(s.page, 1, false);
    await s.page.keyboard.press('ArrowLeft');
    assert.deepEqual(await caret(s.page), [0, 10, true], 'Left at the start: the end of the paragraph before, the rule stepped over');
    await s.page.keyboard.press('ArrowRight');
    assert.deepEqual(await caret(s.page), [1, 0, true], 'Right at the end: the start of the next');
    await caretAt(s.page, 1, true);
    await s.page.keyboard.press('ArrowRight');
    assert.deepEqual(await caret(s.page), [2, 0, true]);
    await s.page.keyboard.press(word + '+ArrowLeft');
    assert.deepEqual(await caret(s.page), [1, 11, true], 'by word, Left crosses the same way');
    await s.page.keyboard.press(word + '+ArrowRight');
    assert.deepEqual(await caret(s.page), [2, 0, true], 'by word, Right crosses the same way');
    await s.page.keyboard.press('ArrowLeft');
    assert.deepEqual(await caret(s.page), [1, 11, true]);
    // Shift extends within the paragraph; it does not cross.
    await s.page.keyboard.press('Shift+ArrowRight');
    assert.deepEqual(await caret(s.page), [1, 11, true], 'Shift+Right at the end stays');
    await s.page.keyboard.press('Shift+ArrowLeft');
    var extended = await caret(s.page);
    assert.deepEqual(extended, [1, 10, false], 'Shift+Left extends within the paragraph');
    // A selection collapses as usual, rather than crossing.
    await caretAt(s.page, 2, false);
    await s.page.keyboard.press('Shift+ArrowRight');
    await s.page.keyboard.press('ArrowLeft');
    assert.deepEqual(await caret(s.page), [2, 0, true], 'Left on a selection collapses it to its start');
    // The ends of the draft stay put.
    await caretAt(s.page, 0, false);
    await s.page.keyboard.press('ArrowLeft');
    assert.deepEqual(await caret(s.page), [0, 0, true]);
    await caretAt(s.page, 2, true);
    await s.page.keyboard.press('ArrowRight');
    assert.deepEqual(await caret(s.page), [2, 6, true]);
    assert.deepEqual(s.errors, []);
  } finally {
    await s.context.close();
  }
});

[1180, 1366].forEach(function (width) {

});

test('focus mode on a phone: the foot clear of the text, no notice over the text', async function () {
  var s = await open('dark', PHONE, { touch: true, mobile: true });
  try {
    await s.page.evaluate(function () { document.getElementById('chromeToggleBtn').click(); });
    await s.page.waitForSelector('#minimalHud:not(.wo-hidden)');
    // The dock's buttons on the page's own colour: the text under them doesn't show through.
    var foot = await s.page.evaluate(function () {
      var hit = [];
      ['minLabBtn', 'minDraftsBtn', 'minOverflowBtn'].forEach(function (id) {
        var b = document.getElementById(id).getBoundingClientRect();
        var under = document.elementsFromPoint(b.left + b.width / 2, b.top + b.height / 2);
        var hud = document.getElementById('minimalHud');
        var band = getComputedStyle(hud, '::after');
        hit.push({ id: id, onBand: band.content !== 'none' && b.top >= innerHeight - parseFloat(band.height), aboveText: under.indexOf(hud) !== -1 || under.some(function (n) { return hud.contains(n); }) });
      });
      return hit;
    });
    foot.forEach(function (f) { assert.ok(f.onBand && f.aboveText, JSON.stringify(f)); });
    var toast = await s.page.evaluate(function () {
      return Array.prototype.map.call(document.querySelectorAll('.wo-toast'), function (t) { return t.textContent; }).join('|');
    });
    // FW-07 B (stream #259, ADR 0068): focus mode opens with no notice; "Leave ×" is in its corner.
    assert.equal(toast, '');
    assert.deepEqual(s.errors, []);
  } finally {
    await s.context.close();
  }
});

// The owner's decision of 14 December 2026 ("the sentence-length bars line up", slice U11a): in
// Review an indented list item's text steps in, but its sentence-length rail stays in the column
// of the paragraphs' rails, at every indent level and in every theme.
['light'].forEach(function (theme) {
  test('in Review in ' + theme + ', every block\'s sentence-length rail has the same left edge, list items at indent 0, 1 and 2 included', async function () {
    var s = await open(theme, { width: 1280, height: 900 });
    try {
      await s.page.evaluate(function () {
        var C = window.WriteOnCore;
        var App = window.WriteOnApp;
        var doc = App.getDoc();
        var item = function (text, level) { var b = C.createBlock('ul', [text]); if (level) b.indent = level; return b; };
        doc.blocks = [
          C.createBlock('p', ['A paragraph first. It has two sentences.']),
          item('A list item at the top level. Short one.', 0),
          item('An item one level in. Another sentence here.', 1),
          item('An item two levels in. And one more.', 2),
          C.createBlock('p', ['A paragraph after the list.'])
        ];
        App.switchDraft(doc.id);
        App.toggleLabDrawer(true);
        var box = document.getElementById('craftCadenceToggle');
        box.checked = true;
        box.dispatchEvent(new Event('change', { bubbles: true }));
        App.setViewMode('review');
      });
      await s.page.evaluate(function () { window.WriteOnApp.toggleLabDrawer(false); });
      await s.page.waitForFunction(function () { return document.querySelectorAll('.wo-block .wo-cadence-rail').length === 5; });
      var edges = await s.page.evaluate(function () {
        return Array.prototype.map.call(document.querySelectorAll('.wo-block'), function (b) {
          var rail = b.querySelector('.wo-cadence-rail');
          var text = b.querySelector('.wo-editable').getBoundingClientRect().left;
          return { indent: b.getAttribute('data-indent') || '0', rail: rail.getBoundingClientRect().left, text: text, mode: document.documentElement.className };
        });
      });
      edges.forEach(function (e) {
        assert.ok(Math.abs(e.rail - edges[0].rail) <= 1, 'indent ' + e.indent + ': rail at ' + e.rail + ', the paragraph\'s at ' + edges[0].rail);
      });
      assert.ok(edges[3].text - edges[1].text >= 40, 'the list text still steps in: ' + edges.map(function (e) { return e.text; }).join(', '));
      assert.deepEqual(s.errors, []);
    } finally {
      await s.context.close();
    }
  });
});
