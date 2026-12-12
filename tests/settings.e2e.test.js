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

// Slice 8b: themes as swatches, markers as rendered examples.
var SOURCES = /37signals|jason|gwilym|tufte|marginalia|video|blog/i;

function radios(doc, group) {
  return Array.prototype.slice.call(doc.querySelectorAll('#' + group + ' input[type="radio"]'));
}

function checkedValue(doc, group) {
  var on = doc.querySelector('#' + group + ' input[type="radio"]:checked');
  return on ? on.value : null;
}

function stored(win) {
  return JSON.parse(win.localStorage.getItem('writeon_settings_v1'));
}

test('Theme is a group of five swatches named by look; choosing one applies and stores it', async function () {
  var ctx = open();
  var group = ctx.doc.getElementById('settingTheme');
  assert.equal(group.getAttribute('role'), 'radiogroup');
  var list = radios(ctx.doc, 'settingTheme');
  assert.equal(list.length, 5);
  assert.deepEqual(list.map(function (r) { return r.closest('label').textContent.trim(); }),
    ['Warm paper', 'Dark paper', 'Midnight blue', 'Ivory', 'Charcoal']);
  assert.doesNotMatch(group.textContent, SOURCES);
  list.forEach(function (r) { assert.ok(r.closest('label').querySelector('.wo-swatch'), r.value + ' has a swatch'); });
  assert.equal(checkedValue(ctx.doc, 'settingTheme'), 'light');

  list[2].click();
  assert.equal(ctx.doc.documentElement.getAttribute('data-theme'), 'jason-midnight');
  assert.equal(stored(ctx.win).theme, 'jason-midnight');
  assert.equal(checkedValue(ctx.doc, 'settingTheme'), 'jason-midnight');
  // Slice 15: Midnight blue writes in its own face at the measured 20 px.
  assert.equal(stored(ctx.win).font, 'mono');
  assert.equal(stored(ctx.win).fontSize, 20);
  await appDom.closeApp(ctx.dom);
});

test('Marker is a group of seven examples named plainly; choosing one applies and stores it', async function () {
  var ctx = open();
  var group = ctx.doc.getElementById('settingHighlight');
  assert.equal(group.getAttribute('role'), 'radiogroup');
  var list = radios(ctx.doc, 'settingHighlight');
  assert.deepEqual(list.map(function (r) { return r.value; }), ['squiggle', 'sketch', 'pencil', 'dotted', 'slip', 'superscript', 'underline']);
  assert.doesNotMatch(group.textContent, SOURCES);
  list.forEach(function (r) {
    var sample = r.closest('label').querySelector('.wo-marker-sample');
    assert.equal(sample.getAttribute('data-hl'), r.value, r.value + ' is marked as the page marks it');
    assert.match(sample.textContent, /^the older.* version$/);
    assert.equal(sample.querySelector('.wo-alt-label').textContent, 'older');
    assert.ok(sample.querySelector('.wo-alt .wo-alt-badge') && sample.querySelector('.wo-alt .wo-alt-dots'));
  });
  assert.equal(checkedValue(ctx.doc, 'settingHighlight'), 'squiggle');

  list[4].click();
  assert.equal(ctx.doc.documentElement.getAttribute('data-hl'), 'slip');
  assert.equal(stored(ctx.win).highlight, 'slip');
  await appDom.closeApp(ctx.dom);
});

test('a theme that brings its own marker checks that marker', async function () {
  var ctx = open();
  ctx.doc.querySelector('#settingTheme input[value="gwilym-light"]').click();
  assert.equal(ctx.doc.documentElement.getAttribute('data-hl'), 'dotted');
  assert.equal(checkedValue(ctx.doc, 'settingHighlight'), 'dotted');
  assert.equal(stored(ctx.win).highlight, 'dotted');
  await appDom.closeApp(ctx.dom);
});
