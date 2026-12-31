'use strict';

// The first launch's line and the sample it opens (removal 20 of the cut, docs/CUT.md), in real
// Chromium. In every theme, at 1366 (a mouse), 1180 × 820, 820 × 1180 and 390 × 844 (touch): the line
// reads at 4.5:1 or more, the sample opens from it with nothing scrolling sideways, and in Edits
// nothing in it is under 4.5:1. By touch its takes open under a finger, its words ghost and a
// paragraph sweeps to Overflow. Offline the Lab and an export work. Opened as a file, its figure
// opens in the drawing place from its own scene. On the hosted app: an invitation first, then the
// line; the untouched sample stays on the device, and one written in reaches the other device.
// These pages are real first launches. Each feature on the sample: sample-draft.e2e.test.js.
var test = require('node:test');
var assert = require('node:assert/strict');
var pathToFileURL = require('node:url').pathToFileURL;
var kit = require('./helpers/chromium.js');
var runInvite = require('../server/invite.js').run;

var app = kit.staticPage({ firstRun: true });
var hosted = kit.hostedApp({ firstRun: true });

var TITLE = 'Leave the Bread Alone';
var THEMES = ['tock-light', 'tock-dark', 'gwilym-light', 'gwilym-dark'];
var SIZES = [
  { name: '1366', viewport: { width: 1366, height: 768 }, touch: false },
  { name: '1180 × 820', viewport: { width: 1180, height: 820 }, touch: true },
  { name: '820 × 1180', viewport: { width: 820, height: 1180 }, touch: true },
  { name: '390 × 844', viewport: { width: 390, height: 844 }, touch: true }
];

async function firstLaunch(theme, size, url) {
  var context = await app.browser.newContext({ viewport: size.viewport, hasTouch: size.touch, isMobile: size.touch });
  await context.addInitScript(function (t) {
    if (!localStorage.getItem('writeon_settings_v1')) localStorage.setItem('writeon_settings_v1', JSON.stringify({ theme: t }));
  }, theme);
  var page = await context.newPage();
  var errors = [];
  page.on('pageerror', function (err) { errors.push(err.message); });
  await page.goto(url || app.baseUrl);
  await page.waitForSelector('#startOffer:not(.wo-hidden)');
  return { context: context, page: page, errors: errors, press: function (sel) { return size.touch ? page.tap(sel) : page.click(sel); } };
}

function settled(page) {
  return page.waitForFunction(function () { return document.getAnimations().every(function (a) { return a.playState !== 'running'; }); });
}

/** What is under 4.5:1 among the words in `root`, ghosted ones apart (faint is what a ghost looks like). */
function tooFaint(page, root) {
  return page.evaluate(function (sel) {
    function rgba(c) { return (c.match(/[\d.]+/g) || []).map(Number); }
    function lum(c) {
      return c.slice(0, 3).map(function (v) { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); })
        .reduce(function (sum, v, i) { return sum + v * [0.2126, 0.7152, 0.0722][i]; }, 0);
    }
    function alphaOf(c) { return c.length > 3 ? c[3] : 1; }
    function over(top, alpha, under) { return [0, 1, 2].map(function (i) { return top[i] * alpha + under[i] * (1 - alpha); }); }
    function background(node) {
      var layers = [];
      for (var n = node; n; n = n.parentElement) layers.push(rgba(getComputedStyle(n).backgroundColor));
      return layers.reduceRight(function (under, c) { return over(c, alphaOf(c), under); }, [255, 255, 255]);
    }
    function opacity(node) { var o = 1; for (var n = node; n; n = n.parentElement) o *= Number(getComputedStyle(n).opacity); return o; }
    var low = [];
    var read = 0;
    var walker = document.createTreeWalker(document.querySelector(sel), 4);
    for (var n = walker.nextNode(); n; n = walker.nextNode()) {
      var holder = n.parentElement;
      if (!n.nodeValue.trim() || !holder.checkVisibility() || holder.closest('.wo-ghost, .is-ghosted, .wo-gutter')) continue;
      if (sel === '#editorContainer' && !holder.closest('.wo-editable')) continue;
      var ink = rgba(getComputedStyle(holder).color);
      var paper = background(holder);
      var x = lum(over(ink, alphaOf(ink) * opacity(holder), paper)), y = lum(paper);
      var ratio = (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
      read += 1;
      if (ratio < 4.5) low.push(ratio.toFixed(2) + ' ' + holder.className + ': ' + n.nodeValue.trim().slice(0, 30));
    }
    return { low: low, read: read };
  }, root);
}

function sideways(page) {
  return page.evaluate(function () { return document.documentElement.scrollWidth > window.innerWidth; });
}

/** "Choose Edits, at the top of the window or under More": wherever this width has it. */
async function chooseEdits(s) {
  if (!await s.page.isVisible('#viewModeSwitch')) await s.press('#mobileMoreBtn');
  await s.press('[data-mode="edits"]:visible');
  await s.page.waitForFunction(function () { return window.WriteOnApp.getViewMode() === 'edits'; });
  if (await s.page.isVisible('#mobileActions')) await s.press('#mobileMoreBtn');
}

SIZES.forEach(function (size) {
  test('at ' + size.name + ', in every theme, the line is readable and opens the sample; in Edits its takes show and nothing is too faint', async function () {
    for (var theme of THEMES) {
      var s = await firstLaunch(theme, size);
      try {
        var where = theme + ' at ' + size.name;
        await settled(s.page);
        var line = await tooFaint(s.page, '#startOffer');
        assert.deepEqual([line.low, line.read], [[], 3], where + ': the line');
        await s.press('#startOfferSampleBtn');
        assert.equal(await s.page.inputValue('#docTitleInput'), TITLE, where);
        assert.equal(await s.page.evaluate(function () { return window.WriteOnApp.getViewMode(); }), 'write', where);
        assert.equal(await sideways(s.page), false, where);
        await chooseEdits(s);
        await settled(s.page);
        assert.equal(await s.page.locator('#editorContainer .wo-alt').count(), 5, where);
        assert.ok(await s.page.locator('#editorContainer .wo-inline-image img').evaluate(function (img) { return img.complete && img.naturalWidth > 0; }), where + ': its figure is drawn');
        var look = await tooFaint(s.page, '#editorContainer');
        assert.ok(look.read > 60, where + ': the words were read, ' + look.read);
        assert.deepEqual(look.low, [], where + ': under 4.5:1');
        assert.equal(await sideways(s.page), false, where + ', in Edits');
        assert.deepEqual(s.errors, []);
      } finally {
        await s.context.close();
      }
    }
  });
});

/** The middle of the first visible `selector` holding `text`, brought into sight. */
function middleOf(page, selector, text) {
  return page.evaluate(function (a) {
    var node = Array.prototype.filter.call(document.querySelectorAll(a.selector), function (n) { return n.textContent.indexOf(a.text) !== -1 && n.checkVisibility(); })[0];
    node.scrollIntoView({ block: 'center' });
    var r = node.getClientRects()[0];
    return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
  }, { selector: selector, text: text });
}

function markdown(page) {
  return page.evaluate(function () { return window.WriteOnCore.serializeWorkingMarkdown(window.WriteOnApp.getDoc(), { omitImagePayloads: true }); });
}

[SIZES[2], SIZES[3]].forEach(function (size) {
  test('by touch at ' + size.name + ', a tap opens a take, selected words ghost and a paragraph sweeps to Overflow', async function () {
    var s = await firstLaunch('tock-light', size);
    var page = s.page;
    try {
      await s.press('#startOfferSampleBtn');
      await chooseEdits(s);
      var take = await middleOf(page, '#editorContainer .wo-alt', 'arguing with');
      await page.touchscreen.tap(take.x, take.y);
      await page.waitForSelector('#altPopover:not(.wo-hidden)');
      await page.tap('#altOptionsList .wo-alt-option-row:not(.is-active) .wo-alt-radio');
      await page.waitForFunction(function () { return /one I haven’t settled/.test(document.getElementById('editorContainer').textContent); });
      await page.keyboard.press('Escape');

      await page.evaluate(function () {
        var words = 'Kneading hurries that along';
        var editable = Array.prototype.filter.call(document.querySelectorAll('.wo-editable'), function (e) { return e.textContent.indexOf(words) !== -1; })[0];
        editable.scrollIntoView({ block: 'center' });
        editable.focus();
        var walker = document.createTreeWalker(editable, 4);
        var node = walker.nextNode();
        while (node.nodeValue.indexOf(words) === -1) node = walker.nextNode();
        window.getSelection().setBaseAndExtent(node, node.nodeValue.indexOf(words), node, node.nodeValue.indexOf(words) + words.length);
      });
      await page.waitForSelector('#selectionToolbar:not(.wo-hidden)');
      assert.equal((await page.textContent('#selAltBtn')).trim(), '+ Take');
      await page.tap('#selGhostBtn');
      await page.waitForFunction(function () { return /\{~~Kneading hurries that along~~\}/.test(JSON.stringify(window.WriteOnApp.getDoc().blocks)); });

      var gutter = await page.evaluate(function () {
        var block = Array.prototype.filter.call(document.querySelectorAll('.wo-block'), function (b) { return /A page you wrote today/.test(b.textContent); })[0];
        block.scrollIntoView({ block: 'center' });
        var r = block.querySelector('.wo-gutter-btn').getBoundingClientRect();
        return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
      });
      await page.touchscreen.tap(gutter.x, gutter.y);
      await page.waitForSelector('#blockMenu:not(.wo-hidden)');
      assert.equal((await page.textContent('#blkSweepOverflowBtn')).trim(), 'Sweep to Overflow');
      await page.tap('#blkSweepOverflowBtn');
      await page.waitForFunction(function () { return window.WriteOnApp.getDoc().overflow.length === 3; });
      assert.deepEqual(s.errors, []);
    } finally {
      await s.context.close();
    }
  });
});

test('offline, the Lab marks the winding paragraph, File\'s menu opens over the Lab, and Markdown, Word and LaTeX come out', async function () {
  var s = await firstLaunch('tock-light', SIZES[0]);
  var page = s.page;
  try {
    await s.context.setOffline(true);
    await page.click('#startOfferSampleBtn');
    await page.click('#labToggleBtn');
    await page.waitForSelector('#labDrawer:not(.wo-hidden)');
    assert.ok(await page.evaluate(function () {
      var App = window.WriteOnApp;
      var winding = App.getDoc().blocks.filter(function (b) { return /^In order to/.test(b.variants[0]); })[0].id;
      return App.getState().labReport.findings.filter(function (f) { return f.blockId === winding; }).length;
    }) > 3);
    await page.click('#fileMenuBtn');
    await page.click('#menuExportCleanMd');
    await page.waitForSelector('#preflightModal:not(.wo-hidden)');
    await page.click('#preflightGoBtn');
    await page.waitForFunction(function () { return window.WriteOnApp.getLastExport(); });
    var out = await page.evaluate(function () { return window.WriteOnApp.getLastExport(); });
    assert.equal(out.kind, 'clean-md');
    assert.doesNotMatch(out.data.replace(/```text[\s\S]*?```/, ''), /\|\||~~\}|:::/, 'no mark of a take or a ghost but the one it shows as code');
    // Word and LaTeX take the figure as a picture, drawn here with no network.
    for (var made of [['#menuExportDocx', 'docx'], ['#menuExportLatex', 'tex']]) {
      await page.click('#fileMenuBtn');
      await page.click(made[0]);
      await page.waitForSelector('#preflightModal:not(.wo-hidden)');
      await page.click('#preflightGoBtn');
      await page.waitForFunction(function (kind) { return window.WriteOnApp.getLastExport().kind === kind; }, made[1]);
    }
    assert.deepEqual(s.errors, []);
  } finally {
    await s.context.close();
  }
});

test('its figure opens in the drawing place from its own scene, and drawn again it is no longer the untouched sample', async function () {
  var s = await firstLaunch('tock-light', SIZES[0], pathToFileURL(kit.HTML).href);
  var page = s.page;
  try {
    await page.click('#startOfferSampleBtn');
    function untouched() { return page.evaluate(function () { return window.WriteOnWelcome.untouched(window.WriteOnApp.getDoc()); }); }
    assert.equal(await untouched(), true);
    var text = await markdown(page);
    await page.click('#editorContainer .wo-inline-image');
    await page.click('#imgEditDrawingBtn');
    await page.waitForSelector('#drawingHost canvas.interactive');
    await page.waitForFunction(function () { return document.querySelector('#drawingHost canvas.interactive').getAttribute('aria-label'); });
    await page.keyboard.press('r');
    await page.mouse.move(900, 400);
    await page.mouse.down();
    await page.mouse.move(980, 460, { steps: 5 });
    await page.mouse.up();
    await page.click('#drawingHost [data-wo-drawing="done"]');
    await page.waitForSelector('#drawingView', { state: 'hidden' });
    var types = await page.evaluate(function () {
      return window.WriteOnDrawing.sceneOf(window.WriteOnDrawings.svgOf(window.WriteOnApp.getDoc().meta.images['two-doughs'].dataUri))
        .then(function (scene) { return scene.elements.map(function (e) { return e.type; }); });
    });
    assert.deepEqual(types, ['line', 'line', 'line', 'rectangle'], 'its axes and two curves, and the box just drawn');
    assert.equal(await markdown(page), text, 'not a word changed');
    assert.equal(await untouched(), false);
    assert.deepEqual(s.errors, []);
  } finally {
    await s.context.close();
  }
});

function syncNow(d) {
  return d.page.evaluate(function () { return window.WriteOnApp.syncNow().then(function (run) { return run && run.status; }); });
}

function titles(d) {
  return d.page.evaluate(function () { return window.WriteOnApp.getState().docs.map(function (doc) { return doc.title; }); });
}

test('hosted: the line waits for an invitation; the untouched sample is not in the account; written in, it reaches a second device, which is offered its own until its drafts arrive', async function () {
  var laptop = await kit.watched(hosted.browser, hosted.origin, { passkeys: true });
  await laptop.page.goto(runInvite(hosted.env, ['--admin'], function () {}).url);
  await laptop.page.waitForSelector('[data-account-view="register"]:not(.wo-hidden)');
  assert.equal(await laptop.page.isHidden('#startOffer'), true, 'nothing under the join form');
  await laptop.page.fill('#accountName', 'Writer');
  await laptop.page.click('#accountRegisterBtn');
  await laptop.page.waitForSelector('[data-account-view="codes"]:not(.wo-hidden)');
  await laptop.page.click('#accountCodesDoneBtn');
  await laptop.page.click('#closeSettingsBtn');
  await laptop.page.waitForSelector('#startOffer:not(.wo-hidden)');
  await laptop.page.click('#startOfferSampleBtn');
  assert.equal(await laptop.page.inputValue('#docTitleInput'), TITLE);
  assert.equal(await syncNow(laptop), 'ok');
  function inAccount() { return laptop.page.evaluate(function () { return fetch('/api/drafts').then(function (r) { return r.json(); }).then(function (a) { return JSON.stringify(a); }); }); }
  assert.doesNotMatch(await inAccount(), /Bread/, 'opened and read, it stays on this device');

  await laptop.page.click('#editorContainer .wo-block:nth-child(1) .wo-editable');
  await laptop.page.keyboard.press('End');
  await laptop.page.keyboard.type(', Mostly');
  await laptop.page.waitForTimeout(400);
  assert.equal(await syncNow(laptop), 'ok');

  // A second device, signed in, with nothing stored yet: a first launch there too, until the drafts arrive.
  var cookies = (await laptop.context.storageState()).cookies;
  var tablet = await kit.watched(hosted.browser, hosted.origin, { context: { storageState: { cookies: cookies, origins: [] } } });
  var letDraftsThrough;
  var held = new Promise(function (resolve) { letDraftsThrough = resolve; });
  await tablet.page.route(/\/api\/drafts/, async function (route) { await held; await route.continue(); });
  await tablet.page.goto(hosted.origin + '/');
  await tablet.page.waitForSelector('#startOffer:not(.wo-hidden)');
  letDraftsThrough();
  await tablet.page.waitForFunction(function (t) { return window.WriteOnApp.getState().docs.some(function (d) { return d.title === t; }); }, TITLE + ', Mostly');
  await tablet.page.waitForSelector('#startOffer', { state: 'hidden' });
  assert.ok((await titles(tablet)).indexOf(TITLE) !== -1, 'its own untouched sample is still here');
  assert.equal(await syncNow(tablet), 'ok');
  assert.equal(await syncNow(laptop), 'ok');
  assert.equal((await titles(laptop)).filter(function (t) { return t.indexOf(TITLE) === 0; }).length, 1, 'and was not sent to the laptop');
  [laptop, tablet].forEach(function (d) { assert.deepEqual(d.seen.problems, []); });
  await Promise.all([laptop.context.close(), tablet.context.close()]);
});
