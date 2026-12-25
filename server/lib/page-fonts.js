'use strict';

// The typefaces a writer may choose for their published pages and index (issue #158, PP5; docs/adr/0028):
// the reader's own serif (the default: nothing to fetch), or one of the app's embedded faces that suit
// reading (SIL OFL 1.1, as in src/fonts.css). The faces' files are read once, at start, from the page the
// server already serves (the committed build holds them, base64 in its @font-face rules), and served from
// this origin at /@/fonts/<name>.woff2 by a fixed name: a request's path only ever picks one of these
// names, it never reaches the file system. Each face's CSS is fixed here, so each has its own stylesheet
// hash in the page's policy (page-html.js).
var pageShell = require('./page-shell.js');

var FONT_PATH = /^\/@\/fonts\/([a-z0-9-]+\.woff2)$/;
var WOFF2 = 'wOF2';

/** The known faces' files in the page the server serves: { file(name) } gives one by its fixed name, or null. */
function createFonts(page) {
  var held = pageShell.embedded(Buffer.from(page).toString('latin1'));
  var files = new Map();
  Object.keys(held).forEach(function (name) {
    var bytes = Buffer.from(held[name], 'base64');
    if (bytes.subarray(0, 4).toString('latin1') === WOFF2) files.set(name, bytes);
  });
  return {
    file: function (name) { return files.get(name) || null; }
  };
}

/** The fixed name a request's path asks for, or null when it isn't a font's path at all. */
function pathOf(path) {
  var m = FONT_PATH.exec(path);
  return m ? m[1] : null;
}

module.exports = {
  DEFAULT: pageShell.DEFAULT,
  ids: pageShell.ids,
  names: pageShell.names,
  isFace: pageShell.isFace,
  faceOf: pageShell.faceOf,
  css: pageShell.css,
  createFonts: createFonts,
  pathOf: pathOf
};
