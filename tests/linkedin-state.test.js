'use strict';

// The state LinkedIn hands back with a sign-in's code (docs/adr/0087), and where Gemini's key goes.
var test = require('node:test');
var assert = require('node:assert/strict');
var Publish = require('../src/publishing.js');
var AiProviders = require('../src/ai-providers.js');
var AiKeys = require('../src/ai-keys.js');

var STATE = 'c3'.repeat(32);
var BACK = 'http://127.0.0.1:43821/linkedin/callback?';

test('a sign-in\'s state is 32 bytes from the browser\'s secure random numbers, new each time', function (t) {
  var real = globalThis.crypto.getRandomValues.bind(globalThis.crypto);
  var asked = t.mock.method(globalThis.crypto, 'getRandomValues', function (bytes) { return real(bytes); });
  var one = Publish.newLinkedinState();
  assert.match(one, /^[0-9a-f]{64}$/);
  assert.notEqual(Publish.newLinkedinState(), one);
  assert.equal(asked.mock.callCount(), 2);
  var url = new URL(Publish.buildLinkedinOAuthUrl({ clientId: 'client-1' }));
  assert.match(url.searchParams.get('state'), /^[0-9a-f]{64}$/, 'an address made without one gets one');
});

test('the code is taken only from a whole address in this sign-in\'s state', function () {
  assert.equal(Publish.linkedinCodeFrom(' ' + BACK + 'code=AQ-9%2Bx&state=' + STATE + '#_=_ ', STATE), 'AQ-9+x');
  assert.equal(Publish.linkedinCodeFrom('code=AQ&state=' + STATE, STATE), 'AQ', 'its query alone will do');
  [
    ['', STATE, /Paste the address/], [null, STATE, /Paste the address/],
    ['AQ-9', STATE, /whole address/], [BACK + 'code=AQ', STATE, /whole address/],
    [BACK + 'code=AQ&state=other', STATE, /sign-in you started here/], [BACK + 'code=AQ&state=' + STATE, '', /sign-in you started here/],
    [BACK + 'error=access_denied&error_description=You+said+no&state=' + STATE, STATE, /^Error: LinkedIn sent no code: You said no\.$/],
    [BACK + 'error=access_denied&state=' + STATE, STATE, /access_denied/], [BACK + 'state=' + STATE, STATE, /sign in again/]
  ].forEach(function (row) {
    assert.throws(function () { Publish.linkedinCodeFrom(row[0], row[1]); }, row[2], String(row[0]));
  });
});

test('Gemini\'s key goes in its header, never in the address, and the hosted relay reads the calls as before', async function () {
  var call = AiProviders.buildProviderHttpCall({ provider: 'gemini', apiKey: 'key-for-a-test', model: 'gemini-2.5-flash' }, 's', 'u');
  assert.equal(call.url, 'https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent');
  assert.equal(call.options.headers['x-goog-api-key'], 'key-for-a-test');
  assert.equal(AiKeys.relayRequest(call.url, call.options).call, 'generate');

  var asked;
  await AiProviders.fetchProviderModels({ provider: 'gemini', apiKey: 'key-for-a-test' }, async function (url, options) {
    asked = { url: url, options: options };
    return { ok: true, status: 200, text: '{"models":[]}' };
  });
  assert.equal(asked.url, 'https://generativelanguage.googleapis.com/v1beta/models');
  assert.equal(asked.options.headers['x-goog-api-key'], 'key-for-a-test');
  assert.deepEqual(AiKeys.relayRequest(asked.url, asked.options), { provider: 'gemini', call: 'models' });
});
