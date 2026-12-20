'use strict';

// What is sent to each AI provider, and through the HTTP transport to Ghost and LinkedIn, is byte
// for byte what main sent before the network edge (src/transport.js) and the provider adapters
// (src/ai-providers.js) left core.js and publishing.js (stream #187, core-split step 3). The
// golden file is main's record; see tests/fixtures/transport-fixture.js.
var test = require('node:test');
var assert = require('node:assert/strict');

var Core = require('../src/core.js');
var AiProviders = require('../src/ai-providers.js');
var Transport = require('../src/transport.js');
var fixture = require('./fixtures/transport-fixture.js');
var golden = require('./fixtures/transport-golden.json');

test('every AI provider request and every HTTP transport request is sent exactly as before', async function () {
  var now = await fixture.scenarios({ ai: AiProviders, http: Transport.httpRequest }, Core);
  assert.equal(now.length, golden.length);
  now.forEach(function (scenario, i) {
    assert.deepEqual(JSON.parse(JSON.stringify(scenario)), golden[i], scenario.name);
  });
});

// app.js and starter-ui.js still call these on Core (lane D moves them); each forwards at call time.
test('core’s AI names still answer for app.js, exactly as the provider adapters do', async function () {
  assert.equal(Core.PROVIDER_MODEL_PRESETS, AiProviders.PROVIDER_MODEL_PRESETS);
  assert.equal(Core.normalizeModelAlias('anthropic', 'opus'), 'claude-opus-4-6');
  var sent = [];
  var transport = async function (url, options) {
    sent.push(url);
    return { ok: true, status: 200, text: url.indexOf('/models') !== -1 ? '{"data":[{"id":"gpt-4o"}]}' : '{"choices":[{"message":{"content":"[\\"a\\",\\"b\\"]"}}]}' };
  };
  var p = { provider: 'openai', apiKey: 'dummy-key-000000' };
  assert.deepEqual(await Core.fetchProviderModels(p, transport), [{ id: 'gpt-4o', label: 'gpt-4o' }]);
  assert.equal(await Core.requestAiText(p, 'S', 'U', transport), '["a","b"]');
  assert.deepEqual(await Core.requestAiReply(p, 'S', 'U', transport), { text: '["a","b"]', cutOff: false });
  assert.deepEqual(await Core.requestAiAlternatives(Object.assign({ targetText: 'z' }, p), transport), { alternatives: ['a', 'b'], source: 'openai', model: 'gpt-4o-mini' });
  assert.deepEqual(await Core.requestAiTrims(Object.assign({ blocks: [] }, p), transport), { proposals: [], source: 'openai', model: 'gpt-4o-mini' });
  assert.equal(sent.length, 5);
  assert.equal(Core.executeProviderCall, undefined, 'only the names the UI calls stay on Core');
});
