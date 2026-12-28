'use strict';

// Journeys in real Chromium (Playwright) for what jsdom can't show: IndexedDB, layout, focus and
// visibility. Opens the built write_on.html over http://localhost, as the Windows launcher does.
// WRITE_ON_CHROMIUM names a Chromium binary when Playwright's own build isn't installed.
var test = require('node:test');
var lookSettled = require('./helpers/look-settled.js').lookSettled;
var assert = require('node:assert/strict');
var staticPage = require('./helpers/chromium.js').staticPage;
var Days = require('../src/days.js');

var app = staticPage();

var PHONE = { width: 390, height: 844 };
var DESKTOP = { width: 1280, height: 860 };



/** A fresh browser context (its own storage) with the app open; page errors are collected. */
async function openApp(viewport) {
  var context = await app.browser.newContext({ viewport: viewport || DESKTOP });
  var page = await context.newPage();
  var errors = [];
  page.on('pageerror', function (err) { errors.push(err.message); });
  page.on('console', function (msg) { if (msg.type() === 'error') errors.push(msg.text()); });
  await page.goto(app.baseUrl);
  await page.waitForSelector('.wo-editable');
  await waitForBoot(page);
  return { context: context, page: page, errors: errors };
}

function waitForBoot(page) {
  return page.evaluate(function () { return window.WriteOnApp.getState().recoveryReady; });
}

async function reload(page) {
  await page.reload();
  await page.waitForSelector('.wo-editable');
  await waitForBoot(page);
}

/** Add a paragraph through the app's own API and wait until the save has landed. */
async function addParagraph(page, text) {
  await page.evaluate(function (t) {
    // Cleared first, so the wait below is for this save: switchDraft saves without showing "Saving…",
    // and the status left from the last save would otherwise end the wait before this one is done.
    document.getElementById('saveStatus').textContent = '';
    var doc = window.WriteOnApp.getDoc();
    doc.blocks.push(window.WriteOnCore.createBlock('p', [t]));
    window.WriteOnApp.switchDraft(doc.id);
  }, text);
  await page.waitForFunction(function () {
    var s = document.getElementById('saveStatus').textContent;
    return s && s.indexOf('Saving') === -1;
  });
}

function draftsContain(page, text) {
  return page.evaluate(function (t) {
    return JSON.stringify(window.WriteOnApp.getState().docs).indexOf(t) !== -1;
  }, text);
}

function visible(page, id) {
  return page.evaluate(function (i) {
    var n = document.getElementById(i);
    return Boolean(n) && !n.classList.contains('wo-hidden') && n.checkVisibility();
  }, id);
}

test('drafts come back from the recovery store when localStorage is cleared', async function () {
  var s = await openApp();
  try {
    await addParagraph(s.page, 'Kept only by the recovery store');
    await s.page.evaluate(function () { localStorage.clear(); });
    await reload(s.page);
    assert.equal(await draftsContain(s.page, 'Kept only by the recovery store'), true);
    // Nothing was lost, and the toast says so plainly (DR10, finding 11).
    await s.page.waitForSelector('.wo-toast');
    assert.equal(await s.page.textContent('.wo-toast'), 'Your last words are here.');
    assert.deepEqual(s.errors, []);
  } finally {
    await s.context.close();
  }
});

test('with localStorage full, the newer recovery copy wins over the stale local one', async function () {
  var s = await openApp();
  try {
    await addParagraph(s.page, 'Older paragraph');
    await s.page.evaluate(function () {
      var setItem = Storage.prototype.setItem;
      Storage.prototype.setItem = function (key, value) {
        if (key === 'writeon_docs_v1') throw new DOMException('full', 'QuotaExceededError');
        return setItem.call(this, key, value);
      };
    });
    await addParagraph(s.page, 'Newest paragraph');
    assert.equal(await s.page.textContent('#saveStatus'), 'Saved on this device');
    assert.equal(await s.page.getAttribute('#saveStatus', 'class'), 'wo-save-status is-saved is-recovery is-needs', 'a full store comes forward (U1)');
    await reload(s.page);
    assert.equal(await draftsContain(s.page, 'Newest paragraph'), true);
    assert.deepEqual(s.errors, []);
  } finally {
    await s.context.close();
  }
});

test('on a phone, More reaches File, Equation and Settings, and nothing is wider than the screen', async function () {
  var s = await openApp(PHONE);
  try {
    assert.equal(await visible(s.page, 'mobileMoreBtn'), true);
    var width = await s.page.evaluate(function () {
      return { page: document.documentElement.scrollWidth, screen: window.innerWidth };
    });
    assert.ok(width.page <= width.screen, 'no sideways scrolling: ' + JSON.stringify(width));
    var items = [
      ['mobileFileBtn', 'fileMenu'],
      ['mobileMathBtn', 'mathPopover'],
      ['mobileSettingsBtn', 'settingsModal']
    ];
    for (var i = 0; i < items.length; i += 1) {
      await s.page.keyboard.press('Escape');
      await s.page.click('#mobileMoreBtn');
      assert.equal(await visible(s.page, 'mobileActions'), true, 'More opens');
      await s.page.click('#' + items[i][0]);
      assert.equal(await visible(s.page, items[i][1]), true, items[i][0] + ' opens ' + items[i][1]);
      assert.equal(await visible(s.page, 'mobileActions'), false, 'More closes');
    }
    assert.deepEqual(s.errors, []);
  } finally {
    await s.context.close();
  }
});

test('Settings keeps keyboard focus inside and returns it on Escape', async function () {
  var s = await openApp();
  try {
    await s.page.click('#settingsBtn');
    assert.equal(await visible(s.page, 'settingsModal'), true);
    for (var i = 0; i < 40; i += 1) await s.page.keyboard.press('Tab');
    assert.equal(await s.page.evaluate(function () {
      return document.getElementById('settingsModal').contains(document.activeElement);
    }), true, 'Tab stays in the dialog');
    await s.page.keyboard.press('Escape');
    assert.equal(await visible(s.page, 'settingsModal'), false);
    assert.equal(await s.page.evaluate(function () { return document.activeElement.id; }), 'settingsBtn');
  } finally {
    await s.context.close();
  }
});

test('the File menu opens from the keyboard and reports its state', async function () {
  var s = await openApp();
  try {
    await s.page.focus('#fileMenuBtn');
    await s.page.keyboard.press('ArrowDown');
    assert.equal(await visible(s.page, 'fileMenu'), true);
    assert.equal(await s.page.getAttribute('#fileMenuBtn', 'aria-expanded'), 'true');
    assert.equal(await s.page.evaluate(function () {
      return document.getElementById('fileMenu').contains(document.activeElement);
    }), true, 'focus moves into the menu');
    await s.page.keyboard.press('Escape');
    assert.equal(await visible(s.page, 'fileMenu'), false);
    assert.equal(await s.page.getAttribute('#fileMenuBtn', 'aria-expanded'), 'false');
    assert.equal(await s.page.evaluate(function () { return document.activeElement.id; }), 'fileMenuBtn');
  } finally {
    await s.context.close();
  }
});

/** True when the point at the centre of the element's box hits the element or a child of it. */
function paintedAtCentre(page, id) {
  return page.evaluate(function (i) {
    var n = document.getElementById(i);
    var r = n.getBoundingClientRect();
    if (r.width === 0 || r.height === 0) return false;
    var hit = document.elementFromPoint(r.left + r.width / 2, r.top + Math.min(r.height / 2, 20));
    return Boolean(hit) && n.contains(hit);
  }, id);
}

async function openDraftsFrom(page, buttonId) {
  await page.click('#' + buttonId);
  assert.equal(await page.getAttribute('#draftsMenuBtn', 'aria-expanded'), 'true');
  assert.equal(await paintedAtCentre(page, 'draftsSidebar'), true, 'the drafts sidebar is painted, not clipped');
  assert.equal(await paintedAtCentre(page, 'newDraftBtn'), true, '+ New can be clicked');
  assert.equal(await paintedAtCentre(page, 'draftsSearchInput'), true, 'the search box can be reached');
  // On a phone Back up all drafts is behind the head's "•••" (slice L1, tests/phone-library.journey.test.js).
  var behindMore = await visible(page, 'libraryMoreBtn');
  if (behindMore) await page.click('#libraryMoreBtn');
  assert.equal(await paintedAtCentre(page, 'backupDraftsBtn'), true, 'Back up all drafts can be reached');
  if (behindMore) await page.click('#libraryMoreBtn');
}

[DESKTOP, { width: 1024, height: 768 }, { width: 820, height: 1180 }, PHONE].forEach(function (viewport) {
  test('the drafts sidebar is painted where it opens at ' + viewport.width + ' px', async function () {
    var s = await openApp(viewport);
    try {
      await openDraftsFrom(s.page, 'draftsMenuBtn');
      assert.deepEqual(s.errors, []);
    } finally {
      await s.context.close();
    }
  });
});

test('in minimal chrome, Drafts in the HUD opens a painted drafts sidebar', async function () {
  var s = await openApp();
  try {
    await s.page.click('#chromeToggleBtn');
    assert.equal(await visible(s.page, 'minDraftsBtn'), true);
    await openDraftsFrom(s.page, 'minDraftsBtn');
    assert.deepEqual(s.errors, []);
  } finally {
    await s.context.close();
  }
});

/** The toolbar buttons a person can see: those whose box is not empty and not hidden by CSS. */
function toolbarButtonBoxes(page) {
  return page.evaluate(function () {
    var controls = document.querySelectorAll('.wo-topbar button, .wo-topbar input, #mobileBar button');
    return Array.prototype.filter.call(controls, function (n) {
      return n.checkVisibility() && n.getBoundingClientRect().width > 0;
    }).map(function (n) {
      var r = n.getBoundingClientRect();
      var hit = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
      return { id: n.id, left: r.left, right: r.right, top: r.top, bottom: r.bottom, hit: Boolean(hit) && n.contains(hit) };
    }).concat([{ id: '(viewport)', right: window.innerWidth, bottom: window.innerHeight }]);
  });
}

[390, 768, 820, 1024, 1100, 1280].forEach(function (width) {
  test('at ' + width + ' px every toolbar control is on screen, and Settings and Drafts open', async function () {
    var s = await openApp({ width: width, height: 900 });
    try {
      var boxes = await toolbarButtonBoxes(s.page);
      var vp = boxes.pop();
      boxes.forEach(function (b) {
        assert.ok(b.left >= 0 && b.right <= vp.right, b.id + ' lies inside the viewport: ' + JSON.stringify(b));
        assert.ok(b.hit, b.id + ' is not covered by another control');
      });
      var ids = boxes.map(function (b) { return b.id; });
      assert.ok(ids.indexOf('draftsMenuBtn') !== -1, 'Drafts is in the toolbar (on a phone, the bottom bar)');
      if (ids.indexOf('settingsBtn') !== -1) {
        await s.page.click('#settingsBtn');
      } else {
        await s.page.click('#mobileMoreBtn');
        await s.page.click('#mobileSettingsBtn');
      }
      assert.equal(await visible(s.page, 'settingsModal'), true, 'Settings opens');
      await s.page.keyboard.press('Escape');
      await openDraftsFrom(s.page, 'draftsMenuBtn');
      assert.deepEqual(s.errors, []);
    } finally {
      await s.context.close();
    }
  });
});

// ED-11 A (stream #259, the owner's choice of 24 December 2026): on a tablet the Lab and Overflow are in
// the bar, and File, Settings and Focus mode in More (they were the other way round).
test('on a tablet, the writing tools are in More and each reaches its tool', async function () {
  var s = await openApp({ width: 820, height: 1180 });
  try {
    assert.equal(await visible(s.page, 'mobileMoreBtn'), true);
    assert.equal(await s.page.isVisible('#fileMenuBtn'), false, 'File has left the toolbar for More');
    assert.equal(await s.page.isVisible('#labToggleBtn'), true, 'the Lab is in the toolbar');
    assert.equal(await s.page.isVisible('#overflowToggleBtn'), true, 'Overflow is in the toolbar');
    var items = [
      ['mobileFileBtn', 'fileMenu'],
      ['mobileSettingsBtn', 'settingsModal'],
      ['mobileMathBtn', 'mathPopover'],
      ['mobilePublishBtn', 'publishModal']
    ];
    for (var i = 0; i < items.length; i += 1) {
      await s.page.keyboard.press('Escape');
      await s.page.click('#mobileMoreBtn');
      assert.equal(await s.page.isVisible('#mobileLabBtn'), false, 'no second Lab in More');
      assert.equal(await s.page.isVisible('#mobileOverflowBtn'), false, 'no second Overflow in More');
      await s.page.click('#' + items[i][0]);
      assert.equal(await visible(s.page, items[i][1]), true, items[i][0] + ' opens ' + items[i][1]);
    }
    assert.deepEqual(s.errors, []);
  } finally {
    await s.context.close();
  }
});

/** The focused control's id and whether a focus ring (an outline or a box shadow) is painted. */
function focusRing(page) {
  return page.evaluate(function () {
    var n = document.activeElement;
    var cs = getComputedStyle(n);
    var outline = cs.outlineStyle !== 'none' && parseFloat(cs.outlineWidth) > 0;
    return { id: n.id || n.className, inTopbar: Boolean(n.closest('.wo-topbar')), ring: outline || cs.boxShadow !== 'none' };
  });
}

test('tabbing through the toolbar, every stop shows a focus ring', async function () {
  var s = await openApp();
  try {
    await s.page.focus('#draftsMenuBtn');
    var stops = [];
    for (var i = 0; i < 40; i += 1) {
      var f = await focusRing(s.page);
      if (!f.inTopbar) break;
      stops.push(f);
      await s.page.keyboard.press('Tab');
    }
    assert.ok(stops.length >= 8, 'the toolbar has its stops: ' + stops.length);
    stops.forEach(function (f) { assert.ok(f.ring, f.id + ' shows a focus ring'); });
    assert.deepEqual(s.errors, []);
  } finally {
    await s.context.close();
  }
});

test('the paragraph being written has no outline around it; with high contrast on it has a strong ring', async function () {
  var s = await openApp();
  try {
    var ring = function () {
      return s.page.evaluate(function () {
        var e = document.activeElement;
        var cs = getComputedStyle(e);
        return { editable: e.classList.contains('wo-editable'), style: cs.outlineStyle, width: cs.outlineWidth };
      });
    };
    await s.page.click('.wo-block[data-type="p"] .wo-editable');
    await s.page.keyboard.type(' more');
    var plain = await ring();
    assert.ok(plain.editable, 'the caret is in a paragraph');
    assert.equal(plain.style, 'none', 'the caret shows where you are; no box around the paragraph');
    await s.page.evaluate(function () { document.documentElement.setAttribute('data-high-contrast', 'on'); });
    var strong = await ring();
    assert.equal(strong.style, 'solid');
    assert.equal(strong.width, '3px');
  } finally {
    await s.context.close();
  }
});

test('the title field shows a focus ring when reached from the keyboard', async function () {
  var s = await openApp();
  try {
    await s.page.focus('#draftsMenuBtn');
    await s.page.keyboard.press('Tab');
    for (var i = 0; i < 5 && (await focusRing(s.page)).id !== 'docTitleInput'; i += 1) {
      await s.page.keyboard.press('Tab');
    }
    var f = await focusRing(s.page);
    assert.equal(f.id, 'docTitleInput');
    var outline = await s.page.evaluate(function () { return getComputedStyle(document.activeElement).outlineStyle; });
    assert.notEqual(outline, 'none', 'the title has an outline, not only a border colour');
  } finally {
    await s.context.close();
  }
});

test('on a phone, every visible control is at least 44 px tall and wide, the save status\'s nib among them', async function () {
  var s = await openApp(PHONE);
  try {
    await addParagraph(s.page, 'A paragraph with its handles');
    assert.deepEqual(await smallControls(s.page), [], 'on the page');
    await s.page.click('#mobileMoreBtn');
    assert.deepEqual(await smallControls(s.page), [], 'in More');
    await s.page.keyboard.press('Escape');
    await s.page.click('#draftsMenuBtn');
    // The Library's three lists are drawn about 36 px tall since 26 December (slice L1, the owner's
    // choice of more drafts in view) and keep a 44 px target by touch: tests/phone-library.journey.test.js.
    var inLibrary = (await smallControls(s.page)).filter(function (c) { return c.indexOf('wo-drafts-list-tab') !== 0; });
    assert.deepEqual(inLibrary, [], 'in the drafts sidebar');
    await s.page.keyboard.press('Escape');
    // Slice U12 (owner, 14 December 2026): the nib carries the save status, so it stays on a phone.
    assert.equal(await s.page.evaluate(function () {
      return document.getElementById('saveNib').checkVisibility();
    }), true, 'the nib shows on a phone');
    assert.deepEqual(s.errors, []);
  } finally {
    await s.context.close();
  }
});

// Slice U4 (issue #21): the top bar's logo, the pen nib and wave of the app icon, sits in the bar
// at 22 to 28 px tall in the theme's own colours, and its nib reaches 3:1 against the bar in every
// theme; in the dark themes it is muted, as the bar's icons are, at no more than 5:1. On a phone it
// gave way to the title, as the wordmark did, until U12 made it the save status: now it stays.
[DESKTOP, { width: 1024, height: 768 }, { width: 820, height: 1180 }, PHONE].forEach(function (viewport) {
  test('at ' + viewport.width + ' px the top bar\'s logo fits the bar and its nib reads in all five themes', async function () {
    var themes = ['light', 'dark', 'jason-midnight', 'gwilym-light', 'gwilym-dark', 'tock-light', 'tock-dark', 'fizzy-light', 'fizzy-dark'];
    for (var t = 0; t < themes.length; t += 1) {
      var context = await app.browser.newContext({ viewport: viewport });
      var page = await context.newPage();
      var errors = [];
      page.on('pageerror', function (err) { errors.push(err.message); });
      await page.addInitScript(function (theme) {
        if (!localStorage.getItem('writeon_settings_v1')) localStorage.setItem('writeon_settings_v1', JSON.stringify({ theme: theme }));
      }, themes[t]);
      try {
        await page.goto(app.baseUrl);
        await page.waitForSelector('.wo-editable');
        await waitForBoot(page);
        var look = await page.evaluate(function () {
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
          function background(node) {
            var layers = [];
            for (var n = node; n; n = n.parentElement) layers.push(rgba(getComputedStyle(n).backgroundColor));
            return layers.reverse().reduce(function (under, layer) { return over(layer, under); }, [255, 255, 255, 1]);
          }
          var brand = document.querySelector('.wo-topbar .wo-brand');
          var bar = document.querySelector('.wo-topbar').getBoundingClientRect();
          var nib = brand.querySelector('.wo-brand-nib');
          var shown = brand.checkVisibility();
          var box = brand.querySelector('svg').getBoundingClientRect();
          var bg = background(brand);
          return {
            theme: document.documentElement.getAttribute('data-theme'),
            shown: shown,
            height: box.height,
            inside: box.top >= bar.top && box.bottom <= bar.bottom,
            nib: contrast(rgba(getComputedStyle(nib).fill), bg),
            wave: contrast(rgba(getComputedStyle(brand.querySelector('.wo-brand-accent')).stroke), bg),
            accent: getComputedStyle(brand.querySelector('.wo-brand-accent')).stroke,
            themeAccent: (function () {
              var probe = document.createElement('span');
              probe.style.color = 'var(--wo-accent)';
              brand.appendChild(probe);
              var c = getComputedStyle(probe).color;
              probe.remove();
              return c;
            })()
          };
        });
        var label = themes[t] + ' at ' + viewport.width + ' px';
        {
          assert.equal(look.shown, true, label + ': the logo shows, on a phone too (U12)');
          assert.ok(look.height >= 22 && look.height <= 28, label + ': 22 to 28 px tall: ' + look.height);
          assert.ok(look.inside, label + ': inside the bar');
          assert.ok(look.nib >= 3, label + ': the nib reaches 3:1 against the bar: ' + look.nib.toFixed(2));
          if (/dark|midnight/.test(themes[t])) {
            // The owner (13 December 2026): in the dark themes the logo blends in, as the bar's icons do.
            assert.ok(look.nib <= 5, label + ': the nib is quiet, not bright: ' + look.nib.toFixed(2));
            assert.ok(look.wave >= 3 && look.wave <= 5, label + ': the wave is the accent, muted: ' + look.wave.toFixed(2));
          } else {
            assert.equal(look.accent, look.themeAccent, label + ': the wave and cap band are drawn in the theme\'s accent');
          }
        }
        assert.deepEqual(errors, []);
      } finally {
        await context.close();
      }
    }
  });
});

/** The visible controls smaller than a 44 x 44 touch target, as "id width x height". */
function smallControls(page) {
  return page.evaluate(function () {
    var controls = document.querySelectorAll('button, input, select, [role="button"]');
    return Array.prototype.filter.call(controls, function (n) {
      if (!n.checkVisibility()) return false;
      var r = n.getBoundingClientRect();
      return r.width > 0 && (r.height < 44 || r.width < 44);
    }).map(function (n) {
      var r = n.getBoundingClientRect();
      return (n.id || n.className) + ' ' + Math.round(r.width) + 'x' + Math.round(r.height);
    });
  });
}

/* Slice 3: the toolbar grouped by job (docs/reviews/2026-12-11-ui-slices.md, mockup 1). */

var TOOLBAR_ORDER = ['draftsMenuBtn', '.wo-brand', 'docTitleInput', 'saveStatus', 'statsPillBtn', 'labToggleBtn',
  'overflowToggleBtn', 'sourceToggleBtn', 'toolsMenuBtn', 'chromeToggleBtn', 'settingsBtn', 'fileMenuBtn', 'publishModalBtn'];

/** Each toolbar item's left edge, or null when it isn't shown. */
function toolbarLefts(page, order) {
  return page.evaluate(function (sels) {
    return sels.map(function (sel) {
      var n = sel.charAt(0) === '.' ? document.querySelector(sel) : document.getElementById(sel);
      return { sel: sel, left: n && n.checkVisibility() ? n.getBoundingClientRect().left : null };
    });
  }, order);
}

// From 1100 to 1279 px More, holding the view switch, comes after the words (slice 15g); it costs
// the title about 50 px there, so the title keeps at least 180 px at 1100 and 200 px from 1280.
[{ width: 1100, more: true, title: 180 }, { width: 1280, more: false, title: 200 }].forEach(function (bar) {
  var width = bar.width;
  test('at ' + width + ' px the toolbar runs drafts, title, words, ' + (bar.more ? 'More, ' : '') + 'places, Tools, focus, settings, File, Publish', async function () {
    var s = await openApp({ width: width, height: 860 });
    try {
      var order = bar.more ? TOOLBAR_ORDER.slice(0, 5).concat(['mobileMoreBtn'], TOOLBAR_ORDER.slice(5)) : TOOLBAR_ORDER;
      var lefts = await toolbarLefts(s.page, order);
      lefts.forEach(function (item, i) {
        assert.notEqual(item.left, null, item.sel + ' is shown');
        if (i > 0) assert.ok(item.left > lefts[i - 1].left, item.sel + ' comes after ' + lefts[i - 1].sel + ': ' + JSON.stringify(lefts));
      });
      assert.equal(await s.page.evaluate(function () {
        return Boolean(document.querySelector('.wo-topbar #soundToggleBtn'));
      }), false, 'the sound switch lives in Settings, not the toolbar');
      var titleWidth = await s.page.evaluate(function () { return document.getElementById('docTitleInput').getBoundingClientRect().width; });
      assert.ok(titleWidth >= bar.title, 'the title takes the room there is: ' + titleWidth);
      assert.deepEqual(s.errors, []);
    } finally {
      await s.context.close();
    }
  });
});

test('Tools opens a painted menu, and its items reach Outline and Equation', async function () {
  var s = await openApp();
  try {
    await s.page.click('#toolsMenuBtn');
    assert.equal(await paintedAtCentre(s.page, 'toolsMenu'), true, 'the Tools menu is painted');
    await s.page.click('#spineViewBtn');
    assert.equal(await visible(s.page, 'toolsMenu'), false, 'choosing closes the menu');
    assert.equal(await s.page.evaluate(function () { return window.WriteOnApp.getState().spineView; }), true);
    await s.page.click('#toolsMenuBtn');
    await s.page.click('#spineViewBtn');
    await s.page.click('.wo-editable');
    await s.page.click('#toolsMenuBtn');
    await s.page.click('#insertMathBtn');
    assert.equal(await visible(s.page, 'mathPopover'), true, 'Equation opens its editor');
    assert.deepEqual(s.errors, []);
  } finally {
    await s.context.close();
  }
});

async function visibleFileMenu(page) {
  await page.click('#fileMenuBtn');
  return page.evaluate(function () {
    return Array.prototype.filter.call(document.querySelectorAll('#fileMenu .wo-menu-item'), function (n) {
      return n.checkVisibility();
    }).map(function (n) { return n.id; });
  });
}

test('File shows open, save, save as and export, and share items only with a share sheet', async function () {
  var s = await openApp();
  try {
    assert.deepEqual(await visibleFileMenu(s.page), ['menuOpenMd', 'menuSaveMd', 'menuSaveMdAs', 'menuCopyLink',
      'menuExportCleanMd', 'menuCopyCleanMd', 'menuExportDocx', 'menuExportLatex',
      'menuExportTufteBook', 'menuExportTufteHandout', 'menuExportHtml', 'menuExportCritic']);
  } finally {
    await s.context.close();
  }
  var context = await app.browser.newContext({ viewport: DESKTOP });
  try {
    await context.addInitScript(function () { navigator.share = async function () {}; });
    var page = await context.newPage();
    await page.goto(app.baseUrl);
    await page.waitForSelector('.wo-editable');
    var ids = await visibleFileMenu(page);
    assert.deepEqual(ids.slice(-2), ['menuShareCleanMd', 'menuShareDocx']);
  } finally {
    await context.close();
  }
});

test('the word pill shows a meter towards the target', async function () {
  var s = await openApp();
  try {
    await s.page.click('#statsPillBtn');
    await s.page.fill('#targetWordsInput', '450');
    await s.page.keyboard.press('Escape');
    var pill = await s.page.evaluate(function () {
      var meter = document.getElementById('wordMeter').getBoundingClientRect();
      var fill = document.getElementById('wordMeterFill').getBoundingClientRect();
      return {
        text: document.getElementById('statsPillBtn').textContent.replace(/\s+/g, ' ').trim(),
        words: Number(document.getElementById('statActiveWords').textContent),
        meter: meter.width, fill: fill.width
      };
    });
    assert.match(pill.text, /^\d+ words? of 450$/);
    assert.ok(pill.meter >= 24, 'the meter is drawn: ' + pill.meter);
    assert.ok(Math.abs(pill.fill - pill.meter * Math.min(1, pill.words / 450)) <= 1, JSON.stringify(pill));
    assert.deepEqual(s.errors, []);
  } finally {
    await s.context.close();
  }
});

/* Slice 4: the drafts sidebar (docs/reviews/2026-12-11-ui-slices.md, mockup 2). */

/** The sidebar's and the page's boxes, and the highlighted row's background. */
function sidebarLayout(page) {
  return page.evaluate(function () {
    var box = function (n) { var r = n.getBoundingClientRect(); return { left: r.left, right: r.right, top: r.top, bottom: r.bottom }; };
    var current = document.querySelector('#draftsList .wo-draft-row.is-current');
    var other = document.querySelector('#draftsList .wo-draft-row:not(.is-current)');
    return {
      sidebar: box(document.getElementById('draftsSidebar')),
      page: box(document.getElementById('pageContainer')),
      currentBg: getComputedStyle(current).backgroundColor,
      otherBg: other ? getComputedStyle(other).backgroundColor : null,
      vw: window.innerWidth
    };
  });
}

test('on a desktop, the drafts sidebar sits at the left beside the page and highlights the current draft', async function () {
  var s = await openApp();
  try {
    await s.page.evaluate(function () { window.WriteOnApp.createNewDraft(); });
    await s.page.click('#draftsMenuBtn');
    var l = await sidebarLayout(s.page);
    assert.equal(l.sidebar.left, 0, 'at the left edge');
    assert.ok(l.sidebar.right <= l.page.left + 1, 'beside the page, not over it: ' + JSON.stringify(l));
    assert.notEqual(l.currentBg, l.otherBg, 'the current draft is highlighted');
    await s.page.fill('#draftsSearchInput', 'no such words anywhere');
    assert.equal(await s.page.locator('#draftsList .wo-draft-row').count(), 0, 'search narrows the list');
    await s.page.fill('#draftsSearchInput', '');
    assert.equal(await s.page.locator('#draftsList .wo-draft-row').count(), 2);
    await s.page.keyboard.press('Escape');
    assert.equal(await visible(s.page, 'draftsSidebar'), false, 'Escape closes it');
    assert.equal(await s.page.evaluate(function () { return Boolean(document.activeElement.closest('#editorContainer .wo-block[data-type="h1"]')); }), true,
      'and the caret is back in the new draft\'s title, where it was (FW-03)');
    assert.deepEqual(s.errors, []);
  } finally {
    await s.context.close();
  }
});

// Slice 16b: "last edited" moves only when the text changes, and the time survives a reload.
var THREE_DAYS = 3 * 24 * 60 * 60 * 1000;

async function waitForSave(page) {
  await page.waitForFunction(function () {
    var s = document.getElementById('saveStatus').textContent;
    return s && s.indexOf('Saving') === -1;
  });
}

function storedEditedAt(page, title) {
  return page.evaluate(function (t) {
    var docs = JSON.parse(localStorage.getItem('writeon_docs_v1')).docs;
    return docs.filter(function (d) { return d.title === t; })[0].editedAt;
  }, title);
}

async function draftMeta(page, title) {
  if (!(await visible(page, 'draftsSidebar'))) await page.click('#draftsMenuBtn');
  return page.locator('#draftsList .wo-draft-row', { hasText: title }).locator('.wo-draft-select-meta').textContent();
}

test('"last edited" holds across reloads, a mode switch and a draft switch, and moves when the text is typed', async function () {
  var s = await openApp();
  try {
    var edited = await s.page.evaluate(function (ago) {
      var at = Date.now() - ago;
      var state = window.WriteOnApp.getState();
      state.docs = ['Harbour', 'Recipes'].map(function (title) {
        var d = window.WriteOnCore.parseWorkingMarkdown('# ' + title + '\n\nThe first line of ' + title + '.', { title: title });
        d.editedAt = at;
        d.updatedAt = at;
        return d;
      });
      window.WriteOnApp.switchDraft(state.docs[0].id);
      return at;
    }, THREE_DAYS);
    await waitForSave(s.page);

    await reload(s.page);
    assert.equal(await storedEditedAt(s.page, 'Harbour'), edited, 'opening keeps the time');
    assert.ok((await draftMeta(s.page, 'Harbour')).endsWith(' · ' + Days.when(edited, Date.now())), 'three days back, the day and time it was edited');

    await s.page.locator('#draftsList .wo-draft-row', { hasText: 'Recipes' }).locator('.wo-draft-select').click();
    await s.page.click('#draftsMenuBtn'); // choosing a draft closed the Library (FW-03)
    await s.page.locator('#draftsList .wo-draft-row', { hasText: 'Harbour' }).locator('.wo-draft-select').click();
    await s.page.click('#viewModeSwitch [data-mode="write"]');
    await waitForSave(s.page);
    await reload(s.page);
    assert.equal(await storedEditedAt(s.page, 'Harbour'), edited, 'switching drafts and modes keeps it');
    assert.equal(await storedEditedAt(s.page, 'Recipes'), edited);

    await s.page.click('.wo-block:nth-child(2) .wo-editable');
    await s.page.keyboard.press('End');
    await s.page.keyboard.type(' Typed today.');
    await waitForSave(s.page);
    await reload(s.page);
    assert.ok(await storedEditedAt(s.page, 'Harbour') > edited, 'typing moves it, and the new time is stored');
    assert.equal(await storedEditedAt(s.page, 'Recipes'), edited, 'the other draft keeps its time');
    assert.match(await draftMeta(s.page, 'Harbour'), /· just now$/);
    assert.ok((await draftMeta(s.page, 'Recipes')).endsWith(' · ' + Days.when(edited, Date.now())));
    assert.deepEqual(s.errors, []);
  } finally {
    await s.context.close();
  }
});

test('on a phone, the drafts sidebar fits the screen and choosing a draft closes it', async function () {
  var s = await openApp(PHONE);
  try {
    await s.page.evaluate(function () { window.WriteOnApp.createNewDraft(); });
    await s.page.click('#draftsMenuBtn');
    var l = await sidebarLayout(s.page);
    assert.ok(l.sidebar.left >= 0 && l.sidebar.right <= l.vw, 'inside the screen: ' + JSON.stringify(l));
    await s.page.click('#draftsList .wo-draft-row:not(.is-current) .wo-draft-select');
    assert.equal(await visible(s.page, 'draftsSidebar'), false, 'the page is back in view');
    assert.deepEqual(s.errors, []);
  } finally {
    await s.context.close();
  }
});

test('Ctrl+K opens a painted palette over the page, keeps focus in its input, and Esc gives it back', async function () {
  var s = await openApp();
  try {
    await s.page.focus('#fileMenuBtn');
    await s.page.keyboard.press('Control+k');
    assert.equal(await visible(s.page, 'commandPalette'), true);
    assert.equal(await paintedAtCentre(s.page, 'paletteInput'), true, 'the input is painted on top of the page');
    assert.equal(await s.page.evaluate(function () { return document.activeElement.id; }), 'paletteInput');
    await s.page.keyboard.type('outline');
    assert.equal(await paintedAtCentre(s.page, 'paletteList'), true, 'the results are painted');
    for (var i = 0; i < 6; i += 1) await s.page.keyboard.press('Tab');
    assert.equal(await s.page.evaluate(function () {
      return document.getElementById('commandPalette').contains(document.activeElement);
    }), true, 'Tab stays in the palette');
    await s.page.keyboard.press('Escape');
    assert.equal(await visible(s.page, 'commandPalette'), false);
    assert.equal(await s.page.evaluate(function () { return document.activeElement.id; }), 'fileMenuBtn');
    assert.deepEqual(s.errors, []);
  } finally {
    await s.context.close();
  }
});

test('on a phone, the palette fits the screen', async function () {
  var s = await openApp(PHONE);
  try {
    await s.page.evaluate(function () {
      document.dispatchEvent(new KeyboardEvent('keydown', { key: 'k', ctrlKey: true, bubbles: true, cancelable: true }));
    });
    var box = await s.page.evaluate(function () {
      var r = document.querySelector('#commandPalette .wo-palette').getBoundingClientRect();
      return { left: r.left, right: r.right, top: r.top, bottom: r.bottom };
    });
    assert.ok(box.left >= 0 && box.right <= PHONE.width, 'within the width: ' + JSON.stringify(box));
    assert.ok(box.top >= 0 && box.bottom <= PHONE.height, 'within the height: ' + JSON.stringify(box));
    assert.equal(await paintedAtCentre(s.page, 'paletteInput'), true);
  } finally {
    await s.context.close();
  }
});

test('Ctrl+F opens a find bar painted at the top of the page, which stays there as the page scrolls', async function () {
  var s = await openApp();
  try {
    await s.page.evaluate(function () {
      var App = window.WriteOnApp;
      var md = '# Long\n\n' + new Array(40).fill('A paragraph about the harbour and its boats.').join('\n\n');
      var doc = window.WriteOnCore.parseWorkingMarkdown(md, { title: 'Long' });
      App.getState().docs.unshift(doc);
      App.switchDraft(doc.id);
    });
    await s.page.keyboard.press('Control+f');
    assert.equal(await visible(s.page, 'findBar'), true);
    assert.equal(await s.page.evaluate(function () { return document.activeElement.id; }), 'findInput');
    await s.page.keyboard.type('harbour');
    assert.equal(await s.page.textContent('#findCount'), '1 of 40');
    for (var i = 0; i < 30; i += 1) await s.page.keyboard.press('Enter');
    assert.equal(await s.page.textContent('#findCount'), '31 of 40');
    var layout = await s.page.evaluate(function () {
      var bar = document.getElementById('findBar').getBoundingClientRect();
      var page = document.getElementById('pageContainer').getBoundingClientRect();
      var cur = document.querySelector('.wo-find-current').getBoundingClientRect();
      return { barTop: bar.top, pageTop: page.top, scrolled: document.getElementById('pageContainer').scrollTop, curTop: cur.top, curBottom: cur.bottom, vh: window.innerHeight };
    });
    assert.ok(layout.scrolled > 0, 'the page scrolled to the match: ' + JSON.stringify(layout));
    assert.ok(Math.abs(layout.barTop - layout.pageTop) < 2, 'the bar stays at the top: ' + JSON.stringify(layout));
    assert.ok(layout.curTop >= 0 && layout.curBottom <= layout.vh, 'the current match is in view');
    assert.equal(await paintedAtCentre(s.page, 'findInput'), true, 'the bar is painted over the page');
    await s.page.keyboard.press('Escape');
    assert.equal(await visible(s.page, 'findBar'), false);
    assert.equal(await s.page.evaluate(function () {
      return document.activeElement.classList.contains('wo-editable');
    }), true, 'the focus goes back to the writing');
    assert.deepEqual(s.errors, []);
  } finally {
    await s.context.close();
  }
});

test('after Next, the highlighted range is the match, in the paragraph the count names', async function () {
  var s = await openApp();
  try {
    await s.page.evaluate(function () {
      var App = window.WriteOnApp;
      var md = [
        '# The harbour',
        'A **harbour** wall and $harbour$ by ![harbour](wo-img://none).',
        'The boats came {in late || >harbour} to the *old harbour* at last.'
      ].join('\n\n');
      var doc = window.WriteOnCore.parseWorkingMarkdown(md, { title: 'Harbour' });
      App.getState().docs.unshift(doc);
      App.switchDraft(doc.id);
    });
    await s.page.keyboard.press('Control+f');
    await s.page.keyboard.type('harbour');
    var paragraphOf = [0, 1, 2, 2];
    for (var i = 0; i < 5; i += 1) {
      var n = i % 4;
      assert.equal(await s.page.textContent('#findCount'), (n + 1) + ' of 4');
      var seen = await s.page.evaluate(function () {
        var h = CSS.highlights.get('wo-find-current');
        var ranges = h ? Array.from(h) : [];
        var r = ranges[0];
        var blocks = Array.from(document.querySelectorAll('#editorContainer .wo-block'));
        var marked = document.querySelector('.wo-find-current');
        var inBlock = r ? r.startContainer.parentElement.closest('.wo-block') : null;
        return {
          ranges: ranges.length,
          text: r ? r.toString() : null,
          paragraph: blocks.indexOf(inBlock),
          marked: blocks.indexOf(marked),
          others: Array.from(CSS.highlights.get('wo-find-match') || []).length,
          painted: r ? r.getBoundingClientRect().width > 0 : false
        };
      });
      assert.deepEqual(seen, { ranges: 1, text: 'harbour', paragraph: paragraphOf[n], marked: paragraphOf[n], others: 3, painted: true }, 'match ' + (n + 1));
      await s.page.keyboard.press('Enter');
    }
    assert.deepEqual(s.errors, []);
  } finally {
    await s.context.close();
  }
});

test('with the find bar open, typing in the page redraws the highlights, and the caret stays in the page', async function () {
  var s = await openApp();
  try {
    await s.page.evaluate(function () {
      var App = window.WriteOnApp;
      var doc = window.WriteOnCore.parseWorkingMarkdown('# The harbour\n\nThe boats came home.', { title: 'Harbour' });
      App.getState().docs.unshift(doc);
      App.switchDraft(doc.id);
    });
    await s.page.keyboard.press('Control+f');
    await s.page.keyboard.type('harbour');
    assert.equal(await s.page.textContent('#findCount'), '1 of 1');
    await s.page.click('#editorContainer .wo-block:nth-child(2) .wo-editable');
    await s.page.keyboard.press('End');
    await s.page.keyboard.type(' To the harbour.');
    await s.page.waitForFunction(function () { return document.getElementById('findCount').textContent === '1 of 2'; });
    var seen = await s.page.evaluate(function () {
      var others = Array.from(CSS.highlights.get('wo-find-match') || []);
      var sel = window.getSelection();
      return {
        other: others.map(String),
        painted: others.length ? others[0].getBoundingClientRect().width > 0 : false,
        inPage: document.activeElement.classList.contains('wo-editable'),
        caret: sel.isCollapsed
      };
    });
    assert.deepEqual(seen, { other: ['harbour'], painted: true, inPage: true, caret: true });
    await s.page.keyboard.type(' Harbour');
    await s.page.waitForFunction(function () { return document.getElementById('findCount').textContent === '1 of 3'; });
    assert.match(await s.page.evaluate(function () { return document.activeElement.textContent; }), /harbour\. Harbour$/, 'the typing went on into the page');
    assert.deepEqual(s.errors, []);
  } finally {
    await s.context.close();
  }
});

test('on a phone, Ctrl+H shows find and replace within the screen', async function () {
  var s = await openApp(PHONE);
  try {
    await s.page.evaluate(function () {
      document.dispatchEvent(new KeyboardEvent('keydown', { key: 'h', ctrlKey: true, bubbles: true, cancelable: true }));
    });
    var box = await s.page.evaluate(function () {
      var r = document.getElementById('findBar').getBoundingClientRect();
      return { left: r.left, right: r.right, top: r.top, bottom: r.bottom };
    });
    assert.ok(box.left >= 0 && box.right <= PHONE.width, 'within the width: ' + JSON.stringify(box));
    assert.equal(await paintedAtCentre(s.page, 'replaceInput'), true, 'the replace box is painted');
    assert.equal(await paintedAtCentre(s.page, 'replaceAllBtn'), true);
  } finally {
    await s.context.close();
  }
});

/** Where the popover, its pointer and the word it names are on the screen. */
function altGeometry(page) {
  return page.evaluate(function () {
    var box = function (n) { var r = n.getBoundingClientRect(); return { left: r.left, right: r.right, top: r.top, bottom: r.bottom, cx: r.left + r.width / 2 }; };
    var pop = document.getElementById('altPopover');
    var pointer = pop.querySelector('.wo-alt-pointer');
    var target = window.WriteOnApp.getState().altTarget;
    var word = document.querySelectorAll('.wo-block[data-block-id="' + target.blockId + '"] .wo-alt')[target.domOrder];
    return { pop: box(pop), pointer: box(pointer), word: box(word), vw: innerWidth, vh: innerHeight };
  });
}

function inside(g) {
  return g.pop.left >= 0 && g.pop.right <= g.vw && g.pop.top >= 0 && g.pop.bottom <= g.vh;
}

test('the alternatives popover opens under the word, its pointer at the word, inside the viewport', async function () {
  var s = await openApp(DESKTOP);
  try {
    await s.page.click('#editorContainer .wo-alt');
    var g = await altGeometry(s.page);
    assert.ok(inside(g), 'inside the viewport: ' + JSON.stringify(g));
    assert.ok(g.pop.top >= g.word.bottom && g.pop.top - g.word.bottom <= 16, 'just under the word: ' + JSON.stringify(g));
    assert.ok(Math.abs(g.pointer.cx - g.word.cx) <= 2, 'the pointer is at the word: ' + JSON.stringify(g));
    assert.ok(g.pop.left > 100, 'not docked at the left edge: ' + JSON.stringify(g));
    assert.equal(await paintedAtCentre(s.page, 'altSettleBtn'), true);
    assert.match(await s.page.textContent('#altSettleBtn'), /^Keep “earlier”$/);

    // More opens a painted menu inside the window.
    await s.page.click('#altMoreBtn');
    assert.equal(await paintedAtCentre(s.page, 'altStashUnusedBtn'), true);
    await s.page.keyboard.press('Escape');

    // A word near the foot of the window: the popover opens above it.
    await s.page.setViewportSize({ width: DESKTOP.width, height: 420 });
    await s.page.evaluate(function () {
      var alts = document.querySelectorAll('#editorContainer .wo-alt');
      var last = alts[alts.length - 1];
      last.scrollIntoView({ block: 'end' });
      window.scrollBy(0, 0);
    });
    var alts = await s.page.$$('#editorContainer .wo-alt');
    await alts[alts.length - 1].click();
    var low = await altGeometry(s.page);
    assert.ok(inside(low), 'inside the viewport: ' + JSON.stringify(low));
    assert.ok(Math.abs(low.pointer.cx - low.word.cx) <= 2, 'the pointer is at the word: ' + JSON.stringify(low));
    assert.deepEqual(s.errors, []);
  } finally {
    await s.context.close();
  }
});

test('on a phone, the alternatives popover fits the screen and points at the word', async function () {
  var s = await openApp(PHONE);
  try {
    await s.page.click('#editorContainer .wo-alt');
    var g = await altGeometry(s.page);
    assert.ok(inside(g), 'inside the screen: ' + JSON.stringify(g));
    assert.ok(Math.abs(g.pointer.cx - g.word.cx) <= 2, 'the pointer is at the word: ' + JSON.stringify(g));
    assert.equal(await paintedAtCentre(s.page, 'altSettleBtn'), true);
  } finally {
    await s.context.close();
  }
});

/** Click a toolbar button even where the phone layout keeps it in More (reaching it is tested above). */
function clickById(page, id) {
  return page.evaluate(function (i) { document.getElementById(i).click(); }, id);
}

/** Where Settings' parts sit: the section list, the shown panel, the switches and their labels. */
function settingsGeometry(page) {
  return page.evaluate(function () {
    function box(n) { var r = n.getBoundingClientRect(); return { left: r.left, right: r.right, top: r.top, bottom: r.bottom, width: r.width, height: r.height }; }
    var tabs = Array.prototype.map.call(document.querySelectorAll('#settingsSections [role="tab"]:not(.wo-hidden)'), box); // the shown ones: Account only on the hosted app (U10)
    var switches = Array.prototype.filter.call(document.querySelectorAll('#settingsModal .wo-switch'), function (s) {
      return s.getBoundingClientRect().width > 0;
    }).map(function (s) {
      return { id: s.id, sw: box(s), label: box(document.querySelector('label[for="' + s.id + '"]')) };
    });
    return { tabs: tabs, modal: box(document.querySelector('#settingsModal .wo-modal')), vw: window.innerWidth, switches: switches };
  });
}

[DESKTOP, PHONE].forEach(function (viewport) {
  test('at ' + viewport.width + ' px Settings shows its section list, and each section is painted when chosen', async function () {
    var s = await openApp(viewport);
    try {
      await clickById(s.page, 'settingsBtn');
      var g = await settingsGeometry(s.page);
      assert.equal(g.tabs.length, 8, 'Writing, Goals & habits and Checks among them (DR6)');
      g.tabs.forEach(function (t, i) { assert.ok(t.width > 0 && t.height >= (viewport === PHONE ? 44 : 28), 'section ' + i + ' is shown: ' + JSON.stringify(t)); });
      if (viewport === PHONE) {
        // A list of rows, every one whole and in sight (ED-12 A, stream #259, replacing DR12's sideways row): each is opened below.
        g.tabs.forEach(function (t, i) {
          assert.ok(t.left >= 0 && t.right <= g.vw, 'section ' + i + ' is whole on the screen: ' + JSON.stringify(t));
          if (i) assert.ok(t.top >= g.tabs[i - 1].bottom - 0.5, 'section ' + i + ' is a row under the one before');
        });
      } else {
        g.tabs.forEach(function (t, i) { assert.ok(t.left >= 0 && t.right <= g.vw, 'section ' + i + ' is whole on the screen, none scrolled off (DR6): ' + JSON.stringify(t)); });
      }
      assert.ok(g.modal.left >= 0 && g.modal.right <= g.vw, 'Settings fits the screen');
      var ids = await s.page.evaluate(function () {
        return Array.prototype.map.call(document.querySelectorAll('#settingsSections [role="tab"]:not(.wo-hidden)'), function (t) { return [t.id, t.getAttribute('aria-controls')]; }); // Account only on the hosted app (U10)
      });
      for (var i = 0; i < ids.length; i += 1) {
        await s.page.click('#' + ids[i][0]);
        if (viewport !== PHONE) {
          var tab = await s.page.evaluate(function (id) { var r = document.getElementById(id).getBoundingClientRect(); return { left: r.left, right: r.right }; }, ids[i][0]);
          assert.ok(tab.left >= 0 && tab.right <= g.vw, ids[i][0] + ' is whole on the screen once chosen: ' + JSON.stringify(tab));
        }
        assert.equal(await visible(s.page, ids[i][1]), true, ids[i][1] + ' is shown');
        assert.equal(await paintedAtCentre(s.page, ids[i][1]), true, ids[i][1] + ' is painted');
        if (viewport === PHONE) await s.page.click('#settingsBackBtn'); // the section took the list's place: back to it for the next
      }
      assert.deepEqual(s.errors, []);
    } finally {
      await s.context.close();
    }
  });
});

// Writing help 4b (issue #22): the watch list and "never check" fit Settings on a phone, and are
// kept in storage across a reload.
test('on a phone, the watch list fits Settings and is kept across a reload', async function () {
  var s = await openApp(PHONE);
  try {
    await clickById(s.page, 'settingsBtn');
    await s.page.click('#settingsTab-checks');
    await s.page.fill('#settingPhraseWatchList', 'pivot\nevery stakeholder');
    await s.page.fill('#settingPhraseNeverCheck', 'in the event of');
    await s.page.click('#settingPhraseLists [data-phrase-list="weasel"]');
    var fits = await s.page.evaluate(function () {
      var modal = document.querySelector('#settingsModal .wo-modal').getBoundingClientRect();
      return ['settingPhraseWatchList', 'settingPhraseNeverCheck', 'settingPhraseListChecks'].map(function (id) {
        var r = document.getElementById(id).getBoundingClientRect();
        return r.width > 0 && r.left >= modal.left && r.right <= modal.right && r.right <= window.innerWidth;
      });
    });
    assert.deepEqual(fits, [true, true, true], 'inside Settings and the screen');
    await reload(s.page);
    var kept = await s.page.evaluate(function () {
      var set = window.WriteOnApp.getState().settings;
      return [set.phraseWatchList, set.phraseNeverCheck, set.phraseListsOff];
    });
    assert.deepEqual(kept, [['pivot', 'every stakeholder'], ['in the event of'], ['weasel']]);
    assert.deepEqual(s.errors, []);
  } finally {
    await s.context.close();
  }
});

// Clear writing and marketing, CM1 (issue #42): the brief card fits a phone in every theme, its
// text is readable on its own background, Esc returns focus to the Lab's Brief button, and the
// brief and the draft's switch are kept across a reload.
test('on a phone, the brief card fits the screen in all five themes, and is kept across a reload', async function () {
  var themes = ['light', 'dark', 'jason-midnight', 'gwilym-light', 'gwilym-dark'];
  for (var t = 0; t < themes.length; t += 1) {
    var context = await app.browser.newContext({ viewport: PHONE });
    var page = await context.newPage();
    var errors = [];
    page.on('pageerror', function (err) { errors.push(err.message); });
    await page.addInitScript(function (theme) {
      if (!localStorage.getItem('writeon_settings_v1')) localStorage.setItem('writeon_settings_v1', JSON.stringify({ theme: theme }));
    }, themes[t]);
    try {
      await page.goto(app.baseUrl);
      await page.waitForSelector('.wo-editable');
      await waitForBoot(page);
      await clickById(page, 'labToggleBtn');
      await page.click('#labBriefBtn');
      await page.selectOption('#briefAudience', 'own');
      await page.fill('#briefAudienceOwn', 'Self-builders');
      await page.fill('#briefOneThing', 'Warm rooms for little heating');
      await page.check('#briefChecksToggle');
      var look = await page.evaluate(function () {
        function rgb(c) { return (c.match(/[\d.]+/g) || []).slice(0, 3).map(Number); }
        function lum(c) {
          return rgb(c).map(function (v) { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); })
            .reduce(function (sum, v, i) { return sum + v * [0.2126, 0.7152, 0.0722][i]; }, 0);
        }
        function contrast(a, b) { var x = lum(a), y = lum(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); }
        var modal = document.querySelector('#briefModal .wo-modal');
        var box = modal.getBoundingClientRect();
        var fields = Array.prototype.filter.call(modal.querySelectorAll('[data-brief], #briefChecksToggle'), function (f) {
          return f.checkVisibility();
        });
        var outside = fields.filter(function (f) {
          var r = f.getBoundingClientRect();
          return !(r.width > 0 && r.left >= box.left && r.right <= box.right && r.right <= window.innerWidth);
        }).map(function (f) { return f.id; });
        var label = getComputedStyle(document.querySelector('label[for="briefOneThing"]')).color;
        var field = getComputedStyle(document.getElementById('briefOneThing'));
        return {
          inside: box.left >= 0 && box.right <= window.innerWidth,
          outside: outside,
          fields: fields.length,
          pageFits: document.documentElement.scrollWidth <= window.innerWidth,
          labelContrast: contrast(label, getComputedStyle(modal).backgroundColor),
          fieldContrast: contrast(field.color, field.backgroundColor)
        };
      });
      assert.ok(look.inside, themes[t] + ': the card is inside the screen');
      assert.deepEqual(look.outside, [], themes[t] + ': every field is inside the card');
      assert.equal(look.fields, 9, themes[t] + ': the switch and all eight fields show');
      assert.ok(look.pageFits, themes[t] + ': nothing is wider than the screen');
      assert.ok(look.labelContrast >= 4.5, themes[t] + ': labels are readable: ' + look.labelContrast.toFixed(2));
      assert.ok(look.fieldContrast >= 4.5, themes[t] + ': typed text is readable: ' + look.fieldContrast.toFixed(2));

      await page.keyboard.press('Escape');
      assert.equal(await visible(page, 'briefModal'), false, themes[t] + ': Esc closes the card');
      assert.equal(await page.evaluate(function () { return document.activeElement.id; }), 'labBriefBtn', themes[t] + ': focus returns to Brief');
      await page.waitForTimeout(300);
      await reload(page);
      var kept = await page.evaluate(function () {
        var meta = window.WriteOnApp.getDoc().meta;
        return { brief: meta.brief.audienceOwn + ' / ' + meta.brief.oneThing, on: meta.clearWriting };
      });
      assert.deepEqual(kept, { brief: 'Self-builders / Warm rooms for little heating', on: true }, themes[t] + ': kept across a reload');
      assert.deepEqual(errors, []);
    } finally {
      await context.close();
    }
  }
});

// Clear writing and marketing, CM2 (issue #42): with the checks on, a Passivhaus claim's card
// and its green note fit a phone and are readable in every theme; a tick moves the claim to the
// Lab's "Backed in this draft" list, which fits too, and the tick is kept across a reload.
test('on a phone, the claim cards and the backed list fit and read well in all five themes, and a tick is kept', async function () {
  var themes = ['light', 'dark', 'jason-midnight', 'gwilym-light', 'gwilym-dark'];
  for (var t = 0; t < themes.length; t += 1) {
    var context = await app.browser.newContext({ viewport: PHONE });
    var page = await context.newPage();
    var errors = [];
    page.on('pageerror', function (err) { errors.push(err.message); });
    await page.addInitScript(function (theme) {
      if (!localStorage.getItem('writeon_settings_v1')) localStorage.setItem('writeon_settings_v1', JSON.stringify({ theme: theme }));
    }, themes[t]);
    try {
      await page.goto(app.baseUrl);
      await page.waitForSelector('.wo-editable');
      await waitForBoot(page);
      await addParagraph(page, 'Our net zero carbon homes are Passivhaus certified, with an airtightness of 0.3 ACH and no heating bills.');
      await clickById(page, 'labToggleBtn');
      await page.check('#labClearWritingToggle');
      await page.waitForSelector('#labFindingsList [data-lens="claims"] .wo-card-note');
      await page.click('#labFindingsList [data-lens="claims"] button:has-text("Backed: “net zero carbon”")');
      await page.waitForSelector('#labBackedClaims:not(.wo-hidden)');
      var look = await page.evaluate(function () {
        function rgb(c) { return (c.match(/[\d.]+/g) || []).slice(0, 3).map(Number); }
        function lum(c) {
          return rgb(c).map(function (v) { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); })
            .reduce(function (sum, v, i) { return sum + v * [0.2126, 0.7152, 0.0722][i]; }, 0);
        }
        function contrast(a, b) { var x = lum(a), y = lum(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); }
        function background(node) {
          for (var n = node; n; n = n.parentElement) {
            var bg = getComputedStyle(n).backgroundColor;
            if (bg && bg !== 'transparent' && !/rgba\(.*,\s*0\)$/.test(bg)) return bg;
          }
          return 'rgb(255, 255, 255)';
        }
        function fits(node) {
          var r = node.getBoundingClientRect();
          return r.width > 0 && r.left >= 0 && r.right <= window.innerWidth;
        }
        var card = document.querySelector('#labFindingsList [data-lens="claims"] .wo-card-note').closest('.wo-finding-card');
        var note = card.querySelector('.wo-card-note');
        var question = card.querySelector('.wo-card-text');
        var backed = document.getElementById('labBackedClaims');
        var parts = [card, note].concat(Array.prototype.slice.call(card.querySelectorAll('button')), [backed],
          Array.prototype.slice.call(backed.querySelectorAll('button')));
        return {
          outside: parts.filter(function (n) { return !fits(n); }).map(function (n) { return n.className || n.id; }),
          pageFits: document.documentElement.scrollWidth <= window.innerWidth,
          noteContrast: contrast(getComputedStyle(note).color, background(note)),
          questionContrast: contrast(getComputedStyle(question).color, background(question)),
          backedText: backed.textContent,
          asked: question.textContent
        };
      });
      assert.deepEqual(look.outside, [], themes[t] + ': the card, its note, its ticks and the backed list are inside the screen');
      assert.ok(look.pageFits, themes[t] + ': nothing is wider than the screen');
      assert.ok(look.noteContrast >= 4.5, themes[t] + ': the green note is readable: ' + look.noteContrast.toFixed(2));
      assert.ok(look.questionContrast >= 4.5, themes[t] + ': the questions are readable: ' + look.questionContrast.toFixed(2));
      assert.match(look.backedText, /net zero carbon/);
      assert.doesNotMatch(look.asked, /“net zero carbon”/, themes[t] + ': a backed claim is asked no more');
      await page.waitForTimeout(300);
      await reload(page);
      var kept = await page.evaluate(function () { return window.WriteOnApp.getDoc().meta.backedClaims; });
      assert.deepEqual(kept, ['net zero carbon'], themes[t] + ': the tick is kept across a reload');
      assert.deepEqual(errors, []);
    } finally {
      await context.close();
    }
  }
});

// Clear writing and marketing, CM3 (issue #42): with the checks on, a Passivhaus spec line with
// no "so what" is a benefit card, and the Lab's Marketing meter (you vs we) fits a phone and its
// text is readable in every theme.
test('on a phone, the benefit card and the you-vs-we meter fit and read well in all five themes', async function () {
  var themes = ['light', 'dark', 'jason-midnight', 'gwilym-light', 'gwilym-dark'];
  for (var t = 0; t < themes.length; t += 1) {
    var context = await app.browser.newContext({ viewport: PHONE });
    var page = await context.newPage();
    var errors = [];
    page.on('pageerror', function (err) { errors.push(err.message); });
    await page.addInitScript(function (theme) {
      if (!localStorage.getItem('writeon_settings_v1')) localStorage.setItem('writeon_settings_v1', JSON.stringify({ theme: theme }));
    }, themes[t]);
    try {
      await page.goto(app.baseUrl);
      await page.waitForSelector('.wo-editable');
      await waitForBoot(page);
      await addParagraph(page, 'We fit MVHR with 90% heat recovery and triple glazing, U-value 0.8 W/m²K, in our homes.');
      await clickById(page, 'labToggleBtn');
      await page.check('#labClearWritingToggle');
      await page.waitForSelector('#labFindingsList [data-lens="benefits"]');
      await page.waitForSelector('#labMarketing:not(.wo-hidden)');
      var look = await page.evaluate(function () {
        function rgb(c) { return (c.match(/[\d.]+/g) || []).slice(0, 3).map(Number); }
        function lum(c) {
          return rgb(c).map(function (v) { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); })
            .reduce(function (sum, v, i) { return sum + v * [0.2126, 0.7152, 0.0722][i]; }, 0);
        }
        function contrast(a, b) { var x = lum(a), y = lum(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); }
        function background(node) {
          for (var n = node; n; n = n.parentElement) {
            var bg = getComputedStyle(n).backgroundColor;
            if (bg && bg !== 'transparent' && !/rgba\(.*,\s*0\)$/.test(bg)) return bg;
          }
          return 'rgb(255, 255, 255)';
        }
        function fits(node) {
          var r = node.getBoundingClientRect();
          return r.width > 0 && r.left >= 0 && r.right <= window.innerWidth;
        }
        var card = document.querySelector('#labFindingsList [data-lens="benefits"]');
        var question = card.querySelector('.wo-card-text');
        var marketing = document.getElementById('labMarketing');
        var texts = ['labMarketingTitle', 'labYouWeLabel', 'labYouWeCounts', 'labYouWeText'].map(function (id) { return document.getElementById(id); });
        var parts = [card, marketing, document.getElementById('labYouWe')].concat(texts);
        return {
          outside: parts.filter(function (n) { return !fits(n); }).map(function (n) { return n.className || n.id; }),
          pageFits: document.documentElement.scrollWidth <= window.innerWidth,
          contrasts: texts.map(function (n) { return { id: n.id, ratio: contrast(getComputedStyle(n).color, background(n)) }; })
            .concat([{ id: 'question', ratio: contrast(getComputedStyle(question).color, background(question)) }]),
          asked: question.textContent,
          counts: document.getElementById('labYouWeCounts').textContent
        };
      });
      assert.deepEqual(look.outside, [], themes[t] + ': the card and the meter are inside the screen');
      assert.ok(look.pageFits, themes[t] + ': nothing is wider than the screen');
      look.contrasts.forEach(function (c) {
        assert.ok(c.ratio >= 4.5, themes[t] + ': ' + c.id + ' is readable: ' + c.ratio.toFixed(2));
      });
      assert.match(look.asked, /“MVHR”: so what does that let them do or feel\?/);
      assert.match(look.counts, /^you \d+ · we [1-9]\d*$/);
      assert.deepEqual(errors, []);
    } finally {
      await context.close();
    }
  }
});

// Writing help, item 3 (issue #22): on a phone, the rhythm view's bars sit beside each paragraph
// inside the screen, the text beside them keeps its room, and the Lab's rhythm line, its key and a
// repeated-opener card fit and read well in every theme.
test('on a phone, the rhythm bars fit beside the text, and the Lab’s rhythm line and opener card read well in all five themes', async function () {
  var themes = ['light', 'dark', 'jason-midnight', 'gwilym-light', 'gwilym-dark'];
  for (var t = 0; t < themes.length; t += 1) {
    var context = await app.browser.newContext({ viewport: PHONE });
    var page = await context.newPage();
    var errors = [];
    page.on('pageerror', function (err) { errors.push(err.message); });
    await page.addInitScript(function (theme) {
      if (!localStorage.getItem('writeon_settings_v1')) localStorage.setItem('writeon_settings_v1', JSON.stringify({ theme: theme }));
    }, themes[t]);
    try {
      await page.goto(app.baseUrl);
      await page.waitForSelector('.wo-editable');
      await waitForBoot(page);
      await addParagraph(page, 'I woke early. I made tea. I read the paper. Then the long post came through the door at last, ' +
        'with a parcel that had been sent from very far away and had taken weeks and weeks and weeks to arrive here at all.');
      await clickById(page, 'labToggleBtn');
      await page.evaluate(function () {
        document.getElementById('craftCadenceToggle').closest('details').open = true;
      });
      await page.check('#craftCadenceToggle');
      await page.waitForSelector('#rhythmView:not(.wo-hidden)');
      await page.waitForSelector('#labFindingsList [data-lens="rhythm"]');
      var lab = await page.evaluate(function () {
        function rgb(c) { return (c.match(/[\d.]+/g) || []).slice(0, 3).map(Number); }
        function lum(c) {
          return rgb(c).map(function (v) { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); })
            .reduce(function (sum, v, i) { return sum + v * [0.2126, 0.7152, 0.0722][i]; }, 0);
        }
        function contrast(a, b) { var x = lum(a), y = lum(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); }
        function background(node) {
          for (var n = node; n; n = n.parentElement) {
            var bg = getComputedStyle(n).backgroundColor;
            if (bg && bg !== 'transparent' && !/rgba\(.*,\s*0\)$/.test(bg)) return bg;
          }
          return 'rgb(255, 255, 255)';
        }
        function fits(node) {
          var r = node.getBoundingClientRect();
          return r.width > 0 && r.left >= 0 && r.right <= window.innerWidth;
        }
        var texts = [
          document.getElementById('rhythmSummary'),
          document.querySelector('.wo-rhythm-key li'),
          document.querySelector('#labFindingsList [data-lens="rhythm"] .wo-card-text')
        ];
        var parts = texts.concat([document.getElementById('rhythmView'), document.getElementById('rhythmLongestBtn')]);
        return {
          outside: parts.filter(function (n) { return !fits(n); }).map(function (n) { return n.id || n.className; }),
          contrasts: texts.map(function (n) { return { id: n.id || n.className, ratio: contrast(getComputedStyle(n).color, background(n)) }; }),
          summary: texts[0].textContent
        };
      });
      assert.deepEqual(lab.outside, [], themes[t] + ': the rhythm line, its key and the card are inside the screen');
      lab.contrasts.forEach(function (c) {
        assert.ok(c.ratio >= 4.5, themes[t] + ': ' + c.id + ' is readable: ' + c.ratio.toFixed(2));
      });
      assert.match(lab.summary, /sentences, [\d.]+ words on average; the longest is \d+ words, in ¶ \d+\.$/);
      await clickById(page, 'labToggleBtn');
      var rails = await page.evaluate(function () {
        var out = [];
        document.querySelectorAll('.wo-block').forEach(function (block) {
          var rail = block.querySelector('.wo-cadence-rail');
          var text = block.querySelector('.wo-editable');
          if (!rail || !text) return;
          var r = rail.getBoundingClientRect();
          var e = text.getBoundingClientRect();
          var rows = Array.prototype.map.call(rail.querySelectorAll('.wo-cadence-bar-row'), function (row) { return row.getBoundingClientRect(); });
          out.push({
            inside: r.left >= 0 && r.right <= window.innerWidth,
            barsInside: rows.every(function (b) { return b.left >= r.left && b.right <= r.right + 0.5; }),
            bars: rows.length,
            textBeside: e.left >= r.right && e.right <= window.innerWidth,
            textWidth: e.width
          });
        });
        return { rails: out, pageFits: document.documentElement.scrollWidth <= window.innerWidth };
      });
      assert.ok(rails.rails.length >= 1, themes[t] + ': a rail beside each paragraph');
      assert.ok(rails.rails.some(function (r) { return r.bars === 4; }), themes[t] + ': a bar per sentence');
      rails.rails.forEach(function (r, i) {
        assert.ok(r.inside, themes[t] + ': rail ' + i + ' is inside the screen');
        assert.ok(r.barsInside, themes[t] + ': rail ' + i + '’s bars and lengths stay in the rail');
        assert.ok(r.textBeside, themes[t] + ': paragraph ' + i + '’s text sits beside its rail, inside the screen');
        assert.ok(r.textWidth >= 205, themes[t] + ': paragraph ' + i + ' keeps room for its text: ' + r.textWidth);
      });
      assert.ok(rails.pageFits, themes[t] + ': nothing is wider than the screen');
      assert.deepEqual(errors, []);
    } finally {
      await context.close();
    }
  }
});

// Writing help, item 6 (issue #22): on a phone, a "Used often" card fits inside the screen and
// its text and buttons read well in every theme; Show me goes to a paragraph the word is in.
test('on a phone, a used-often card fits and reads well in all five themes, and Show me goes to the word', async function () {
  var themes = ['light', 'dark', 'jason-midnight', 'gwilym-light', 'gwilym-dark'];
  for (var t = 0; t < themes.length; t += 1) {
    var context = await app.browser.newContext({ viewport: PHONE });
    var page = await context.newPage();
    var errors = [];
    page.on('pageerror', function (err) { errors.push(err.message); });
    await page.addInitScript(function (theme) {
      if (!localStorage.getItem('writeon_settings_v1')) localStorage.setItem('writeon_settings_v1', JSON.stringify({ theme: theme }));
    }, themes[t]);
    try {
      await page.goto(app.baseUrl);
      await page.waitForSelector('.wo-editable');
      await waitForBoot(page);
      await addParagraph(page, 'The garden was quiet. Nobody came to the garden that summer, so I sat in the garden and read.');
      await clickById(page, 'labToggleBtn');
      await page.evaluate(function () {
        document.getElementById('craftRepeatsToggle').closest('details').open = true;
      });
      await page.check('#craftRepeatsToggle');
      await page.waitForSelector('#labFindingsList [data-lens="repeats"]');
      var lab = await page.evaluate(function () {
        function rgb(c) { return (c.match(/[\d.]+/g) || []).slice(0, 3).map(Number); }
        function lum(c) {
          return rgb(c).map(function (v) { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); })
            .reduce(function (sum, v, i) { return sum + v * [0.2126, 0.7152, 0.0722][i]; }, 0);
        }
        function contrast(a, b) { var x = lum(a), y = lum(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); }
        // What is behind a node: its own and its ancestors' backgrounds down to the first opaque
        // one, each see-through layer laid over the one under it (Midnight's accent wash is 14 %).
        function background(node) {
          var layers = [];
          for (var n = node; n; n = n.parentElement) {
            var v = (getComputedStyle(n).backgroundColor.match(/[\d.]+/g) || []).map(Number);
            var alpha = v.length > 3 ? v[3] : 1;
            if (alpha > 0) layers.push({ rgb: v.slice(0, 3), a: alpha });
            if (alpha === 1) break;
          }
          var under = [255, 255, 255];
          for (var i = layers.length - 1; i >= 0; i -= 1) {
            under = under.map(function (u, k) { return layers[i].rgb[k] * layers[i].a + u * (1 - layers[i].a); });
          }
          return 'rgb(' + under.join(', ') + ')';
        }
        function fits(node) {
          var r = node.getBoundingClientRect();
          return r.width > 0 && r.left >= 0 && r.right <= window.innerWidth;
        }
        var card = document.querySelector('#labFindingsList [data-lens="repeats"]');
        var label = document.getElementById('craftRepeatsToggle').parentNode.querySelector('span');
        var texts = [card.querySelector('.wo-card-text'), label]
          .concat(Array.prototype.slice.call(card.querySelectorAll('button')));
        return {
          outside: [card, label].concat(Array.prototype.slice.call(card.querySelectorAll('button')))
            .filter(function (n) { return !fits(n); }).map(function (n) { return n.textContent; }),
          contrasts: texts.map(function (n) { return { id: n.textContent, ratio: contrast(getComputedStyle(n).color, background(n)) }; }),
          text: card.querySelector('.wo-card-text').textContent
        };
      });
      assert.deepEqual(lab.outside, [], themes[t] + ': the card, its buttons and the switch are inside the screen');
      lab.contrasts.forEach(function (c) {
        assert.ok(c.ratio >= 4.5, themes[t] + ': “' + c.id + '” is readable: ' + c.ratio.toFixed(2));
      });
      assert.match(lab.text, /^“garden”: used 3 times, in ¶ \d+\. Is each one needed\?$/);
      await page.evaluate(function () {
        var card = document.querySelector('#labFindingsList [data-lens="repeats"]');
        Array.prototype.filter.call(card.querySelectorAll('button'), function (b) { return b.textContent === 'Show me'; })[0].click();
      });
      // U8 (the owner's decision of 13 December): Show me marks the words; on a phone, the fill alone (A).
      await page.waitForSelector('#shownWords .wo-shown-fill');
      var marked = await page.evaluate(function () {
        var box = document.getElementById('shownWords');
        var fill = box.querySelector('.wo-shown-fill').getBoundingClientRect();
        var x = fill.left + fill.width / 2;
        var y = fill.top + fill.height / 2;
        var under = Array.prototype.filter.call(document.querySelectorAll('#editorContainer .wo-editable'), function (n) {
          var r = n.getBoundingClientRect();
          return x >= r.left && x <= r.right && y >= r.top && y <= r.bottom;
        })[0];
        return { layout: box.getAttribute('data-layout'), under: under ? under.textContent : '' };
      });
      assert.equal(marked.layout, 'A', themes[t] + ': a phone has no room for the bracket and note');
      assert.match(marked.under, /garden/, themes[t] + ': the fill is on a paragraph with the word');
      assert.deepEqual(errors, []);
    } finally {
      await context.close();
    }
  }
});

// Writing help, item 9 (issue #22): on a phone, the check before export and the list in Publish
// Studio fit the screen and read well in every theme, and the author can always go on.
test('on a phone, the check before export and publish fits and reads well in all five themes', async function () {
  var themes = ['light', 'dark', 'jason-midnight', 'gwilym-light', 'gwilym-dark'];
  function look(page, rootId) {
    return page.evaluate(function (id) {
      function rgb(c) { return (c.match(/[\d.]+/g) || []).slice(0, 3).map(Number); }
      function lum(c) {
        return rgb(c).map(function (v) { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); })
          .reduce(function (sum, v, i) { return sum + v * [0.2126, 0.7152, 0.0722][i]; }, 0);
      }
      function contrast(a, b) { var x = lum(a), y = lum(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); }
      function background(node) {
        for (var n = node; n; n = n.parentElement) {
          var bg = getComputedStyle(n).backgroundColor;
          if (bg && bg !== 'transparent' && !/rgba\(.*,\s*0\)$/.test(bg)) return bg;
        }
        return 'rgb(255, 255, 255)';
      }
      function fits(node) {
        var r = node.getBoundingClientRect();
        return r.width > 0 && r.left >= 0 && r.right <= window.innerWidth;
      }
      var root = document.getElementById(id);
      var nodes = Array.prototype.slice.call(root.querySelectorAll('h2, h3, .wo-setting-status, .wo-preflight-text, .wo-preflight-list button, #preflightGoBtn, #publishPreflightGoBtn'));
      return {
        outside: nodes.filter(function (n) { return !fits(n); }).map(function (n) { return n.textContent; }),
        contrasts: nodes.map(function (n) { return { id: n.textContent, ratio: contrast(getComputedStyle(n).color, background(n)) }; }),
        lines: Array.prototype.map.call(root.querySelectorAll('.wo-preflight-text'), function (n) { return n.textContent; })
      };
    }, rootId);
  }
  function check(theme, seen, what) {
    assert.deepEqual(seen.outside, [], theme + ': ' + what + ' is inside the screen');
    seen.contrasts.forEach(function (c) {
      assert.ok(c.ratio >= 4.5, theme + ': ' + what + ': “' + c.id + '” is readable: ' + c.ratio.toFixed(2));
    });
    assert.ok(seen.lines.some(function (l) { return /“TK” still in the text$/.test(l); }), theme + ': ' + what + ' lists the TK');
    assert.ok(seen.lines.some(function (l) { return /“could of”: did you mean “could have”\?$/.test(l); }), theme + ': ' + what + ' lists the slip');
  }
  for (var t = 0; t < themes.length; t += 1) {
    var context = await app.browser.newContext({ viewport: PHONE });
    var page = await context.newPage();
    var errors = [];
    page.on('pageerror', function (err) { errors.push(err.message); });
    await page.addInitScript(function (theme) {
      if (!localStorage.getItem('writeon_settings_v1')) localStorage.setItem('writeon_settings_v1', JSON.stringify({ theme: theme }));
    }, themes[t]);
    try {
      await page.goto(app.baseUrl);
      await page.waitForSelector('.wo-editable');
      await waitForBoot(page);
      await addParagraph(page, 'We could of gone on the day. The date is TK.');
      await clickById(page, 'menuExportCleanMd');
      assert.equal(await visible(page, 'preflightModal'), true, themes[t] + ': the check is shown before export');
      check(themes[t], await look(page, 'preflightModal'), 'the check before export');
      await page.click('#preflightGoBtn');
      assert.equal(await visible(page, 'preflightModal'), false);
      assert.equal(await page.evaluate(function () { return window.WriteOnApp.getLastExport().kind; }), 'clean-md', themes[t] + ': Export anyway exports');

      await clickById(page, 'publishModalBtn');
      assert.equal(await visible(page, 'publishPreflight'), true, themes[t] + ': Publish Studio lists what is open');
      await page.click('#publishPreflightReviewBtn');
      check(themes[t], await look(page, 'publishPreflight'), 'Publish Studio’s list');
      await page.click('#publishPreflightGoBtn');
      assert.equal(await visible(page, 'publishPreflight'), false);
      assert.equal(await visible(page, 'publishModal'), true, themes[t] + ': Publish anyway leaves the studio open');
      assert.deepEqual(errors, []);
    } finally {
      await context.close();
    }
  }
});

// Writing help, item 5 (issue #22): on a phone, the readability gauge in the word-count popover fits
// the screen and reads well in every theme, and a hard paragraph's button takes you to it.
test('on a phone, the readability gauge fits and reads well in all five themes, and goes to a hard paragraph', async function () {
  var themes = ['light', 'dark', 'jason-midnight', 'gwilym-light', 'gwilym-dark'];
  for (var t = 0; t < themes.length; t += 1) {
    var context = await app.browser.newContext({ viewport: PHONE });
    var page = await context.newPage();
    var errors = [];
    page.on('pageerror', function (err) { errors.push(err.message); });
    await page.addInitScript(function (theme) {
      if (!localStorage.getItem('writeon_settings_v1')) localStorage.setItem('writeon_settings_v1', JSON.stringify({ theme: theme }));
    }, themes[t]);
    try {
      await page.goto(app.baseUrl);
      await page.waitForSelector('.wo-editable');
      await waitForBoot(page);
      await addParagraph(page, 'Notwithstanding considerable organisational complexity, the administration’s comprehensive ' +
        'reconsideration of interdepartmental responsibilities necessitated substantial institutional realignment.');
      await addParagraph(page, 'The dog ran to the shop. It got a bun. Then it went home to bed, tired out.');
      await page.evaluate(function () { document.getElementById('mobileStatsBtn').click(); });
      await page.waitForSelector('#statsPopover:not(.wo-hidden) #readabilityHardest button');
      var look = await page.evaluate(function () {
        function rgb(c) { return (c.match(/[\d.]+/g) || []).slice(0, 3).map(Number); }
        function lum(c) {
          return rgb(c).map(function (v) { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); })
            .reduce(function (sum, v, i) { return sum + v * [0.2126, 0.7152, 0.0722][i]; }, 0);
        }
        function contrast(a, b) { var x = lum(a), y = lum(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); }
        function background(node) {
          for (var n = node; n; n = n.parentElement) {
            var bg = getComputedStyle(n).backgroundColor;
            if (bg && bg !== 'transparent' && !/rgba\(.*,\s*0\)$/.test(bg)) return bg;
          }
          return 'rgb(255, 255, 255)';
        }
        function fits(node) {
          var r = node.getBoundingClientRect();
          return r.width > 0 && r.left >= 0 && r.right <= window.innerWidth && r.top >= 0 && r.bottom <= window.innerHeight;
        }
        var texts = [
          document.getElementById('readabilityTitle'),
          document.getElementById('readEase'),
          document.getElementById('readEaseBand'),
          document.getElementById('readGrade'),
          document.getElementById('readAverage'),
          document.getElementById('readabilityHardestTitle'),
          document.querySelector('#readabilityHardest button')
        ];
        return {
          outside: texts.concat([document.getElementById('readabilityScores')]).filter(function (n) { return !fits(n); }).map(function (n) { return n.id || n.tagName; }),
          contrasts: texts.map(function (n) { return { id: n.id || n.tagName, ratio: contrast(getComputedStyle(n).color, background(n)) }; }),
          first: document.querySelector('#readabilityHardest button').textContent,
          pageFits: document.documentElement.scrollWidth <= window.innerWidth
        };
      });
      assert.deepEqual(look.outside, [], themes[t] + ': the gauge is inside the screen');
      look.contrasts.forEach(function (c) {
        assert.ok(c.ratio >= 4.5, themes[t] + ': ' + c.id + ' is readable: ' + c.ratio.toFixed(2));
      });
      assert.ok(look.pageFits, themes[t] + ': nothing is wider than the screen');
      assert.match(look.first, /^¶ \d+: grade [\d.]+, /);
      await page.click('#readabilityHardest button');
      await page.waitForSelector('#statsPopover.wo-hidden', { state: 'attached' });
      var focused = await page.evaluate(function () {
        var block = document.activeElement && document.activeElement.closest('.wo-block');
        return block ? block.querySelector('.wo-editable').textContent : '';
      });
      assert.match(focused, /^Notwithstanding/, themes[t] + ': the caret is in the hardest paragraph');
      assert.deepEqual(errors, []);
    } finally {
      await context.close();
    }
  }
});

// Clear writing and marketing, CM4 (issue #42): with the checks on, a jargon card and a "compared
// with what?" card fit a phone and read well in every theme, and "Edit the gloss" opens the
// glossary in Settings, focused, where its label, field and note fit and read well too.
test('on a phone, the jargon and comparison cards and the glossary fit and read well in all five themes', async function () {
  var themes = ['light', 'dark', 'jason-midnight', 'gwilym-light', 'gwilym-dark'];
  for (var t = 0; t < themes.length; t += 1) {
    var context = await app.browser.newContext({ viewport: PHONE });
    var page = await context.newPage();
    var errors = [];
    page.on('pageerror', function (err) { errors.push(err.message); });
    await page.addInitScript(function (theme) {
      if (!localStorage.getItem('writeon_settings_v1')) localStorage.setItem('writeon_settings_v1', JSON.stringify({ theme: theme }));
    }, themes[t]);
    try {
      await page.goto(app.baseUrl);
      await page.waitForSelector('.wo-editable');
      await waitForBoot(page);
      await addParagraph(page, 'Every home has MVHR and was tested to 0.3 ACH by an independent tester.');
      await clickById(page, 'labToggleBtn');
      await page.check('#labClearWritingToggle');
      await page.waitForSelector('#labFindingsList [data-lens="jargon"]');
      await page.waitForSelector('#labFindingsList [data-lens="compare"]');
      var measure = function (ids) {
        function rgb(c) { return (c.match(/[\d.]+/g) || []).slice(0, 3).map(Number); }
        function lum(c) {
          return rgb(c).map(function (v) { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); })
            .reduce(function (sum, v, i) { return sum + v * [0.2126, 0.7152, 0.0722][i]; }, 0);
        }
        function contrast(a, b) { var x = lum(a), y = lum(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); }
        function background(node) {
          for (var n = node; n; n = n.parentElement) {
            var bg = getComputedStyle(n).backgroundColor;
            if (bg && bg !== 'transparent' && !/rgba\(.*,\s*0\)$/.test(bg)) return bg;
          }
          return 'rgb(255, 255, 255)';
        }
        function fits(node) {
          var r = node.getBoundingClientRect();
          return r.width > 0 && r.left >= 0 && r.right <= window.innerWidth;
        }
        var nodes = ids.map(function (sel) { return document.querySelector(sel); });
        return {
          outside: nodes.filter(function (n) { return !fits(n); }).map(function (n) { return n.id || n.className; }),
          pageFits: document.documentElement.scrollWidth <= window.innerWidth,
          contrasts: nodes.map(function (n) { return { id: n.id || n.className, ratio: contrast(getComputedStyle(n).color, background(n)) }; }),
          focused: document.activeElement && document.activeElement.id
        };
      };
      var cardsLook = await page.evaluate(measure, [
        '#labFindingsList [data-lens="jargon"] .wo-card-text',
        '#labFindingsList [data-lens="compare"] .wo-card-text'
      ]);
      var asked = await page.textContent('#labFindingsList [data-lens="jargon"] .wo-card-text');
      assert.match(asked, /“MVHR”: will your reader know it\? In plain English: Mechanical ventilation with heat recovery/);
      await page.click('#labFindingsList [data-lens="jargon"] button:has-text("Edit the gloss of “MVHR”")');
      await page.waitForSelector('#settingsModal:not(.wo-hidden) #settingJargonGlossary');
      var glossaryLook = await page.evaluate(measure, ['label[for="settingJargonGlossary"]', '#settingJargonGlossary', '#settingJargonNote']);
      [cardsLook, glossaryLook].forEach(function (look) {
        assert.deepEqual(look.outside, [], themes[t] + ': inside the screen');
        assert.ok(look.pageFits, themes[t] + ': nothing is wider than the screen');
        look.contrasts.forEach(function (c) {
          assert.ok(c.ratio >= 4.5, themes[t] + ': ' + c.id + ' is readable: ' + c.ratio.toFixed(2));
        });
      });
      assert.equal(glossaryLook.focused, 'settingJargonGlossary', themes[t] + ': the glossary has the focus');
      assert.match(await page.inputValue('#settingJargonGlossary'), /^MVHR = Mechanical ventilation with heat recovery/);
      assert.deepEqual(errors, []);
    } finally {
      await context.close();
    }
  }
});

// Clear writing and marketing, CM8 (issue #42): with the checks on, Publish Studio's channel
// previews fit a phone and read well in every theme, and a long title is cut with its count.
test('on a phone, the channel previews in Publish Studio fit and read well in all five themes', async function () {
  var themes = ['light', 'dark', 'jason-midnight', 'gwilym-light', 'gwilym-dark'];
  for (var t = 0; t < themes.length; t += 1) {
    var context = await app.browser.newContext({ viewport: PHONE });
    var page = await context.newPage();
    var errors = [];
    page.on('pageerror', function (err) { errors.push(err.message); });
    await page.addInitScript(function (theme) {
      if (!localStorage.getItem('writeon_settings_v1')) localStorage.setItem('writeon_settings_v1', JSON.stringify({ theme: theme }));
    }, themes[t]);
    try {
      await page.goto(app.baseUrl);
      await page.waitForSelector('.wo-editable');
      await waitForBoot(page);
      await addParagraph(page, 'The terrace was cold, damp and expensive to heat until a Passivhaus retrofit kept it at 20 degrees all winter for a fraction of the old bills.');
      await clickById(page, 'labToggleBtn');
      await page.check('#labClearWritingToggle');
      await clickById(page, 'labToggleBtn');
      await page.evaluate(function () { window.WriteOnApp.openPublishModal('blog'); });
      await page.waitForSelector('#publishPreviews:not(.wo-hidden)');
      await page.click('#pubTabBlog');
      await page.fill('#blogTitleInput', 'How we kept a Victorian terrace warm all winter on a fraction of the old heating bills');
      await page.click('#publishPreviewsHeading');
      await page.waitForSelector('#publishPreviewsList [data-channel="email"] [data-part="subject"] .wo-preview-text');
      var look = await page.evaluate(function () {
        function rgb(c) { return (c.match(/[\d.]+/g) || []).slice(0, 3).map(Number); }
        function lum(c) {
          return rgb(c).map(function (v) { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); })
            .reduce(function (sum, v, i) { return sum + v * [0.2126, 0.7152, 0.0722][i]; }, 0);
        }
        function contrast(a, b) { var x = lum(a), y = lum(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); }
        function background(node) {
          for (var n = node; n; n = n.parentElement) {
            var bg = getComputedStyle(n).backgroundColor;
            if (bg && bg !== 'transparent' && !/rgba\(.*,\s*0\)$/.test(bg)) return bg;
          }
          return 'rgb(255, 255, 255)';
        }
        function fits(node) {
          var r = node.getBoundingClientRect();
          return r.width > 0 && r.left >= 0 && r.right <= window.innerWidth;
        }
        var nodes = [document.getElementById('publishPreviewsHeading')].concat(Array.prototype.slice.call(
          document.querySelectorAll('#publishPreviewsList h4, #publishPreviewsList .wo-preview-part > span, #publishPreviews .wo-preview-note')));
        var subject = document.querySelector('#publishPreviewsList [data-channel="email"] [data-part="subject"]');
        return {
          outside: nodes.filter(function (n) { return !fits(n); }).map(function (n) { return n.className || n.id; }),
          pageFits: document.documentElement.scrollWidth <= window.innerWidth,
          contrasts: nodes.map(function (n) { return { id: n.className || n.id, ratio: contrast(getComputedStyle(n).color, background(n)) }; }),
          subject: subject.querySelector('.wo-preview-count').textContent
        };
      });
      assert.deepEqual(look.outside, [], themes[t] + ': inside the screen');
      assert.ok(look.pageFits, themes[t] + ': nothing is wider than the screen');
      look.contrasts.forEach(function (c) {
        assert.ok(c.ratio >= 4.5, themes[t] + ': ' + c.id + ' is readable: ' + c.ratio.toFixed(2));
      });
      assert.equal(look.subject, '86 characters: cut after about 60');
      assert.deepEqual(errors, []);
    } finally {
      await context.close();
    }
  }
});

/** Each theme swatch's paper colour, and how each marker example's alternative is drawn. */
function appearanceLooks(page) {
  return page.evaluate(function () {
    var swatches = Array.prototype.map.call(document.querySelectorAll('#settingTheme .wo-swatch'), function (s) {
      var r = s.getBoundingClientRect();
      return { paper: getComputedStyle(s).backgroundColor, width: r.width, height: r.height };
    });
    var markers = Array.prototype.map.call(document.querySelectorAll('#settingHighlight .wo-marker-sample .wo-alt'), function (a) {
      var cs = getComputedStyle(a);
      var badge = getComputedStyle(a.querySelector('.wo-alt-badge')).display;
      var dots = getComputedStyle(a.querySelector('.wo-alt-dots')).display;
      return [cs.backgroundColor, cs.backgroundImage, cs.borderBottom, cs.padding, badge, dots].join(' | ');
    });
    return { swatches: swatches, markers: markers };
  });
}

test('Appearance shows nine swatches in nine colours and three markers that each look different', async function () {
  var s = await openApp();
  try {
    await clickById(s.page, 'settingsBtn');
    var looks = await appearanceLooks(s.page);
    assert.equal(looks.swatches.length, 9);
    looks.swatches.forEach(function (w) { assert.ok(w.width >= 16 && w.height >= 16, 'a swatch is shown: ' + JSON.stringify(w)); });
    assert.equal(new Set(looks.swatches.map(function (w) { return w.paper; })).size, 9, JSON.stringify(looks.swatches));
    assert.equal(looks.markers.length, 3);
    assert.equal(new Set(looks.markers).size, 3, JSON.stringify(looks.markers, null, 1));

    await s.page.click('#settingHighlight input[value="superscript"]');
    assert.equal(await s.page.evaluate(function () { return document.documentElement.getAttribute('data-hl'); }), 'superscript');
    assert.deepEqual((await appearanceLooks(s.page)).markers, looks.markers, 'the page\'s marker does not change the examples');
    assert.deepEqual(s.errors, []);
  } finally {
    await s.context.close();
  }
});

test('the text size sample follows the slider', async function () {
  var s = await openApp();
  try {
    await clickById(s.page, 'settingsBtn');
    var sizeOf = function () {
      return s.page.evaluate(function () { return getComputedStyle(document.getElementById('settingFontSizeSample')).fontSize; });
    };
    await s.page.fill('#settingFontSize', '23');
    assert.equal(await sizeOf(), '23px');
    await s.page.fill('#settingFontSize', '15');
    assert.equal(await sizeOf(), '15px');
  } finally {
    await s.context.close();
  }
});

[DESKTOP, PHONE].forEach(function (viewport) {
  test('at ' + viewport.width + ' px every switch sits beside its label', async function () {
    var s = await openApp(viewport);
    try {
      await clickById(s.page, 'settingsBtn');
      var seen = 0;
      for (var t = 0; t < 2; t += 1) {
        await s.page.click('#settingsSections [role="tab"]:nth-child(' + (t + 1) + ')');
        var g = await settingsGeometry(s.page);
        g.switches.forEach(function (p) {
          seen += 1;
          assert.ok(p.label.left - p.sw.right >= 4 && p.label.left - p.sw.right <= 16, p.id + ': the label follows the switch: ' + JSON.stringify(p));
          var mid = (p.sw.top + p.sw.bottom) / 2;
          assert.ok(mid > p.label.top && mid < p.label.bottom, p.id + ': on the label\'s line');
        });
        if (viewport === PHONE) await s.page.click('#settingsBackBtn'); // back to the phone's list of sections (ED-12)
      }
      assert.ok(seen >= 5, 'switches checked: ' + seen);
    } finally {
      await s.context.close();
    }
  });
});

/** Publish Studio's tabs, its API-key field and its placeholder's width, the foot's buttons. */
function publishGeometry(page) {
  return page.evaluate(function () {
    function box(n) { var r = n.getBoundingClientRect(); return { left: r.left, right: r.right, top: r.top, bottom: r.bottom }; }
    var key = document.getElementById('blogApiKeyInput');
    var cs = getComputedStyle(key);
    var ctx = document.createElement('canvas').getContext('2d');
    ctx.font = cs.fontSize + ' ' + cs.fontFamily;
    var room = key.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight);
    var foot = Array.prototype.map.call(document.querySelectorAll('#pubPanelBlog .wo-modal-foot button'), box);
    var rows = Array.prototype.map.call(document.querySelectorAll('#pubPanelBlog .wo-setting-row'), function (row) {
      var label = row.querySelector('label');
      var field = row.querySelector('input[type="text"], input[type="password"], select');
      return label && field ? { label: box(label), field: box(field), id: field.id } : null;
    }).filter(Boolean).filter(function (r) { return r.field.right > r.field.left; });
    return {
      tabSizes: Array.prototype.map.call(document.querySelectorAll('.wo-pub-tabs button'), function (b) { return parseFloat(getComputedStyle(b).fontSize); }),
      placeholder: ctx.measureText(key.placeholder).width,
      room: room,
      foot: foot,
      rows: rows
    };
  });
}

[DESKTOP, PHONE].forEach(function (viewport) {
  test('at ' + viewport.width + ' px Publish Studio\'s tabs are readable, its key placeholder fits and its buttons have room', async function () {
    var s = await openApp(viewport);
    try {
      await clickById(s.page, 'publishModalBtn');
      await clickById(s.page, 'pubTabBlog');
      var g = await publishGeometry(s.page);
      g.tabSizes.forEach(function (px) { assert.ok(px >= 13, 'tab text ' + px + ' px'); });
      assert.ok(g.placeholder <= g.room, 'the placeholder fits: ' + g.placeholder + ' in ' + g.room);
      assert.equal(g.foot.length, 2);
      var sameLine = Math.abs(g.foot[0].top - g.foot[1].top) < 4;
      var gap = sameLine ? g.foot[1].left - g.foot[0].right : g.foot[1].top - g.foot[0].bottom;
      assert.ok(gap >= 8, 'a gap between the buttons: ' + gap);
      if (viewport === PHONE) {
        assert.ok(g.rows.length >= 5);
        g.rows.forEach(function (r) { assert.ok(r.label.bottom <= r.field.top + 1, r.id + ': the label is above its input'); });
      }
    } finally {
      await s.context.close();
    }
  });
});

// DR5: on a phone and an iPad upright, by touch, Send is on the first screen when Publish Studio
// opens, with what is still open one line above it; Review unfolds the list and Show me still works.
[{ name: 'a phone', viewport: PHONE, isMobile: true }, { name: 'an iPad upright', viewport: { width: 820, height: 1180 }, isMobile: false }]
  .forEach(function (device) {
    ['light', 'jason-midnight'].forEach(function (theme) {
      test('on ' + device.name + ' in ' + theme + ', Publish Studio opens with Send in view and the open items one line above it', async function () {
        var context = await app.browser.newContext({ viewport: device.viewport, hasTouch: true, isMobile: device.isMobile });
        var page = await context.newPage();
        var errors = [];
        page.on('pageerror', function (err) { errors.push(err.message); });
        await page.addInitScript(function (t) {
          if (!localStorage.getItem('writeon_settings_v1')) localStorage.setItem('writeon_settings_v1', JSON.stringify({ theme: t }));
        }, theme);
        try {
          await page.goto(app.baseUrl);
          await page.waitForSelector('.wo-editable');
          await waitForBoot(page);
          await addParagraph(page, 'We could of gone on the day. The date is TK.');
          await page.evaluate(function () { window.WriteOnApp.openPublishModal('blog'); });
          await page.tap('#pubTabBlog');
          var g = await page.evaluate(function () {
            function box(id) { var r = document.getElementById(id).getBoundingClientRect(); return { top: r.top, bottom: r.bottom, left: r.left, right: r.right }; }
            var send = box('sendBlogBtn');
            var hit = document.elementFromPoint((send.left + send.right) / 2, (send.top + send.bottom) / 2);
            return { send: send, line: box('publishPreflightSummary'), review: box('publishPreflightReviewBtn'), sendOnTop: hit && hit.id === 'sendBlogBtn', h: innerHeight, w: innerWidth };
          });
          assert.ok(g.send.top >= 0 && g.send.bottom <= g.h && g.send.left >= 0 && g.send.right <= g.w, 'Send is in view: ' + JSON.stringify(g.send));
          assert.ok(g.sendOnTop, 'nothing covers Send');
          assert.ok(g.line.bottom <= g.send.top && g.line.top >= 0, 'the line is above Send, in view');
          assert.ok(g.review.bottom <= g.send.top, 'Review is above Send');
          assert.equal(await visible(page, 'publishPreflightMore'), false);

          await page.tap('#publishPreflightReviewBtn');
          assert.equal(await visible(page, 'publishPreflightMore'), true, 'Review unfolds the list');
          var after = await page.evaluate(function () {
            var r = document.getElementById('sendBlogBtn').getBoundingClientRect();
            return { top: r.top, bottom: r.bottom, h: innerHeight };
          });
          assert.ok(after.top >= 0 && after.bottom <= after.h, 'Send stays in view with the list open');
          await page.locator('#publishPreflightList button', { hasText: 'Show me' }).first().tap();
          assert.equal(await visible(page, 'publishModal'), false, 'Show me closes Publish Studio and goes to the paragraph');

          await page.evaluate(function () { window.WriteOnApp.openPublishModal('blog'); });
          await page.tap('#pubTabLinkedin');
          var li = await page.evaluate(function () {
            var send = document.getElementById('liPublishDirectBtn').getBoundingClientRect();
            var line = document.getElementById('publishPreflightSummary').getBoundingClientRect();
            return { top: send.top, bottom: send.bottom, lineBottom: line.bottom, h: innerHeight };
          });
          assert.ok(li.top >= 0 && li.bottom <= li.h, 'LinkedIn\'s send is in view too');
          assert.ok(li.lineBottom <= li.top, 'with the line above it');
          assert.deepEqual(errors, []);
        } finally {
          await context.close();
        }
      });
    });
  });

// Slice 9: the Lab opens on its scores and the findings worth a look; the rest is folded below.
[DESKTOP, PHONE].forEach(function (viewport) {
  test('at ' + viewport.width + ' px the Lab shows its scores and first finding, painted, with the rest folded below', async function () {
    var s = await openApp(viewport);
    try {
      await addParagraph(s.page, 'The report was written by the committee, and we just really wanted it finished.');
      await s.page.evaluate(function () { window.WriteOnApp.toggleLabDrawer(true); });
      var g = await s.page.evaluate(function () {
        function painted(node) {
          var r = node.getBoundingClientRect();
          var hit = document.elementFromPoint(r.left + Math.min(10, r.width / 2), r.top + Math.min(10, r.height / 2));
          return Boolean(hit) && (hit === node || node.contains(hit));
        }
        var scores = document.querySelectorAll('#labScores .wo-lab-score');
        var card = document.querySelector('#labFindingsList .wo-finding-card');
        var remedy = card.querySelector('button');
        var fold = document.querySelector('#labDrawer details.wo-lab-fold');
        return {
          scores: Array.prototype.map.call(scores, painted),
          card: painted(card),
          remedy: remedy.getBoundingClientRect(),
          trimShown: document.querySelector('.js-trim-btn').checkVisibility(),
          foldBelow: fold.getBoundingClientRect().top >= card.getBoundingClientRect().bottom
        };
      });
      assert.deepEqual(g.scores, [true, true, true], 'the three scores are painted');
      assert.ok(g.card, 'the first finding is painted');
      assert.ok(g.remedy.right <= viewport.width && g.remedy.width > 0, 'its remedy is on screen');
      assert.equal(g.trimShown, false, 'Trim is folded away');
      assert.ok(g.foldBelow, 'the folds are below the findings');
      assert.deepEqual(s.errors, []);
    } finally {
      await s.context.close();
    }
  });
});

// Writing help item 11 (WH11): things to verify, folded in the Lab. Opened, each line is on screen
// with its Show me; a tick from the keyboard keeps focus and survives a reload.
[DESKTOP, PHONE].forEach(function (viewport) {
  test('at ' + viewport.width + ' px things to verify fit the Lab, and a tick from the keyboard keeps focus and is kept', async function () {
    var s = await openApp(viewport);
    var quote = '“' + new Array(25).join('a long quoted remark ') + 'ends here”';
    try {
      await addParagraph(s.page, 'On 12 December 2026 Margaret Thatcher-Hilditch wrote ' + quote + ' about £1,200,000.');
      await s.page.evaluate(function () { window.WriteOnApp.toggleLabDrawer(true); });
      await s.page.click('#labVerify > summary');
      var rowsFit = function () {
        return s.page.evaluate(function () {
          var drawer = document.getElementById('labDrawer');
          return {
            rows: Array.prototype.map.call(document.querySelectorAll('#labVerifyList .wo-verify-item'), function (r) {
              var box = r.getBoundingClientRect();
              var show = r.querySelector('button').getBoundingClientRect();
              return { right: box.right, showRight: show.right, showWidth: show.width };
            }),
            scrolls: drawer.scrollWidth > drawer.clientWidth + 1
          };
        });
      };
      var g = await rowsFit();
      assert.ok(g.rows.length >= 4, 'the date, the name, the quotation and the sum, beside the starter draft’s');
      g.rows.forEach(function (r) {
        assert.ok(r.right <= viewport.width && r.showRight <= viewport.width && r.showWidth > 0, 'on screen: ' + JSON.stringify(r));
      });
      assert.equal(g.scrolls, false, 'nothing wider than the Lab');
      var date = '#labVerifyList [data-verify-key="date:12 december 2026"] input';
      await s.page.focus(date);
      await s.page.keyboard.press('Space');
      var after = await s.page.evaluate(function (sel) {
        var box = document.querySelector(sel);
        return { checked: box.checked, focused: document.activeElement === box, summary: document.getElementById('labVerifySummary').textContent };
      }, date);
      assert.deepEqual(after, { checked: true, focused: true, summary: '1 of ' + g.rows.length + ' checked' });
      await s.page.waitForTimeout(400);
      await reload(s.page);
      var meta = await s.page.evaluate(function () { return window.WriteOnApp.getDoc().meta.backedClaims; });
      assert.deepEqual(meta, ['12 december 2026']);
      assert.deepEqual(s.errors, []);
    } finally {
      await s.context.close();
    }
  });
});

/* Slice 10: focus mode (docs/reviews/2026-12-11-ui-slices.md, mockup 8). */

[DESKTOP, PHONE].forEach(function (viewport) {
  test('at ' + viewport.width + ' px focus mode paints a hairline towards the target, a quiet line and a dock on screen; Esc leaves', async function () {
    var s = await openApp(viewport);
    try {
      await s.page.evaluate(function () {
        var doc = window.WriteOnApp.getDoc();
        var words = window.WriteOnApp.getStats().activeWords;
        doc.meta.targetWords = words * 4;
        window.WriteOnApp.switchDraft(doc.id);
      });
      await s.page.keyboard.press('Control+Shift+M');
      var layout = await s.page.evaluate(function () {
        function box(n) { var r = n.getBoundingClientRect(); return { left: r.left, right: r.right, top: r.top, bottom: r.bottom, width: r.width, height: r.height }; }
        var line = document.getElementById('minTargetLine');
        return {
          line: box(line),
          fill: box(document.getElementById('minTargetFill')),
          quiet: document.getElementById('minFocusLine').checkVisibility(),
          dock: Array.prototype.map.call(document.querySelectorAll('#minDock button'), function (b) {
            return Object.assign({ id: b.id, shown: b.checkVisibility() }, box(b));
          })
        };
      });
      assert.equal(Math.round(layout.line.top), 0, 'the hairline is at the very top');
      assert.ok(Math.abs(layout.line.width - viewport.width) <= 1, 'it runs across the window');
      assert.ok(Math.abs(layout.fill.width - layout.line.width / 4) <= 2, 'filled a quarter of the way: ' + JSON.stringify(layout));
      assert.equal(layout.quiet, true);
      assert.equal(layout.dock.length, 4);
      layout.dock.forEach(function (b) {
        assert.ok(b.shown && b.left >= 0 && b.right <= viewport.width && b.bottom <= viewport.height, b.id + ' on screen: ' + JSON.stringify(b));
        if (viewport === PHONE) assert.ok(b.width >= 44 && b.height >= 44, b.id + ' is a 44 px target: ' + JSON.stringify(b));
      });
      await s.page.keyboard.press('Escape');
      assert.equal(await s.page.evaluate(function () { return document.documentElement.getAttribute('data-chrome'); }), 'full');
      assert.deepEqual(s.errors, []);
    } finally {
      await s.context.close();
    }
  });
});

/* Slice 10b: the phone layout (docs/reviews/2026-12-11-ui-slices.md, mockup 7). */

var PHONE_BAR = ['draftsMenuBtn', 'mobileBarOverflowBtn', 'mobileBarLabBtn', 'mobileFormatBtn', 'mobileMoreBtn'];

/** A box for each id: where it is, whether it is shown and whether it is painted at its centre. */
function boxesOf(page, ids) {
  return page.evaluate(function (list) {
    return list.map(function (i) {
      var n = document.getElementById(i);
      var r = n.getBoundingClientRect();
      var hit = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
      return {
        id: i, left: r.left, right: r.right, top: r.top, bottom: r.bottom, width: r.width, height: r.height,
        shown: n.checkVisibility(), hit: Boolean(hit) && n.contains(hit),
        inTopbar: Boolean(n.closest('.wo-topbar')), inBar: Boolean(n.closest('#mobileBar')),
        vw: window.innerWidth, vh: window.innerHeight
      };
    });
  }, ids);
}

function onScreen(b) {
  return b.shown && b.left >= 0 && b.right <= b.vw && b.top >= 0 && b.bottom <= b.vh;
}

test('on a phone, the top bar shows the whole title of a short draft and the save status\'s nib, and Publish is in More', async function () {
  var s = await openApp(PHONE);
  try {
    await s.page.fill('#docTitleInput', 'A short essay on walking');
    await s.page.keyboard.press('Enter');
    var b = await boxesOf(s.page, ['docTitleInput', 'saveNib']);
    b.forEach(function (x) { assert.ok(onScreen(x) && x.inTopbar && x.hit, x.id + ' is on screen in the top bar: ' + JSON.stringify(x)); });
    assert.equal(await s.page.evaluate(function () {
      var t = document.getElementById('docTitleInput');
      return t.scrollWidth <= t.clientWidth;
    }), true, 'the whole title shows');
    assert.ok(b[1].width >= 44 && b[1].height >= 44, 'the nib is a 44 px target (U12): ' + JSON.stringify(b[1]));
    assert.equal(await s.page.getAttribute('#saveStatus', 'aria-live'), 'polite', 'the status still says what it means');
    assert.equal(await s.page.getAttribute('#saveNib', 'aria-labelledby'), 'saveStatus', 'and names the nib');
    assert.equal(await s.page.isVisible('#publishModalBtn'), false, 'Publish has left the top bar for More (slice phone-bar)');
    await s.page.click('#mobileMoreBtn');
    var publish = (await boxesOf(s.page, ['mobilePublishBtn']))[0];
    assert.ok(onScreen(publish) && publish.hit, 'in view in the sheet: ' + JSON.stringify(publish));
    assert.ok(publish.width >= 44 && publish.height >= 44, 'Publish is a 44 px target');
    await s.page.click('#mobilePublishBtn');
    assert.equal(await visible(s.page, 'publishModal'), true, 'Publish opens');
    assert.deepEqual(s.errors, []);
  } finally {
    await s.context.close();
  }
});

test('on a phone, the bottom bar holds Drafts, Overflow, Lab, Format and More as 44 px targets', async function () {
  var s = await openApp(PHONE);
  try {
    var boxes = await boxesOf(s.page, PHONE_BAR);
    boxes.forEach(function (b) {
      assert.ok(b.inBar && !b.inTopbar, b.id + ' is in the bottom bar');
      assert.ok(onScreen(b) && b.hit, b.id + ' is on screen and not covered: ' + JSON.stringify(b));
      assert.ok(b.width >= 44 && b.height >= 44, b.id + ' is at least 44 x 44: ' + JSON.stringify(b));
    });
    for (var i = 1; i < boxes.length; i += 1) assert.ok(boxes[i].left >= boxes[i - 1].right, 'in order: ' + boxes[i].id);
    assert.ok(boxes[0].bottom >= boxes[0].vh - 12, 'the bar sits at the foot of the screen');
    await addParagraph(s.page, 'The last paragraph of the draft');
    await s.page.evaluate(function () { var sc = document.querySelector('.wo-page-scroll'); sc.scrollTop = sc.scrollHeight; });
    assert.equal(await paintedAtCentre(s.page, 'pageFootReviewBtn'), true, 'the page foot clears the bar');
    var opens = [['mobileBarOverflowBtn', 'overflowDrawer'], ['mobileBarLabBtn', 'labDrawer']];
    for (var j = 0; j < opens.length; j += 1) {
      await s.page.keyboard.press('Escape');
      await s.page.click('#' + opens[j][0]);
      assert.equal(await visible(s.page, opens[j][1]), true, opens[j][0] + ' opens ' + opens[j][1]);
      assert.equal(await paintedAtCentre(s.page, 'mobileBarLabBtn'), true, 'the bar stays usable with a drawer open');
    }
    await s.page.click('#mobileBarLabBtn');
    assert.equal(await visible(s.page, 'labDrawer'), false, 'Lab again closes the Lab');
    await openDraftsFrom(s.page, 'draftsMenuBtn');
    assert.deepEqual(s.errors, []);
  } finally {
    await s.context.close();
  }
});

test('on a phone, the bottom bar is back in the toolbar when the window widens', async function () {
  var s = await openApp(PHONE);
  try {
    await s.page.setViewportSize({ width: 1280, height: 860 });
    await s.page.waitForFunction(function () { return Boolean(document.querySelector('.wo-topbar #draftsMenuBtn')); });
    var b = await boxesOf(s.page, ['draftsMenuBtn', 'mobileMoreBtn']);
    assert.ok(b[0].inTopbar && b[0].shown, 'Drafts is back in the toolbar');
    assert.ok(b[1].inTopbar && !b[1].shown, 'More is back in the toolbar, hidden on a desktop');
    assert.equal(await visible(s.page, 'mobileBar'), false, 'no bottom bar on a desktop');
    await s.page.setViewportSize(PHONE);
    await s.page.waitForFunction(function () { return Boolean(document.querySelector('#mobileBar #draftsMenuBtn')); });
    assert.equal((await boxesOf(s.page, ['draftsMenuBtn']))[0].inBar, true, 'and in the bar again on a phone');
  } finally {
    await s.context.close();
  }
});

var MORE_ITEMS = [
  ['mobileStatsBtn', function () { return !document.getElementById('statsPopover').classList.contains('wo-hidden'); }],
  ['mobileSourceBtn', function () { return window.WriteOnApp.getState().sourceMode === true; }],
  ['mobileSpineBtn', function () { return window.WriteOnApp.getState().spineView === true; }],
  ['mobileEarBtn', function () { return window.WriteOnApp.getState().earState.active === true; }],
  ['mobileTimelapseBtn', function () { return document.getElementById('timelapseBar').checkVisibility(); }],
  ['mobileMathBtn', function () { return !document.getElementById('mathPopover').classList.contains('wo-hidden'); }],
  ['mobileFileBtn', function () { return document.getElementById('fileMenu').checkVisibility(); }],
  ['mobileSettingsBtn', function () { return document.getElementById('settingsModal').checkVisibility(); }]
];

test('on a phone, More opens a sheet in five groups (Help since T1) above the bottom bar', async function () {
  var s = await openApp(PHONE);
  try {
    await s.page.click('#mobileMoreBtn');
    var sheet = await s.page.evaluate(function () {
      var n = document.getElementById('mobileActions');
      var r = n.getBoundingClientRect();
      var bar = document.getElementById('mobileBar').getBoundingClientRect();
      var groups = Array.prototype.filter.call(n.querySelectorAll('.wo-mobile-group-label'), function (g) {
        return g.checkVisibility();
      }).map(function (g) { return g.textContent.trim(); });
      var items = Array.prototype.filter.call(n.querySelectorAll('button'), function (b) {
        return b.checkVisibility();
      }).map(function (b) { return b.id || b.getAttribute('data-mode'); });
      return { left: r.left, right: r.right, top: r.top, bottom: r.bottom, barTop: bar.top, vw: window.innerWidth, groups: groups, items: items };
    });
    assert.deepEqual(sheet.groups, ['View', 'Read & review', 'Insert', 'File', 'Help'], 'the view modes\' switch first (slice 15f)');
    assert.ok(sheet.left >= 0 && sheet.right <= sheet.vw && sheet.top >= 0, 'the sheet fits the screen: ' + JSON.stringify(sheet));
    assert.ok(sheet.bottom <= sheet.barTop, 'the sheet sits above the bottom bar: ' + JSON.stringify(sheet));
    assert.deepEqual(sheet.items, ['write', 'edits', 'review', 'mobileBoardBtn', 'mobileStatsBtn', 'mobileSourceBtn', 'mobileSpineBtn', 'mobileEarBtn',
      'mobileTimelapseBtn', 'mobileFocusBtn', 'mobileImageBtn', 'mobileMathBtn', 'mobileDrawingBtn', 'mobileFileBtn', 'mobileSettingsBtn', 'mobilePublishBtn', 'mobileTourBtn', 'mobileTutorialBtn'],
    'Overflow and Lab are in the bar, not in More; Publish is in More (slice phone-bar)');
    assert.deepEqual(s.errors, []);
  } finally {
    await s.context.close();
  }
});

MORE_ITEMS.forEach(function (item) {
  test('on a phone, More > ' + item[0] + ' reaches its tool', async function () {
    var s = await openApp(PHONE);
    try {
      await s.page.click('#mobileMoreBtn');
      await s.page.click('#' + item[0]);
      assert.equal(await s.page.evaluate(item[1]), true, item[0] + ' reaches its tool');
      assert.equal(await visible(s.page, 'mobileActions'), false, 'More closes');
      assert.deepEqual(s.errors, []);
    } finally {
      await s.context.close();
    }
  });
});

test('on a phone, More > Insert Image asks for an image', async function () {
  var s = await openApp(PHONE);
  try {
    await s.page.click('#mobileMoreBtn');
    var chooser = s.page.waitForEvent('filechooser');
    await s.page.click('#mobileImageBtn');
    assert.ok(await chooser, 'the file chooser opens');
  } finally {
    await s.context.close();
  }
});

test('on a phone, the words and target open on screen from More', async function () {
  var s = await openApp(PHONE);
  try {
    await s.page.click('#mobileMoreBtn');
    await s.page.click('#mobileStatsBtn');
    var b = (await boxesOf(s.page, ['statsPopover']))[0];
    assert.ok(onScreen(b), 'the statistics fit the screen: ' + JSON.stringify(b));
    assert.deepEqual(s.errors, []);
  } finally {
    await s.context.close();
  }
});

// Slice U2 (issue #21): on a phone, by touch, a note is typed straight into Overflow, a card's
// text is edited by tapping it, and Use puts a card into the page where the caret was, with no
// drag; its actions are 44 px targets, and nothing is wider than the screen.
test('on a phone, by touch, Overflow takes a typed note, edits a card in place, and Use puts it into the page', async function () {
  var context = await app.browser.newContext({ viewport: PHONE, hasTouch: true, isMobile: true });
  var page = await context.newPage();
  var errors = [];
  page.on('pageerror', function (err) { errors.push(err.message); });
  try {
    await page.goto(app.baseUrl);
    await page.waitForSelector('.wo-editable');
    await waitForBoot(page);
    await addParagraph(page, 'The harbour wall was warm');
    await page.evaluate(function () {
      var doc = window.WriteOnApp.getDoc();
      doc.overflow = [];
      window.WriteOnApp.switchDraft(doc.id);
    });
    await page.locator('.wo-editable', { hasText: 'The harbour wall was warm' }).tap();
    await page.tap('#mobileBarOverflowBtn');
    assert.equal(await visible(page, 'overflowDrawer'), true);
    assert.match(await page.textContent('#overflowList .wo-empty-state'), /[Ww]rite a note/);

    await page.tap('#overflowInput');
    await page.keyboard.type('Gulls on the slipway');
    await page.keyboard.press('Enter');
    assert.equal(await page.inputValue('#overflowInput'), '', 'Enter adds the note and empties the field');
    assert.equal(await page.textContent('#overflowList .wo-card .wo-card-text'), 'Gulls on the slipway');

    await page.tap('#overflowList .wo-card .wo-card-text');
    assert.equal(await page.evaluate(function () {
      return document.activeElement.classList.contains('wo-card-editor');
    }), true, 'a tap on the text opens it for editing');
    await page.keyboard.type(' at noon');
    await page.keyboard.press('Enter');
    assert.equal(await page.textContent('#overflowList .wo-card .wo-card-text'), 'Gulls on the slipway at noon');

    var sizes = await page.evaluate(function () {
      var vw = document.documentElement.clientWidth;
      return Array.prototype.map.call(document.querySelectorAll('#overflowList .wo-card-actions .wo-btn'), function (b) {
        var r = b.getBoundingClientRect();
        // Since U11c the 44 px is an invisible hit area (::after), not the drawn size (the owner, 13 December).
        var hit = parseFloat(getComputedStyle(b, '::after').height);
        return { label: b.textContent, width: r.width, height: Math.max(r.height, hit), right: r.right, vw: vw };
      });
    });
    assert.deepEqual(sizes.map(function (x) { return x.label; }), ['Use', 'Edit', 'Copy', 'Delete']);
    sizes.forEach(function (x) {
      assert.ok(x.width >= 44 && x.height >= 44 && x.right <= x.vw, x.label + ' is a 44 px target on screen: ' + JSON.stringify(x));
    });

    await page.tap('#overflowList .wo-card-use');
    assert.equal(await visible(page, 'overflowDrawer'), false, 'Overflow closes so the card is seen landing');
    var texts = await page.evaluate(function () {
      return window.WriteOnApp.getDoc().blocks.map(function (b) { return b.variants[b.activeVariant]; });
    });
    var at = texts.indexOf('The harbour wall was warm');
    assert.equal(texts[at + 1], 'Gulls on the slipway at noon', 'the card lands after the paragraph with the caret');
    assert.equal(await page.evaluate(function () { return window.WriteOnApp.getDoc().overflow.length; }), 0);
    assert.deepEqual(errors, []);
  } finally {
    await context.close();
  }
});

// U2, from the orchestrating session's answer (13 December): the owner writes in Midnight blue on
// the phone, so "Write a note…" shows at the top of Overflow there too, painted and clear of the ×;
// "· notes" still brings up only the margin notes.
[{ name: 'a phone, by touch', opts: { viewport: PHONE, hasTouch: true, isMobile: true } },
  { name: 'a desktop', opts: { viewport: DESKTOP } }].forEach(function (where) {
  test('in Midnight blue on ' + where.name + ', Overflow shows "Write a note…" above the cards, and · notes still brings the margin notes', async function () {
    var context = await app.browser.newContext(where.opts);
    var page = await context.newPage();
    var errors = [];
    page.on('pageerror', function (err) { errors.push(err.message); });
    await page.addInitScript(function () {
      if (!localStorage.getItem('writeon_settings_v1')) localStorage.setItem('writeon_settings_v1', JSON.stringify({ theme: 'jason-midnight' }));
    });
    try {
      await page.goto(app.baseUrl);
      await page.waitForSelector('.wo-editable');
      await waitForBoot(page);
      await page.evaluate(function () {
        window.WriteOnApp.getDoc().overflow = [{ id: 'ov_mid', text: 'A card already here.', createdAt: 1 }];
        window.WriteOnApp.toggleOverflowDrawer(true);
      });
      var box = await page.evaluate(function () {
        var input = document.getElementById('overflowInput');
        var r = input.getBoundingClientRect();
        var card = document.querySelector('#overflowList .wo-card').getBoundingClientRect();
        var hit = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
        return {
          shown: input.checkVisibility(), top: r.top, bottom: r.bottom, left: r.left, right: r.right,
          vw: document.documentElement.clientWidth, cardTop: card.top, hit: hit === input,
          placeholder: input.getAttribute('placeholder'),
          notesShown: document.getElementById('overflowScratchpad').checkVisibility()
        };
      });
      assert.ok(box.shown && box.hit, 'the box is painted and not covered: ' + JSON.stringify(box));
      assert.equal(box.placeholder, 'Write a note…');
      assert.ok(box.bottom <= box.cardTop, 'it sits above the cards: ' + JSON.stringify(box));
      assert.ok(box.left >= 0 && box.right <= box.vw, 'within the screen');
      assert.equal(box.notesShown, false, 'the margin notes wait for · notes');

      await page.click('#overflowInput');
      await page.keyboard.type('Typed in Midnight blue');
      await page.keyboard.press('Enter');
      assert.equal(await page.textContent('#overflowList .wo-card .wo-card-text'), 'Typed in Midnight blue');

      await page.click('#overflowExtrasBtn');
      assert.equal(await page.evaluate(function () {
        return document.getElementById('overflowScratchpad').checkVisibility();
      }), true, '· notes brings the margin notes');
      assert.deepEqual(errors, []);
    } finally {
      await context.close();
    }
  });
});

test('on a phone, Format opens bold, italic, ghost and alternative for the word at the caret', async function () {
  var s = await openApp(PHONE);
  try {
    await addParagraph(s.page, 'Walking clears the head');
    var target = s.page.locator('.wo-editable', { hasText: 'Walking clears the head' });
    await target.click();
    await s.page.evaluate(function () {
      var ed = Array.prototype.filter.call(document.querySelectorAll('.wo-editable'), function (e) {
        return e.textContent.indexOf('Walking clears') !== -1;
      })[0];
      var walker = document.createTreeWalker(ed, NodeFilter.SHOW_TEXT);
      var node = walker.nextNode();
      var r = document.createRange();
      r.setStart(node, node.nodeValue.indexOf('clears') + 2);
      r.collapse(true);
      var sel = window.getSelection();
      sel.removeAllRanges();
      sel.addRange(r);
    });
    await s.page.click('#mobileFormatBtn');
    var b = await boxesOf(s.page, ['selectionToolbar', 'selBoldBtn', 'selItalicBtn', 'selQuoteBtn', 'selGhostBtn', 'selAltBtn']);
    b.forEach(function (x) { assert.ok(onScreen(x), x.id + ' is shown on screen: ' + JSON.stringify(x)); });
    await s.page.click('#selBoldBtn');
    assert.equal(await s.page.evaluate(function () {
      return JSON.stringify(window.WriteOnApp.getDoc().blocks).indexOf('**clears**') !== -1;
    }), true, 'the word at the caret is bold');
    assert.deepEqual(s.errors, []);
  } finally {
    await s.context.close();
  }
});

// Slice 12: Up and Down keep their column across paragraphs. Each block is its own editable, so
// these need real layout: where each line starts, and the caret's x.
var LONG = 'The quick brown fox jumps over the lazy dog and keeps running far into the distance. '.repeat(3).trim();

/** Open the app on a draft of these blocks ('---' is a rule); returns each editable's line starts. */
async function openLines(blocks) {
  var s = await openApp();
  await s.page.evaluate(function (texts) {
    var doc = window.WriteOnApp.getDoc();
    doc.blocks = texts.map(function (t) {
      return t === '---' ? window.WriteOnCore.createBlock('hr', ['']) : window.WriteOnCore.createBlock('p', [t]);
    });
    window.WriteOnApp.switchDraft(doc.id);
  }, blocks);
  s.lines = await s.page.evaluate(function () {
    return Array.prototype.map.call(document.querySelectorAll('.wo-editable'), function (ed) {
      var starts = [];
      var top = -Infinity;
      var n = 0;
      var walker = document.createTreeWalker(ed, NodeFilter.SHOW_TEXT);
      for (var t = walker.nextNode(); t; t = walker.nextNode()) {
        for (var i = 0; i < t.length; i++, n++) {
          var r = document.createRange();
          r.setStart(t, i);
          r.setEnd(t, i + 1);
          var rect = r.getClientRects()[0];
          if (rect && rect.top > top + 2) { starts.push(n); top = rect.top; }
        }
      }
      return starts;
    });
  });
  return s;
}

/** The character offset halfway along the last line of a paragraph of LONG. */
function midLastLine(starts) {
  var last = starts[starts.length - 1];
  return last + Math.floor((LONG.length - last) / 2);
}

/** Put the caret in editable `block` at character `offset`, by clicking there first. */
async function caretAt(page, block, offset) {
  await page.locator('.wo-editable').nth(block).click();
  await page.evaluate(function (a) {
    var ed = document.querySelectorAll('.wo-editable')[a.block];
    var walker = document.createTreeWalker(ed, NodeFilter.SHOW_TEXT);
    var left = a.offset;
    for (var t = walker.nextNode(); t; t = walker.nextNode()) {
      if (left <= t.length) {
        window.getSelection().collapse(t, left);
        return;
      }
      left -= t.length;
    }
  }, { block: block, offset: offset });
}

/** Which editable holds the selection's focus, the character offset there, and the caret's x. */
function caretInfo(page) {
  return page.evaluate(function () {
    var sel = window.getSelection();
    var eds = Array.prototype.slice.call(document.querySelectorAll('.wo-editable'));
    var ed = eds.filter(function (e) { return e.contains(sel.focusNode); })[0];
    var r = document.createRange();
    r.selectNodeContents(ed);
    r.setEnd(sel.focusNode, sel.focusOffset);
    var offset = r.toString().length;
    var walker = document.createTreeWalker(ed, NodeFilter.SHOW_TEXT);
    var left = offset;
    var x = null;
    for (var t = walker.nextNode(); t && x === null; t = walker.nextNode()) {
      if (left < t.length) {
        var c = document.createRange();
        c.setStart(t, left);
        c.setEnd(t, left + 1);
        x = c.getClientRects()[0].left;
      }
      left -= t.length;
    }
    return { block: eds.indexOf(ed), offset: offset, x: x, collapsed: sel.isCollapsed };
  });
}

test('Down from the start of a line lands at the start of each next line, into the next paragraph', async function () {
  var s = await openLines([LONG, LONG]);
  try {
    assert.ok(s.lines[0].length >= 3 && s.lines[1].length >= 2, 'both paragraphs wrap: ' + JSON.stringify(s.lines));
    var expected = s.lines[0].slice(1).map(function (o) { return [0, o]; }).concat([[1, 0], [1, s.lines[1][1]]]);
    await caretAt(s.page, 0, 0);
    for (var i = 0; i < expected.length; i++) {
      await s.page.keyboard.press('ArrowDown');
      var c = await caretInfo(s.page);
      assert.deepEqual([c.block, c.offset], expected[i], 'press ' + (i + 1));
    }
    assert.deepEqual(s.errors, []);
  } finally {
    await s.context.close();
  }
});

test('Up from the start of a line lands at the start of each line before, into the paragraph above', async function () {
  var s = await openLines([LONG, LONG]);
  try {
    var expected = [[1, 0]].concat(s.lines[0].slice().reverse().map(function (o) { return [0, o]; }));
    await caretAt(s.page, 1, s.lines[1][1]);
    for (var i = 0; i < expected.length; i++) {
      await s.page.keyboard.press('ArrowUp');
      var c = await caretInfo(s.page);
      assert.deepEqual([c.block, c.offset], expected[i], 'press ' + (i + 1));
    }
    assert.deepEqual(s.errors, []);
  } finally {
    await s.context.close();
  }
});

test('a caret mid-line keeps its x across a paragraph boundary and over a rule, down and back up', async function () {
  var s = await openLines([LONG, '---', LONG]);
  try {
    var last = midLastLine(s.lines[0]);
    await caretAt(s.page, 0, last);
    var start = await caretInfo(s.page);
    await s.page.keyboard.press('ArrowDown');
    var down = await caretInfo(s.page);
    assert.equal(down.block, 1, 'the rule is stepped over');
    assert.ok(down.offset < s.lines[1][1], 'on the next paragraph\'s first line');
    assert.ok(Math.abs(down.x - start.x) <= 6, 'x kept going down: ' + start.x + ' to ' + down.x);
    await s.page.keyboard.press('ArrowUp');
    var up = await caretInfo(s.page);
    assert.deepEqual([up.block, up.offset], [0, last], 'back where it was');
    assert.deepEqual(s.errors, []);
  } finally {
    await s.context.close();
  }
});

test('the goal column is kept over a short paragraph, and another key resets it', async function () {
  var s = await openLines([LONG, 'Short.', LONG]);
  try {
    await caretAt(s.page, 0, midLastLine(s.lines[0]));
    var start = await caretInfo(s.page);
    await s.page.keyboard.press('ArrowDown');
    assert.deepEqual((await caretInfo(s.page)).block, 1);
    await s.page.keyboard.press('ArrowDown');
    var kept = await caretInfo(s.page);
    assert.equal(kept.block, 2);
    assert.ok(Math.abs(kept.x - start.x) <= 6, 'goal column kept: ' + start.x + ' to ' + kept.x);
    await s.page.keyboard.press('ArrowUp');
    await s.page.keyboard.press('ArrowLeft');
    var moved = await s.page.evaluate(function () {
      var sel = window.getSelection();
      var c = document.createRange();
      c.setStart(sel.focusNode, sel.focusOffset - 1);
      c.setEnd(sel.focusNode, sel.focusOffset);
      return c.getClientRects()[0].right;
    });
    await s.page.keyboard.press('ArrowDown');
    var reset = await caretInfo(s.page);
    assert.equal(reset.block, 2);
    assert.ok(Math.abs(reset.x - moved) <= 6, 'goal column reset by ArrowLeft: ' + moved + ' to ' + reset.x);
    assert.deepEqual(s.errors, []);
  } finally {
    await s.context.close();
  }
});

test('Shift+Down extends to the start of the next line, and from the last line into the next paragraph', async function () {
  var s = await openLines([LONG, LONG]);
  try {
    await caretAt(s.page, 0, 0);
    await s.page.keyboard.press('Shift+ArrowDown');
    var c = await caretInfo(s.page);
    assert.deepEqual([c.block, c.offset, c.collapsed], [0, s.lines[0][1], false], 'extended one line, column kept');
    await caretAt(s.page, 0, s.lines[0][s.lines[0].length - 1]);
    await s.page.keyboard.press('Shift+ArrowDown');
    var mb = await s.page.evaluate(function () {
      var m = window.WriteOnApp.getState().multiBlockSelection;
      var ids = window.WriteOnApp.getDoc().blocks.map(function (b) { return b.id; });
      return m && [ids.indexOf(m.anchorBlockId), ids.indexOf(m.focusBlockId)];
    });
    assert.deepEqual(mb, [0, 1], 'one press from the last line selects into the next paragraph');
    assert.deepEqual(s.errors, []);
  } finally {
    await s.context.close();
  }
});

// Slice 16: the three view modes, each one's look in two themes. Write is the text only, Edits
// the author's own changes, Review everything; the top bar's switch shows the mode on.
['light', 'dark'].forEach(function (theme) {
  test('the view modes in ' + theme + ': Write the text only, Edits your changes, Review everything', async function () {
    var s = await openApp();
    try {
      await s.page.evaluate(function (t) {
        var App = window.WriteOnApp;
        var C = window.WriteOnCore;
        document.querySelector('#settingTheme input[value="' + t + '"]').click();
        var doc = App.getDoc();
        doc.blocks = [
          C.createBlock('p', ['The boats came {home || back} at dusk {~~and the gulls followed~~}.']),
          C.createBlock('p', ['It was very really quite late, and it was basically over.'])
        ];
        App.switchDraft(doc.id);
        App.toggleLabLens('filler', true);
      }, theme);
      await lookSettled(s.page);
      var look = function () {
        return s.page.evaluate(function () {
          var marked = function (n) {
            var cs = getComputedStyle(n);
            return cs.backgroundColor !== 'rgba(0, 0, 0, 0)' || cs.backgroundImage !== 'none' || cs.borderBottomStyle !== 'none' || cs.textDecorationLine !== 'none';
          };
          var alt = document.querySelector('.wo-alt');
          var ghost = document.querySelector('.wo-ghost');
          var lens = document.querySelector('.wo-lens-mark');
          var checkedBtn = document.querySelector('#viewModeSwitch [aria-checked="true"]');
          return {
            altMarked: marked(alt),
            ghostShown: getComputedStyle(ghost).display !== 'none',
            lensMarked: marked(lens),
            spelling: document.querySelector('.wo-editable').spellcheck,
            switchOn: checkedBtn.textContent.trim(),
            switchLit: getComputedStyle(checkedBtn).backgroundColor !== 'rgba(0, 0, 0, 0)'
          };
        });
      };
      var review = await look();
      assert.deepEqual(review, { altMarked: true, ghostShown: true, lensMarked: true, spelling: true, switchOn: 'Review', switchLit: true });
      await s.page.click('#viewModeSwitch [data-mode="edits"]');
      assert.deepEqual(await look(), { altMarked: true, ghostShown: true, lensMarked: false, spelling: true, switchOn: 'Edits', switchLit: true });
      await s.page.click('#viewModeSwitch [data-mode="write"]');
      assert.deepEqual(await look(), { altMarked: false, ghostShown: false, lensMarked: false, spelling: true, switchOn: 'Write', switchLit: true });
      await reload(s.page);
      assert.equal(await s.page.evaluate(function () { return document.documentElement.className.match(/wo-mode-\w+/)[0]; }), 'wo-mode-write', 'the mode is stored');
      assert.deepEqual(s.errors, []);
    } finally {
      await s.context.close();
    }
  });
});

// Slice 15g: from 320 px up exactly one view switch is on screen. From 1280 px it is the top bar's;
// below, More's row. Between 1100 and 1279 px (an iPad Air on its side, a small laptop window) the
// top bar has no room for the switch beside the title, so More shows there too, its sheet holding
// only the View row, opened under the button.
var VIEW_BAND = [1099, 1100, 1180, 1279, 1280];
var THEMES = ['light', 'dark', 'jason-midnight', 'gwilym-light', 'gwilym-dark', 'tock-light', 'tock-dark', 'fizzy-light', 'fizzy-dark'];

/** The view switches a person can see now: the top bar's and More's row. */
function shownSwitches(page) {
  return page.evaluate(function () {
    return ['viewModeSwitch', 'mobileViewModeSwitch'].filter(function (id) {
      var n = document.getElementById(id);
      return n.checkVisibility() && !n.closest('.wo-hidden');
    });
  });
}

VIEW_BAND.forEach(function (width) {
  test('at ' + width + ' px one view switch shows, sets the whole app\'s mode, and is reached in order', async function () {
    var s = await openApp({ width: width, height: 820 });
    try {
      var wide = width >= 1280;
      assert.equal(await visible(s.page, 'mobileMoreBtn'), !wide, wide ? 'no More from 1280 px' : 'More is in the top bar');
      assert.deepEqual(await shownSwitches(s.page), wide ? ['viewModeSwitch'] : [], 'closed, More shows no switch');
      var group = wide ? '#viewModeSwitch' : '#mobileViewModeSwitch';
      if (!wide) {
        await s.page.focus('#statsPillBtn');
        await s.page.keyboard.press('Tab');
        assert.equal(await s.page.evaluate(function () { return document.activeElement.id; }), 'mobileMoreBtn', 'More comes after the word count');
        await s.page.keyboard.press('Enter');
        assert.deepEqual(await shownSwitches(s.page), ['mobileViewModeSwitch'], 'open, More shows its row and only that');
      } else {
        await s.page.focus('#saveNib');
        await s.page.keyboard.press('Tab');
        assert.equal(await s.page.evaluate(function () { return document.activeElement.id; }), 'docTitleInput', 'the save status\'s nib comes before the title (U12: focus shows its popout)');
        await s.page.keyboard.press('Tab');
      }
      // The switch is one Tab stop, on the chosen view, and the arrows go Write, Edits, Review (ED-08, ADR 0062).
      var landed = await s.page.evaluate(function (sel) {
        var a = document.activeElement;
        return Boolean(a.closest(sel)) && a.getAttribute('role') === 'radio' && a.getAttribute('aria-checked') === 'true';
      }, group);
      assert.equal(landed, true, 'focus arrives on the chosen view');
      var order = [];
      var keys = ['Home', 'ArrowRight', 'ArrowRight'];
      for (var i = 0; i < 3; i += 1) {
        await s.page.keyboard.press(keys[i]);
        order.push(await s.page.evaluate(function () {
          var a = document.activeElement;
          return a.closest('[role="radiogroup"]') ? a.getAttribute('data-mode') : a.id;
        }));
      }
      assert.deepEqual(order, ['write', 'edits', 'review'], 'the arrows go Write, Edits, Review');
      await s.page.keyboard.press('Tab');
      assert.equal(await s.page.evaluate(function (sel) { return document.activeElement.closest(sel + ' [role="radio"]') === null; }, group), true, 'and Tab leaves the three views');
      var row = await s.page.evaluate(function (sel) {
        var W = window.innerWidth;
        var H = window.innerHeight;
        return Array.prototype.map.call(document.querySelectorAll(sel + ' [role="radio"]'), function (b) {
          var r = b.getBoundingClientRect();
          return r.width > 0 && r.left >= 0 && r.right <= W && r.top >= 0 && r.bottom <= H;
        });
      }, group);
      assert.deepEqual(row, [true, true, true], 'all three are on screen');
      await s.page.click(group + ' [data-mode="write"]');
      var after = await s.page.evaluate(function () {
        return {
          root: Array.prototype.filter.call(document.documentElement.classList, function (c) { return /^wo-mode-/.test(c); }),
          checked: Array.prototype.map.call(document.querySelectorAll('[role="radio"][aria-checked="true"]'), function (b) { return b.getAttribute('data-mode'); }),
          stored: JSON.parse(localStorage.getItem('writeon_settings_v1') || '{}').viewMode
        };
      });
      assert.deepEqual(after, { root: ['wo-mode-write'], checked: ['write', 'write'], stored: 'write' }, 'the whole app is in Write');
      assert.deepEqual(s.errors, []);
    } finally {
      await s.context.close();
    }
  });
});

test('between 1100 and 1279 px More\'s sheet holds only the View row, opened under the button', async function () {
  var s = await openApp({ width: 1180, height: 820 });
  try {
    await s.page.click('#mobileMoreBtn');
    var sheet = await s.page.evaluate(function () {
      var shown = Array.prototype.filter.call(document.querySelectorAll('#mobileActions button'), function (b) { return b.checkVisibility(); });
      var more = document.getElementById('mobileMoreBtn').getBoundingClientRect();
      var panel = document.getElementById('mobileActions').getBoundingClientRect();
      return {
        buttons: shown.map(function (b) { return b.getAttribute('data-mode') || b.id; }),
        under: panel.top >= more.bottom && panel.left <= more.left + 1 && panel.right >= more.right,
        bar: document.querySelector('.wo-topbar').getBoundingClientRect().bottom <= panel.top
      };
    });
    assert.deepEqual(sheet.buttons, ['write', 'edits', 'review', 'mobileBoardBtn'], 'only the View row, Board its fourth entry (ADR 0052): the rest is in the top bar');
    assert.ok(sheet.under, 'the sheet opens under More');
    assert.ok(sheet.bar, 'below the top bar');
    await s.page.click('#mobileViewModeSwitch [data-mode="edits"]');
    assert.equal(await visible(s.page, 'mobileActions'), true, 'the sheet stays open to try another mode');
    await s.page.click('.wo-page-sheet');
    assert.equal(await visible(s.page, 'mobileActions'), false, 'a click elsewhere closes it');
    assert.deepEqual(s.errors, []);
  } finally {
    await s.context.close();
  }
});

[1100, 1180, 1279].forEach(function (width) {
  test('at ' + width + ' px More fits the top bar in all five themes without crowding the title', async function () {
    for (var t = 0; t < THEMES.length; t += 1) {
      var context = await app.browser.newContext({ viewport: { width: width, height: 820 } });
      var page = await context.newPage();
      await page.addInitScript(function (theme) {
        localStorage.setItem('writeon_settings_v1', JSON.stringify({ theme: theme }));
      }, THEMES[t]);
      await page.goto(app.baseUrl);
      await page.waitForSelector('.wo-editable');
      var bar = await page.evaluate(function () {
        var top = document.querySelector('.wo-topbar');
        var items = Array.prototype.filter.call(document.querySelectorAll('.wo-topbar-left > *, .wo-topbar-right > *'), function (n) {
          return n.checkVisibility();
        }).map(function (n) { var r = n.getBoundingClientRect(); return { id: n.id || n.className, left: r.left, right: r.right }; });
        var overlaps = [];
        for (var i = 1; i < items.length; i += 1) {
          if (items[i].left < items[i - 1].right - 0.5) overlaps.push(items[i - 1].id + ' / ' + items[i].id);
        }
        return {
          fits: top.scrollWidth <= top.clientWidth,
          title: document.getElementById('docTitleInput').getBoundingClientRect().width,
          overlaps: overlaps,
          more: document.getElementById('mobileMoreBtn').checkVisibility()
        };
      });
      assert.ok(bar.more, THEMES[t] + ': More shows');
      assert.ok(bar.fits, THEMES[t] + ': the bar does not scroll');
      assert.deepEqual(bar.overlaps, [], THEMES[t] + ': nothing overlaps');
      assert.ok(bar.title >= 130, THEMES[t] + ': the title keeps room: ' + bar.title);
      await context.close();
    }
  });
});

// Writing help, item 14 (issue #22): Tufte side notes. On a wide screen a side note's and a margin
// note's words sit in the right margin, outside the page, beside their line, without a sideways
// scroll; on a phone they sit inline in the paragraph, inside the page. In all five themes the
// note text and its number read at 4.5:1 or better.
test('side and margin notes sit in the margin on a wide screen and inline on a phone, readable in all five themes', async function () {
  var themes = ['light', 'dark', 'jason-midnight', 'gwilym-light', 'gwilym-dark'];
  var screens = [{ name: 'wide', viewport: { width: 1440, height: 900 } }, { name: 'phone', viewport: PHONE }];
  for (var t = 0; t < themes.length; t += 1) {
    for (var v = 0; v < screens.length; v += 1) {
      var label = themes[t] + ', ' + screens[v].name;
      var context = await app.browser.newContext({ viewport: screens[v].viewport });
      var page = await context.newPage();
      var errors = [];
      page.on('pageerror', function (err) { errors.push(err.message); });
      await page.addInitScript(function (theme) {
        if (!localStorage.getItem('writeon_settings_v1')) localStorage.setItem('writeon_settings_v1', JSON.stringify({ theme: theme }));
      }, themes[t]);
      try {
        await page.goto(app.baseUrl);
        await page.waitForSelector('.wo-editable');
        await waitForBoot(page);
        await addParagraph(page, 'The margin held^[A side note that runs to a few words.] the notes[A margin note.]{.marginnote} and more words after them.');
        await page.waitForSelector('.wo-note-margin');
        var look = await page.evaluate(function () {
          function rgba(c) {
            var n = (c.match(/[\d.]+/g) || []).map(Number);
            return { rgb: n.slice(0, 3), a: n.length > 3 ? n[3] : 1 };
          }
          function lum(rgb) {
            return rgb.map(function (x) { x /= 255; return x <= 0.03928 ? x / 12.92 : Math.pow((x + 0.055) / 1.055, 2.4); })
              .reduce(function (sum, x, i) { return sum + x * [0.2126, 0.7152, 0.0722][i]; }, 0);
          }
          /** The colour behind a node: its own and its ancestors' backgrounds laid over each other. */
          function background(node) {
            var layers = [];
            for (var n = node; n; n = n.parentElement) {
              var c = rgba(getComputedStyle(n).backgroundColor);
              if (c.a > 0) layers.push(c);
              if (c.a >= 1) break;
            }
            var out = [255, 255, 255];
            layers.reverse().forEach(function (l) { out = out.map(function (x, i) { return l.rgb[i] * l.a + x * (1 - l.a); }); });
            return out;
          }
          function contrast(node) {
            var x = lum(rgba(getComputedStyle(node).color).rgb);
            var y = lum(background(node));
            return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
          }
          var sheet = document.querySelector('.wo-page-sheet').getBoundingClientRect();
          var scroller = document.querySelector('.wo-page-scroll');
          var above = null;
          var notes = Array.prototype.map.call(document.querySelectorAll('.wo-note'), function (note) {
            var body = note.querySelector('.wo-note-body').getBoundingClientRect();
            var ref = note.querySelector('.wo-note-ref').getBoundingClientRect();
            // Beside its line, or (two notes on one line) stacked straight under the one before.
            var stacked = Boolean(above) && body.top >= above.bottom && body.top - above.bottom < 16;
            above = body;
            return {
              inMargin: body.left >= sheet.right && body.right <= window.innerWidth,
              inPage: body.left >= sheet.left && body.right <= sheet.right,
              besideLine: Math.abs(body.top - ref.top) < 24 || stacked,
              floated: getComputedStyle(note.querySelector('.wo-note-body')).float,
              text: contrast(note.querySelector('.wo-note-body')),
              number: contrast(note.querySelector('.wo-note-ref'))
            };
          });
          return {
            notes: notes,
            pageFits: document.documentElement.scrollWidth <= window.innerWidth && scroller.scrollWidth <= scroller.clientWidth,
            number: getComputedStyle(document.querySelector('.wo-note-side .wo-note-ref'), '::after').content
          };
        });
        assert.equal(look.notes.length, 2, label);
        look.notes.forEach(function (n, i) {
          if (screens[v].name === 'wide') {
            assert.ok(n.inMargin, label + ': note ' + i + ' is in the right margin');
            assert.ok(n.besideLine, label + ': note ' + i + ' is beside its line');
          } else {
            assert.ok(n.inPage, label + ': note ' + i + ' is inline, inside the page');
            assert.equal(n.floated, 'none', label);
          }
          assert.ok(n.text >= 4.5, label + ': note ' + i + ' reads well: ' + n.text.toFixed(2));
          assert.ok(n.number >= 4.5, label + ': note ' + i + "'s mark reads well: " + n.number.toFixed(2));
        });
        assert.equal(look.number, 'counter(wo-sidenote)', label);
        assert.ok(look.pageFits, label + ': nothing scrolls sideways');
        assert.deepEqual(errors, [], label);
      } finally {
        await context.close();
      }
    }
  }
});

// L1 (issue #21, from #42's CM5 notes): Settings' small notes, statuses, subheads and keys used
// --wo-ink-muted, which falls short of 4.5:1 in Midnight blue. Every word Settings shows, in
// every section, is readable on its own background in all five themes. The marker samples are
// left out: they are aria-hidden and copy the page's own marks.
test('in all five themes, every text in every section of Settings has a contrast of at least 4.5:1', async function () {
  var themes = ['light', 'dark', 'jason-midnight', 'gwilym-light', 'gwilym-dark', 'tock-light', 'tock-dark', 'fizzy-light', 'fizzy-dark'];
  for (var t = 0; t < themes.length; t += 1) {
    var context = await app.browser.newContext({ viewport: { width: 1280, height: 900 } });
    var page = await context.newPage();
    var errors = [];
    page.on('pageerror', function (err) { errors.push(err.message); });
    await page.addInitScript(function (theme) {
      if (!localStorage.getItem('writeon_settings_v1')) localStorage.setItem('writeon_settings_v1', JSON.stringify({ theme: theme }));
    }, themes[t]);
    try {
      await page.goto(app.baseUrl);
      await page.waitForSelector('.wo-editable');
      await waitForBoot(page);
      await clickById(page, 'settingsBtn');
      var tabs = await page.$$eval('#settingsSections [role="tab"]:not(.wo-hidden)', function (ns) { return ns.map(function (n) { return n.id; }); });
      assert.ok(tabs.length >= 8, themes[t] + ': every section is visited, Goals & habits and Checks too (DR6)');
      var low = [];
      var measured = 0;
      for (var i = 0; i < tabs.length; i += 1) {
        await page.click('#' + tabs[i]);
        var seen = await page.evaluate(function () {
          function rgb(c) { return (c.match(/[\d.]+/g) || []).slice(0, 3).map(Number); }
          function lum(c) {
            return rgb(c).map(function (v) { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); })
              .reduce(function (sum, v, k) { return sum + v * [0.2126, 0.7152, 0.0722][k]; }, 0);
          }
          function contrast(a, b) { var x = lum(a), y = lum(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); }
          function background(node) {
            for (var n = node; n; n = n.parentElement) {
              var bg = getComputedStyle(n).backgroundColor;
              if (bg && bg !== 'transparent' && !/rgba\(.*,\s*0\)$/.test(bg)) return bg;
            }
            return 'rgb(255, 255, 255)';
          }
          var texts = Array.prototype.filter.call(document.querySelectorAll('#settingsModal *'), function (n) {
            var own = Array.prototype.some.call(n.childNodes, function (c) { return c.nodeType === 3 && c.nodeValue.trim(); });
            return own && n.checkVisibility() && !n.closest('[aria-hidden="true"]');
          });
          return {
            count: texts.length,
            low: texts.map(function (n) {
              return { text: n.textContent.trim().slice(0, 40), ratio: contrast(getComputedStyle(n).color, background(n)) };
            }).filter(function (c) { return c.ratio < 4.5; })
          };
        });
        measured += seen.count;
        low = low.concat(seen.low.map(function (c) { return tabs[i] + ': "' + c.text + '" ' + c.ratio.toFixed(2); }));
      }
      assert.ok(measured > 60, themes[t] + ': the notes were measured (' + measured + ')');
      assert.deepEqual(low, [], themes[t] + ': below 4.5:1');
      assert.deepEqual(errors, []);
    } finally {
      await context.close();
    }
  }
});

// Slice U1 (issue #21): a calmer top bar and writing on a phone.
// Slice U12: the dot went; the nib carries the status and looks the same while all is well.
test('on a phone, the save status\'s nib keeps its look while typing and the words come forward only when a save fails', async function () {
  var s = await openApp(PHONE);
  try {
    var looks = [];
    await s.page.click('.wo-block[data-type="p"] .wo-editable');
    await s.page.keyboard.press('End');
    for (var i = 0; i < 4; i += 1) {
      await s.page.keyboard.type('word ');
      looks.push(await s.page.$eval('#saveNib', function (n) {
        return n.className + ' ' + getComputedStyle(n).backgroundColor + ' ' + getComputedStyle(n.querySelector('.wo-brand-nib')).fill;
      }));
      await s.page.waitForTimeout(i % 2 ? 300 : 10);
    }
    assert.equal(new Set(looks).size, 1, 'saving and saved look the same: ' + looks.join(' | '));
    var calm = await s.page.$eval('#saveStatus', function (n) { return { w: n.getBoundingClientRect().width, h: n.getBoundingClientRect().height }; });
    assert.ok(calm.w <= 1 && calm.h <= 1, 'no dot and no words while all is well: ' + JSON.stringify(calm));

    await s.page.evaluate(function () {
      Storage.prototype.setItem = function () { throw new DOMException('full', 'QuotaExceededError'); };
      IDBObjectStore.prototype.put = function () { throw new DOMException('full', 'QuotaExceededError'); };
    });
    await s.page.keyboard.type('more');
    await s.page.waitForFunction(function () { return /Save failed/.test(document.getElementById('saveStatus').textContent); });
    var needs = await s.page.$eval('#saveStatus', function (n) {
      var r = n.getBoundingClientRect();
      return { w: r.width, h: r.height, right: r.right, size: getComputedStyle(n).fontSize, vw: innerWidth };
    });
    assert.ok(needs.w > 40 && needs.size !== '0px', 'a failed save shows words: ' + JSON.stringify(needs));
    assert.ok(needs.right <= needs.vw && needs.h >= 44, 'inside the screen, a 44 px target: ' + JSON.stringify(needs));
    assert.equal(await s.page.getAttribute('#saveNib', 'data-look'), 'needs', 'and the nib lights its tile');
  } finally {
    await s.context.close();
  }
});

test('"Write something…" shows only in the empty paragraph with the caret, in a new draft\'s first line too', async function () {
  var s = await openApp();
  try {
    await s.page.evaluate(function () { window.WriteOnApp.createNewDraft(); });
    function placeholders() {
      return s.page.$$eval('.wo-block[data-type="p"] .wo-editable', function (list) {
        return list.map(function (n) { return getComputedStyle(n, '::before').content; });
      });
    }
    assert.deepEqual(await placeholders(), ['none'], 'a new draft\'s caret starts in its title (stream #259, ED-04)');
    await s.page.keyboard.press('Enter');
    assert.deepEqual(await placeholders(), ['"Write something…"'], 'Enter moves to the first line, which shows it');
    await s.page.keyboard.press('Enter');
    await s.page.waitForFunction(function () { return document.querySelectorAll('.wo-block[data-type="p"]').length === 2; });
    assert.deepEqual(await placeholders(), ['none', '"Write something…"'], 'only the paragraph with the caret');
    await s.page.click('#toolsMenuBtn');
    assert.deepEqual(await placeholders(), ['none', '"Write something…"'], 'it stays while the caret is away in a menu');
    await s.page.keyboard.press('Escape');
    await s.page.click('.wo-block[data-type="p"] .wo-editable >> nth=0');
    assert.deepEqual(await placeholders(), ['"Write something…"', 'none']);
    assert.deepEqual(s.errors, []);
  } finally {
    await s.context.close();
  }
});

test('typing a long paragraph on a phone with the keyboard open keeps the caret in view, above the bottom bar', async function () {
  // A short viewport stands in for the keyboard (Android resizes the page: interactive-widget=resizes-content).
  var s = await openApp({ width: 390, height: 360 });
  try {
    await s.page.evaluate(function () { window.WriteOnApp.createNewDraft(); });
    await s.page.click('.wo-block[data-type="p"] .wo-editable');
    for (var i = 0; i < 14; i += 1) {
      await s.page.keyboard.type('A sentence that keeps the line going on the phone. ');
    }
    await s.page.waitForTimeout(100);
    var at = await s.page.evaluate(function () {
      var range = getSelection().getRangeAt(0).cloneRange();
      range.collapse(false);
      var rects = range.getClientRects();
      var caret = rects[rects.length - 1];
      return {
        caretTop: caret.top,
        caretBottom: caret.bottom,
        barTop: document.getElementById('mobileBar').getBoundingClientRect().top,
        topbar: document.querySelector('.wo-topbar').getBoundingClientRect().bottom,
        scrolled: document.getElementById('pageContainer').scrollTop
      };
    });
    assert.ok(at.scrolled > 0, 'the page scrolled: ' + JSON.stringify(at));
    assert.ok(at.caretBottom <= at.barTop - 20, 'the caret is above the bottom bar, with room to spare: ' + JSON.stringify(at));
    assert.ok(at.caretTop >= at.topbar, 'and below the top bar: ' + JSON.stringify(at));
    assert.deepEqual(s.errors, []);
  } finally {
    await s.context.close();
  }
});

[320, 390, 768].forEach(function (width) {
  test('at ' + width + ' px, Overflow\'s close button keeps clear of the empty state\'s text, in every theme', async function () {
    var s = await openApp({ width: width, height: 700 });
    try {
      await s.page.evaluate(function () { window.WriteOnApp.createNewDraft(); });
      var themes = ['light', 'dark', 'jason-midnight', 'gwilym-light', 'gwilym-dark'];
      for (var t = 0; t < themes.length; t += 1) {
        var r = await s.page.evaluate(function (theme) {
          document.documentElement.setAttribute('data-theme', theme);
          window.WriteOnApp.toggleOverflowDrawer(true);
          var x = document.getElementById('closeOverflowBtn').getBoundingClientRect();
          var empty = document.querySelector('#overflowList .wo-empty-state');
          var range = document.createRange();
          range.selectNodeContents(empty);
          var hits = Array.prototype.filter.call(range.getClientRects(), function (b) {
            return b.left < x.right && b.right > x.left && b.top < x.bottom && b.bottom > x.top;
          });
          return { hits: hits.length, x: [x.left, x.top, x.right, x.bottom] };
        }, themes[t]);
        assert.equal(r.hits, 0, themes[t] + ': the × overlaps no line of the text ' + JSON.stringify(r));
      }
    } finally {
      await s.context.close();
    }
  });
});

test('on a desktop the save status is the nib, its popout says where the draft is saved, and words show only for a problem', async function () {
  var s = await openApp(DESKTOP);
  try {
    await s.page.click('.wo-block[data-type="p"] .wo-editable');
    await s.page.keyboard.press('End');
    await s.page.keyboard.type(' More.');
    await s.page.waitForFunction(function () { return document.getElementById('saveStatus').textContent === 'Saved just now'; });
    var dot = await s.page.$eval('#saveStatus', function (n) {
      var r = n.getBoundingClientRect();
      return { w: r.width, h: r.height, tip: getComputedStyle(document.getElementById('saveStatusTip')).display };
    });
    assert.ok(dot.w <= 1 && dot.h <= 1, 'no dot and no words (U12): ' + JSON.stringify(dot));
    assert.equal(dot.tip, 'none', 'the popout waits for a hover');

    await s.page.hover('#saveNib');
    var tip = await s.page.$eval('#saveStatusTip', function (n) {
      var r = n.getBoundingClientRect();
      return { shown: getComputedStyle(n).display, lines: Array.prototype.map.call(n.querySelectorAll('div:not(.wo-save-tip-foot)'), function (d) { return d.textContent; }),
        left: r.left, right: r.right, top: r.top, vw: innerWidth, statusBottom: document.getElementById('saveNib').getBoundingClientRect().bottom };
    });
    assert.equal(tip.shown, 'block');
    assert.deepEqual(tip.lines, ['Saved just now']);
    assert.ok(tip.left >= 0 && tip.right <= tip.vw && tip.top > tip.statusBottom, 'under the nib, on screen: ' + JSON.stringify(tip));
    await s.page.mouse.move(0, 500);

    await s.page.evaluate(function () {
      Storage.prototype.setItem = function () { throw new DOMException('full', 'QuotaExceededError'); };
      IDBObjectStore.prototype.put = function () { throw new DOMException('full', 'QuotaExceededError'); };
    });
    // At the paragraph's first words: its middle may be a take's token, which takes no typing.
    await s.page.click('.wo-block[data-type="p"] .wo-editable', { position: { x: 6, y: 10 } });
    await s.page.keyboard.type('!');
    await s.page.waitForFunction(function () { return /Save failed/.test(document.getElementById('saveStatus').textContent); });
    var words = await s.page.$eval('#saveStatus', function (n) { return { w: n.getBoundingClientRect().width, size: getComputedStyle(n).fontSize }; });
    assert.ok(words.w > 60 && words.size === '11px', 'a problem shows in words: ' + JSON.stringify(words));
    assert.equal(await s.page.$eval('#saveStatus', function (n) { return n.scrollWidth <= n.clientWidth; }), true, 'all its words, not cut off');
    await s.page.focus('#saveStatus');
    assert.match(await s.page.textContent('#saveStatusTip'), /not persisted/, 'and its popout explains');
    assert.equal(await s.page.$eval('#saveStatusTip', function (n) { return getComputedStyle(n).display; }), 'block', 'shown while the words have focus');
  } finally {
    await s.context.close();
  }
});

// Slice U5 (the owner, 13 December 2026): a quote reads in the page's own ink, never as a ghosted
// passage; it has no side bar; it is indented from both sides (less on a phone); its large
// opening mark is in the accent colour, inside the column. Measured in every theme.
[['desktop', DESKTOP, 20], ['phone', PHONE, 8]].forEach(function (place) {
  test('on a ' + place[0] + ', a quote is in full ink, italic, indented both sides, with its faint pair of marks, in all five themes', async function () {
    for (var t = 0; t < THEMES.length; t += 1) {
      var context = await app.browser.newContext({ viewport: place[1] });
      var page = await context.newPage();
      var errors = [];
      page.on('pageerror', function (err) { errors.push(err.message); });
      await page.addInitScript(function (theme) {
        if (!localStorage.getItem('writeon_settings_v1')) localStorage.setItem('writeon_settings_v1', JSON.stringify({ theme: theme }));
      }, THEMES[t]);
      try {
        await page.goto(app.baseUrl);
        await page.waitForSelector('.wo-editable');
        await waitForBoot(page);
        var look = await page.evaluate(function () {
          var Core = window.WriteOnCore;
          var doc = window.WriteOnApp.getDoc();
          var ghost = Core.createBlock('p', ['A passage set aside, ghosted.']);
          ghost.ghosted = true;
          doc.blocks = [Core.createBlock('p', ['An ordinary paragraph of the draft, long enough to wrap.']),
            Core.createBlock('quote', ['A quotation, long enough to run onto a second line on a phone or a desk.']), ghost];
          window.WriteOnApp.switchDraft(doc.id);
          function rgb(c) { return (c.match(/[\d.]+/g) || []).slice(0, 3).map(Number); }
          function lum(c) {
            return rgb(c).map(function (v) { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); })
              .reduce(function (sum, v, i) { return sum + v * [0.2126, 0.7152, 0.0722][i]; }, 0);
          }
          function contrast(a, b) { var x = lum(a), y = lum(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); }
          function background(node) {
            for (var n = node; n; n = n.parentElement) {
              var bg = getComputedStyle(n).backgroundColor;
              if (bg && bg !== 'transparent' && !/rgba\(.*,\s*0\)$/.test(bg)) return bg;
            }
            return 'rgb(255, 255, 255)';
          }
          var eds = document.querySelectorAll('.wo-block .wo-editable');
          function ink(ed) { var cs = getComputedStyle(ed); return { color: cs.color, opacity: cs.opacity }; }
          var para = eds[0], quote = eds[1], ghosted = eds[2];
          var qs = getComputedStyle(quote);
          var mark = getComputedStyle(quote, '::before');
          var closing = getComputedStyle(quote, '::after');
          var pr = para.getBoundingClientRect();
          var qr = quote.getBoundingClientRect();
          return {
            para: ink(para), quote: ink(quote), ghosted: ink(ghosted),
            italic: qs.fontStyle,
            border: qs.borderLeftWidth + ' ' + qs.borderLeftStyle,
            indentLeft: parseFloat(qs.paddingLeft) + qr.left - pr.left,
            indentRight: parseFloat(qs.paddingRight) + pr.right - qr.right,
            mark: mark.content, markPosition: mark.position, markFloat: mark.cssFloat,
            closing: closing.content, closingPosition: closing.position, closingColor: closing.color,
            opacity: mark.opacity + ' ' + closing.opacity,
            textContrast: contrast(qs.color, background(quote)),
            accent: getComputedStyle(document.documentElement).getPropertyValue('--wo-accent').trim(),
            markColor: mark.color,
            copied: quote.textContent,
            fits: document.documentElement.scrollWidth <= window.innerWidth
          };
        });
        var name = THEMES[t] + ' on a ' + place[0];
        assert.deepEqual(look.quote, look.para, name + ': the quote is in the paragraphs\' ink: ' + JSON.stringify(look));
        assert.notDeepEqual(look.quote, look.ghosted, name + ': and not the ghosted ink');
        assert.equal(look.italic, 'italic', name);
        assert.equal(look.border, '0px none', name + ': no side bar');
        assert.ok(look.indentLeft >= place[2] && look.indentRight >= place[2], name + ': indented from both sides: ' + look.indentLeft + ', ' + look.indentRight);
        assert.ok(look.indentLeft <= 40 && look.indentRight <= 40, name + ': and not too far');
        // U22 (the owner, 16 December 2026) replaced U5's single readable mark with a faint pair:
        // decorative, skipped by screen readers, in the accent colour at 0.35, so no 3:1 for them.
        assert.match(look.mark, /^"“"/, name + ': the opening mark');
        assert.equal(look.markPosition, 'static', name + ': at the start of the first line, in the column');
        assert.equal(look.markFloat, 'none', name);
        assert.match(look.closing, /^"”"/, name + ': and the closing mark');
        assert.equal(look.closingPosition, 'static', name + ': after the last word, in the column');
        assert.equal(look.closingColor, look.markColor, name + ': in the same colour');
        // In Midnight blue the owner asked for them stronger, to read clearly on the navy (16 December 2026).
        var faint = THEMES[t] === 'jason-midnight' ? '0.6' : '0.35';
        assert.equal(look.opacity, faint + ' ' + faint, name + ': both faint');
        assert.equal(look.copied, 'A quotation, long enough to run onto a second line on a phone or a desk.', name + ': the mark is not in the text');
        assert.ok(look.textContrast >= 4.5, name + ': the text reads at 4.5:1: ' + look.textContrast.toFixed(2));
        assert.ok(look.fits, name + ': nothing is wider than the screen');
        assert.deepEqual(errors, []);
      } finally {
        await context.close();
      }
    }
  });
});

// Clear writing and marketing, CM5 (issue #42): Skim view, turned on in Settings, fits a phone and
// reads well in every theme, its questions included; its lines take the keyboard with a focus
// ring; and Settings' switch and note for it fit and read well too.
test('on a phone, Skim view and its Settings switch fit and read well in all five themes', async function () {
  var themes = ['light', 'dark', 'jason-midnight', 'gwilym-light', 'gwilym-dark'];
  for (var t = 0; t < themes.length; t += 1) {
    var context = await app.browser.newContext({ viewport: PHONE });
    var page = await context.newPage();
    var errors = [];
    page.on('pageerror', function (err) { errors.push(err.message); });
    await page.addInitScript(function (theme) {
      if (!localStorage.getItem('writeon_settings_v1')) localStorage.setItem('writeon_settings_v1', JSON.stringify({ theme: theme }));
    }, themes[t]);
    try {
      await page.goto(app.baseUrl);
      await page.waitForSelector('.wo-editable');
      await waitForBoot(page);
      await clickById(page, 'settingsBtn');
      await clickById(page, 'settingsTab-appearance'); // on a phone Settings opens on its list of sections (ED-12)
      await page.waitForSelector('#settingsModal:not(.wo-hidden) #settingSkimView');
      var measure = function (ids) {
        function rgb(c) { return (c.match(/[\d.]+/g) || []).slice(0, 3).map(Number); }
        function lum(c) {
          return rgb(c).map(function (v) { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); })
            .reduce(function (sum, v, i) { return sum + v * [0.2126, 0.7152, 0.0722][i]; }, 0);
        }
        function contrast(a, b) { var x = lum(a), y = lum(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); }
        function background(node) {
          for (var n = node; n; n = n.parentElement) {
            var bg = getComputedStyle(n).backgroundColor;
            if (bg && bg !== 'transparent' && !/rgba\(.*,\s*0\)$/.test(bg)) return bg;
          }
          return 'rgb(255, 255, 255)';
        }
        function fits(node) {
          var r = node.getBoundingClientRect();
          return r.width > 0 && r.left >= 0 && r.right <= window.innerWidth;
        }
        var nodes = ids.map(function (sel) { return document.querySelector(sel); });
        return {
          outside: nodes.filter(function (n) { return !fits(n); }).map(function (n) { return n.id || n.className; }),
          pageFits: document.documentElement.scrollWidth <= window.innerWidth,
          contrasts: nodes.map(function (n) { return { id: n.id || n.className, ratio: contrast(getComputedStyle(n).color, background(n)) }; })
        };
      };
      var settingsLook = await page.evaluate(measure, ['label[for="settingSkimView"]', '#settingSkimViewNote']);
      await page.click('label[for="settingSkimView"]');
      await page.keyboard.press('Escape'); // on a phone: back to the list of sections (OQ-20 B)
      await page.keyboard.press('Escape');
      await page.evaluate(function () {
        var App = window.WriteOnApp;
        var draft = window.WriteOnCore.parseWorkingMarkdown(
          'The Joneses bought their 1930s semi in 2015. Ten years on, it is warm for a fraction of the **bills**.\n\n' +
          '## The team\n\nOur directors met at university in 1998, and have built forty-two low-energy homes across the north of England since then. They like cycling.\n',
          { title: 'A Passivhaus retrofit in Leeds, ten years on' });
        draft.meta = { clearWriting: true, brief: { oneThing: 'A Passivhaus retrofit keeps the house warm for a fraction of the heating bills.' } };
        App.getState().docs.unshift(draft);
        App.switchDraft(draft.id);
        App.setViewMode('skim');
      });
      await page.waitForSelector('#skimView .wo-skim-ask');
      assert.equal(await page.isVisible('#editorContainer'), false, themes[t] + ': the page gives way to the skim');
      var skimLook = await page.evaluate(measure, [
        '#skimView .wo-skim-title', '#skimView .wo-skim-one', '#skimView .wo-skim-first .wo-skim-go',
        '#skimView .wo-skim-label', '#skimView .wo-skim-ask', '#skimView .wo-skim-heading .wo-skim-go'
      ]);
      [settingsLook, skimLook].forEach(function (look) {
        assert.deepEqual(look.outside, [], themes[t] + ': inside the screen');
        assert.ok(look.pageFits, themes[t] + ': nothing is wider than the screen');
        look.contrasts.forEach(function (c) {
          assert.ok(c.ratio >= 4.5, themes[t] + ': ' + c.id + ' is readable: ' + c.ratio.toFixed(2));
        });
      });
      await page.focus('#skimView .wo-skim-first .wo-skim-go');
      await page.keyboard.press('Tab');
      var ring = await page.evaluate(function () {
        var a = document.activeElement;
        return { inSkim: Boolean(a.closest('#skimView')), outline: getComputedStyle(a).outlineStyle };
      });
      assert.ok(ring.inSkim, themes[t] + ': Tab moves along the skim');
      assert.notEqual(ring.outline, 'none', themes[t] + ': with a focus ring');
      await page.keyboard.press('Enter');
      await page.waitForSelector('#editorContainer .wo-block.is-pulse');
      var from = 'review'; // the journeys' kit starts in Review in every theme (tests/helpers/sample-first.js)
      assert.equal(await page.evaluate(function () { return window.WriteOnApp.getViewMode(); }), from, themes[t] + ': back on the page, in the mode it came from');
      assert.deepEqual(errors, []);
    } finally {
      await context.close();
    }
  }
});

// The owner's decision (issue #42): at 1100 to 1279 px Skim is in the More sheet's View row, as
// the top bar is full there; from 1280 px it sits in the top bar's switch beside the others.
test('Skim is in the More sheet’s View row from 1100 to 1279 px and in the top bar from 1280 px', async function () {
  var opened = await openApp({ width: 1200, height: 800 });
  try {
    var page = opened.page;
    await page.evaluate(function () {
      var box = document.getElementById('settingSkimView');
      box.checked = true;
      box.dispatchEvent(new Event('change', { bubbles: true }));
    });
    assert.equal(await page.isVisible('#viewModeSwitch [data-mode="skim"]'), false, 'not in the full top bar');
    await clickById(page, 'mobileMoreBtn');
    await page.waitForSelector('#mobileViewModeSwitch [data-mode="skim"]', { state: 'visible' });
    await page.click('#mobileViewModeSwitch [data-mode="skim"]');
    assert.equal(await page.evaluate(function () { return window.WriteOnApp.getViewMode(); }), 'skim');
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.waitForSelector('#viewModeSwitch [data-mode="skim"][aria-checked="true"]', { state: 'visible' });
    assert.deepEqual(opened.errors, []);
  } finally {
    await opened.context.close();
  }
});

// Margin notes, by hand (issue #42, CM7): the ink in the margin beside a wide page, at the foot of
// a phone's, readable on each theme's paper, and a note reached by Tab opens its tidy card.
var HAND_DRAFT = [
  'We have built the best heating system in the north, and it is very quiet.',
  'Many families have moved in since. Learn more.'
];

async function openHandDraft(page, theme) {
  await page.evaluate(function (args) {
    var App = window.WriteOnApp;
    var draft = window.WriteOnCore.parseWorkingMarkdown(args.text.join('\n\n') + '\n', { title: 'Launch page' });
    draft.meta = { clearWriting: true };
    App.getState().docs.unshift(draft);
    App.switchDraft(draft.id);
    App.setViewMode('review');
    var select = document.getElementById('settingReviewNotes');
    select.value = 'hand';
    select.dispatchEvent(new Event('change', { bubbles: true }));
  }, { text: HAND_DRAFT, theme: theme });
  await page.waitForSelector('#handInk .wo-hand-note');
}

test('beside a wide page, the notes stack down the margin, clear of the text and of each other, with an arrow each', async function () {
  var opened = await openApp({ width: 1600, height: 900 });
  try {
    var page = opened.page;
    await openHandDraft(page, 'light');
    var look = await page.evaluate(function () {
      var text = document.getElementById('editorContainer').getBoundingClientRect();
      var notes = Array.prototype.map.call(document.querySelectorAll('#handInk .wo-hand-note'), function (n) { return n.getBoundingClientRect(); });
      var overlaps = notes.some(function (a, i) {
        return notes.some(function (b, j) { return i < j && a.bottom > b.top && b.bottom > a.top; });
      });
      return {
        inMargin: document.getElementById('handInk').classList.contains('is-margin'),
        clearOfText: notes.every(function (r) { return r.left > text.right; }),
        onScreen: notes.every(function (r) { return r.right <= window.innerWidth; }),
        overlaps: overlaps,
        arrows: document.querySelectorAll('#handInk .wo-hand-arrow').length,
        marks: document.querySelectorAll('#handInk .wo-hand-mark').length,
        count: notes.length,
        pageFits: document.documentElement.scrollWidth <= window.innerWidth
      };
    });
    assert.ok(look.inMargin, 'in the margin');
    assert.ok(look.clearOfText, 'clear of the text');
    assert.ok(look.onScreen, 'on the screen');
    assert.equal(look.overlaps, false, 'none over another');
    assert.equal(look.arrows, look.count, 'an arrow a note');
    assert.ok(look.marks >= look.count, 'a mark a note');
    assert.ok(look.pageFits);
    await page.keyboard.press('Escape');
    assert.equal(await page.locator('#handInk .wo-hand-note').count(), 0, 'Esc hides the ink');
    await page.click('#handInk .wo-hand-show');
    await page.waitForSelector('#handInk .wo-hand-note');
    assert.deepEqual(opened.errors, []);
  } finally {
    await opened.context.close();
  }
});

test('on a phone, the notes sit at the page’s foot, readable in all five themes, and Tab and Enter open a tidy card', async function () {
  var themes = ['light', 'dark', 'jason-midnight', 'gwilym-light', 'gwilym-dark'];
  var pens = ['red', 'blue', 'pencil'];
  for (var t = 0; t < themes.length; t += 1) {
    var context = await app.browser.newContext({ viewport: PHONE });
    var page = await context.newPage();
    var errors = [];
    page.on('pageerror', function (err) { errors.push(err.message); });
    await page.addInitScript(function (theme) {
      if (!localStorage.getItem('writeon_settings_v1')) localStorage.setItem('writeon_settings_v1', JSON.stringify({ theme: theme }));
    }, themes[t]);
    try {
      await page.goto(app.baseUrl);
      await page.waitForSelector('.wo-editable');
      await waitForBoot(page);
      await openHandDraft(page, themes[t]);
      for (var p = 0; p < pens.length; p += 1) {
        var look = await page.evaluate(function (pen) {
          var select = document.getElementById('settingReviewPen');
          select.value = pen;
          select.dispatchEvent(new Event('change', { bubbles: true }));
          function rgb(c) { return (c.match(/[\d.]+/g) || []).slice(0, 3).map(Number); }
          function lum(c) {
            return rgb(c).map(function (v) { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); })
              .reduce(function (sum, v, i) { return sum + v * [0.2126, 0.7152, 0.0722][i]; }, 0);
          }
          function contrast(a, b) { var x = lum(a), y = lum(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); }
          function background(node) {
            for (var n = node; n; n = n.parentElement) {
              var bg = getComputedStyle(n).backgroundColor;
              if (bg && bg !== 'transparent' && !/rgba\(.*,\s*0\)$/.test(bg)) return bg;
            }
            return 'rgb(255, 255, 255)';
          }
          var nodes = ['#handInk .wo-hand-q', '#handInk .wo-hand-tag', '#handInk .wo-hand-tally span'].map(function (s) { return document.querySelector(s); });
          return {
            inMargin: document.getElementById('handInk').classList.contains('is-margin'),
            outside: nodes.filter(function (n) { var r = n.getBoundingClientRect(); return !(r.width > 0 && r.left >= 0 && r.right <= window.innerWidth); }).length,
            pageFits: document.documentElement.scrollWidth <= window.innerWidth,
            numbers: document.querySelectorAll('#handInk .wo-hand-num').length,
            contrasts: nodes.map(function (n) { return { id: n.className, ratio: contrast(getComputedStyle(n).color, background(n)) }; })
          };
        }, pens[p]);
        var where = themes[t] + ', ' + pens[p];
        assert.equal(look.inMargin, false, where + ': at the foot');
        assert.equal(look.outside, 0, where + ': inside the screen');
        assert.ok(look.pageFits, where + ': nothing wider than the screen');
        assert.ok(look.numbers > 0, where + ': a number by each mark');
        look.contrasts.forEach(function (c) {
          assert.ok(c.ratio >= 4.5, where + ': ' + c.id + ' is readable: ' + c.ratio.toFixed(2));
        });
      }
      await page.focus('#handInk .wo-hand-note');
      await page.keyboard.press('Tab');
      var ring = await page.evaluate(function () {
        var a = document.activeElement;
        return { isNote: a.classList.contains('wo-hand-note'), outline: getComputedStyle(a).outlineStyle };
      });
      assert.ok(ring.isNote, themes[t] + ': Tab moves along the notes');
      assert.notEqual(ring.outline, 'none', themes[t] + ': with a focus ring');
      await page.keyboard.press('Enter');
      await page.waitForSelector('#handInk .wo-hand-card .wo-finding-card');
      assert.deepEqual(errors, []);
    } finally {
      await context.close();
    }
  }
});

// Margin notes, by hand, the owner's fixes (issue #42, CM7b, 15 December 2026): on a draft with a
// bulleted list, a paragraph with takes (3/4) and more than ten notes, no paragraph's bracket
// touches a bullet, the handle or the takes counter (4A), and each number's figures, as inked,
// sit inside their oval with 3 px clear (5A).
var HAND_FIX_DRAFT = [
  'We have built the best heating system in the north, and it is very quiet.',
  '- Many families have moved in since, and the whole development, which was designed and built over a number of years by a highly experienced team working closely with the council, the housing association and the residents themselves, is now significantly warmer than it was before.',
  '- It is guaranteed to cut bills.',
  ':::alt [3]\nOur team is excellent.\n---\nOur team is the best.\n---\nOur team is excellent and many of our clients say so, and we are the only zero carbon firm around here that has worked for so many years with the council and the housing association on homes with significantly lower bills.\n---\nOur team is great.\n:::',
  'Many homes are eco and sustainable, with no heating bills. Learn more.'
];

test('by hand, no bracket touches a bullet, handle or takes counter, and each number sits in its oval with 3 px clear', async function () {
  var opened = await openApp({ width: 1600, height: 1000 });
  try {
    var page = opened.page;
    await page.evaluate(function (text) {
      var App = window.WriteOnApp;
      var draft = window.WriteOnCore.parseWorkingMarkdown(text.join('\n\n') + '\n', { title: 'Launch page' });
      draft.meta = { clearWriting: true };
      App.getState().docs.unshift(draft);
      App.switchDraft(draft.id);
      App.setViewMode('review');
      var select = document.getElementById('settingReviewNotes');
      select.value = 'hand';
      select.dispatchEvent(new Event('change', { bubbles: true }));
    }, HAND_FIX_DRAFT);
    await page.waitForSelector('#handInk .wo-hand-note');
    await page.evaluate(function () { return document.fonts.ready; });
    await page.evaluate(function () { window.dispatchEvent(new Event('resize')); });
    await page.waitForTimeout(100);
    var look = await page.evaluate(function () {
      function box(r) { return { left: r.left, right: r.right, top: r.top, bottom: r.bottom }; }
      var blocks = Array.prototype.map.call(document.querySelectorAll('#editorContainer .wo-block'), function (b) {
        return {
          text: box(b.querySelector('.wo-editable').getBoundingClientRect()),
          parts: Array.prototype.map.call(b.querySelectorAll('.wo-block-gutter > *, .wo-list-marker'), function (p) {
            return { name: p.className + ' ' + p.textContent, rect: box(p.getBoundingClientRect()) };
          }).filter(function (p) { return p.rect.right > p.rect.left; })
        };
      });
      var rules = Array.prototype.map.call(document.querySelectorAll('#handInk .wo-hand-mark'), function (m) {
        return box(m.getBoundingClientRect());
      }).filter(function (r) { return r.right - r.left < 12 && r.bottom - r.top > 12; });
      // Each number in its own frame: the notes unrotated, the figures' ink from the font's own metrics.
      Array.prototype.forEach.call(document.querySelectorAll('#handInk .wo-hand-note'), function (n) { n.style.transform = 'none'; });
      var ctx = document.createElement('canvas').getContext('2d');
      var numbers = Array.prototype.map.call(document.querySelectorAll('#handInk .wo-hand-n'), function (n) {
        var figures = n.querySelector('.wo-hand-figures');
        var cs = getComputedStyle(figures);
        ctx.font = cs.fontSize + ' ' + cs.fontFamily;
        var m = ctx.measureText(figures.textContent);
        var probe = document.createElement('span');
        probe.style.cssText = 'display:inline-block;width:0;height:0';
        figures.appendChild(probe);
        var baseline = probe.getBoundingClientRect().bottom;
        figures.removeChild(probe);
        var start = figures.getBoundingClientRect().left;
        var ink = { left: start - m.actualBoundingBoxLeft, right: start + m.actualBoundingBoxRight, top: baseline - m.actualBoundingBoxAscent, bottom: baseline + m.actualBoundingBoxDescent };
        var path = n.querySelector('.wo-hand-oval');
        var ctm = path.getScreenCTM();
        var length = path.getTotalLength();
        var pts = [];
        for (var i = 0; i < 120; i += 1) {
          var p = new DOMPoint(path.getPointAtLength(length * i / 120).x, path.getPointAtLength(length * i / 120).y).matrixTransform(ctm);
          pts.push(p);
        }
        var clear = Math.min.apply(null, pts.map(function (p) {
          return Math.hypot(Math.max(ink.left - p.x, 0, p.x - ink.right), Math.max(ink.top - p.y, 0, p.y - ink.bottom));
        }));
        var cx = (ink.left + ink.right) / 2;
        var cy = (ink.top + ink.bottom) / 2;
        var crossings = pts.filter(function (p, i) {
          var q = pts[(i + 1) % pts.length];
          return (p.y > cy) !== (q.y > cy) && cx < p.x + (cy - p.y) * (q.x - p.x) / (q.y - p.y);
        }).length;
        return { n: figures.textContent, clear: clear, inside: crossings % 2 === 1, font: cs.fontFamily };
      });
      return { blocks: blocks, rules: rules, numbers: numbers };
    });
    assert.ok(look.numbers.length >= 11, 'eleven notes or more: ' + look.numbers.length);
    assert.match(look.numbers[0].font, /Caveat/);
    look.numbers.forEach(function (n) {
      assert.ok(n.inside, 'number ' + n.n + ' is inside its oval');
      assert.ok(n.clear >= 3, 'number ' + n.n + ' clears its oval by 3 px: ' + n.clear.toFixed(2));
    });
    var bulleted = look.blocks.filter(function (b) { return b.parts.some(function (p) { return /wo-list-marker/.test(p.name); }); });
    var takes = look.blocks.filter(function (b) { return b.parts.some(function (p) { return /3\/4/.test(p.name); }); });
    assert.equal(bulleted.length, 2, 'two bullets');
    assert.equal(takes.length, 1, 'a paragraph at its third take of four');
    function ruled(b) {
      return look.rules.filter(function (r) { return r.bottom > b.text.top && r.top < b.text.bottom; });
    }
    assert.ok(ruled(bulleted[0]).length >= 1, 'the long list item is bracketed');
    assert.ok(ruled(takes[0]).length >= 1, 'the long take is bracketed');
    look.blocks.forEach(function (b, i) {
      ruled(b).forEach(function (r) {
        b.parts.forEach(function (p) {
          assert.ok(r.right <= p.rect.left - 6, 'block ' + i + ': the bracket (right ' + r.right.toFixed(1) + ') is clear of ' + p.name + ' (left ' + p.rect.left.toFixed(1) + ')');
        });
        assert.ok(r.right < b.text.left, 'block ' + i + ': left of the text');
      });
    });
    assert.deepEqual(opened.errors, []);
  } finally {
    await opened.context.close();
  }
});

/* Idea tools (issue #42, CM9): the dialog fits a phone, its small text reads in all five themes,
   focus goes in to its heading and back to Ideas… on Esc. */
test('on a phone, the idea tools fit the screen, read in all five themes, and Esc hands focus back to Ideas…', async function () {
  var themes = ['light', 'dark', 'jason-midnight', 'gwilym-light', 'gwilym-dark'];
  for (var t = 0; t < themes.length; t += 1) {
    var context = await app.browser.newContext({ viewport: PHONE });
    var page = await context.newPage();
    var errors = [];
    page.on('pageerror', function (err) { errors.push(err.message); });
    await page.addInitScript(function (theme) {
      if (!localStorage.getItem('writeon_settings_v1')) localStorage.setItem('writeon_settings_v1', JSON.stringify({ theme: theme }));
    }, themes[t]);
    try {
      await page.goto(app.baseUrl);
      await page.waitForSelector('.wo-editable');
      await waitForBoot(page);
      await page.evaluate(function () {
        var App = window.WriteOnApp;
        var draft = window.WriteOnCore.parseWorkingMarkdown('# A warm terrace\n\nThe terrace was cold and damp.\n', { title: 'Terrace' });
        draft.meta = { clearWriting: true };
        App.getState().docs.unshift(draft);
        App.switchDraft(draft.id);
        App.toggleLabDrawer(true);
      });
      await page.click('#labIdeasBtn');
      await page.waitForSelector('#ideasModal:not(.wo-hidden)');
      var where = themes[t];
      assert.equal(await page.evaluate(function () { return document.activeElement.id; }), 'ideasHeading', where + ': focus on the heading');
      var looks = [];
      var panels = [['cards', ['#ideasCardText', '#ideasCardLine', '#ideasTabCards']],
        ['scaffolds', ['.wo-ideas-framework li', '.wo-ideas-framework h3']],
        ['headlines', ['#ideasTakesBody td', '#ideasWorkshopNote', '.wo-ideas-takes th']],
        ['ladder', ['.wo-ideas-rung-count', '.wo-ideas-small', '.wo-ideas-rung label']]];
      for (var p = 0; p < panels.length; p += 1) {
        await page.click('[data-ideas-tab="' + panels[p][0] + '"]');
        looks.push(await page.evaluate(function (selectors) {
          function rgb(c) { return (c.match(/[\d.]+/g) || []).slice(0, 3).map(Number); }
          function lum(c) {
            return rgb(c).map(function (v) { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); })
              .reduce(function (sum, v, i) { return sum + v * [0.2126, 0.7152, 0.0722][i]; }, 0);
          }
          function contrast(a, b) { var x = lum(a), y = lum(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); }
          function background(node) {
            for (var n = node; n; n = n.parentElement) {
              var bg = getComputedStyle(n).backgroundColor;
              if (bg && bg !== 'transparent' && !/^rgba\(/.test(bg)) return bg; // a wash is see-through: read what is under it
            }
            return 'rgb(255, 255, 255)';
          }
          var modal = document.querySelector('#ideasModal .wo-modal').getBoundingClientRect();
          return {
            fits: modal.left >= 0 && modal.right <= window.innerWidth && document.documentElement.scrollWidth <= window.innerWidth,
            contrasts: selectors.map(function (s) {
              var n = document.querySelector(s);
              return { id: s, ratio: n ? contrast(getComputedStyle(n).color, background(n)) : 0 };
            })
          };
        }, panels[p][1]));
      }
      looks.forEach(function (look, i) {
        assert.ok(look.fits, where + ', ' + panels[i][0] + ': inside the screen');
        look.contrasts.forEach(function (c) {
          assert.ok(c.ratio >= 4.5, where + ': ' + c.id + ' is readable: ' + c.ratio.toFixed(2));
        });
      });
      await page.keyboard.press('Escape');
      await page.waitForSelector('#ideasModal.wo-hidden', { state: 'attached' });
      assert.equal(await page.evaluate(function () { return document.activeElement.id; }), 'labIdeasBtn', where + ': focus back on Ideas…');
      assert.deepEqual(errors, []);
    } finally {
      await context.close();
    }
  }
});

// Clear writing and marketing, CM10 (issue #42): the proof shelf, customer words and swipe file are
// three tabs of the idea tools, kept as settings. On a phone each fits the screen and reads well in
// every theme, entries typed into them are kept across a reload, and a claim's card offers the
// proof kept.
test('on a phone, the proof shelf, customer words and swipe file fit, read in all five themes, and are kept across a reload', async function () {
  var themes = ['light', 'dark', 'jason-midnight', 'gwilym-light', 'gwilym-dark'];
  for (var t = 0; t < themes.length; t += 1) {
    var context = await app.browser.newContext({ viewport: PHONE });
    var page = await context.newPage();
    var errors = [];
    page.on('pageerror', function (err) { errors.push(err.message); });
    await page.addInitScript(function (theme) {
      if (!localStorage.getItem('writeon_settings_v1')) localStorage.setItem('writeon_settings_v1', JSON.stringify({ theme: theme }));
    }, themes[t]);
    var where = themes[t];
    try {
      await page.goto(app.baseUrl);
      await page.waitForSelector('.wo-editable');
      await waitForBoot(page);
      await page.evaluate(function () {
        var App = window.WriteOnApp;
        var draft = window.WriteOnCore.parseWorkingMarkdown('# Elm Road\n\nWe are the best Passivhaus designers in Wales.\n\n' +
          'The windows are triple glazed with a U-value of 0.8 W/m²K.\n', { title: 'Elm Road' });
        draft.meta = { clearWriting: true, brief: { problem: 'We dread the winter bills' } };
        App.getState().docs.unshift(draft);
        App.switchDraft(draft.id);
        App.toggleLabDrawer(true);
      });
      await page.click('#labIdeasBtn');
      await page.waitForSelector('#ideasModal:not(.wo-hidden)');
      await page.click('[data-ideas-tab="proof"]');
      await page.selectOption('#proofKind', 'certification');
      await page.fill('#proofText', 'Certified Passivhaus by the PHI, 2024.');
      await page.fill('#proofSource', 'PHI certificate');
      await page.click('#proofSaveBtn');
      await page.waitForSelector('#proofList .wo-shelf-item');
      await page.click('[data-ideas-tab="words"]');
      await page.fill('#wordsNotes', 'Cold in the morning. Always cold in the morning.');
      await page.click('#wordsRecurring button');
      await page.waitForSelector('#wordsList .wo-shelf-item');
      await page.click('[data-ideas-tab="swipe"]');
      await page.fill('#swipeText', 'At 60 miles an hour the loudest noise comes from the electric clock.');
      await page.fill('#swipeNote', 'Ogilvy');
      await page.click('#swipeSaveBtn');
      await page.waitForSelector('#swipeList .wo-shelf-item');
      var looks = [];
      var panels = [['proof', ['#proofList .wo-shelf-text', '#proofList .wo-shelf-line', '#ideasProof label', '#ideasTabProof']],
        ['words', ['#wordsProblem', '#wordsList .wo-shelf-text', '#ideasWords > label', '#ideasTabWords']],
        ['swipe', ['#swipeList .wo-shelf-text', '#swipeList .wo-shelf-line', '#ideasTabSwipe']]];
      for (var p = 0; p < panels.length; p += 1) {
        await page.click('[data-ideas-tab="' + panels[p][0] + '"]');
        looks.push(await page.evaluate(lookAt, { box: '#ideasModal .wo-modal', selectors: panels[p][1] }));
      }
      await page.keyboard.press('Escape');
      await page.waitForSelector('#ideasModal.wo-hidden', { state: 'attached' });
      await page.waitForSelector('#labFindingsList [data-lens="claims"] .wo-shelf-offer .wo-shelf-offered');
      looks.push(await page.evaluate(lookAt, {
        box: '#labFindingsList [data-lens="claims"] .wo-shelf-offer',
        selectors: ['[data-lens="claims"] .wo-shelf-offer-title', '[data-lens="claims"] .wo-shelf-offer .wo-shelf-text',
          '[data-lens="claims"] .wo-shelf-offer .wo-shelf-line', '[data-lens="benefits"] .wo-shelf-offer .wo-shelf-text']
      }));
      looks.forEach(function (look, i) {
        var name = (panels[i] || ['the claim card'])[0];
        assert.ok(look.fits, where + ', ' + name + ': inside the screen');
        look.contrasts.forEach(function (c) {
          assert.ok(c.ratio >= 4.5, where + ': ' + c.id + ' is readable: ' + c.ratio.toFixed(2));
        });
      });
      await page.waitForTimeout(300);
      await reload(page);
      var kept = await page.evaluate(function () {
        var s = window.WriteOnApp.getState().settings;
        return { proof: s.proofShelf, words: s.customerWords, swipe: s.swipeFile };
      });
      assert.deepEqual(kept, {
        proof: [{ kind: 'certification', text: 'Certified Passivhaus by the PHI, 2024.', source: 'PHI certificate' }],
        words: ['cold in the morning'],
        swipe: [{ text: 'At 60 miles an hour the loudest noise comes from the electric clock.', note: 'Ogilvy' }]
      }, where + ': the shelves are kept across a reload');
      assert.deepEqual(errors, []);
    } finally {
      await context.close();
    }
  }
});

/** In the page: whether the box fits the screen, and each selector's text contrast on what is under it. */
function lookAt(a) {
  function rgb(c) { return (c.match(/[\d.]+/g) || []).slice(0, 3).map(Number); }
  function lum(c) {
    return rgb(c).map(function (v) { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); })
      .reduce(function (sum, v, i) { return sum + v * [0.2126, 0.7152, 0.0722][i]; }, 0);
  }
  function contrast(x, y) { var m = lum(x), n = lum(y); return (Math.max(m, n) + 0.05) / (Math.min(m, n) + 0.05); }
  function background(node) {
    for (var n = node; n; n = n.parentElement) {
      var bg = getComputedStyle(n).backgroundColor;
      if (bg && bg !== 'transparent' && !/^rgba\(/.test(bg)) return bg; // a wash is see-through: read what is under it
    }
    return 'rgb(255, 255, 255)';
  }
  var box = document.querySelector(a.box).getBoundingClientRect();
  return {
    fits: box.width > 0 && box.left >= 0 && box.right <= window.innerWidth && document.documentElement.scrollWidth <= window.innerWidth,
    contrasts: a.selectors.map(function (s) {
      var n = document.querySelector(s);
      return { id: s, ratio: n ? contrast(getComputedStyle(n).color, background(n)) : 0 };
    })
  };
}

// Slice U7 (issue #21), reported from an iPad in Midnight blue at 1180 px: "Try a shorter take" on
// a long sentence with formatting in it opens the paragraph's takes, each a textarea that grows to
// its lines. Midnight's take rows were a fixed 31.75 px, so the two takes' textareas stood centred
// on rows a line and a half apart: the copies were drawn over each other and over the tabs.
var LONG_TAKE = 'In order to actually keep your momentum going, it is important to note that you should really open **The Lab** to inspect winding sentences that wander past twenty-five or thirty-five words with extra filler words and passive phrasing that was written in haste.';

/** Open the app in a theme with the one long paragraph, and choose its "Try a shorter take". */
async function openShorterTake(theme, options, font) {
  var context = await app.browser.newContext(options);
  var page = await context.newPage();
  var errors = [];
  page.on('pageerror', function (err) { errors.push(err.message); });
  await page.addInitScript(function (a) {
    var settings = a.font ? { theme: a.theme, font: a.font } : { theme: a.theme };
    if (!localStorage.getItem('writeon_settings_v1')) localStorage.setItem('writeon_settings_v1', JSON.stringify(settings));
  }, { theme: theme, font: font || null });
  await page.goto(app.baseUrl);
  await page.waitForSelector('.wo-editable');
  await waitForBoot(page);
  await page.evaluate(function (text) {
    var doc = window.WriteOnApp.getDoc();
    doc.blocks = [window.WriteOnCore.createBlock('p', [text])];
    window.WriteOnApp.switchDraft(doc.id);
  }, LONG_TAKE);
  await clickById(page, 'labToggleBtn');
  await page.waitForSelector('#labFindingsList .wo-finding-card');
  await page.evaluate(function () {
    Array.prototype.filter.call(document.querySelectorAll('#labFindingsList button'), function (b) {
      return b.textContent === 'Try a shorter take';
    })[0].click();
  });
  // A paragraph's takes read as text; Edit opens each one's textarea (slice U11a), as measured here.
  await page.waitForSelector('#altPopover:not(.wo-hidden) .wo-alt-option-row');
  await page.evaluate(function () {
    Array.prototype.forEach.call(document.querySelectorAll('#altOptionsList .wo-alt-edit-btn'), function (b) { b.click(); });
  });
  await page.waitForSelector('#altPopover:not(.wo-hidden) .wo-alt-option-textarea');
  await page.evaluate(function () { return document.fonts.ready.then(function () { return true; }); });
  await settled(page);
  return { context: context, page: page, errors: errors };
}

/** Wait until no transition is running: colours read mid-fade (the theme fades in at load) are neither. */
function settled(page) {
  return page.evaluate(function () {
    return Promise.all(document.getAnimations().map(function (a) { return a.finished.catch(function () {}); })).then(function () { return true; });
  });
}

/** Where the takes sit: each row, its textarea and its lines, and the scope tabs above them. */
function takesGeometry(page) {
  return page.evaluate(function () {
    function box(n) { var r = n.getBoundingClientRect(); return { left: r.left, right: r.right, top: r.top, bottom: r.bottom, width: r.width, height: r.height }; }
    var tabs = document.querySelector('#altPopover .wo-alt-scope-tabs');
    var tabsShown = tabs && getComputedStyle(tabs).display !== 'none';
    var rows = Array.prototype.map.call(document.querySelectorAll('#altOptionsList .wo-alt-option-row'), function (row) {
      var ta = row.querySelector('.wo-alt-option-textarea');
      var cs = getComputedStyle(ta);
      return {
        row: box(row),
        area: box(ta),
        hidden: ta.scrollHeight - ta.clientHeight,
        lines: Math.round(ta.clientHeight / parseFloat(cs.lineHeight)),
        chars: ta.value.length
      };
    });
    return {
      tabsBottom: tabsShown ? box(tabs).bottom : null,
      popover: box(document.getElementById('altPopover')),
      close: box(document.getElementById('altCloseBtn')),
      hint: (function () {
        var h = document.querySelector('#altPopover .wo-mid-hint');
        return h && getComputedStyle(h).display !== 'none' ? box(h) : null;
      })(),
      rows: rows,
      pageFits: document.documentElement.scrollWidth <= window.innerWidth
    };
  });
}

// By touch every control is a 44 px target: the iPad's case, where the takes wrapped at 3 or 4 words.
var TAKE_SCREENS = [
  { name: 'at 1180 px', options: { viewport: { width: 1180, height: 820 } } },
  { name: 'on an iPad at 1180 px, by touch', options: { viewport: { width: 1180, height: 820 }, hasTouch: true } },
  { name: 'on a phone, by touch', options: { viewport: PHONE, hasTouch: true, isMobile: true } }
];

test('a paragraph\'s shorter take shows each take once, whole and in its row, in every theme, on a desktop, an iPad and a phone', async function () {
  var themes = ['light', 'dark', 'jason-midnight', 'gwilym-light', 'gwilym-dark'];
  for (var t = 0; t < themes.length; t += 1) {
    for (var s = 0; s < TAKE_SCREENS.length; s += 1) {
      var where = themes[t] + ' ' + TAKE_SCREENS[s].name;
      var app = await openShorterTake(themes[t], TAKE_SCREENS[s].options);
      try {
        var g = await takesGeometry(app.page);
        assert.equal(g.rows.length, 2, where + ': the paragraph and its copy to rewrite');
        g.rows.forEach(function (r, i) {
          var name = where + ', take ' + (i + 1);
          assert.ok(r.area.top >= r.row.top - 0.5 && r.area.bottom <= r.row.bottom + 0.5, name + ': the text is inside its row ' + JSON.stringify(r));
          assert.ok(r.hidden <= 1, name + ': every line shows, none cut off (' + r.hidden + ' px hidden)');
          assert.ok(r.area.left >= g.popover.left && r.area.right <= g.popover.right + 0.5, name + ': inside the panel');
          assert.ok(r.chars / r.lines >= 24, name + ': wraps at a readable width, ' + Math.round(r.chars / r.lines) + ' characters a line');
          if (g.tabsBottom !== null) assert.ok(r.row.top >= g.tabsBottom - 0.5, name + ': below the Word, Sentence, Paragraph tabs');
          if (i > 0) assert.ok(r.row.top >= g.rows[i - 1].row.bottom - 0.5, name + ': below the take before it, not drawn over it');
          // Midnight shows nothing between two takes until one is focused or pointed at: no blank
          // line is kept for its hidden remove button.
          if (i > 0 && themes[t] === 'jason-midnight') assert.ok(r.area.top - g.rows[i - 1].area.bottom <= 16, name + ': no blank space above it, ' + Math.round(r.area.top - g.rows[i - 1].area.bottom) + ' px');
          var covered = g.close.bottom > r.area.top + 0.5 && g.close.top < r.area.bottom - 0.5 && g.close.right > r.area.left + 0.5 && g.close.left < r.area.right - 0.5;
          assert.ok(!covered, name + ': the panel\'s × is not over the take ' + JSON.stringify(g.close));
          if (g.hint) assert.ok(g.hint.top >= r.row.bottom - 0.5 || g.hint.bottom <= r.row.top + 0.5, name + ': the keys\' hint is not over the take ' + JSON.stringify(g.hint));
        });
        assert.ok(g.pageFits, where + ': nothing is wider than the screen');
        var remove = await app.page.evaluate(function () {
          var row = document.querySelectorAll('#altOptionsList .wo-alt-option-row')[1];
          row.querySelector('textarea').focus();
          var x = row.querySelector('.wo-icon-btn');
          var r = x.getBoundingClientRect(), rr = row.getBoundingClientRect();
          return { shown: r.width > 0 && getComputedStyle(x).opacity === '1', inside: r.bottom <= rr.bottom + 0.5 && r.top >= rr.top - 0.5 };
        });
        assert.ok(remove.shown && remove.inside, where + ': a focused take shows its remove button, in its row ' + JSON.stringify(remove));
        assert.deepEqual(app.errors, []);
      } finally {
        await app.context.close();
      }
    }
  }
});

// Slice U7, Safari: a button with no colour of the page's own is drawn in the browser's (white on
// Safari's dark themes, where Chromium showed the theme's ink). A rule that matches every button
// with no weight at all, added first, is what the browser's own default would be: no button may
// keep it. The colours chosen on purpose stay: the ink on the accent buttons, Midnight blue's muted top bar.
test('every button takes its text colour from the theme, in every theme, keeping the accent and the top bar\'s own', async function () {
  var themes = ['light', 'dark', 'jason-midnight', 'gwilym-light', 'gwilym-dark', 'tock-light', 'tock-dark', 'fizzy-light', 'fizzy-dark'];
  for (var t = 0; t < themes.length; t += 1) {
    var app = await openShorterTake(themes[t], TAKE_SCREENS[0].options);
    try {
      await settled(app.page);
      var look = await app.page.evaluate(function () {
        var probe = document.createElement('style');
        probe.textContent = ':where(button) { color: rgb(1, 2, 3); }';
        document.head.insertBefore(probe, document.head.firstChild);
        var css = getComputedStyle(document.documentElement);
        function ink(name) {
          var swatch = document.createElement('span');
          swatch.style.color = css.getPropertyValue(name);
          document.body.appendChild(swatch);
          var c = getComputedStyle(swatch).color;
          swatch.remove();
          return c;
        }
        function plainButtonIn(parent) {
          var b = document.createElement('button');
          b.className = 'wo-btn wo-btn-xs';
          b.textContent = 'Plain';
          parent.appendChild(b);
          var c = getComputedStyle(b).color;
          b.remove();
          return c;
        }
        var unset = Array.prototype.filter.call(document.querySelectorAll('button'), function (b) {
          return getComputedStyle(b).color === 'rgb(1, 2, 3)';
        }).map(function (b) { return b.id || b.className || b.textContent.trim(); });
        var accent = Array.prototype.filter.call(document.querySelectorAll('.wo-btn-accent'), function (b) { return !b.closest('.wo-topbar'); });
        return {
          unset: unset,
          ink: ink('--wo-ink'),
          muted: ink('--wo-ink-muted'),
          inDrawer: plainButtonIn(document.getElementById('labDrawer') || document.querySelector('.wo-drawer')),
          inPopover: plainButtonIn(document.getElementById('altPopover')),
          accent: accent.map(function (b) { return getComputedStyle(b).color; }),
          onAccent: ink('--wo-on-accent'),
          topbar: Array.prototype.map.call(document.querySelectorAll('.wo-topbar .wo-btn:not(.wo-btn-accent):not(.wo-btn-publish):not(.is-active)'), function (b) { return getComputedStyle(b).color; })
        };
      });
      var theme = themes[t];
      assert.deepEqual(look.unset, [], theme + ': buttons left to the browser\'s own text colour');
      assert.equal(look.inDrawer, look.ink, theme + ': a plain button in a drawer is in the theme\'s ink');
      assert.equal(look.inPopover, look.ink, theme + ': a plain button in a popover is in the theme\'s ink');
      // Slice DR8: the theme's own ink on the accent (white in light and Gwilym light, the paper in the dark themes).
      assert.ok(look.accent.length > 0 && look.accent.every(function (c) { return c === look.onAccent; }), theme + ': accent buttons in the ink on the accent, ' + look.onAccent + ': ' + look.accent.join(', '));
      if (theme === 'jason-midnight') {
        // Slice U11a: the top bar's quiet buttons in the lighter muted ink, about 6:1 (File reads as Tools).
        assert.ok(look.topbar.length > 0 && look.topbar.every(function (c) { return c === 'rgb(149, 140, 150)'; }), theme + ': the top bar\'s buttons keep one muted ink: ' + look.topbar.join(', '));
      }
      assert.deepEqual(app.errors, []);
    } finally {
      await app.context.close();
    }
  }
});

// The owner's choice D (issue #21, 13 December): in Midnight blue, buttons in the drawers and
// popovers are the body ink; an outline button sits on the accent wash with no outline, a ghost
// button on nothing. The accent buttons keep theirs, the keyboard's focus ring stays, and the
// other themes keep their outlined buttons.
test('Midnight blue: drawer and popover buttons are ink on the accent wash, readable, with the focus ring', async function () {
  var themes = ['jason-midnight', 'light', 'dark', 'gwilym-light', 'gwilym-dark'];
  for (var t = 0; t < themes.length; t += 1) {
    var app = await openShorterTake(themes[t], TAKE_SCREENS[0].options);
    try {
      await app.page.keyboard.press('Escape');
      // A card's buttons are quiet since U11c (no box): the ring is checked on one of them.
      await app.page.focus('#labFindingsList .wo-btn-quiet');
      await app.page.keyboard.press('Shift+Tab');
      await app.page.keyboard.press('Tab');
      await settled(app.page);
      var look = await app.page.evaluate(function () {
        var css = getComputedStyle(document.documentElement);
        function rgba(c) { var v = (c.match(/[\d.]+/g) || []).map(Number); return { r: v[0], g: v[1], b: v[2], a: v.length > 3 ? v[3] : 1 }; }
        function over(top, under) {
          return { r: top.r * top.a + under.r * (1 - top.a), g: top.g * top.a + under.g * (1 - top.a), b: top.b * top.a + under.b * (1 - top.a), a: 1 };
        }
        function lum(c) {
          return [c.r, c.g, c.b].map(function (v) { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); })
            .reduce(function (sum, v, i) { return sum + v * [0.2126, 0.7152, 0.0722][i]; }, 0);
        }
        function ground(node) {
          var layers = [];
          for (var n = node; n; n = n.parentElement) {
            var bg = rgba(getComputedStyle(n).backgroundColor);
            if (bg.a > 0) layers.push(bg);
            if (bg.a === 1) break;
          }
          return layers.reverse().reduce(function (acc, layer) { return acc ? over(layer, acc) : layer; }, null);
        }
        function ink(name) {
          var swatch = document.createElement('span');
          swatch.style.color = css.getPropertyValue(name);
          document.body.appendChild(swatch);
          var c = getComputedStyle(swatch).color;
          swatch.remove();
          return c;
        }
        function read(b) {
          var cs = getComputedStyle(b);
          var fg = rgba(cs.color);
          var x = lum(fg), y = lum(ground(b));
          return { color: cs.color, background: cs.backgroundColor, border: cs.borderTopColor, ratio: (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05) };
        }
        var outline = document.querySelectorAll('#labFindingsList .wo-btn-outline, #labDrawer .wo-btn-outline, #imagePopover .wo-btn-outline');
        var ghost = document.querySelectorAll('#labFindingsList .wo-btn-plain');
        var accent = document.querySelectorAll('.wo-drawer .wo-btn-accent, .wo-popover .wo-btn-accent');
        var focused = document.activeElement;
        return {
          ink: ink('--wo-ink'),
          wash: ink('--wo-accent-wash'),
          sheet: ink('--wo-sheet'),
          outline: Array.prototype.map.call(outline, read),
          ghost: Array.prototype.map.call(ghost, read),
          accent: Array.prototype.map.call(accent, function (b) { return getComputedStyle(b).color; }),
          onAccent: ink('--wo-on-accent'),
          ring: focused && focused.matches('.wo-btn') ? getComputedStyle(focused).outlineStyle + ' ' + getComputedStyle(focused).outlineWidth : 'no button focused'
        };
      });
      var theme = themes[t];
      assert.ok(look.outline.length >= 3 && look.ghost.length > 0, theme + ': the Lab\'s and a popover\'s buttons were found');
      if (theme === 'jason-midnight') {
        look.outline.forEach(function (b) {
          assert.equal(b.color, look.ink, theme + ': an outline button\'s words in the ink');
          assert.equal(b.background, look.wash, theme + ': on the accent wash');
          assert.equal(b.border, 'rgba(0, 0, 0, 0)', theme + ': with no outline');
          assert.ok(b.ratio >= 4.5, theme + ': readable on the wash: ' + b.ratio.toFixed(2));
        });
        look.ghost.forEach(function (b) {
          assert.equal(b.color, look.ink, theme + ': a ghost button\'s words in the ink');
          assert.equal(b.background, 'rgba(0, 0, 0, 0)', theme + ': on nothing');
          assert.ok(b.ratio >= 4.5, theme + ': readable: ' + b.ratio.toFixed(2));
        });
      } else {
        look.outline.forEach(function (b) {
          assert.equal(b.background, look.sheet, theme + ': outline buttons keep the sheet behind them');
          assert.notEqual(b.border, 'rgba(0, 0, 0, 0)', theme + ': and their outline');
        });
      }
      // Slice DR8: the theme's own ink on the accent (white in light and Gwilym light, the paper in the dark themes).
      assert.ok(look.accent.length > 0 && look.accent.every(function (c) { return c === look.onAccent; }), theme + ': accent buttons in the ink on the accent, ' + look.onAccent + ': ' + look.accent.join(', '));
      assert.equal(look.ring, 'solid 2px', theme + ': the keyboard\'s focus ring shows');
      assert.deepEqual(app.errors, []);
    } finally {
      await app.context.close();
    }
  }
});

// The Lab's counts (slice U7, the owner, 13 December): "1 of 1" broke over two lines in Midnight
// blue's 280 px sidebar. A count stays on one line, inside its tile, in every theme and on a phone,
// even a long one such as "12 of 140".
test('the Lab\'s counts each stay on one line inside their tile, in every theme, on a desktop and a phone', async function () {
  var themes = ['light', 'dark', 'jason-midnight', 'gwilym-light', 'gwilym-dark'];
  var screens = [TAKE_SCREENS[0], TAKE_SCREENS[2]];
  for (var t = 0; t < themes.length; t += 1) {
    for (var s = 0; s < screens.length; s += 1) {
      var where = themes[t] + ' ' + screens[s].name;
      var app = await openShorterTake(themes[t], screens[s].options);
      try {
        await app.page.keyboard.press('Escape');
        var counts = await app.page.evaluate(function () {
          function measure() {
            return Array.prototype.map.call(document.querySelectorAll('.wo-lab-score'), function (tile) {
              var value = tile.querySelector('.wo-lab-score-value');
              var range = document.createRange();
              range.selectNodeContents(value);
              var lines = Array.prototype.filter.call(range.getClientRects(), function (r) { return r.width > 0; })
                .map(function (r) { return Math.round(r.top); })
                .filter(function (top, i, all) { return all.indexOf(top) === i; }).length;
              var tileBox = tile.getBoundingClientRect();
              var valueBox = range.getBoundingClientRect();
              return { text: value.textContent, lines: lines, inside: valueBox.left >= tileBox.left - 0.5 && valueBox.right <= tileBox.right + 0.5 };
            });
          }
          var shown = measure();
          document.querySelector('.wo-lab-score-value').textContent = '12 of 140';
          return shown.concat(measure().slice(0, 1));
        });
        assert.equal(counts[0].text, '1 of 1', where);
        counts.forEach(function (c) {
          assert.equal(c.lines, 1, where + ': "' + c.text + '" on one line');
          assert.ok(c.inside, where + ': "' + c.text + '" inside its tile');
        });
        assert.deepEqual(app.errors, []);
      } finally {
        await app.context.close();
      }
    }
  }
});

// The Lab's × on a phone (slice U7): Midnight blue put it 56 px down, for the sidebar under focus
// mode's icons, where on a phone it lay over the Brief… button. It covers no other control.
test('on a phone, the Lab\'s close button covers no other control, in every theme', async function () {
  var themes = ['light', 'dark', 'jason-midnight', 'gwilym-light', 'gwilym-dark'];
  for (var t = 0; t < themes.length; t += 1) {
    var app = await openShorterTake(themes[t], TAKE_SCREENS[2].options);
    try {
      await app.page.keyboard.press('Escape');
      var hits = await app.page.evaluate(function () {
        var close = document.getElementById('closeLabBtn');
        var c = close.getBoundingClientRect();
        var drawer = close.closest('.wo-drawer');
        return Array.prototype.filter.call(drawer.querySelectorAll('button, input, select, textarea, summary, a, label'), function (n) {
          if (n === close) return false;
          var r = n.getBoundingClientRect();
          return r.width > 0 && r.height > 0 && r.left < c.right - 0.5 && r.right > c.left + 0.5 && r.top < c.bottom - 0.5 && r.bottom > c.top + 0.5;
        }).map(function (n) { return n.id || n.className || n.textContent.trim(); });
      });
      assert.deepEqual(hits, [], themes[t] + ': controls under the Lab\'s ×');
      assert.deepEqual(app.errors, []);
    } finally {
      await app.context.close();
    }
  }
});

// The takes' textareas in the page's own face (slice U7): Safari draws a textarea with no font of
// the page's in its own. A rule matching every textarea with no weight at all, added first, is what
// that default would be: a paragraph's take keeps the paragraph's face, never that, with the
// default writing font and with Mono.
test('a paragraph\'s takes are in the paragraph\'s own face, in every theme, with the default font and with Mono', async function () {
  var themes = ['light', 'dark', 'jason-midnight', 'gwilym-light', 'gwilym-dark'];
  var fonts = [null, 'mono'];
  for (var t = 0; t < themes.length; t += 1) {
    for (var f = 0; f < fonts.length; f += 1) {
      var where = themes[t] + (fonts[f] ? ', ' + fonts[f] : ', default font');
      var app = await openShorterTake(themes[t], TAKE_SCREENS[0].options, fonts[f]);
      try {
        var faces = await app.page.evaluate(function () {
          var probe = document.createElement('style');
          probe.textContent = ':where(textarea) { font-family: "Browser Default Stand-in"; }';
          document.head.insertBefore(probe, document.head.firstChild);
          var page = getComputedStyle(document.querySelector('.wo-block .wo-editable'));
          return {
            page: page.fontFamily,
            takes: Array.prototype.map.call(document.querySelectorAll('#altOptionsList .wo-alt-option-textarea'), function (ta) {
              return getComputedStyle(ta).fontFamily;
            })
          };
        });
        assert.equal(faces.takes.length, 2, where);
        faces.takes.forEach(function (face) {
          assert.equal(face, faces.page, where + ': a take in the paragraph\'s face');
        });
        if (fonts[f] === 'mono') assert.match(faces.page, /mono/i, where + ': the page is in a monospace face');
        assert.deepEqual(app.errors, []);
      } finally {
        await app.context.close();
      }
    }
  }
});
