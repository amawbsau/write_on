'use strict';

// The cut, removal 17: the two Fizzy themes are offered nowhere. A writer who had one keeps the
// stored id and every draft; until they pick a theme it is drawn as the check-in look of the same
// lightness. A link that asks for "fizzy" is shown in the writer's own look.
var test = require('node:test');
var assert = require('node:assert/strict');
var appDom = require('./helpers/app-dom.js');
var View = require('../src/settings-view.js');

var SETTINGS_KEY = 'writeon_settings_v1';
var HAD = { font: 'sans', fontSize: 19, highlight: 'squiggle' };
var GONE = [
  { id: 'fizzy-light', shown: 'tock-light', scheme: 'light', paper: '#faf6ee' },
  { id: 'fizzy-dark', shown: 'tock-dark', scheme: 'dark', paper: '#171512' }
];

function stored(ctx) { return JSON.parse(ctx.win.localStorage.getItem(SETTINGS_KEY)); }
function root(ctx, name) { return ctx.doc.documentElement.getAttribute('data-' + name); }
function look(s) { return { theme: s.theme, font: s.font, fontSize: s.fontSize, highlight: s.highlight }; }
function radio(ctx, value) { return ctx.doc.querySelector('#settingTheme input[value="' + value + '"]'); }

async function open(settings) {
  var ctx = appDom.open({ settings: Object.assign({}, HAD, settings) });
  await appDom.settle(ctx);
  return ctx;
}

test('neither Fizzy theme is offered, and "fizzy" follows nothing', async function () {
  var ctx = await open({ theme: 'tock-light' });
  assert.doesNotMatch(ctx.doc.getElementById('settingTheme').textContent, /fizzy/i);
  GONE.forEach(function (g) { assert.equal(radio(ctx, g.id), null, g.id); });
  assert.equal(View.followsDevice('fizzy'), false);
  await appDom.closeApp(ctx.dom);
});

GONE.forEach(function (g) {
  test('a stored ' + g.id + ' is drawn as ' + g.shown + ' and stays as stored', async function () {
    var ctx = await open({ theme: g.id });
    assert.deepEqual([root(ctx, 'theme'), root(ctx, 'scheme'), root(ctx, 'font'), root(ctx, 'hl')], [g.shown, g.scheme, 'sans', 'squiggle']);
    assert.equal(ctx.doc.getElementById('themeColorMeta').getAttribute('content'), g.paper);
    assert.equal(ctx.doc.querySelector('#settingTheme input:checked'), null, 'so any theme can be picked');
    var draft = JSON.stringify(ctx.App.getDoc().blocks);
    ctx.doc.getElementById('settingAudio').click(); // any other setting saves them all
    assert.deepEqual(look(stored(ctx)), Object.assign({ theme: g.id }, HAD));
    assert.equal(JSON.stringify(ctx.App.getDoc().blocks), draft);
    await appDom.closeApp(ctx.dom);
  });

  test('picking ' + g.shown + ' over a stored ' + g.id + ' stores it, keeping the stored face, size and marker', async function () {
    var ctx = await open({ theme: g.id, font: 'serif', fontSize: 23, highlight: 'dotted' });
    radio(ctx, g.shown).click();
    assert.deepEqual(look(stored(ctx)), { theme: g.shown, font: 'serif', fontSize: 23, highlight: 'dotted' });
    assert.deepEqual([root(ctx, 'font'), root(ctx, 'hl')], ['sans', 'squiggle'], 'the look\'s own are drawn');
    await appDom.closeApp(ctx.dom);
  });
});

test('a link that asks for "fizzy" is shown in the writer\'s own look, and stores nothing', async function () {
  var ctx = appDom.open({ settings: { theme: 'gwilym-dark', font: 'alegreya', fontSize: 21, highlight: 'dotted' }, url: 'https://write.example/#theme=fizzy' });
  await appDom.settle(ctx);
  assert.deepEqual([root(ctx, 'theme'), root(ctx, 'font'), root(ctx, 'hl')], ['gwilym-dark', 'alegreya', 'dotted']);
  assert.equal(stored(ctx).theme, 'gwilym-dark');
  assert.equal(ctx.win.location.hash, '', 'the link is tidied from the address as ever');
  await appDom.closeApp(ctx.dom);
});
