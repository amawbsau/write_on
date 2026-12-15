'use strict';

// The AI choice follows the account (issue #23, W11; docs/adr/0016): signed in on the hosted app,
// the provider and model chosen are kept with the account, and every signed-in device follows them.
// Pure: the API client is passed in, so Node runs it all. Never a key: what is sent is only the
// provider and model. In the page: ai-choice.e2e.test.js and ai-keys.journey.test.js.
var test = require('node:test');
var assert = require('node:assert/strict');
var AiChoice = require('../src/ai-choice.js');

function fakeApi(routes) {
  var calls = [];
  function answer(method) {
    return function (route, body) {
      calls.push({ key: method + ' ' + route, body: body });
      var a = routes[method + ' ' + route] || [404, { error: 'not_found' }];
      return Promise.resolve({ status: a[0], json: a[1] });
    };
  }
  return { get: answer('GET'), put: answer('PUT'), calls: calls };
}

test('a choice is the provider and model only, from settings the hosted page offers', function () {
  assert.deepEqual(AiChoice.PROVIDERS, ['none', 'anthropic', 'gemini', 'openai', 'azure']);
  assert.deepEqual(AiChoice.of({ provider: 'anthropic', model: ' claude ', apiKey: 'never', baseUrl: 'x' }), { provider: 'anthropic', model: 'claude' });
  assert.deepEqual(AiChoice.of({ provider: 'none' }), { provider: 'none', model: '' });
  assert.equal(AiChoice.of({ provider: 'ollama', model: 'llama3' }), null, 'Ollama stays on the device');
  assert.equal(AiChoice.of({ provider: 'openai', model: 'x'.repeat(201) }), null, 'a model the server would refuse isn\'t sent');
  assert.equal(AiChoice.of(null), null);
  assert.equal(AiChoice.of({}), null);
});

test('two choices are the same when provider and model are', function () {
  assert.equal(AiChoice.same({ provider: 'openai', model: 'a' }, { provider: 'openai', model: 'a' }), true);
  assert.equal(AiChoice.same({ provider: 'openai', model: 'a' }, { provider: 'openai', model: 'b' }), false);
  assert.equal(AiChoice.same({ provider: 'openai', model: 'a' }, { provider: 'gemini', model: 'a' }), false);
  assert.equal(AiChoice.same(null, { provider: 'none', model: '' }), false);
  assert.equal(AiChoice.same({ provider: 'none', model: '' }, null), false);
});

test('at sign-in, the account\'s choice is applied here; an account with none takes this device\'s', function () {
  var account = { provider: 'anthropic', model: '' };
  var here = { provider: 'none', model: '' };
  assert.deepEqual(AiChoice.atSignIn(account, here), { apply: account });
  assert.deepEqual(AiChoice.atSignIn(account, account), {}, 'already the same: nothing to do');
  assert.deepEqual(AiChoice.atSignIn(null, here), { send: here });
  assert.deepEqual(AiChoice.atSignIn(null, null), {}, 'nothing sendable here: nothing sent');
  assert.deepEqual(AiChoice.atSignIn({ provider: 'ollama', model: '' }, here), { send: here }, 'an account choice the page can\'t use is replaced');
});

test('read answers the account\'s choice, or null when it has none', async function () {
  var api = fakeApi({ 'GET /api/settings/ai': [200, { provider: 'gemini', model: 'g', updatedAt: 5 }] });
  assert.deepEqual(await AiChoice.read(api), { ok: true, choice: { provider: 'gemini', model: 'g' } });
  api = fakeApi({ 'GET /api/settings/ai': [200, { provider: null, model: null, updatedAt: null }] });
  assert.deepEqual(await AiChoice.read(api), { ok: true, choice: null });
});

test('save sends the provider and model only, and answers what the account now holds', async function () {
  var api = fakeApi({ 'PUT /api/settings/ai': [200, { provider: 'openai', model: 'o', updatedAt: 7 }] });
  assert.deepEqual(await AiChoice.save(api, { provider: 'openai', model: 'o' }), { ok: true, choice: { provider: 'openai', model: 'o' } });
  assert.deepEqual(api.calls, [{ key: 'PUT /api/settings/ai', body: { provider: 'openai', model: 'o' } }]);
});

test('failures say so in words; a 401 is a sign-out', async function () {
  var cases = [
    [[401, { error: 'not_signed_in' }], true, /signed out/],
    [[0, null], false, /Can’t reach/],
    [[429, { error: 'too_many_requests' }], false, /kept on this device/],
    [[500, { error: 'boom' }], false, /kept on this device/],
    [[200, {}], false, /kept on this device/]
  ];
  for (var i = 0; i < cases.length; i += 1) {
    var api = fakeApi({ 'GET /api/settings/ai': cases[i][0], 'PUT /api/settings/ai': cases[i][0] });
    var read = await AiChoice.read(api);
    var saved = await AiChoice.save(api, { provider: 'none', model: '' });
    [read, saved].forEach(function (r) {
      assert.equal(r.ok, false);
      assert.equal(r.signedOut, cases[i][1]);
      assert.match(r.message, cases[i][2]);
    });
  }
});

test('azure (W15): the choice carries the endpoint and API version too, only valid ones, never the key', async function () {
  var settings = { provider: 'azure', model: ' writer ', apiKey: 'never', azureEndpoint: 'https://My-Resource.openai.azure.com/', azureApiVersion: ' 2025-01-01-preview ' };
  var choice = { provider: 'azure', model: 'writer', endpoint: 'https://my-resource.openai.azure.com', apiVersion: '2025-01-01-preview' };
  assert.deepEqual(AiChoice.of(settings), choice);
  assert.deepEqual(AiChoice.of({ provider: 'azure', model: '', azureEndpoint: 'https://evil.example', azureApiVersion: 'latest' }), { provider: 'azure', model: '', endpoint: '', apiVersion: '' }, 'one the server would refuse is sent empty');
  assert.deepEqual(AiChoice.of({ provider: 'openai', model: 'o', azureEndpoint: settings.azureEndpoint }), { provider: 'openai', model: 'o' }, 'only with Azure');
  assert.equal(AiChoice.same(choice, Object.assign({}, choice, { endpoint: 'https://other.openai.azure.com' })), false);
  assert.equal(AiChoice.same(choice, Object.assign({}, choice)), true);
  var api = fakeApi({ 'GET /api/settings/ai': [200, Object.assign({ updatedAt: 5 }, choice)], 'PUT /api/settings/ai': [200, Object.assign({ updatedAt: 6 }, choice)] });
  assert.deepEqual(await AiChoice.read(api), { ok: true, choice: choice });
  assert.deepEqual(await AiChoice.save(api, choice), { ok: true, choice: choice });
  assert.deepEqual(api.calls[1].body, choice);
  api = fakeApi({ 'GET /api/settings/ai': [200, { provider: 'openai', model: 'o', endpoint: '', apiVersion: '', updatedAt: 5 }] });
  assert.deepEqual(await AiChoice.read(api), { ok: true, choice: { provider: 'openai', model: 'o' } }, 'another provider\'s choice has no Azure fields');
});

test('azure (W15): at sign-in, the account\'s Azure endpoint and version are applied with its provider', function () {
  var account = { provider: 'azure', model: 'writer', endpoint: 'https://my-resource.openai.azure.com', apiVersion: '' };
  assert.deepEqual(AiChoice.atSignIn(account, { provider: 'none', model: '' }), { apply: account });
  assert.deepEqual(AiChoice.atSignIn(account, Object.assign({}, account)), {});
});
