'use strict';

// Every response carries the same security headers (docs/adr/0006, "What the page fetches").
var test = require('node:test');
var assert = require('node:assert/strict');
var crypto = require('node:crypto');
var fs = require('node:fs');
var path = require('node:path');
var headers = require('../lib/headers.js');
var securityHeaders = headers.securityHeaders;

function directives(csp) {
  var out = {};
  csp.split(';').forEach(function (part) {
    var words = part.trim().split(/\s+/);
    out[words[0]] = words.slice(1);
  });
  return out;
}

test('the page may talk only to its own origin', function () {
  var csp = directives(securityHeaders('https://keepwriti.ng')['Content-Security-Policy']);
  assert.deepEqual(csp['default-src'], ["'self'"]);
  assert.deepEqual(csp['connect-src'], ["'self'"]);
  assert.deepEqual(csp['object-src'], ["'none'"]);
  assert.deepEqual(csp['base-uri'], ["'none'"]);
  assert.deepEqual(csp['frame-ancestors'], ["'none'"]);
  assert.deepEqual(csp['form-action'], ["'self'"]);
});

test('styles, data: fonts and pasted images still work', function () {
  var csp = directives(securityHeaders('https://keepwriti.ng')['Content-Security-Policy']);
  assert.deepEqual(csp['script-src'], ["'self'", "'unsafe-inline'"]);
  assert.deepEqual(csp['style-src'], ["'self'", "'unsafe-inline'"]);
  assert.deepEqual(csp['font-src'], ["'self'", 'data:']);
  assert.deepEqual(csp['img-src'], ["'self'", 'data:', 'blob:']);
});

test('no sniffing, no referrer, no framing, its own browsing context', function () {
  var h = securityHeaders('https://keepwriti.ng');
  assert.equal(h['X-Content-Type-Options'], 'nosniff');
  assert.equal(h['Referrer-Policy'], 'no-referrer');
  assert.equal(h['X-Frame-Options'], 'DENY');
  assert.equal(h['Cross-Origin-Opener-Policy'], 'same-origin');
  assert.equal(h['Cross-Origin-Resource-Policy'], 'same-origin');
  assert.equal(h['Permissions-Policy'], 'camera=(), microphone=(), geolocation=(), payment=(), usb=()');
});

test('HTTPS is held for two years once served over it, never on plain http', function () {
  assert.equal(securityHeaders('https://keepwriti.ng')['Strict-Transport-Security'], 'max-age=63072000; includeSubDomains');
  assert.equal('Strict-Transport-Security' in securityHeaders('http://localhost:8080'), false);
});

function hashOf(text) { return "'sha256-" + crypto.createHash('sha256').update(text, 'utf8').digest('base64') + "'"; }

test('the app\'s page runs only the scripts it came with, and one from its own origin; the rest of its policy is every response\'s', function () {
  var own = directives(headers.pagePolicy(Buffer.from('<head><script>one("é $&");</script></head><script type="module">\r\ntwo()\r</script>')));
  assert.deepEqual(own['script-src'], ["'self'", hashOf('one("é $&");'), hashOf('\ntwo()\n')], 'each as a browser reads it, its lines ended by one \\n');
  var every = directives(securityHeaders('https://keepwriti.ng')['Content-Security-Policy']);
  assert.deepEqual(Object.assign(own, { 'script-src': null }), Object.assign(every, { 'script-src': null }));
  assert.deepEqual(directives(headers.pagePolicy(Buffer.from('<p>page</p>')))['script-src'], ["'self'"], 'a page with none runs none');
});

test('the built page has one script, and its hash is the policy\'s', function () {
  var page = fs.readFileSync(path.resolve(__dirname, '..', '..', 'write_on.html'), 'utf8');
  var script = page.slice(page.indexOf('<script>') + 8, page.lastIndexOf('</script>'));
  assert.deepEqual(directives(headers.pagePolicy(Buffer.from(page)))['script-src'], ["'self'", hashOf(script)]);
});
