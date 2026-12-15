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
  assert.deepEqual(store.read('u1'), { provider: null, model: null, endpoint: null, apiVersion: null, updatedAt: null });
  assert.deepEqual(store.save('u1', { provider: 'anthropic', model: '' }), { provider: 'anthropic', model: '', endpoint: '', apiVersion: '', updatedAt: 1000 });
  now = 2000;
  assert.deepEqual(store.save('u1', { provider: 'openai', model: 'gpt-5' }), { provider: 'openai', model: 'gpt-5', endpoint: '', apiVersion: '', updatedAt: 2000 });
  assert.deepEqual(store.read('u1'), { provider: 'openai', model: 'gpt-5', endpoint: '', apiVersion: '', updatedAt: 2000 });
  assert.equal(store.read('u2').provider, null, 'one person\'s choice is theirs alone');
});

test('only a provider the hosted page offers and a model of 200 characters at most', function () {
  var store = aiChoice.createAiChoice({ db: withPeople() });
  assert.deepEqual(aiChoice.PROVIDERS, ['none', 'anthropic', 'gemini', 'openai', 'azure']);
  [null, [], 'anthropic', { provider: 'none', model: '', apiKey: 'x' }].forEach(function (bad) {
    assert.throws(function () { store.save('u1', bad); }, { code: 'bad_choice' });
  });
  assert.throws(function () { store.save('u1', { provider: 'ollama', model: '' }); }, { code: 'bad_provider' });
  assert.throws(function () { store.save('u1', { provider: 'none', model: null }); }, { code: 'bad_model' });
  assert.throws(function () { store.save('u1', { provider: 'none', model: 'x'.repeat(aiChoice.MODEL_MAX + 1) }); }, { code: 'bad_model' });
  assert.equal(store.read('u1').provider, null, 'nothing refused is kept');
});

test('azure (W15): the endpoint and API version are kept with the choice, only in the forms the relay accepts', function () {
  var store = aiChoice.createAiChoice({ db: withPeople(), clock: function () { return 3000; } });
  var azure = { provider: 'azure', model: 'writer-gpt', endpoint: 'https://my-resource.openai.azure.com', apiVersion: '2024-10-21' };
  assert.deepEqual(store.save('u1', azure), Object.assign({ updatedAt: 3000 }, azure));
  assert.deepEqual(store.read('u1'), Object.assign({ updatedAt: 3000 }, azure));
  ['http://my-resource.openai.azure.com', 'https://evil.example', 'https://my-resource.openai.azure.com/', 'https://u@my-resource.openai.azure.com', 'https://my-resource.openai.azure.com:443', null, 7].forEach(function (endpoint) {
    assert.throws(function () { store.save('u2', Object.assign({}, azure, { endpoint: endpoint })); }, { code: 'bad_endpoint' }, String(endpoint));
  });
  ['latest', '2024-10-21&x=1', null].forEach(function (apiVersion) {
    assert.throws(function () { store.save('u2', Object.assign({}, azure, { apiVersion: apiVersion })); }, { code: 'bad_version' }, String(apiVersion));
  });
  assert.throws(function () { store.save('u2', Object.assign({ apiKey: 'x' }, azure)); }, { code: 'bad_choice' }, 'never a key');
  assert.equal(store.read('u2').provider, null, 'nothing refused is kept');
});
