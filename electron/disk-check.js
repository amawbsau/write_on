'use strict';

// What main knows of the files it may look at again (ADR 0057). Two things rest on it: "Show in
// folder" (EE-02) shows only the active draft's file, and only when it is one of these; and when
// the window regains focus (EE-03) main looks at that one file again, by its modified time and size
// first and its words only if those moved, and says "changed" once. Write_On's own save is noted
// here, so it is never taken for a change.
//
// A file is one of these in two ways. Given: main read or wrote it this session, at the writer's
// choice. Listed (the amendment of 25 December 2026, OQ-30 B): it is in Open Recent's stored list,
// which only main writes, so after a restart it is trusted for reading and for nothing else. A
// listed file is held only while it is listed: Clear Recent, or a ninth file pushing it out, ends it.
// The file system is passed in, and so is `listed(path)`: the list's own entry for a path, or ''.

var path = require('path');
var crypto = require('crypto');

function isFullPath(p) {
  return typeof p === 'string' && p !== '' && path.isAbsolute(p);
}

/** A file's text without the byte-order mark some editors begin it with (Windows Notepad's "UTF-8 with BOM"): it is not a word of the file. */
function withoutMark(text) {
  return String(text).replace(/^\ufeff/, '');
}

/** Of a file's words: the same whether or not the file, as read here, begins with the mark. */
function hashOf(text) {
  return crypto.createHash('sha256').update(withoutMark(text), 'utf8').digest('hex');
}

function createKnownFiles(fs, listed) {
  var known = {}; // path: { mtimeMs, size, hash, given } as main last read or wrote it
  var active = null; // the known file the draft shown is kept in, as the page last said
  var changed = null; // a file main noticed had changed, until the page takes it (Load)
  var entryOf = typeof listed === 'function' ? listed : function () { return ''; };

  function statOf(filePath) {
    try {
      var stat = fs.statSync(filePath);
      return { mtimeMs: stat.mtimeMs, size: stat.size };
    } catch (_) {
      return null;
    }
  }

  function readText(filePath) {
    try {
      return String(fs.readFileSync(filePath, 'utf8'));
    } catch (_) {
      return null;
    }
  }

  function remember(filePath, text, given) {
    var stat = statOf(filePath) || { mtimeMs: null, size: null };
    known[filePath] = { mtimeMs: stat.mtimeMs, size: stat.size, hash: hashOf(text), given: given };
  }

  /** Main read `text` from `filePath`, or wrote it there, at the writer's choice: given, for this session. */
  function note(filePath, text) {
    if (isFullPath(filePath)) remember(path.resolve(filePath), text, true);
  }

  /** True while main may look at `filePath`: given this session, or still listed. One that left the list is forgotten. */
  function holds(filePath) {
    var was = Object.prototype.hasOwnProperty.call(known, filePath) ? known[filePath] : null;
    if (!was) return false;
    if (was.given || entryOf(filePath) === filePath) return true;
    delete known[filePath];
    return false;
  }

  /**
   * A file named by the page that main was not given this session: held only when it is in Open
   * Recent's list, by the list's own spelling of it, and as it is on disk now. Null otherwise.
   */
  function learn(filePath) {
    var entry = entryOf(filePath);
    if (!isFullPath(entry)) return null;
    if (holds(entry)) return entry;
    var text = readText(entry);
    if (text === null) return null;
    remember(entry, text, false);
    return entry;
  }

  /** The page says which file the draft shown is kept in; kept only when main holds it. True when it does. */
  function setActive(filePath) {
    var resolved = isFullPath(filePath) ? path.resolve(filePath) : '';
    active = holds(resolved) ? resolved : (resolved ? learn(resolved) : null);
    return active !== null;
  }

  /** The active file, while main still holds it. */
  function activeFile() {
    if (active && !holds(active)) active = null;
    return active;
  }

  /** The active file's path when it no longer holds what main last read or wrote, said once; else null. */
  function check() {
    var filePath = activeFile();
    var stat = filePath && statOf(filePath);
    if (!stat) return null; // nothing active, or it can't be looked at: Save will say why
    var was = known[filePath];
    if (stat.mtimeMs === was.mtimeMs && stat.size === was.size) return null;
    var text = readText(filePath);
    if (text === null) return null;
    var hash = hashOf(text);
    known[filePath] = { mtimeMs: stat.mtimeMs, size: stat.size, hash: hash, given: was.given };
    if (hash === was.hash) return null;
    changed = filePath;
    return filePath;
  }

  /**
   * The file main noticed had changed, handed over once (for Load), while main still holds it:
   * { filePath, given }. `given` false is a listed file: it is read for the page, and not approved for Save.
   */
  function takeChanged() {
    var filePath = changed;
    changed = null;
    return filePath && holds(filePath) ? { filePath: filePath, given: known[filePath].given } : null;
  }

  return {
    note: note,
    setActive: setActive,
    active: activeFile,
    check: check,
    takeChanged: takeChanged
  };
}

module.exports = {
  createKnownFiles: createKnownFiles,
  withoutMark: withoutMark
};
