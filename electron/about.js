'use strict';

// What the desktop app tells Help › About Write_On (EL-12, docs/adr/0051): which version this is,
// where new versions are published (when they are), and the licences of what ships beside the page. The fonts
// inside the page are credited by the page itself. main.js gives the version and a reader of the
// app's own files; nothing is asked of the network.

var NAME = 'Write_On';
// Where new versions are published: an https address, or '' while they are published nowhere
// (OQ-28 C, 25 December 2026). About draws its line and link only when this is not empty: naming
// the place here is the whole change.
var RELEASES = '';

var LICENCE_FILES = [
  { title: 'The drawing bundle (Excalidraw, React and their fonts)', file: 'drawing/THIRD-PARTY-LICENSES.txt' },
  { title: 'The spelling dictionaries', file: 'dictionaries/LICENSES.txt' }
];

function textOf(read, file) {
  try {
    return String(read(file) || '').trim();
  } catch (_) {
    return '';
  }
}

/** { name, version, releases, licences: [{ title, text }] }; `read(file)` gives a shipped file's text. */
function aboutInfo(version, read) {
  var licences = LICENCE_FILES.map(function (entry) {
    return { title: entry.title, text: textOf(read, entry.file) };
  }).filter(function (entry) { return entry.text; });
  return { name: NAME, version: String(version || ''), releases: RELEASES, licences: licences };
}

module.exports = {
  aboutInfo: aboutInfo,
  LICENCE_FILES: LICENCE_FILES
};
