'use strict';

// The OpenID Connect provider, for Authentik later (docs/adr/0006, decision 4): a stub with the
// passkey provider's shape (provider-passkey.js), so choosing it is configuration only. Until it
// is built every step answers 501, and the server says so when it starts.
//
// To build it: add `openid-client` 6.x (named in ADR 0006), and in Authentik create an OAuth2/
// OpenID provider and application for Write_On with
//   - client type: confidential; the client id is WRITE_ON_OIDC_CLIENT_ID and the secret comes
//     from a file named by an environment setting, never the database or a log;
//   - redirect URI: <WRITE_ON_ORIGIN>/api/auth/oidc/callback (exactly, no wildcard);
//   - scopes: openid, profile; signing key: Authentik's own (RS256);
//   - issuer: https://<authentik host>/application/o/<application slug>/ is WRITE_ON_OIDC_ISSUER.
// begin then returns the authorisation URL (PKCE S256 and a state kept in `state`); finish takes
// the callback's code and state, and the subject is the ID token's `sub` under that issuer. An
// existing account links an OIDC identity as a second row in `identities` for the same user id,
// so authorisation and drafts don't change.
var HttpError = require('./http.js').HttpError;

function createOidcProvider(settings) {
  function notYet() {
    return Promise.reject(new HttpError(501, 'not_implemented'));
  }
  return {
    name: 'oidc',
    settings: { issuer: settings.issuer, clientId: settings.clientId, redirectUri: settings.origin + '/api/auth/oidc/callback' },
    beginRegistration: notYet,
    finishRegistration: notYet,
    beginSignIn: notYet,
    finishSignIn: notYet
  };
}

module.exports = { createOidcProvider: createOidcProvider };
