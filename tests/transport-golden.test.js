'use strict';

// What is sent to each AI provider, and through publishing's HTTP transport to Ghost and
// LinkedIn, is byte for byte what main sent before the network edge and the provider adapters
// left core.js (stream #187, core-split step 3). See tests/fixtures/transport-fixture.js.
var test = require('node:test');
var assert = require('node:assert/strict');

var Core = require('../src/core.js');
var Publish = require('../src/publishing.js');
var fixture = require('./fixtures/transport-fixture.js');
var golden = require('./fixtures/transport-golden.json');

test('every AI provider request and every HTTP transport request is sent exactly as before', async function () {
  var now = await fixture.scenarios({ ai: Core, http: Publish.executeHttpRequest }, Core);
  assert.equal(now.length, golden.length);
  now.forEach(function (scenario, i) {
    assert.deepEqual(JSON.parse(JSON.stringify(scenario)), golden[i], scenario.name);
  });
});
