'use strict';

// A first launch opens an empty draft in Write view, with the sample draft kept in the Library
// (ADR 0067). Most journeys were written on the sample, open, with its marks showing; they pass
// their browser through sampleFirst(), which sets window.__WRITE_ON_SAMPLE_FIRST__ before each page
// boots. The app then starts as those journeys expect: on the sample alone, in Review until a view
// is chosen, and with nothing offered at the foot of the window. That is a state a writer reaches
// (the sample opened, Review chosen), not one the app starts in; the journeys of the first launch
// itself (tests/december-f3.*, tests/sample-draft.journey.test.js) leave the flag unset.
//
// The sample those pages open on is the tests' own, tests/fixtures/sample-draft.md, put in the place
// of the app's (src/welcome.js) as the page loads, so the app's sample can change without touching
// them (the cut, P4). A first launch with the flag unset opens on the app's.

var fs = require('node:fs');
var path = require('node:path');

var MARKDOWN = fs.readFileSync(path.join(__dirname, '..', 'fixtures', 'sample-draft.md'), 'utf8')
  .replace(/\r\n/g, '\n').replace(/\n$/, '');
var TITLE = MARKDOWN.split('\n')[0].replace(/^# /, '');

/**
 * Mark a window, before the page's scripts run, as a journey written on the sample. It runs in the
 * page too (FLAG_SCRIPT holds its source), so it reads nothing but what it is given.
 */
function markSampleFirst(win, markdown, title) {
  win.__WRITE_ON_SAMPLE_FIRST__ = true;
  Object.defineProperty(win, 'WriteOnWelcome', {
    configurable: true,
    enumerable: true,
    set: function (welcome) {
      if (typeof welcome.createWelcomeDocument !== 'function') {
        throw new Error('tests/helpers/sample-first.js replaces createWelcomeDocument, which the app no longer has');
      }
      welcome.createWelcomeDocument = function fixtureSample() {
        return win.WriteOnCore.parseWorkingMarkdown(markdown, { title: title });
      };
      Object.defineProperty(win, 'WriteOnWelcome', { configurable: true, enumerable: true, writable: true, value: welcome });
    }
  });
}

/** markSampleFirst() for a window in this process (jsdom). */
function windowSampleFirst(win) {
  markSampleFirst(win, MARKDOWN, TITLE);
}

var FLAG_SCRIPT = '(' + markSampleFirst + ')(window, ' + JSON.stringify(MARKDOWN) + ', ' + JSON.stringify(TITLE) + ');';

/** Mark one context's pages as journeys written on the sample. */
function contextSampleFirst(context) {
  return context.addInitScript(FLAG_SCRIPT).then(function () { return context; });
}

/** The browser, with every context it makes (newContext, and newPage's own) marked. */
function sampleFirst(browser) {
  var newContext = browser.newContext.bind(browser);
  browser.newContext = function (options) {
    return newContext(options).then(contextSampleFirst);
  };
  return browser;
}

module.exports = {
  sampleFirst: sampleFirst,
  contextSampleFirst: contextSampleFirst,
  windowSampleFirst: windowSampleFirst,
  FLAG_SCRIPT: FLAG_SCRIPT,
  MARKDOWN: MARKDOWN
};
