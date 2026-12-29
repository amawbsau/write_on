/*
 * Write_On Synced Lists
 * The six lists of the settings that sync with a signed-in author's account (docs/adr/0014, 0021,
 * 0026): their names, what makes two entries of each one, and each list read from the settings as
 * it is. Kept apart from the screens that fill the lists (the cut, P2; docs/adr/0094), so a list
 * outlives its screen: with the screen gone the page still reads the list from the settings,
 * merges it with the account's and sends it back, every entry untouched. While a list has a
 * screen, the screen may tidy it (`stored`'s `tidy`); a list with none is never tidied. Pure.
 */
(function (root) {
  'use strict';

  var NAMES = ['proofShelf', 'customerWords', 'swipeFile', 'problemLog', 'positioning', 'lawWeek'];

  function part(entry, field) {
    return String((entry && entry[field]) || '');
  }

  /** An entry's text, whatever its case: a line on a shelf is its own text. */
  function byText(entry) {
    return (typeof entry === 'string' ? entry : part(entry, 'text')).toLowerCase();
  }

  /** The positioning card's: by kind and text, as a word may be both used and avoided. */
  function byKindAndText(entry) {
    return part(entry, 'kind') + '\n' + part(entry, 'text').toLowerCase();
  }

  /** A law a week's: by kind and law, one start and one note a law. */
  function byKindAndLaw(entry) {
    return part(entry, 'kind') + '\n' + part(entry, 'law');
  }

  // What makes two entries of a list the same one; the merge reads it (src/shelf-sync.js).
  var KEYS = {
    proofShelf: byText,
    customerWords: byText,
    swipeFile: byText,
    problemLog: byText,
    positioning: byKindAndText,
    lawWeek: byKindAndLaw
  };

  /** A list as it is carried: every entry, in order, copied; what isn't a list is empty. */
  function list(value) {
    return Array.isArray(value) ? value.slice() : [];
  }

  /**
   * The six lists of `settings`, each as it is, or as `tidy[name]` returns it for a list whose
   * screen is still in the app. Nothing else of the settings.
   */
  function stored(settings, tidy) {
    var own = settings || {};
    var screens = tidy || {};
    var out = {};
    NAMES.forEach(function (name) {
      out[name] = screens[name] ? screens[name](own[name]) : list(own[name]);
    });
    return out;
  }

  var WriteOnSyncedLists = {
    NAMES: NAMES,
    KEYS: KEYS,
    list: list,
    stored: stored
  };

  root.WriteOnSyncedLists = WriteOnSyncedLists;
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = WriteOnSyncedLists;
  }
})(typeof globalThis !== 'undefined' ? globalThis : this);
