'use strict';

// Stored AI keys and the relay, as the page uses them on the hosted app (docs/adr/0006, decision 7;
// slice W6): which providers have a key kept on the server, saving and deleting one, what each
// failure says, and the transport that sends a provider call through POST /api/ai/relay instead of
// to the provider. Pure: the API client is passed in, so Node runs it all. No real key is used:
// the stand-in keys are made here, at run time. In the page: ai-keys.e2e.test.js and
// ai-keys.journey.test.js.
var test = require('node:test');
var assert = require('node:assert/strict');
var AiKeys = require('../src/ai-keys.js');
var AiProviders = require('../src/ai-providers.js');

/** A stand-in key, never a real one: made per run, so no fixture holds one. */
function standInKey() {
  return 'test-' + Math.random().toString(36).slice(2) + Date.now().toString(36);
}

/** An API client that answers from `routes` ("GET /api/ai-keys": [status, json]). */
function fakeApi(routes) {
  var calls = [];
  function answer(method) {
    return function (route, body) {
      var key = method + ' ' + route;
      calls.push({ key: key, body: body });
      var a = routes[key] || [404, { error: 'not_found' }];
      if (typeof a === 'function') a = a(body);
      return Promise.resolve({ status: a[0], json: a[1] });
    };
  }
  return { get: answer('GET'), post: answer('POST'), put: answer('PUT'), del: answer('DELETE'), calls: calls };
}

test('the providers the server keeps keys for are the four the page asks a key for, never Ollama', function () {
  assert.deepEqual(AiKeys.PROVIDERS, ['anthropic', 'azure', 'gemini', 'openai']);
  assert.equal(AiKeys.storable('anthropic'), true);
  assert.equal(AiKeys.storable('ollama'), false);
  assert.equal(AiKeys.storable('none'), false);
  assert.equal(AiKeys.storable(undefined), false);
});

test('the stored keys are listed by provider and time, never a key', async function () {
  var keys = [{ provider: 'anthropic', savedAt: 5 }];
  var api = fakeApi({ 'GET /api/ai-keys': [200, { keys: keys }] });
  assert.deepEqual(await AiKeys.list(api), { ok: true, keys: keys });
  assert.equal(AiKeys.has(keys, 'anthropic'), true);
  assert.equal(AiKeys.has(keys, 'openai'), false);
  assert.equal(AiKeys.has(null, 'openai'), false);
});

test('a saved key comes back with how its try went; Azure\'s endpoint and API version go with the save, for the try (HO-15)', async function () {
  var key = standInKey();
  var api = fakeApi({ 'PUT /api/ai-keys': [200, { key: { provider: 'azure', savedAt: 9, tried: 'ready' } }] });
  var saved = await AiKeys.save(api, 'azure', key, { endpoint: 'https://my-resource.openai.azure.com', apiVersion: '2024-10-21' });
  assert.deepEqual(saved, { ok: true, key: { provider: 'azure', savedAt: 9, tried: 'ready' } });
  assert.deepEqual(api.calls[0].body, { provider: 'azure', key: key, endpoint: 'https://my-resource.openai.azure.com', apiVersion: '2024-10-21' });
  await AiKeys.save(api, 'azure', key, { endpoint: '', apiVersion: '' });
  assert.deepEqual(api.calls[1].body, { provider: 'azure', key: key }, 'an empty endpoint is left out');
  var other = fakeApi({ 'PUT /api/ai-keys': [200, { key: { provider: 'openai', savedAt: 9, tried: 'ready' } }] });
  await AiKeys.save(other, 'openai', key, { endpoint: 'https://my-resource.openai.azure.com', apiVersion: '2024-10-21' });
  assert.deepEqual(other.calls[0].body, { provider: 'openai', key: key }, 'only Azure names an endpoint');
});

test('the panel says how the key\'s try went: ready only when the provider took it (HO-15)', function () {
  function of(tried) { return AiKeys.panel([{ provider: 'anthropic', savedAt: 1, tried: tried }], 'anthropic', false); }
  assert.deepEqual(of('refused'), {
    state: 'ready', box: false, tick: false, tried: 'refused',
    status: 'Anthropic refused this key, so AI won’t work with it. Replace it with a key that works, or remove it.'
  });
  assert.deepEqual(of('unreachable'), {
    state: 'ready', box: false, tick: false, tried: 'unreachable',
    status: 'Saved; could not reach Anthropic to try it. The key is kept on your account and is used the next time you ask for AI.'
  });
  var untried = 'Your Anthropic key is kept on your account. It hasn’t been tried yet: it is used the next time you ask for AI.';
  assert.equal(of('untried').status, untried);
  assert.equal(of(undefined).status, untried, 'a list from before says nothing of the try');
  assert.equal(of('something new').status, untried);
  assert.equal(of('untried').tick, false);
  assert.equal(of('ready').tick, true);
});

test('what the toast says after a save follows the try', function () {
  assert.equal(AiKeys.savedText({ provider: 'openai', tried: 'ready' }), 'Key saved to your account: OpenAI accepted it');
  assert.equal(AiKeys.savedText({ provider: 'openai', tried: 'refused' }), 'Key saved, but OpenAI refused it');
  assert.equal(AiKeys.savedText({ provider: 'openai', tried: 'unreachable' }), 'Key saved to your account');
  assert.equal(AiKeys.savedText({ provider: 'azure' }), 'Key saved to your account');
});

test('a key is saved with PUT, trimmed, and only its provider and time come back', async function () {
  var key = standInKey();
  var api = fakeApi({ 'PUT /api/ai-keys': [200, { key: { provider: 'openai', savedAt: 9 } }] });
  assert.deepEqual(await AiKeys.save(api, 'openai', '  ' + key + ' '), { ok: true, key: { provider: 'openai', savedAt: 9 } });
  assert.deepEqual(api.calls[0], { key: 'PUT /api/ai-keys', body: { provider: 'openai', key: key } });
});

test('a key that the server would refuse is not sent: empty, too short, with spaces, or for Ollama', async function () {
  var api = fakeApi({});
  var empty = await AiKeys.save(api, 'openai', '   ');
  assert.equal(empty.ok, false);
  assert.match(empty.message, /Paste a key in the API key box first, then save it to your account\./);
  var short = await AiKeys.save(api, 'openai', 'abc');
  assert.match(short.message, /8 to 1,000/);
  var spaced = await AiKeys.save(api, 'openai', 'abcd efgh ijkl');
  assert.match(spaced.message, /8 to 1,000/);
  var ollama = await AiKeys.save(api, 'ollama', standInKey());
  assert.match(ollama.message, /Anthropic, Azure OpenAI, Gemini or OpenAI/);
  assert.equal(api.calls.length, 0);
});

test('a stored key is deleted by provider; a missing one says so', async function () {
  var api = fakeApi({
    'DELETE /api/ai-keys/key?provider=gemini': [200, { deleted: true }],
    'DELETE /api/ai-keys/key?provider=openai': [404, { error: 'not_found' }]
  });
  assert.deepEqual(await AiKeys.remove(api, 'gemini'), { ok: true, deleted: true });
  var gone = await AiKeys.remove(api, 'openai');
  assert.equal(gone.ok, false);
  assert.match(gone.message, /no key/i);
});

test('each failure says what happened; a 401 marks the page signed out', async function () {
  var cases = [
    [[401, { error: 'not_signed_in' }], /signed out/],
    [[429, { error: 'too_many_requests' }], /Too many tries/],
    [[400, { error: 'bad_key' }], /8 to 1,000/],
    [[400, { error: 'bad_provider' }], /Anthropic, Azure OpenAI, Gemini or OpenAI/],
    [[400, { error: 'bad_endpoint' }], /Azure OpenAI endpoint/],
    [[400, { error: 'bad_version' }], /API version/],
    [[0, null], /^Can’t reach drafti.ng’s server\.$/], // the app retries (DR12)
    [[500, { error: 'boom' }], /\(500\)/]
  ];
  for (var i = 0; i < cases.length; i += 1) {
    var r = await AiKeys.list(fakeApi({ 'GET /api/ai-keys': cases[i][0] }));
    assert.equal(r.ok, false);
    assert.match(r.message, cases[i][1]);
    assert.equal(r.signedOut, cases[i][0][0] === 401);
  }
  var odd = await AiKeys.list(fakeApi({ 'GET /api/ai-keys': [200, { nope: 1 }] }));
  assert.equal(odd.ok, false);
});

test('the panel (W13): a key kept for the provider reads as ready, with no key box, until Replace key…', function () {
  var keys = [{ provider: 'anthropic', savedAt: 1, tried: 'ready' }, { provider: 'gemini', savedAt: 2, tried: 'ready' }];
  assert.deepEqual(AiKeys.panel(keys, 'anthropic', false), {
    state: 'ready',
    box: false,
    tick: true,
    tried: 'ready',
    status: 'Ready: your Anthropic key is kept on your account, so AI works on every device you sign in on. Nothing else to do.'
  });
  assert.equal(AiKeys.panel(keys, 'gemini', false).status, 'Ready: your Gemini key is kept on your account, so AI works on every device you sign in on. Nothing else to do.');
  assert.deepEqual(AiKeys.panel(keys, 'anthropic', true), {
    state: 'replace',
    box: true,
    status: 'Paste the new key above, then save it to your account. Until then, the Anthropic key already kept there is used.'
  });
});

test('the panel (W13): with no key kept for the provider, the key box and a plain line', function () {
  var add = { state: 'add', box: true, status: 'Paste a key to use AI. Keep it on your account to use it on every device.' };
  assert.deepEqual(AiKeys.panel([{ provider: 'gemini', savedAt: 2 }], 'openai', false), add);
  assert.deepEqual(AiKeys.panel([], 'anthropic', true), add, 'nothing to replace');
  assert.deepEqual(AiKeys.panel(null, 'anthropic', false), add);
});

test('removing a kept key asks first, naming the provider', function () {
  assert.equal(AiKeys.removeQuestion('openai'), 'Remove your OpenAI key from your account? AI stops using it on every device you sign in on, until you save a key again.');
});

test('a provider call is turned into a relay request: provider, call, model and the body as an object', function () {
  var cfg = { apiKey: AiKeys.STORED, model: 'claude-sonnet-4-6' };
  var anth = AiProviders.buildProviderHttpCall(Object.assign({ provider: 'anthropic' }, cfg), 'sys', 'user');
  var req = AiKeys.relayRequest(anth.url, anth.options);
  assert.deepEqual(req, { provider: 'anthropic', call: 'generate', body: JSON.parse(anth.options.body) });

  var oa = AiProviders.buildProviderHttpCall({ provider: 'openai', apiKey: AiKeys.STORED, model: 'gpt-4o' }, 's', 'u');
  assert.deepEqual(AiKeys.relayRequest(oa.url, oa.options), { provider: 'openai', call: 'generate', body: JSON.parse(oa.options.body) });

  var gem = AiProviders.buildProviderHttpCall({ provider: 'gemini', apiKey: AiKeys.STORED, model: 'gemini-2.5-flash' }, 's', 'u');
  assert.deepEqual(AiKeys.relayRequest(gem.url, gem.options), {
    provider: 'gemini',
    call: 'generate',
    model: 'gemini-2.5-flash',
    body: JSON.parse(gem.options.body)
  });
});

test('a model list call is a relay "models" call with no body; the key in the URL is never sent', function () {
  assert.deepEqual(AiKeys.relayRequest('https://api.anthropic.com/v1/models', { method: 'GET' }), { provider: 'anthropic', call: 'models' });
  assert.deepEqual(AiKeys.relayRequest('https://api.openai.com/v1/models', { method: 'GET' }), { provider: 'openai', call: 'models' });
  var gem = AiKeys.relayRequest('https://generativelanguage.googleapis.com/v1beta/models?key=' + AiKeys.STORED, { method: 'GET' });
  assert.deepEqual(gem, { provider: 'gemini', call: 'models' });
});

test('anything else is not a relay call: Ollama, another host or path, or a body that isn’t JSON', function () {
  assert.equal(AiKeys.relayRequest('http://localhost:11434/api/chat', { method: 'POST', body: '{}' }), null);
  assert.equal(AiKeys.relayRequest('https://example.com/v1/messages', { method: 'POST', body: '{}' }), null);
  assert.equal(AiKeys.relayRequest('https://api.anthropic.com/v1/other', { method: 'POST', body: '{}' }), null);
  assert.equal(AiKeys.relayRequest('https://api.anthropic.com/v1/messages', { method: 'POST', body: 'not json' }), null);
  assert.equal(AiKeys.relayRequest('https://api.anthropic.com/v1/messages', { method: 'POST', body: '[1]' }), null);
  assert.equal(AiKeys.relayRequest('https://api.anthropic.com/v1/messages', { method: 'POST' }), null);
  assert.equal(AiKeys.relayRequest('not a url', {}), null);
  assert.equal(AiKeys.relayRequest(undefined, undefined), null);
});

test('the relay transport posts to /api/ai/relay and answers as the page’s own transport does', async function () {
  var api = fakeApi({ 'POST /api/ai/relay': [200, { ok: true, status: 200, text: '{"content":[{"text":"hi"}]}' }] });
  var send = AiKeys.transport(api);
  var spec = AiProviders.buildProviderHttpCall({ provider: 'anthropic', apiKey: AiKeys.STORED, model: 'x' }, 's', 'u');
  var res = await send(spec.url, spec.options);
  assert.deepEqual(res, { ok: true, status: 200, text: '{"content":[{"text":"hi"}]}' });
  assert.deepEqual(api.calls[0].body, { provider: 'anthropic', call: 'generate', body: JSON.parse(spec.options.body) });
  assert.equal(JSON.stringify(api.calls[0].body).indexOf(AiKeys.STORED), -1, 'the stand-in key is never sent');
});

test('a provider’s own refusal comes back as the provider’s status, so the page reads it as before', async function () {
  var api = fakeApi({ 'POST /api/ai/relay': [200, { ok: false, status: 404, text: 'model not found' }] });
  var res = await AiKeys.transport(api)('https://api.openai.com/v1/models', { method: 'GET' });
  assert.deepEqual(res, { ok: false, status: 404, text: 'model not found' });
});

test('the relay’s own errors come back as a failed reply that says what happened', async function () {
  var cases = [
    [[409, { error: 'no_key' }], /No key for this provider is kept/],
    [[502, { error: 'provider_unreachable' }], /couldn’t reach the provider/],
    [[504, { error: 'provider_timeout' }], /didn’t answer within a minute/],
    [[502, { error: 'reply_too_large' }], /too large/],
    [[413, { error: 'too_large' }], /too large/],
    [[429, { error: 'too_many_requests' }], /Too many/],
    [[400, { error: 'bad_model' }], /model/],
    [[0, null], /Can’t reach/]
  ];
  for (var i = 0; i < cases.length; i += 1) {
    var res = await AiKeys.transport(fakeApi({ 'POST /api/ai/relay': cases[i][0] }))('https://api.openai.com/v1/models', { method: 'GET' });
    assert.equal(res.ok, false);
    assert.equal(res.status, cases[i][0][0]);
    assert.match(res.text, cases[i][1]);
  }
});

test('a 401 from the relay tells the page it was signed out', async function () {
  var told = 0;
  var api = fakeApi({ 'POST /api/ai/relay': [401, { error: 'not_signed_in' }] });
  var res = await AiKeys.transport(api, function () { told += 1; })('https://api.openai.com/v1/models', { method: 'GET' });
  assert.equal(res.ok, false);
  assert.match(res.text, /signed out/);
  assert.equal(told, 1);
});

test('a call that can’t be relayed is refused, never sent anywhere', async function () {
  var api = fakeApi({});
  var res = await AiKeys.transport(api)('http://localhost:11434/api/chat', { method: 'POST', body: '{}' });
  assert.equal(res.ok, false);
  assert.equal(res.status, 0);
  assert.match(res.text, /can’t go through/);
  assert.equal(api.calls.length, 0);
});

test('through the relay, the page’s AI suggestions work with no key in the page', async function () {
  var api = fakeApi({
    'POST /api/ai/relay': [200, { ok: true, status: 200, text: JSON.stringify({ content: [{ text: '["bright","plain","lucid"]' }] }) }]
  });
  var res = await AiProviders.requestAiAlternatives({
    provider: 'anthropic',
    apiKey: AiKeys.STORED,
    model: 'claude-sonnet-4-6',
    targetText: 'clear',
    surroundingText: 'Write a clear sentence.',
    level: 'word'
  }, AiKeys.transport(api));
  assert.deepEqual(res.alternatives, ['bright', 'plain', 'lucid']);
  assert.equal(res.source, 'anthropic');
});

test('through the relay, the models are listed with the page’s own parsing', async function () {
  var api = fakeApi({
    'POST /api/ai/relay': [200, { ok: true, status: 200, text: JSON.stringify({ data: [{ id: 'gpt-4o' }, { id: 'whisper-1' }] }) }]
  });
  var models = await AiProviders.fetchProviderModels({ provider: 'openai', apiKey: AiKeys.STORED }, AiKeys.transport(api));
  assert.deepEqual(models, [{ id: 'gpt-4o', label: 'gpt-4o' }]);
});

test('the line that names the providers with a key kept on the account, shown while this device uses none of them', function () {
  assert.equal(AiKeys.keptText([]), '');
  assert.equal(AiKeys.keptText(null), '');
  assert.equal(AiKeys.keptText([{ provider: 'anthropic', savedAt: 1 }]), 'Kept on your account: an Anthropic key. Choose Anthropic above to use it.');
  assert.equal(AiKeys.keptText([{ provider: 'gemini', savedAt: 1 }]), 'Kept on your account: a Gemini key. Choose Gemini above to use it.');
  assert.equal(AiKeys.keptText([{ provider: 'openai', savedAt: 1 }]), 'Kept on your account: an OpenAI key. Choose OpenAI above to use it.');
  assert.equal(AiKeys.keptText([{ provider: 'anthropic', savedAt: 1 }, { provider: 'openai', savedAt: 2 }]),
    'Kept on your account: Anthropic and OpenAI keys. Choose one of them above to use its key.');
});

test('azure (W15): a call to the writer\'s resource is a relay request naming the endpoint, version and deployment', function () {
  var azure = { endpoint: 'https://my-resource.openai.azure.com', apiVersion: '2024-10-21' };
  var spec = AiProviders.buildProviderHttpCall({ provider: 'azure', apiKey: AiKeys.STORED, model: 'writer', azure: azure }, 's', 'u');
  assert.deepEqual(AiKeys.relayRequest(spec.url, spec.options), {
    provider: 'azure', call: 'generate', model: 'writer', endpoint: azure.endpoint, apiVersion: '2024-10-21', body: JSON.parse(spec.options.body)
  });
  assert.deepEqual(AiKeys.relayRequest(azure.endpoint + '/openai/deployments?api-version=2024-10-21', { method: 'GET' }), {
    provider: 'azure', call: 'models', endpoint: azure.endpoint, apiVersion: '2024-10-21'
  });
  assert.equal(AiKeys.relayRequest('https://evil.example/openai/deployments?api-version=2024-10-21', { method: 'GET' }), null);
  assert.equal(AiKeys.relayRequest(spec.url, { method: 'POST', body: 'not json' }), null);
  assert.equal(AiKeys.storable('azure'), true);
  assert.match(AiKeys.panel([{ provider: 'azure', tried: 'ready' }], 'azure').status, /your Azure OpenAI key is kept/);
  assert.equal(AiKeys.keptText([{ provider: 'azure' }]), 'Kept on your account: an Azure OpenAI key. Choose Azure OpenAI above to use it.');
});
