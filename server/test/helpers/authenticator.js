'use strict';

// A software passkey authenticator for the server's tests: real WebAuthn registration and
// assertion responses ("none" attestation, ES256), so SimpleWebAuthn verifies them exactly as it
// would a browser's. Every key is generated when the test runs; none is ever written down.
var crypto = require('node:crypto');

function header(major, length) {
  if (length < 24) return Buffer.from([(major << 5) | length]);
  if (length < 256) return Buffer.from([(major << 5) | 24, length]);
  var b = Buffer.alloc(3);
  b[0] = (major << 5) | 25;
  b.writeUInt16BE(length, 1);
  return b;
}

/** Minimal CBOR: integers, byte strings, text and maps (in the order given). */
function cbor(value) {
  if (typeof value === 'number') return value >= 0 ? header(0, value) : header(1, -1 - value);
  if (Buffer.isBuffer(value)) return Buffer.concat([header(2, value.length), value]);
  if (typeof value === 'string') return Buffer.concat([header(3, Buffer.byteLength(value)), Buffer.from(value)]);
  var entries = value instanceof Map ? Array.from(value.entries()) : Object.entries(value);
  return Buffer.concat([header(5, entries.length)].concat(entries.map(function (e) { return Buffer.concat([cbor(e[0]), cbor(e[1])]); })));
}

function b64url(buf) { return Buffer.from(buf).toString('base64url'); }
function sha256(data) { return crypto.createHash('sha256').update(data).digest(); }

function counterBytes(n) {
  var b = Buffer.alloc(4);
  b.writeUInt32BE(n, 0);
  return b;
}

function createAuthenticator(origin) {
  var rpId = new URL(origin).hostname;
  var credentials = [];

  function clientData(type, challenge, at) {
    return Buffer.from(JSON.stringify({ type: type, challenge: challenge, origin: at || origin, crossOrigin: false }));
  }

  /** Answers registration options as navigator.credentials.create would. */
  function register(options, tweak) {
    var t = tweak || {};
    var keys = crypto.generateKeyPairSync('ec', { namedCurve: 'P-256' });
    var jwk = keys.publicKey.export({ format: 'jwk' });
    var id = crypto.randomBytes(32);
    var cose = cbor(new Map([[1, 2], [3, -7], [-1, 1], [-2, Buffer.from(jwk.x, 'base64url')], [-3, Buffer.from(jwk.y, 'base64url')]]));
    var idLength = Buffer.alloc(2);
    idLength.writeUInt16BE(id.length, 0);
    var authData = Buffer.concat([sha256(t.rpId || options.rp.id), Buffer.from([0x45]), counterBytes(0), Buffer.alloc(16), idLength, id, cose]);
    var credential = { id: b64url(id), privateKey: keys.privateKey, userHandle: options.user.id, counter: 0 };
    credentials.push(credential);
    return {
      id: credential.id,
      rawId: credential.id,
      type: 'public-key',
      response: {
        clientDataJSON: b64url(clientData('webauthn.create', t.challenge || options.challenge, t.origin)),
        attestationObject: b64url(cbor({ fmt: 'none', attStmt: {}, authData: authData })),
        transports: ['internal']
      },
      clientExtensionResults: {}
    };
  }

  /** Answers authentication options as navigator.credentials.get would, with a passkey it holds. */
  function signIn(options, tweak) {
    var t = tweak || {};
    var credential = t.credential || credentials[credentials.length - 1];
    credential.counter += 1;
    var authData = Buffer.concat([sha256(t.rpId || rpId), Buffer.from([0x05]), counterBytes(credential.counter)]);
    var data = clientData('webauthn.get', t.challenge || options.challenge, t.origin);
    var signature = crypto.sign('sha256', Buffer.concat([authData, sha256(data)]), credential.privateKey);
    return {
      id: credential.id,
      rawId: credential.id,
      type: 'public-key',
      response: {
        clientDataJSON: b64url(data),
        authenticatorData: b64url(authData),
        signature: b64url(signature),
        userHandle: t.userHandle || credential.userHandle
      },
      clientExtensionResults: {}
    };
  }

  return { register: register, signIn: signIn, credentials: credentials };
}

module.exports = { createAuthenticator: createAuthenticator };
