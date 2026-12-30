'use strict';

// What is sent to each AI provider is byte for byte what main sent before the network edge
// (src/transport.js) and the provider adapters (src/ai-providers.js) left core.js (stream #187,
// core-split step 3). The golden file is main's record; see tests/fixtures/transport-fixture.js.
var test = require('node:test');
var assert = require('node:assert/strict');

var Core = require('../src/core.js');
var AiProviders = require('../src/ai-providers.js');
var fixture = require('./fixtures/transport-fixture.js');
var golden = require('./fixtures/transport-golden.json');

test('every AI provider request is sent exactly as before', async function () {
  var now = await fixture.scenarios({ ai: AiProviders }, Core);
  assert.equal(now.length, golden.length);
  now.forEach(function (scenario, i) {
    assert.deepEqual(JSON.parse(JSON.stringify(scenario)), golden[i], scenario.name);
  });
});
