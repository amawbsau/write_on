'use strict';

// Random tokens and the hashes the database keeps instead of them (docs/adr/0006, decision 4).
var test = require('node:test');
var assert = require('node:assert/strict');
var tokens = require('../lib/tokens.js');

test('a token is 256 random bits, base64url, different every time', function () {
  var a = tokens.randomToken();
  var b = tokens.randomToken();
  assert.match(a, /^[A-Za-z0-9_-]{43}$/);
  assert.notEqual(a, b);
  assert.equal(Buffer.from(a, 'base64url').length, 32);
  assert.equal(Buffer.from(tokens.randomToken(16), 'base64url').length, 16);
});

test('a token is stored as its SHA-256, never as itself', function () {
  var token = tokens.randomToken();
  var hash = tokens.hashToken(token);
  assert.match(hash, /^[0-9a-f]{64}$/);
  assert.equal(hash, tokens.hashToken(token));
  assert.notEqual(hash, tokens.hashToken(tokens.randomToken()));
  assert.equal(hash.indexOf(token), -1);
});

test('a recovery code is 80 random bits in four groups of Crockford base32', function () {
  var seen = new Set();
  for (var i = 0; i < 50; i += 1) {
    var code = tokens.recoveryCode();
    assert.match(code, /^[0-9A-HJKMNP-TV-Z]{4}(-[0-9A-HJKMNP-TV-Z]{4}){3}$/);
    seen.add(code);
  }
  assert.equal(seen.size, 50);
});

test('a recovery code is forgiving as typed: case, spaces, dashes and look-alike letters', function () {
  assert.equal(tokens.normaliseCode('abcd efgh-ijkl mnop'), 'ABCD-EFGH-1JK1-MN0P');
  assert.equal(tokens.normaliseCode(' 0O1I-l2345678 9ABC '), '0011-1234-5678-9ABC');
  assert.equal(tokens.hashCode('abcd-efgh-1jk1-mn0p'), tokens.hashCode('ABCD EFGH IJKL MNOP'));
});

test('anything that is not a code normalises to nothing', function () {
  assert.equal(tokens.normaliseCode('short'), '');
  assert.equal(tokens.normaliseCode('ABCD-EFGH-1JK1-MN0P-EXTRA'), '');
  assert.equal(tokens.normaliseCode('ABCD-EFGH-1JK1-MN0U'), '');
  assert.equal(tokens.normaliseCode(42), '');
  assert.equal(tokens.normaliseCode(undefined), '');
});
