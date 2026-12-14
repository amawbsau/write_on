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
var JSDOM = require('jsdom').JSDOM;
var build = require('../../scripts/build-single-html.js');

var ROOT = path.resolve(__dirname, '..', '..');
var HTML_PATH = path.join(ROOT, 'write_on.html');

var cachedSourcePage = null;

// Every window opened here is closed once the file's tests are done, so a page's own timers
// (the save status says "Saved 5 minutes ago" again every few seconds, slice U10) can't keep
// the test process alive after a test that doesn't close its window.
var opened = [];
require('node:test').after(function () {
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

function pageHtml() {
  if (!sourceMode()) return fs.readFileSync(HTML_PATH, 'utf8');
  if (!cachedSourcePage) cachedSourcePage = build.buildHtmlString(undefined, { omitScripts: true });
  return cachedSourcePage;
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
 * options.firstRunTour leave the first-run tour on (the tour's own tests)
 */
function openApp(options) {
  var opts = options || {};
  var dom = new JSDOM(pageHtml(), {
    url: opts.url || 'http://localhost/',
    runScripts: 'dangerously',
    pretendToBeVisual: true,
    beforeParse: function (win) {
      // Every test boots a fresh page, so every one would open the tour of the controls (slice
      // T1); only the tour's own tests ask for it.
      if (!opts.firstRunTour) win.__WRITE_ON_NO_FIRST_RUN_TOUR__ = true;
      if (typeof opts.beforeParse === 'function') opts.beforeParse(win);
      seedStorage(win, opts.storage);
    }
  });
  opened.push(dom);
  if (sourceMode()) {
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

/** Wait for the app's boot (the recovery store read) and any pending save, then close it. */
async function closeApp(dom) {
  var app = dom.window.WriteOnApp;
  var state = app && app.getState ? app.getState() : null;
  if (state && state.recoveryReady) await state.recoveryReady;
  await new Promise(function (resolve) { setTimeout(resolve, SAVE_DEBOUNCE_MS + 60); });
  dom.window.close();
}

module.exports = {
  openApp: openApp,
  closeApp: closeApp,
  stubBrowserServices: stubBrowserServices,
  sourceMode: sourceMode,
  HTML_PATH: HTML_PATH
};
