'use strict';

// The running server's compressed files, and what is never compressed: anything under /api,
// where a writer's words and tokens are, and compressing them can leak them (BREACH).
var test = require('node:test');
var assert = require('node:assert/strict');
var fs = require('node:fs');
var http = require('node:http');
var path = require('node:path');
var zlib = require('node:zlib');
var kit = require('./helpers/server.js');

var PAGE = '<!doctype html><title>drafti.ng</title><script>start()</script>' + '<p>words upon words</p>'.repeat(3000);
var BOTH = { 'Accept-Encoding': 'br, gzip' };

/** A request with its body as it came over the wire: node:http decodes nothing. */
function wire(s, route, headers, method) {
  return new Promise(function (resolve, reject) {
    var req = http.request(s.running.url + route, { method: method || 'GET', headers: headers || {} }, function (res) {
      var chunks = [];
      res.on('data', function (c) { chunks.push(c); });
      res.on('end', function () { resolve({ status: res.statusCode, headers: res.headers, body: Buffer.concat(chunks) }); });
    });
    req.on('error', reject);
    req.end();
  });
}

test('the page and the drawing bundle are sent compressed, under the same type and policy', async function () {
  var s = await kit.server({ page: PAGE });
  try {
    await s.running.compressed;
    var plain = await wire(s, '/');
    var br = await wire(s, '/', BOTH);
    assert.equal(br.headers['content-encoding'], 'br');
    assert.ok(zlib.brotliDecompressSync(br.body).equals(plain.body));
    assert.equal(String(plain.body), PAGE);
    ['content-type', 'cache-control', 'content-security-policy', 'x-content-type-options', 'vary'].forEach(function (name) {
      assert.equal(br.headers[name], plain.headers[name], name);
    });
    var head = await wire(s, '/', BOTH, 'HEAD');
    assert.deepEqual([head.headers['content-length'], head.body.length], [String(br.body.length), 0]);

    var bundle = fs.readFileSync(path.resolve(__dirname, '..', '..', 'drawing', 'write-on-drawing.js'));
    var drawing = await wire(s, '/drawing/write-on-drawing.js', { 'Accept-Encoding': 'gzip' });
    assert.equal(drawing.headers['content-encoding'], 'gzip');
    assert.ok(zlib.gunzipSync(drawing.body).equals(bundle));

    var line = s.lines.map(JSON.parse).filter(function (l) { return l.msg === 'compressed'; })[0];
    assert.deepEqual([line.page, line.br, line.gzip], [plain.body.length, br.body.length, (await wire(s, '/', { 'Accept-Encoding': 'gzip' })).body.length]);
  } finally {
    await s.running.close();
  }
});

test('nothing under /api is compressed, whatever is asked for', async function () {
  var s = await kit.server({ page: PAGE });
  try {
    await s.running.compressed;
    var cookie = (await kit.twoPeople(s)).ada;
    var words = 'a writer\'s words, said again and again. '.repeat(500);
    var saved = await kit.call(s, 'POST', '/api/drafts', { title: 'Private', text: words, meta: {} }, { cookie: cookie });
    assert.equal(saved.status, 201, JSON.stringify(saved.json));
    var headers = Object.assign({ Cookie: cookie }, BOTH);
    var routes = ['/api/health', '/api/health/backup', '/api/session', '/api/drafts', '/api/drafts/draft?id=' + saved.json.draft.id, '/api/account/export', '/api/missing'];
    for (var route of routes) {
      var res = await wire(s, route, headers);
      assert.equal(res.headers['content-encoding'], undefined, route);
    }
    assert.match(String((await wire(s, '/api/drafts/draft?id=' + saved.json.draft.id, headers)).body), /said again and again/);
  } finally {
    await s.running.close();
  }
});

test('only the static files\' module compresses', function () {
  var root = path.resolve(__dirname, '..');
  var found = ['.', 'lib'].flatMap(function (dir) {
    return fs.readdirSync(path.join(root, dir)).filter(function (name) { return name.endsWith('.js'); }).map(function (name) { return path.posix.join(dir, name); });
  }).filter(function (name) {
    return /\b(create)?(BrotliCompress|Gzip|Deflate|DeflateRaw|brotliCompress|gzip|deflate|deflateRaw|zstdCompress)(Sync)?\s*\(/.test(fs.readFileSync(path.join(root, name), 'utf8'));
  });
  assert.deepEqual(found, ['lib/static-files.js']);
});

test('the server listens before its files are compressed, and can be stopped while it compresses', async function () {
  var big = '<p>' + require('node:crypto').randomBytes(3000000).toString('base64') + '</p>';
  var s = await kit.server({ page: big });
  var early = await wire(s, '/', { 'Accept-Encoding': 'br' });
  assert.equal(early.headers['content-encoding'], undefined, 'Brotli is not made yet, and the page is served');
  await s.running.close();
  assert.equal(await s.running.compressed, false);
  assert.ok(!s.lines.some(function (l) { return JSON.parse(l).msg === 'compressed'; }));
});
