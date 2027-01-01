'use strict';

// Stream #189, slice 4 (`themes`): what a theme brings comes from SettingsView.THEMES. In jsdom on
// the built page: the page's root says whether the scheme is dark, the browser's colour is the
// theme's paper, and changing theme brings the new theme's text size when it differs, its typeface and
// marker being drawn and never stored.
var test = require('node:test');
var assert = require('node:assert/strict');
var appDom = require('./helpers/app-dom.js');

var SCHEMES = { 'gwilym-light': 'light', 'gwilym-dark': 'dark', 'tock-light': 'light', 'tock-dark': 'dark' };
var PAPERS = { 'gwilym-light': '#fffff8', 'gwilym-dark': '#161614', 'tock-light': '#faf6ee', 'tock-dark': '#171512' };

function darkSystem(win) {
  win.matchMedia = function (query) {
    return {
      matches: /prefers-color-scheme: dark/.test(query),
      media: query,
      addListener: function () {},
      removeListener: function () {},
      addEventListener: function () {},
      removeEventListener: function () {}
    };
  };
}

function root(ctx, name) {
  return ctx.doc.documentElement.getAttribute(name);
}

Object.keys(SCHEMES).forEach(function (theme) {
  test(theme + ': the root\'s scheme is ' + SCHEMES[theme] + ' and the browser\'s colour its paper', async function () {
    var ctx = appDom.open({ settings: { theme: theme } });
    assert.equal(root(ctx, 'data-theme'), theme);
    assert.equal(root(ctx, 'data-scheme'), SCHEMES[theme]);
    assert.equal(ctx.doc.getElementById('themeColorMeta').getAttribute('content'), PAPERS[theme]);
    await appDom.closeApp(ctx.dom);
  });
});

test('System follows the system: the dark check-in look and a dark scheme while the system is dark', async function () {
  var ctx = appDom.open({ settings: { theme: 'system' }, beforeParse: darkSystem });
  assert.equal(root(ctx, 'data-theme'), 'tock-dark');
  assert.equal(root(ctx, 'data-scheme'), 'dark');
  assert.equal(ctx.doc.getElementById('themeColorMeta').getAttribute('content'), '#171512');
  await appDom.closeApp(ctx.dom);
});

test('a theme no one knows draws as the check-in look, light on a light device', async function () {
  var ctx = appDom.open({ settings: { theme: 'sepia' } });
  assert.equal(root(ctx, 'data-theme'), 'tock-light');
  assert.equal(root(ctx, 'data-scheme'), 'light');
  await appDom.closeApp(ctx.dom);
});

function pick(ctx, theme) {
  ctx.doc.querySelector('#settingTheme input[value="' + theme + '"]').click();
  var s = ctx.App.getState().settings;
  assert.deepEqual([s.font, s.highlight], ['serif', 'superscript'], 'as they were stored');
  return [root(ctx, 'data-scheme'), root(ctx, 'data-font'), s.fontSize, root(ctx, 'data-hl')];
}

test('changing theme brings its size only when it differs from the last theme\'s, and draws its typeface and marker', async function () {
  var ctx = appDom.open({ settings: { theme: 'tock-light', font: 'serif', fontSize: 23, highlight: 'superscript' } });
  assert.deepEqual(pick(ctx, 'tock-dark'), ['dark', 'sans', 23, 'squiggle'], 'cream to umber keeps the writer\'s size');
  assert.deepEqual(pick(ctx, 'gwilym-light'), ['light', 'alegreya', 21, 'dotted']);
  assert.deepEqual(pick(ctx, 'gwilym-dark'), ['dark', 'alegreya', 21, 'dotted']);
  assert.deepEqual(pick(ctx, 'tock-light'), ['light', 'sans', 19, 'squiggle']);
  assert.deepEqual(pick(ctx, 'tock-dark'), ['dark', 'sans', 19, 'squiggle']);
  assert.deepEqual(pick(ctx, 'system'), ['light', 'sans', 19, 'squiggle']);
  await appDom.closeApp(ctx.dom);
});
