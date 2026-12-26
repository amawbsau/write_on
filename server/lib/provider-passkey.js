'use strict';

// The passkey provider (docs/adr/0006, decision 4), with SimpleWebAuthn. Its subject is the
// WebAuthn user handle: 256 random bits per account, never the person's name. One subject may
// hold several passkeys; the passkeys table maps each credential to its subject.
//
// Every provider has this shape (provider-oidc.js is the other):
//   beginRegistration({ subject, userName, exclude }) -> { options, state }
//   finishRegistration(state, answer)                 -> { subject, commit(now, label) }
//   beginSignIn(only)                                 -> { options, state }   only: the passkeys that will do, if not any
//   finishSignIn(state, answer)                       -> { subject, commit(now) }
// `options` go to the browser; `state` stays on the server; `commit` runs inside the caller's
// transaction, so nothing is kept unless the account change it belongs to is. `label` is the name
// the writer gave the passkey ('' when none, ADR 0050).
var webauthn = require('@simplewebauthn/server');
var HttpError = require('./http.js').HttpError;

function createPasskeyProvider(settings) {
  var store = settings.store;
  var expected = { expectedOrigin: settings.origin, expectedRPID: settings.rpId, requireUserVerification: true };

  /** The verification, or null when the answer is malformed or doesn't verify. */
  async function verified(verify, options) {
    try {
      var result = await verify(Object.assign({}, expected, options));
      return result.verified ? result : null;
    } catch (err) {
      return null;
    }
  }

  async function beginRegistration(request) {
    var options = await webauthn.generateRegistrationOptions({
      rpName: settings.rpName,
      rpID: settings.rpId,
      userName: request.userName,
      userID: Buffer.from(request.subject, 'base64url'),
      attestationType: 'none',
      excludeCredentials: request.exclude.map(function (id) { return { id: id }; }),
      authenticatorSelection: { residentKey: 'required', userVerification: 'required' }
    });
    return { options: options, state: { challenge: options.challenge, subject: request.subject } };
  }

  async function finishRegistration(state, answer) {
    var result = await verified(webauthn.verifyRegistrationResponse, { response: answer, expectedChallenge: state.challenge });
    if (!result) throw new HttpError(400, 'registration_failed');
    var credential = result.registrationInfo.credential;
    return {
      subject: state.subject,
      commit: function (now, label) {
        store.addPasskey({
          id: credential.id,
          subject: state.subject,
          publicKey: Buffer.from(credential.publicKey),
          counter: credential.counter,
          transports: credential.transports || [],
          now: now,
          label: label || ''
        });
      }
    };
  }

  async function beginSignIn(only) {
    var options = await webauthn.generateAuthenticationOptions({ rpID: settings.rpId, userVerification: 'required', allowCredentials: only });
    return { options: options, state: { challenge: options.challenge } };
  }

  async function finishSignIn(state, answer) {
    var key = answer && typeof answer.id === 'string' ? store.passkey(answer.id) : null;
    // An authenticator may leave the handle out when it was told which passkeys will do.
    var handle = (key && answer.response && answer.response.userHandle) || undefined;
    if (!key || (handle !== undefined && handle !== key.subject)) throw new HttpError(401, 'sign_in_failed');
    var result = await verified(webauthn.verifyAuthenticationResponse, {
      response: answer,
      expectedChallenge: state.challenge,
      credential: { id: key.id, publicKey: new Uint8Array(key.publicKey), counter: key.counter, transports: key.transports }
    });
    if (!result) throw new HttpError(401, 'sign_in_failed');
    return {
      subject: key.subject,
      commit: function (now) { store.touchPasskey(key.id, result.authenticationInfo.newCounter, now); }
    };
  }

  return { name: 'passkey', beginRegistration: beginRegistration, finishRegistration: finishRegistration, beginSignIn: beginSignIn, finishSignIn: finishSignIn };
}

module.exports = { createPasskeyProvider: createPasskeyProvider };
