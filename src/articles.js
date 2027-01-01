/*
 * Write_On articles
 * "a" or "an" before a word, by its sound (issue #23, W13; the owner's decision of 15 December
 * 2026): an Anthropic, an OpenAI, an Ollama, a Google Gemini; a unit, an hour; an API, a URL; an 8,
 * an 18, a 7. One rule, shared: the likely slips (src/slips.js) ask about "a" and "an" with it, and
 * the app picks the article with it wherever it puts one before a name it fills in. Pure.
 */
(function (root) {
  'use strict';

  var InlineRuns = root.WriteOnInlineRuns || require('./inline-runs.js');

  /** Words that start with a vowel letter but a consonant sound: a unit, a European, a one-off. */
  var CONSONANT_SOUND = /^(?:one|once|eu|ewe|unic|unif|union|uniq|unis|unit|univ|unil|unan|uran|ure[a-z]|urin|uro|usa|use|usu|usur|uten|uter|util|utop|ubiq|uku)/i;
  /** Words that start with an h that isn't sounded: an hour, an honest man. */
  var SILENT_H = /^(?:hour|honest|honour|honor|heir)/i;
  /** Letters whose names start with a vowel sound: an API, an FBI, an LLM, an MRI, an X-ray. */
  var VOWEL_LETTERS = /^[AEFHILMNORSX]/;
  /** Numbers said with a vowel sound first: an 8, an 80, an 800; an 11, an 18, an 18,000. */
  var VOWEL_NUMBER = /^(?:8|1[18](?:\d{3})*$)/;

  /** Capitals together, a capital and a hyphen (X-ray), or a leading digit: said letter by letter, or as a number. */
  function isInitials(word) {
    return /^[A-Z](?:[A-Z]|-)/.test(word) || /^\d/.test(word);
  }

  function vowelSound(word) {
    if (SILENT_H.test(word)) return true;
    return /^[aeiou]/i.test(word) && !CONSONANT_SOUND.test(word);
  }

  function initialsSound(word) {
    return /^\d/.test(word) ? VOWEL_NUMBER.test(word.replace(/,/g, '').replace(/\D.*$/, '')) : VOWEL_LETTERS.test(word);
  }

  /** 'a' or 'an' for the word (or words) that follows, by the sound of its start. */
  function articleFor(word) {
    var w = String(word || '').replace(/^[\s"“‘'(]+/, '');
    var an = isInitials(w) ? initialsSound(w) : vowelSound(w);
    return an ? 'an' : 'a';
  }

  /** The word with its article before it: "an Anthropic"; `capital` starts a sentence with it: "An OpenAI". */
  function withArticle(word, capital) {
    var article = articleFor(word);
    if (capital) article = article.charAt(0).toUpperCase() + article.slice(1);
    return article + ' ' + word;
  }

  /** An article ending the text, after a space, quote, bracket or dash, or at its start: "I ate an ". */
  var ARTICLE_AT_END = /(^|[\s"'“‘([—–-])(a|an|A|An)(\s+)$/;

  /** Whether the text so far ends where a sentence starts: nothing yet, or a full stop and an opening quote. */
  function atSentenceStart(text) {
    return /(?:^|[.!?:])[\s"'“‘([]*$/.test(text);
  }

  /** A take's words with their formatting marks taken off: **orange** → orange. */
  function plainTake(take) {
    return InlineRuns.withoutScripts(InlineRuns.wordsOnly(take == null ? '' : take)).replace(/[*_~`]+/g, '').trim();
  }

  /**
   * The text before a take with its closing "a" or "an" matched to the take's first word (WH20,
   * issue #22): "I ate an " before "pear" gives "I ate a ". The article keeps its case ("A pear"
   * starts a sentence); a capital A inside a sentence is a name (Plan A) and stays, as the slips
   * check reads it. No article just before, or no words in the take, and the text is as it was.
   */
  function matchArticle(before, take) {
    var text = String(before == null ? '' : before);
    var words = plainTake(take);
    var m = text.match(ARTICLE_AT_END);
    if (!m || !words) return text;
    var head = text.slice(0, text.length - m[0].length) + m[1];
    if (m[2] === 'A' && !atSentenceStart(head)) return text;
    var article = articleFor(words);
    if (m[2].charAt(0) === 'A') article = 'A' + article.slice(1);
    return head + article + m[3];
  }

  var WriteOnArticles = { articleFor: articleFor, withArticle: withArticle, isInitials: isInitials, matchArticle: matchArticle };

  root.WriteOnArticles = WriteOnArticles;
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = WriteOnArticles;
  }
})(typeof globalThis !== 'undefined' ? globalThis : this);
