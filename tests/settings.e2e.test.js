'use strict';

// Settings in sections and the Publish Studio's fit (slice 8 of
// docs/reviews/2026-12-11-ui-slices.md, mockup 5), in jsdom: the section list and its panels,
// switches beside their labels, Close. Painting and layout are checked in Chromium.
var test = require('node:test');
var assert = require('node:assert/strict');
var appDom = require('./helpers/app-dom.js');

var SECTIONS = ['Appearance', 'Writing', 'Suggestions & AI', 'Publishing', 'Shortcuts', 'Drafts & backup'];

function open() {
  var dom = appDom.openApp({ beforeParse: appDom.stubBrowserServices });
  var win = dom.window;
  var ctx = { dom: dom, win: win, doc: win.document, App: win.WriteOnApp };
  ctx.doc.getElementById('settingsBtn').click();
  return ctx;
}

function shown(doc, node) {
  return Boolean(node) && !node.classList.contains('wo-hidden') && !node.closest('.wo-hidden');
}

function tabs(doc) {
  return Array.prototype.slice.call(doc.querySelectorAll('#settingsSections [role="tab"]'));
}

function shownPanels(doc) {
  return Array.prototype.filter.call(doc.querySelectorAll('#settingsModal [role="tabpanel"]'), function (p) {
    return shown(doc, p);
  });
}

test('Settings lists its sections and shows one at a time, Appearance first', async function () {
  var ctx = open();
  var list = tabs(ctx.doc);
  assert.deepEqual(list.map(function (t) { return t.textContent.trim(); }), SECTIONS);
  assert.equal(ctx.doc.getElementById('settingsSections').getAttribute('role'), 'tablist');
  assert.equal(list[0].getAttribute('aria-selected'), 'true');
  assert.equal(shownPanels(ctx.doc).length, 1);
  assert.equal(shownPanels(ctx.doc)[0].getAttribute('aria-labelledby'), list[0].id);

  list.forEach(function (tab, i) {
    tab.click();
    var panels = shownPanels(ctx.doc);
    assert.equal(panels.length, 1, SECTIONS[i] + ' shows one panel');
    assert.equal(panels[0].id, tab.getAttribute('aria-controls'));
    assert.equal(tab.getAttribute('aria-selected'), 'true');
    assert.equal(tab.tabIndex, 0);
    list.forEach(function (other) { if (other !== tab) assert.equal(other.tabIndex, -1); });
  });
  await appDom.closeApp(ctx.dom);
});

test('the arrow keys move along the section list and show each section', async function () {
  var ctx = open();
  var list = tabs(ctx.doc);
  list[0].focus();
  list[0].dispatchEvent(new ctx.win.KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true }));
  assert.equal(ctx.doc.activeElement, list[1]);
  assert.equal(shownPanels(ctx.doc)[0].id, list[1].getAttribute('aria-controls'));
  list[1].dispatchEvent(new ctx.win.KeyboardEvent('keydown', { key: 'End', bubbles: true }));
  assert.equal(ctx.doc.activeElement, list[5]);
  await appDom.closeApp(ctx.dom);
});

test('each section holds its settings, and the shortcuts list keeps its place', async function () {
  var ctx = open();
  var where = {
    settingTheme: 'Appearance', settingFont: 'Appearance', settingHighlight: 'Appearance', settingFontSize: 'Appearance',
    settingHighContrast: 'Appearance', settingGhostOpacity: 'Appearance', settingMinimalChrome: 'Appearance',
    settingSmartTypography: 'Writing', settingSpellcheck: 'Writing', settingAudio: 'Writing', formatDraftTypographyBtn: 'Writing',
    settingProvider: 'Suggestions & AI', forgetCredentialsBtn: 'Suggestions & AI',
    settingsPublishBtn: 'Publishing', shortcutsList: 'Shortcuts', settingsBackupBtn: 'Drafts & backup'
  };
  Object.keys(where).forEach(function (id) {
    var panel = ctx.doc.getElementById(id).closest('[role="tabpanel"]');
    var tab = ctx.doc.getElementById(panel.getAttribute('aria-labelledby'));
    assert.equal(tab.textContent.trim(), where[id], id);
  });
  assert.ok(ctx.doc.querySelectorAll('#shortcutsList li').length > 10, 'the shortcuts list is filled');
  await appDom.closeApp(ctx.dom);
});

test('it says changes apply as you make them, and the button that leaves says Close', async function () {
  var ctx = open();
  assert.match(ctx.doc.getElementById('settingsModal').textContent, /Changes apply as you make them/);
  assert.equal(ctx.doc.getElementById('saveSettingsBtn').textContent.trim(), 'Close');
  assert.doesNotMatch(ctx.doc.querySelector('#settingsModal .wo-modal-foot').textContent, /Done/);
  ctx.doc.getElementById('saveSettingsBtn').click();
  assert.equal(shown(ctx.doc, ctx.doc.getElementById('settingsModal')), false);
  await appDom.closeApp(ctx.dom);
});

test('the size slider has a live sample in the page\'s type', async function () {
  var ctx = open();
  var sample = ctx.doc.getElementById('settingFontSizeSample');
  assert.ok(sample && sample.textContent.trim().length > 10);
  assert.equal(sample.closest('[role="tabpanel"]').id, 'settingsPanel-appearance');
  var slider = ctx.doc.getElementById('settingFontSize');
  slider.value = '22';
  slider.dispatchEvent(new ctx.win.Event('input', { bubbles: true }));
  assert.equal(ctx.doc.documentElement.style.getPropertyValue('--wo-editor-size'), '22px');
  assert.equal(JSON.parse(ctx.win.localStorage.getItem('writeon_settings_v1')).fontSize, 22);
  await appDom.closeApp(ctx.dom);
});

test('every on/off setting is a switch beside its label', async function () {
  var ctx = open();
  ['settingAudio', 'settingHighContrast', 'settingSmartTypography', 'settingSpellcheck', 'settingMinimalChrome', 'settingFramelessWindow'].forEach(function (id) {
    var input = ctx.doc.getElementById(id);
    assert.equal(input.getAttribute('role'), 'switch', id);
    assert.ok(input.classList.contains('wo-switch'), id);
    var label = ctx.doc.querySelector('label[for="' + id + '"]');
    assert.equal(input.nextElementSibling, label, id + ' sits just before its label');
  });
  await appDom.closeApp(ctx.dom);
});

test('Publishing opens Publish Studio, and Drafts & backup backs up every draft', async function () {
  var ctx = open();
  ctx.doc.getElementById('settingsPublishBtn').click();
  assert.equal(shown(ctx.doc, ctx.doc.getElementById('settingsModal')), false);
  assert.equal(shown(ctx.doc, ctx.doc.getElementById('publishModal')), true);
  ctx.doc.getElementById('closePublishModalBtn').click();

  ctx.doc.getElementById('settingsBtn').click();
  assert.match(ctx.doc.getElementById('settingsBackupBtn').textContent, /Back up all drafts \(\.zip\)/);
  ctx.doc.getElementById('settingsBackupBtn').click();
  await new Promise(function (r) { setTimeout(r, 0); });
  assert.equal(ctx.App.getState().lastExport.kind, 'drafts-zip');
  await appDom.closeApp(ctx.dom);
});

test('Publish Studio\'s API-key placeholder is short', async function () {
  var ctx = open();
  assert.ok(ctx.doc.getElementById('ghostApiKeyInput').placeholder.length <= 24);
  await appDom.closeApp(ctx.dom);
});
