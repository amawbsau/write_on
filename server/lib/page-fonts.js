'use strict';

// The typefaces a writer may choose for their published pages and index (issue #158, PP5; docs/adr/0028):
// the reader's own serif (the default: nothing to fetch), or one of the app's embedded faces that suit
// reading (SIL OFL 1.1, as in src/fonts.css). The faces' files are read once, at start, from the page the
// server already serves (the committed build holds them, base64 in its @font-face rules), and served from
// this origin at /@/fonts/<name>.woff2 by a fixed name: a request's path only ever picks one of these
// names, it never reaches the file system. Each face's CSS is fixed here, so each has its own stylesheet
// hash in the page's policy (page-html.js).
var DEFAULT = 'serif';
var LATIN = 'U+0000-00FF, U+0131, U+0152-0153, U+02BB-02BC, U+02C6, U+02DA, U+02DC, U+0304, U+0308, U+0329, U+2000-206F, U+20AC, U+2122, U+2191, U+2193, U+2212, U+2215, U+FEFF, U+FFFD';
// The Welsh letters the app embeds as a subset of their own (ŵ ŷ ẁ ẃ ẅ ẞ ỳ…).
var CY = 'U+0174-0177, U+1E80-1E85, U+1E9E, U+1EF2-1EF3';
var FONT_PATH = /^\/@\/fonts\/([a-z0-9-]+\.woff2)$/;
var FACE_RULE = /@font-face\s*\{([^}]*)\}/g;
var WOFF2 = 'wOF2';

/** A face's files: each style and weight it has, in each subset it has. */
function filesOf(id, family, cuts, subsets) {
  var files = [];
  cuts.forEach(function (cut) {
    subsets.forEach(function (subset) {
      var name = id + '-' + cut[1] + (cut[0] === 'italic' ? '-italic' : '') + (subset === CY ? '-cy' : '') + '.woff2';
      files.push({ name: name, family: family, style: cut[0], weight: cut[1], range: subset });
    });
  });
  return files;
}

var REGULAR_BOLD = [['normal', 400], ['italic', 400], ['normal', 700], ['italic', 700]];

// The faces, in the order the setting offers them. Alegreya Sans SC (small capitals only) and Caveat
// (a hand, in one weight) are embedded too, but neither suits a whole piece.
var FACES = {
  serif: { files: [], body: '' },
  'alegreya-sans': {
    files: filesOf('alegreya-sans', 'Alegreya Sans', REGULAR_BOLD, [LATIN, CY]),
    body: 'body{font-family:"Alegreya Sans","Gill Sans","Gill Sans MT",Calibri,sans-serif}'
  },
  'ibm-plex-mono': {
    files: filesOf('ibm-plex-mono', 'IBM Plex Mono', REGULAR_BOLD.slice(0, 3), [LATIN]),
    body: 'body{font-family:"IBM Plex Mono",ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;font-size:1.05rem}'
  }
};

function has(object, key) {
  return typeof key === 'string' && Object.prototype.hasOwnProperty.call(object, key);
}

function isFace(id) {
  return has(FACES, id);
}

/** The face a stored value names, or the default for anything else. */
function faceOf(id) {
  return isFace(id) ? id : DEFAULT;
}

function fontFace(file) {
  return '@font-face{font-family:"' + file.family + '";font-style:' + file.style + ';font-weight:' + file.weight +
    ';font-display:swap;src:url(/@/fonts/' + file.name + ') format("woff2");unicode-range:' + file.range + '}';
}

/** The CSS a face adds to the pages' stylesheet: its files from this origin, then the text set in it ('' for the default). */
function css(id) {
  var face = FACES[faceOf(id)];
  return face.files.map(fontFace).concat(face.body ? [face.body] : []).join('\n');
}

function allFiles() {
  return Object.keys(FACES).reduce(function (all, id) { return all.concat(FACES[id].files); }, []);
}

/** A rule's property as written, or ''. */
function property(rule, name) {
  var m = new RegExp('(?:^|[;{\\s])' + name + ':\\s*([^;]*);').exec(rule);
  return m ? m[1].trim().replace(/^'|'$/g, '') : '';
}

/** The known file a page's @font-face rule holds, or null. */
function fileFor(rule) {
  var family = property(rule, 'font-family');
  var style = property(rule, 'font-style');
  var weight = Number(property(rule, 'font-weight'));
  var range = property(rule, 'unicode-range');
  return allFiles().filter(function (f) { return f.family === family && f.style === style && f.weight === weight && f.range === range; })[0] || null;
}

/** The known faces' files in the page the server serves: { file(name) } gives one by its fixed name, or null. */
function createFonts(page) {
  var text = Buffer.from(page).toString('latin1');
  var files = new Map();
  FACE_RULE.lastIndex = 0;
  for (var m = FACE_RULE.exec(text); m; m = FACE_RULE.exec(text)) {
    var known = fileFor(m[1]);
    var data = /url\(data:font\/woff2;base64,([A-Za-z0-9+/=]+)\)/.exec(m[1]);
    var bytes = known && data ? Buffer.from(data[1], 'base64') : null;
    if (bytes && bytes.subarray(0, 4).toString('latin1') === WOFF2) files.set(known.name, bytes);
  }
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
  DEFAULT: DEFAULT,
  ids: function () { return Object.keys(FACES); },
  names: function () { return allFiles().map(function (f) { return f.name; }); },
  isFace: isFace,
  faceOf: faceOf,
  css: css,
  createFonts: createFonts,
  pathOf: pathOf
};
