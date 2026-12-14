'use strict';

// Every Chromium journey boots a fresh page, so every one would be a first run and open the tour
// of the controls (slice T1). The journeys pass their browser through withoutTour(), which sets
// window.__WRITE_ON_NO_FIRST_RUN_TOUR__ before each page boots; the app then skips the first-run
// tour. The tour's own journeys (tests/tour.journey.test.js) leave it unset.

var FLAG_SCRIPT = 'window.__WRITE_ON_NO_FIRST_RUN_TOUR__ = true;';

/** Mark one context's pages as tests that don't want the first-run tour. */
function contextWithoutTour(context) {
  return context.addInitScript(FLAG_SCRIPT).then(function () { return context; });
}

/** The browser, with every context it makes (newContext, and newPage's own) marked. */
function withoutTour(browser) {
  var newContext = browser.newContext.bind(browser);
  browser.newContext = function (options) {
    return newContext(options).then(contextWithoutTour);
  };
  return browser;
}

module.exports = { withoutTour: withoutTour, contextWithoutTour: contextWithoutTour, FLAG_SCRIPT: FLAG_SCRIPT };
