'use strict';

// Journeys in real Chromium (Playwright) for what jsdom can't show: IndexedDB, layout, focus and
// visibility. Opens the built write_on.html over http://localhost, as the Windows launcher does.
// WRITE_ON_CHROMIUM names a Chromium binary when Playwright's own build isn't installed.
var test = require('node:test');
var assert = require('node:assert/strict');
var fs = require('node:fs');
var http = require('node:http');
var path = require('node:path');
var chromium = require('playwright').chromium;

var HTML = path.resolve(__dirname, '..', 'write_on.html');
var PHONE = { width: 390, height: 844 };
var DESKTOP = { width: 1280, height: 860 };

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
  browser = await chromium.launch({ executablePath: process.env.WRITE_ON_CHROMIUM || undefined });
});

test.after(async function () {
  if (browser) await browser.close();
  if (server) server.close();
});

/** A fresh browser context (its own storage) with the app open; page errors are collected. */
async function openApp(viewport) {
  var context = await browser.newContext({ viewport: viewport || DESKTOP });
  var page = await context.newPage();
  var errors = [];
  page.on('pageerror', function (err) { errors.push(err.message); });
  page.on('console', function (msg) { if (msg.type() === 'error') errors.push(msg.text()); });
  await page.goto(baseUrl);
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
    assert.equal(await s.page.textContent('#saveStatus'), 'Saved to recovery store');
    await reload(s.page);
    assert.equal(await draftsContain(s.page, 'Newest paragraph'), true);
    assert.deepEqual(s.errors, []);
  } finally {
    await s.context.close();
  }
});

test('on a phone, every item in More reaches its tool, and nothing is wider than the screen', async function () {
  var s = await openApp(PHONE);
  try {
    assert.equal(await visible(s.page, 'mobileMoreBtn'), true);
    var width = await s.page.evaluate(function () {
      return { page: document.documentElement.scrollWidth, screen: window.innerWidth };
    });
    assert.ok(width.page <= width.screen, 'no sideways scrolling: ' + JSON.stringify(width));
    var items = [
      ['mobileOverflowBtn', 'overflowDrawer'],
      ['mobileLabBtn', 'labDrawer'],
      ['mobileFileBtn', 'fileMenu'],
      ['mobileMathBtn', 'mathPopover'],
      ['mobileSettingsBtn', 'settingsModal'],
      ['mobilePublishBtn', 'publishModal']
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
  assert.equal(await paintedAtCentre(page, 'draftsMenu'), true, 'the Drafts menu is painted, not clipped');
  assert.equal(await paintedAtCentre(page, 'newDraftBtn'), true, '+ New Draft can be clicked');
}

[DESKTOP, { width: 1024, height: 768 }, { width: 820, height: 1180 }, PHONE].forEach(function (viewport) {
  test('the Drafts menu is painted where it opens at ' + viewport.width + ' px', async function () {
    var s = await openApp(viewport);
    try {
      await openDraftsFrom(s.page, 'draftsMenuBtn');
      assert.deepEqual(s.errors, []);
    } finally {
      await s.context.close();
    }
  });
});

test('in minimal chrome, Drafts in the HUD opens a painted Drafts menu', async function () {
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
    var bar = document.querySelector('.wo-topbar');
    return Array.prototype.filter.call(bar.querySelectorAll('button, input'), function (n) {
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
      assert.ok(ids.indexOf('draftsMenuBtn') !== -1, 'Drafts is in the toolbar');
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

test('on a tablet, the writing tools are in More and each reaches its tool', async function () {
  var s = await openApp({ width: 820, height: 1180 });
  try {
    assert.equal(await visible(s.page, 'mobileMoreBtn'), true);
    assert.equal(await visible(s.page, 'fileMenuBtn'), true, 'File stays in the toolbar');
    var items = [
      ['mobileOverflowBtn', 'overflowDrawer'],
      ['mobileLabBtn', 'labDrawer'],
      ['mobileMathBtn', 'mathPopover'],
      ['mobilePublishBtn', 'publishModal']
    ];
    for (var i = 0; i < items.length; i += 1) {
      await s.page.keyboard.press('Escape');
      await s.page.click('#mobileMoreBtn');
      assert.equal(await visible(s.page, 'mobileFileBtn'), false, 'no second File in More');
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

test('on a phone, every visible control is at least 44 px tall and wide, and the brand gives way to the title', async function () {
  var s = await openApp(PHONE);
  try {
    await addParagraph(s.page, 'A paragraph with its handles');
    assert.deepEqual(await smallControls(s.page), [], 'on the page');
    await s.page.click('#mobileMoreBtn');
    assert.deepEqual(await smallControls(s.page), [], 'in More');
    await s.page.keyboard.press('Escape');
    await s.page.click('#draftsMenuBtn');
    assert.deepEqual(await smallControls(s.page), [], 'in the Drafts menu');
    await s.page.keyboard.press('Escape');
    assert.equal(await s.page.evaluate(function () {
      return document.querySelector('.wo-brand').checkVisibility();
    }), false, 'the brand is hidden on a phone');
    assert.deepEqual(s.errors, []);
  } finally {
    await s.context.close();
  }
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
