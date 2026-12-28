'use strict';

// Writers' subdomains over HTTP (issue #175, SD1; docs/adr/0029), against a running server with
// WRITE_ON_PAGES_DOMAIN=localhost, so @bo's pages are at bo.localhost. Requests carry the Host a
// reader's browser would send. The "security:" tests: a subdomain serves only its writer's pages,
// images and feed (never the app, the API or sign-in), no Host header makes the server redirect
// anywhere but the configured pages domain, and Traefik's provider is on its own port only.
var test = require('node:test');
var assert = require('node:assert/strict');
var http = require('node:http');
var h = require('./helpers/server.js');

var call = h.call;
var ON = { WRITE_ON_PAGES_DOMAIN: 'localhost', WRITE_ON_PROVIDER_PORT: '0' };
var PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64');
var PAGE = { draftId: 'd-1', title: 'On walking', slug: 'on-walking', html: '<p>Steps <img src="wo-img://i" alt="a cat"></p>', images: { i: 'data:image/png;base64,' + PNG.toString('base64') } };

/** A request as a reader's browser makes it: to the server, with the Host given, no Origin, a cookie only if given. */
function visit(url, path, host, opts) {
  var o = opts || {};
  var headers = Object.assign({ Host: host }, o.cookie ? { Cookie: o.cookie } : {});
  return new Promise(function (resolve, reject) {
    var req = http.request(url + path, { method: o.method || 'GET', headers: headers }, function (res) {
      var chunks = [];
      res.on('data', function (c) { chunks.push(c); });
      res.on('end', function () { resolve({ status: res.statusCode, headers: res.headers, body: Buffer.concat(chunks).toString('utf8') }); });
    });
    req.on('error', reject);
    req.end();
  });
}

/** A running server with @bo's page published (an image in it) and the index on; @ada's page too. */
async function published(env) {
  var s = await h.server({ env: env });
  var people = await h.twoPeople(s);
  await call(s, 'PUT', '/api/pages/handle', { handle: 'bo' }, { cookie: people.bo });
  await call(s, 'PUT', '/api/pages/handle', { handle: 'ada' }, { cookie: people.ada });
  var page = (await call(s, 'POST', '/api/pages', PAGE, { cookie: people.bo })).json.page;
  await call(s, 'POST', '/api/pages', Object.assign({}, PAGE, { images: undefined, html: '<p>Ada</p>' }), { cookie: people.ada });
  await call(s, 'PUT', '/api/pages/index', { on: true }, { cookie: people.bo });
  return { s: s, people: people, page: page, url: s.running.url };
}

function imageOf(body) {
  return /\/@\/images\/[0-9a-f]{64}\.png/.exec(body)[0];
}

test('off, nothing changes: the pages are under /@name on the one host, whatever the Host', async function () {
  var w = await published({});
  try {
    assert.equal(w.s.running.providerUrl, null, 'no provider without a pages domain');
    var page = await visit(w.url, '/@bo/on-walking', 'bo.localhost:8080');
    assert.equal(page.status, 200);
    assert.match(page.body, /<link rel="canonical" href="http:\/\/localhost:8080\/@bo\/on-walking" \/>/, 'its address is the main host\'s, whatever the Host (HE-03)');
    assert.equal((await visit(w.url, '/', 'bo.localhost:8080')).body, '<p>page</p>', 'the app, as before');
    assert.equal(w.page.address, undefined);
    assert.equal((await call(w.s, 'GET', '/api/pages', undefined, { cookie: w.people.bo })).json.site, undefined);
  } finally { await w.s.running.close(); }
});

test('a writer\'s subdomain serves their page, index, feed and images, under the pages\' own policies', async function () {
  var w = await published(ON);
  try {
    var host = 'bo.localhost:8080';
    var page = await visit(w.url, '/on-walking', host);
    assert.equal(page.status, 200);
    assert.match(page.body, /Steps/);
    assert.match(page.body, /<link rel="canonical" href="http:\/\/bo\.localhost:8080\/on-walking" \/>/);
    assert.match(page.body, /<a href="\/">@bo<\/a>/);
    assert.match(page.body, /<meta property="og:url" content="http:\/\/bo\.localhost:8080\/on-walking" \/>/, 'HE-03: a link preview\'s address is the subdomain\'s');
    assert.match(page.body, /<meta property="og:image" content="http:\/\/bo\.localhost:8080\/@\/images\/[0-9a-f]{64}\.png" \/>/, 'and its image is asked of the subdomain, which serves it');
    assert.match(page.body, /<link rel="alternate" type="application\/rss\+xml" title="@bo" href="\/feed\.xml" \/>/);
    assert.match(page.headers['content-security-policy'], /sandbox/);
    assert.doesNotMatch(page.headers['content-security-policy'], /script-src/);
    assert.equal(page.headers['set-cookie'], undefined);
    var index = await visit(w.url, '/', host);
    assert.equal(index.status, 200);
    assert.match(index.body, /href="\/on-walking"/);
    assert.match(index.body, /<link rel="canonical" href="http:\/\/bo\.localhost:8080\/" \/>/);
    var feed = await visit(w.url, '/feed.xml', host);
    assert.equal(feed.status, 200);
    assert.match(feed.body, /<link>http:\/\/bo\.localhost:8080\/on-walking<\/link>/);
    assert.match((await visit(w.url, '/sitemap.xml', host)).body, /<loc>http:\/\/bo\.localhost:8080\/on-walking<\/loc>/);
    var img = await visit(w.url, imageOf(page.body), host);
    assert.equal(img.status, 200);
    assert.equal(img.headers['content-type'], 'image/png');
    assert.equal((await visit(w.url, '/on-walking', host, { method: 'HEAD' })).status, 200);
  } finally { await w.s.running.close(); }
});

test('the app shows the subdomain addresses: the list, the page and the index', async function () {
  var w = await published(ON);
  try {
    assert.equal(w.page.address, 'http://bo.localhost:8080/on-walking');
    var list = (await call(w.s, 'GET', '/api/pages', undefined, { cookie: w.people.bo })).json;
    assert.equal(list.site, 'http://bo.localhost:8080');
    assert.equal(list.pages[0].address, 'http://bo.localhost:8080/on-walking');
    assert.equal(list.pages[0].path, '/@bo/on-walking', 'the path stays');
    var changed = await call(w.s, 'PUT', '/api/pages/page?draftId=d-1', { slug: 'walking', hideFromSearch: false }, { cookie: w.people.bo });
    assert.equal(changed.json.page.address, 'http://bo.localhost:8080/walking');
    var gone = await call(w.s, 'DELETE', '/api/pages/page?draftId=d-1', undefined, { cookie: w.people.bo });
    assert.equal(gone.json.page.address, 'http://bo.localhost:8080/walking');
    var renamed = await call(w.s, 'PUT', '/api/pages/handle', { handle: 'bo-new' }, { cookie: w.people.bo });
    assert.deepEqual(renamed.json, { handle: 'bo-new', site: 'http://bo-new.localhost:8080' });
  } finally { await w.s.running.close(); }
});

test('the main host sends /@name/… on to the subdomain, in one step, for a reader\'s browser to keep asking', async function () {
  var w = await published(ON);
  try {
    var page = await visit(w.url, '/@bo/on-walking', 'localhost:8080');
    assert.equal(page.status, 301);
    assert.equal(page.headers.location, 'http://bo.localhost:8080/on-walking');
    assert.equal(page.headers['cache-control'], 'no-cache');
    assert.equal((await visit(w.url, '/@bo', 'localhost:8080')).headers.location, 'http://bo.localhost:8080/');
    assert.equal((await visit(w.url, '/@bo/feed.xml', 'localhost:8080')).headers.location, 'http://bo.localhost:8080/feed.xml');
    await call(w.s, 'PUT', '/api/pages/page?draftId=d-1', { slug: 'walking', hideFromSearch: false }, { cookie: w.people.bo });
    await call(w.s, 'PUT', '/api/pages/handle', { handle: 'bo-new' }, { cookie: w.people.bo });
    assert.equal((await visit(w.url, '/@bo/on-walking', 'localhost:8080')).headers.location, 'http://bo-new.localhost:8080/walking', 'old name and old slug: one step');
    assert.equal((await visit(w.url, '/@nobody/x', 'localhost:8080')).status, 404);
    assert.equal((await visit(w.url, '/@nobody', 'localhost:8080')).status, 404);
    var img = imageOf((await visit(w.url, '/walking', 'bo-new.localhost:8080')).body);
    assert.equal((await visit(w.url, img, 'localhost:8080')).status, 200, 'images stay on the main host for pages already read');
    assert.equal((await visit(w.url, '/', 'localhost:8080')).body, '<p>page</p>', 'the app stays on the main host');
  } finally { await w.s.running.close(); }
});

test('an old name sends on to the current subdomain, same path; an old slug on its own subdomain; a gone page is 410', async function () {
  var w = await published(ON);
  try {
    await call(w.s, 'PUT', '/api/pages/page?draftId=d-1', { slug: 'walking', hideFromSearch: false }, { cookie: w.people.bo });
    assert.equal((await visit(w.url, '/on-walking', 'bo.localhost:8080')).headers.location, 'http://bo.localhost:8080/walking');
    await call(w.s, 'PUT', '/api/pages/handle', { handle: 'bo-new' }, { cookie: w.people.bo });
    var old = await visit(w.url, '/walking', 'bo.localhost:8080');
    assert.equal(old.status, 301);
    assert.equal(old.headers.location, 'http://bo-new.localhost:8080/walking');
    assert.equal(old.headers['cache-control'], 'no-cache');
    assert.equal((await visit(w.url, '/', 'bo.localhost:8080')).headers.location, 'http://bo-new.localhost:8080/');
    await call(w.s, 'DELETE', '/api/pages/page?draftId=d-1', undefined, { cookie: w.people.bo });
    var gone = await visit(w.url, '/walking', 'bo-new.localhost:8080');
    assert.equal(gone.status, 410);
    assert.match(gone.body, /<p>This page has been taken down by its writer\.<\/p>\n<p><a href="\/">More from @bo-new<\/a><\/p>/, 'HO-14: the way on is the root of their subdomain');
    var none = await visit(w.url, '/nothing-here', 'bo-new.localhost:8080');
    assert.equal(none.status, 404);
    assert.match(none.body, /<p>There’s no page at this address\.<\/p>\n<p><a href="\/">More from @bo-new<\/a><\/p>/);
    assert.match(none.headers['content-security-policy'], /; sandbox$/);
    assert.match((await visit(w.url, '/api/health', 'bo-new.localhost:8080')).body, /There’s no page at this address/, 'anything else there is no page either');
    await call(w.s, 'PUT', '/api/pages/index', { on: false }, { cookie: w.people.bo });
    var off = await visit(w.url, '/nothing-here', 'bo-new.localhost:8080');
    assert.doesNotMatch(off.body, /<a /);
    assert.equal((await visit(w.url, '/', 'bo-new.localhost:8080')).body, off.body, 'the index off: its address has no page');
    var feed = await visit(w.url, '/feed.xml', 'bo-new.localhost:8080');
    assert.deepEqual([feed.status, feed.body], [404, 'Not found'], 'a feed is a file');
    assert.match((await visit(w.url, '/', 'nobody.localhost:8080')).body, /There’s no page at this address/, 'a subdomain no one has');
  } finally { await w.s.running.close(); }
});

test('security: a subdomain serves nothing of the app, the API or sign-in, signed in or not', async function () {
  var w = await published(ON);
  try {
    var paths = ['/api/health', '/api/pages', '/api/auth/session', '/api/drafts', '/@bo/on-walking', '/@bo', '/index.html', '/@/', '/on-walking/x', '/On-Walking', '/..%2fapi'];
    for (var i = 0; i < paths.length; i += 1) {
      var res = await visit(w.url, paths[i], 'bo.localhost:8080', { cookie: w.people.bo });
      assert.equal(res.status, 404, paths[i]);
      assert.equal(res.headers['set-cookie'], undefined, paths[i]);
    }
    var methods = ['POST', 'PUT', 'DELETE', 'OPTIONS'];
    for (var j = 0; j < methods.length; j += 1) {
      assert.equal((await visit(w.url, '/api/pages', 'bo.localhost:8080', { method: methods[j], cookie: w.people.bo })).status, 404, methods[j]);
    }
  } finally { await w.s.running.close(); }
});

test('security: a subdomain serves only its own writer\'s images', async function () {
  var w = await published(ON);
  try {
    var img = imageOf((await visit(w.url, '/on-walking', 'bo.localhost:8080')).body);
    assert.equal((await visit(w.url, img, 'bo.localhost:8080')).status, 200);
    assert.equal((await visit(w.url, img, 'ada.localhost:8080')).status, 404);
  } finally { await w.s.running.close(); }
});

test('security: an unknown, reserved or unused name, or a deeper host, has nothing', async function () {
  var w = await published(ON);
  try {
    var hosts = ['nobody.localhost:8080', 'www.localhost:8080', 'api.localhost:8080', 'x.bo.localhost:8080'];
    for (var i = 0; i < hosts.length; i += 1) {
      assert.equal((await visit(w.url, '/', hosts[i])).status, 404, hosts[i]);
      assert.equal((await visit(w.url, '/api/health', hosts[i])).status, 404, hosts[i]);
    }
  } finally { await w.s.running.close(); }
});

test('security: no Host header makes a redirect to a host outside the pages domain', async function () {
  var w = await published(ON);
  try {
    var hosts = ['evil.com', 'bo.evil.com', 'bo.localhost.evil.com', 'localhost.evil.com:8080', 'bo.localhost:8080@evil.com', 'BO.LOCALHOST.:8080'];
    for (var i = 0; i < hosts.length; i += 1) {
      var res = await visit(w.url, '/@bo/on-walking', hosts[i]);
      if (res.status === 301) assert.equal(res.headers.location, 'http://bo.localhost:8080/on-walking', hosts[i]);
      assert.doesNotMatch(JSON.stringify(res.headers), /evil/, hosts[i]);
    }
    await call(w.s, 'PUT', '/api/pages/handle', { handle: 'bo-new' }, { cookie: w.people.bo });
    var old = await visit(w.url, '/on-walking', 'BO.LOCALHOST.:8080');
    assert.equal(old.headers.location, 'http://bo-new.localhost:8080/on-walking');
  } finally { await w.s.running.close(); }
});

test('Traefik\'s provider: its own port, the names in use as routers; nothing of it on the public port', async function () {
  var w = await published(ON);
  try {
    var provider = w.s.running.providerUrl;
    assert.ok(provider);
    assert.notEqual(new URL(provider).port, new URL(w.url).port);
    var res = await visit(provider, '/traefik', 'write_on:8081');
    assert.equal(res.status, 200);
    assert.equal(res.headers['content-type'], 'application/json; charset=utf-8');
    assert.equal(res.headers['cache-control'], 'no-store');
    assert.deepEqual(Object.keys(JSON.parse(res.body).http.routers), ['write-on-page-ada', 'write-on-page-bo']);
    await call(w.s, 'PUT', '/api/pages/handle', { handle: 'bo-new' }, { cookie: w.people.bo });
    var after = JSON.parse((await visit(provider, '/traefik', 'write_on:8081')).body).http.routers;
    assert.deepEqual(Object.keys(after), ['write-on-page-ada', 'write-on-page-bo', 'write-on-page-bo-new'], 'the old name keeps its certificate for its redirects');
    assert.equal(after['write-on-page-bo-new'].rule, 'Host(`bo-new.localhost`)');
    assert.equal((await visit(provider, '/', 'write_on:8081')).status, 404, 'the provider serves nothing else');
    assert.equal((await visit(provider, '/@bo-new', 'write_on:8081')).status, 404);
    assert.equal((await visit(provider, '/traefik', 'write_on:8081', { method: 'POST' })).status, 405);
    assert.equal((await visit(w.url, '/traefik', 'localhost:8080')).status, 404, 'not on the public port');
    assert.equal((await visit(w.url, '/traefik', 'bo-new.localhost:8080')).status, 404);
  } finally { await w.s.running.close(); }
});

test('the provider in wildcard mode: one router and the wildcard certificate', async function () {
  var s = await h.server({ env: Object.assign({ WRITE_ON_PAGES_MODE: 'wildcard', WRITE_ON_PAGES_RESOLVER: 'dns' }, ON) });
  try {
    var routers = JSON.parse((await visit(s.running.providerUrl, '/traefik', 'write_on:8081')).body).http.routers;
    assert.deepEqual(routers['write-on-pages'].tls, { certResolver: 'dns', domains: [{ main: '*.localhost' }] });
  } finally { await s.running.close(); }
});

test('K3 (fq-42): before an @name is claimed the app is told how a writer\'s subdomain is written; claimed, or off, it is not', async function () {
  var s = await h.server({ env: ON });
  var off = await h.server({});
  try {
    var bo = (await h.twoPeople(s)).bo;
    var before = (await call(s, 'GET', '/api/pages', undefined, { cookie: bo })).json;
    assert.equal(before.site, null);
    assert.deepEqual(before.siteFor, { before: 'http://', after: '.localhost:8080' });
    var claimed = (await call(s, 'PUT', '/api/pages/handle', { handle: 'bo' }, { cookie: bo })).json;
    assert.equal(claimed.site, before.siteFor.before + 'bo' + before.siteFor.after, 'the address shown is the one the claim gives');
    assert.equal('siteFor' in (await call(s, 'GET', '/api/pages', undefined, { cookie: bo })).json, false);
    var there = (await call(off, 'GET', '/api/pages', undefined, { cookie: (await h.twoPeople(off)).bo })).json;
    assert.equal('siteFor' in there, false);
  } finally {
    await s.running.close();
    await off.running.close();
  }
});

test('K3 (fq-42): the index names its own address for a link preview, on the subdomain or under /@name', async function () {
  var on = await published(ON);
  var off = await published({});
  try {
    assert.match((await visit(on.url, '/', 'bo.localhost')).body, /<meta property="og:url" content="http:\/\/bo\.localhost:8080\/" \/>/);
    assert.match((await visit(off.url, '/@bo', 'localhost')).body, /<meta property="og:url" content="http:\/\/localhost:8080\/@bo" \/>/);
  } finally {
    await on.s.running.close();
    await off.s.running.close();
  }
});
