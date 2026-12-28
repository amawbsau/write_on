'use strict';

// The page's look, the window's chrome and the view modes (stream #188, app-split step 6 part 20:
// src/look-ui.js and src/view-modes-ui.js): what each change stores in settings, byte for byte, and
// what it sets on the page, at desktop, tablet and phone widths. Written on the code as it stood in
// app.js, before the move.
var test = require('node:test');
var assert = require('node:assert/strict');
var fs = require('node:fs');
var path = require('node:path');
var appDom = require('./helpers/app-dom.js');
var byId = appDom.byId;

var KEPT = path.join(__dirname, 'fixtures', 'look-stored.json');
var IDS = ['minimalHud', 'framelessSettingRow', 'minWinControls'];

/** `actual` is what was kept when this was written on the code before the move. */
function asKept(name, actual) {
  var kept = fs.existsSync(KEPT) ? JSON.parse(fs.readFileSync(KEPT, 'utf8')) : {};
  if (process.env.PIN_LOOK) {
    kept[name] = actual;
    var lines = Object.keys(kept).map(function (key) { return JSON.stringify(key) + ': ' + JSON.stringify(kept[key]); });
    fs.writeFileSync(KEPT, '{\n' + lines.join(',\n') + '\n}\n');
  }
  assert.deepEqual(actual, kept[name], name);
}

function block(id, type, text) { return { id: id, type: type, variants: [text], activeVariant: 0 }; }

function draft() {
  return { id: 'doc-a', title: 'Harbour', createdAt: 1, updatedAt: 2, overflow: [], meta: {}, blocks: [block('b0', 'h1', 'Harbour'), block('b1', 'p', 'The boats came in late.')] };
}

/** A matchMedia that answers width queries by `width` and the system's dark by `media.dark`. */
function fakeMedia(width, media) {
  return function (query) {
    var max = /max-width:\s*(\d+)px/.exec(query);
    var isScheme = /prefers-color-scheme: dark/.test(query);
    var list = {
      get matches() {
        if (isScheme) return media.dark;
        if (max) return width <= Number(max[1]);
        return false;
      },
      addEventListener: function (type, fn) { if (isScheme) media.listeners.push(fn); },
      removeEventListener: function () {}
    };
    return list;
  };
}

function fakeElectron(calls, extra) {
  return Object.assign({
    windowAction: function (action, data) {
      calls.push([action, data === undefined ? null : JSON.parse(JSON.stringify(data))]);
      return Promise.resolve(action === 'getWindowState' ? calls.windowState : null);
    },
    setSpellcheck: function (on) { calls.push(['setSpellcheck', on]); },
    onSystemScheme: function (fn) { calls.scheme = fn; },
    onMenuAction: function (fn) { calls.menu = fn; }
  }, extra);
}

async function open(options) {
  var opts = options || {};
  var media = { dark: Boolean(opts.dark), listeners: [] };
  var calls = [];
  calls.windowState = opts.windowState || {};
  var ctx = appDom.open({
    drafts: [draft()],
    settings: opts.settings,
    url: opts.url,
    width: opts.width || 1280,
    beforeParse: function (win) {
      win.matchMedia = fakeMedia(opts.width || 1280, media);
      if (opts.electron) win.electronAPI = fakeElectron(calls, opts.electron);
      if (opts.beforeParse) opts.beforeParse(win);
    }
  });
  ctx.media = media;
  ctx.calls = calls;
  ctx.state = ctx.App.getState();
  await appDom.settle(ctx);
  return ctx;
}

async function close(ctx) { await appDom.closeApp(ctx.dom); }

function attributes(node) {
  var out = {};
  // wo-look-easing is on for a moment after a change of theme (tests/look-ease.journey.test.js): not a state.
  Array.from(node.attributes).forEach(function (a) { if (a.name !== 'data-booted') out[a.name] = a.value.replace('wo-look-easing ', ''); });
  return out;
}

function classes(ctx, id) { return byId(ctx, id) ? byId(ctx, id).className : null; }

/** What the look, the chrome and the views show on the page. */
function page(ctx) {
  var doc = ctx.doc;
  var dots = byId(ctx, 'minMarksBtn');
  var out = {
    html: attributes(doc.documentElement),
    favicon: byId(ctx, 'woFavicon').getAttribute('data-active-scheme'),
    faviconIsDark: byId(ctx, 'woFavicon').getAttribute('href') === byId(ctx, 'woFaviconDark').getAttribute('href'),
    themeColour: byId(ctx, 'themeColorMeta').getAttribute('content'),
    radios: Array.from(doc.querySelectorAll('#viewModeSwitch [data-mode], #mobileViewModeSwitch [data-mode]')).map(function (b) {
      return [b.getAttribute('data-mode'), b.getAttribute('aria-checked'), b.hidden, b.className];
    }),
    dots: [dots.getAttribute('data-mode'), dots.getAttribute('data-dots'), dots.getAttribute('aria-label'), dots.title,
      dots.querySelector('svg').getAttribute('viewBox'),
      Array.from(dots.querySelectorAll('.wo-mid-dot')).map(function (d) { return d.getAttribute('data-dot') + ':' + d.getAttribute('cx'); }).join(' '),
      dots.querySelector('.wo-mid-on').getAttribute('width')],
    countTitle: byId(ctx, 'minCountText').getAttribute('data-view-title'),
    choices: ['settingTheme', 'settingHighlight'].map(function (name) {
      var on = doc.querySelector('input[name="' + name + '"]:checked');
      return on ? on.value : null;
    }),
    classes: IDS.concat(['chromeToggleBtn', 'spineViewBtn', 'minOverflowBtn']).map(function (id) { return classes(ctx, id); }),
    controlsIn: byId(ctx, 'minWinControls').parentNode.className,
    checks: ['settingMinimalChrome', 'settingFramelessWindow', 'craftSpineToggle', 'craftTodaysInkToggle'].map(function (id) { return byId(ctx, id).checked; }),
    spell: [byId(ctx, 'pageView').getAttribute('spellcheck'), byId(ctx, 'docTitleInput').getAttribute('spellcheck'),
      doc.querySelector('#editorContainer .wo-editable').getAttribute('spellcheck')],
    trim: byId(ctx, 'labTrimSourceTag') ? byId(ctx, 'labTrimSourceTag').textContent : null,
    lab: ctx.state.labOpen
  };
  return out;
}

function toasts(ctx) { return Array.from(ctx.doc.querySelectorAll('#toastContainer .wo-toast')).map(function (n) { return n.textContent; }); }

function stored(ctx) { return ctx.win.localStorage.getItem(appDom.KEYS.settings); }

function record(name, ctx) {
  asKept(name, { stored: stored(ctx), page: page(ctx), toasts: toasts(ctx), calls: ctx.calls.slice() });
  ctx.calls.length = 0;
}

/** Chosen as a writer chooses it: by a click, which also fires the change. */
function choose(ctx, group, value) {
  ctx.doc.querySelector('input[name="' + group + '"][value="' + value + '"]').click();
}

function set(ctx, id, value, type) {
  var node = byId(ctx, id);
  if (typeof value === 'boolean') node.checked = value;
  else node.value = value;
  node.dispatchEvent(new ctx.win.Event(type || 'change', { bubbles: true }));
}

function click(ctx, selector) { ctx.doc.querySelector(selector).click(); }

var THEMES = ['light', 'dark', 'jason-midnight', 'gwilym-light', 'gwilym-dark', 'tock-light', 'tock-dark', 'fizzy-light', 'fizzy-dark'];

test('a first boot, and the themes chosen one after another', async function () {
  var ctx = await open();
  record('boot: no settings', ctx);
  THEMES.concat('light').forEach(function (id) {
    choose(ctx, 'settingTheme', id);
    record('theme ' + id, ctx);
  });
  await close(ctx);
});

test('the other choices of the page\'s look', async function () {
  var ctx = await open();
  set(ctx, 'settingFontSize', '23', 'input');
  record('text size 23', ctx);
  set(ctx, 'settingFontSize', '15', 'input');
  record('text size 15', ctx);
  set(ctx, 'settingFont', 'mono');
  record('font mono', ctx);
  choose(ctx, 'settingHighlight', ctx.doc.querySelectorAll('input[name="settingHighlight"]')[1].value);
  record('marker', ctx);
  set(ctx, 'settingHighContrast', true);
  record('high contrast', ctx);
  set(ctx, 'settingGhostOpacity', '80', 'input');
  record('ghost opacity', ctx);
  set(ctx, 'settingSpellcheck', false);
  record('spelling off', ctx);
  set(ctx, 'settingAudio', true);
  record('audio on', ctx);
  await close(ctx);
});

test('stored values the page can\'t use fall back, and stay stored as they were', async function () {
  var ctx = await open({ settings: { theme: 'nope', font: 'nope', highlight: '', fontSize: 'x', ghostOpacity: 1, chrome: 'other', viewMode: 'skim' } });
  record('boot: unusable settings', ctx);
  await close(ctx);
});

test('the system\'s light and dark', async function () {
  var ctx = await open({ settings: { theme: 'system' }, dark: true });
  record('system, dark at boot', ctx);
  ctx.media.dark = false;
  ctx.media.listeners.forEach(function (fn) { fn({ matches: false }); });
  record('system, turned light', ctx);
  choose(ctx, 'settingTheme', 'jason-midnight');
  ctx.media.dark = true;
  ctx.media.listeners.forEach(function (fn) { fn({ matches: true }); });
  record('a chosen theme, system turned dark', ctx);
  ctx.App.syncFaviconForColorScheme(false);
  record('favicon forced light', ctx);
  await close(ctx);
});

test('a visit\'s theme is shown and never stored, until a theme is chosen', async function () {
  var ctx = await open({ url: 'http://localhost/#theme=tock', dark: true });
  record('visit in tock', ctx);
  choose(ctx, 'settingTheme', 'dark');
  record('visit ended by a choice', ctx);
  await close(ctx);
});

test('the view modes: the switch, its dots and the count line, and the Lab on Review and back', async function () {
  var ctx = await open({ settings: { theme: 'light' } });
  record('boot: stored light', ctx);
  click(ctx, '#viewModeSwitch [data-mode="review"]');
  record('review chosen', ctx);
  click(ctx, '#viewModeSwitch [data-mode="write"]');
  record('write chosen', ctx);
  click(ctx, '#viewModeSwitch [data-mode="review"]');
  click(ctx, '#closeLabBtn');
  record('review, lab closed', ctx);
  click(ctx, '#viewModeSwitch [data-mode="review"]');
  record('review chosen again', ctx);
  click(ctx, '#mobileViewModeSwitch [data-mode="edits"]');
  record('edits chosen on the sheet', ctx);
  set(ctx, 'settingSkimView', true);
  record('skim on', ctx);
  assert.equal(ctx.App.setViewMode('skim'), 'skim');
  record('skim chosen', ctx);
  assert.equal(ctx.App.setViewMode('nonsense'), 'skim');
  set(ctx, 'settingSkimView', false);
  record('skim off while in it', ctx);
  assert.equal(ctx.App.getViewMode(), 'edits');
  await close(ctx);
});

test('outline view and Today\'s Ink', async function () {
  var ctx = await open();
  ctx.App.toggleSpineView();
  record('spine on', ctx);
  set(ctx, 'craftSpineToggle', false);
  record('spine off', ctx);
  ctx.App.toggleTodaysInk();
  record('ink on', ctx);
  set(ctx, 'craftTodaysInkToggle', false);
  record('ink off', ctx);
  await close(ctx);
});

test('focus mode, on and off, and a launch into it', async function () {
  var ctx = await open({ settings: { viewMode: 'edits' } });
  click(ctx, '#chromeToggleBtn');
  record('minimal', ctx);
  click(ctx, '#viewModeSwitch [data-mode="review"]');
  record('minimal, review chosen', ctx);
  assert.equal(ctx.App.toggleMinimalChrome(), 'full');
  record('full again', ctx);
  set(ctx, 'settingMinimalChrome', true);
  record('minimal by the switch', ctx);
  await close(ctx);
  var again = await open({ settings: { viewMode: 'review', chrome: 'minimal' } });
  record('boot: minimal review', again);
  await close(again);
});

[[1280, 'desktop'], [900, 'tablet'], [384, 'phone']].forEach(function (size) {
  test('a launch into Review, then a choice of Review, on a ' + size[1], async function () {
    var ctx = await open({ width: size[0], settings: { viewMode: 'review', theme: 'jason-midnight' } });
    record(size[1] + ': boot into review', ctx);
    click(ctx, '#mobileViewModeSwitch [data-mode="write"]');
    click(ctx, '#mobileViewModeSwitch [data-mode="review"]');
    record(size[1] + ': review chosen', ctx);
    click(ctx, '#mobileFocusBtn');
    record(size[1] + ': focus from More', ctx);
    await close(ctx);
  });
});

test('full screen in a browser, and on an iPad', async function () {
  var asked = [];
  var ctx = await open();
  ctx.doc.documentElement.requestFullscreen = function () { asked.push('enter'); return Promise.reject(new Error('no')); };
  ctx.doc.exitFullscreen = function () { asked.push('leave'); };
  click(ctx, '#menuFullScreen');
  Object.defineProperty(ctx.doc, 'fullscreenElement', { value: ctx.doc.documentElement, configurable: true });
  click(ctx, '#settingFullScreenBtn');
  await appDom.settle(ctx);
  assert.deepEqual(asked, ['enter', 'leave']);
  assert.deepEqual(toasts(ctx), []);
  await close(ctx);
  var ipad = await open({ beforeParse: function (win) { Object.defineProperty(win.navigator, 'userAgent', { value: 'iPad', configurable: true }); } });
  click(ipad, '#menuFullScreen');
  assert.deepEqual(toasts(ipad), ['On iPad, Add to Home Screen for full screen that stays while you type']);
  await close(ipad);
});

test('the desktop window: its look, its title bar, its frame and full screen', async function () {
  var ctx = await open({
    electron: {},
    settings: { theme: 'system' },
    windowState: { frameless: true, systemDark: true, accent: '#123456', look: { windows: true, titleBarOverlay: true, mica: true } }
  });
  record('desktop: boot', ctx);
  ctx.calls.scheme({ dark: false });
  record('desktop: system light', ctx);
  ctx.calls.scheme(null);
  record('desktop: system says nothing more', ctx);
  choose(ctx, 'settingTheme', 'gwilym-dark');
  record('desktop: theme', ctx);
  set(ctx, 'settingFramelessWindow', false);
  await appDom.settle(ctx);
  record('desktop: framed', ctx);
  assert.equal(await ctx.App.toggleFramelessWindow(), true);
  record('desktop: frameless', ctx);
  ctx.calls.menu('toggle-minimal-chrome');
  record('desktop: minimal and frameless', ctx);
  ctx.calls.menu('toggle-spine');
  record('desktop: spine from the menu', ctx);
  click(ctx, '#menuFullScreen');
  record('desktop: full screen', ctx);
  await close(ctx);
});
