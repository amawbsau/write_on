/*
 * Write_On phrase pattern
 * "Find this word or phrase in the author's prose" is one rule, not a RegExp built by hand in
 * every module that needs it: a whole word, whatever its case, bounded by anything that isn't a
 * letter, number or mark in any script; any run of spaces between its words; either apostrophe.
 * Also the one way to fold a phrase for comparing two spellings of it. Pure (stream #187,
 * phrase-pattern, phrase-pattern-2).
 */
(function (root) {
  'use strict';

  function text(value) {
    return String(value == null ? '' : value);
  }

  /** The text with every pattern character made literal. */
  function escapeRegExp(value) {
    return text(value).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  }

  /** A phrase as a pattern source: its words with any run of spaces between, either apostrophe. */
  function phraseSource(phrase) {
    return escapeRegExp(phrase).replace(/\s+/g, '\\s+').replace(/['’]/g, '[\'’]');
  }

  /** Letters, numbers and marks are inside a word; so are the joiners given (each literal). */
  function wordChars(joiners) {
    return '\\p{L}\\p{N}\\p{M}' + text(joiners).replace(/[\]\\^-]/g, '\\$&');
  }

  /**
   * A word or phrase (or a list of them, as alternatives in the order given) as a whole-word
   * pattern. The match is the words themselves, also in group 1. Flags default to 'iu'; plural also
   * accepts a trailing s; joiners are characters that join words, such as '-'.
   */
  function wordPattern(phrase, options) {
    var opts = options || {};
    var phrases = Array.isArray(phrase) ? phrase : [phrase];
    var source = phrases.length ? phrases.map(phraseSource).join('|') : '[^\\s\\S]';
    var inside = wordChars(opts.joiners);
    return new RegExp('(?<![' + inside + '])((?:' + source + ')' + (opts.plural ? 's?' : '') + ')(?![' + inside + '])',
      opts.flags || 'iu');
  }

  /** A phrase as compared: lower case, one straight apostrophe, single spaces, trimmed. */
  function fold(phrase) {
    return String(phrase).toLowerCase().replace(/’/g, '\'').replace(/\s+/g, ' ').trim();
  }

  var WriteOnPhrasePattern = {
    escapeRegExp: escapeRegExp,
    phraseSource: phraseSource,
    wordPattern: wordPattern,
    fold: fold
  };

  root.WriteOnPhrasePattern = WriteOnPhrasePattern;
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = WriteOnPhrasePattern;
  }
})(typeof globalThis !== 'undefined' ? globalThis : this);
