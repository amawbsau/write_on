/*
 * Write_On Boot
 * The page before its script has run (stream #21, slice loading). The template's first element is
 * a note, "Loading Write_On…", and the stylesheet (styles/boot.css) shows it and nothing else until
 * the page's root says the script has started: on a slow connection a browser draws the template
 * long before the script at its end arrives, and none of its controls work until then. The app's
 * first lines call start(), in the same task that draws the page, so nothing is painted between.
 * A script that stops before the page is drawn (app.js sets data-booted) says so in the same place
 * rather than leave a half-made page. The document and the window are passed in.
 */
(function (root) {
  'use strict';

  var ATTRIBUTE = 'data-boot';
  var STARTED = 'started';
  var FAILED = 'failed';
  var DRAWN = 'data-booted';

  function start(doc, win) {
    var html = doc.documentElement;
    html.setAttribute(ATTRIBUTE, STARTED);
    win.addEventListener('error', function () {
      if (!html.hasAttribute(DRAWN)) html.setAttribute(ATTRIBUTE, FAILED);
    });
  }

  var WriteOnBoot = { ATTRIBUTE: ATTRIBUTE, STARTED: STARTED, FAILED: FAILED, start: start };

  root.WriteOnBoot = WriteOnBoot;
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = WriteOnBoot;
  }
})(typeof globalThis !== 'undefined' ? globalThis : this);
