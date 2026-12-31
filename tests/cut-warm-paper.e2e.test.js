'use strict';

// The cut, removal 18 (ADR 0095): warm paper is offered nowhere. A new writer starts in the check-in
// look and follows the device's light or dark. A stored `light` or `dark` stays as stored and is
// drawn as the check-in look of the same lightness, in its face, until the writer picks a theme.
var test = require('node:test');
var assert = require('node:assert/strict');
var appDom = require('./helpers/app-dom.js');
var View = require('../src/settings-view.js');

var SETTINGS_KEY = 'writeon_settings_v1';
var HAD = { font: 'serif', fontSize: 19, highlight: 'squiggle' };
var PAPERS = { 'tock-light': '#faf6ee', 'tock-dark': '#171512' };
var OFFERED = ['system', 'tock-light', 'tock-dark', 'gwilym-light', 'gwilym-dark'];

function stored(ctx) { return JSON.parse(ctx.win.localStorage.getItem(SETTINGS_KEY)); }
function root(ctx, name) { return ctx.doc.documentElement.getAttribute('data-' + name); }
function look(s) { return { theme: s.theme, font: s.font, fontSize: s.fontSize, highlight: s.highlight }; }
function radio(ctx, value) { return ctx.doc.querySelector('#settingTheme input[value="' + value + '"]'); }
function ticked(ctx) { return Array.from(ctx.doc.querySelectorAll('#settingTheme input:checked')).map(function (r) { return r.value; }); }
function drawn(ctx) { return [root(ctx, 'theme'), root(ctx, 'scheme'), root(ctx, 'font'), root(ctx, 'hl')]; }
function browserColour(ctx) { return ctx.doc.getElementById('themeColorMeta').getAttribute('content'); }

/** The app on a device that is dark or light, which turn(dark) changes while it is open. */
async function open(settings, dark, url) {
  var device = { dark: Boolean(dark), told: [] };
  var ctx = appDom.open({
    settings: settings,
    url: url,
    beforeParse: function (win) {
      win.matchMedia = function (query) {
        var scheme = /prefers-color-scheme: dark/.test(query);
        return {
          get matches() { return scheme && device.dark; },
          addEventListener: function (_, fn) { if (scheme) device.told.push(fn); },
          removeEventListener: function () {}
        };
      };
    }
  });
  await appDom.settle(ctx);
  ctx.turn = function (to) {
    device.dark = to;
    device.told.forEach(function (fn) { fn({ matches: to }); });
  };
  return ctx;
}

[false, true].forEach(function (dark) {
  var shown = dark ? 'tock-dark' : 'tock-light';
  test('a new writer on a ' + (dark ? 'dark' : 'light') + ' device starts in the check-in look, and it follows the device', async function () {
    var ctx = await open(undefined, dark);
    assert.deepEqual(drawn(ctx), [shown, dark ? 'dark' : 'light', 'sans', 'squiggle']);
    assert.equal(browserColour(ctx), PAPERS[shown]);
    assert.deepEqual(ticked(ctx), ['system'], 'one choice shows as chosen');
    assert.deepEqual(look(stored(ctx)), { theme: 'system', font: 'sans', fontSize: 19, highlight: 'squiggle' });
    ctx.turn(!dark);
    var other = dark ? 'tock-light' : 'tock-dark';
    assert.deepEqual(drawn(ctx), [other, dark ? 'light' : 'dark', 'sans', 'squiggle']);
    assert.equal(browserColour(ctx), PAPERS[other]);
    assert.equal(stored(ctx).theme, 'system');
    await appDom.closeApp(ctx.dom);
  });
});

test('Settings offers the device\'s light or dark and the four themes; warm paper is not among them', async function () {
  var ctx = await open();
  assert.deepEqual(Array.from(ctx.doc.querySelectorAll('#settingTheme input')).map(function (r) { return r.value; }), OFFERED);
  assert.doesNotMatch(ctx.doc.getElementById('settingTheme').textContent, /warm/i);
  await appDom.closeApp(ctx.dom);
});

test('a theme picked stays whatever the device does, and following the device can be chosen again', async function () {
  var ctx = await open(undefined, false);
  ['tock-dark', 'gwilym-light', 'gwilym-dark', 'tock-light'].forEach(function (id) {
    radio(ctx, id).click();
    assert.equal(root(ctx, 'theme'), id);
    ctx.turn(true);
    assert.equal(root(ctx, 'theme'), id, id + ' on a dark device');
    ctx.turn(false);
    assert.deepEqual(ticked(ctx), [id]);
  });
  radio(ctx, 'gwilym-dark').click();
  radio(ctx, 'system').click();
  assert.deepEqual(drawn(ctx), ['tock-light', 'light', 'sans', 'squiggle'], 'the check-in look, its face and marker');
  ctx.turn(true);
  assert.equal(root(ctx, 'theme'), 'tock-dark');
  assert.deepEqual(ticked(ctx), ['system']);
  await appDom.closeApp(ctx.dom);
});

[{ id: 'light', shown: 'tock-light' }, { id: 'dark', shown: 'tock-dark' }].forEach(function (g) {
  var scheme = g.shown.slice(5);
  [false, true].forEach(function (dark) {
    test('a stored ' + g.id + ' is drawn as ' + g.shown + ' on a ' + (dark ? 'dark' : 'light') + ' device, and stays as stored', async function () {
      var ctx = await open(Object.assign({ theme: g.id }, HAD), dark);
      assert.deepEqual(drawn(ctx), [g.shown, scheme, 'sans', 'squiggle']);
      assert.equal(browserColour(ctx), PAPERS[g.shown]);
      assert.deepEqual(ticked(ctx), [], 'so any theme can be picked');
      ctx.doc.getElementById('settingsBtn').click();
      assert.equal(ctx.doc.getElementById('settingFont').value, 'sans', 'Settings names the face drawn');
      ctx.turn(!dark);
      assert.equal(root(ctx, 'theme'), g.shown, 'the device never turns it');
      ctx.doc.getElementById('settingAudio').click(); // any other setting saves them all
      assert.deepEqual(look(stored(ctx)), Object.assign({ theme: g.id }, HAD));
      await appDom.closeApp(ctx.dom);
    });
  });

  test('a typeface, size and marker chosen over a stored ' + g.id + ' are drawn, and outlive picking the look shown', async function () {
    var own = { font: 'mono', fontSize: 23, highlight: 'dotted' };
    var ctx = await open(Object.assign({ theme: g.id }, own));
    assert.deepEqual(drawn(ctx), [g.shown, scheme, 'mono', 'dotted']);
    radio(ctx, g.shown).click();
    assert.deepEqual(look(stored(ctx)), Object.assign({ theme: g.shown }, own));
    await appDom.closeApp(ctx.dom);
  });

  OFFERED.forEach(function (id) {
    test('picking ' + id + ' over a stored ' + g.id + ' stores it with its face, size and marker', async function () {
      var ctx = await open(Object.assign({ theme: g.id }, HAD));
      radio(ctx, id).click();
      var pairs = View.pairsFor(id);
      assert.deepEqual(look(stored(ctx)), Object.assign({ theme: id }, pairs));
      assert.deepEqual([root(ctx, 'font'), root(ctx, 'hl')], [pairs.font, pairs.highlight]);
      assert.deepEqual(ticked(ctx), [id]);
      await appDom.closeApp(ctx.dom);
    });
  });
});

test('the serif face can still be chosen over a stored light, which settles the look it is drawn in', async function () {
  var ctx = await open(Object.assign({ theme: 'light' }, HAD));
  var select = ctx.doc.getElementById('settingFont');
  select.value = 'serif';
  select.dispatchEvent(new ctx.win.Event('change', { bubbles: true }));
  assert.deepEqual(drawn(ctx), ['tock-light', 'light', 'serif', 'squiggle']);
  assert.deepEqual(look(stored(ctx)), { theme: 'tock-light', font: 'serif', fontSize: 19, highlight: 'squiggle' });
  await appDom.closeApp(ctx.dom);
});

test('a stored system from before follows the device in the check-in look', async function () {
  var ctx = await open({ theme: 'system', font: 'mono' }, true);
  assert.deepEqual(drawn(ctx), ['tock-dark', 'dark', 'mono', 'squiggle']);
  ctx.turn(false);
  assert.equal(root(ctx, 'theme'), 'tock-light');
  assert.deepEqual(ticked(ctx), ['system']);
  await appDom.closeApp(ctx.dom);
});

test('a stored theme no one knows is drawn, and ticked, as the default, and follows the device too', async function () {
  var ctx = await open({ theme: 'sepia', font: 'nope' }, true);
  assert.deepEqual(drawn(ctx), ['tock-dark', 'dark', 'sans', 'squiggle']);
  assert.deepEqual(ticked(ctx), ['system']);
  ctx.turn(false);
  assert.equal(root(ctx, 'theme'), 'tock-light');
  assert.equal(stored(ctx).theme, 'sepia', 'as stored');
  await appDom.closeApp(ctx.dom);
});

test('a visit from the check-in over a stored light is in its own look and stores nothing', async function () {
  var ctx = await open(Object.assign({ theme: 'light' }, HAD), true, 'https://write.example/#theme=tock');
  assert.deepEqual(drawn(ctx), ['tock-dark', 'dark', 'sans', 'squiggle'], 'by the device, for the visit');
  assert.deepEqual(look(stored(ctx)), Object.assign({ theme: 'light' }, HAD));
  await appDom.closeApp(ctx.dom);
});
