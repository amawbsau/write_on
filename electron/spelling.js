'use strict';

// The desktop app's spelling (EL-18, EE-04, docs/adr/0051). Chromium's spellchecker reads one
// Hunspell dictionary per language from the profile's Dictionaries folder and, finding none, asks
// Google's download servers for it. Write_On ships the dictionaries it offers (dictionaries/,
// listed in its manifest.json) and puts them in that folder before the spellchecker starts, and
// only ever asks for languages it ships: so nothing is fetched. main.js gives the file system,
// the folders, the stored preferences and the system's language; every rule is here.

var path = require('path');

function languages(manifest) {
  return (manifest && manifest.languages) || [];
}

/** The languages a writer may choose: [{ code, name }], in the manifest's order. */
function offered(manifest) {
  return languages(manifest).map(function (l) { return { code: l.code, name: l.name }; });
}

/** What is asked for, cut to the shipped languages: once each, in the order asked. */
function clean(codes, manifest) {
  var shipped = languages(manifest).map(function (l) { return l.code; });
  return (Array.isArray(codes) ? codes : []).filter(function (code, i, all) {
    return shipped.indexOf(code) !== -1 && all.indexOf(code) === i;
  });
}

function languageOf(code) {
  return String(code || '').split('-')[0].toLowerCase();
}

/**
 * The shipped language nearest the system's: its own; else, for a regional form that is not
 * shipped (en-NZ, en-IE), the manifest's `regional` for that language (en-GB); else the first of
 * the same language; else the first offered.
 */
function nearest(locale, manifest) {
  var shipped = languages(manifest).map(function (l) { return l.code; });
  if (shipped.indexOf(locale) !== -1) return locale;
  var same = shipped.filter(function (code) { return languageOf(code) === languageOf(locale); });
  var regional = ((manifest && manifest.regional) || {})[languageOf(locale)];
  if (String(locale).indexOf('-') !== -1 && same.indexOf(regional) !== -1) return regional;
  return same[0] || shipped[0];
}

/** The languages checked: the stored choice, or for a profile without one the system's nearest. */
function chosen(prefs, locale, manifest) {
  var stored = clean(prefs && prefs.spellLanguages, manifest);
  if (stored.length) return stored;
  var first = nearest(locale, manifest);
  return first ? [first] : [];
}

function sizeOf(fs, file) {
  try {
    return fs.statSync(file).size;
  } catch (_) {
    return -1;
  }
}

function putInPlace(fs, from, to) {
  try {
    var size = sizeOf(fs, from);
    if (size < 0) return false;
    if (sizeOf(fs, to) !== size) fs.copyFileSync(from, to);
    return true;
  } catch (_) {
    return false;
  }
}

/**
 * Put each shipped dictionary where Chromium looks for it (`toDir`, the profile's Dictionaries
 * folder), unless a file of that name and size is there. Answers the codes that are in place.
 * Never throws: a profile that can't be written to only means no red underlines.
 */
function install(fs, fromDir, toDir, manifest) {
  try {
    fs.mkdirSync(toDir, { recursive: true });
  } catch (_) {
    return [];
  }
  return languages(manifest).filter(function (l) {
    return putInPlace(fs, path.join(fromDir, l.file), path.join(toDir, l.file));
  }).map(function (l) { return l.code; });
}

module.exports = {
  offered: offered,
  clean: clean,
  chosen: chosen,
  install: install
};
