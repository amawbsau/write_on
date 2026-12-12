'use strict';

// Random tokens and recovery codes, and the hashes the database keeps instead of them
// (docs/adr/0006, decision 4). Session ids, invitation tokens and recovery codes are stored only
// as SHA-256 hashes: each carries at least 80 random bits, so a salted, slow hash adds nothing,
// and a plain hash lets the server find the row by it.
var crypto = require('node:crypto');

// Crockford's base32: no I, L, O or U, so a code read aloud or copied by hand survives.
var ALPHABET = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';
var LOOK_ALIKE = { O: '0', I: '1', L: '1' };

/** `bytes` random bytes (32: 256 bits), base64url. */
function randomToken(bytes) {
  return crypto.randomBytes(bytes || 32).toString('base64url');
}

/** The SHA-256 of a token, in hex: what the database keeps. */
function hashToken(token) {
  return crypto.createHash('sha256').update(String(token)).digest('hex');
}

/** A recovery code: 80 random bits as XXXX-XXXX-XXXX-XXXX. */
function recoveryCode() {
  var bytes = crypto.randomBytes(10);
  var out = '';
  var value = 0;
  var bits = 0;
  for (var i = 0; i < bytes.length; i += 1) {
    value = ((value << 8) | bytes[i]) & 0xfff;
    bits += 8;
    while (bits >= 5) {
      out += ALPHABET[(value >>> (bits - 5)) & 31];
      bits -= 5;
    }
  }
  return out.match(/.{4}/g).join('-');
}

/** A code as typed, in its canonical form, or '' when it can't be one. */
function normaliseCode(text) {
  if (typeof text !== 'string') return '';
  var chars = text.toUpperCase().replace(/[\s-]/g, '').replace(/[OIL]/g, function (c) { return LOOK_ALIKE[c]; });
  if (!/^[0-9A-HJKMNP-TV-Z]{16}$/.test(chars)) return '';
  return chars.match(/.{4}/g).join('-');
}

/** The hash of a recovery code, however it was typed. */
function hashCode(text) {
  return hashToken(normaliseCode(text));
}

module.exports = { randomToken: randomToken, hashToken: hashToken, recoveryCode: recoveryCode, normaliseCode: normaliseCode, hashCode: hashCode };
