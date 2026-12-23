'use strict';

// What main knows of the files it read or wrote this session (ADR 0057). Two things rest on it:
// "Show in folder" (EE-02) shows only the active draft's file, and only when it is one of these;
// and when the window regains focus (EE-03) main looks at that one file again, by its modified
// time and size first and its words only if those moved, and says "changed" once. Write_On's own
// save is noted here, so it is never taken for a change. The file system is passed in.

var path = require('path');
var crypto = require('crypto');

function isFullPath(p) {
  return typeof p === 'string' && p !== '' && path.isAbsolute(p);
}

function hashOf(text) {
  return crypto.createHash('sha256').update(String(text), 'utf8').digest('hex');
}

function createKnownFiles(fs) {
  var known = {}; // resolved path: { mtimeMs, size, hash } as main last read or wrote it
  var active = null; // the known file the draft shown is kept in, as the page last said
  var changed = null; // a file main noticed had changed, until the page takes it (Load)

  function statOf(filePath) {
    try {
      var stat = fs.statSync(filePath);
      return { mtimeMs: stat.mtimeMs, size: stat.size };
    } catch (_) {
      return null;
    }
  }

  /** Main read `text` from `filePath`, or wrote it there. */
  function note(filePath, text) {
    if (!isFullPath(filePath)) return;
    var stat = statOf(filePath) || { mtimeMs: null, size: null };
    known[path.resolve(filePath)] = { mtimeMs: stat.mtimeMs, size: stat.size, hash: hashOf(text) };
  }

  /** The page says which file the draft shown is kept in; kept only when main knows it. True when it does. */
  function setActive(filePath) {
    var resolved = isFullPath(filePath) ? path.resolve(filePath) : '';
    active = Object.prototype.hasOwnProperty.call(known, resolved) ? resolved : null;
    return active !== null;
  }

  function readText(filePath) {
    try {
      return String(fs.readFileSync(filePath, 'utf8'));
    } catch (_) {
      return null;
    }
  }

  /** The active file's path when it no longer holds what main last read or wrote, said once; else null. */
  function check() {
    var stat = active && statOf(active);
    if (!stat) return null; // nothing active, or it can't be looked at: Save will say why
    var was = known[active];
    if (stat.mtimeMs === was.mtimeMs && stat.size === was.size) return null;
    var text = readText(active);
    if (text === null) return null;
    var hash = hashOf(text);
    known[active] = { mtimeMs: stat.mtimeMs, size: stat.size, hash: hash };
    if (hash === was.hash) return null;
    changed = active;
    return active;
  }

  /** The file main noticed had changed, handed over once (for Load). */
  function takeChanged() {
    var filePath = changed;
    changed = null;
    return filePath;
  }

  return {
    note: note,
    setActive: setActive,
    active: function () { return active; },
    check: check,
    takeChanged: takeChanged
  };
}

module.exports = {
  createKnownFiles: createKnownFiles
};
