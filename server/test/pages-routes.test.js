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
      await call(s, 'DELETE', '/api/pages/page?draftId=d-1')
    ];
    answers.forEach(function (res) {
      assert.equal(res.status, 401);
      assert.deepEqual(res.json, { error: 'not_signed_in' });
    });
  } finally { await s.running.close(); }
});

test('a writer claims an @name once; it is lower case, unique, and reserved names are refused', async function () {
  var s = await h.server();
  try {
    var people = await h.twoPeople(s);
    assert.deepEqual((await call(s, 'GET', '/api/pages', undefined, { cookie: people.bo })).json, { handle: null, pages: [] });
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
    var again = await call(s, 'PUT', '/api/pages/handle', { handle: 'another' }, { cookie: people.bo });
    assert.equal(again.status, 409);
    assert.deepEqual(again.json, { error: 'handle_set' }, 'changing it is PP2');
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

test('another draft with the same title gets its own address', async function () {
  var s = await h.server();
  try {
    var people = await writer(s);
    await call(s, 'POST', '/api/pages', PAGE, { cookie: people.bo });
    var second = await call(s, 'POST', '/api/pages', Object.assign({}, PAGE, { draftId: 'd-2' }), { cookie: people.bo });
    var third = await call(s, 'POST', '/api/pages', Object.assign({}, PAGE, { draftId: 'd-3' }), { cookie: people.bo });
    assert.equal(second.json.page.path, '/@bo/on-walking-2');
    assert.equal(third.json.page.path, '/@bo/on-walking-3');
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
    assert.equal(read.body, 'Gone');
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

test('a page that isn\'t one, or isn\'t published, is 404; the index /@name waits for PP3', async function () {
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
      {}, Object.assign({}, PAGE, { draftId: '' }), Object.assign({}, PAGE, { draftId: 'a/b' }), Object.assign({}, PAGE, { slug: 'Not A Slug' }),
      Object.assign({}, PAGE, { slug: '' }), Object.assign({}, PAGE, { title: 7 }), Object.assign({}, PAGE, { title: 'x'.repeat(301) }),
      Object.assign({}, PAGE, { html: null }), Object.assign({}, PAGE, { extra: true })
    ];
    for (var i = 0; i < bad.length; i += 1) {
      var res = await call(s, 'POST', '/api/pages', bad[i], { cookie: people.bo });
      assert.equal(res.status, 400, JSON.stringify(bad[i]).slice(0, 80));
      assert.deepEqual(res.json, { error: 'bad_page' });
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
