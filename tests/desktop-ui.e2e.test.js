'use strict';

// About Write_On and the line under an empty key box, in jsdom (stream #259, slice D3: EL-12,
// EL-14; src/desktop-ui.js).
var test = require('node:test');
var assert = require('node:assert/strict');
var fs = require('node:fs');
var path = require('node:path');
var appDom = require('./helpers/app-dom.js');

function wait(ms) { return new Promise(function (resolve) { setTimeout(resolve, ms || 10); }); }

function openSettings(ctx, tab) {
  ctx.doc.getElementById('settingsBtn').click();
  if (tab) ctx.doc.getElementById('settingsTab-' + tab).click();
}

function text(ctx, id) { return ctx.doc.getElementById(id).textContent; }
function toasts(ctx) { return ctx.doc.getElementById('toastContainer').textContent; }

function choose(ctx, provider) {
  var select = ctx.doc.getElementById('settingProvider');
  select.value = provider;
  select.dispatchEvent(new ctx.win.Event('change', { bubbles: true }));
}

function typeKey(ctx, value) {
  var box = ctx.doc.getElementById('settingApiKey');
  box.value = value;
  box.dispatchEvent(new ctx.win.Event('input', { bubbles: true }));
}

async function askTakes(ctx) {
  ctx.doc.querySelector('.wo-alt').click();
  ctx.doc.getElementById('altNewInput').value = '??';
  ctx.doc.getElementById('altAddForm').dispatchEvent(new ctx.win.Event('submit', { bubbles: true, cancelable: true }));
  await wait(20);
}

test('the foot of Settings offers About, with the fonts\' licence', async function () {
  var ctx = appDom.open({ width: 1400 });
  openSettings(ctx);
  ctx.doc.getElementById('aboutBtn').click();
  assert.ok(appDom.shown(ctx, 'aboutModal'));
  assert.equal(ctx.doc.activeElement, ctx.doc.getElementById('aboutHeading'));
  assert.match(text(ctx, 'aboutFonts'), /Alegreya Sans[\s\S]*Caveat[\s\S]*SIL OPEN FONT LICENSE Version 1\.1[\s\S]*OTHER DEALINGS IN THE FONT SOFTWARE\./);
  await appDom.closeApp(ctx.dom);
});

test('About credits every font family the page embeds', function () {
  var css = fs.readFileSync(path.join(__dirname, '..', 'src', 'fonts.css'), 'utf8');
  var template = fs.readFileSync(path.join(__dirname, '..', 'src', 'template.html'), 'utf8');
  var credits = /<ul id="aboutFontList"[\s\S]*?<\/ul>/.exec(template)[0];
  var families = css.match(/font-family: '[^']+'/g).map(function (m) { return m.slice(14, -1); });
  assert.ok(families.length > 3);
  assert.doesNotMatch(credits, /Plex/, 'nor one it no longer embeds');
  families.forEach(function (family) { assert.ok(credits.includes(family), family + ' is credited in About'); });
});

test('About gives KaTeX\'s licence, whole, as the page ships it', function () {
  var ctx = appDom.open({ width: 1400 });
  var licence = fs.readFileSync(path.join(__dirname, '..', 'node_modules', 'katex', 'LICENSE'), 'utf8').trim();
  assert.equal(ctx.doc.querySelector('#aboutKatex pre').textContent, licence);
  return appDom.closeApp(ctx.dom);
});

test('Esc and Close leave About alone, and the Settings under it stays open', async function () {
  var ctx = appDom.open({ width: 1400 });
  openSettings(ctx);
  ctx.doc.getElementById('aboutBtn').click();
  var other = new ctx.win.KeyboardEvent('keydown', { key: 'a', bubbles: true, cancelable: true });
  ctx.doc.getElementById('aboutHeading').dispatchEvent(other);
  assert.ok(appDom.shown(ctx, 'aboutModal'), 'another key closes nothing');
  var esc = new ctx.win.KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true });
  ctx.doc.getElementById('aboutHeading').dispatchEvent(esc);
  assert.ok(!appDom.shown(ctx, 'aboutModal'));
  assert.ok(appDom.shown(ctx, 'settingsModal'));
  assert.equal(ctx.doc.activeElement, ctx.doc.getElementById('aboutBtn'), 'focus goes back to what opened it');
  ctx.doc.getElementById('aboutBtn').click();
  ctx.doc.getElementById('closeAboutBtn').click();
  assert.ok(!appDom.shown(ctx, 'aboutModal'));
  ctx.doc.getElementById('aboutBtn').click();
  ctx.doc.getElementById('aboutDoneBtn').click();
  assert.ok(!appDom.shown(ctx, 'aboutModal'));
  assert.ok(appDom.shown(ctx, 'settingsModal'));
  await appDom.closeApp(ctx.dom);
});

test('a provider chosen with its key box empty says keys are never kept; a key typed takes the line away (EL-14)', async function () {
  var ctx = appDom.open({ width: 1400, settings: { provider: 'anthropic' } });
  await wait();
  openSettings(ctx, 'ai');
  await wait();
  var box = ctx.doc.getElementById('settingApiKey');
  assert.ok(appDom.shown(ctx, 'aiKeyForgotNote'));
  assert.equal(text(ctx, 'aiKeyForgotNote'), 'drafti.ng never keeps keys: type it again each time you start.');
  assert.equal(box.getAttribute('aria-describedby'), 'aiKeyForgotNote');
  typeKey(ctx, 'sk-test');
  assert.ok(!appDom.shown(ctx, 'aiKeyForgotNote'));
  assert.equal(box.getAttribute('aria-describedby'), null);
  ctx.doc.getElementById('forgetCredentialsBtn').click();
  await wait();
  assert.ok(appDom.shown(ctx, 'aiKeyForgotNote'), 'forgotten on purpose, it is asked for again');
  choose(ctx, 'none');
  await wait();
  assert.ok(!appDom.shown(ctx, 'aiKeyForgotNote'), 'no provider, no key to type');
  choose(ctx, 'ollama');
  await wait();
  assert.ok(!appDom.shown(ctx, 'aiKeyForgotNote'), 'a local Ollama takes no key');
  await appDom.closeApp(ctx.dom);
});

test('opened as a file the line shows too; where an account can keep keys it does not', async function () {
  var ctx = appDom.open({ width: 1400, settings: { provider: 'openai' } });
  openSettings(ctx, 'ai');
  await wait();
  assert.ok(appDom.shown(ctx, 'aiKeyForgotNote'));
  ctx.doc.getElementById('settingsTab-account').classList.remove('wo-hidden'); // as the hosted app shows it
  await wait();
  assert.ok(!appDom.shown(ctx, 'aiKeyForgotNote'));
  await appDom.closeApp(ctx.dom);
});

test('the first ?? that needed the key says the AI was not asked and leads to the key box; later ones don\'t repeat it (EL-14)', async function () {
  var ctx = appDom.open({ width: 1400, settings: { provider: 'anthropic' } });
  await wait();
  await askTakes(ctx);
  assert.match(toasts(ctx), /The AI was not asked: its key is not typed in\./);
  var act = ctx.doc.querySelector('#toastContainer .wo-toast-act');
  assert.equal(act.textContent, 'Type the key');
  act.click();
  await wait();
  assert.ok(appDom.shown(ctx, 'settingsModal'));
  assert.ok(appDom.shown(ctx, 'settingsPanel-ai'));
  assert.equal(ctx.doc.activeElement, ctx.doc.getElementById('settingApiKey'));
  assert.ok(appDom.shown(ctx, 'aiKeyForgotNote'));
  ctx.doc.getElementById('saveSettingsBtn').click();
  ctx.doc.getElementById('toastContainer').textContent = '';
  await askTakes(ctx);
  assert.doesNotMatch(toasts(ctx), /was not asked/, 'said once a session');
  await appDom.closeApp(ctx.dom);
});

test('?? with no provider, or with a local Ollama, is not a ?? that needed a key', async function () {
  var ctx = appDom.open({ width: 1400 });
  await wait();
  await askTakes(ctx);
  assert.doesNotMatch(toasts(ctx), /was not asked/);
  await appDom.closeApp(ctx.dom);
});
