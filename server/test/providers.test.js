'use strict';

// One provider interface, chosen by the settings (docs/adr/0006, decision 4).
var test = require('node:test');
var assert = require('node:assert/strict');
var createProvider = require('../lib/providers.js').createProvider;

var STEPS = ['beginRegistration', 'finishRegistration', 'beginSignIn', 'finishSignIn'];

test('passkeys by default, bound to the origin\'s host', async function () {
  var provider = createProvider({ authProvider: 'passkey', origin: 'https://drafti.ng', rpId: 'drafti.ng' }, {});
  assert.equal(provider.name, 'passkey');
  var begun = await provider.beginSignIn();
  assert.equal(begun.options.rpId, 'drafti.ng');
});

test('OIDC has the same interface, its Authentik settings, and answers 501 until it is built', async function () {
  var config = { authProvider: 'oidc', origin: 'https://drafti.ng', oidc: { issuer: 'https://auth.example/application/o/write-on/', clientId: 'write-on' } };
  var oidc = createProvider(config, {});
  var passkey = createProvider({ authProvider: 'passkey', origin: 'https://drafti.ng', rpId: 'drafti.ng' }, {});
  assert.equal(oidc.name, 'oidc');
  assert.deepEqual(oidc.settings, { issuer: 'https://auth.example/application/o/write-on/', clientId: 'write-on', redirectUri: 'https://drafti.ng/api/auth/oidc/callback' });
  for (var i = 0; i < STEPS.length; i += 1) {
    assert.equal(typeof passkey[STEPS[i]], 'function');
    await assert.rejects(oidc[STEPS[i]]({}, {}), { status: 501, code: 'not_implemented' });
  }
});
