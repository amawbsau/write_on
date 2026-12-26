'use strict';

// What Write_On says about itself and its spelling, in jsdom (stream #259, slice D3: EL-12, EL-14,
// EE-04; ADR 0051). The desktop bridge is stood in for: About and the version at the foot of
// Settings, the spelling languages beside the Spellcheck switch, the words for where the app runs,
// the line under an empty key box and the first ?? that needed the key.
var test = require('node:test');
var assert = require('node:assert/strict');
var fs = require('node:fs');
var path = require('node:path');
var appDom = require('./helpers/app-dom.js');

var ABOUT = {
  name: 'Write_On',
  version: '1.2.3',
  releases: '',
  licences: [{ title: 'The drawing bundle', text: 'MIT words' }, { title: 'The spelling dictionaries', text: 'Dictionary words' }]
};
var OFFERED = [{ code: 'en-US', name: 'English (United States)' }, { code: 'en-GB', name: 'English (United Kingdom)' }];

function wait(ms) { return new Promise(function (resolve) { setTimeout(resolve, ms || 10); }); }

/** The app as the desktop app runs it: a bridge that answers About and the spelling languages. */
function desktop(desk, options) {
  desk.chosen = desk.chosen || ['en-US'];
  desk.sets = [];
  return appDom.open(Object.assign({
    width: 1400,
    beforeParse: function (win) {
      win.electronAPI = {
        onMenuAction: function (cb) { desk.menu = cb; },
        about: function () { return Promise.resolve(Object.assign({}, ABOUT, desk.about || {})); },
        spelling: function () { return Promise.resolve({ offered: desk.offered || OFFERED, chosen: desk.chosen }); },
        setSpellLanguages: function (codes) {
          desk.sets.push(codes);
          desk.chosen = codes;
          return Promise.resolve(codes);
        }
      };
    }
  }, options));
}

function openSettings(ctx, tab) {
  ctx.doc.getElementById('settingsBtn').click();
  if (tab) ctx.doc.getElementById('settingsTab-' + tab).click();
}

function text(ctx, id) { return ctx.doc.getElementById(id).textContent; }
function boxes(ctx) { return Array.prototype.slice.call(ctx.doc.querySelectorAll('#spellLanguageList input')); }
function toasts(ctx) { return ctx.doc.getElementById('toastContainer').textContent; }

function tick(ctx, box, on) {
  box.checked = on;
  box.dispatchEvent(new ctx.win.Event('change', { bubbles: true }));
}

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

test('opened as a file, the foot of Settings offers About, with the fonts\' licence and no version to give', async function () {
  var ctx = appDom.open({ width: 1400 });
  openSettings(ctx);
  assert.equal(text(ctx, 'settingsVersion'), '');
  ctx.doc.getElementById('aboutBtn').click();
  assert.ok(appDom.shown(ctx, 'aboutModal'));
  assert.equal(ctx.doc.activeElement, ctx.doc.getElementById('aboutHeading'));
  assert.equal(text(ctx, 'aboutVersion'), '');
  assert.ok(!appDom.shown(ctx, 'aboutReleases'), 'only the desktop app has versions to fetch');
  assert.match(text(ctx, 'aboutFonts'), /Alegreya Sans[\s\S]*IBM Plex Mono[\s\S]*Caveat[\s\S]*SIL OPEN FONT LICENSE Version 1\.1[\s\S]*OTHER DEALINGS IN THE FONT SOFTWARE\./);
  assert.equal(ctx.doc.getElementById('aboutShipped').children.length, 0);
  assert.ok(!appDom.shown(ctx, 'spellLanguages'), 'a browser checks spelling in its own languages');
  await appDom.closeApp(ctx.dom);
});

test('About credits every font family the page embeds', function () {
  var css = fs.readFileSync(path.join(__dirname, '..', 'src', 'fonts.css'), 'utf8');
  var template = fs.readFileSync(path.join(__dirname, '..', 'src', 'template.html'), 'utf8');
  var credits = /<ul id="aboutFontList"[\s\S]*?<\/ul>/.exec(template)[0];
  var families = css.match(/font-family: '[^']+'/g).map(function (m) { return m.slice(14, -1); });
  assert.ok(families.length > 3);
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

test('in the desktop app, Help › About says the version and the shipped files\' licences, and nothing of new versions while they are published nowhere (EL-12, OQ-28 C)', async function () {
  var desk = {};
  var ctx = desktop(desk);
  await wait();
  desk.menu('about');
  assert.ok(appDom.shown(ctx, 'aboutModal'));
  assert.equal(text(ctx, 'aboutVersion'), 'Version 1.2.3');
  assert.ok(!appDom.shown(ctx, 'aboutReleases'), 'no line about new versions');
  assert.doesNotMatch(ctx.doc.getElementById('aboutModal').textContent, /github\.com\/amawbsau/);
  assert.equal(text(ctx, 'aboutReleasesLink'), '');
  assert.equal(ctx.doc.getElementById('aboutReleasesLink').getAttribute('href'), '#', 'and no address behind it');
  var folds = ctx.doc.querySelectorAll('#aboutShipped details');
  assert.deepEqual(Array.prototype.map.call(folds, function (f) { return f.querySelector('summary').textContent; }), ['The drawing bundle', 'The spelling dictionaries']);
  assert.equal(folds[1].querySelector('pre').textContent, 'Dictionary words');
  desk.menu('about');
  ctx.doc.getElementById('aboutDoneBtn').click();
  assert.ok(!appDom.shown(ctx, 'aboutModal'), 'asked for twice, it is open once and closes once');
  openSettings(ctx);
  assert.equal(text(ctx, 'settingsVersion'), 'Write_On 1.2.3', 'the version is at the foot of Settings too');
  await appDom.closeApp(ctx.dom);
});

test('when the desktop app names where new versions are published, About says so with a link; anything but an https address is not drawn', async function () {
  var desk = { about: { releases: 'https://example.org/write_on/releases' } };
  var ctx = desktop(desk);
  await wait();
  desk.menu('about');
  assert.ok(appDom.shown(ctx, 'aboutReleases'));
  assert.equal(text(ctx, 'aboutReleases'), 'New versions are published at example.org/write_on/releases. Write_On never looks for them itself.');
  assert.equal(ctx.doc.getElementById('aboutReleasesLink').href, 'https://example.org/write_on/releases');
  await appDom.closeApp(ctx.dom);
  for (var bad of ['javascript:alert(1)', 'file:///etc/passwd', 'http://example.org', 7, null, undefined]) {
    var other = desktop({ about: { releases: bad } });
    await wait();
    assert.ok(!appDom.shown(other, 'aboutReleases'), String(bad));
    assert.equal(other.doc.getElementById('aboutReleasesLink').getAttribute('href'), '#');
    await appDom.closeApp(other.dom);
  }
});

test('the spelling languages are the shipped ones, ticked as chosen; a tick is sent and kept (EE-04)', async function () {
  var desk = { chosen: ['en-US'] };
  var ctx = desktop(desk);
  await wait();
  openSettings(ctx, 'writing');
  assert.ok(appDom.shown(ctx, 'spellLanguages'));
  assert.deepEqual(boxes(ctx).map(function (b) { return b.parentNode.textContent + ':' + b.checked; }), ['English (United States):true', 'English (United Kingdom):false']);
  tick(ctx, boxes(ctx)[1], true);
  await wait();
  assert.equal(JSON.stringify(desk.sets), '[["en-US","en-GB"]]');
  tick(ctx, boxes(ctx)[0], false);
  await wait();
  assert.equal(JSON.stringify(desk.sets[1]), '["en-GB"]');
  assert.deepEqual(boxes(ctx).map(function (b) { return b.checked; }), [false, true]);
  assert.match(text(ctx, 'spellLanguagesNote'), /nothing is downloaded/);
  await appDom.closeApp(ctx.dom);
});

test('the last language can\'t be cleared, and the note says how to stop the underlines; with Spellcheck off the list is set aside', async function () {
  var desk = { chosen: ['en-GB'] };
  var ctx = desktop(desk);
  await wait();
  openSettings(ctx, 'writing');
  tick(ctx, boxes(ctx)[1], false);
  await wait();
  assert.deepEqual(desk.sets, []);
  assert.equal(boxes(ctx)[1].checked, true);
  assert.match(text(ctx, 'spellLanguagesNote'), /at least one language.*turn Spellcheck off/);
  assert.equal(ctx.doc.getElementById('spellLanguages').disabled, false);
  var onOff = ctx.doc.getElementById('settingSpellcheck');
  onOff.checked = false;
  onOff.dispatchEvent(new ctx.win.Event('change', { bubbles: true }));
  assert.equal(ctx.doc.getElementById('spellLanguages').disabled, true);
  await appDom.closeApp(ctx.dom);
});

test('a desktop app that ships no dictionary shows no list', async function () {
  var ctx = desktop({ offered: [], chosen: [] });
  await wait();
  openSettings(ctx, 'writing');
  assert.ok(!appDom.shown(ctx, 'spellLanguages'));
  await appDom.closeApp(ctx.dom);
});

test('the desktop app\'s words name Write_On, not a tab or a browser (EL-14)', async function () {
  var ctx = desktop({});
  await wait();
  openSettings(ctx, 'ai');
  assert.equal(text(ctx, 'aiCredentialsNote'), 'Credentials are session-only. Closing Write_On forgets API, Ghost and LinkedIn secrets.');
  assert.doesNotMatch(text(ctx, 'aiKeysNote'), /tab|browser/);
  await appDom.closeApp(ctx.dom);
});

test('a provider chosen with its key box empty says keys are never kept; a key typed takes the line away (EL-14)', async function () {
  var ctx = desktop({}, { settings: { provider: 'anthropic' } });
  await wait();
  openSettings(ctx, 'ai');
  await wait();
  var box = ctx.doc.getElementById('settingApiKey');
  assert.ok(appDom.shown(ctx, 'aiKeyForgotNote'));
  assert.equal(text(ctx, 'aiKeyForgotNote'), 'Write_On never keeps keys: type it again each time you start.');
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
  var ctx = desktop({}, { settings: { provider: 'anthropic' } });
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
  var ctx = desktop({});
  await wait();
  await askTakes(ctx);
  assert.doesNotMatch(toasts(ctx), /was not asked/);
  await appDom.closeApp(ctx.dom);
});
