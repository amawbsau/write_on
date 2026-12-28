'use strict';

// A change of theme is eased (ADR 0073, amended). A transition already running carries on after
// `wo-look-easing` leaves <html>, and on a busy machine starts late, so a journey that measures
// colours waits for the transitions themselves to end, not for the class to go.

/** Resolves once every transition running on the page has finished. Takes a page or an Electron window. */
function lookSettled(page) {
  return page.evaluate(function () {
    return Promise.all(document.getAnimations()
      .filter(function (a) { return a.transitionProperty; })
      .map(function (a) { return a.finished.catch(function () {}); }));
  });
}

module.exports = { lookSettled: lookSettled };
