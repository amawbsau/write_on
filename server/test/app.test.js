'use strict';

// The request handler: the built page at /, /api/health, and nothing else (docs/adr/0006, W1).
var test = require('node:test');
var assert = require('node:assert/strict');
var http = require('node:http');
var createApp = require('../lib/app.js').createApp;
var pagePolicy = require('../lib/headers.js').pagePolicy;
var securityHeaders = require('../lib/headers.js').securityHeaders;

var PAGE = Buffer.from('<!doctype html><title>drafti.ng</title><script>start()</script>');
var server;
var base;
var logged = [];

function quietLog() {
  return {
    info: function (msg, fields) { logged.push(Object.assign({ level: 'info', msg: msg }, fields)); },
    error: function (msg, fields) { logged.push(Object.assign({ level: 'error', msg: msg }, fields)); }
  };
}

var handler = createApp({
  config: { origin: 'https://keepwriti.ng' },
  page: PAGE,
  version: '0.1.0',
  log: quietLog(),
  clock: function () { return 1000; }
});

test.before(async function () {
  server = http.createServer(handler);
  await new Promise(function (resolve) { server.listen(0, '127.0.0.1', resolve); });
  base = 'http://127.0.0.1:' + server.address().port;
});

test.after(function () { server.close(); });
test.beforeEach(function () { logged.length = 0; });

/** A raw request, so paths like // reach the server unchanged. */
function request(method, path, headers) {
  return new Promise(function (resolve, reject) {
    var req = http.request(base + '/', { method: method, path: path, headers: headers || {} }, function (res) {
      var chunks = [];
      res.on('data', function (c) { chunks.push(c); });
      res.on('end', function () { resolve({ status: res.statusCode, headers: res.headers, body: Buffer.concat(chunks).toString('utf8') }); });
    });
    req.on('error', reject);
    req.end();
  });
}

test('/ serves the built page as HTML, revalidated on each visit', async function () {
  var res = await request('GET', '/');
  assert.equal(res.status, 200);
  assert.equal(res.headers['content-type'], 'text/html; charset=utf-8');
  assert.equal(res.headers['cache-control'], 'no-cache');
  assert.match(res.headers.etag, /^"[A-Za-z0-9+/=]+"$/);
  assert.equal(res.body, PAGE.toString('utf8'));
});

test('an unchanged page is answered with 304 and no body', async function () {
  var first = await request('GET', '/');
  var again = await request('GET', '/', { 'If-None-Match': first.headers.etag });
  assert.equal(again.status, 304);
  assert.equal(again.body, '');
  var other = await request('GET', '/', { 'If-None-Match': '"something-else"' });
  assert.equal(other.status, 200);
});

test('the page\'s own policy goes with it, and with the 304 that keeps a browser\'s copy; nothing else has it', async function () {
  var first = await request('GET', '/');
  var policy = first.headers['content-security-policy'];
  assert.equal(policy, pagePolicy(PAGE));
  var again = await request('GET', '/', { 'If-None-Match': first.headers.etag });
  assert.equal(again.status, 304);
  assert.equal(again.headers['content-security-policy'], policy, 'a browser takes the 304\'s headers for the copy it has');
  assert.equal((await request('HEAD', '/')).headers['content-security-policy'], policy);
  var every = securityHeaders('https://keepwriti.ng')['Content-Security-Policy'];
  assert.notEqual(every, policy);
  for (var path of ['/api/health', '/missing', '/api/missing']) {
    assert.equal((await request('GET', path)).headers['content-security-policy'], every, path);
  }
});

test('HEAD / gives the headers without the page', async function () {
  var res = await request('HEAD', '/');
  assert.equal(res.status, 200);
  assert.equal(res.headers['content-length'], String(PAGE.length));
  assert.equal(res.body, '');
});

test('/api/health answers with the status and version, never cached', async function () {
  var res = await request('GET', '/api/health');
  assert.equal(res.status, 200);
  assert.equal(res.headers['content-type'], 'application/json; charset=utf-8');
  assert.equal(res.headers['cache-control'], 'no-store');
  assert.deepEqual(JSON.parse(res.body), { status: 'ok', version: '0.1.0' });
});

test('HEAD /api/health gives the headers without the body', async function () {
  var res = await request('HEAD', '/api/health');
  assert.equal(res.status, 200);
  assert.equal(res.body, '');
});

test('every response carries the security headers', async function () {
  var paths = ['/', '/api/health', '/missing', '/api/missing'];
  for (var i = 0; i < paths.length; i += 1) {
    var res = await request('GET', paths[i]);
    assert.match(res.headers['content-security-policy'], /connect-src 'self'/, paths[i]);
    assert.equal(res.headers['x-content-type-options'], 'nosniff', paths[i]);
    assert.equal(res.headers['strict-transport-security'], 'max-age=63072000; includeSubDomains', paths[i]);
  }
});

test('an unknown path is 404: JSON under /api/, text elsewhere', async function () {
  var api = await request('GET', '/api/missing');
  assert.equal(api.status, 404);
  assert.deepEqual(JSON.parse(api.body), { error: 'not_found' });
  var page = await request('GET', '/write_on.html');
  assert.equal(page.status, 404);
  assert.equal(page.headers['content-type'], 'text/plain; charset=utf-8');
  assert.equal(page.body, 'Not found');
});

test('a method a route does not take is 405, with the methods it does', async function () {
  var res = await request('POST', '/api/health');
  assert.equal(res.status, 405);
  assert.equal(res.headers.allow, 'GET, HEAD');
  assert.deepEqual(JSON.parse(res.body), { error: 'method_not_allowed' });
  var page = await request('DELETE', '/');
  assert.equal(page.status, 405);
  assert.equal(page.body, 'Method not allowed');
});

test('a path that is not a URL is 400', async function () {
  var res = await request('GET', '//');
  assert.equal(res.status, 400);
  assert.equal(res.body, 'Bad request');
});

test('each request is logged once, by path only: a query string may hold a secret', async function () {
  await request('GET', '/api/health?token=abc');
  assert.equal(logged.length, 1);
  assert.deepEqual(logged[0], { level: 'info', msg: 'request', method: 'GET', path: '/api/health', status: 200, ms: 0 });
  assert.doesNotMatch(JSON.stringify(logged), /abc/);
});

test('a request that fails inside the server is 500, logged without its details reaching the client', function () {
  var log = [];
  var app = createApp({
    config: { origin: 'http://localhost:8080' },
    page: PAGE,
    version: '0.1.0',
    log: { info: function () {}, error: function (msg, fields) { log.push({ msg: msg, fields: fields }); } }
  });
  var req = { method: 'GET', url: '/' };
  Object.defineProperty(req, 'headers', { get: function () { throw new Error('broken request'); } });
  var res = fakeResponse();
  app(req, res);
  assert.equal(res.statusCode, 500);
  assert.equal(res.body, 'Server error');
  assert.equal(log[0].msg, 'request failed');
  assert.equal(log[0].fields.error.message, 'broken request');
  assert.equal(log[0].fields.path, '/');
});

test('a failure after the response has started ends the connection instead', function () {
  var app = createApp({
    config: { origin: 'http://localhost:8080' },
    page: PAGE,
    version: '0.1.0',
    log: { info: function () {}, error: function () {} }
  });
  var res = fakeResponse();
  res.end = function () { res.headersSent = true; throw new Error('socket gone'); };
  app({ method: 'GET', url: '/api/health', headers: {} }, res);
  assert.equal(res.destroyed, true);
});

function fakeResponse() {
  var res = {
    statusCode: 200,
    headersSent: false,
    destroyed: false,
    headers: {},
    body: '',
    setHeader: function (k, v) { res.headers[k.toLowerCase()] = v; },
    writeHead: function (status, headers) {
      res.statusCode = status;
      Object.keys(headers || {}).forEach(function (k) { res.headers[k.toLowerCase()] = headers[k]; });
    },
    end: function (body) { res.body = body ? String(body) : ''; res.headersSent = true; },
    destroy: function () { res.destroyed = true; }
  };
  return res;
}

// Routes with their own methods, the CSRF check and async handlers (W2).
function appWith(routes, log) {
  return createApp({
    config: { origin: 'https://keepwriti.ng' },
    page: PAGE,
    version: '0.1.0',
    log: log || { info: function () {}, error: function () {} },
    routes: routes
  });
}

var FROM_APP = { origin: 'https://keepwriti.ng', 'x-write-on': '1' };

test('a route that takes only POST says so on any other method', function () {
  var app = appWith({ '/api/thing': { POST: function () { return { json: {} }; } } });
  var res = fakeResponse();
  app({ method: 'GET', url: '/api/thing', headers: {} }, res);
  assert.equal(res.statusCode, 405);
  assert.equal(res.headers.allow, 'POST');
});

test('security: a POST from another origin, or without X-Write-On, never reaches its handler', function () {
  var reached = 0;
  var app = appWith({ '/api/thing': { POST: function () { reached += 1; return { json: { ok: true } }; } }, '/form': { POST: function () { reached += 1; } } });
  [{}, { origin: 'https://keepwriti.ng' }, { 'x-write-on': '1' }, { origin: 'https://evil.example', 'x-write-on': '1' }].forEach(function (headers) {
    var res = fakeResponse();
    app({ method: 'POST', url: '/api/thing', headers: headers }, res);
    assert.equal(res.statusCode, 403);
    assert.deepEqual(JSON.parse(res.body), { error: 'cross_site' });
  });
  var page = fakeResponse();
  app({ method: 'POST', url: '/form', headers: {} }, page);
  assert.equal(page.body, 'Forbidden');
  assert.equal(reached, 0);
  var ok = fakeResponse();
  app({ method: 'POST', url: '/api/thing', headers: FROM_APP }, ok);
  assert.equal(ok.statusCode, 200);
  assert.equal(ok.headers['cache-control'], 'no-store');
  assert.equal(reached, 1);
});

test('an async route\'s result is sent as JSON, with its status and cookie', async function () {
  var app = appWith({ '/api/thing': { POST: async function () { return { status: 201, json: { made: 1 }, cookie: 'c=1' }; } } });
  var res = fakeResponse();
  await app({ method: 'POST', url: '/api/thing', headers: FROM_APP }, res);
  assert.equal(res.statusCode, 201);
  assert.equal(res.headers['set-cookie'], 'c=1');
  assert.deepEqual(JSON.parse(res.body), { made: 1 });
});

test('an async route that fails is 500 JSON under /api/, its details only in the log', async function () {
  var log = [];
  var app = appWith({ '/api/thing': { POST: async function () { throw new Error('database locked'); } } }, { info: function () {}, error: function (msg, fields) { log.push(fields); } });
  var res = fakeResponse();
  await app({ method: 'POST', url: '/api/thing', headers: FROM_APP }, res);
  assert.equal(res.statusCode, 500);
  assert.deepEqual(JSON.parse(res.body), { error: 'server_error' });
  assert.equal(log[0].error.message, 'database locked');
});

test('an error with a wait says when to come back; one with no text of its own shows its code', function () {
  var HttpError = require('../lib/http.js').HttpError;
  var app = appWith({ '/slow': { GET: function () { throw new HttpError(429, 'too_many_requests', 7); } } });
  var res = fakeResponse();
  app({ method: 'GET', url: '/slow', headers: {} }, res);
  assert.equal(res.statusCode, 429);
  assert.equal(res.headers['retry-after'], '7');
  assert.equal(res.body, 'too_many_requests');
});

test('a prefix route answers paths under it that no route has; an exact route still wins', function () {
  var app = createApp({
    config: { origin: 'https://keepwriti.ng' }, page: PAGE, version: '0.1.0', log: { info: function () {}, error: function () {} },
    routes: { '/@exact': { GET: function () { return { json: { exact: true } }; } } },
    prefixes: { '/@': { GET: function (req) { return { json: { prefixed: req.url } }; } } }
  });
  var under = fakeResponse();
  app({ method: 'GET', url: '/@ada/page', headers: {} }, under);
  assert.deepEqual(JSON.parse(under.body), { prefixed: '/@ada/page' });
  var exact = fakeResponse();
  app({ method: 'GET', url: '/@exact', headers: {} }, exact);
  assert.deepEqual(JSON.parse(exact.body), { exact: true });
  var outside = fakeResponse();
  app({ method: 'GET', url: '/ada/page', headers: {} }, outside);
  assert.equal(outside.statusCode, 404);
  var gone = fakeResponse();
  var HttpError = require('../lib/http.js').HttpError;
  createApp({ config: { origin: 'https://keepwriti.ng' }, page: PAGE, version: '0.1.0', log: { info: function () {}, error: function () {} },
    prefixes: { '/@': { GET: function () { throw new HttpError(410, 'gone'); } } } })({ method: 'GET', url: '/@a/b', headers: {} }, gone);
  assert.equal(gone.statusCode, 410);
  assert.equal(gone.body, 'Gone');
});
