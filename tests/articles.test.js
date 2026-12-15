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

// WH20 (issue #22, the owner's decision of 15 December 2026): "a" or "an" follows the take.
test('matchArticle: the article just before a take follows its first word, both ways', function () {
  assert.equal(Articles.matchArticle('I ate an ', 'pear'), 'I ate a ');
  assert.equal(Articles.matchArticle('I ate a ', 'orange'), 'I ate an ');
  assert.equal(Articles.matchArticle('I ate an ', 'orange'), 'I ate an ');
});

test('matchArticle goes by sound: an hour, a unicorn, an MRI, a URL', function () {
  assert.equal(Articles.matchArticle('Wait a ', 'hour'), 'Wait an ');
  assert.equal(Articles.matchArticle('She rode an ', 'unicorn'), 'She rode a ');
  assert.equal(Articles.matchArticle('Book a ', 'MRI scan'), 'Book an ');
  assert.equal(Articles.matchArticle('Paste an ', 'URL'), 'Paste a ');
});

test('matchArticle keeps the article’s case at a sentence’s start', function () {
  assert.equal(Articles.matchArticle('A ', 'apple'), 'An ');
  assert.equal(Articles.matchArticle('An ', 'pear'), 'A ');
  assert.equal(Articles.matchArticle('It rained. A ', 'apple'), 'It rained. An ');
  assert.equal(Articles.matchArticle('He said: “A ', 'apple'), 'He said: “An ');
  assert.equal(Articles.matchArticle('(an ', 'pear'), '(a ');
});

test('matchArticle leaves a capital A inside a sentence alone: it is a name (Plan A)', function () {
  assert.equal(Articles.matchArticle('We chose Plan A ', 'option'), 'We chose Plan A ');
  assert.equal(Articles.matchArticle('Take the A ', 'ordinary road'), 'Take the A ');
});

test('matchArticle changes nothing with no article just before, or no take to go by', function () {
  assert.equal(Articles.matchArticle('I ate an orange and ', 'pear'), 'I ate an orange and ');
  assert.equal(Articles.matchArticle('', 'pear'), '');
  assert.equal(Articles.matchArticle('I ate an', 'pear'), 'I ate an');
  assert.equal(Articles.matchArticle('Oman ', 'pear'), 'Oman ');
  assert.equal(Articles.matchArticle('I ate an ', ''), 'I ate an ');
  assert.equal(Articles.matchArticle('I ate an ', '   '), 'I ate an ');
  assert.equal(Articles.matchArticle(null, 'pear'), '');
});

test('matchArticle reads the take’s words past its formatting: an **orange**, a *pear*', function () {
  assert.equal(Articles.matchArticle('I ate a ', '**orange**'), 'I ate an ');
  assert.equal(Articles.matchArticle('I ate an ', '_pear_'), 'I ate a ');
});
