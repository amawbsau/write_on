'use strict';

// Stream #189, slice 4 (`themes`): what a theme brings comes from SettingsView.THEMES. In jsdom on
// the built page: the page's root says whether the scheme is dark, the browser's colour is the
// theme's paper, and changing theme brings the new theme's font, size and marker when they differ.
var test = require('node:test');
var assert = require('node:assert/strict');
var appDom = require('./helpers/app-dom.js');

var SCHEMES = { light: 'light', dark: 'dark', 'jason-midnight': 'dark', 'gwilym-light': 'light', 'gwilym-dark': 'dark', 'tock-light': 'light', 'tock-dark': 'dark', 'fizzy-light': 'light', 'fizzy-dark': 'dark' };
var PAPERS = { light: '#faf8f5', dark: '#161513', 'jason-midnight': '#070a1e', 'gwilym-light': '#fffff8', 'gwilym-dark': '#161614', 'tock-light': '#faf6ee', 'tock-dark': '#171512', 'fizzy-light': '#ffffff', 'fizzy-dark': '#0d181d' };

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

test('System follows the system: dark paper and a dark scheme while the system is dark', async function () {
  var ctx = appDom.open({ settings: { theme: 'system' }, beforeParse: darkSystem });
  assert.equal(root(ctx, 'data-theme'), 'dark');
  assert.equal(root(ctx, 'data-scheme'), 'dark');
  assert.equal(ctx.doc.getElementById('themeColorMeta').getAttribute('content'), '#161513');
  await appDom.closeApp(ctx.dom);
});

test('a theme no one knows draws as Warm paper, light', async function () {
  var ctx = appDom.open({ settings: { theme: 'sepia' } });
  assert.equal(root(ctx, 'data-theme'), 'light');
  assert.equal(root(ctx, 'data-scheme'), 'light');
  await appDom.closeApp(ctx.dom);
});

function pick(ctx, theme) {
  ctx.doc.querySelector('#settingTheme input[value="' + theme + '"]').click();
  var s = ctx.App.getState().settings;
  return [root(ctx, 'data-scheme'), s.font, s.fontSize, s.highlight];
}

test('changing theme brings its font, size and marker only when they differ from the last theme\'s', async function () {
  var ctx = appDom.open({ settings: { theme: 'light', font: 'sans', fontSize: 23, highlight: 'superscript' } });
  assert.deepEqual(pick(ctx, 'dark'), ['dark', 'sans', 23, 'superscript'], 'warm to dark paper keeps the writer\'s choice');
  assert.deepEqual(pick(ctx, 'jason-midnight'), ['dark', 'mono', 20, 'squiggle']);
  assert.deepEqual(pick(ctx, 'gwilym-light'), ['light', 'alegreya', 21, 'dotted']);
  assert.deepEqual(pick(ctx, 'gwilym-dark'), ['dark', 'alegreya', 21, 'dotted']);
  assert.deepEqual(pick(ctx, 'tock-light'), ['light', 'sans', 19, 'squiggle']);
  assert.deepEqual(pick(ctx, 'tock-dark'), ['dark', 'sans', 19, 'squiggle']);
  assert.deepEqual(pick(ctx, 'fizzy-light'), ['light', 'sans', 19, 'squiggle']);
  assert.deepEqual(pick(ctx, 'fizzy-dark'), ['dark', 'sans', 19, 'squiggle']);
  assert.deepEqual(pick(ctx, 'light'), ['light', 'serif', 19, 'squiggle']);
  assert.equal(root(ctx, 'data-font'), 'serif');
  await appDom.closeApp(ctx.dom);
});
