'use strict';

// Readwise's store and reads by themselves (lib/readwise.js, docs/adr/0070): the sender's limits,
// how long the list of sources is kept, one read of it at a time, a Disconnect while it is being
// read, the search, and resealing after a key rotation. Readwise is a function here; the HTTP
// stand-in is in readwise-routes.test.js. Every token is a dummy made when the test runs.
var test = require('node:test');
var assert = require('node:assert/strict');
var crypto = require('node:crypto');
var readwiseLib = require('../lib/readwise.js');
var encryption = require('../lib/encryption.js');
var openDatabase = require('../lib/db.js').openDatabase;
var fake = require('./helpers/fake-readwise.js');

function keys(id) {
  return encryption.parseKeys(id + ':' + crypto.randomBytes(32).toString('base64'), 'WRITE_ON_AI_KEYS');
}

/** A store with one person and a `send` the test scripts: { readwise, sent, now, lines, db }. */
function setup(answer, withKeys) {
  var db = openDatabase(':memory:');
  db.createUser({ id: 'ada', name: 'Ada', admin: false, now: 1 });
  var t = { db: db, sent: [], now: 1000, lines: [] };
  var log = { info: function (msg, fields) { t.lines.push(JSON.stringify(Object.assign({ msg: msg }, fields))); } };
  t.readwise = readwiseLib.createReadwise({ db: db, keys: withKeys || keys('a1'), log: log, clock: function () { return t.now; },
    send: function (pathAndQuery, token, timeoutMs) {
      t.sent.push({ path: pathAndQuery, token: token, timeoutMs: timeoutMs });
      return Promise.resolve(answer(pathAndQuery, t));
    } });
  return t;
}

function json(value) {
  return { status: 200, text: JSON.stringify(value), retryAfter: null };
}

/** Answers as a small library would: the check, one page of two sources, and their highlights. */
function small(path) {
  if (path === '/api/v2/auth/') return { status: 204, text: '', retryAfter: null };
  if (path.indexOf('/api/v2/books/') === 0) {
    return json({ next: null, results: [{ id: 1, title: 'One', author: 'A. Writer', category: 'books', num_highlights: 2 }, { id: 2, title: 'Two', author: 'B. Writer', category: 'zines', num_highlights: 1 },
      { id: 'x', title: 'No id', num_highlights: 4 }, null] });
  }
  return json({ nextPageCursor: null, results: [{ user_book_id: 1, title: 'One', author: 'A. Writer', highlights: [{ id: 5, text: ' words ', location: 3, location_type: 'page' }, { id: 6, text: '   ' }, { id: 'n', text: 'no id' }, null] }, { user_book_id: 9, highlights: [{ id: 7, text: 'another source' }] }] });
}

function lists(t) {
  return t.sent.filter(function (s) { return s.path.indexOf('/api/v2/books/') === 0; }).length;
}

test('the sender asks readwise.io alone, with the Token header, follows no redirect and reads the Retry-After', async function () {
  var seen = [];
  var send = readwiseLib.createSender({ fetch: function (url, init) {
    seen.push([String(url), init]);
    return Promise.resolve(new Response('{"results":[]}', { status: 429, headers: { 'Retry-After': '7' } }));
  } });
  var token = fake.newToken();
  var reply = await send('/api/v2/books/?page_size=1000&page=1', token, 1000);
  assert.deepEqual(reply, { status: 429, text: '{"results":[]}', retryAfter: '7' });
  assert.equal(seen[0][0], 'https://readwise.io/api/v2/books/?page_size=1000&page=1');
  assert.equal(readwiseLib.UPSTREAM, 'https://readwise.io');
  assert.deepEqual([seen[0][1].method, seen[0][1].redirect, seen[0][1].headers.authorization, seen[0][1].body], ['GET', 'error', 'Token ' + token, undefined]);
});

test('a slow answer is cut off at the time limit: 504 readwise_timeout; no answer at all is 502; one too large is 502', async function () {
  var slow = readwiseLib.createSender({ fetch: function (url, init) {
    return new Promise(function (resolve, reject) { init.signal.addEventListener('abort', function () { reject(new Error('aborted')); }); });
  } });
  await assert.rejects(slow('/api/v2/auth/', fake.newToken(), 20), { status: 504, code: 'readwise_timeout' });
  var down = readwiseLib.createSender({ fetch: function () { return Promise.reject(new TypeError('fetch failed')); } });
  await assert.rejects(down('/api/v2/auth/', fake.newToken(), 1000), { status: 502, code: 'readwise_unreachable' });
  var big = readwiseLib.createSender({ replyLimit: 10, fetch: function () { return Promise.resolve(new Response('x'.repeat(50))); } });
  await assert.rejects(big('/api/v2/export/?ids=1', fake.newToken(), 1000), { status: 502, code: 'readwise_failed' });
  var empty = readwiseLib.createSender({ fetch: function () { return Promise.resolve(new Response(null, { status: 204 })); } });
  assert.deepEqual(await empty('/api/v2/auth/', fake.newToken(), 1000), { status: 204, text: '', retryAfter: null });
  assert.equal(typeof readwiseLib.createSender(), 'function', 'by default it sends with Node\'s fetch');
});

test('the token\'s check waits ten seconds at most, the reads twenty', async function () {
  var t = setup(small);
  await t.readwise.connect('ada', { token: fake.newToken() });
  await t.readwise.highlights('ada', '1');
  assert.deepEqual(t.sent.map(function (s) { return s.timeoutMs; }), [10000, 20000, 20000]);
});

test('the list is kept in memory for ten minutes, then read again; only what the page is shown is kept of a source', async function () {
  var t = setup(small);
  assert.equal(readwiseLib.LIST_KEPT_MS, 600000);
  var status = await t.readwise.connect('ada', { token: fake.newToken() });
  assert.deepEqual(status, { connected: true, connectedAt: 1000, sources: 2, highlights: 3 });
  var found = await t.readwise.sources('ada', null);
  assert.deepEqual(found.sources, [{ id: 1, title: 'One', author: 'A. Writer', category: 'books', highlights: 2, url: '' }, { id: 2, title: 'Two', author: 'B. Writer', category: '', highlights: 1, url: '' }]);
  t.now += 599999;
  await t.readwise.sources('ada', 'one');
  assert.equal(lists(t), 1);
  t.now += 1;
  await t.readwise.sources('ada', 'one');
  assert.equal(lists(t), 2, 'after ten minutes the list is read again');
});

test('two searches at once read the list once', async function () {
  var t = setup(small);
  await t.readwise.connect('ada', { token: fake.newToken() });
  t.now += readwiseLib.LIST_KEPT_MS;
  var both = await Promise.all([t.readwise.sources('ada', 'one'), t.readwise.sources('ada', 'two')]);
  assert.deepEqual(both.map(function (r) { return r.matched; }), [1, 1]);
  assert.equal(lists(t), 2, 'once at Connect, once for the two searches');
});

test('a Disconnect while the list is being read: the list is not kept and the read answers not_connected', async function () {
  var release;
  var t = setup(function (path) {
    if (path.indexOf('/api/v2/books/') !== 0) return small(path);
    return new Promise(function (resolve) { release = function () { resolve(small(path)); }; });
  });
  var connecting = t.readwise.connect('ada', { token: fake.newToken() });
  await new Promise(function (resolve) { setTimeout(resolve, 5); });
  assert.deepEqual(t.readwise.disconnect('ada'), { connected: false });
  release();
  assert.deepEqual(await connecting, { connected: false });
  await assert.rejects(t.readwise.sources('ada', ''), { status: 409, code: 'not_connected' });
});

test('one source\'s highlights: only its own, those with an id and words, and the count is what is shown', async function () {
  var t = setup(small);
  await t.readwise.connect('ada', { token: fake.newToken() });
  var got = await t.readwise.highlights('ada', '1');
  assert.deepEqual(got, { source: { id: 1, title: 'One', author: 'A. Writer', category: '', highlights: 1, url: '' },
    highlights: [{ id: 5, text: 'words', note: '', location: 3, locationType: 'page', url: '' }] });
  await assert.rejects(t.readwise.highlights('ada', '2'), { status: 404, code: 'not_found' });
  assert.throws(function () { t.readwise.highlights('ada', 2); }, { status: 400, code: 'bad_source' });
});

test('a wait Readwise asks for is held to an hour, and ends when the time has passed', async function () {
  var throttled = true;
  var t = setup(function (path) { return throttled && path !== '/api/v2/auth/' ? { status: 429, text: '', retryAfter: '999999' } : small(path); });
  await t.readwise.connect('ada', { token: fake.newToken() });
  await assert.rejects(t.readwise.sources('ada', ''), { status: 503, code: 'readwise_busy', retryAfter: 3600 });
  throttled = false;
  t.now += 3599000;
  await assert.rejects(t.readwise.sources('ada', ''), { status: 503, retryAfter: 1 });
  t.now += 1000;
  assert.equal((await t.readwise.sources('ada', '')).total, 2);
});

test('the search: every word, in the title or the author, whatever the case or accents; fifty at most are sent', function () {
  var sources = [];
  for (var i = 0; i < 60; i += 1) sources.push({ id: i, title: 'Élan number ' + i, author: i % 2 ? 'Ødegård' : 'Smith' });
  var found = readwiseLib.search(sources, 'elan');
  assert.deepEqual([found.sources.length, found.matched, found.total], [50, 60, 60]);
  assert.equal(readwiseLib.MATCHES_SENT, 50);
  assert.equal(readwiseLib.search(sources, 'SMITH élan 58').matched, 1);
  assert.equal(readwiseLib.search(sources, 'smith jones').matched, 0);
  assert.equal(readwiseLib.search(sources, 42).matched, 60, 'words that are not text are no words');
});

test('after a rotation of the AI keys\' key the tokens are resealed and still open', async function () {
  var old = keys('a1');
  var t = setup(small, old);
  var token = fake.newToken();
  await t.readwise.connect('ada', { token: token });
  var rotated = { current: 'a2', byId: Object.assign({ a2: crypto.randomBytes(32) }, old.byId) };
  var later = readwiseLib.createReadwise({ db: t.db, keys: rotated, log: { info: function () {} }, send: function (path, withToken) {
    assert.equal(withToken, token, 'the resealed token is the one that was kept');
    return Promise.resolve(small(path));
  } });
  assert.deepEqual(later.reseal(), { resealed: 1, remaining: 0 });
  assert.equal(t.db.prepare('SELECT key_id FROM readwise_tokens').get().key_id, 'a2');
  assert.equal((await later.sources('ada', '')).total, 2);
  assert.equal(t.lines.join('\n').indexOf(token), -1);
});

test('a token sealed for one person does not open in another\'s row', async function () {
  var t = setup(small);
  t.db.createUser({ id: 'bo', name: 'Bo', admin: false, now: 1 });
  await t.readwise.connect('ada', { token: fake.newToken() });
  t.db.prepare("UPDATE readwise_tokens SET user_id = 'bo'").run();
  await assert.rejects(t.readwise.sources('bo', ''), /could not be opened/);
});
