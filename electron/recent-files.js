'use strict';

// File › Open Recent (EE-01, ADR 0057): the last eight files main itself opened or saved, kept in
// window-prefs.json as `recentFiles`. Main adds a path only after reading or writing it at the
// writer's choice (a dialog, a launch, this menu); the page can neither add to the list nor read it.
// After a restart a listed path is trusted for reading (`entry`), never for writing.

var path = require('path');

var MAX = 8;

function isFullPath(p) {
  return typeof p === 'string' && p !== '' && path.isAbsolute(p);
}

/** How a path is compared: resolved, and without regard to case where the file system has none (Windows). */
function key(p, foldCase) {
  var resolved = path.resolve(p);
  return foldCase ? resolved.toLowerCase() : resolved;
}

function without(recent, filePath, foldCase) {
  var gone = key(filePath, foldCase);
  return recent.filter(function (p) { return key(p, foldCase) !== gone; });
}

/** The stored list, read with care: full paths only, each once, no more than eight. */
function list(prefs, foldCase) {
  var stored = prefs && Array.isArray(prefs.recentFiles) ? prefs.recentFiles : [];
  return stored.filter(isFullPath).reduceRight(function (kept, p) {
    return [path.resolve(p)].concat(without(kept, p, foldCase));
  }, []).slice(0, MAX);
}

/** The list with `filePath` at its top. */
function add(recent, filePath, foldCase) {
  var kept = list({ recentFiles: recent }, foldCase);
  if (!isFullPath(filePath)) return kept;
  return [path.resolve(filePath)].concat(without(kept, filePath, foldCase)).slice(0, MAX);
}

/** The list without `filePath` (a file that has gone). */
function remove(recent, filePath, foldCase) {
  var kept = list({ recentFiles: recent }, foldCase);
  return isFullPath(filePath) ? without(kept, filePath, foldCase) : kept;
}

/**
 * The list's own entry for `filePath`, or '' when it is not listed (ADR 0057's amendment of 25
 * December 2026). What the page names is only ever compared, as every path here is; the path main
 * then reads or shows is the one it stored itself.
 */
function entry(recent, filePath, foldCase) {
  if (!isFullPath(filePath)) return '';
  var wanted = key(filePath, foldCase);
  return list({ recentFiles: recent }, foldCase).filter(function (p) { return key(p, foldCase) === wanted; })[0] || '';
}

/** True when main's refusal (ipc-guard.js fileFailure) says the file is no longer there. */
function isGone(reply) {
  return Boolean(reply) && reply.ok === false && reply.reason === 'ENOENT';
}

/** A menu row for each: the file's name, then its folder ("&" doubled, or the menu reads it as a shortcut). */
function menuItems(recent) {
  return recent.map(function (p) {
    return { label: (path.basename(p) + ' — ' + path.dirname(p)).replace(/&/g, '&&'), filePath: p };
  });
}

module.exports = {
  MAX: MAX,
  list: list,
  add: add,
  remove: remove,
  entry: entry,
  isGone: isGone,
  menuItems: menuItems
};
