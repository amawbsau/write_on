'use strict';

// One way for every jsdom test to open the app (docs/QUALITY.md, "Coverage of the app").
//
// By default it opens the built write_on.html: the artefact people use, with all its scripts
// inline. With WRITE_ON_SOURCE_SCRIPTS=1 (set by `npm run coverage`) it opens the same page
// built without its inline script and runs each source file under its own path instead, so
// V8's coverage maps back to src/*.js. Both modes run the same code in the same order.

var fs = require('node:fs');
var path = require('node:path');
var vm = require('node:vm');
require('./selector-cache.js'); // before jsdom
var JSDOM = require('jsdom').JSDOM;
var VirtualConsole = require('jsdom').VirtualConsole;
var build = require('../../scripts/build-single-html.js');
var sampleFirst = require('./sample-first.js');

var ROOT = path.resolve(__dirname, '..', '..');
var HTML_PATH = path.join(ROOT, 'write_on.html');

var cachedSourcePage = null;

// Every window opened here is closed once the file's tests are done, so a page's own timers
// (the save status says "Saved 5 minutes ago" again every few seconds, slice U10) can't keep
// the test process alive after a test that doesn't close its window. Not before its saves are
// done (`saved`, below): this runs ahead of any `after` a test file adds, so it is the one chance.
var opened = [];
require('node:test').after(async function () {
  await Promise.all(opened.map(function (dom) { return saved(dom.window); }));
  opened.forEach(function (dom) {
    try { dom.window.close(); } catch (_) { /* already closed */ }
  });
});

function sourceMode() {
  return process.env.WRITE_ON_SOURCE_SCRIPTS === '1';
}

function sourceScripts() {
  return [build.katexScriptPath()].concat(build.SOURCE_SCRIPTS.map(function (name) {
    return path.join(ROOT, 'src', name);
  }));
}

/**
 * The page without its script, in two pieces: the markup with its first style element empty, and
 * that element's text. jsdom's HTML parser reads text a character at a time and adds it to the node
 * a word at a time, so the 600 KB stylesheet was a third of the time every window took to open.
 */
function sourcePage() {
  if (cachedSourcePage) return cachedSourcePage;
  var html = build.buildHtmlString({ omitScripts: true });
  var from = html.indexOf('<style>') + '<style>'.length;
  var to = html.indexOf('</style>', from);
  cachedSourcePage = { html: html, markup: html.slice(0, from) + html.slice(to), css: html.slice(from, to) };
  return cachedSourcePage;
}

function pageHtml() {
  return sourceMode() ? sourcePage().markup : fs.readFileSync(HTML_PATH, 'utf8');
}

/** Put the stylesheet back whole, before any script runs: the same document as parsing it in place. */
function restoreStylesheet(document) {
  document.querySelector('style').textContent = sourcePage().css;
}

/**
 * The page's console, sent to Node's as jsdom does by default, less the one thing jsdom is known
 * not to read: the page number's style element, a margin box in @page (ADR 0076). Any other
 * stylesheet jsdom refuses is still said, and tests/print-styles.test.js holds that it is only this one.
 */
function pageConsole() {
  var virtualConsole = new VirtualConsole();
  virtualConsole.sendTo(console, { omitJSDOMErrors: true });
  virtualConsole.on('jsdomError', function (err) {
    if (err.message === 'Could not parse CSS stylesheet' && /^\s*(\/\*[^]*?\*\/\s*)*@page \{ @bottom-center /.test(String(err.detail))) return;
    console.error(err.stack, err.detail);
  });
  return virtualConsole;
}

function seedStorage(win, storage) {
  Object.keys(storage || {}).forEach(function (key) {
    win.localStorage.setItem(key, storage[key]);
  });
}

/**
 * Open the app in jsdom.
 * options.url         page URL (default http://localhost/)
 * options.storage     localStorage entries to seed before the app boots
 * options.beforeParse called with the window before the page parses, for stubs
 * options.firstRun    a real first launch: an empty draft in Write, the line offered (ADR 0067)
 * options.appSample   sample-first on the app's own sample, for the tests that are about it
 */
function openApp(options) {
  var opts = options || {};
  var dom = new JSDOM(pageHtml(), {
    url: opts.url || 'http://localhost/',
    virtualConsole: pageConsole(),
    runScripts: 'dangerously',
    pretendToBeVisual: true,
    beforeParse: function (win) {
      // Most tests were written on the sample draft, open, in Review (tests/helpers/sample-first.js);
      // the tests of the first launch itself ask for it.
      if (opts.appSample) win.__WRITE_ON_SAMPLE_FIRST__ = true;
      else if (!opts.firstRun) sampleFirst.windowSampleFirst(win);
      // Every place the app runs has TextEncoder (src/bytes.js); jsdom's window alone doesn't.
      if (!win.TextEncoder) win.TextEncoder = TextEncoder;
      // Nor TextDecoder, which reads a stored drawing's SVG (src/drawings.js).
      if (!win.TextDecoder) win.TextDecoder = TextDecoder;
      if (typeof opts.beforeParse === 'function') opts.beforeParse(win);
      seedStorage(win, opts.storage);
    }
  });
  opened.push(dom);
  if (sourceMode()) {
    restoreStylesheet(dom.window.document);
    var context = dom.getInternalVMContext();
    sourceScripts().forEach(function (file) {
      new vm.Script(fs.readFileSync(file, 'utf8'), { filename: file }).runInContext(context);
    });
  }
  return dom;
}

/** Stubs most tests need: object URLs, anchor clicks (downloads) and a clipboard. */
function stubBrowserServices(win) {
  win.URL.createObjectURL = function () {
    return 'blob:test-url';
  };
  win.URL.revokeObjectURL = function () {};
  win.HTMLAnchorElement.prototype.click = function () {};
  var clipText = '';
  if (!win.navigator.clipboard) {
    win.navigator.clipboard = {
      writeText: async function (txt) {
        clipText = String(txt == null ? '' : txt);
      },
      readText: async function () {
        return clipText;
      }
    };
  }
}

var SAVE_DEBOUNCE_MS = 180; // scheduleSave in src/app.js

var SAVE_DEADLINE_MS = 30000;

/** Whether a save is still waiting its turn, or still at the database (tests/helpers/memory-idb.js). */
function saving(win) {
  if (!win.document) return false; // closed already: its timers are gone, and the save with them
  var app = win.WriteOnApp;
  var state = app && app.getState ? app.getState() : null;
  if (state && state.dirtySaveTimer) return true;
  var db = win.indexedDB;
  return Boolean(db && db.pending && db.pending() > 0);
}

/**
 * Wait until the page has finished saving. Closing a window takes its document and its timers, but
 * not the in-memory database's steps, which run on Node's: a save still there would go on in a page
 * with no document, and fail the file after its tests had passed.
 */
async function saved(win) {
  var deadline = Date.now() + SAVE_DEADLINE_MS;
  while (saving(win)) {
    if (Date.now() > deadline) throw new Error('the page did not finish saving in ' + SAVE_DEADLINE_MS + ' ms');
    await new Promise(function (resolve) { setTimeout(resolve, 5); });
  }
}

/** Wait for the app's boot (the recovery store read) and any pending save, then close it. */
async function closeApp(dom) {
  var app = dom.window.WriteOnApp;
  var state = app && app.getState ? app.getState() : null;
  if (state && state.recoveryReady) await state.recoveryReady;
  await new Promise(function (resolve) { setTimeout(resolve, SAVE_DEBOUNCE_MS + 60); });
  await saved(dom.window);
  dom.window.close();
}


// The stored shapes are the app's contract: each key is written once, here.
var KEYS = {
  docs: 'writeon_docs_v1',
  settings: 'writeon_settings_v1',
  snapshots: 'writeon_snapshots_v1',
  log: 'writeon_log_v1',
  sync: 'writeon_sync_v1',
  device: 'writeon_device_v1',
  starters: 'writeon_starters_v1',
  place: 'writeon_place_v1',
  proxy: 'writeon_proxy'
};

/**
 * Open the app with its browser services stubbed, and hand back the handles a journey uses:
 * { dom, win, doc, App, Core }.
 * options.drafts    an array of drafts (the first is current) or { activeDocId, docs }, stored as the drafts
 * options.settings  an object stored as the settings
 * options.storage   other localStorage entries (name: string)
 * options.width     the window's innerWidth
 * options.url, options.firstRun, options.appSample, options.beforeParse  as for openApp (beforeParse runs after the stubs)
 */
function open(options) {
  var opts = options || {};
  var storage = Object.assign({}, opts.storage);
  if (opts.drafts) {
    var store = Array.isArray(opts.drafts) ? { activeDocId: opts.drafts[0].id, docs: opts.drafts } : opts.drafts;
    storage[KEYS.docs] = JSON.stringify(store);
  }
  if (opts.settings) storage[KEYS.settings] = JSON.stringify(opts.settings);
  var dom = openApp({
    url: opts.url,
    firstRun: opts.firstRun,
    appSample: opts.appSample,
    storage: storage,
    beforeParse: function (win) {
      stubBrowserServices(win);
      if (opts.width) Object.defineProperty(win, 'innerWidth', { value: opts.width, configurable: true });
      if (typeof opts.beforeParse === 'function') opts.beforeParse(win);
    }
  });
  var win = dom.window;
  return { dom: dom, win: win, doc: win.document, App: win.WriteOnApp, Core: win.WriteOnCore };
}

/** The element with this id. */
function byId(ctx, id) {
  return ctx.doc.getElementById(id);
}

/** Is it shown: the element exists and neither it nor an ancestor carries .wo-hidden. */
function shown(ctx, id) {
  var node = byId(ctx, id);
  return Boolean(node) && !node.closest('.wo-hidden');
}

/** Wait for the app's boot and its pending save (the app stays open). */
async function settle(ctx) {
  var state = ctx.App && ctx.App.getState ? ctx.App.getState() : null;
  if (state && state.recoveryReady) await state.recoveryReady;
  await new Promise(function (resolve) { setTimeout(resolve, SAVE_DEBOUNCE_MS + 60); });
}

module.exports = {
  sourcePage: sourcePage,
  restoreStylesheet: restoreStylesheet,
  KEYS: KEYS,
  open: open,
  byId: byId,
  shown: shown,
  settle: settle,
  openApp: openApp,
  closeApp: closeApp,
  stubBrowserServices: stubBrowserServices,
  sourceMode: sourceMode,
  HTML_PATH: HTML_PATH
};
