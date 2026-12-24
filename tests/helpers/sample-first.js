'use strict';

// A first launch opens an empty draft in Write view, with the sample draft kept in the Library
// (ADR 0067). Most journeys were written on the sample, open, with its marks showing; they pass
// their browser through sampleFirst(), which sets window.__WRITE_ON_SAMPLE_FIRST__ before each page
// boots. The app then starts as those journeys expect: on the sample alone, in Review until a view
// is chosen, and with nothing offered at the foot of the window. That is a state a writer reaches
// (the sample opened, Review chosen), not one the app starts in; the journeys of the first launch
// itself (tests/december-f3.*, tests/tour.*) leave the flag unset.

var FLAG_SCRIPT = 'window.__WRITE_ON_SAMPLE_FIRST__ = true;';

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

module.exports = { sampleFirst: sampleFirst, contextSampleFirst: contextSampleFirst, FLAG_SCRIPT: FLAG_SCRIPT };
