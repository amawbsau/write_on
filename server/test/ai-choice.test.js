'use strict';

// The AI choice's store (issue #23, W11; docs/adr/0016): one row per person, the provider and
// model only, replaced by each save, gone with the person.
var test = require('node:test');
var assert = require('node:assert/strict');
var openDatabase = require('../lib/db.js').openDatabase;
var aiChoice = require('../lib/ai-choice.js');

function withPeople() {
  var db = openDatabase(':memory:');
  db.createUser({ id: 'u1', name: 'Ada', admin: true, now: 1 });
  db.createUser({ id: 'u2', name: 'Bo', admin: false, now: 1 });
  return db;
}

test('a person has no choice until one is saved; a save replaces it, at the clock\'s time', function () {
  var now = 1000;
  var store = aiChoice.createAiChoice({ db: withPeople(), clock: function () { return now; } });
  assert.deepEqual(store.read('u1'), { provider: null, model: null, updatedAt: null });
  assert.deepEqual(store.save('u1', { provider: 'anthropic', model: '' }), { provider: 'anthropic', model: '', updatedAt: 1000 });
  now = 2000;
  assert.deepEqual(store.save('u1', { provider: 'openai', model: 'gpt-5' }), { provider: 'openai', model: 'gpt-5', updatedAt: 2000 });
  assert.deepEqual(store.read('u1'), { provider: 'openai', model: 'gpt-5', updatedAt: 2000 });
  assert.equal(store.read('u2').provider, null, 'one person\'s choice is theirs alone');
});

test('only a provider the hosted page offers and a model of 200 characters at most', function () {
  var store = aiChoice.createAiChoice({ db: withPeople() });
  assert.deepEqual(aiChoice.PROVIDERS, ['none', 'anthropic', 'gemini', 'openai']);
  [null, [], 'anthropic', { provider: 'none', model: '', apiKey: 'x' }].forEach(function (bad) {
    assert.throws(function () { store.save('u1', bad); }, { code: 'bad_choice' });
  });
  assert.throws(function () { store.save('u1', { provider: 'ollama', model: '' }); }, { code: 'bad_provider' });
  assert.throws(function () { store.save('u1', { provider: 'none', model: null }); }, { code: 'bad_model' });
  assert.throws(function () { store.save('u1', { provider: 'none', model: 'x'.repeat(aiChoice.MODEL_MAX + 1) }); }, { code: 'bad_model' });
  assert.equal(store.read('u1').provider, null, 'nothing refused is kept');
});
