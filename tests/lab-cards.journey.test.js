'use strict';

// Slice U11c (issue #21; the owner's decisions of 13 December): the Overflow's and the Lab's card
// buttons are quiet words with no box that keep a 44 px hit area by touch, and a card's actions row
// is no taller than two lines of its text; the Lab's header is one row (the checks' switch, then
// Ideas… beside it) above the sections; no checkbox is drawn in the
// browser's own blue.
var test = require('node:test');
var assert = require('node:assert/strict');
var staticPage = require('./helpers/chromium.js').staticPage;

var app = staticPage();

var THEMES = ['tock-light', 'tock-dark', 'gwilym-light', 'gwilym-dark'];
var IPAD = { width: 1180, height: 820 };
var PHONE = { width: 390, height: 844 };
var DRAFT = [
  'The tide came in late, and the boats waited for the tide to settle before they moved.',
  'You will find that the system is simple. You will find that the cost is low. You will find that we are here to help.'
];



/** The app in theme at viewport, by touch when asked, on a draft with one Overflow card and its checks on. */
async function openIn(theme, viewport, touch) {
  var context = await app.browser.newContext({ viewport: viewport, hasTouch: touch, isMobile: touch });
  var page = await context.newPage();
  var errors = [];
  page.on('pageerror', function (err) { errors.push(err.message); });
  await page.addInitScript(function (t) {
    if (!localStorage.getItem('writeon_settings_v1')) localStorage.setItem('writeon_settings_v1', JSON.stringify({ theme: t }));
  }, theme);
  await page.goto(app.baseUrl);
  await page.waitForSelector('.wo-editable');
  await page.evaluate(function (text) {
    var App = window.WriteOnApp;
    var draft = window.WriteOnCore.parseWorkingMarkdown(text.join('\n\n') + '\n', { title: 'Harbour' });
    draft.meta = { clearWriting: true };
    draft.overflow = [{ id: 'ov-1', text: 'A spare line about the harbour.', createdAt: 1 }];
    App.getState().docs.unshift(draft);
    App.switchDraft(draft.id);
    var rhythm = document.getElementById('craftCadenceToggle');
    rhythm.checked = true;
    rhythm.dispatchEvent(new Event('change', { bubbles: true }));
  }, DRAFT);
  await frames(page);
  return { context: context, page: page, errors: errors };
}

function frames(page) {
  return page.evaluate(function () { return new Promise(function (r) { requestAnimationFrame(function () { requestAnimationFrame(r); }); }); });
}

/** Each visible quiet button in the cards under selector: its drawn box, its hit area and its row. */
function cardButtons(page, selector) {
  return page.evaluate(function (sel) {
    function rgba(c) { var v = (c.match(/[\d.]+/g) || []).map(Number); return { r: v[0], g: v[1], b: v[2], a: v.length > 3 ? v[3] : 1 }; }
    function lum(c) {
      return [c.r, c.g, c.b].map(function (v) { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); })
        .reduce(function (sum, v, i) { return sum + v * [0.2126, 0.7152, 0.0722][i]; }, 0);
    }
    function ground(node) {
      for (var n = node; n; n = n.parentElement) {
        var bg = rgba(getComputedStyle(n).backgroundColor);
        if (bg.a === 1) return bg;
      }
      return { r: 255, g: 255, b: 255, a: 1 };
    }
    return Array.prototype.filter.call(document.querySelectorAll(sel + ' .wo-card-actions .wo-btn'), function (b) {
      return b.getClientRects().length > 0;
    }).map(function (b) {
      var r = b.getBoundingClientRect();
      var cx = r.left + r.width / 2;
      var cy = r.top + r.height / 2;
      var hit = function (x, y) { var at = document.elementFromPoint(x, y); return Boolean(at && at.closest('button') === b); };
      var cs = getComputedStyle(b);
      var card = b.closest('.wo-card');
      var row = b.closest('.wo-card-actions');
      var text = card.querySelector('.wo-card-text');
      var x = lum(rgba(cs.color));
      var y = lum(ground(b));
      return {
        label: b.textContent,
        quiet: b.classList.contains('wo-btn-quiet'),
        width: r.width,
        drawnHeight: r.height,
        hitTop: hit(cx, cy - 21),
        hitBottom: hit(cx, cy + 21),
        background: cs.backgroundColor,
        border: cs.borderTopColor,
        ratio: (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05),
        rowHeight: row.getBoundingClientRect().height,
        rowButtons: row.querySelectorAll('.wo-btn').length,
        textLine: parseFloat(getComputedStyle(text).lineHeight)
      };
    });
  }, selector);
}

/**
 * `phone`: at a phone's width by touch a quiet button is 44 px tall as drawn (ED-10 B, stream #259, the
 * owner's choice of 24 December 2026); wider it is drawn small over a 44 px hit area, as U11c left it.
 */
function checkQuiet(buttons, where, phone) {
  assert.ok(buttons.length > 0, where + ': buttons found');
  buttons.forEach(function (b) {
    var name = where + ' “' + b.label + '”';
    assert.ok(b.quiet, name + ': a quiet button');
    assert.equal(b.background, 'rgba(0, 0, 0, 0)', name + ': no fill');
    assert.equal(b.border, 'rgba(0, 0, 0, 0)', name + ': no box');
    if (phone) assert.ok(b.drawnHeight >= 44 && b.drawnHeight < 48, name + ': drawn 44 px tall on a phone: ' + b.drawnHeight);
    else assert.ok(b.drawnHeight < 44, name + ': drawn smaller than 44 px: ' + b.drawnHeight);
    assert.ok(b.width >= 44, name + ': 44 px wide to a finger: ' + b.width);
    assert.ok(b.ratio >= 4.5, name + ': readable: ' + b.ratio.toFixed(2));
  });
}

test('by touch, in every theme, the Overflow card\'s Use, Edit, Copy and Delete are quiet words with a 44 px hit area, in a row no taller than two lines', async function () {
  for (var t = 0; t < THEMES.length; t += 1) {
    var app = await openIn(THEMES[t], IPAD, true);
    try {
      await app.page.evaluate(function () { window.WriteOnApp.toggleOverflowDrawer(true); });
      await frames(app.page);
      var buttons = await cardButtons(app.page, '#overflowList');
      var where = THEMES[t] + ', Overflow';
      assert.deepEqual(buttons.map(function (b) { return b.label; }), ['Use', 'Edit', 'Copy', 'Delete'], where + ': the same four, in order');
      checkQuiet(buttons, where);
      buttons.forEach(function (b) {
        assert.ok(b.hitTop && b.hitBottom, where + ' “' + b.label + '”: a tap 21 px above or below its middle lands on it');
        assert.ok(b.rowHeight <= 2 * b.textLine + 0.5, where + ': the row is ' + b.rowHeight + ' px, two lines are ' + 2 * b.textLine);
      });
      assert.deepEqual(app.errors, []);
    } finally {
      await app.context.close();
    }
  }
});

test('by touch, on an iPad and a phone, every Lab card\'s buttons are quiet with a 44 px hit area, a one-row card no taller than two lines', async function () {
  var setups = [['tock-light', IPAD], ['tock-light', PHONE]];
  for (var s = 0; s < setups.length; s += 1) {
    var app = await openIn(setups[s][0], setups[s][1], true);
    try {
      await app.page.evaluate(function () { window.WriteOnApp.toggleLabDrawer(true); });
      await frames(app.page);
      var where = setups[s][0] + ' at ' + setups[s][1].width + ', the Lab';
      var buttons = await cardButtons(app.page, '#labDrawer');
      var phone = setups[s][1] === PHONE;
      checkQuiet(buttons, where, phone);
      assert.ok(buttons.some(function (b) { return b.label === 'Show me'; }), where + ': Show me is among them');
      var hitArea = await app.page.evaluate(function () {
        return Array.prototype.map.call(document.querySelectorAll('#labDrawer .wo-card-actions .wo-btn-quiet'), function (b) {
          return getComputedStyle(b, '::after').height;
        });
      });
      assert.ok(hitArea.every(function (h) { return h === '44px'; }), where + ': each keeps a 44 px hit area: ' + hitArea.join(', '));
      buttons.filter(function (b) { return b.rowButtons <= 2; }).forEach(function (b) {
        // On a phone the row is as tall as its 44 px buttons, and no taller.
        var most = phone ? 44.5 : 2 * b.textLine + 0.5;
        assert.ok(b.rowHeight <= most, where + ': a row of ' + b.rowButtons + ' is ' + b.rowHeight + ' px, at most ' + most);
      });
      assert.deepEqual(app.errors, []);
    } finally {
      await app.context.close();
    }
  }
});

test('the Lab\'s header is one row: the switch, then Ideas… beside it while the checks are on, above the scores, in light at 1180 and on a phone', async function () {
  var setups = [['tock-light', IPAD, false], ['tock-light', PHONE, true]];
  for (var s = 0; s < setups.length; s += 1) {
    var app = await openIn(setups[s][0], setups[s][1], setups[s][2]);
    try {
      await app.page.evaluate(function () { window.WriteOnApp.toggleLabDrawer(true); });
      await frames(app.page);
      var look = function () {
        return app.page.evaluate(function () {
          function box(n) {
            var r = n.getBoundingClientRect();
            return { left: r.left, right: r.right, top: r.top, bottom: r.bottom, middle: (r.top + r.bottom) / 2 };
          }
          var ideas = document.getElementById('labIdeasBtn');
          return {
            head: box(document.querySelector('#labDrawer .wo-drawer-header')),
            row: box(document.getElementById('labClearWriting')),
            toggle: box(document.querySelector('#labClearWriting label')),
            ideas: box(ideas),
            scores: box(document.getElementById('labScores')),
            ideasBox: getComputedStyle(ideas).borderTopColor + ' ' + getComputedStyle(ideas).backgroundColor
          };
        });
      };
      var at = await look();
      var where = setups[s][0] + ' at ' + setups[s][1].width;
      assert.ok(at.head.bottom <= at.row.top + 0.5, where + ': the row under the heading');
      assert.ok(Math.abs(at.toggle.left - at.row.left) < 1, where + ': the switch at the row\'s left: ' + at.toggle.left + ' and ' + at.row.left);
      assert.ok(at.ideas.left >= at.toggle.right, where + ': Ideas… after the switch');
      assert.ok(Math.abs(at.ideas.middle - at.toggle.middle) < 2, where + ': on one line: ' + at.ideas.middle + ' and ' + at.toggle.middle);
      assert.ok(at.row.bottom <= at.scores.top + 0.5, where + ': then the scores');
      assert.equal(at.ideasBox, 'rgba(0, 0, 0, 0) rgba(0, 0, 0, 0)', where + ': Ideas… a quiet button');
      if (setups[s][2]) await app.page.tap('#labClearWriting label'); else await app.page.click('#labClearWriting label');
      await frames(app.page);
      var off = await look();
      assert.equal(off.ideas.right - off.ideas.left, 0, where + ': no Ideas… while the checks are off');
      assert.ok(Math.abs(off.toggle.top - at.toggle.top) < 2 && Math.abs(off.scores.top - at.scores.top) < 6, where + ': and the switch stays under the pointer: ' + JSON.stringify([at, off]));
      assert.deepEqual(app.errors, []);
    } finally {
      await app.context.close();
    }
  }
});

test('in every theme, no checkbox is drawn in the browser\'s own blue: each takes the theme\'s accent', async function () {
  for (var t = 0; t < THEMES.length; t += 1) {
    var app = await openIn(THEMES[t], IPAD, false);
    try {
      var look = await app.page.evaluate(function () {
        var swatch = document.createElement('span');
        swatch.style.color = getComputedStyle(document.documentElement).getPropertyValue('--wo-accent');
        document.body.appendChild(swatch);
        var accent = getComputedStyle(swatch).color;
        swatch.remove();
        var boxes = Array.prototype.map.call(document.querySelectorAll('input[type="checkbox"]'), function (c) {
          return { id: c.id || c.className, accent: getComputedStyle(c).accentColor };
        });
        return { accent: accent, boxes: boxes };
      });
      assert.ok(look.boxes.length > 10, THEMES[t] + ': the page\'s checkboxes');
      var off = look.boxes.filter(function (b) { return b.accent !== look.accent; });
      assert.deepEqual(off, [], THEMES[t] + ': every checkbox in ' + look.accent);
      assert.deepEqual(app.errors, []);
    } finally {
      await app.context.close();
    }
  }
});

// The owner, 14 December 2026 ("the Overflow's writing box matches its cards", slice U11c): the box
// where a note is written before "+ Stash card" has the cards' face, size and line height, and grows
// with its text so the whole note shows; once the card is stashed it is back to its starting height.
test('in light, Overflow\'s writing box is in the cards\' face, grows with the note and shrinks back once stashed', async function () {
  var setups = [['tock-light', IPAD, false], ['tock-light', IPAD, true]];
  for (var s = 0; s < setups.length; s += 1) {
    var app = await openIn(setups[s][0], setups[s][1], setups[s][2]);
    var where = setups[s][0] + (setups[s][2] ? ' by touch' : '');
    try {
      await app.page.evaluate(function () { window.WriteOnApp.toggleOverflowDrawer(true); });
      await frames(app.page);
      var type = await app.page.evaluate(function () {
        function look(n) { var cs = getComputedStyle(n); return [cs.fontFamily, cs.fontSize, cs.lineHeight].join(' | '); }
        return { box: look(document.getElementById('overflowInput')), card: look(document.querySelector('#overflowList .wo-card-text')) };
      });
      assert.equal(type.box, type.card, where + ': the box\'s type is the cards\'');
      var start = await app.page.evaluate(function () { return document.getElementById('overflowInput').getBoundingClientRect().height; });
      await app.page.focus('#overflowInput');
      for (var i = 0; i < 6; i += 1) {
        await app.page.keyboard.type('A line of the note, long enough to say something ' + i + '.');
        await app.page.keyboard.press('Shift+Enter');
      }
      var grown = await app.page.evaluate(function () {
        var box = document.getElementById('overflowInput');
        return { scroll: box.scrollHeight, client: box.clientHeight, height: box.getBoundingClientRect().height };
      });
      assert.ok(grown.height > start, where + ': it grew from ' + start + ' to ' + grown.height);
      assert.ok(Math.abs(grown.scroll - grown.client) <= 1, where + ': the whole note shows, no scrolling inside: ' + JSON.stringify(grown));
      await app.page.click('#overflowAddForm button[type="submit"]');
      await frames(app.page);
      var after = await app.page.evaluate(function () {
        return { value: document.getElementById('overflowInput').value, height: document.getElementById('overflowInput').getBoundingClientRect().height };
      });
      assert.equal(after.value, '', where + ': stashed');
      assert.ok(Math.abs(after.height - start) < 0.5, where + ': back to ' + start + ', is ' + after.height);
      assert.deepEqual(app.errors, []);
    } finally {
      await app.context.close();
    }
  }
});
