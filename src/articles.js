/*
 * Write_On articles
 * "a" or "an" before a word, by its sound (issue #23, W13; the owner's decision of 15 December
 * 2026): an Anthropic, an OpenAI, an Ollama, a Google Gemini; a unit, an hour; an API, a URL; an 8,
 * an 18, a 7. One rule, shared: the likely slips (src/slips.js) ask about "a" and "an" with it, and
 * the app picks the article with it wherever it puts one before a name it fills in. Pure.
 */
(function (root) {
  'use strict';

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

  var WriteOnArticles = { articleFor: articleFor, withArticle: withArticle, isInitials: isInitials };

  root.WriteOnArticles = WriteOnArticles;
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = WriteOnArticles;
  }
})(typeof globalThis !== 'undefined' ? globalThis : this);
