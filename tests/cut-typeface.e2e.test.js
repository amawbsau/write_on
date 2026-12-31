'use strict';

// The cut, removal 19: the typeface, the take marker and the line length are chosen nowhere. Each look
// is drawn in its own typeface and marker and at one line length, whatever a writer had stored; what
// was stored stays, through any other setting and any theme picked, in this window and another.
// tests/cut-typeface.journey.test.js has the page as drawn, and the hosted app.
var test = require('node:test');
var assert = require('node:assert/strict');
var fs = require('node:fs');
var path = require('node:path');
var appDom = require('./helpers/app-dom.js');
var memoryIdb = require('./helpers/memory-idb.js').memoryIdb;
var sharedStorage = require('./helpers/shared-storage.js').sharedStorage;
var Quiet = require('../src/quiet-page.js');

var CREAM = ['sans', 'squiggle'];
var IVORY = ['alegreya', 'dotted'];
var DRAWN = {
  system: CREAM, 'tock-light': CREAM, 'tock-dark': CREAM, 'gwilym-light': IVORY, 'gwilym-dark': IVORY,
  light: CREAM, dark: CREAM, 'jason-midnight': CREAM, 'fizzy-light': CREAM, 'fizzy-dark': CREAM
};
// Every typeface, marker and length there was to choose, the markers retired before the cut, and none of them.
var CHOICES = [
  { font: 'serif', highlight: 'superscript', lineLength: 'narrow' },
  { font: 'mono', highlight: 'dotted', lineLength: 'wide' },
  { font: 'source-sans', highlight: 'sketch', lineLength: 'medium' },
  { font: 'inter-mono', highlight: 'underline', lineLength: 'wide' },
  { font: 'sans', highlight: 'squiggle', lineLength: 'narrow' },
  { font: 'alegreya', highlight: 'slip', lineLength: 'wide' },
  { font: 'nope', highlight: '', lineLength: 'vast' }
];

function stored(ctx) { return JSON.parse(ctx.win.localStorage.getItem(appDom.KEYS.settings)); }
function choices(s) { return { font: s.font, highlight: s.highlight, lineLength: s.lineLength }; }
function drawn(ctx) { var html = ctx.doc.documentElement; return [html.getAttribute('data-font'), html.getAttribute('data-hl')]; }
function pick(ctx, theme) { ctx.doc.querySelector('#settingTheme input[value="' + theme + '"]').click(); }

async function open(settings, beforeParse) {
  var ctx = appDom.open({ settings: settings, beforeParse: beforeParse });
  await appDom.settle(ctx);
  return ctx;
}

test('Settings, the palette and the menus offer no typeface, marker or line length; text size and ghost visibility stay', async function () {
  var ctx = await open();
  ['settingFont', 'settingHighlight', 'settingLineLength'].forEach(function (id) { assert.equal(ctx.doc.getElementById(id), null, id); });
  ['settingTheme', 'settingFontSize', 'settingGhostOpacity'].forEach(function (id) { assert.ok(ctx.doc.getElementById(id), id); });
  var GONE = /typeface|take marker|line length|typewriter mono|source sans|editorial serif|small number only|plex/i;
  var body = ctx.doc.body.cloneNode(true);
  body.querySelectorAll('script, style').forEach(function (n) { n.remove(); });
  assert.doesNotMatch(body.textContent, GONE);
  ctx.win.WriteOnCommands.COMMANDS.forEach(function (c) { assert.doesNotMatch([c.label, c.words].join(' '), GONE, c.id); });
  await appDom.closeApp(ctx.dom);
});

Object.keys(DRAWN).forEach(function (theme, i) {
  test('a stored ' + theme + ' is drawn in its look\'s typeface and marker, whatever was chosen, and the choices stay stored', async function () {
    for (var had of [CHOICES[i % CHOICES.length], CHOICES[(i + 3) % CHOICES.length]]) { // two apiece, and every one of them over the themes
      var ctx = await open(Object.assign({ theme: theme }, had));
      assert.deepEqual(drawn(ctx), DRAWN[theme], JSON.stringify(had));
      assert.deepEqual(choices(ctx.App.getState().settings), had, 'nothing is put right in passing');
      ctx.doc.getElementById('settingsBtn').click();
      ctx.doc.getElementById('settingAudio').click(); // any other setting saves them all
      assert.deepEqual(choices(stored(ctx)), had);
      assert.equal(stored(ctx).theme, theme);
      for (var next of ['gwilym-dark', 'tock-dark', 'gwilym-light', 'system', 'tock-light']) {
        pick(ctx, next);
        assert.deepEqual(drawn(ctx), DRAWN[next], next);
        assert.deepEqual(choices(stored(ctx)), had, 'after picking ' + next);
      }
      await appDom.closeApp(ctx.dom);
    }
  });
});

test('two windows, a theme picked in one and a setting changed in the other: the choices stay as stored', async function () {
  var had = CHOICES[0];
  var shared = sharedStorage({ data: { [appDom.KEYS.settings]: JSON.stringify(Object.assign({ theme: 'tock-light' }, had)) } });
  var idb = memoryIdb();
  function install(win) { shared.install(win); idb.install(win); }
  var a = await open(undefined, install);
  var b = await open(undefined, install);
  pick(b, 'gwilym-light');
  await new Promise(function (r) { setTimeout(r, 100); });
  assert.deepEqual(drawn(b), IVORY);
  a.doc.getElementById('settingAudio').click();
  await new Promise(function (r) { setTimeout(r, 100); });
  [a, b].forEach(function (ctx) {
    assert.deepEqual(choices(ctx.App.getState().settings), had);
    assert.deepEqual(choices(stored(ctx)), had);
    assert.equal(stored(ctx).theme, 'gwilym-light');
  });
  await appDom.closeApp(a.dom);
  await appDom.closeApp(b.dom);
});

test('nothing in the app reads the three stored choices', function () {
  var src = path.join(__dirname, '..', 'src');
  var readers = fs.readdirSync(src).filter(function (f) { return /\.js$/.test(f) && f !== 'thesaurus-data.js'; }).filter(function (f) {
    return /settings\.(font|highlight|lineLength)\b|data-measure/.test(fs.readFileSync(path.join(src, f), 'utf8'));
  });
  assert.deepEqual(readers, []);
  assert.equal(Quiet.LENGTHS, undefined);
});
