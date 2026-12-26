'use strict';

// Room on touch (design review 2, DR9, issue #21; findings 3 and 4), in real Chromium at 390, 820 and
// 1180 by touch and 1366 with a mouse, in light and Midnight blue. The page's tags are one quiet line
// above the title that opens today's editor on a tap (Esc closes it back); a draft with no tags shows
// nothing. By touch the Drafts list's chips, + New, + Folder, the shelf switch, the top bar's word
// count, the gutter's takes badge and the takes popover's radios are drawn small (under 36 px tall)
// and keep a 44 x 44 target as an invisible ::after; no two targets overlap. A Drafts row is its three
// lines (on a phone its title and one line, slice L1), its `…` on the title's line. The rules are checked in jsdom (tests/tags.e2e.test.js).
var test = require('node:test');
var assert = require('node:assert/strict');
var staticPage = require('./helpers/chromium.js').staticPage;

var app = staticPage();

var THEMES = ['light', 'jason-midnight'];
var SIZES = [
  { width: 390, height: 844, touch: true },
  { width: 820, height: 1180, touch: true },
  { width: 1180, height: 820, touch: true },
  { width: 1366, height: 900, touch: false }
];
var SEED = '# Roads and the council\n\nThe {first || >opening || plainest} line of the piece.\n\nA second paragraph.\n';



/** The app in `theme` at `size`, on the welcome draft; with `tagged`, on a draft tagged #council #roads holding a take and a paragraph's two takes. */
async function open(theme, size, tagged) {
  var context = await app.browser.newContext({ viewport: { width: size.width, height: size.height }, hasTouch: size.touch, isMobile: size.touch });
  var page = await context.newPage();
  var errors = [];
  page.on('pageerror', function (err) { errors.push(err.message); });
  await page.addInitScript(function (t) {
    if (!localStorage.getItem('writeon_settings_v1')) localStorage.setItem('writeon_settings_v1', JSON.stringify({ theme: t }));
  }, theme);
  await page.goto(app.baseUrl);
  await page.waitForSelector('.wo-editable');
  if (tagged) {
    await page.evaluate(function (md) {
      var App = window.WriteOnApp;
      var d = window.WriteOnCore.parseWorkingMarkdown(md, { title: 'Roads and the council' });
      d.meta.tags = ['council', 'roads'];
      var last = d.blocks[d.blocks.length - 1];
      last.variants = [last.variants[0], 'A second take on it.'];
      last.activeVariant = 0;
      App.getState().docs.unshift(d);
      App.switchDraft(d.id);
    }, SEED);
  }
  return { context: context, page: page, errors: errors };
}

function press(page, size, selector) {
  return size.touch ? page.tap(selector) : page.click(selector);
}

/** What lies between the page's top and the title: each shown element's height. */
function aboveTitle(page) {
  return page.evaluate(function () {
    var title = document.querySelector('#editorContainer .wo-block').getBoundingClientRect();
    var shown = Array.prototype.filter.call(document.querySelectorAll('#draftTags, #finishedNote'), function (n) {
      return n.getClientRects().length > 0;
    });
    return { titleTop: title.top, parts: shown.map(function (n) { var r = n.getBoundingClientRect(); return { id: n.id, height: r.height, bottom: r.bottom }; }) };
  });
}

test('the page\'s tags are one quiet line that opens the editor; Esc closes it; an untagged draft shows none', async function () {
  for (var s = 0; s < SIZES.length; s += 1) {
    for (var t = 0; t < THEMES.length; t += 1) {
      var size = SIZES[s];
      var where = THEMES[t] + ' at ' + size.width + (size.touch ? ' (touch)' : '');
      var opened = await open(THEMES[t], size, true);
      var page = opened.page;
      var above = await aboveTitle(page);
      assert.deepEqual(above.parts.map(function (p) { return p.id; }), ['draftTags'], where + ': only the tags line above the title');
      above.parts.forEach(function (p) {
        assert.ok(p.height <= 24, where + ': ' + p.id + ' is one text line (' + p.height + ' px)');
        assert.ok(p.bottom <= above.titleTop, where + ': ' + p.id + ' above the title');
      });
      assert.equal(await page.textContent('#draftTags'), '#council #roads', where + ': the line');
      assert.equal(await page.locator('#draftTags input, #draftTags .wo-tag-act').count(), 0, where + ': no field and no × on the line');
      await press(page, size, '#draftTags .wo-page-tags-line');
      assert.equal(await page.evaluate(function () { return document.activeElement.className; }), 'wo-tag-input', where + ': a tap opens the editor with the focus in its field');
      assert.equal(await page.locator('#draftTags .wo-tag-act').count(), 2, where + ': each tag with its ×, as today');
      await page.keyboard.press('Escape');
      assert.equal(await page.locator('#draftTags .wo-page-tags-line').count(), 1, where + ': Esc closes it back to the line');
      assert.equal(await page.locator('#draftTags input').count(), 0, where + ': the field is gone');

      await page.evaluate(function () {
        var App = window.WriteOnApp;
        var welcome = App.getState().docs.filter(function (d) { return !(d.meta && d.meta.tags && d.meta.tags.length); })[0];
        App.switchDraft(welcome.id);
      });
      assert.equal(await page.locator('#draftTags').isVisible(), false, where + ': a draft with no tags shows no line');
      assert.deepEqual(opened.errors, [], where + ': no page errors');
      await opened.context.close();
    }
  }
});

/**
 * In the page: each visible control matching a selector, its drawn box and whether a press at each
 * edge of a 44 x 44 box around its centre (2 px in) lands on it. A press lands on what
 * elementFromPoint finds there, so this also finds a neighbour's target lying over it.
 */
var TARGETS = function (selectors) {
  function inView(r) { return r.left >= 0 && r.top >= 0 && r.right <= innerWidth && r.bottom <= innerHeight; }
  var out = [];
  selectors.forEach(function (sel) {
    Array.prototype.forEach.call(document.querySelectorAll(sel), function (n) {
      if (!n.getClientRects().length || getComputedStyle(n).visibility === 'hidden') return;
      var r = n.getBoundingClientRect();
      var clip = n.closest('.wo-tag-chips');
      if (clip) {
        var c = clip.getBoundingClientRect();
        if (r.left < c.left || r.right > c.right) return; // scrolled out of the chips' row
      }
      var cx = r.left + r.width / 2;
      var cy = r.top + r.height / 2;
      var half = Math.max(r.width, 44) / 2 - 2; // the target spans the padding box, inside a border
      var points = [[cx - half, cy - 21], [cx + half, cy - 21], [cx - half, cy + 21], [cx + half, cy + 21], [cx, cy - 21], [cx, cy + 21], [cx - half, cy], [cx + half, cy]];
      var missed = points.filter(function (p) {
        if (!inView({ left: p[0], top: p[1], right: p[0], bottom: p[1] })) return false;
        var hit = document.elementFromPoint(p[0], p[1]);
        return !(hit && (hit === n || n.contains(hit)));
      }).map(function (p) {
        var hit = document.elementFromPoint(p[0], p[1]);
        return Math.round(p[0] - cx) + ',' + Math.round(p[1] - cy) + ' → ' + (hit ? hit.tagName + '.' + hit.className + '#' + hit.id : 'nothing');
      });
      out.push({ sel: sel, label: n.getAttribute('aria-label') || n.textContent.trim(), height: r.height, hit: getComputedStyle(n, '::after').height, missed: missed });
    });
  });
  return out;
};

// On a phone the gutter's takes badge is 44 px tall as drawn (ED-10 B, stream #259, the owner's
// choice of 24 December 2026); wider it stays drawn small, as below. The Library's three lists were
// drawn tall with it until 26 December (slice L1, the owner's choice of more drafts in view): they
// are drawn small again at every width. And on a phone the folder button is an icon, a 44 px square.
var DRAWN_TALL_ON_A_PHONE = ['#newFolderBtn', '.wo-gutter-btn.has-badge'];

function checkTargets(found, where, expected, phone) {
  var sels = found.map(function (f) { return f.sel; });
  expected.forEach(function (sel) { assert.ok(sels.indexOf(sel) >= 0, where + ': ' + sel + ' is shown'); });
  found.forEach(function (f) {
    var at = where + ', ' + f.sel + ' "' + f.label + '"';
    if (phone && DRAWN_TALL_ON_A_PHONE.indexOf(f.sel) >= 0) assert.ok(f.height >= 44, at + ': drawn 44 px tall on a phone (' + f.height + ')');
    else assert.ok(f.height < 36, at + ': drawn under 36 px tall (' + f.height + ')');
    assert.equal(f.hit, '44px', at + ': a 44 px target as its ::after');
    assert.deepEqual(f.missed, [], at + ': every press within 44 x 44 lands on it, no neighbour over it');
  });
}

test('by touch the controls are drawn small and keep 44 x 44 targets that never overlap', async function () {
  for (var s = 0; s < SIZES.length; s += 1) {
    if (!SIZES[s].touch) continue;
    for (var t = 0; t < THEMES.length; t += 1) {
      var size = SIZES[s];
      var where = THEMES[t] + ' at ' + size.width;
      var opened = await open(THEMES[t], size, true);
      var page = opened.page;
      await page.evaluate(function () {
        var state = window.WriteOnApp.getState();
        state.docs[1].meta.tags = ['harbour', 'sea', 'a'];
        state.settings.draftFolders = ['Essays'];
      });
      await page.tap('#draftsMenuBtn');
      await page.waitForSelector('#draftsSidebar:not(.wo-hidden) .wo-tag-filter');
      checkTargets(await page.evaluate(TARGETS, ['#newDraftBtn', '#newFolderBtn', '.wo-drafts-list-tab', '.wo-tag-filter']), where + ', Drafts',
        ['#newDraftBtn', '#newFolderBtn', '.wo-drafts-list-tab', '.wo-tag-filter'], size.width <= 640);
      await page.tap('#closeDraftsBtn');

      // Write mode (Midnight blue's own on a phone) hides the gutter, badge and all.
      var writeMode = await page.evaluate(function () { return document.documentElement.classList.contains('wo-mode-write'); });
      var page2 = writeMode ? ['.wo-page-tags-line'] : ['.wo-gutter-btn.has-badge', '.wo-page-tags-line'];
      if (size.width > 640) page2.push('.wo-stats-pill');
      checkTargets(await page.evaluate(TARGETS, page2), where + ', the page', page2, size.width <= 640);

      await page.tap('.wo-alt');
      await page.waitForSelector('#altPopover:not(.wo-hidden) .wo-alt-option-row');
      checkTargets(await page.evaluate(TARGETS, ['.wo-alt-radio']), where + ', takes', ['.wo-alt-radio']);
      assert.deepEqual(opened.errors, [], where + ': no page errors');
      await opened.context.close();
    }
  }
});

test('by touch a Drafts row is its three lines (two on a phone, slice L1), its `…` on the title\'s line', async function () {
  var sizes = SIZES.filter(function (s) { return s.width === 390 || s.width === 820; });
  for (var s = 0; s < sizes.length; s += 1) {
    for (var t = 0; t < THEMES.length; t += 1) {
      var where = THEMES[t] + ' at ' + sizes[s].width;
      var opened = await open(THEMES[t], sizes[s], true);
      var page = opened.page;
      await page.tap('#draftsMenuBtn');
      var rows = await page.evaluate(function () {
        return Array.prototype.map.call(document.querySelectorAll('#draftsList .wo-draft-row'), function (row) {
          var title = row.querySelector('.wo-draft-select-title').getBoundingClientRect();
          var more = row.querySelector('.wo-draft-more').getBoundingClientRect();
          return {
            title: row.querySelector('.wo-draft-select-title').textContent,
            height: row.getBoundingClientRect().height,
            lines: Array.prototype.filter.call(row.querySelectorAll('.wo-draft-select-title, .wo-draft-select-line, .wo-draft-first-line'), function (n) { return n.getClientRects().length > 0; }).length,
            titleTop: title.top,
            titleRight: title.right,
            more: { top: more.top, left: more.left, width: more.width, height: more.height }
          };
        });
      });
      assert.ok(rows.length >= 2, where + ': rows shown');
      rows.forEach(function (r) {
        var at = where + ', "' + r.title + '"';
        if (sizes[s].width <= 640) {
          assert.equal(r.lines, 2, at + ': on a phone, the title and one line');
          assert.ok(r.height >= 44 && r.height <= 68, at + ': 44 px or more to tap (' + r.height + ')');
        } else {
          assert.equal(r.lines, 3, at + ': title, line and first line');
          assert.ok(r.height < 90, at + ': under 90 px tall (' + r.height + ')');
        }
        assert.ok(r.more.top <= r.titleTop + 4, at + ': `…` on the title\'s line');
        assert.ok(r.more.left >= r.titleRight - 0.5, at + ': `…` after the title, not over it');
        assert.ok(r.more.width >= 44 && r.more.height >= 44, at + ': `…` a 44 px target');
      });
      await opened.context.close();
    }
  }
});
