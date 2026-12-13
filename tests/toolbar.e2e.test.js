'use strict';

// The toolbar grouped by job (slice 3 of docs/reviews/2026-12-11-ui-slices.md), in jsdom: the
// Tools menu reaches each tool and closes, File holds only file work, and the word pill fills
// towards the target. Layout and order are checked in Chromium (tests/browser.journey.test.js).
var test = require('node:test');
var assert = require('node:assert/strict');
var appDom = require('./helpers/app-dom.js');

function open(beforeParse) {
  var dom = appDom.openApp({
    beforeParse: function (win) {
      appDom.stubBrowserServices(win);
      if (beforeParse) beforeParse(win);
    }
  });
  var win = dom.window;
  return { dom: dom, win: win, doc: win.document, App: win.WriteOnApp };
}

function shown(doc, id) {
  var node = doc.getElementById(id);
  return Boolean(node) && !node.closest('.wo-hidden');
}

function chooseTool(ctx, itemId) {
  ctx.doc.getElementById('toolsMenuBtn').click();
  assert.ok(shown(ctx.doc, 'toolsMenu'), 'Tools opens its menu');
  assert.equal(ctx.doc.getElementById('toolsMenuBtn').getAttribute('aria-expanded'), 'true');
  ctx.doc.getElementById(itemId).click();
  assert.ok(!shown(ctx.doc, 'toolsMenu'), itemId + ' closes the Tools menu');
  assert.equal(ctx.doc.getElementById('toolsMenuBtn').getAttribute('aria-expanded'), 'false');
}

function itemLabels(menu) {
  return Array.prototype.map.call(menu.querySelectorAll('.wo-menu-item > span:first-child'), function (n) {
    return n.textContent.replace(/\s+/g, ' ').trim();
  });
}

test('Tools lists its tools by plain name first, brand name second', async function () {
  var ctx = open();
  assert.deepEqual(itemLabels(ctx.doc.getElementById('toolsMenu')), [
    'Outline & reorder Spine',
    'Read aloud Spoken Ear',
    'Read from here', // writing help item 7
    'Chain calendar…', // shown only with the chain calendar on (Keep writing K2)
    'Sprint…', // shown only with sprints on (Keep writing K3)
    'Give me a starter…', // shown only with the starter on (Keep writing K6)
    'Image…',
    'Equation',
    'Format typography',
    'Full screen',
    'Find…',
    'Replace…'
  ]);
  assert.match(ctx.doc.getElementById('spineViewBtn').title, /^Outline & reorder/);
  assert.match(ctx.doc.getElementById('earPassBtn').title, /^Read aloud/);
  assert.match(ctx.doc.getElementById('labToggleBtn').title, /^Lab: /);
  assert.match(ctx.doc.getElementById('chromeToggleBtn').title, /^Focus mode/);
  await appDom.closeApp(ctx.dom);
});

test('each Tools item closes the menu and reaches its tool', async function () {
  var ctx = open();
  chooseTool(ctx, 'spineViewBtn');
  assert.equal(ctx.App.getState().spineView, true, 'Outline & reorder opens the Spine view');
  chooseTool(ctx, 'spineViewBtn');
  assert.equal(ctx.App.getState().spineView, false, 'and closes it again');

  var picked = 0;
  ctx.doc.getElementById('imageFileInput').click = function () { picked += 1; };
  chooseTool(ctx, 'insertImageBtn');
  assert.equal(picked, 1, 'Image asks for a picture');

  var para = ctx.App.getDoc().blocks.filter(function (b) { return b.type === 'p'; })[0];
  ctx.App.getState().activeBlockId = para.id;
  var before = JSON.stringify(ctx.App.getDoc().blocks);
  chooseTool(ctx, 'insertMathBtn');
  assert.notEqual(JSON.stringify(ctx.App.getDoc().blocks), before, 'Equation inserts an equation');
  assert.ok(shown(ctx.doc, 'mathPopover'), 'and leaves its editor open');

  chooseTool(ctx, 'menuFormatTypography');
  chooseTool(ctx, 'earPassBtn');
  await appDom.closeApp(ctx.dom);
});

test('Tools opens from the keyboard and Escape returns to its button', async function () {
  var ctx = open();
  var btn = ctx.doc.getElementById('toolsMenuBtn');
  btn.focus();
  btn.dispatchEvent(new ctx.win.KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true }));
  assert.ok(shown(ctx.doc, 'toolsMenu'));
  assert.equal(ctx.doc.activeElement.id, 'spineViewBtn');
  ctx.doc.activeElement.dispatchEvent(new ctx.win.KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
  assert.ok(!shown(ctx.doc, 'toolsMenu'));
  assert.equal(ctx.doc.activeElement.id, 'toolsMenuBtn');
  await appDom.closeApp(ctx.dom);
});

function visibleFileItems(doc) {
  return Array.prototype.filter.call(doc.querySelectorAll('#fileMenu .wo-menu-item'), function (n) {
    return !n.parentElement.closest('.wo-hidden:not(#fileMenu)');
  }).map(function (n) { return n.id; });
}

test('File holds only open, save, save as and export, without a share sheet', async function () {
  var ctx = open(function (win) { delete win.navigator.share; });
  assert.deepEqual(visibleFileItems(ctx.doc), [
    'menuOpenMd', 'menuSaveMd', 'menuSaveMdAs',
    'menuExportCleanMd', 'menuCopyCleanMd', 'menuExportDocx', 'menuExportLatex',
      'menuExportTufteBook', 'menuExportTufteHandout', 'menuExportHtml'
  ]);
  assert.equal(ctx.doc.getElementById('menuPublish'), null, 'Publish is the toolbar button, not a File item');
  await appDom.closeApp(ctx.dom);
});

test('File offers the share items where the system share sheet exists', async function () {
  var ctx = open(function (win) {
    Object.defineProperty(win.navigator, 'share', { configurable: true, value: async function () {} });
  });
  var ids = visibleFileItems(ctx.doc);
  assert.deepEqual(ids.slice(-2), ['menuShareCleanMd', 'menuShareDocx']);
  await appDom.closeApp(ctx.dom);
});

test('the word pill fills its meter towards the target', async function () {
  var ctx = open();
  var input = ctx.doc.getElementById('targetWordsInput');
  assert.ok(!shown(ctx.doc, 'wordMeter'), 'no meter without a target');
  assert.match(ctx.doc.getElementById('statsSummaryText').textContent, /^\d+ words?$/);
  input.value = '450';
  input.dispatchEvent(new ctx.win.Event('input', { bubbles: true }));
  var words = Number(ctx.doc.getElementById('statActiveWords').textContent);
  assert.ok(shown(ctx.doc, 'wordMeter'), 'the meter shows with a target');
  assert.equal(ctx.doc.getElementById('wordTargetText').textContent, 'of 450');
  var fill = parseFloat(ctx.doc.getElementById('wordMeterFill').style.width);
  assert.ok(Math.abs(fill - Math.min(100, words / 450 * 100)) < 0.1, 'fill ' + fill + '% for ' + words + ' words');
  input.value = '5';
  input.dispatchEvent(new ctx.win.Event('input', { bubbles: true }));
  assert.equal(ctx.doc.getElementById('wordMeterFill').style.width, '100%');
  assert.ok(ctx.doc.getElementById('wordMeter').classList.contains('is-over'));
  await appDom.closeApp(ctx.dom);
});

test('the save status carries its tick once saved, and loses it while saving', async function () {
  var ctx = open();
  var status = ctx.doc.getElementById('saveStatus');
  ctx.doc.getElementById('docTitleInput').value = 'A new title';
  ctx.doc.getElementById('docTitleInput').dispatchEvent(new ctx.win.Event('input', { bubbles: true }));
  assert.ok(!status.classList.contains('is-saved'), 'no tick while saving');
  await new Promise(function (resolve) { setTimeout(resolve, 400); });
  assert.ok(status.classList.contains('is-saved'), 'a tick once saved: ' + status.textContent);
  await appDom.closeApp(ctx.dom);
});
