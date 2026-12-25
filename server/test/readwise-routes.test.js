'use strict';

// Readwise over HTTP, against a running server and a stand-in for Readwise (helpers/fake-readwise.js;
// docs/adr/0070). No test reaches readwise.io. The tests named "security:" hold the owner's rules:
// the token is kept only for its signed-in owner, sealed in the database, never sent back in any
// response, never logged, left out of the account export, and gone after Disconnect and with the
// account. Every token here is an obvious dummy made when the test runs.
var test = require('node:test');
var assert = require('node:assert/strict');
var fs = require('node:fs');
var h = require('./helpers/server.js');
var fakeReadwise = require('./helpers/fake-readwise.js').fakeReadwise;

var call = h.call;

/** A server with a stand-in Readwise and a signed-in writer: { s, rw, c (the writer's cookie), people, close }. */
async function connected(opts) {
  var rw = await fakeReadwise();
  var s = await h.server(Object.assign({ readwiseFetch: rw.fetch }, opts));
  var people = await h.twoPeople(s);
  return { s: s, rw: rw, c: people.bo, people: people, close: async function () { await s.running.close(); await rw.close(); } };
}

function get(t, route, cookie) {
  return call(t.s, 'GET', route, undefined, { cookie: cookie || t.c });
}

function connect(t, token, cookie) {
  return call(t.s, 'PUT', '/api/readwise', { token: token === undefined ? t.rw.token : token }, { cookie: cookie || t.c });
}

/** Every byte of the live database files. */
function databaseBytes(s) {
  return Buffer.concat(['', '-wal', '-shm'].map(function (suffix) {
    var file = s.dbFile + suffix;
    return fs.existsSync(file) ? fs.readFileSync(file) : Buffer.alloc(0);
  }));
}

function tokensKept(s) {
  var store = require('../lib/db.js').openDatabase(s.dbFile);
  try { return store.prepare('SELECT user_id, scheme, key_id, body FROM readwise_tokens').all(); } finally { store.close(); }
}

test('signed out, every Readwise route answers 401 and Readwise is never asked', async function () {
  var t = await connected();
  try {
    var routes = [['GET', '/api/readwise'], ['PUT', '/api/readwise'], ['DELETE', '/api/readwise'], ['GET', '/api/readwise/sources?q=a'], ['GET', '/api/readwise/highlights?source=101']];
    for (var i = 0; i < routes.length; i += 1) {
      var res = await call(t.s, routes[i][0], routes[i][1], routes[i][0] === 'PUT' ? { token: t.rw.token } : undefined);
      assert.deepEqual([res.status, res.json], [401, { error: 'not_signed_in' }], routes[i].join(' '));
    }
    assert.equal(t.rw.state.asked.length, 0);
  } finally { await t.close(); }
});

test('a writer connects: the token is checked with Readwise, kept, and the answer is connected with the counts', async function () {
  var t = await connected();
  try {
    assert.deepEqual((await get(t, '/api/readwise')).json, { readwise: { connected: false } });
    var res = await connect(t);
    assert.equal(res.status, 200);
    assert.equal(res.headers['cache-control'], 'no-store');
    assert.deepEqual(Object.keys(res.json.readwise).sort(), ['connected', 'connectedAt', 'highlights', 'sources']);
    // Three sources have highlights (the unread book is left out), seven highlights in all (the deleted one is not counted).
    assert.deepEqual([res.json.readwise.connected, res.json.readwise.sources, res.json.readwise.highlights], [true, 3, 7]);
    assert.deepEqual(t.rw.state.asked.map(function (a) { return a.path; }), ['/api/v2/auth/', '/api/v2/books/']);
    assert.ok(t.rw.state.asked.every(function (a) { return a.authorization === 'Token ' + t.rw.token; }), 'Readwise is asked with the Token header');
    var asked = t.rw.state.asked.length;
    assert.deepEqual((await get(t, '/api/readwise')).json, res.json, 'the status is the same afterwards');
    assert.equal(t.rw.state.asked.length, asked, 'and asking for it does not ask Readwise');
  } finally { await t.close(); }
});

test('a token Readwise refuses is said plainly and nothing is kept', async function () {
  var t = await connected();
  try {
    var res = await connect(t, t.rw.newToken());
    assert.deepEqual([res.status, res.json], [400, { error: 'readwise_refused' }]);
    assert.deepEqual((await get(t, '/api/readwise')).json, { readwise: { connected: false } });
    assert.equal(tokensKept(t.s).length, 0);
  } finally { await t.close(); }
});

test('a token that cannot be one, or a body with another field, is 400 bad_token and Readwise is not asked', async function () {
  var t = await connected();
  try {
    var bodies = [{ token: 'short' }, { token: 'has a space in it' }, { token: 12345678 }, {}, { token: t.rw.token, host: 'elsewhere.example' }, { token: 'x'.repeat(201) }];
    for (var i = 0; i < bodies.length; i += 1) {
      var res = await call(t.s, 'PUT', '/api/readwise', bodies[i], { cookie: t.c });
      assert.deepEqual([res.status, res.json], [400, { error: 'bad_token' }], JSON.stringify(bodies[i]));
    }
    assert.equal(t.rw.state.asked.length, 0);
  } finally { await t.close(); }
});

test('the list of sources is read a page at a time, once, and searched on the server by title and author', async function () {
  var t = await connected();
  try {
    t.rw.state.pageSize = 2; // four books: two pages
    await connect(t);
    var lists = function () { return t.rw.state.asked.filter(function (a) { return a.path === '/api/v2/books/'; }); };
    assert.deepEqual(lists().map(function (a) { return a.query; }), ['?page_size=1000&page=1', '?page_size=1000&page=2']);
    var all = await get(t, '/api/readwise/sources');
    assert.equal(all.status, 200);
    assert.deepEqual([all.json.matched, all.json.total], [3, 3]);
    assert.deepEqual(all.json.sources[0], { id: 101, title: 'Wanderlust: A History of Walking', author: 'Rebecca Solnit', category: 'books', highlights: 3, url: '' });
    // A source with no author, and its address.
    assert.deepEqual(all.json.sources[2], { id: 103, title: 'Notes on Walking to Work', author: '', category: 'articles', highlights: 2, url: 'https://towpath.example/walking-to-work' });
    var walking = await get(t, '/api/readwise/sources?q=' + encodeURIComponent('  WALKING '));
    assert.deepEqual(walking.json.sources.map(function (s) { return s.id; }), [101, 102, 103]);
    var gros = await get(t, '/api/readwise/sources?q=' + encodeURIComponent('frederic philosophy'));
    assert.deepEqual(gros.json.sources.map(function (s) { return s.id; }), [102], 'every word, in title or author, accents aside');
    assert.deepEqual((await get(t, '/api/readwise/sources?q=zebra')).json, { sources: [], matched: 0, total: 3 });
    assert.equal(lists().length, 2, 'the searches asked Readwise nothing');
  } finally { await t.close(); }
});

test('one source\'s highlights: each kind of location with its type, the note, the link back; a deleted one left out', async function () {
  var t = await connected();
  try {
    await connect(t);
    var res = await get(t, '/api/readwise/highlights?source=101');
    assert.equal(res.status, 200);
    assert.deepEqual(res.json.source, { id: 101, title: 'Wanderlust: A History of Walking', author: 'Rebecca Solnit', category: 'books', highlights: 3, url: '' });
    assert.deepEqual(res.json.highlights[1], { id: 9002, text: 'Walking keeps the body busy enough that the mind is left free to wander.', note: 'For the opening.', location: 14, locationType: 'page', url: 'https://readwise.io/open/9002' });
    assert.deepEqual(res.json.highlights.map(function (x) { return [x.id, x.locationType]; }), [[9001, 'page'], [9002, 'page'], [9003, 'location']]);
    assert.equal(t.rw.state.asked[t.rw.state.asked.length - 1].query, '?ids=101');
    var others = (await get(t, '/api/readwise/highlights?source=102')).json.highlights.concat((await get(t, '/api/readwise/highlights?source=103')).json.highlights);
    assert.deepEqual(others.map(function (x) { return [x.locationType, x.location]; }), [['order', 3], ['offset', 1840], ['none', null], ['time_offset', 720]]);
    assert.equal(others[3].url, '', 'a link that is not a web address is not passed on');
  } finally { await t.close(); }
});

test('a long source\'s highlights come in pages and are joined', async function () {
  var t = await connected();
  try {
    await connect(t);
    t.rw.state.splitExport = true;
    var res = await get(t, '/api/readwise/highlights?source=101');
    assert.deepEqual(res.json.highlights.map(function (x) { return x.id; }), [9001, 9002, 9003]);
    assert.deepEqual(t.rw.state.asked.slice(-2).map(function (a) { return a.query; }), ['?ids=101', '?ids=101&pageCursor=2']);
  } finally { await t.close(); }
});

test('a source that is not a number is 400, one the writer does not have is 404, and not connected is 409', async function () {
  var t = await connected();
  try {
    assert.deepEqual((await get(t, '/api/readwise/sources')).json, { error: 'not_connected' });
    assert.equal((await get(t, '/api/readwise/highlights?source=101')).status, 409);
    await connect(t);
    var bad = ['', 'abc', '101,102', '-1', '1e3', '../auth', '0'];
    for (var i = 0; i < bad.length; i += 1) {
      var res = await get(t, '/api/readwise/highlights?source=' + encodeURIComponent(bad[i]));
      assert.deepEqual([res.status, res.json], [400, { error: 'bad_source' }], bad[i]);
    }
    assert.deepEqual((await get(t, '/api/readwise/highlights')).json, { error: 'bad_source' });
    assert.deepEqual([(await get(t, '/api/readwise/highlights?source=999')).status], [404]);
  } finally { await t.close(); }
});

test('Readwise\'s 429 is passed on as 503 with its Retry-After, and Readwise is not asked again until then', async function () {
  var t = await connected();
  try {
    await connect(t);
    t.rw.state.busy = 1;
    t.rw.state.retryAfter = 42;
    var first = await get(t, '/api/readwise/highlights?source=101');
    assert.deepEqual([first.status, first.json, first.headers['retry-after']], [503, { error: 'readwise_busy' }, '42']);
    var asked = t.rw.state.asked.length;
    var again = await get(t, '/api/readwise/highlights?source=101');
    assert.deepEqual([again.status, again.json], [503, { error: 'readwise_busy' }]);
    assert.ok(Number(again.headers['retry-after']) > 0 && Number(again.headers['retry-after']) <= 42);
    assert.equal(t.rw.state.asked.length, asked, 'the second try never reached Readwise');
    // Another writer is not held back by this one's wait.
    t.rw.state.tokens.push('DUMMY-NOT-A-TOKEN-for-the-admin');
    assert.equal((await connect(t, 'DUMMY-NOT-A-TOKEN-for-the-admin', t.people.ada)).status, 200);
  } finally { await t.close(); }
});

test('a connection made while Readwise throttles its list is still a connection, its counts not yet known', async function () {
  var t = await connected();
  try {
    var real = t.rw.fetch;
    // The token's check passes; the list answers 429 without saying how long.
    t.rw.state.retryAfter = null;
    var s2 = await h.server({ readwiseFetch: function (url, init) { if (String(url).indexOf('/books/') !== -1) t.rw.state.busy = 1; return real(url, init); } });
    try {
      var c = (await h.twoPeople(s2)).bo;
      var res = await call(s2, 'PUT', '/api/readwise', { token: t.rw.token }, { cookie: c });
      assert.deepEqual([res.status, res.json.readwise.connected, res.json.readwise.sources, res.json.readwise.highlights], [200, true, null, null]);
      var list = await call(s2, 'GET', '/api/readwise/sources', undefined, { cookie: c });
      assert.deepEqual([list.status, list.headers['retry-after']], [503, '60'], 'a 429 that names no wait is given a minute');
    } finally { await s2.running.close(); }
  } finally { await t.close(); }
});

test('Readwise failing or answering nonsense is 502; a kept token it no longer takes is 409 readwise_refused', async function () {
  var t = await connected();
  try {
    await connect(t);
    t.rw.state.broken = 500;
    assert.deepEqual((await get(t, '/api/readwise/highlights?source=101')).json, { error: 'readwise_failed' });
    t.rw.state.broken = 'html';
    var html = await get(t, '/api/readwise/highlights?source=101');
    assert.deepEqual([html.status, html.json], [502, { error: 'readwise_failed' }]);
    t.rw.state.broken = null;
    t.rw.state.tokens = [];
    var refused = await get(t, '/api/readwise/highlights?source=101');
    assert.deepEqual([refused.status, refused.json], [409, { error: 'readwise_refused' }]);
    assert.equal((await get(t, '/api/readwise')).json.readwise.connected, true, 'the token stays until the writer disconnects');
  } finally { await t.close(); }
});

test('with no way to Readwise, connecting is 502 readwise_unreachable and nothing is kept', async function () {
  var s = await h.server();
  try {
    var c = (await h.twoPeople(s)).bo;
    var res = await call(s, 'PUT', '/api/readwise', { token: 'DUMMY-NOT-A-TOKEN-unreachable' }, { cookie: c });
    assert.deepEqual([res.status, res.json], [502, { error: 'readwise_unreachable' }]);
    assert.deepEqual((await call(s, 'GET', '/api/readwise', undefined, { cookie: c })).json, { readwise: { connected: false } });
  } finally { await s.running.close(); }
});

test('Disconnect removes the token and the kept list; the writer can connect again', async function () {
  var t = await connected();
  try {
    await connect(t);
    assert.equal(tokensKept(t.s).length, 1);
    var gone = await call(t.s, 'DELETE', '/api/readwise', undefined, { cookie: t.c });
    assert.deepEqual([gone.status, gone.json], [200, { readwise: { connected: false } }]);
    assert.equal(tokensKept(t.s).length, 0);
    assert.deepEqual((await get(t, '/api/readwise/sources')).json, { error: 'not_connected' }, 'the list is not served from what was kept');
    assert.equal((await call(t.s, 'DELETE', '/api/readwise', undefined, { cookie: t.c })).status, 200, 'disconnecting twice is fine');
    assert.equal((await connect(t)).json.readwise.sources, 3);
    assert.match(t.s.lines.join('\n'), /"msg":"readwise disconnected","userId":"[^"]+"}/);
  } finally { await t.close(); }
});

test('security: one writer never reads with, sees or removes another\'s connection', async function () {
  var t = await connected();
  try {
    await connect(t, undefined, t.people.ada);
    assert.deepEqual((await get(t, '/api/readwise', t.people.bo)).json, { readwise: { connected: false } });
    assert.equal((await get(t, '/api/readwise/sources', t.people.bo)).status, 409);
    assert.equal((await get(t, '/api/readwise/highlights?source=101', t.people.bo)).status, 409);
    await call(t.s, 'DELETE', '/api/readwise', undefined, { cookie: t.people.bo });
    assert.equal((await get(t, '/api/readwise', t.people.ada)).json.readwise.connected, true);
  } finally { await t.close(); }
});

test('security: connecting or disconnecting needs this origin and X-Write-On', async function () {
  var t = await connected();
  try {
    var put = await call(t.s, 'PUT', '/api/readwise', { token: t.rw.token }, { cookie: t.c, crossSite: true });
    assert.equal(put.status, 403);
    assert.equal(t.rw.state.asked.length, 0);
    await connect(t);
    assert.equal((await call(t.s, 'DELETE', '/api/readwise', undefined, { cookie: t.c, crossSite: true })).status, 403);
    assert.equal((await get(t, '/api/readwise')).json.readwise.connected, true);
  } finally { await t.close(); }
});

test('security: connecting is rate-limited per client like stored AI keys, the reads per writer, with Retry-After', async function () {
  var t = await connected({ limits: { readwiseConnect: { max: 2, windowMs: 60000 }, readwise: { max: 2, windowMs: 60000 } } });
  try {
    assert.equal((await connect(t)).status, 200);
    assert.equal((await call(t.s, 'DELETE', '/api/readwise', undefined, { cookie: t.c })).status, 200);
    var third = await connect(t);
    assert.deepEqual([third.status, third.json], [429, { error: 'too_many_requests' }]);
    assert.ok(Number(third.headers['retry-after']) > 0);
    assert.equal((await get(t, '/api/readwise/sources')).status, 409);
    assert.equal((await get(t, '/api/readwise/sources')).status, 409);
    assert.equal((await get(t, '/api/readwise/highlights?source=101')).status, 429, 'the third read in a minute');
    assert.equal((await get(t, '/api/readwise')).status, 200, 'the status is not limited');
    var main = require('../main.js');
    assert.deepEqual(main.LIMITS.readwiseConnect, main.LIMITS.aiKeys);
    assert.deepEqual(main.LIMITS.readwise, { max: 60, windowMs: 60000 });
  } finally { await t.close(); }
});

test('security: the token is sealed in the database and never in the database file, the log, any response or the export', async function () {
  var t = await connected();
  try {
    var refusedToken = t.rw.newToken();
    var responses = [];
    async function record(method, route, body) {
      var res = await call(t.s, method, route, body, { cookie: t.c });
      responses.push(JSON.stringify(res.headers) + JSON.stringify(res.json));
      return res;
    }
    await record('PUT', '/api/readwise', { token: refusedToken });
    await record('PUT', '/api/readwise', { token: t.rw.token });
    await record('PUT', '/api/readwise', { token: t.rw.token, more: 1 });
    await record('GET', '/api/readwise');
    await record('GET', '/api/readwise/sources?q=walking');
    await record('GET', '/api/readwise/highlights?source=103');
    await record('GET', '/api/me');
    await record('GET', '/api/account');
    await record('GET', '/api/ai-keys');
    var exported = await record('GET', '/api/account/export');
    assert.deepEqual(Object.keys(exported.json).sort(), ['aiChoice', 'drafts', 'exportedAt', 'format', 'goals', 'pages', 'shelves', 'user', 'version', 'writingLog'], 'the export has no Readwise part');
    var rows = tokensKept(t.s);
    assert.equal(rows.length, 1);
    assert.deepEqual([rows[0].scheme, rows[0].key_id], ['aes-256-gcm', 'a1'], 'sealed under the AI keys\' key');
    assert.equal(Buffer.from(rows[0].body).indexOf(t.rw.token), -1);
    var log = t.s.lines.join('\n');
    assert.match(log, /"msg":"readwise connected","userId":"[^"]+"}/);
    assert.match(log, /"msg":"readwise read","userId":"[^"]+","call":"auth","status":401/);
    var bytes = databaseBytes(t.s);
    [t.rw.token, refusedToken].forEach(function (token) {
      assert.equal(bytes.indexOf(token), -1, 'a token is in the database file');
      assert.equal(log.indexOf(token), -1, 'a token was logged');
      responses.forEach(function (text) { assert.equal(text.indexOf(token), -1, 'a token was sent back'); });
    });
    // Nor is anything of the library written down: titles, authors and highlights stay out of the file and the log.
    ['Wanderlust', 'Solnit', 'towpath'].forEach(function (word) {
      assert.equal(bytes.indexOf(word), -1, word + ' is in the database file');
      assert.equal(log.indexOf(word), -1, word + ' was logged');
    });
    assert.equal(log.indexOf('walking'), -1, 'a search\'s words are not logged');
  } finally { await t.close(); }
});

test('security: deleting the account deletes its token and what was kept of its list', async function () {
  var t = await connected();
  try {
    await connect(t);
    await connect(t, undefined, t.people.ada);
    assert.equal((await call(t.s, 'DELETE', '/api/account', { confirm: 'Writer' }, { cookie: t.c })).status, 200);
    var rows = tokensKept(t.s);
    assert.equal(rows.length, 1, 'only the admin\'s token is left');
    assert.equal(databaseBytes(t.s).indexOf(t.rw.token), -1);
    assert.equal((await get(t, '/api/readwise/sources')).status, 401);
  } finally { await t.close(); }
});

test('the connection survives a restart and still opens under the configured AI keys; the list is read again', async function () {
  var t = await connected();
  await connect(t);
  await t.s.running.close();
  var again = await h.server({ dir: t.s.dir, keys: t.s.keys, aiKeys: t.s.aiKeys, readwiseFetch: t.rw.fetch });
  try {
    var status = await call(again, 'GET', '/api/readwise', undefined, { cookie: t.c });
    assert.deepEqual([status.json.readwise.connected, status.json.readwise.sources, status.json.readwise.highlights], [true, 3, 7]);
    var asked = t.rw.state.asked.length;
    assert.equal((await call(again, 'GET', '/api/readwise/sources?q=solnit', undefined, { cookie: t.c })).json.matched, 1);
    assert.equal(t.rw.state.asked.length, asked + 1, 'the list lives in memory only, so it was read once more');
  } finally { await again.running.close(); await t.rw.close(); }
});
