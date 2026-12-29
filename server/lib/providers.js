'use strict';

// The sign-in provider the settings choose (docs/adr/0006, decision 4): passkeys now, OpenID
// Connect (Authentik) later. Accounts, sessions and data never depend on which.
var createPasskeyProvider = require('./provider-passkey.js').createPasskeyProvider;
var createOidcProvider = require('./provider-oidc.js').createOidcProvider;

function createProvider(config, store) {
  if (config.authProvider === 'oidc') {
    return createOidcProvider({ origin: config.origin, issuer: config.oidc.issuer, clientId: config.oidc.clientId });
  }
  return createPasskeyProvider({ store: store, origin: config.origin, rpId: config.rpId, rpName: 'drafti.ng' });
}

module.exports = { createProvider: createProvider };
