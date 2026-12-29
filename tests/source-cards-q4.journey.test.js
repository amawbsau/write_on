'use strict';

// Slice Q4 of stream #259 (the owner's OQ-22, OQ-23 and OQ-25), in real Chromium. At 1440 px with
// a mouse: a card already in the essay added again from "•••" with the caret in the page, and its
// Undo; "Back up all drafts", then "Restore from a backup…" beside it in a browser with nothing
// stored, the draft back with its cards and kept through a reload. At 390 px by touch: the same
// restore from a draft's .md and its .sources.json chosen together; the phone's bar button named
// for the tab last open, opening on it, kept through a reload, its five slots holding their words
// in every theme. Slice Q8: the same restore from Settings › Library & backup at both widths.
// Rules and wiring: source-cards.e2e.test.js, restore.e2e.test.js.
var test = require('node:test');
var lookSettled = require('./helpers/look-settled.js').lookSettled;
var assert = require('node:assert/strict');
var fs = require('node:fs');
var staticPage = require('./helpers/chromium.js').staticPage;

var app = staticPage();

async function open(viewport, touch) {
  var context = await app.browser.newContext({ viewport: viewport, hasTouch: touch, isMobile: touch });
  var page = await context.newPage();
  var errors = [];
  page.on('pageerror', function (err) { errors.push(err.message); });
  await page.goto(app.baseUrl);
  await page.waitForSelector('html[data-booted="true"] .wo-editable');
  return { context: context, page: page, errors: errors };
}

function sideways(page) {
  return page.evaluate(function () { return document.documentElement.scrollWidth - window.innerWidth; });
}

/** A draft of its own on the page, with one card from a named source. */
function essayWithCard(page) {
  return page.evaluate(function () {
    var App = window.WriteOnApp;
    var doc = window.WriteOnCore.parseWorkingMarkdown('# Essay on walking\n\nA first paragraph about the towpath.\n\nA second, about the lock.\n');
    window.WriteOnSourceCards.add(doc, { excerpt: 'Walking keeps the body busy enough that the mind is left free.', page: 'p. 14', note: '', sourceId: '', source: { title: 'Wanderlust', author: 'Solnit, Rebecca', year: '2000', url: '' } }, Date.now(), window.WriteOnCore.nextId);
    App.getState().docs.unshift(doc);
    App.switchDraft(doc.id);
  });
}

function quotations(page) {
  return page.locator('#editorContainer .wo-editable', { hasText: 'Walking keeps the body busy' }).count();
}

/** The Library's foot: its two buttons and the line, inside the Library and not on top of each other. */
function footFaults(page, least) {
  return page.evaluate(function (min) {
    var side = document.getElementById('draftsSidebar').getBoundingClientRect();
    var back = document.getElementById('backupDraftsBtn').getBoundingClientRect();
    var restore = document.getElementById('restoreBackupBtn').getBoundingClientRect();
    var faults = [];
    [back, restore].forEach(function (r, i) {
      if (r.left < side.left || r.right > side.right || r.bottom > window.innerHeight) faults.push('outside ' + i);
      if (r.width < min || r.height < min) faults.push('small ' + i);
    });
    if (restore.left < back.right && restore.right > back.left && restore.top < back.bottom && restore.bottom > back.top) faults.push('overlap');
    return faults;
  }, least);
}

test('at 1440: a card in the essay goes in again from "•••", with the caret in the page, and Undo takes that one out', async function () {
  var s = await open({ width: 1440, height: 900 }, false);
  var page = s.page;
  try {
    await essayWithCard(page);
    await page.click('#sourcesToggleBtn');
    await page.locator('#editorContainer .wo-editable', { hasText: 'A first paragraph' }).click();
    await page.locator('.wo-source-card-actions > button', { hasText: 'Add to essay' }).click();
    assert.equal(await quotations(page), 1);
    assert.equal(await page.locator('.wo-source-card-used').innerText(), '\u2713 In the essay');
    assert.equal(await page.locator('.wo-source-card-actions > button', { hasText: 'Add to essay' }).count(), 0);

    await page.locator('#editorContainer .wo-editable', { hasText: 'A second, about the lock' }).click();
    await page.locator('.wo-source-card-more > button').click();
    var again = page.locator('.wo-source-card-menu button', { hasText: 'Add to essay again' });
    var panel = await page.locator('#overflowDrawer').boundingBox();
    var at = await again.boundingBox();
    assert.ok(at.x >= panel.x && at.x + at.width <= panel.x + panel.width, 'the choice is inside the panel');
    await again.click();
    assert.equal(await quotations(page), 2);
    var order = await page.evaluate(function () {
      return window.WriteOnApp.getDoc().blocks.map(function (b) { return b.type; }).join(' ');
    });
    assert.equal(order, 'h1 p quote p p quote p', 'the second after the paragraph the caret was in');
    assert.equal(await page.locator('#editorContainer .wo-cite').count(), 2);
    assert.equal(await page.locator('.wo-source-card-used').innerText(), '\u2713 In the essay');
    await page.locator('.wo-toast button', { hasText: 'Undo' }).last().click();
    assert.equal(await quotations(page), 1, 'Undo takes out the second alone');
    assert.match(await page.evaluate(function () { return window.WriteOnApp.getDoc().meta.references; }), /solnit2000/, 'the reference stays for the first');
    assert.equal(await page.locator('.wo-source-card-used').innerText(), '\u2713 In the essay');

    // Midnight blue's 280 px panel holds the longer choice too.
    await page.evaluate(function () { document.querySelector('#settingTheme input[value="jason-midnight"]').click(); });
    await page.waitForTimeout(350);
    await page.locator('.wo-source-card').hover();
    await page.locator('.wo-source-card-more > button').click();
    panel = await page.locator('#overflowDrawer').boundingBox();
    at = await again.boundingBox();
    assert.ok(at.x >= panel.x && at.x + at.width <= panel.x + panel.width + 0.5, 'inside Midnight blue\'s panel');
    assert.equal(await sideways(page), 0);
    assert.deepEqual(s.errors, []);
  } finally {
    await s.context.close();
  }
});

test('at 1440: back up all drafts, then restore the .zip in a browser with nothing stored: the draft is back with its cards', async function () {
  var s = await open({ width: 1440, height: 900 }, false);
  var saved;
  try {
    await essayWithCard(s.page);
    await s.page.click('#draftsMenuBtn');
    assert.deepEqual(await footFaults(s.page, 20), []);
    assert.equal(await s.page.locator('#restoreBackupBtn').innerText(), 'Restore from a backup\u2026');
    var waiting = s.page.waitForEvent('download');
    await s.page.click('#backupDraftsBtn');
    var download = await waiting;
    saved = await download.path();
    assert.match(download.suggestedFilename(), /^drafting-drafts-\d{4}-\d\d-\d\d\.zip$/);
    assert.deepEqual(s.errors, []);
  } finally {
    var zip = saved && { name: 'write-on-drafts.zip', mimeType: 'application/zip', buffer: fs.readFileSync(saved) };
    await s.context.close();
  }

  var empty = await open({ width: 1440, height: 900 }, false);
  var page = empty.page;
  try {
    assert.equal(await page.evaluate(function () { return window.WriteOnApp.getState().docs.some(function (d) { return d.title === 'Essay on walking'; }); }), false);
    await page.click('#draftsMenuBtn');
    var choosing = page.waitForEvent('filechooser');
    await page.click('#restoreBackupBtn');
    await (await choosing).setFiles(zip);
    var toast = page.locator('.wo-toast', { hasText: 'Restored' });
    await toast.waitFor();
    assert.match(await toast.innerText(), /^Restored \u201cEssay on walking\u201d with 1 card/);
    assert.equal(await page.locator('#editorContainer .wo-editable', { hasText: 'A first paragraph about the towpath' }).count(), 1, 'the draft is on the page');
    assert.equal(await page.locator('#draftsList', { hasText: 'Essay on walking' }).count(), 1, 'and in the Library');
    await page.click('#sourcesToggleBtn');
    assert.equal(await page.locator('.wo-source-card-line').innerText(), 'Solnit, Wanderlust (2000), p. 14');
    assert.equal(await page.locator('#sourcesPanel', { hasText: 'backup' }).count(), 0, 'the Sources tab has no backup line of its own now');

    await page.waitForFunction(function () { return /Walking keeps the body busy/.test(localStorage.getItem('writeon_docs_v1') || ''); });
    await page.reload();
    await page.waitForSelector('html[data-booted="true"] .wo-editable');
    assert.equal(await page.evaluate(function () { return window.WriteOnSourceCards.count(window.WriteOnApp.getDoc()); }), 1, 'kept through a reload');

    // The same .zip again: nothing twice. Then Undo is offered only by a restore that made something.
    await page.click('#draftsMenuBtn');
    await page.setInputFiles('#restoreBackupInput', zip);
    await page.locator('.wo-toast', { hasText: 'Everything in that backup is already here' }).waitFor();
    assert.deepEqual(empty.errors, []);
  } finally {
    await empty.context.close();
  }
});

test('at 390 by touch: a draft\'s .md and its .sources.json chosen together come back as one draft; Undo takes it away', async function () {
  var s = await open({ width: 390, height: 844 }, true);
  var page = s.page;
  try {
    var pair = await page.evaluate(function () {
      var doc = window.WriteOnCore.parseWorkingMarkdown('# The canal\n\nSlow water.\n');
      window.WriteOnSourceCards.add(doc, { excerpt: 'A city walked through is a city read.', page: '', note: 'Ending', sourceId: '', source: { title: 'Wanderlust', author: 'Solnit, Rebecca', year: '', url: '' } }, 1, window.WriteOnCore.nextId);
      return { md: window.WriteOnCore.serializeWorkingMarkdown(doc), sources: JSON.stringify(doc.meta.sourceCards) };
    });
    var count = await page.evaluate(function () { return window.WriteOnApp.getState().docs.length; });
    await page.tap('#draftsMenuBtn');
    await page.tap('#libraryMoreBtn'); // on a phone the two buttons are behind the head's "•••" (slice L1)
    assert.deepEqual(await footFaults(page, 44), [], 'both buttons are 44 px targets inside the Library');
    assert.equal(await sideways(page), 0);
    await page.setInputFiles('#restoreBackupInput', [
      { name: 'the-canal.md', mimeType: 'text/markdown', buffer: Buffer.from(pair.md) },
      { name: 'the-canal.sources.json', mimeType: 'application/json', buffer: Buffer.from(pair.sources) }
    ]);
    var toast = page.locator('.wo-toast', { hasText: 'Restored' });
    await toast.waitFor();
    assert.equal(await toast.evaluate(function (n) { return n.firstChild.textContent; }), 'Restored \u201cThe canal\u201d with 1 card');
    var box = await toast.boundingBox();
    assert.ok(box.x >= 0 && box.x + box.width <= 390, 'the message is on the screen');
    assert.equal(await page.evaluate(function () { return window.WriteOnApp.getDoc().title + ' ' + window.WriteOnSourceCards.count(window.WriteOnApp.getDoc()); }), 'The canal 1');
    await toast.locator('button', { hasText: 'Undo' }).tap();
    assert.equal(await page.evaluate(function () { return window.WriteOnApp.getState().docs.length; }), count);
    assert.equal(await page.evaluate(function () { return window.WriteOnApp.getDoc().title; }) === 'The canal', false);
    assert.deepEqual(s.errors, []);
  } finally {
    await s.context.close();
  }
});

/** Settings › Library & backup's two buttons: inside the dialog, on the screen, not on each other, large enough. */
function settingsFaults(page, least) {
  return page.evaluate(function (min) {
    var panel = document.getElementById('settingsPanel-drafts').getBoundingClientRect();
    var rects = ['settingsBackupBtn', 'settingsRestoreBtn'].map(function (id) { return document.getElementById(id).getBoundingClientRect(); });
    var faults = [];
    rects.forEach(function (r, i) {
      if (r.left < panel.left - 0.5 || r.right > panel.right + 0.5 || r.left < 0 || r.right > window.innerWidth || r.bottom > window.innerHeight) faults.push('outside ' + i);
      if (r.width < min || r.height < min) faults.push('small ' + i + ': ' + Math.round(r.width) + ' by ' + Math.round(r.height));
    });
    var a = rects[0];
    var b = rects[1];
    if (b.left < a.right && b.right > a.left && b.top < a.bottom && b.bottom > a.top) faults.push('overlap');
    var size = function (id) { return getComputedStyle(document.getElementById(id)).fontSize; };
    if (size('settingsRestoreBtn') !== size('settingsBackupBtn')) faults.push('another text size');
    return faults;
  }, least);
}

// Slice Q8: the same control in Settings › Library & backup, at a desk and on a phone.
[
  { name: 'at 1440', viewport: { width: 1440, height: 900 }, touch: false, least: 20 },
  { name: 'at 390 by touch', viewport: { width: 390, height: 844 }, touch: true, least: 44 }
].forEach(function (c) {
  test(c.name + ': Settings \u203a Library & backup restores as the Library does; a closed picker leaves Settings open, a restore closes it', async function () {
    var s = await open(c.viewport, c.touch);
    var page = s.page;
    var press = function (selector) { return c.touch ? page.tap(selector) : page.click(selector); };
    try {
      var count = await page.evaluate(function () { return window.WriteOnApp.getState().docs.length; });
      if (c.touch) {
        await press('#mobileMoreBtn');
        await press('#mobileSettingsBtn');
        assert.equal(await page.isVisible('#settingsRestoreBtn'), false, 'a phone opens Settings on its list of sections');
      } else {
        await press('#settingsBtn');
      }
      await press('#settingsTab-drafts');
      assert.equal(await page.locator('#settingsRestoreBtn').innerText(), 'Restore from a backup\u2026');
      assert.deepEqual(await settingsFaults(page, c.least), []);
      for (var step = 1; step <= 2; step += 1) { // and at the largest text
        await page.evaluate(function (px) { document.documentElement.style.setProperty('--wo-chrome-step', px + 'px'); }, step);
        assert.deepEqual(await settingsFaults(page, c.least), [], 'text size step ' + step);
      }
      await page.evaluate(function () { document.documentElement.style.removeProperty('--wo-chrome-step'); });
      assert.equal(await sideways(page), 0);

      var choosing = page.waitForEvent('filechooser');
      await press('#settingsRestoreBtn');
      var chooser = await choosing;
      assert.equal(chooser.isMultiple(), true);
      await chooser.setFiles([]); // the picker closed with nothing chosen
      await page.evaluate(function () { document.getElementById('restoreBackupInput').dispatchEvent(new Event('cancel')); });
      assert.equal(await page.isVisible('#settingsRestoreBtn'), true, 'Settings stays');
      assert.equal(await page.evaluate(function () { return window.WriteOnApp.getState().docs.length; }), count);

      choosing = page.waitForEvent('filechooser');
      await press('#settingsRestoreBtn');
      await (await choosing).setFiles([
        { name: 'the-weir.md', mimeType: 'text/markdown', buffer: Buffer.from('# The weir\n\nWhite water under the footbridge.\n') }
      ]);
      var toast = page.locator('.wo-toast', { hasText: 'Restored' });
      await toast.waitFor();
      assert.equal(await toast.evaluate(function (n) { return n.firstChild.textContent; }), 'Restored \u201cThe weir\u201d');
      assert.equal(await page.isVisible('#settingsModal'), false, 'Settings has closed');
      assert.equal(await page.locator('#editorContainer .wo-editable', { hasText: 'White water under the footbridge' }).isVisible(), true, 'the restored draft is seen');
      var box = await toast.boundingBox();
      assert.ok(box.x >= 0 && box.x + box.width <= c.viewport.width, 'the message is on the screen');
      await press('.wo-toast button');
      assert.equal(await page.evaluate(function () { return window.WriteOnApp.getState().docs.length; }), count, 'Undo takes it back');
      assert.deepEqual(s.errors, []);
    } finally {
      await s.context.close();
    }
  });
});

test('at 390 by touch: the bar\'s button is named for the tab last open and opens on it, through a reload, in every theme', async function () {
  var s = await open({ width: 390, height: 844 }, true);
  var page = s.page;
  var button = page.locator('#mobileBarOverflowBtn');
  /** The bar's five slots: each holds its words, inside the bar, none on another. */
  function barFaults() {
    return page.evaluate(function () {
      var bar = document.getElementById('mobileBar');
      var edge = bar.getBoundingClientRect();
      var slots = Array.prototype.filter.call(bar.querySelectorAll('button'), function (b) { return b.getBoundingClientRect().width > 0; });
      var faults = slots.length === 5 ? [] : ['slots: ' + slots.length];
      slots.forEach(function (b, i) {
        var r = b.getBoundingClientRect();
        var name = b.textContent.trim();
        if (b.scrollWidth > b.clientWidth + 1) faults.push(name + ' is cut');
        if (r.left < edge.left - 0.5 || r.right > edge.right + 0.5) faults.push(name + ' is outside the bar');
        if (r.width < 44 || r.height < 44) faults.push(name + ' is small');
        if (i && r.left < slots[i - 1].getBoundingClientRect().right - 0.5) faults.push(name + ' overlaps');
      });
      return faults;
    });
  }
  try {
    assert.equal(await button.innerText(), 'Overflow');
    await button.tap();
    assert.equal(await page.locator('#overflowInput').isVisible(), true);
    await page.tap('#sourcesTab');
    assert.equal(await button.innerText(), 'Sources', 'the name follows the tab');
    await page.tap('#closeOverflowBtn');
    assert.equal(await button.innerText(), 'Sources');
    assert.equal(await page.getByRole('button', { name: 'Sources', exact: true }).and(button).count(), 1, 'its accessible name is its word');

    await page.waitForFunction(function () { return /"panelTab":"sources"/.test(localStorage.getItem('writeon_settings_v1') || ''); });
    await page.reload();
    await page.waitForSelector('html[data-booted="true"] .wo-editable');
    assert.equal(await button.innerText(), 'Sources', 'kept on this device');
    await button.tap();
    assert.equal(await page.locator('#sourcesTab').getAttribute('aria-selected'), 'true', 'it opens on the tab it names');
    await page.tap('#closeOverflowBtn');

    var themes = await page.evaluate(function () {
      return Array.prototype.map.call(document.querySelectorAll('#settingTheme input'), function (n) { return n.value; });
    });
    assert.ok(themes.length >= 4 && themes.indexOf('jason-midnight') !== -1, themes.join(' '));
    var names = ['Sources', 'Overflow'];
    for (var n = 0; n < names.length; n += 1) {
      for (var i = 0; i < themes.length; i += 1) {
        await page.evaluate(function (t) { document.querySelector('#settingTheme input[value="' + t + '"]').click(); }, themes[i]);
        await lookSettled(page); // the theme is set a frame late
        assert.equal(await button.innerText(), names[n]);
        assert.deepEqual(await barFaults(), [], themes[i] + ' with ' + names[n]);
        assert.equal(await sideways(page), 0, themes[i]);
      }
      await button.tap();
      await page.tap('#overflowTab');
      await page.tap('#closeOverflowBtn');
    }
    assert.deepEqual(s.errors, []);
  } finally {
    await s.context.close();
  }
});
