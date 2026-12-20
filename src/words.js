/*
 * Write_On words
 * What the app means by a word and a sentence in plain text, and how a replacement takes the case
 * of the word it replaces: one definition the word count (src/core.js), the style guides
 * (src/style-guides.js) and the writing log (src/writing-log.js) share (stream #187). Callers
 * take Markdown off first. Pure.
 */
(function (root) {
  'use strict';

  var InlineRuns = root.WriteOnInlineRuns || require('./inline-runs.js');

  // A word: letters, numbers and marks in any script, and apostrophes, straight or curly, joined
  // by hyphens or underscores (owner decision Q4, ADR 0034). A script written without spaces is
  // one word to each run between punctuation.
  var WORD = /[\p{L}\p{N}\p{M}'\u2019]+(?:[-_][\p{L}\p{N}\p{M}'\u2019]+)*/gu;
  // Where one sentence ends and the next starts: . ! or ? then space, before a capital or a digit
  // in any script, a quote or a bracket.
  var SENTENCE_BREAK = /(?<=[.!?])\s+(?=[\p{Lu}\p{Lt}\p{Nd}"'\u201C\u2018(])/gu;
  var WORDS_READ_PER_MINUTE = 225;

  function text(value) {
    return String(value == null ? '' : value);
  }

  /** The words in plain text, in order. */
  function wordsIn(value) {
    return text(value).match(WORD) || [];
  }

  /** How many words plain text holds. */
  function countWords(value) {
    return wordsIn(value).length;
  }

  /** Each sentence in plain text, trimmed, with its [start, end) in the text. */
  function sentencesOf(value) {
    var str = text(value);
    var out = [];
    var at = 0;
    SENTENCE_BREAK.lastIndex = 0;
    for (var m = SENTENCE_BREAK.exec(str); m; m = SENTENCE_BREAK.exec(str)) {
      pushTrimmed(out, str, at, m.index);
      at = SENTENCE_BREAK.lastIndex;
    }
    pushTrimmed(out, str, at, str.length);
    return out;
  }

  /** Push str's [from, to) as a sentence, its spaces off, unless it is blank. */
  function pushTrimmed(out, str, from, to) {
    var piece = str.slice(from, to);
    var body = piece.trim();
    if (!body) return;
    var start = from + piece.indexOf(body);
    out.push({ text: body, start: start, end: start + body.length });
  }

  /** The sentences in plain text, trimmed. */
  function splitSentences(value) {
    return sentencesOf(value).map(function (s) { return s.text; });
  }

  /**
   * A line's plain text: its Markdown marks off, a link as its words, an image as its alt text
   * (the editor's rules, once core's stripMarkdownFormatting). Words and sentences are read in it.
   */
  function plainText(markdown) {
    return InlineRuns.parseInlineRuns(markdown).map(runText).join('');
  }

  /** A run's words as a reader sees them. */
  function runText(run) {
    if (run.image) return run.alt;
    return run.link ? plainText(run.text) : run.text;
  }

  /** The replacement in the case of the source: all capitals, a capital first, or as it is. */
  function matchCase(source, replacement) {
    if (!source) return replacement;
    var letters = source.replace(/[^\p{L}]/gu, '');
    if (letters.length > 1 && letters === letters.toUpperCase() && letters !== letters.toLowerCase()) {
      return replacement.toUpperCase();
    }
    if (source[0] === source[0].toUpperCase() && source[0] !== source[0].toLowerCase()) {
      return replacement.charAt(0).toUpperCase() + replacement.slice(1);
    }
    return replacement;
  }

  /** Minutes to read this many words, rounded up: none for no words, at least one for any. */
  function readingMinutes(words) {
    return words === 0 ? 0 : Math.max(1, Math.ceil(words / WORDS_READ_PER_MINUTE));
  }

  var WriteOnWords = {
    WORDS_READ_PER_MINUTE: WORDS_READ_PER_MINUTE,
    plainText: plainText,
    wordsIn: wordsIn,
    countWords: countWords,
    sentencesOf: sentencesOf,
    splitSentences: splitSentences,
    matchCase: matchCase,
    readingMinutes: readingMinutes
  };

  root.WriteOnWords = WriteOnWords;
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = WriteOnWords;
  }
})(typeof globalThis !== 'undefined' ? globalThis : this);
