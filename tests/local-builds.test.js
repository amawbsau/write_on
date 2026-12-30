'use strict';

// The local server the iPad build is served by (scripts/serve-ipad.js): its own headers, and the worker
// that leaves, for a browser holding one it shouldn't. In a real browser: tests/local-builds.journey.test.js.
var test = require('node:test');
var assert = require('node:assert/strict');
var fs = require('node:fs');
var http = require('node:http');
var os = require('node:os');
var path = require('node:path');
var vm = require('node:vm');

var serveIpad = require('../scripts/serve-ipad.js');

/** A request to a local server with exactly these headers; answers { status, headers, text }. */
function ask(port, where, headers, method, body) {
  return new Promise(function (resolve, reject) {
    var req = http.request({ host: '127.0.0.1', port: port, path: where, method: method || 'GET', headers: headers }, function (res) {
      var chunks = [];
      res.on('data', function (c) { chunks.push(c); });
      res.on('end', function () { resolve({ status: res.statusCode, headers: res.headers, text: Buffer.concat(chunks).toString('utf8') }); });
    });
    req.on('error', reject);
    req.end(body);
  });
}

/** A browser asking again for a service worker's script gets the one that leaves, wherever it asks; under another name, nothing. */
async function assertLeavingWorker(port) {
  var worker = { 'Service-Worker': 'script', 'Sec-Fetch-Dest': 'serviceworker' };
  for (var where of ['/', '/other.js', '/deeper/down.js']) {
    var res = await ask(port, where, Object.assign({ Host: 'localhost:' + port }, worker));
    assert.equal(res.status, 200, where);
    assert.equal(res.text, serveIpad.LEAVING_WORKER, where);
    assert.equal(res.headers['content-type'], 'application/javascript; charset=utf-8', where);
    assert.equal(res.headers['x-content-type-options'], 'nosniff', where);
    assert.equal(res.headers['cache-control'], 'no-store', where);
    assert.equal((await ask(port, where, Object.assign({ Host: 'elsewhere.example:' + port }, worker))).status, 403, where);
  }
}

/** serve-ipad.js on a free port, over a folder with a page in it. */
async function served(run) {
  var dir = fs.mkdtempSync(path.join(os.tmpdir(), 'write-on-local-'));
  fs.writeFileSync(path.join(dir, 'index.html'), '<p>page</p>');
  var server = serveIpad.createIpadServer(dir);
  await new Promise(function (resolve) { server.listen(0, '127.0.0.1', resolve); });
  try {
    await run(server.address().port, dir);
  } finally {
    server.close();
    fs.rmSync(dir, { recursive: true, force: true });
  }
}

test('serve-ipad answers a request for a service worker’s script with one that leaves, and its own sw.js as it is', async function () {
  await served(async function (port, dir) {
    await assertLeavingWorker(port);
    fs.writeFileSync(path.join(dir, 'sw.js'), '// its own');
    assert.equal((await ask(port, '/sw.js', { 'Service-Worker': 'script' })).text, '// its own');
  });
});

test('the worker that leaves takes over, unregisters itself and loads its windows again, and touches nothing stored', async function () {
  var listeners = {};
  var did = [];
  var windows = ['http://localhost:8765/#a', 'http://localhost:8765/write_on.html'].map(function (url) {
    return { url: url, navigate: async function (to) { did.push(to); throw new Error('closed'); } };
  });
  // Nothing else is given: a use of caches or of indexedDB would throw.
  vm.runInNewContext(serveIpad.LEAVING_WORKER, { self: {
    addEventListener: function (type, fn) { listeners[type] = fn; },
    skipWaiting: function () { did.push('takes over'); },
    registration: { unregister: async function () { did.push('unregisters'); return true; } },
    clients: { matchAll: async function (asked) { assert.equal(asked.type, 'window'); return windows; } }
  } });
  assert.deepEqual(Object.keys(listeners).sort(), ['activate', 'install'], 'it answers for no request');
  listeners.install({});
  var done;
  listeners.activate({ waitUntil: function (p) { done = p; } });
  await done;
  // Without its fragment, or the browser would only move within the page it already shows.
  assert.deepEqual(did, ['takes over', 'unregisters', 'http://localhost:8765/', 'http://localhost:8765/write_on.html']);
});

test('serve-ipad sends the page itself with its own security headers', async function () {
  await served(async function (port) {
    var res = await ask(port, '/', {});
    assert.equal(res.status, 200);
    assert.equal(res.headers['x-content-type-options'], 'nosniff');
    assert.equal(res.headers['referrer-policy'], 'no-referrer');
    assert.match(res.headers['content-security-policy'], /script-src 'self' 'unsafe-inline'; worker-src 'self'; .*frame-ancestors 'none'/);
    assert.equal((await ask(port, '/..%2f..%2fpackage.json', {})).status, 403);
  });
});
