'use strict';

// A change of theme is eased (ADR 0073, amended). A transition already running carries on after
// `wo-look-easing` leaves <html>, and one cut short by the page being redrawn is started again, so
// a journey that measures colours waits until the class is gone and no transition is left.

/** Resolves once the change of look has finished. Takes a page or an Electron window. */
function lookSettled(page) {
  return page.waitForFunction(function () {
    return !document.documentElement.classList.contains('wo-look-easing') &&
      !document.getAnimations().some(function (a) { return a.transitionProperty; });
  });
}

module.exports = { lookSettled: lookSettled };
