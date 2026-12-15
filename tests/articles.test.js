'use strict';

// "a" or "an" before a word, by its sound (issue #23, W13; the owner's decision of 15 December 2026).
// One rule, shared: the likely slips (src/slips.js) and the sentences that put an article before a
// name the app fills in, such as a provider's (src/ai-keys.js).
var test = require('node:test');
var assert = require('node:assert/strict');
var Articles = require('../src/articles.js');

function check(cases) {
  Object.keys(cases).forEach(function (word) {
    assert.equal(Articles.articleFor(word), cases[word], word);
  });
}

test('the providers’ names: an Anthropic, an OpenAI, an Ollama, a Google Gemini, a Gemini', function () {
  check({ Anthropic: 'an', OpenAI: 'an', Ollama: 'an', 'Google Gemini': 'a', Gemini: 'a' });
});

test('by sound, not letter: a unit, a European, a one-off, an hour, an honest, a house, an umbrella', function () {
  check({ unit: 'a', European: 'a', 'one-off': 'a', hour: 'an', honest: 'an', house: 'a', umbrella: 'an', apple: 'an' });
});

test('an initialism goes by its first letter’s name: an API, an LLM, an FBI, an MRI, a URL, a GPU', function () {
  check({ API: 'an', LLM: 'an', FBI: 'an', MRI: 'an', URL: 'a', GPU: 'a', 'X-ray': 'an', 'U-turn': 'a' });
});

test('a leading digit goes by how the number is said: an 8, an 11, an 18, an 80, an 18,000, a 1, a 7, a 110', function () {
  check({ 8: 'an', 11: 'an', 18: 'an', 80: 'an', '800': 'an', '18,000': 'an', '11000': 'an', 1: 'a', 7: 'a', 110: 'a', '1800': 'a', '2': 'a' });
});

test('nothing to go by reads as a; leading quotes and spaces are skipped', function () {
  check({ '': 'a', '  Anthropic': 'an', '“OpenAI”': 'an' });
  assert.equal(Articles.articleFor(null), 'a');
  assert.equal(Articles.articleFor(undefined), 'a');
});

test('withArticle puts the article before the word, capitalised when asked', function () {
  assert.equal(Articles.withArticle('Anthropic'), 'an Anthropic');
  assert.equal(Articles.withArticle('Gemini'), 'a Gemini');
  assert.equal(Articles.withArticle('OpenAI', true), 'An OpenAI');
  assert.equal(Articles.withArticle('Gemini', true), 'A Gemini');
});

test('isInitials: capitals together, a capital and a hyphen, or a leading digit', function () {
  assert.equal(Articles.isInitials('API'), true);
  assert.equal(Articles.isInitials('X-ray'), true);
  assert.equal(Articles.isInitials('8'), true);
  assert.equal(Articles.isInitials('OpenAI'), false);
  assert.equal(Articles.isInitials('apple'), false);
});
