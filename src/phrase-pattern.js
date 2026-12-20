/*
 * Write_On phrase pattern
 * "Find this word or phrase in the author's prose" is one rule, not a RegExp built by hand in
 * every module that needs it: a whole word, whatever its case, bounded by anything that isn't a
 * letter or number in any script. Also the one way to fold a phrase for comparing two spellings of
 * it. Pure (stream #187, phrase-pattern).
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

  /** A phrase as a pattern source that matches exactly that phrase. */
  function phraseSource(phrase) {
    return escapeRegExp(phrase);
  }

  /**
   * A word or phrase as a whole-word pattern, its text in group 1. Flags default to 'iu'; plural
   * also accepts a trailing s.
   */
  function wordPattern(phrase, options) {
    var opts = options || {};
    var source = phraseSource(phrase) + (opts.plural ? 's?' : '');
    return new RegExp('(?:^|[^\\p{L}\\p{N}])(' + source + ')(?![\\p{L}\\p{N}])', opts.flags || 'iu');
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
