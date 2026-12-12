'use strict';

// The server's settings come from the environment, checked once at start (docs/adr/0006).
var test = require('node:test');
var assert = require('node:assert/strict');
var path = require('node:path');
var loadConfig = require('../lib/config.js').loadConfig;

test('with nothing set it runs locally on port 8080, serving the committed build', function () {
  var config = loadConfig({});
  assert.equal(config.port, 8080);
  assert.equal(config.host, '127.0.0.1');
  assert.equal(config.origin, 'http://localhost:8080');
  assert.equal(config.page, path.resolve(__dirname, '..', '..', 'write_on.html'));
  assert.equal(config.production, false);
});

test('reads each setting from its variable', function () {
  var config = loadConfig({
    PORT: '3000',
    HOST: '0.0.0.0',
    WRITE_ON_ORIGIN: 'https://keepwriti.ng',
    WRITE_ON_PAGE: '/srv/write_on.html',
    NODE_ENV: 'production'
  });
  assert.deepEqual(config, {
    port: 3000,
    host: '0.0.0.0',
    origin: 'https://keepwriti.ng',
    page: '/srv/write_on.html',
    production: true
  });
});

test('the local origin follows the port', function () {
  assert.equal(loadConfig({ PORT: '9000' }).origin, 'http://localhost:9000');
});

test('the origin loses a trailing slash and is kept in lower case', function () {
  assert.equal(loadConfig({ WRITE_ON_ORIGIN: 'https://KeepWriti.NG/' }).origin, 'https://keepwriti.ng');
});

test('a port that is not a whole number from 0 to 65535 is refused', function () {
  ['-1', '65536', 'abc', '80.5', ''].forEach(function (port) {
    assert.throws(function () { loadConfig({ PORT: port }); }, /PORT must be a whole number from 0 to 65535/, port);
  });
});

test('port 0 asks for any free port (the tests use it)', function () {
  assert.equal(loadConfig({ PORT: '0', WRITE_ON_ORIGIN: 'http://localhost' }).port, 0);
});

test('an origin that is not a bare http(s) origin is refused', function () {
  ['keepwriti.ng', 'ftp://keepwriti.ng', 'https://keepwriti.ng/app', 'https://keepwriti.ng?x=1', 'https://user@keepwriti.ng'].forEach(function (origin) {
    assert.throws(function () { loadConfig({ WRITE_ON_ORIGIN: origin }); }, /WRITE_ON_ORIGIN must be an origin/, origin);
  });
});

test('passkeys need HTTPS: plain http is allowed only for localhost', function () {
  assert.throws(function () { loadConfig({ WRITE_ON_ORIGIN: 'http://keepwriti.ng' }); }, /WRITE_ON_ORIGIN must use https/);
  assert.equal(loadConfig({ WRITE_ON_ORIGIN: 'http://127.0.0.1:8080' }).origin, 'http://127.0.0.1:8080');
});

test('in production the origin must be set, not assumed', function () {
  assert.throws(function () { loadConfig({ NODE_ENV: 'production' }); }, /WRITE_ON_ORIGIN must be set in production/);
});

test('every problem is reported at once', function () {
  assert.throws(function () { loadConfig({ PORT: 'x', WRITE_ON_ORIGIN: 'nope' }); }, function (err) {
    assert.match(err.message, /PORT/);
    assert.match(err.message, /WRITE_ON_ORIGIN/);
    return true;
  });
});
