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

var THEMES = ['light', 'dark', 'jason-midnight', 'gwilym-light', 'gwilym-dark', 'tock-light', 'tock-dark'];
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
  await page.goto(app.baseUrl);
  await page.waitForSelector('.wo-editable');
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

async function lowIn(page, theme, where, root, onlyIn) {
  var low = await page.evaluate(LOW_TEXTS, { root: root, onlyIn: onlyIn || null });
  return low.map(function (l) { return theme + ' ' + where + ': ' + l; });
}

test('in all five themes, the top bar, Drafts, the Lab, the takes popover and Publish read at 4.5:1 at 1366', async function () {
  var low = [];
  for (var t = 0; t < THEMES.length; t += 1) {
    var theme = THEMES[t];
    var s = await open(theme, DESKTOP);
    try {
      var page = s.page;
      await page.mouse.move(683, 880);
      low = low.concat(await lowIn(page, theme, 'top bar', '.wo-topbar'));

      // The Lab on the welcome draft.
      await page.click('#labToggleBtn');
      await page.waitForSelector('#labDrawer:not(.wo-hidden) .wo-finding-card');
      await page.mouse.move(683, 880);
      low = low.concat(await lowIn(page, theme, 'Lab', '#labDrawer'));
      low = low.concat(await lowIn(page, theme, 'top bar, Lab open', '.wo-topbar'));
      await page.click('#labToggleBtn');

      // Drafts, with a draft holding takes and ghosts; a row's actions on hover.
      await seedDraft(page);
      await page.click('#draftsMenuBtn');
      await page.waitForSelector('#draftsSidebar:not(.wo-hidden) .wo-draft-mark-ghost');
      await page.mouse.move(683, 880);
      low = low.concat(await lowIn(page, theme, 'Library', '#draftsSidebar'));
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
      await page.keyboard.press('Escape');

      // Publish.
      await page.click('#publishModalBtn');
      await page.waitForSelector('#publishModal:not(.wo-hidden)');
      await page.mouse.move(2, 880);
      low = low.concat(await lowIn(page, theme, 'Publish', '#publishModal'));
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
