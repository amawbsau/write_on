'use strict';

// The server's page routes are cut (docs/CUT.md): a page's old address is the server's ordinary 404, on the app's
// host and on a writer's old subdomain; a database holding pages still starts; the settings that turned
// subdomains on are ignored.
var test = require('node:test');
var assert = require('node:assert/strict');
var http = require('node:http');
var h = require('./helpers/server.js');
var kept = require('./helpers/kept-pages.js');
var db = require('../lib/db.js');

function get(s, route, host, method) {
  return new Promise(function (resolve, reject) {
    var req = http.request(s.running.url + route, { method: method || 'GET', headers: host ? { Host: host } : {} }, function (res) {
      var chunks = [];
      res.on('data', function (c) { chunks.push(c); });
      res.on('end', function () { resolve({ status: res.statusCode, headers: res.headers, body: Buffer.concat(chunks).toString('utf8') }); });
    });
    req.on('error', reject);
    req.end();
  });
}

var OLD = ['/@bo', '/@bo/', '/@bo/cats', '/@bo/dogs', '/@bo-was/cats', '/@bo/feed.xml', '/@bo/sitemap.xml',
  '/@/images/' + kept.HASH + '.png', '/@/fonts/alegreya-sans-regular.woff2', '/traefik'];

async function withPages(work, options) {
  var s = await h.server(options);
  try {
    await h.twoPeople(s);
    var store = db.openDatabase(s.dbFile);
    kept.seed(store, store.prepare("SELECT id FROM users WHERE name = 'Writer'").get().id, 'bo');
    store.close();
    await s.running.close();
    s = await h.server(Object.assign({}, options, { dir: s.dir, keys: s.keys, aiKeys: s.aiKeys }));
    await work(s);
  } finally { await s.running.close(); }
}

test('every old page address is the ordinary 404, headers and all, and the page API is gone', async function () {
  await withPages(async function (s) {
    var ordinary = await get(s, '/no-such-thing');
    for (var route of OLD) {
      var res = await get(s, route);
      assert.deepEqual([res.status, res.body], [404, 'Not found'], route);
      assert.deepEqual([res.headers['content-type'], res.headers['content-security-policy'], res.headers['x-robots-tag'], res.headers.location],
        [ordinary.headers['content-type'], ordinary.headers['content-security-policy'], undefined, undefined], route);
    }
    for (var api of ['/api/pages', '/api/pages/handle', '/api/pages/page', '/api/pages/index', '/api/pages/name', '/api/pages/typeface']) {
      var gone = await get(s, api);
      assert.deepEqual([gone.status, JSON.parse(gone.body)], [404, { error: 'not_found' }], api);
    }
  });
});

test('a writer\'s old subdomain serves nothing: not their pages, and not the app', async function () {
  await withPages(async function (s) {
    for (var host of ['bo.localhost', 'BO.localhost.:443', 'www.localhost', 'a.bo.localhost:8080']) {
      for (var route of ['/', '/cats', '/feed.xml', '/api/health']) {
        assert.equal((await get(s, route, host)).status, 404, host + route);
      }
      assert.equal((await get(s, '/', host, 'HEAD')).status, 404);
      assert.equal((await get(s, '/api/drafts', host, 'POST')).status, 404, 'whatever the method');
    }
    for (var own of ['localhost:8080', 'localhost', '127.0.0.1:8080', 'notlocalhost', '']) {
      assert.equal((await get(s, '/api/health', own)).status, 200, own);
    }
  });
});

test('the settings of writers\' subdomains, left in deploy/.env, are ignored: the server starts and listens once', async function () {
  await withPages(async function (s) {
    assert.equal((await get(s, '/')).status, 200);
    var listening = JSON.parse(s.lines.filter(function (l) { return l.indexOf('"listening"') !== -1; })[0]);
    assert.deepEqual([listening.pages, listening.traefik, s.running.providerUrl], [undefined, undefined, undefined]);
  }, { env: { WRITE_ON_PAGES_DOMAIN: 'not a domain', WRITE_ON_PAGES_MODE: 'dns', WRITE_ON_PAGES_ENTRYPOINT: '', WRITE_ON_PAGES_RESOLVER: 'a`)',
    WRITE_ON_PAGES_SERVICE: 'a b', WRITE_ON_PROVIDER_PORT: 'x', WRITE_ON_PROVIDER_HOST_PORT: 'x' } });
});
