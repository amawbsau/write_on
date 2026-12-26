/*
 * Write_On watch list (writing help, item 4b, issue #22)
 * The author's own phrase choices, kept as settings: the watch list (phrases they know they
 * overuse, asked about like the phrase lists' entries) and "never check" (phrases, and whole
 * lists, not to be asked about). This module reads them as stored and turns them into the
 * options of the phrase matcher (WriteOnPhraseLists.find): the watch list as one more list of the
 * matcher's own shape, asked first, and "never check" as its skip.
 *
 * Settings (in writeon_settings_v1): phraseWatchList and phraseNeverCheck, arrays of phrases;
 * phraseListsOff, the ids of the phrase lists not to ask about.
 */
(function (root) {
  'use strict';

  var MAX_LENGTH = 80;
  var MAX_PHRASES = 200;

  function quote(words) {
    return '“' + words + '”';
  }

  function folded(phrase) {
    return phrase.toLowerCase().replace(/’/g, '\'');
  }

  /** One line as a phrase: the matcher's separators (| and =) gone, spaces closed up, cut to length. */
  function cleaned(line) {
    return String(line).replace(/[|=]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, MAX_LENGTH).trim();
  }

  /** The phrases in text, one a line, in order: blanks, lines without a letter or figure, and repeats left out. */
  function phrases(text) {
    var out = [];
    var seen = {};
    String(text || '').split(/\r?\n/).forEach(function (line) {
      var p = cleaned(line);
      var key = folded(p);
      if (!/[\p{L}\p{N}]/u.test(p) || seen[key] || out.length >= MAX_PHRASES) return;
      seen[key] = true;
      out.push(p);
    });
    return out;
  }

  /** A stored list of phrases read back: anything but an array reads as none. */
  function stored(value) {
    return Array.isArray(value) ? phrases(value.join('\n')) : [];
  }

  /** The lists turned off, as stored: only ids in known, once each. */
  function listsOff(value, known) {
    if (!Array.isArray(value)) return [];
    return known.filter(function (id) { return value.indexOf(id) !== -1; });
  }

  /** Phrases one a line, for a settings field. */
  function text(list) {
    return (list || []).join('\n');
  }

  /** list with phrase added at the end, unless it holds it already (ignoring case and spacing). */
  function withPhrase(list, phrase) {
    return phrases(text(list) + '\n' + phrase);
  }

  function watchList(list) {
    return {
      id: 'watch',
      label: 'Your watch list',
      ask: function (w) { return quote(w) + ': on your watch list. Is it what you mean here?'; },
      entries: [{ source: 'author', phrases: list.join('|') }]
    };
  }

  /**
   * The phrase matcher's options from the settings: lists, the watch list (when it has phrases)
   * then each list in known that isn't turned off; skip, the "never check" phrases.
   */
  function options(settings, known) {
    var s = settings || {};
    var off = listsOff(s.phraseListsOff, known);
    var watch = stored(s.phraseWatchList);
    var lists = known.filter(function (id) { return off.indexOf(id) === -1; });
    return { lists: (watch.length ? [watchList(watch)] : []).concat(lists), skip: stored(s.phraseNeverCheck) };
  }

  /** What the options are made from, to tell when a report made with them is stale. */
  function optionsKey(settings) {
    var s = settings || {};
    return JSON.stringify([s.phraseWatchList, s.phraseNeverCheck, s.phraseListsOff]);
  }

  var WriteOnWatchList = {
    keyOf: folded,
    MAX_LENGTH: MAX_LENGTH,
    MAX_PHRASES: MAX_PHRASES,
    phrases: phrases,
    stored: stored,
    listsOff: listsOff,
    text: text,
    withPhrase: withPhrase,
    options: options,
    optionsKey: optionsKey
  };

  root.WriteOnWatchList = WriteOnWatchList;
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = WriteOnWatchList;
  }
})(typeof globalThis !== 'undefined' ? globalThis : this);
