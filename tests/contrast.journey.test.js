'use strict';

// Slice DR8 (issue #21, design review 2 of 14 December 2026, findings 1 and 2), in Chromium: in all
// five themes every visible text in the top bar at 1366, the phone's bottom bar at 390, the Drafts
// list (a draft holding takes and ghosts, a row's hover actions measured on hover), the Lab on the
// welcome draft, the takes popover and Publish reads at 4.5:1 or more (3:1 at 24 px, or 18.66 px
// bold). The ink is each text element's computed colour, faded by its opacity onto the stack of
// backgrounds under it up to the first opaque one. The filled accent buttons keep 4.5:1 on hover.
// WRITE_ON_CHROMIUM names a Chromium binary when Playwright's own build isn't installed.
var test = require('node:test');
var assert = require('node:assert/strict');
var staticPage = require('./helpers/chromium.js').staticPage;

var app = staticPage();
var signedInHelper = require('./helpers/signed-in.js');
var signedIn = signedInHelper.signedIn;
var accountReady = signedInHelper.accountReady;

var THEMES = ['light', 'dark', 'jason-midnight', 'gwilym-light', 'gwilym-dark', 'tock-light', 'tock-dark', 'fizzy-light', 'fizzy-dark'];
var DESKTOP = { width: 1366, height: 900 };
var PHONE = { width: 390, height: 844 };
var SEED = '# Roads and the council\n\nThe {first || >opening || plainest} line of the piece.\n\nA paragraph with {~~a ghosted phrase~~} still in it.\n';



/** The app in `theme` at `size` (touch when `size.touch`), on the welcome draft. */
async function open(theme, size) {
  var context = await app.browser.newContext({ viewport: { width: size.width, height: size.height }, hasTouch: !!size.touch, isMobile: !!size.touch });
  var page = await context.newPage();
  var errors = [];
  page.on('pageerror', function (err) { errors.push(err.message); });
  await page.addInitScript(function (t) {
    if (!localStorage.getItem('writeon_settings_v1')) localStorage.setItem('writeon_settings_v1', JSON.stringify({ theme: t }));
  }, theme);
  await signedIn(page); // Publish is only there for a signed-in writer
  await page.goto(app.baseUrl);
  await page.waitForSelector('.wo-editable');
  await accountReady(page);
  await page.evaluate(function () { return document.fonts.ready.then(function () { return true; }); });
  return { context: context, page: page, errors: errors };
}

/** A second draft holding takes and ghosts, opened. */
function seedDraft(page) {
  return page.evaluate(function (md) {
    var App = window.WriteOnApp;
    var d = window.WriteOnCore.parseWorkingMarkdown(md, { title: 'Roads and the council' });
    App.getState().docs.unshift(d);
    App.switchDraft(d.id);
  }, SEED);
}

var LOW_TEXTS = require('./helpers/low-texts.js').LOW_TEXTS;

// Corners (stream #309, slice T3): what each place's corner is, as [selector, in the four themes
// that keep the tokens' own numbers (the numbers main had before corners were tokens), in Midnight
// blue, in the cream theme, in the Fizzy look]. Measured on the walk below, so it costs no page of its own.
var CORNERS = {
  page: [['.wo-page-sheet', '10px', '10px', '20px', '4px'], ['#draftsMenuBtn', '6px', '6px', '999px', '999px'], ['.wo-mode-btn', '999px', '999px', '999px', '999px'],
    ['.wo-block', '6px', '6px', '6px', '6px'], ['.wo-menu', '9px', '6px', '14px', '8px'], ['.wo-menu-item', '6px', '4px', '14px', '6px']],
  lab: [['#labDrawer .wo-finding-card', '8px', '8px', '20px', '4px'], ['#labDrawer .wo-lab-score', '8px', '8px', '20px', '4px']],
  library: [['.wo-drafts-search', '7px', '7px', '14px', '8px'], ['.wo-draft-row', '6px', '6px', '14px', '6px'], ['.wo-drafts-list-tab', '5px', '5px', '10px', '5px']],
  takes: [['#altPopover', '10px', '0px', '20px', '4px'], ['.wo-alt-option-row', '7px', '7px', '14px', '8px']],
  publish: [['#publishModal .wo-modal', '12px', '12px', '20px', '16px'], ['#publishModal .wo-btn-accent', '6px', '6px', '999px', '999px'], ['.wo-switch', '10px', '10px', '10px', '10px']]
};

/** The corners of `place` that are not what the theme should have, as "theme selector: found, not wanted". */
async function wrongCorners(page, theme, place) {
  var column = /^fizzy-/.test(theme) ? 4 : /^tock-/.test(theme) ? 3 : theme === 'jason-midnight' ? 2 : 1;
  var found = await page.evaluate(function (selectors) {
    return selectors.map(function (selector) { return getComputedStyle(document.querySelector(selector)).borderTopLeftRadius; });
  }, CORNERS[place].map(function (row) { return row[0]; }));
  return CORNERS[place]
    .map(function (row, i) { return found[i] === row[column] ? '' : theme + ' ' + row[0] + ': ' + found[i] + ', not ' + row[column]; })
    .filter(Boolean);
}

/** How a place's name is drawn, and where the line under it starts. */
function placeName(page, selector) {
  return page.evaluate(function (sel) {
    var name = document.querySelector(sel);
    var style = getComputedStyle(name);
    // The line of words under it (Publish's help, the Lab's); the Library's buttons stand beside its name on purpose.
    var next = name.parentElement.querySelector('.wo-setting-status, .wo-drawer-sub');
    return {
      ground: style.backgroundColor, ink: style.color, weight: style.fontWeight, turned: style.transform !== 'none',
      alone: !next || next.getBoundingClientRect().top >= name.getBoundingClientRect().bottom - 3
    };
  }, selector);
}

var MARKED = { ground: 'rgb(255, 215, 94)', ink: 'rgb(29, 26, 22)', weight: '800', turned: true, alone: true };

var TAGGED = {
  'fizzy-light': { ground: 'rgb(28, 97, 212)', ink: 'rgb(255, 255, 255)', weight: '800', turned: false, alone: true },
  'fizzy-dark': { ground: 'rgb(114, 173, 251)', ink: 'rgb(13, 24, 29)', weight: '800', turned: false, alone: true }
};

/** What is wrong with the names of the open place: the cream theme marks them with the highlighter and the Fizzy look with a tag, no other theme does, and nothing marks the draft's own title. */
async function wrongNames(page, theme, selectors) {
  var wrong = [];
  var mark = /^tock-/.test(theme) ? MARKED : TAGGED[theme];
  for (var i = 0; i < selectors.length; i += 1) {
    var name = await placeName(page, selectors[i]);
    if (mark ? JSON.stringify(name) !== JSON.stringify(mark) : (name.ground !== 'rgba(0, 0, 0, 0)' || name.turned)) wrong.push(theme + ' ' + selectors[i] + ': ' + JSON.stringify(name));
  }
  var title = await page.evaluate(function () {
    var own = getComputedStyle(document.querySelector('.wo-block[data-type="h1"] .wo-editable'));
    return own.backgroundColor + ' ' + own.transform + ' ' + getComputedStyle(document.getElementById('docTitleInput')).backgroundColor;
  });
  if (title !== 'rgba(0, 0, 0, 0) none rgba(0, 0, 0, 0)') wrong.push(theme + ' the draft\'s own title: ' + title);
  return wrong;
}

async function lowIn(page, theme, where, root, onlyIn) {
  var low = await page.evaluate(LOW_TEXTS, { root: root, onlyIn: onlyIn || null });
  return low.map(function (l) { return theme + ' ' + where + ': ' + l; });
}

test('in every theme, the top bar, Drafts, the Lab, the takes popover and Publish read at 4.5:1 at 1366, their corners are the theme\'s, and only the cream theme and the Fizzy look mark a place\'s name', async function () {
  var low = [];
  var corners = [];
  var names = [];
  for (var t = 0; t < THEMES.length; t += 1) {
    var theme = THEMES[t];
    var s = await open(theme, DESKTOP);
    try {
      var page = s.page;
      await page.mouse.move(683, 880);
      low = low.concat(await lowIn(page, theme, 'top bar', '.wo-topbar'));
      corners = corners.concat(await wrongCorners(page, theme, 'page'));

      // The Lab on the welcome draft.
      await page.click('#labToggleBtn');
      await page.waitForSelector('#labDrawer:not(.wo-hidden) .wo-finding-card');
      await page.mouse.move(683, 880);
      low = low.concat(await lowIn(page, theme, 'Lab', '#labDrawer'));
      corners = corners.concat(await wrongCorners(page, theme, 'lab'));
      names = names.concat(await wrongNames(page, theme, ['#labDrawer .wo-drawer-header h2']));
      low = low.concat(await lowIn(page, theme, 'top bar, Lab open', '.wo-topbar'));
      await page.click('#labToggleBtn');

      // Drafts, with a draft holding takes and ghosts; a row's actions on hover.
      await seedDraft(page);
      await page.click('#draftsMenuBtn');
      await page.waitForSelector('#draftsSidebar:not(.wo-hidden) .wo-draft-mark-ghost');
      await page.mouse.move(683, 880);
      low = low.concat(await lowIn(page, theme, 'Library', '#draftsSidebar'));
      corners = corners.concat(await wrongCorners(page, theme, 'library'));
      names = names.concat(await wrongNames(page, theme, ['#draftsSidebar .wo-drawer-header h2']));
      await page.hover('#draftsList .wo-draft-row:not(.is-current)');
      await page.waitForTimeout(250);
      low = low.concat(await lowIn(page, theme, 'Library row on hover', '#draftsSidebar', '#draftsList .wo-draft-row:not(.is-current)'));
      await page.hover('#newDraftBtn');
      await page.waitForTimeout(250);
      low = low.concat(await lowIn(page, theme, '+ New on hover', '#draftsSidebar', '#newDraftBtn'));
      await page.click('#closeDraftsBtn');

      // The takes popover.
      await page.click('.wo-alt');
      await page.waitForSelector('#altPopover:not(.wo-hidden) .wo-alt-option-row');
      await page.mouse.move(683, 880);
      low = low.concat(await lowIn(page, theme, 'takes', '#altPopover'));
      corners = corners.concat(await wrongCorners(page, theme, 'takes'));
      await page.keyboard.press('Escape');

      // Publish.
      await page.click('#publishModalBtn');
      await page.waitForSelector('#publishModal:not(.wo-hidden)');
      await page.mouse.move(2, 880);
      low = low.concat(await lowIn(page, theme, 'Publish', '#publishModal'));
      corners = corners.concat(await wrongCorners(page, theme, 'publish'));
      names = names.concat(await wrongNames(page, theme, ['#publishHeading']));
      var send = await page.$('#publishModal .wo-btn-accent:not(:disabled)');
      if (send) {
        await send.hover();
        await page.waitForTimeout(250);
        var id = await send.evaluate(function (b) { return b.id; });
        low = low.concat(await lowIn(page, theme, 'Publish accent on hover', '#publishModal', '#' + id));
      }
      assert.deepEqual(s.errors, []);
    } finally {
      await s.context.close();
    }
  }
  assert.deepEqual(low, [], 'below 4.5:1 (3:1 for large text)');
  assert.deepEqual(corners, [], 'corners that are not the theme\'s');
  assert.deepEqual(names, [], 'place names');
});

test('in all five themes, the phone\'s bottom bar and the page\'s tags line read at 4.5:1 at 390 by touch', async function () {
  var low = [];
  for (var t = 0; t < THEMES.length; t += 1) {
    var s = await open(THEMES[t], Object.assign({ touch: true }, PHONE));
    try {
      await s.page.waitForSelector('#mobileBar');
      low = low.concat(await lowIn(s.page, THEMES[t], 'phone bar', '#mobileBar'));
      // The page's tags as one quiet line (DR9).
      await seedDraft(s.page);
      await s.page.evaluate(function () {
        var App = window.WriteOnApp;
        App.getDoc().meta.tags = ['council', 'roads'];
        App.switchDraft(App.getDoc().id);
      });
      await s.page.waitForSelector('#draftTags .wo-page-tags-line');
      low = low.concat(await lowIn(s.page, THEMES[t], 'page tags', '#draftTags'));
      assert.deepEqual(s.errors, []);
    } finally {
      await s.context.close();
    }
  }
  assert.deepEqual(low, [], 'below 4.5:1 (3:1 for large text)');
});

// Stream #309, T8 (a review of #408): the pairs the walk above does not reach, held in the Fizzy look,
// whose colours are its own: the phone's take badge and "⋮", ghosted words, a search's placeholder,
// and the edge of a field (3:1, the mark for a control's boundary).
var FIELD_EDGES = function (root) {
  function rgb(c) { return (c.match(/[\d.]+/g) || []).map(Number); }
  function lum(c) {
    return c.slice(0, 3).map(function (v) { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); })
      .reduce(function (sum, v, i) { return sum + v * [0.2126, 0.7152, 0.0722][i]; }, 0);
  }
  function ratio(a, b) { var x = lum(a); var y = lum(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); }
  function ground(node) {
    for (var n = node; n; n = n.parentElement) {
      var c = rgb(getComputedStyle(n).backgroundColor);
      if (c.length && (c.length < 4 || c[3] === 1)) return c;
    }
    return rgb(getComputedStyle(document.body).backgroundColor);
  }
  var seen = 0;
  var low = [];
  Array.prototype.forEach.call(document.querySelector(root).querySelectorAll('input:not([type="checkbox"]):not([type="radio"]):not([type="range"]):not([type="file"]), textarea, select'), function (node) {
    var style = getComputedStyle(node);
    var edge = rgb(style.borderTopColor);
    if (!node.getClientRects().length || style.borderTopStyle === 'none' || !parseFloat(style.borderTopWidth) || (edge.length > 3 && edge[3] === 0)) return;
    seen += 1;
    var name = node.id || node.className || node.tagName;
    var out = ratio(edge, ground(node.parentElement));
    if (out < 3) low.push(name + ' edge ' + out.toFixed(2));
    if (node.getAttribute('placeholder') && !node.value) {
      var words = ratio(rgb(getComputedStyle(node, '::placeholder').color), ground(node));
      if (words < 4.5) low.push(name + ' placeholder ' + words.toFixed(2));
    }
  });
  return { seen: seen, low: low };
};

test('in the Fizzy look, the phone\'s take badge and ⋮, ghosted words, placeholders and the edges of fields meet AA', async function () {
  var low = [];
  for (var theme of ['fizzy-light', 'fizzy-dark']) {
    for (var size of [Object.assign({ touch: true }, PHONE), DESKTOP]) {
      var s = await open(theme, size);
      try {
        var page = s.page;
        var where = theme + ' ' + size.width;
        await seedDraft(page);
        await page.evaluate(function () {
          var App = window.WriteOnApp;
          var C = window.WriteOnCore;
          var doc = App.getDoc();
          var ghosted = C.createBlock('p', ['A whole paragraph put aside.']);
          ghosted.ghosted = true;
          doc.blocks = [C.createBlock('p', ['One way to say it.', 'Another way.']), C.createBlock('p', ['Plain words with {~~some ghosted~~} among them.']), ghosted];
          App.switchDraft(doc.id);
          App.setViewMode('edits');
        });
        await page.waitForSelector('.wo-gutter-btn.has-alts');
        low = low.concat(await lowIn(page, where, 'the page', '#editorContainer'));
        for (var place of [['draftsMenuBtn', '#draftsSidebar'], ['publishModalBtn', '#publishModal'], ['settingsBtn', '#settingsModal']]) {
          await page.evaluate(function (id) { document.getElementById(id).click(); }, place[0]);
          await page.waitForSelector(place[1] + ':not(.wo-hidden)');
          var fields = await page.evaluate(FIELD_EDGES, place[1]);
          if (place[1] === '#draftsSidebar') assert.ok(fields.seen > 0, where + ': the search is measured');
          low = low.concat(fields.low.map(function (l) { return where + ' ' + place[1] + ': ' + l; }));
          await page.evaluate(function () { document.activeElement.blur(); });
          await page.keyboard.press('Escape');
        }
        assert.deepEqual(s.errors, []);
      } finally {
        await s.context.close();
      }
    }
  }
  assert.deepEqual(low, [], 'below AA');
});
