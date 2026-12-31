'use strict';

// The cut, removal 16: Midnight blue is offered nowhere. A writer who had it keeps the stored id and
// every draft; until they pick a theme it is drawn as Dark, warm paper, in that theme's face.
var test = require('node:test');
var assert = require('node:assert/strict');
var appDom = require('./helpers/app-dom.js');
var View = require('../src/settings-view.js');

var SETTINGS_KEY = 'writeon_settings_v1';
var HAD = { theme: 'jason-midnight', font: 'mono', fontSize: 20, highlight: 'squiggle' };

function stored(ctx) { return JSON.parse(ctx.win.localStorage.getItem(SETTINGS_KEY)); }
function root(ctx, name) { return ctx.doc.documentElement.getAttribute('data-' + name); }
function look(s) { return { theme: s.theme, font: s.font, fontSize: s.fontSize, highlight: s.highlight }; }
function radio(ctx, value) { return ctx.doc.querySelector('#settingTheme input[value="' + value + '"]'); }

async function open(settings) {
  var ctx = appDom.open({ settings: Object.assign({}, HAD, settings) });
  await appDom.settle(ctx);
  return ctx;
}

test('Midnight blue is offered nowhere, and nothing only it drew is left on the page', async function () {
  var ctx = await open();
  assert.equal(ctx.doc.querySelectorAll('#settingTheme input').length, View.THEMES.length);
  assert.equal(radio(ctx, 'jason-midnight'), null);
  assert.doesNotMatch(ctx.doc.getElementById('settingTheme').textContent, /midnight/i);
  ['minCountText', 'minMidViews', 'minMidFoot', 'labGuideFullBtn', 'overflowExtrasBtn'].forEach(function (id) {
    assert.equal(ctx.doc.getElementById(id), null, id);
  });
  assert.equal(ctx.doc.querySelector('.wo-mid-hint'), null);
  await appDom.closeApp(ctx.dom);
});

test('a stored Midnight blue is drawn as Dark, warm paper in its serif face, and stays as stored', async function () {
  var ctx = await open();
  assert.deepEqual([root(ctx, 'theme'), root(ctx, 'scheme'), root(ctx, 'font'), root(ctx, 'hl')], ['dark', 'dark', 'serif', 'squiggle']);
  assert.equal(ctx.doc.getElementById('themeColorMeta').getAttribute('content'), '#161513');
  assert.equal(ctx.doc.querySelector('#settingTheme input:checked'), null, 'so any theme can be picked, Dark too');
  var draft = JSON.stringify(ctx.App.getDoc().blocks);
  ctx.doc.getElementById('settingAudio').click(); // any other setting saves them all
  assert.deepEqual(look(stored(ctx)), HAD);
  assert.equal(JSON.stringify(ctx.App.getDoc().blocks), draft);
  await appDom.closeApp(ctx.dom);
});

test('a typeface the writer chose over Midnight blue\'s is the one drawn', async function () {
  var ctx = await open({ font: 'sans' });
  assert.equal(root(ctx, 'font'), 'sans');
  assert.equal(stored(ctx).font, 'sans');
  await appDom.closeApp(ctx.dom);
});

['light', 'dark'].forEach(function (theme) {
  test('picking ' + theme + ' replaces the face, size and marker Midnight blue brought', async function () {
    var ctx = await open();
    radio(ctx, theme).click();
    assert.deepEqual(look(stored(ctx)), { theme: theme, font: 'serif', fontSize: 19, highlight: 'squiggle' });
    assert.equal(root(ctx, 'theme'), theme);
    assert.equal(root(ctx, 'font'), 'serif');
    await appDom.closeApp(ctx.dom);
  });
});

test('on a stored Midnight blue focus mode\'s Lab button opens the Lab, not the Lab guide', async function () {
  var ctx = await open();
  ctx.doc.getElementById('chromeToggleBtn').click();
  ctx.doc.getElementById('minLabBtn').click();
  assert.ok(!ctx.doc.getElementById('labDrawer').classList.contains('wo-hidden'));
  assert.ok(ctx.doc.getElementById('labGuideOverlay').classList.contains('wo-hidden'));
  await appDom.closeApp(ctx.dom);
});
