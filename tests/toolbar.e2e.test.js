'use strict';

// The toolbar grouped by job (slice 3 of docs/reviews/2026-12-11-ui-slices.md), in jsdom: the
// Tools menu reaches each tool and closes, File holds only file work, and the word pill fills
// towards the target. Layout and order are checked in Chromium (tests/browser.journey.test.js).
var test = require('node:test');
var assert = require('node:assert/strict');
var appDom = require('./helpers/app-dom.js');

function open(beforeParse) {
  return appDom.open({ beforeParse: beforeParse });
}

function chooseTool(ctx, itemId) {
  ctx.doc.getElementById('toolsMenuBtn').click();
  assert.ok(appDom.shown(ctx, 'toolsMenu'), 'Tools opens its menu');
  assert.equal(ctx.doc.getElementById('toolsMenuBtn').getAttribute('aria-expanded'), 'true');
  ctx.doc.getElementById(itemId).click();
  assert.ok(!appDom.shown(ctx, 'toolsMenu'), itemId + ' closes the Tools menu');
  assert.equal(ctx.doc.getElementById('toolsMenuBtn').getAttribute('aria-expanded'), 'false');
}

function itemLabels(menu) {
  return Array.prototype.map.call(menu.querySelectorAll('.wo-menu-item > span:first-child'), function (n) {
    return n.textContent.replace(/\s+/g, ' ').trim();
  });
}

test('Tools lists its tools by plain name, with no brand names (DR4)', async function () {
  var ctx = open();
  assert.deepEqual(itemLabels(ctx.doc.getElementById('toolsMenu')), [
    'Outline & reorder', // the Spine view, unchanged; its brand tag gone (DR4)
    'Paragraph notes', // writing help item 10: beside the page; was "Outline panel" (DR4)
    'Board…', // the Board (ADR 0052)
    'Read aloud',
    'Read from here', // writing help item 7
    'Time-Lapse', // slice U1: findable beyond the word count's button
    'Chain calendar…', // shown only with the chain calendar on (Keep writing K2)
    'Sprint…', // shown only with sprints on (Keep writing K3)
    'Give me a starter…', // shown only with the starter on (Keep writing K6)
    'Image…',
    'Equation',
    'Drawing…',
    'Table',
    'Citation…',
    'References…',
    'Format typography',
    'Full screen',
    'Find…',
    'Replace…',
    'Tour of the controls',
    'Tutorial draft'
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
  assert.ok(appDom.shown(ctx, 'mathPopover'), 'and leaves its editor open');

  chooseTool(ctx, 'menuFormatTypography');
  chooseTool(ctx, 'earPassBtn');
  await appDom.closeApp(ctx.dom);
});

test('Tools opens from the keyboard and Escape returns to its button', async function () {
  var ctx = open();
  var btn = ctx.doc.getElementById('toolsMenuBtn');
  btn.focus();
  btn.dispatchEvent(new ctx.win.KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true }));
  assert.ok(appDom.shown(ctx, 'toolsMenu'));
  assert.equal(ctx.doc.activeElement.id, 'spineViewBtn');
  ctx.doc.activeElement.dispatchEvent(new ctx.win.KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
  assert.ok(!appDom.shown(ctx, 'toolsMenu'));
  assert.equal(ctx.doc.activeElement.id, 'toolsMenuBtn');
  await appDom.closeApp(ctx.dom);
});

function visibleFileItems(doc) {
  return Array.prototype.filter.call(doc.querySelectorAll('#fileMenu .wo-menu-item'), function (n) {
    return !n.closest('.wo-hidden:not(#fileMenu)');
  }).map(function (n) { return n.id; });
}

test('File holds only open, save, save as and export, without a share sheet', async function () {
  var ctx = open(function (win) { delete win.navigator.share; });
  assert.deepEqual(visibleFileItems(ctx.doc), [
    'menuOpenMd', 'menuSaveMd', 'menuSaveMdAs', 'menuCopyLink',
    'menuExportCleanMd', 'menuCopyCleanMd', 'menuCopyLinkedin', 'menuCopyHtml', 'menuExportDocx', 'menuExportLatex',
      'menuExportTufteBook', 'menuExportTufteHandout', 'menuExportHtml', 'menuExportCritic'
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
  assert.ok(!appDom.shown(ctx, 'wordMeter'), 'no meter without a target');
  assert.match(ctx.doc.getElementById('statsSummaryText').textContent, /^\d+ words?$/);
  input.value = '450';
  input.dispatchEvent(new ctx.win.Event('input', { bubbles: true }));
  var words = Number(ctx.doc.getElementById('statActiveWords').textContent);
  assert.ok(appDom.shown(ctx, 'wordMeter'), 'the meter shows with a target');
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

// Slice U1 (issue #21): a calmer top bar.
function typeInto(ctx, editable, text) {
  editable.textContent = text;
  editable.dispatchEvent(new ctx.win.InputEvent('input', { bubbles: true, inputType: 'insertText' }));
}
function wait(ms) { return new Promise(function (resolve) { setTimeout(resolve, ms); }); }

test('the save status stays calm while typing, keeps its words, and comes forward when a save fails', async function () {
  var ctx = open();
  var status = ctx.doc.getElementById('saveStatus');
  var p = ctx.doc.querySelector('.wo-block[data-type="p"] .wo-editable');
  typeInto(ctx, p, 'A first sentence.');
  assert.equal(status.textContent, 'Saving…');
  assert.equal(status.classList.contains('is-needs'), false, 'saving is calm');
  await wait(260);
  assert.equal(status.textContent, 'Saved just now');
  assert.equal(status.classList.contains('is-needs'), false, 'saved is calm too');
  assert.equal(status.getAttribute('aria-live'), 'polite', 'its words are still read out');

  ctx.win.Storage.prototype.setItem = function () { throw new Error('full'); };
  ctx.win.indexedDB = undefined;
  typeInto(ctx, p, 'A second sentence.');
  await wait(260);
  assert.match(status.textContent, /Save failed/);
  assert.equal(status.classList.contains('is-needs'), true, 'a failed save comes forward');
  assert.equal(status.getAttribute('data-act'), 'retry');
  await appDom.closeApp(ctx.dom);
});

test('Time-Lapse opens from the Tools menu and the command palette, and still from the word count', async function () {
  var ctx = open();
  assert.ok(itemLabels(ctx.doc.getElementById('toolsMenu')).indexOf('Time-Lapse') !== -1);
  chooseTool(ctx, 'menuTimelapse');
  assert.ok(appDom.shown(ctx, 'timelapseBar'), 'Tools opens Time-Lapse');
  ctx.doc.getElementById('timelapseCloseBtn').click();
  assert.ok(!appDom.shown(ctx, 'timelapseBar'));
  ctx.App.runCommand(ctx.win.WriteOnCommands.COMMANDS.filter(function (c) { return c.id === 'tools.timelapse'; })[0]);
  assert.ok(appDom.shown(ctx, 'timelapseBar'), 'so does its command');
  ctx.doc.getElementById('timelapseCloseBtn').click();
  ctx.doc.getElementById('openTimelapseBtn').click();
  assert.ok(appDom.shown(ctx, 'timelapseBar'), 'the word count\'s button stays');
  await appDom.closeApp(ctx.dom);
});

test('"Write something…" shows only in the empty paragraph that holds the caret', async function () {
  var ctx = open();
  ctx.App.createNewDraft();
  var first = ctx.doc.querySelector('.wo-block[data-type="p"]');
  assert.ok(!first.classList.contains('is-caret'), 'a new draft\'s caret starts in its title (stream #259, ED-04), so its first line is blank');
  first.querySelector('.wo-editable').focus();
  assert.ok(first.classList.contains('is-caret'), 'with the caret, the first line holds its placeholder');
  // Enter makes the next paragraph ("+ Add paragraph" left the page with FW-05, stream #259).
  first.querySelector('.wo-editable').dispatchEvent(new ctx.win.KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }));
  var paras = ctx.doc.querySelectorAll('.wo-block[data-type="p"]');
  assert.equal(paras.length, 2);
  assert.equal(ctx.doc.querySelectorAll('.wo-block.is-caret').length, 1, 'one paragraph at a time');
  paras[0].querySelector('.wo-editable').focus();
  assert.ok(ctx.doc.querySelectorAll('.wo-block[data-type="p"]')[0].classList.contains('is-caret'));
  assert.ok(!ctx.doc.querySelectorAll('.wo-block[data-type="p"]')[1].classList.contains('is-caret'), 'the other empty paragraph is blank');
  await appDom.closeApp(ctx.dom);
});

test('typing on a touch screen scrolls the page just enough to keep the caret above the keyboard (rects stubbed; Chromium measures them)', async function () {
  var ctx = open(function (win) {
    win.matchMedia = function (q) { return { matches: q === '(pointer: coarse)', media: q, addEventListener: function () {}, addListener: function () {} }; };
  });
  ctx.App.createNewDraft();
  var p = ctx.doc.querySelector('.wo-block[data-type="p"] .wo-editable');
  var page = ctx.doc.getElementById('pageContainer');
  var top = 0;
  Object.defineProperty(page, 'scrollTop', { get: function () { return top; }, set: function (v) { top = v; } });
  p.getBoundingClientRect = function () { return { top: 700, bottom: 900, left: 0, right: 300, width: 300, height: 200 }; };
  p.textContent = 'A long paragraph typed on a phone.';
  var range = ctx.doc.createRange();
  range.selectNodeContents(p);
  range.collapse(false);
  ctx.win.getSelection().removeAllRanges();
  ctx.win.getSelection().addRange(range);
  p.dispatchEvent(new ctx.win.InputEvent('input', { bubbles: true, inputType: 'insertText' }));
  await wait(20);
  var line = parseFloat(ctx.win.getComputedStyle(p).lineHeight) || 24;
  var margin = Math.max(24, 2 * line);
  assert.equal(top, Math.ceil(900 - (ctx.win.innerHeight - margin)), 'scrolled by the caret\'s overshoot and two lines');
  await appDom.closeApp(ctx.dom);
});

// Slice U4 (issue #21, owner 13 December 2026): the top bar shows the app's logo, the pen nib and
// wave of electron/icon.png, as an inline SVG in the theme's colours, in place of the wordmark.
// Slice U12 (owner, 14 December 2026): the logo is now the save status's button, named by the status.
// 28 December 2026: redrawn as the head-on nib at the end of its line (the owner's N2).
test('the top bar shows the logo in place of the wordmark, as the save status\'s button', async function () {
  var ctx = open();
  var brand = ctx.doc.querySelector('.wo-topbar .wo-brand');
  var nib = brand.querySelector('button');
  assert.equal(nib.id, 'saveNib', 'the logo is one button');
  assert.equal(nib.getAttribute('type'), 'button');
  assert.equal(nib.textContent.trim(), '', 'no visible wordmark text');
  assert.equal(brand.querySelector('.wo-brand-underscore'), null, 'the underscore wordmark is gone');
  var svg = nib.querySelector('svg');
  assert.ok(svg, 'the logo is an inline SVG');
  assert.equal(svg.getAttribute('aria-hidden'), 'true', 'the SVG itself is not announced twice');
  assert.equal(svg.querySelector('image, use[href^="http"]'), null, 'nothing loaded from elsewhere');
  var Icons = require('../scripts/generate-icons.js');
  var icon = Icons.getIconSvgString('light');
  var drawn = Array.prototype.map.call(svg.querySelectorAll('path'), function (p) { return p.getAttribute('d'); });
  // The owner's N2 and X1 (28 December 2026): the nib head-on at the end of its line, the slit through
  // the point; and, hidden until the writer is needed, an exclamation mark standing in the slit.
  ['nib', 'line', 'slit'].forEach(function (part) {
    assert.ok(icon.includes("d='" + Icons.MARK[part] + "'"), 'the app icon draws the ' + part + ' so');
    assert.ok(drawn.indexOf(Icons.MARK[part]) !== -1, 'the logo draws the ' + part + ' as the app icon does');
  });
  var hole = svg.querySelector('mask circle');
  assert.deepEqual([hole.getAttribute('cx'), hole.getAttribute('cy'), hole.getAttribute('r')].map(Number), [Icons.MARK.hole.cx, Icons.MARK.hole.cy, Icons.MARK.hole.r], 'the hole too');
  var bang = svg.querySelector('.wo-nib-bang');
  assert.ok(bang.querySelector('path') && bang.querySelector('circle'), 'the exclamation mark: a bar and its dot');
  assert.equal(bang.querySelector('path').getAttribute('d'), 'M 41 21 L 41 49', 'the bar stands in the slit, from the hole to the point');
  assert.ok(Number(bang.querySelector('circle').getAttribute('cy')) > 50, 'its dot under the point');
  assert.equal(svg.querySelector('.wo-nib-zigzag, .wo-brand-cap, .wo-brand-wave'), null, 'the diagonal nib\'s parts are gone');
  assert.equal(svg.querySelector(':scope > rect'), null, 'without the rounded-square tile');
  await appDom.closeApp(ctx.dom);
});

// Slice U12 (issue #21, the owner's option D of 14 December 2026): the save status moves into the
// pen nib. Calm states (saving, saved, not yet synced) leave the mark as it is; only a state that
// needs the writer lights the tile, and the nib then does the state's action.
function nibLook(ctx) {
  var nib = ctx.doc.getElementById('saveNib');
  return { classes: nib.className, look: nib.getAttribute('data-look') };
}

test('the nib is a button named by the save status, before the title, and its popout says the status', async function () {
  var ctx = open();
  var nib = ctx.doc.getElementById('saveNib');
  var status = ctx.doc.getElementById('saveStatus');
  assert.equal(nib.tagName, 'BUTTON');
  assert.equal(nib.getAttribute('aria-labelledby'), 'saveStatus', 'its name is the status in words');
  assert.equal(nib.getAttribute('aria-describedby'), 'saveStatusTip', 'its popout describes it');
  assert.ok(nib.compareDocumentPosition(ctx.doc.getElementById('docTitleInput')) & ctx.win.Node.DOCUMENT_POSITION_FOLLOWING, 'left of the title');
  assert.equal(status.getAttribute('aria-live'), 'polite', 'status changes are still announced');
  assert.equal(nib.hasAttribute('title'), false, 'no browser tooltip over the popout');
  var p = ctx.doc.querySelector('.wo-block[data-type="p"] .wo-editable');
  typeInto(ctx, p, 'A first sentence.');
  await wait(260);
  assert.equal(status.textContent, 'Saved just now');
  var lines = Array.prototype.map.call(ctx.doc.querySelectorAll('#saveStatusTip > div:not(.wo-save-tip-foot)'), function (n) { return n.textContent; });
  assert.deepEqual(lines, ['Saved just now'], 'the popout says the detail');
  var foot = ctx.doc.querySelector('#saveStatusTip > .wo-save-tip-foot');
  assert.equal(foot.textContent, 'drafti.ng — Alternative control, not version control', 'the logo\'s line stays, in the popout\'s foot');
  assert.equal(foot.getAttribute('aria-hidden'), 'true', 'and is not read out with every status');
  assert.equal(status.hasAttribute('tabindex'), false, 'calm, the words are not a second tab stop');
  await appDom.closeApp(ctx.dom);
});

test('saving and saved leave the nib\'s look unchanged; a failed save shows the exclamation mark, and the nib retries', async function () {
  var ctx = open();
  var p = ctx.doc.querySelector('.wo-block[data-type="p"] .wo-editable');
  var before = nibLook(ctx);
  assert.equal(before.look, 'calm');
  typeInto(ctx, p, 'A first sentence.');
  assert.equal(ctx.doc.getElementById('saveStatus').textContent, 'Saving…');
  assert.deepEqual(nibLook(ctx), before, 'saving looks as the logo does');
  await wait(260);
  assert.deepEqual(nibLook(ctx), before, 'saved looks the same');

  ctx.win.Storage.prototype.setItem = function () { throw new Error('full'); };
  ctx.win.indexedDB = undefined;
  typeInto(ctx, p, 'A second sentence.');
  await wait(260);
  var nib = ctx.doc.getElementById('saveNib');
  assert.equal(nib.getAttribute('data-look'), 'needs');
  assert.ok(nib.classList.contains('is-needs'), 'the exclamation mark shows');
  var status = ctx.doc.getElementById('saveStatus');
  assert.match(status.textContent, /Save failed/, 'the problem\'s words beside the title stay');
  assert.equal(status.getAttribute('tabindex'), '0', 'and can be reached, as before');
  assert.match(ctx.doc.getElementById('saveStatusTip').textContent, /Save failed/, 'the popout says the problem');
  nib.click();
  assert.equal(status.textContent, 'Retrying…', 'the nib does the state\'s action');
  await appDom.closeApp(ctx.dom);
});

test('calm, a tap on the nib opens its popout; Esc and a tap outside close it', async function () {
  var ctx = open();
  var nib = ctx.doc.getElementById('saveNib');
  var wrap = nib.closest('.wo-brand');
  nib.click();
  assert.equal(wrap.classList.contains('is-open'), true, 'a tap shows the popout');
  nib.click();
  assert.equal(wrap.classList.contains('is-open'), false, 'a second tap closes it');
  nib.click();
  ctx.doc.dispatchEvent(new ctx.win.KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
  assert.equal(wrap.classList.contains('is-open'), false, 'Esc closes it');
  assert.equal(wrap.classList.contains('is-shut'), true, 'and keeps it closed while focus stays');
  nib.dispatchEvent(new ctx.win.FocusEvent('blur'));
  assert.equal(wrap.classList.contains('is-shut'), false, 'until focus leaves');
  nib.click();
  ctx.doc.getElementById('docTitleInput').dispatchEvent(new ctx.win.MouseEvent('pointerdown', { bubbles: true }));
  assert.equal(wrap.classList.contains('is-open'), false, 'a tap outside closes it');
  await appDom.closeApp(ctx.dom);
});
