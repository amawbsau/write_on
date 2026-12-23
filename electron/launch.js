'use strict';

// What a launch hands the app (EL-06, ADR 0043): "Open with", a file dropped on the icon, a
// shortcut or the command line put a path among the arguments. Only main reads them, at its own
// start and when a second launch passes its arguments on; the page never names a path to read.

var path = require('path');

var OPENABLE = ['.md', '.markdown', '.txt']; // what File › Open's "Markdown Files" filter lists

function isOpenable(arg) {
  return typeof arg === 'string' && arg.charAt(0) !== '-' && OPENABLE.indexOf(path.extname(arg).toLowerCase()) !== -1;
}

/**
 * The first .md, .markdown or .txt path among a launch's arguments, resolved against the folder
 * the launch came from, or null. The program's own path and every switch are passed over.
 */
function handedFile(argv, cwd) {
  var args = Array.isArray(argv) ? argv.slice(1) : [];
  var found = args.filter(isOpenable)[0];
  return found ? path.resolve(cwd || '.', found) : null;
}

module.exports = {
  handedFile: handedFile
};
