'use strict';

// Publishing pages over HTTP, against a running server (issue #158, PP1; docs/adr/0023): a writer
// claims an @name, publishes a draft as a public page at /@name/slug, publishes it again at the same
// address, and unpublishes it (410 at once). The "security:" tests: the public page runs no script
// and reads no session, one person never publishes, lists or unpublishes as another, and changes need
// this origin and X-Write-On.
var test = require('node:test');
var assert = require('node:assert/strict');
var http = require('node:http');
var h = require('./helpers/server.js');

var call = h.call;
var PAGE = { draftId: 'd-1', title: 'On walking', slug: 'on-walking', html: '<p>Steps<label for="sn-1" class="margin-toggle sidenote-number"></label><input type="checkbox" id="sn-1" class="margin-toggle"/><span class="sidenote">a note</span></p>' };

/** A GET as a reader would make it: no Origin, no X-Write-On, a cookie only if given. */
function visit(s, path, cookie, method) {
  return new Promise(function (resolve, reject) {
    var req = http.request(s.running.url + path, { method: method || 'GET', headers: cookie ? { Cookie: cookie } : {} }, function (res) {
      var chunks = [];
      res.on('data', function (c) { chunks.push(c); });
      res.on('end', function () { resolve({ status: res.statusCode, headers: res.headers, body: Buffer.concat(chunks).toString('utf8') }); });
    });
    req.on('error', reject);
    req.end();
  });
}

async function writer(s) {
  var people = await h.twoPeople(s);
  await call(s, 'PUT', '/api/pages/handle', { handle: 'bo' }, { cookie: people.bo });
  return people;
}

test('signed out, every pages route answers 401', async function () {
  var s = await h.server();
  try {
    var answers = [
      await call(s, 'GET', '/api/pages'),
      await call(s, 'PUT', '/api/pages/handle', { handle: 'bo' }),
      await call(s, 'POST', '/api/pages', PAGE),
      await call(s, 'DELETE', '/api/pages/page?draftId=d-1'),
      await call(s, 'PUT', '/api/pages/page?draftId=d-1', { slug: 'x', hideFromSearch: false }),
      await call(s, 'PUT', '/api/pages/index', { on: true }),
      await call(s, 'PUT', '/api/pages/typeface', { typeface: 'alegreya-sans' }),
      await call(s, 'PUT', '/api/pages/name', { name: 'Bo' })
    ];
    answers.forEach(function (res) {
      assert.equal(res.status, 401);
      assert.deepEqual(res.json, { error: 'not_signed_in' });
    });
  } finally { await s.running.close(); }
});

test('a writer claims an @name; it is lower case, unique, and reserved names are refused', async function () {
  var s = await h.server();
  try {
    var people = await h.twoPeople(s);
    assert.deepEqual((await call(s, 'GET', '/api/pages', undefined, { cookie: people.bo })).json, { handle: null, name: '', index: false, typeface: 'serif', pages: [], oldSlugs: [] });
    var bad = ['', 'a', '-bo', 'bo-', 'b o', 'bø', 'x'.repeat(31), 42];
    for (var i = 0; i < bad.length; i += 1) {
      var res = await call(s, 'PUT', '/api/pages/handle', { handle: bad[i] }, { cookie: people.bo });
      assert.equal(res.status, 400, String(bad[i]));
      assert.deepEqual(res.json, { error: 'bad_handle' });
    }
    var reserved = await call(s, 'PUT', '/api/pages/handle', { handle: 'admin' }, { cookie: people.bo });
    assert.equal(reserved.status, 400);
    assert.deepEqual(reserved.json, { error: 'reserved_handle' });
    var claimed = await call(s, 'PUT', '/api/pages/handle', { handle: '@Bo-Writes' }, { cookie: people.bo });
    assert.equal(claimed.status, 200);
    assert.deepEqual(claimed.json, { handle: 'bo-writes' });
    assert.equal((await call(s, 'GET', '/api/pages', undefined, { cookie: people.bo })).json.handle, 'bo-writes');
    var taken = await call(s, 'PUT', '/api/pages/handle', { handle: 'BO-WRITES' }, { cookie: people.ada });
    assert.equal(taken.status, 409);
    assert.deepEqual(taken.json, { error: 'handle_taken' });
    assert.equal((await call(s, 'PUT', '/api/pages/handle', { handle: 'bo', extra: 1 }, { cookie: people.ada })).status, 400);
  } finally { await s.running.close(); }
});

test('publishing needs an @name first', async function () {
  var s = await h.server();
  try {
    var people = await h.twoPeople(s);
    var res = await call(s, 'POST', '/api/pages', PAGE, { cookie: people.bo });
    assert.equal(res.status, 409);
    assert.deepEqual(res.json, { error: 'no_handle' });
  } finally { await s.running.close(); }
});

test('a page is published at /@name/slug, read without signing in, and published again at the same address', async function () {
  var s = await h.server();
  try {
    var people = await writer(s);
    var made = await call(s, 'POST', '/api/pages', PAGE, { cookie: people.bo });
    assert.equal(made.status, 201);
    assert.equal(made.json.page.path, '/@bo/on-walking');
    assert.equal(made.json.page.state, 'published');
    assert.equal(made.json.page.draftId, 'd-1');
    assert.equal(made.json.page.title, 'On walking');
    assert.equal(typeof made.json.page.publishedAt, 'number');
    var read = await visit(s, '/@bo/on-walking');
    assert.equal(read.status, 200);
    assert.match(read.headers['content-type'], /^text\/html; charset=utf-8/);
    assert.match(read.body, /<title>On walking<\/title>/);
    assert.match(read.body, /<span class="sidenote">a note<\/span>/);
    var again = await call(s, 'POST', '/api/pages', Object.assign({}, PAGE, { title: 'On walking far', slug: 'on-walking-far', html: '<p>More steps</p>' }), { cookie: people.bo });
    assert.equal(again.status, 200);
    assert.equal(again.json.page.path, '/@bo/on-walking', 'the address is kept');
    assert.equal(again.json.page.publishedAt, made.json.page.publishedAt);
    var reread = await visit(s, '/@bo/on-walking');
    assert.match(reread.body, /More steps/);
    assert.doesNotMatch(reread.body, /a note/);
    assert.equal((await visit(s, '/@bo/on-walking-far')).status, 404);
    var list = await call(s, 'GET', '/api/pages', undefined, { cookie: people.bo });
    assert.deepEqual(list.json.pages.map(function (p) { return [p.draftId, p.path, p.title, p.state]; }), [['d-1', '/@bo/on-walking', 'On walking far', 'published']]);
  } finally { await s.running.close(); }
});

test('HO-13: a first publish goes out at the address it asked for, or not at all: one a page has, or had, is refused', async function () {
  var s = await h.server();
  try {
    var people = await writer(s);
    await call(s, 'POST', '/api/pages', PAGE, { cookie: people.bo });
    var second = await call(s, 'POST', '/api/pages', Object.assign({}, PAGE, { draftId: 'd-2' }), { cookie: people.bo });
    assert.equal(second.status, 409);
    assert.deepEqual(second.json, { error: 'slug_taken' });
    assert.equal((await call(s, 'GET', '/api/pages', undefined, { cookie: people.bo })).json.pages.length, 1, 'nothing was published');
    var chosen = await call(s, 'POST', '/api/pages', Object.assign({}, PAGE, { draftId: 'd-2', slug: 'walking-again' }), { cookie: people.bo });
    assert.equal(chosen.status, 201);
    assert.equal(chosen.json.page.path, '/@bo/walking-again', 'the address the writer chose');
    await call(s, 'PUT', '/api/pages/page?draftId=d-2', { slug: 'strolling', hideFromSearch: false }, { cookie: people.bo });
    var old = await call(s, 'POST', '/api/pages', Object.assign({}, PAGE, { draftId: 'd-3', slug: 'walking-again' }), { cookie: people.bo });
    assert.deepEqual([old.status, old.json], [409, { error: 'slug_taken' }], 'an old address still leads to its page');
    assert.equal((await visit(s, '/@bo/walking-again')).headers.location, '/@bo/strolling');
    var mine = await call(s, 'GET', '/api/pages', undefined, { cookie: people.bo });
    assert.deepEqual(mine.json.oldSlugs, ['walking-again'], 'the writer is told their old addresses, so the page can suggest a free one');
    assert.deepEqual((await call(s, 'GET', '/api/pages', undefined, { cookie: people.ada })).json.oldSlugs, [], 'their own only');
    var theirs = await call(s, 'PUT', '/api/pages/handle', { handle: 'ada' }, { cookie: people.ada });
    assert.equal(theirs.status, 200);
    assert.equal((await call(s, 'POST', '/api/pages', PAGE, { cookie: people.ada })).status, 201, 'another writer\'s addresses are their own');
  } finally { await s.running.close(); }
});

test('unpublishing answers 410 Gone at once; publishing again brings it back at the same address', async function () {
  var s = await h.server();
  try {
    var people = await writer(s);
    await call(s, 'POST', '/api/pages', PAGE, { cookie: people.bo });
    var gone = await call(s, 'DELETE', '/api/pages/page?draftId=d-1', undefined, { cookie: people.bo });
    assert.equal(gone.status, 200);
    assert.equal(gone.json.page.state, 'gone');
    var read = await visit(s, '/@bo/on-walking');
    assert.equal(read.status, 410);
    assert.match(read.body, /This page has been taken down by its writer\./);
    var raw = require('node:fs').readFileSync(s.dbFile).toString('utf8');
    assert.equal(raw.indexOf('a note'), -1, 'its HTML is deleted, not hidden');
    assert.equal((await call(s, 'DELETE', '/api/pages/page?draftId=nope', undefined, { cookie: people.bo })).status, 404);
    var back = await call(s, 'POST', '/api/pages', PAGE, { cookie: people.bo });
    assert.equal(back.status, 200);
    assert.equal(back.json.page.path, '/@bo/on-walking');
    assert.equal((await visit(s, '/@bo/on-walking')).status, 200);
    var head = await visit(s, '/@bo/on-walking', null, 'HEAD');
    assert.equal(head.status, 200);
    assert.equal(head.body, '');
    assert.ok(Number(head.headers['content-length']) > 0);
  } finally { await s.running.close(); }
});

test('security: the public page has no script, its own strict policy, sets no cookie and ignores a session', async function () {
  var s = await h.server();
  try {
    var people = await writer(s);
    var hostile = '<p onclick="steal()">Hi</p><script>fetch("/api/account/export")</script><a href="javascript:steal()">x</a><img src=x onerror=steal()><iframe src="/api/pages"></iframe>';
    await call(s, 'POST', '/api/pages', Object.assign({}, PAGE, { html: hostile, title: '<script>t()</script>' }), { cookie: people.bo });
    var read = await visit(s, '/@bo/on-walking', people.bo);
    assert.equal(read.status, 200);
    assert.doesNotMatch(read.body, /<script|onclick|onerror|javascript:|<iframe|<img/i);
    assert.match(read.body, /<title>&lt;script&gt;t\(\)&lt;\/script&gt;<\/title>/);
    var csp = read.headers['content-security-policy'];
    assert.match(csp, /^default-src 'none'/);
    assert.doesNotMatch(csp, /script-src|connect-src|unsafe/);
    assert.match(csp, /sandbox/);
    assert.equal(read.headers['set-cookie'], undefined);
    assert.equal(read.headers['x-content-type-options'], 'nosniff');
    assert.equal(read.headers['x-frame-options'], 'DENY');
    assert.equal(read.headers['cache-control'], 'no-cache');
    assert.doesNotMatch(read.body, /Writer|Owner/, 'nothing of the account but its @name');
  } finally { await s.running.close(); }
});

test('security: one writer never unpublishes, republishes or lists another\'s pages', async function () {
  var s = await h.server();
  try {
    var people = await writer(s);
    await call(s, 'PUT', '/api/pages/handle', { handle: 'ada' }, { cookie: people.ada });
    await call(s, 'POST', '/api/pages', PAGE, { cookie: people.bo });
    assert.equal((await call(s, 'DELETE', '/api/pages/page?draftId=d-1', undefined, { cookie: people.ada })).status, 404);
    var theirs = await call(s, 'POST', '/api/pages', Object.assign({}, PAGE, { html: '<p>Not Bo</p>' }), { cookie: people.ada });
    assert.equal(theirs.json.page.path, '/@ada/on-walking', 'the same draft id is Ada\'s own page');
    assert.match((await visit(s, '/@bo/on-walking')).body, /Steps/);
    assert.deepEqual((await call(s, 'GET', '/api/pages', undefined, { cookie: people.ada })).json.pages.map(function (p) { return p.path; }), ['/@ada/on-walking']);
  } finally { await s.running.close(); }
});

test('security: changes from another site never reach the pages', async function () {
  var s = await h.server();
  try {
    var people = await writer(s);
    var res = await call(s, 'POST', '/api/pages', PAGE, { cookie: people.bo, crossSite: true });
    assert.equal(res.status, 403);
    assert.equal((await visit(s, '/@bo/on-walking')).status, 404);
  } finally { await s.running.close(); }
});

test('a page that isn\'t one, or isn\'t published, is 404; so is the index /@name while it is off', async function () {
  var s = await h.server();
  try {
    await writer(s);
    var paths = ['/@bo/nothing', '/@nobody/on-walking', '/@bo', '/@bo/', '/@bo/a/b', '/@BO/on-walking', '/@bo/On-Walking', '/@bo/on-walking.html'];
    for (var i = 0; i < paths.length; i += 1) assert.equal((await visit(s, paths[i])).status, 404, paths[i]);
    var post = await visit(s, '/@bo/on-walking', null, 'POST');
    assert.equal(post.status, 405);
    assert.equal(post.headers.allow, 'GET, HEAD');
  } finally { await s.running.close(); }
});

test('a publish is checked: its draft, title, address and size', async function () {
  var s = await h.server();
  try {
    var people = await writer(s);
    var bad = [
      {}, Object.assign({}, PAGE, { draftId: '' }), Object.assign({}, PAGE, { draftId: 'a/b' }), Object.assign({}, PAGE, { title: 7 }), Object.assign({}, PAGE, { title: 'x'.repeat(301) }),
      Object.assign({}, PAGE, { html: null }), Object.assign({}, PAGE, { extra: true })
    ];
    for (var i = 0; i < bad.length; i += 1) {
      var res = await call(s, 'POST', '/api/pages', bad[i], { cookie: people.bo });
      assert.equal(res.status, 400, JSON.stringify(bad[i]).slice(0, 80));
      assert.deepEqual(res.json, { error: 'bad_page' });
    }
    var slugs = ['Not A Slug', '', 'a--b', '-a', 'a-', 'a'.repeat(81), 7, null];
    for (var j = 0; j < slugs.length; j += 1) {
      var refused = await call(s, 'POST', '/api/pages', Object.assign({}, PAGE, { slug: slugs[j] }), { cookie: people.bo });
      assert.deepEqual([refused.status, refused.json], [400, { error: 'bad_slug' }], 'HO-13: an address that isn\'t one is refused by name: ' + slugs[j]);
    }
    var untitled = await call(s, 'POST', '/api/pages', Object.assign({}, PAGE, { title: '   ' }), { cookie: people.bo });
    assert.equal(untitled.json.page.title, 'Untitled');
    var big = await call(s, 'POST', '/api/pages', Object.assign({}, PAGE, { draftId: 'd-big', html: 'x'.repeat(2 * 1024 * 1024) }), { cookie: people.bo });
    assert.equal(big.status, 413);
  } finally { await s.running.close(); }
});

test('publishing is limited per person', async function () {
  var s = await h.server({ limits: { pages: { max: 2, windowMs: 60000 } } });
  try {
    var people = await writer(s);
    assert.equal((await call(s, 'POST', '/api/pages', PAGE, { cookie: people.bo })).status, 201);
    var limited = await call(s, 'POST', '/api/pages', PAGE, { cookie: people.bo });
    assert.equal(limited.status, 429);
    assert.ok(Number(limited.headers['retry-after']) > 0);
  } finally { await s.running.close(); }
});

test('a writer\'s @name and pages are deleted with the account', async function () {
  var s = await h.server();
  try {
    var people = await writer(s);
    await call(s, 'POST', '/api/pages', PAGE, { cookie: people.bo });
    assert.equal((await call(s, 'DELETE', '/api/account', { confirm: 'Writer' }, { cookie: people.bo })).status, 200);
    assert.equal((await visit(s, '/@bo/on-walking')).status, 404);
    var store = require('../lib/db.js').openDatabase(s.dbFile);
    try {
      assert.equal(store.prepare('SELECT COUNT(*) AS n FROM pages').get().n, 0);
      assert.equal(store.prepare('SELECT COUNT(*) AS n FROM handles').get().n, 0);
    } finally { store.close(); }
  } finally { await s.running.close(); }
});

// PP2 (docs/adr/0024): images, changing addresses and the @name, hiding from search engines.
var PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64');
var WITH_IMAGE = Object.assign({}, PAGE, { html: '<p>A cat <img src="wo-img://img-1" alt="A cat"></p>', images: { 'img-1': 'data:image/png;base64,' + PNG.toString('base64') } });

/** A GET of binary: the bytes as they came. */
function fetchBytes(s, path, headers) {
  return new Promise(function (resolve, reject) {
    http.get(s.running.url + path, { headers: headers || {} }, function (res) {
      var chunks = [];
      res.on('data', function (c) { chunks.push(c); });
      res.on('end', function () { resolve({ status: res.statusCode, headers: res.headers, body: Buffer.concat(chunks) }); });
    }).on('error', reject);
  });
}

test('a page\'s images are copied with it and served from the same origin, by their content\'s hash', async function () {
  var s = await h.server();
  try {
    var people = await writer(s);
    assert.equal((await call(s, 'POST', '/api/pages', WITH_IMAGE, { cookie: people.bo })).status, 201);
    var read = await visit(s, '/@bo/on-walking');
    var src = /<img src="([^"]+)" alt="A cat"\/>/.exec(read.body)[1];
    assert.match(src, /^\/@\/images\/[0-9a-f]{64}\.png$/);
    var img = await fetchBytes(s, src, { Cookie: people.bo });
    assert.equal(img.status, 200);
    assert.deepEqual(img.body, PNG);
    assert.equal(img.headers['content-type'], 'image/png');
    assert.equal(img.headers['content-length'], String(PNG.length));
    assert.equal(img.headers['x-content-type-options'], 'nosniff');
    assert.equal(img.headers['content-security-policy'], "default-src 'none'; sandbox");
    assert.equal(img.headers['cross-origin-resource-policy'], 'cross-origin', 'the sandboxed page\'s origin is opaque, so same-origin would block it');
    assert.equal(img.headers['cache-control'], 'no-cache');
    assert.equal(img.headers['set-cookie'], undefined);
    assert.equal(img.headers['x-robots-tag'], undefined);
    var etag = img.headers.etag;
    assert.equal((await fetchBytes(s, src, { 'If-None-Match': etag })).status, 304);
    var head = await visit(s, src, null, 'HEAD');
    assert.equal(head.status, 200);
    assert.equal(head.body, '');
    assert.equal((await fetchBytes(s, src.replace('.png', '.gif'))).status, 404);
    assert.equal((await fetchBytes(s, '/@/images/' + '0'.repeat(64) + '.png')).status, 404);
    await call(s, 'DELETE', '/api/pages/page?draftId=d-1', undefined, { cookie: people.bo });
    assert.equal((await fetchBytes(s, src)).status, 404, 'unpublished, its images are gone at once');
  } finally { await s.running.close(); }
});

// Q6 (docs/adr/0077): a drawing's SVG, served as an image that can run and fetch nothing even opened by itself.
var SVG = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 4 4" width="8" height="8"><rect width="2" height="2" fill="#e03131"/></svg>';
function asSvg(text) {
  return 'data:image/svg+xml;base64,' + Buffer.from(text).toString('base64');
}

test('Q6: a drawing\'s SVG is served as an image under a policy of its own; the link preview keeps the PNG', async function () {
  var s = await h.server();
  try {
    var people = await writer(s);
    var sent = Object.assign({}, WITH_IMAGE, { drawings: { 'img-1': { svg: asSvg(SVG) } } });
    assert.equal((await call(s, 'POST', '/api/pages', sent, { cookie: people.bo })).status, 201);
    var read = await visit(s, '/@bo/on-walking');
    var m = /<picture class="wo-drawing"><source type="image\/svg\+xml" srcset="(\/@\/images\/[0-9a-f]{64}\.svg)"\/><img src="(\/@\/images\/[0-9a-f]{64}\.png)" alt="A cat"\/><\/picture>/.exec(read.body);
    assert.ok(m, read.body);
    assert.match(read.headers['content-security-policy'], /img-src 'self' data:/);
    assert.ok(read.body.includes('<meta property="og:image" content="http://localhost:8080' + m[2] + '" />'), 'where an SVG cannot go, the PNG does');
    var svg = await fetchBytes(s, m[1], { Cookie: people.bo });
    assert.equal(svg.status, 200);
    assert.equal(svg.body.toString('utf8'), SVG);
    assert.equal(svg.headers['content-type'], 'image/svg+xml');
    assert.equal(svg.headers['x-content-type-options'], 'nosniff');
    assert.equal(svg.headers['content-security-policy'], "default-src 'none'; style-src 'unsafe-inline'; img-src data:; font-src data:; sandbox",
      'opened by itself it runs no script, fetches nothing, and shows only what it holds');
    assert.equal(svg.headers['cross-origin-resource-policy'], 'cross-origin');
    assert.equal(svg.headers['set-cookie'], undefined);
    assert.equal((await fetchBytes(s, m[1], { 'If-None-Match': svg.headers.etag })).status, 304);
    assert.equal((await fetchBytes(s, m[1].replace('.svg', '.png'))).status, 404, 'only as what it is');
    assert.equal((await fetchBytes(s, m[2].replace('.png', '.svg'))).status, 404, 'and a PNG never as an SVG');
    await call(s, 'DELETE', '/api/pages/page?draftId=d-1', undefined, { cookie: people.bo });
    assert.equal((await fetchBytes(s, m[1])).status, 404, 'unpublished, it is gone at once');
  } finally { await s.running.close(); }
});

test('security: Q6: a hostile SVG is not served from anywhere: the page is published with its PNG, and no SVG is kept', async function () {
  var s = await h.server();
  try {
    var people = await writer(s);
    var hostile = ['<svg xmlns="http://www.w3.org/2000/svg" onload="alert(1)"/>', SVG.replace('<rect', '<script>alert(1)</script><rect'),
      SVG.replace('<rect', '<foreignObject><iframe xmlns="http://www.w3.org/1999/xhtml" src="https://example.com"/></foreignObject><rect'),
      SVG.replace('<rect', '<image href="https://example.com/track.png"/><rect'), '<html><script>alert(1)</script></html>',
      SVG.replace('<rect', '<metadata><!-- payload-type:application/vnd.excalidraw+json --><!-- payload-start -->c2NlbmU=<!-- payload-end --></metadata><rect')];
    for (var i = 0; i < hostile.length; i += 1) {
      var res = await call(s, 'POST', '/api/pages', Object.assign({}, WITH_IMAGE, { drawings: { 'img-1': { svg: asSvg(hostile[i]) } } }), { cookie: people.bo });
      assert.equal(res.json.plainDrawings, 1, 'and the writer is told');
      assert.ok(res.status === 201 || res.status === 200, hostile[i]);
      var body = (await visit(s, '/@bo/on-walking')).body;
      assert.doesNotMatch(body, /\.svg|<picture|<source|alert|payload/, hostile[i]);
      assert.match(body, /<img src="\/@\/images\/[0-9a-f]{64}\.png" alt="A cat"\/>/);
    }
    var bad = await call(s, 'POST', '/api/pages', Object.assign({}, WITH_IMAGE, { drawings: { 'img-1': 'data:image/svg+xml;base64,AAAA' } }), { cookie: people.bo });
    assert.equal(bad.status, 400);
    assert.deepEqual(bad.json, { error: 'bad_image' });
    var asImage = await call(s, 'POST', '/api/pages', Object.assign({}, WITH_IMAGE, { images: { 'img-1': asSvg(SVG) } }), { cookie: people.bo });
    assert.deepEqual(asImage.json, { error: 'bad_image' }, 'an SVG sent as an image is still refused');
  } finally { await s.running.close(); }
});

test('security: an image is checked by its bytes and its size, whatever it is called', async function () {
  var s = await h.server();
  try {
    var people = await writer(s);
    var svg = 'data:image/png;base64,' + Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" onload="x()"/>').toString('base64');
    var res = await call(s, 'POST', '/api/pages', Object.assign({}, WITH_IMAGE, { images: { 'img-1': svg } }), { cookie: people.bo });
    assert.equal(res.status, 400);
    assert.deepEqual(res.json, { error: 'bad_image' });
    var huge = Buffer.concat([PNG, Buffer.alloc(5 * 1024 * 1024)]);
    var big = await call(s, 'POST', '/api/pages', Object.assign({}, WITH_IMAGE, { images: { 'img-1': 'data:image/png;base64,' + huge.toString('base64') } }), { cookie: people.bo });
    assert.equal(big.status, 413);
    assert.deepEqual(big.json, { error: 'image_too_large' });
    assert.equal((await visit(s, '/@bo/on-walking')).status, 404, 'nothing was published');
  } finally { await s.running.close(); }
});

test('changing a page\'s address: the old one answers 301 to the new', async function () {
  var s = await h.server();
  try {
    var people = await writer(s);
    await call(s, 'POST', '/api/pages', PAGE, { cookie: people.bo });
    await call(s, 'POST', '/api/pages', Object.assign({}, PAGE, { draftId: 'd-2', slug: 'other' }), { cookie: people.bo });
    var moved = await call(s, 'PUT', '/api/pages/page?draftId=d-1', { slug: 'walking', hideFromSearch: false }, { cookie: people.bo });
    assert.equal(moved.status, 200);
    assert.equal(moved.json.page.path, '/@bo/walking');
    var old = await visit(s, '/@bo/on-walking');
    assert.equal(old.status, 301);
    assert.equal(old.headers.location, '/@bo/walking');
    assert.equal(old.headers['cache-control'], 'no-cache', 'not kept for ever: the writer may take the address back');
    assert.equal((await visit(s, '/@bo/walking')).status, 200);
    var taken = await call(s, 'PUT', '/api/pages/page?draftId=d-1', { slug: 'other', hideFromSearch: false }, { cookie: people.bo });
    assert.equal(taken.status, 409);
    assert.deepEqual(taken.json, { error: 'slug_taken' });
    var bad = await call(s, 'PUT', '/api/pages/page?draftId=d-1', { slug: 'No Good', hideFromSearch: false }, { cookie: people.bo });
    assert.deepEqual(bad.json, { error: 'bad_slug' });
    assert.equal((await call(s, 'PUT', '/api/pages/page?draftId=d-1', { slug: 'x', hideFromSearch: false }, { cookie: people.ada })).status, 404, 'only one\'s own');
  } finally { await s.running.close(); }
});

test('changing the @name: every old address answers 301, and no one else can take the old name', async function () {
  var s = await h.server();
  try {
    var people = await writer(s);
    await call(s, 'POST', '/api/pages', PAGE, { cookie: people.bo });
    var renamed = await call(s, 'PUT', '/api/pages/handle', { handle: 'bo-walks' }, { cookie: people.bo });
    assert.deepEqual(renamed.json, { handle: 'bo-walks' });
    assert.equal((await call(s, 'GET', '/api/pages', undefined, { cookie: people.bo })).json.pages[0].path, '/@bo-walks/on-walking');
    var old = await visit(s, '/@bo/on-walking');
    assert.equal(old.status, 301);
    assert.equal(old.headers.location, '/@bo-walks/on-walking');
    var taken = await call(s, 'PUT', '/api/pages/handle', { handle: 'bo' }, { cookie: people.ada });
    assert.equal(taken.status, 409);
    assert.deepEqual(taken.json, { error: 'handle_taken' });
  } finally { await s.running.close(); }
});

test('hidden from search engines: the page and its images say noindex; listed by default', async function () {
  var s = await h.server();
  try {
    var people = await writer(s);
    var made = await call(s, 'POST', '/api/pages', WITH_IMAGE, { cookie: people.bo });
    assert.equal(made.json.page.hideFromSearch, false);
    var open = await visit(s, '/@bo/on-walking');
    assert.equal(open.headers['x-robots-tag'], undefined);
    assert.doesNotMatch(open.body, /noindex/);
    var src = /<img src="([^"]+)"/.exec(open.body)[1];
    var hidden = await call(s, 'PUT', '/api/pages/page?draftId=d-1', { slug: 'on-walking', hideFromSearch: true }, { cookie: people.bo });
    assert.equal(hidden.json.page.hideFromSearch, true);
    var read = await visit(s, '/@bo/on-walking');
    assert.equal(read.headers['x-robots-tag'], 'noindex');
    assert.match(read.body, /<meta name="robots" content="noindex" \/>/);
    assert.equal((await fetchBytes(s, src)).headers['x-robots-tag'], 'noindex');
    var first = await call(s, 'POST', '/api/pages', Object.assign({}, PAGE, { draftId: 'd-2', slug: 'quiet', hideFromSearch: true }), { cookie: people.bo });
    assert.equal(first.json.page.hideFromSearch, true, 'chosen at the first publish');
  } finally { await s.running.close(); }
});

// PP3 (docs/adr/0025): the index at /@name, its feed and its sitemap.
function setIndex(s, cookie, on, extra) {
  return call(s, 'PUT', '/api/pages/index', { on: on }, Object.assign({ cookie: cookie }, extra));
}

test('the index is off until the writer turns it on: /@name, its feed and its sitemap answer 404 until then', async function () {
  var s = await h.server();
  try {
    var people = await h.twoPeople(s);
    var early = await setIndex(s, people.bo, true);
    assert.equal(early.status, 409);
    assert.deepEqual(early.json, { error: 'no_handle' });
    await call(s, 'PUT', '/api/pages/handle', { handle: 'bo' }, { cookie: people.bo });
    await call(s, 'POST', '/api/pages', PAGE, { cookie: people.bo });
    for (var path of ['/@bo', '/@bo/feed.xml', '/@bo/sitemap.xml']) assert.equal((await visit(s, path)).status, 404, path);
    assert.equal((await call(s, 'GET', '/api/pages', undefined, { cookie: people.bo })).json.index, false);
    var on = await setIndex(s, people.bo, true);
    assert.equal(on.status, 200);
    assert.deepEqual(on.json, { index: true });
    assert.equal((await call(s, 'GET', '/api/pages', undefined, { cookie: people.bo })).json.index, true);
    assert.equal((await visit(s, '/@bo')).status, 200);
    assert.equal((await visit(s, '/@bo/feed.xml')).status, 200);
    assert.deepEqual((await setIndex(s, people.bo, false)).json, { index: false });
    assert.equal((await visit(s, '/@bo')).status, 404, 'off again at once');
    for (var bad of [{}, { on: 'yes' }, { on: true, more: 1 }]) {
      var res = await call(s, 'PUT', '/api/pages/index', bad, { cookie: people.bo });
      assert.equal(res.status, 400, JSON.stringify(bad));
      assert.deepEqual(res.json, { error: 'bad_index' });
    }
  } finally { await s.running.close(); }
});

test('the index lists the writer\'s published pieces newest first, with title, date and opening line, and links its feed', async function () {
  var s = await h.server();
  try {
    var people = await writer(s);
    await call(s, 'POST', '/api/pages', PAGE, { cookie: people.bo });
    await call(s, 'POST', '/api/pages', { draftId: 'd-2', title: 'Later', slug: 'later', html: '<p>And then.</p>' }, { cookie: people.bo });
    await call(s, 'POST', '/api/pages', { draftId: 'd-3', title: 'Withdrawn', slug: 'withdrawn', html: '<p>No.</p>' }, { cookie: people.bo });
    await call(s, 'DELETE', '/api/pages/page?draftId=d-3', undefined, { cookie: people.bo });
    await setIndex(s, people.bo, true);
    var read = await visit(s, '/@bo');
    assert.equal(read.headers['content-type'], 'text/html; charset=utf-8');
    var later = read.body.indexOf('href="/@bo/later"');
    var first = read.body.indexOf('href="/@bo/on-walking"');
    assert.ok(later !== -1 && first > later, 'newest first');
    assert.match(read.body, /<p>Steps<\/p>/, 'the opening line, its note left out');
    assert.doesNotMatch(read.body, /Withdrawn/);
    assert.match(read.body, /href="\/@bo\/feed\.xml"/);
    assert.equal(read.headers['x-robots-tag'], undefined);
    assert.match((await visit(s, '/@bo/on-walking')).body, /<a href="\/@bo">@bo<\/a>/, 'a page leads to its writer\'s index');
    assert.equal((await visit(s, '/@bo', null, 'HEAD')).body, '');
  } finally { await s.running.close(); }
});

test('security: the index runs no script, reads no session, sets no cookie, and is held by the pages\' strict policy', async function () {
  var s = await h.server();
  try {
    var people = await writer(s);
    await call(s, 'POST', '/api/pages', Object.assign({}, PAGE, { title: '<script>t()</script>', html: '<p onclick="x()">&lt;img src=x onerror=y()&gt;</p>' }), { cookie: people.bo });
    await setIndex(s, people.bo, true);
    var read = await visit(s, '/@bo', people.bo);
    assert.doesNotMatch(read.body, /<script|onclick|<img/i);
    assert.match(read.body, /&lt;script&gt;t\(\)&lt;\/script&gt;/);
    var csp = read.headers['content-security-policy'];
    assert.match(csp, /^default-src 'none'/);
    assert.doesNotMatch(csp, /script-src|connect-src|unsafe/);
    assert.match(csp, /sandbox/);
    var hash = /style-src 'sha256-([^']+)'/.exec(csp)[1];
    var style = /<style>([^]*?)<\/style>/.exec(read.body)[1];
    assert.equal(require('node:crypto').createHash('sha256').update(style).digest('base64'), hash, 'its one stylesheet is the one the policy allows');
    assert.equal(read.headers['set-cookie'], undefined);
    assert.equal(read.headers['cache-control'], 'no-cache');
    assert.doesNotMatch(read.body, /Writer|Owner/, 'nothing of the account but its @name');
  } finally { await s.running.close(); }
});

test('the feed is RSS of the pieces search engines may list; the sitemap too; both escaped XML under a policy of their own', async function () {
  var s = await h.server();
  try {
    var people = await writer(s);
    await call(s, 'POST', '/api/pages', Object.assign({}, PAGE, { title: 'Walks & <talks>' }), { cookie: people.bo });
    await call(s, 'POST', '/api/pages', { draftId: 'd-2', title: 'Quiet', slug: 'quiet', html: '<p>Hush.</p>', hideFromSearch: true }, { cookie: people.bo });
    await setIndex(s, people.bo, true);
    var rss = await visit(s, '/@bo/feed.xml', people.bo);
    assert.equal(rss.status, 200);
    assert.equal(rss.headers['content-type'], 'application/rss+xml; charset=utf-8');
    assert.equal(rss.headers['content-security-policy'], "default-src 'none'; sandbox");
    assert.equal(rss.headers['set-cookie'], undefined);
    assert.match(rss.body, /<title>Walks &amp; &lt;talks&gt;<\/title>\n<link>http:\/\/localhost:8080\/@bo\/on-walking<\/link>/);
    assert.doesNotMatch(rss.body, /Quiet|quiet/);
    var map = await visit(s, '/@bo/sitemap.xml');
    assert.equal(map.headers['content-type'], 'application/xml; charset=utf-8');
    assert.match(map.body, /<loc>http:\/\/localhost:8080\/@bo\/on-walking<\/loc>/);
    assert.doesNotMatch(map.body, /quiet/);
    var index = await visit(s, '/@bo');
    assert.doesNotMatch(index.body, /quiet|Quiet/, 'left off the index too (PP5)');
    assert.equal((await visit(s, '/@bo/quiet')).status, 200, 'and still read by its link');
    var mine = await call(s, 'GET', '/api/pages', undefined, { cookie: people.bo });
    assert.deepEqual(mine.json.pages.map(function (p) { return [p.slug, p.hideFromSearch]; }).sort(), [['on-walking', false], ['quiet', true]], 'and in the writer\'s own list');
  } finally { await s.running.close(); }
});

test('an index whose pages are all hidden from search engines asks them not to list it', async function () {
  var s = await h.server();
  try {
    var people = await writer(s);
    await setIndex(s, people.bo, true);
    var empty = await visit(s, '/@bo');
    assert.equal(empty.headers['x-robots-tag'], 'noindex');
    assert.match(empty.body, /Nothing published yet\./);
    await call(s, 'POST', '/api/pages', Object.assign({}, PAGE, { hideFromSearch: true }), { cookie: people.bo });
    assert.equal((await visit(s, '/@bo')).headers['x-robots-tag'], 'noindex');
    await call(s, 'PUT', '/api/pages/page?draftId=d-1', { slug: 'on-walking', hideFromSearch: false }, { cookie: people.bo });
    assert.equal((await visit(s, '/@bo')).headers['x-robots-tag'], undefined);
  } finally { await s.running.close(); }
});

test('an old @name\'s index, feed and sitemap answer 301 to the new; another writer\'s setting is their own', async function () {
  var s = await h.server();
  try {
    var people = await writer(s);
    await call(s, 'PUT', '/api/pages/handle', { handle: 'ada' }, { cookie: people.ada });
    await setIndex(s, people.bo, true);
    await call(s, 'PUT', '/api/pages/handle', { handle: 'bo-walks' }, { cookie: people.bo });
    var moved = { '/@bo': '/@bo-walks', '/@bo/feed.xml': '/@bo-walks/feed.xml', '/@bo/sitemap.xml': '/@bo-walks/sitemap.xml' };
    for (var from of Object.keys(moved)) {
      var res = await visit(s, from);
      assert.equal(res.status, 301, from);
      assert.equal(res.headers.location, moved[from]);
      assert.equal(res.headers['cache-control'], 'no-cache');
    }
    assert.equal((await visit(s, '/@ada')).status, 404, 'Ada\'s index is off');
    assert.equal((await call(s, 'GET', '/api/pages', undefined, { cookie: people.ada })).json.index, false);
  } finally { await s.running.close(); }
});

test('the index setting is limited per person and needs this origin', async function () {
  var s = await h.server({ limits: { pages: { max: 1, windowMs: 60000 } } });
  try {
    var people = await writer(s);
    assert.equal((await setIndex(s, people.bo, true, { crossSite: true })).status, 403);
    assert.equal((await setIndex(s, people.bo, true)).status, 429, 'the claim took the one change');
  } finally { await s.running.close(); }
});

// PP5 (the owner, 15 December 2026; docs/adr/0028): the typeface of a writer's pages is their setting.
var BUILT = require('node:fs').readFileSync(require('node:path').resolve(__dirname, '..', '..', 'write_on.html'));

function setTypeface(s, cookie, typeface, extra) {
  return call(s, 'PUT', '/api/pages/typeface', { typeface: typeface }, Object.assign({ cookie: cookie }, extra));
}

function hashOf(text) {
  return require('node:crypto').createHash('sha256').update(text).digest('base64');
}

/** The page's one stylesheet, and whether its policy allows it. */
function styleAllowed(res) {
  var style = /<style>([^]*?)<\/style>/.exec(res.body)[1];
  return { style: style, allowed: res.headers['content-security-policy'].indexOf("style-src 'sha256-" + hashOf(style) + "'") !== -1 };
}

test('the typeface: the reader\'s own serif by default; changed to a known face; anything else refused', async function () {
  var s = await h.server();
  try {
    var people = await h.twoPeople(s);
    assert.deepEqual((await setTypeface(s, people.bo, 'alegreya-sans')).json, { error: 'no_handle' }, 'it goes with the @name');
    await call(s, 'PUT', '/api/pages/handle', { handle: 'bo' }, { cookie: people.bo });
    assert.equal((await call(s, 'GET', '/api/pages', undefined, { cookie: people.bo })).json.typeface, 'serif');
    var bad = [['caveat'], ['../fonts'], [''], [null], [7]];
    for (var i = 0; i < bad.length; i += 1) {
      var res = await setTypeface(s, people.bo, bad[i][0]);
      assert.equal(res.status, 400, String(bad[i][0]));
      assert.deepEqual(res.json, { error: 'bad_typeface' });
    }
    assert.equal((await call(s, 'PUT', '/api/pages/typeface', { typeface: 'serif', also: 1 }, { cookie: people.bo })).status, 400, 'nothing else in it');
    var set = await setTypeface(s, people.bo, 'ibm-plex-mono');
    assert.equal(set.status, 200);
    assert.deepEqual(set.json, { typeface: 'ibm-plex-mono' });
    assert.equal((await call(s, 'GET', '/api/pages', undefined, { cookie: people.bo })).json.typeface, 'ibm-plex-mono', 'kept with the account');
  } finally { await s.running.close(); }
});

test('security: a writer\'s typeface is their own: another can\'t read or change it, and it needs this origin and is limited', async function () {
  var s = await h.server({ limits: { pages: { max: 3, windowMs: 60000 } } });
  try {
    var people = await writer(s);
    await call(s, 'PUT', '/api/pages/handle', { handle: 'ada' }, { cookie: people.ada });
    assert.equal((await setTypeface(s, people.ada, 'alegreya-sans')).status, 200);
    assert.equal((await call(s, 'GET', '/api/pages', undefined, { cookie: people.bo })).json.typeface, 'serif', 'Ada\'s choice is hers');
    assert.equal((await setTypeface(s, people.bo, 'alegreya-sans', { crossSite: true })).status, 403);
    assert.equal((await setTypeface(s, people.bo, 'alegreya-sans')).status, 200);
    assert.equal((await setTypeface(s, people.bo, 'serif')).status, 200);
    assert.equal((await setTypeface(s, people.bo, 'serif')).status, 429, 'the claim and two changes took the three');
  } finally { await s.running.close(); }
});

test('every page and the index are set in the writer\'s typeface at once, each under a policy allowing exactly its stylesheet', async function () {
  var s = await h.server();
  try {
    var people = await writer(s);
    await call(s, 'POST', '/api/pages', PAGE, { cookie: people.bo });
    await setIndex(s, people.bo, true);
    var before = await visit(s, '/@bo/on-walking');
    assert.equal(styleAllowed(before).allowed, true);
    assert.doesNotMatch(styleAllowed(before).style, /@font-face/, 'the reader\'s own serif: nothing to fetch');
    await setTypeface(s, people.bo, 'alegreya-sans');
    var paths = ['/@bo/on-walking', '/@bo'];
    for (var p of paths) {
      var res = await visit(s, p);
      var got = styleAllowed(res);
      assert.equal(got.allowed, true, p);
      assert.match(got.style, /src:url\(\/@\/fonts\/alegreya-sans-400\.woff2\)/, p);
      assert.match(res.headers['content-security-policy'], /font-src 'self'/);
      assert.doesNotMatch(res.body, /<script/i);
    }
    await setTypeface(s, people.bo, 'ibm-plex-mono');
    assert.match(styleAllowed(await visit(s, '/@bo/on-walking')).style, /ibm-plex-mono-400\.woff2/, 'no publishing again');
  } finally { await s.running.close(); }
});

test('the faces\' files are served from this origin by their fixed names: woff2, nosniff, cached for good, readable by the sandboxed pages', async function () {
  var s = await h.server({ page: BUILT });
  try {
    var res = await new Promise(function (resolve, reject) {
      require('node:http').get(s.running.url + '/@/fonts/alegreya-sans-400.woff2', function (r) {
        var chunks = [];
        r.on('data', function (c) { chunks.push(c); });
        r.on('end', function () { resolve({ status: r.statusCode, headers: r.headers, body: Buffer.concat(chunks) }); });
      }).on('error', reject);
    });
    assert.equal(res.status, 200);
    assert.equal(res.body.subarray(0, 4).toString('latin1'), 'wOF2');
    assert.equal(res.headers['content-type'], 'font/woff2');
    assert.equal(res.headers['x-content-type-options'], 'nosniff');
    assert.equal(res.headers['cache-control'], 'public, max-age=31536000, immutable');
    assert.equal(res.headers['content-security-policy'], "default-src 'none'; sandbox");
    assert.equal(res.headers['cross-origin-resource-policy'], 'cross-origin');
    assert.equal(res.headers['access-control-allow-origin'], '*', 'a sandboxed page\'s origin is opaque, and fonts are fetched with CORS');
    assert.equal(res.headers['set-cookie'], undefined);
    assert.equal(Number(res.headers['content-length']), res.body.length);
    var head = await visit(s, '/@/fonts/ibm-plex-mono-700.woff2', null, 'HEAD');
    assert.equal(head.status, 200);
    assert.equal(head.body, '');
  } finally { await s.running.close(); }
});

test('security: only the known faces are served; no path from the request reaches a file', async function () {
  var s = await h.server({ page: BUILT });
  try {
    var asked = ['/@/fonts/caveat-400.woff2', '/@/fonts/alegreya-sans-sc-400.woff2', '/@/fonts/..%2Fwrite_on.html', '/@/fonts/%2e%2e/%2e%2e/package.json',
      '/@/fonts/__proto__.woff2', '/@/fonts/alegreya-sans-400.woff', '/@/fonts/', '/@/fonts/a/b.woff2'];
    for (var p of asked) {
      var res = await visit(s, p);
      assert.equal(res.status, 404, p);
      assert.doesNotMatch(res.body, /wOF2|<!DOCTYPE|"name"/, p);
    }
  } finally { await s.running.close(); }
});

test('a server whose page holds no faces answers 404 for their files; its pages fall back through the face\'s stack', async function () {
  var s = await h.server();
  try {
    assert.equal((await visit(s, '/@/fonts/alegreya-sans-400.woff2')).status, 404);
  } finally { await s.running.close(); }
});

// Stream #259, slice H3 (docs/adr/0054): a name on the pages, link-preview metadata, and the frame for a preview.
function setName(s, cookie, name) {
  return call(s, 'PUT', '/api/pages/name', { name: name }, { cookie: cookie });
}

test('HE-02: a writer names their pages: the byline, the index and the feed say it at once; emptied, the @name again', async function () {
  var s = await h.server();
  try {
    var people = await h.twoPeople(s);
    assert.deepEqual((await setName(s, people.bo, 'Bo Marsh')).json, { error: 'no_handle' }, 'it goes with the @name');
    await call(s, 'PUT', '/api/pages/handle', { handle: 'bo' }, { cookie: people.bo });
    await call(s, 'POST', '/api/pages', PAGE, { cookie: people.bo });
    await call(s, 'PUT', '/api/pages/index', { on: true }, { cookie: people.bo });
    var bad = [7, null, ['Bo'], 'x'.repeat(61), 'B\u0000o'];
    for (var i = 0; i < bad.length; i += 1) {
      var res = await setName(s, people.bo, bad[i]);
      assert.equal(res.status, 400, String(bad[i]));
      assert.deepEqual(res.json, { error: 'bad_name' });
    }
    assert.equal((await call(s, 'PUT', '/api/pages/name', { name: 'Bo', also: 1 }, { cookie: people.bo })).status, 400, 'nothing else in it');
    assert.equal((await call(s, 'PUT', '/api/pages/name', {}, { cookie: people.bo })).status, 400);
    var set = await setName(s, people.bo, ' Bo  <Marsh> ');
    assert.equal(set.status, 200);
    assert.deepEqual(set.json, { name: 'Bo <Marsh>' });
    assert.equal((await call(s, 'GET', '/api/pages', undefined, { cookie: people.bo })).json.name, 'Bo <Marsh>', 'kept with the account');
    assert.equal((await call(s, 'GET', '/api/pages', undefined, { cookie: people.ada })).json.name, '', 'another writer\'s is their own');
    var page = (await visit(s, '/@bo/on-walking')).body;
    assert.match(page, /<a href="\/@bo">Bo &lt;Marsh&gt;<\/a> · /);
    assert.match(page, /<meta name="author" content="Bo &lt;Marsh&gt;" \/>/);
    assert.match((await visit(s, '/@bo')).body, /<h1>Bo &lt;Marsh&gt;<\/h1>/);
    assert.match((await visit(s, '/@bo/feed.xml')).body, /<title>Bo &lt;Marsh&gt;<\/title>/);
    assert.deepEqual((await setName(s, people.bo, '')).json, { name: '' });
    assert.match((await visit(s, '/@bo/on-walking')).body, /<a href="\/@bo">@bo<\/a> · /);
  } finally { await s.running.close(); }
});

test('security: a writer\'s name for their pages needs this origin and is limited', async function () {
  var s = await h.server({ limits: { pages: { max: 2, windowMs: 60000 } } });
  try {
    var people = await writer(s);
    assert.equal((await call(s, 'PUT', '/api/pages/name', { name: 'Bo' }, { cookie: people.bo, crossSite: true })).status, 403);
    assert.equal((await setName(s, people.bo, 'Bo')).status, 200);
    assert.equal((await setName(s, people.bo, 'Bo')).status, 429);
  } finally { await s.running.close(); }
});

test('HE-03: a published page carries what a link preview needs, with its own address and its first image', async function () {
  var s = await h.server();
  try {
    var people = await writer(s);
    var png = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';
    await call(s, 'POST', '/api/pages', { draftId: 'd-9', title: 'Seen', slug: 'seen', html: '<h1>Seen</h1><p>A first line.</p><p><img src="wo-img://a" alt=""></p>', images: { a: png } }, { cookie: people.bo });
    var page = (await visit(s, '/@bo/seen')).body;
    assert.match(page, /<meta name="description" content="A first line\." \/>/);
    assert.match(page, /<link rel="canonical" href="http:\/\/localhost:8080\/@bo\/seen" \/>/);
    assert.match(page, /<meta property="og:url" content="http:\/\/localhost:8080\/@bo\/seen" \/>/);
    assert.match(page, /<meta property="og:title" content="Seen" \/>/);
    var image = /<meta property="og:image" content="([^"]+)" \/>/.exec(page);
    assert.match(image[1], /^http:\/\/localhost:8080\/@\/images\/[0-9a-f]{64}\.png$/);
    assert.equal((await visit(s, image[1].slice('http://localhost:8080'.length))).status, 200, 'the image answers at that address');
    assert.doesNotMatch(page, /rel="alternate"/, 'no feed while the index is off');
    await call(s, 'PUT', '/api/pages/index', { on: true }, { cookie: people.bo });
    assert.match((await visit(s, '/@bo/seen')).body, /<link rel="alternate" type="application\/rss\+xml" title="@bo" href="\/@bo\/feed\.xml" \/>/);
    await call(s, 'POST', '/api/pages', PAGE, { cookie: people.bo });
    var plain = (await visit(s, '/@bo/on-walking')).body;
    assert.doesNotMatch(plain, /og:image/);
    assert.match(plain, /<meta name="description" content="Steps" \/>/, 'its note left out, as on the index');
  } finally { await s.running.close(); }
});

// Stream #259, slice Q5 (OQ-14 B; docs/adr/0054 as amended): the preview is made in the app; the server is asked nothing for it.
test('OQ-14: there is no route for a preview: the app makes it from the shell its build carries', async function () {
  var s = await h.server();
  try {
    var people = await writer(s);
    var asked = await call(s, 'GET', '/api/pages/preview?draftId=d-1', undefined, { cookie: people.bo });
    assert.equal(asked.status, 404);
  } finally { await s.running.close(); }
});

// OQ-13 B (docs/adr/0061 as amended): a first publish at one of the writer's own old addresses, when it says so.
test('OQ-13: a first publish that says so takes the writer\'s own old address; readers of the old link get the new page', async function () {
  var s = await h.server();
  try {
    var people = await writer(s);
    await call(s, 'POST', '/api/pages', PAGE, { cookie: people.bo });
    await call(s, 'PUT', '/api/pages/page?draftId=d-1', { slug: 'strolling', hideFromSearch: false }, { cookie: people.bo });
    assert.equal((await visit(s, '/@bo/on-walking')).headers.location, '/@bo/strolling');
    var fresh = Object.assign({}, PAGE, { draftId: 'd-2', title: 'Walking, again', html: '<p>Again</p>' });
    var odd = await call(s, 'POST', '/api/pages', Object.assign({ takeOldSlug: 'yes' }, fresh), { cookie: people.bo });
    assert.deepEqual([odd.status, odd.json], [400, { error: 'bad_page' }]);
    var unsaid = await call(s, 'POST', '/api/pages', Object.assign({ takeOldSlug: false }, fresh), { cookie: people.bo });
    assert.deepEqual([unsaid.status, unsaid.json], [409, { error: 'slug_taken' }]);
    var live = await call(s, 'POST', '/api/pages', Object.assign({ takeOldSlug: true }, fresh, { slug: 'strolling' }), { cookie: people.bo });
    assert.deepEqual([live.status, live.json], [409, { error: 'slug_taken' }], 'security: never an address a page has now');
    var taken = await call(s, 'POST', '/api/pages', Object.assign({ takeOldSlug: true }, fresh), { cookie: people.bo });
    assert.equal(taken.status, 201);
    assert.equal(taken.json.page.path, '/@bo/on-walking');
    var old = await visit(s, '/@bo/on-walking');
    assert.equal(old.status, 200);
    assert.match(old.body, /<p>Again<\/p>/, 'the old link now shows the new page');
    assert.match((await visit(s, '/@bo/strolling')).body, /Steps/, 'the page that moved is where it moved to');
    assert.deepEqual((await call(s, 'GET', '/api/pages', undefined, { cookie: people.bo })).json.oldSlugs, [], 'it is an old address no longer');
  } finally { await s.running.close(); }
});

/** What every answer to a reader with no page to show must be (HO-14): a page of the pages' own kind, that can run nothing. */
function assertSmallPage(res, status, words) {
  assert.equal(res.status, status);
  assert.match(res.headers['content-type'], /^text\/html; charset=utf-8/);
  assert.match(res.body, /^<!DOCTYPE html>\n<html lang="en">/);
  assert.match(res.body, /<meta name="viewport"/);
  assert.match(res.body, words);
  assert.match(res.body, /<meta name="robots" content="noindex" \/>/);
  assert.equal(res.headers['x-robots-tag'], 'noindex');
  assert.equal(res.headers['cache-control'], 'no-cache');
  assert.doesNotMatch(res.body, /<script|javascript:|\son[a-z]+=/i);
  assert.match(res.headers['content-security-policy'], /^default-src 'none'; style-src 'sha256-[^']+'; /);
  assert.match(res.headers['content-security-policy'], /; sandbox$/);
  assert.equal(res.headers['set-cookie'], undefined);
}

test('HO-14: a taken-down page answers 410 with a small page of the pages\' own: titled, in English, no script, no link while the index is off', async function () {
  var s = await h.server();
  try {
    var people = await writer(s);
    await call(s, 'PUT', '/api/pages/name', { name: 'Bo <Marsh>' }, { cookie: people.bo });
    await call(s, 'PUT', '/api/pages/typeface', { typeface: 'alegreya-sans' }, { cookie: people.bo });
    await call(s, 'POST', '/api/pages', PAGE, { cookie: people.bo });
    var shown = await visit(s, '/@bo/on-walking');
    await call(s, 'DELETE', '/api/pages/page?draftId=d-1', undefined, { cookie: people.bo });
    var gone = await visit(s, '/@bo/on-walking', people.bo);
    assertSmallPage(gone, 410, /<h1>Page taken down<\/h1>\n<p>This page has been taken down by its writer\.<\/p>/);
    assert.match(gone.body, /<title>Page taken down<\/title>/);
    assert.doesNotMatch(gone.body, /<a /, 'the index is off: there is nowhere to send a reader');
    assert.doesNotMatch(gone.body, /Marsh|Alegreya/, 'nor is the writer named or their typeface used');
    assert.doesNotMatch(gone.body, /a note|Steps/, 'nothing of the page');
    var head = await visit(s, '/@bo/on-walking', null, 'HEAD');
    assert.equal(head.status, 410);
    assert.equal(head.body, '');
    assert.equal(Number(head.headers['content-length']), Buffer.byteLength(gone.body));

    await call(s, 'PUT', '/api/pages/index', { on: true }, { cookie: people.bo });
    var linked = await visit(s, '/@bo/on-walking');
    assertSmallPage(linked, 410, /This page has been taken down by its writer\./);
    assert.match(linked.body, /<p><a href="\/@bo">More from Bo &lt;Marsh&gt;<\/a><\/p>/, 'the index is on: a way on, the name escaped');
    assert.equal(linked.headers['content-security-policy'], shown.headers['content-security-policy'], 'in the writer\'s typeface, under the pages\' own policy for it');
    assert.match(linked.body, /Alegreya Sans/);
    assert.equal((await visit(s, '/@bo')).status, 200, 'and the link leads somewhere');
  } finally { await s.running.close(); }
});

test('HO-14: an address with no page answers 404 with a small page; it says nothing of a writer whose index is off', async function () {
  var s = await h.server();
  try {
    var people = await writer(s);
    await call(s, 'POST', '/api/pages', PAGE, { cookie: people.bo });
    var none = await visit(s, '/@bo/nothing');
    assertSmallPage(none, 404, /<h1>Page not found<\/h1>\n<p>There’s no page at this address\.<\/p>/);
    assert.match(none.body, /<title>Page not found<\/title>/);
    var nobody = await visit(s, '/@nobody/nothing');
    assert.equal(none.body, nobody.body, 'a writer whose index is off is answered as no writer is');
    assert.deepEqual(none.headers['content-security-policy'], nobody.headers['content-security-policy']);
    var others = ['/@bo', '/@bo/', '/@bo/a/b', '/@BO/on-walking', '/@bo/on-walking.html', '/@nobody'];
    for (var i = 0; i < others.length; i += 1) assert.equal((await visit(s, others[i])).body, nobody.body, others[i]);

    await call(s, 'PUT', '/api/pages/index', { on: true }, { cookie: people.bo });
    var linked = await visit(s, '/@bo/nothing');
    assertSmallPage(linked, 404, /There’s no page at this address\./);
    assert.match(linked.body, /<p><a href="\/@bo">More from @bo<\/a><\/p>/);
    await call(s, 'PUT', '/api/pages/handle', { handle: 'bo-marsh' }, { cookie: people.bo });
    assert.match((await visit(s, '/@bo/nothing')).body, /<a href="\/@bo-marsh">More from @bo-marsh<\/a>/, 'from an old @name, to the index where it is now');
    assert.equal((await visit(s, '/@nobody/nothing')).body, nobody.body);
  } finally { await s.running.close(); }
});

test('HO-14: what is a file stays one: an image, a face, a feed or a sitemap that isn\'t there is plain 404, as is the app\'s own', async function () {
  var s = await h.server();
  try {
    await writer(s);
    var paths = ['/@/images/' + 'a'.repeat(64) + '.png', '/@/fonts/nothing.woff2', '/@/fonts/', '/@/', '/@/x/y', '/@bo/feed.xml', '/@bo/sitemap.xml', '/nothing'];
    for (var i = 0; i < paths.length; i += 1) {
      var res = await visit(s, paths[i]);
      assert.deepEqual([res.status, res.body, res.headers['content-type']], [404, 'Not found', 'text/plain; charset=utf-8'], paths[i]);
    }
  } finally { await s.running.close(); }
});
