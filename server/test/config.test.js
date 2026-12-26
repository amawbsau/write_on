'use strict';

// The server's settings come from the environment, checked once at start (docs/adr/0006).
var test = require('node:test');
var assert = require('node:assert/strict');
var path = require('node:path');
var crypto = require('node:crypto');
var loadConfig = require('../lib/config.js').loadConfig;

/** A drafts key made when the test runs (never a fixture). */
function draftKey(id) {
  return id + ':' + crypto.randomBytes(32).toString('base64');
}

test('with nothing set it runs locally on port 8080, serving the committed build', function () {
  var config = loadConfig({});
  assert.equal(config.port, 8080);
  assert.equal(config.host, '127.0.0.1');
  assert.equal(config.origin, 'http://localhost:8080');
  assert.equal(config.page, path.resolve(__dirname, '..', '..', 'write_on.html'));
  assert.equal(config.drawing, path.resolve(__dirname, '..', '..', 'drawing'), 'the drawing bundle beside the page');
  assert.equal(config.production, false);
  assert.equal(config.dataDir, path.resolve(__dirname, '..', 'data'));
  assert.equal(config.rpId, 'localhost');
  assert.equal(config.authProvider, 'passkey');
  assert.equal(config.trustProxy, false);
  assert.equal(config.draftKeys, null, 'locally, keys beside the database (encryption.localKeys)');
  assert.equal(config.aiKeys, null, 'locally, AI keys\' own key beside the database too');
  assert.equal(config.pdfSocket, null, 'no compile worker: PDF is off');
});

test('reads each setting from its variable', function () {
  var keys = draftKey('k2') + ',' + draftKey('k1');
  var aiKeys = draftKey('a1');
  var config = loadConfig({
    WRITE_ON_DRAFT_KEYS: keys,
    WRITE_ON_AI_KEYS: aiKeys,
    PORT: '3000',
    HOST: '0.0.0.0',
    WRITE_ON_ORIGIN: 'https://keepwriti.ng',
    WRITE_ON_PAGE: '/srv/write_on.html',
    WRITE_ON_DRAWING: '/srv/drawing',
    WRITE_ON_DATA_DIR: '/var/lib/write_on',
    WRITE_ON_TRUST_PROXY: '1',
    WRITE_ON_PDF_SOCKET: '/run/write_on-pdf/pdf.sock',
    WRITE_ON_PAGES_DOMAIN: 'keepwriti.ng',
    WRITE_ON_PROVIDER_PORT: '8081',
    NODE_ENV: 'production'
  });
  assert.deepEqual(config, {
    port: 3000,
    host: '0.0.0.0',
    origin: 'https://keepwriti.ng',
    rpId: 'keepwriti.ng',
    page: '/srv/write_on.html',
    drawing: '/srv/drawing',
    dataDir: '/var/lib/write_on',
    backupDir: '/var/lib/backups',
    savesPerMinute: 240,
    writerStorage: 5120 * 1048576,
    authProvider: 'passkey',
    oidc: { issuer: '', clientId: '' },
    trustProxy: true,
    production: true,
    draftKeys: require('../lib/encryption.js').parseKeys(keys),
    aiKeys: require('../lib/encryption.js').parseKeys(aiKeys, 'WRITE_ON_AI_KEYS'),
    pdfSocket: '/run/write_on-pdf/pdf.sock',
    pages: { domain: 'keepwriti.ng', mode: 'per-host', entrypoint: 'websecure', resolver: 'letsencrypt', service: 'write_on@docker' },
    providerPort: 8081
  });
});

test('what one writer may send and store are settings, whole numbers with safe defaults', function () {
  var set = loadConfig({ WRITE_ON_SAVES_PER_MINUTE: '60', WRITE_ON_WRITER_STORAGE_MB: '1', WRITE_ON_BACKUP_DIR: '/backups' });
  assert.deepEqual([set.savesPerMinute, set.writerStorage, set.backupDir], [60, 1048576, '/backups']);
  assert.equal(loadConfig({ WRITE_ON_SAVES_PER_MINUTE: '' }).savesPerMinute, 240, 'empty, as Compose passes an unset one');
  ['0', '-1', '1.5', 'lots'].forEach(function (bad) {
    assert.throws(function () { loadConfig({ WRITE_ON_SAVES_PER_MINUTE: bad }); }, /WRITE_ON_SAVES_PER_MINUTE must be a whole number from 1/);
    assert.throws(function () { loadConfig({ WRITE_ON_WRITER_STORAGE_MB: bad }); }, /WRITE_ON_WRITER_STORAGE_MB must be a whole number from 1/);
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

test('in production the origin, the data directory and the drafts keys must be set, not assumed', function () {
  assert.throws(function () { loadConfig({ NODE_ENV: 'production' }); }, /WRITE_ON_ORIGIN must be set in production/);
  assert.throws(function () { loadConfig({ NODE_ENV: 'production', WRITE_ON_ORIGIN: 'https://keepwriti.ng' }); }, /WRITE_ON_DATA_DIR must be set in production/);
  assert.throws(function () { loadConfig({ NODE_ENV: 'production' }); }, /WRITE_ON_DRAFT_KEYS must be set in production/);
});

test('bad drafts keys are reported with the other problems, without the key itself', function () {
  var short = crypto.randomBytes(8).toString('base64');
  assert.throws(function () { loadConfig({ PORT: 'x', WRITE_ON_DRAFT_KEYS: 'k1:' + short }); }, function (err) {
    assert.match(err.message, /PORT/);
    assert.match(err.message, /WRITE_ON_DRAFT_KEYS key "k1" must be 32 bytes/);
    assert.equal(err.message.indexOf(short), -1);
    return true;
  });
});

test('passkeys are bound to the origin\'s host name', function () {
  assert.equal(loadConfig({ WRITE_ON_ORIGIN: 'https://keepwriti.ng' }).rpId, 'keepwriti.ng');
  assert.equal(loadConfig({ WRITE_ON_ORIGIN: 'http://localhost:9000' }).rpId, 'localhost');
});

test('a relative data directory is taken from where the server starts', function () {
  assert.equal(loadConfig({ WRITE_ON_DATA_DIR: 'data' }).dataDir, path.resolve('data'));
});

test('the sign-in provider is passkey or oidc; oidc needs Authentik\'s issuer and client id', function () {
  assert.throws(function () { loadConfig({ WRITE_ON_AUTH_PROVIDER: 'password' }); }, /WRITE_ON_AUTH_PROVIDER must be passkey or oidc/);
  assert.throws(function () { loadConfig({ WRITE_ON_AUTH_PROVIDER: 'oidc' }); }, /needs WRITE_ON_OIDC_ISSUER/);
  assert.throws(function () { loadConfig({ WRITE_ON_AUTH_PROVIDER: 'oidc', WRITE_ON_OIDC_ISSUER: 'http://auth.example/', WRITE_ON_OIDC_CLIENT_ID: 'w' }); }, /needs WRITE_ON_OIDC_ISSUER/);
  var config = loadConfig({ WRITE_ON_AUTH_PROVIDER: 'oidc', WRITE_ON_OIDC_ISSUER: 'https://auth.example/application/o/write-on/', WRITE_ON_OIDC_CLIENT_ID: 'write-on' });
  assert.equal(config.authProvider, 'oidc');
  assert.deepEqual(config.oidc, { issuer: 'https://auth.example/application/o/write-on/', clientId: 'write-on' });
});

test('every problem is reported at once', function () {
  assert.throws(function () { loadConfig({ PORT: 'x', WRITE_ON_ORIGIN: 'nope' }); }, function (err) {
    assert.match(err.message, /PORT/);
    assert.match(err.message, /WRITE_ON_ORIGIN/);
    return true;
  });
});

test('in production the AI keys\' own key must be set; it is checked and never a drafts key', function () {
  var base = { NODE_ENV: 'production', WRITE_ON_ORIGIN: 'https://keepwriti.ng', WRITE_ON_DATA_DIR: '/var/lib/write_on', WRITE_ON_DRAFT_KEYS: draftKey('d1') };
  assert.throws(function () { loadConfig(base); }, /WRITE_ON_AI_KEYS must be set in production/);
  var short = Buffer.alloc(8).toString('base64');
  assert.throws(function () { loadConfig(Object.assign({}, base, { WRITE_ON_AI_KEYS: 'a1:' + short })); }, function (err) {
    assert.match(err.message, /WRITE_ON_AI_KEYS key "a1" must be 32 bytes/);
    assert.equal(err.message.indexOf(short), -1, 'the key is never repeated');
    return true;
  });
  var shared = 'a1:' + base.WRITE_ON_DRAFT_KEYS.split(':')[1];
  assert.throws(function () { loadConfig(Object.assign({}, base, { WRITE_ON_AI_KEYS: shared })); }, function (err) {
    assert.match(err.message, /WRITE_ON_AI_KEYS key "a1" is also a drafts key: give AI keys a key of their own/);
    assert.equal(err.message.indexOf(shared.split(':')[1]), -1);
    return true;
  });
  assert.equal(loadConfig(Object.assign({}, base, { WRITE_ON_AI_KEYS: draftKey('a1') })).aiKeys.current, 'a1');
});

// Writers' subdomains (issue #175, SD1; docs/adr/0029).
test('writers\' subdomains are off until a pages domain is set', function () {
  var config = loadConfig({});
  assert.equal(config.pages, null);
  assert.equal(config.providerPort, null);
});

test('a pages domain turns them on, per-host by default, with Traefik\'s usual names', function () {
  var config = loadConfig({ WRITE_ON_ORIGIN: 'https://keepwriti.ng', WRITE_ON_PAGES_DOMAIN: 'KeepWriti.ng', WRITE_ON_PROVIDER_PORT: '8081' });
  assert.deepEqual(config.pages, { domain: 'keepwriti.ng', mode: 'per-host', entrypoint: 'websecure', resolver: 'letsencrypt', service: 'write_on@docker' });
  assert.equal(config.providerPort, 8081);
});

test('the mode, entrypoint, resolver and service are read from their variables', function () {
  var config = loadConfig({
    WRITE_ON_ORIGIN: 'https://app.keepwriti.ng', WRITE_ON_PAGES_DOMAIN: 'keepwriti.ng', WRITE_ON_PAGES_MODE: 'wildcard',
    WRITE_ON_PAGES_ENTRYPOINT: 'https', WRITE_ON_PAGES_RESOLVER: 'cloudflare', WRITE_ON_PAGES_SERVICE: 'write-on@file'
  });
  assert.deepEqual(config.pages, { domain: 'keepwriti.ng', mode: 'wildcard', entrypoint: 'https', resolver: 'cloudflare', service: 'write-on@file' });
  assert.equal(config.providerPort, null, 'no provider port: Traefik is told the hosts some other way');
});

test('the pages domain must be a bare host that is the origin\'s host or a parent of it', function () {
  ['https://keepwriti.ng', 'keepwriti.ng:443', 'keepwriti.ng/x', '*.keepwriti.ng', 'keep_writi.ng', 'example.com', 'writi.ng.evil', 'ng', ' keepwriti.ng', '.keepwriti.ng'].forEach(function (domain) {
    assert.throws(function () { loadConfig({ WRITE_ON_ORIGIN: 'https://keepwriti.ng', WRITE_ON_PAGES_DOMAIN: domain }); }, /WRITE_ON_PAGES_DOMAIN/, domain);
  });
  assert.throws(function () { loadConfig({ WRITE_ON_ORIGIN: 'https://notkeepwriti.ng', WRITE_ON_PAGES_DOMAIN: 'keepwriti.ng' }); }, /WRITE_ON_PAGES_DOMAIN/);
  assert.equal(loadConfig({ WRITE_ON_PAGES_DOMAIN: 'localhost' }).pages.domain, 'localhost', 'locally, jane.localhost');
});

test('the mode is per-host or wildcard; the names are Traefik names; the provider port is its own', function () {
  var on = { WRITE_ON_ORIGIN: 'https://keepwriti.ng', WRITE_ON_PAGES_DOMAIN: 'keepwriti.ng' };
  assert.throws(function () { loadConfig(Object.assign({ WRITE_ON_PAGES_MODE: 'dns' }, on)); }, /WRITE_ON_PAGES_MODE/);
  assert.throws(function () { loadConfig(Object.assign({ WRITE_ON_PAGES_RESOLVER: 'a`)' }, on)); }, /WRITE_ON_PAGES_RESOLVER/);
  assert.throws(function () { loadConfig(Object.assign({ WRITE_ON_PAGES_ENTRYPOINT: '' }, on)); }, /WRITE_ON_PAGES_ENTRYPOINT/);
  assert.throws(function () { loadConfig(Object.assign({ WRITE_ON_PAGES_SERVICE: 'a b' }, on)); }, /WRITE_ON_PAGES_SERVICE/);
  assert.throws(function () { loadConfig(Object.assign({ WRITE_ON_PROVIDER_PORT: '8080' }, on)); }, /WRITE_ON_PROVIDER_PORT/);
  assert.throws(function () { loadConfig(Object.assign({ WRITE_ON_PROVIDER_PORT: 'x' }, on)); }, /WRITE_ON_PROVIDER_PORT/);
  assert.throws(function () { loadConfig({ WRITE_ON_PROVIDER_PORT: '8081' }); }, /WRITE_ON_PROVIDER_PORT.*WRITE_ON_PAGES_DOMAIN/);
  assert.equal(loadConfig(Object.assign({ PORT: '0', WRITE_ON_PROVIDER_PORT: '0' }, on)).providerPort, 0, 'tests: any free port');
});
