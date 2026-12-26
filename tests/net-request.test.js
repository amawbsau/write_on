'use strict';

// The requests main sends for the page (docs/adr/0083): against a real server on this computer, with
// the look-up of names stood in for.
var test = require('node:test');
var assert = require('node:assert/strict');
var http = require('node:http');
var https = require('node:https');
var dns = require('node:dns');
var N = require('../electron/net-request.js');

/** A look-up that answers with these addresses, and counts how often it is asked. */
function lookupTo(addresses) {
  var edge = { http: http, https: https, asked: 0 };
  edge.lookup = function (_host, options, callback) {
    edge.asked += 1;
    assert.equal(options.all, true);
    callback(null, addresses.map(function (a) { return { address: a, family: a.indexOf(':') === -1 ? 4 : 6 }; }));
  };
  return edge;
}

async function withServer(handler, run) {
  var seen = [];
  var server = http.createServer(function (req, res) {
    var body = [];
    req.on('data', function (c) { body.push(c); });
    req.on('end', function () {
      seen.push({ method: req.method, url: req.url, headers: req.headers, body: Buffer.concat(body) });
      handler(req, res);
    });
  });
  await new Promise(function (resolve) { server.listen(0, '127.0.0.1', resolve); });
  try {
    await run('http://localhost:' + server.address().port, seen);
  } finally {
    server.closeAllConnections();
    server.close();
  }
}

test('a request is sent as asked and its reply comes back as text, with its headers', async function () {
  await withServer(function (_req, res) {
    res.writeHead(201, { 'X-RestLi-Id': 'urn:1', 'Set-Cookie': ['a=1', 'b=2'] });
    res.end('Grüße');
  }, async function (base, seen) {
    var edge = lookupTo(['127.0.0.1']);
    var res = await N.send(edge, base + '/api/chat?x=1', { method: 'POST', headers: { 'Content-Type': 'application/json', Accept: 'application/json' }, body: '{"é":1}' });
    assert.deepEqual([res.ok, res.status, res.text], [true, 201, 'Grüße']);
    assert.equal(res.headers['x-restli-id'], 'urn:1');
    assert.equal(res.headers['set-cookie'], 'a=1,b=2');
    assert.equal(seen[0].method + ' ' + seen[0].url, 'POST /api/chat?x=1');
    assert.equal(seen[0].body.toString('utf8'), '{"é":1}');
    assert.equal(seen[0].headers['content-type'], 'application/json');
    assert.equal(seen[0].headers['content-length'], '8');
    assert.equal(seen[0].headers.accept, 'application/json', 'the page\'s header, once');
    assert.equal(edge.asked, 1, 'looked up once: what was checked is what was connected to');

    await N.send(edge, base + '/', { method: 'PUT', body: Buffer.from([0, 255]) });
    assert.deepEqual(Array.from(seen[1].body), [0, 255], 'bytes go as they are');
    await N.send(edge, base + '/');
    assert.equal(seen[2].method, 'GET');
  });
});

test('a redirect is handed back, not followed', async function () {
  await withServer(function (req, res) {
    res.writeHead(req.url === '/' ? 302 : 200, { Location: '/elsewhere' });
    res.end();
  }, async function (base, seen) {
    var res = await N.send(lookupTo(['127.0.0.1']), base + '/', { method: 'POST', body: 'x' });
    assert.deepEqual([res.ok, res.status, res.headers.location], [false, 302, '/elsewhere']);
    assert.equal(seen.length, 1);
  });
});

test('a name is connected to only when every address it has is allowed', async function () {
  await withServer(function (_req, res) { res.end('reached'); }, async function (base, seen) {
    await assert.rejects(N.send(lookupTo(['169.254.169.254']), 'https://ghost.example/'), /Could not reach ghost\.example: Link-local/);
    await assert.rejects(N.send(lookupTo(['203.0.113.7', 'fe80::1%eth0']), 'https://ghost.example/'), /Link-local/);
    await assert.rejects(N.send(lookupTo(['192.168.1.5']), base + '/'), /Only https is allowed/, 'http stays on this computer whatever localhost is looked up to');
    assert.equal(seen.length, 0);
  });
});

test('the guarded look-up answers in both of Node\'s forms, and passes on a look-up that failed', function () {
  function ask(options, edge) {
    var said;
    N.guardedLookup(edge.lookup, false)('ghost.example', options, function () { said = Array.from(arguments); });
    return said;
  }
  assert.deepEqual(ask({}, lookupTo(['192.168.1.5', '10.0.0.1'])), [null, '192.168.1.5', 4], 'a Ghost on the writer\'s own network');
  assert.deepEqual(ask({ all: true }, lookupTo(['::1'])), [null, [{ address: '::1', family: 6 }]]);
  var failed = { lookup: function (_h, _o, cb) { cb(new Error('ENOTFOUND')); } };
  assert.equal(ask({}, failed)[0].message, 'ENOTFOUND');
});

test('no server, a reply cut short, or no answer in time is an error that names the host', async function () {
  var port;
  await withServer(function (req, res) {
    if (req.url === '/cut') {
      res.writeHead(200, { 'Content-Length': '100' });
      res.write('part');
      setTimeout(function () { res.destroy(); }, 20);
    }
  }, async function (base) {
    port = new URL(base).port;
    await assert.rejects(N.send(lookupTo(['127.0.0.1']), base + '/cut'), /Could not reach localhost:\d+: aborted/);
    await assert.rejects(N.send(Object.assign(lookupTo(['127.0.0.1']), { idleMs: 50 }), base + '/slow'), /no answer in time/);
  });
  // Both of localhost's addresses refused: Node's error then has a code and no words.
  await assert.rejects(N.send({ http: http, https: https, lookup: dns.lookup }, 'http://localhost:' + port + '/'), /Could not reach localhost:\d+: .*ECONNREFUSED/);
  await assert.rejects(N.send({ http: { request: function (_u, _o, _r) { var e = new (require('node:events'))(); e.setTimeout = function () {}; e.end = function () { e.emit('error', {}); }; return e; } }, lookup: dns.lookup }, 'http://localhost/'), /no connection/);
});
