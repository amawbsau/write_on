'use strict';

// The drafts API over HTTP, against a running server (docs/adr/0006, decisions 5 and 6). The
// tests named "security:" hold the owner's rules for W3: every query scoped by the signed-in
// person, so one person can never read, list, change or delete another's drafts or versions,
// even by guessing ids; the database file holds no draft text in plain form; keys are never
// logged; and after a key rotation old rows stay readable under the old key id.
var test = require('node:test');
var assert = require('node:assert/strict');
var fs = require('node:fs');
var path = require('node:path');
var h = require('./helpers/server.js');
var rekey = require('../rekey.js');

var call = h.call;

function q(route, id, version) {
  return route + '?id=' + encodeURIComponent(id) + (version === undefined ? '' : '&version=' + encodeURIComponent(version));
}

test('signed out, every drafts route answers 401', async function () {
  var s = await h.server();
  try {
    var routes = [['GET', '/api/drafts'], ['POST', '/api/drafts'], ['GET', q('/api/drafts/draft', 'x')], ['DELETE', q('/api/drafts/draft', 'x')],
      ['GET', q('/api/drafts/versions', 'x')], ['DELETE', q('/api/drafts/versions', 'x')], ['GET', q('/api/drafts/version', 'x', 'y')],
      ['DELETE', q('/api/drafts/version', 'x', 'y')], ['GET', '/api/settings/history'], ['PUT', '/api/settings/history']];
    for (var i = 0; i < routes.length; i += 1) {
      var res = await call(s, routes[i][0], routes[i][1], routes[i][0] === 'GET' ? undefined : { text: 'x' });
      assert.equal(res.status, 401, routes[i].join(' '));
      assert.deepEqual(res.json, { error: 'not_signed_in' });
    }
  } finally { await s.running.close(); }
});

test('a writer saves, lists, reads, revises and winds through a draft\'s versions', async function () {
  var s = await h.server();
  try {
    var c = (await h.twoPeople(s)).bo;
    var made = await call(s, 'POST', '/api/drafts', { title: 'Essay', text: 'One.' }, { cookie: c });
    assert.equal(made.status, 201);
    assert.equal(made.headers['cache-control'], 'no-store');
    var d = made.json.draft;
    var next = await call(s, 'POST', '/api/drafts', { id: d.id, base: d.head, title: 'Essay', text: 'One. Two.' }, { cookie: c });
    assert.equal(next.status, 200);
    var list = await call(s, 'GET', '/api/drafts', undefined, { cookie: c });
    assert.deepEqual(list.json.drafts.map(function (x) { return [x.id, x.title, x.head]; }), [[d.id, 'Essay', next.json.draft.head]]);
    assert.equal((await call(s, 'GET', q('/api/drafts/draft', d.id), undefined, { cookie: c })).json.draft.text, 'One. Two.');
    var versions = (await call(s, 'GET', q('/api/drafts/versions', d.id), undefined, { cookie: c })).json.versions;
    assert.deepEqual(versions.map(function (v) { return v.id; }), [next.json.draft.head, d.head]);
    var first = await call(s, 'GET', q('/api/drafts/version', d.id, d.head), undefined, { cookie: c });
    assert.equal(first.json.version.text, 'One.');
  } finally { await s.running.close(); }
});

test('a save from a stale copy is answered 409 with the current version, and loses nothing', async function () {
  var s = await h.server();
  try {
    var c = (await h.twoPeople(s)).ada;
    var d = (await call(s, 'POST', '/api/drafts', { text: 'v1' }, { cookie: c })).json.draft;
    var laptop = (await call(s, 'POST', '/api/drafts', { id: d.id, base: d.head, text: 'laptop' }, { cookie: c })).json.draft;
    var phone = await call(s, 'POST', '/api/drafts', { id: d.id, base: d.head, text: 'phone' }, { cookie: c });
    assert.equal(phone.status, 409);
    assert.equal(phone.json.error, 'conflict');
    assert.equal(phone.json.draft.head, laptop.head);
    assert.equal((await call(s, 'GET', q('/api/drafts/draft', d.id), undefined, { cookie: c })).json.draft.text, 'laptop');
  } finally { await s.running.close(); }
});

test('history: retention is set and read; versions, a history and a draft are deleted', async function () {
  var s = await h.server();
  try {
    var c = (await h.twoPeople(s)).ada;
    assert.deepEqual((await call(s, 'GET', '/api/settings/history', undefined, { cookie: c })).json, { retentionDays: null });
    assert.deepEqual((await call(s, 'PUT', '/api/settings/history', { retentionDays: 90 }, { cookie: c })).json, { retentionDays: 90 });
    assert.equal((await call(s, 'PUT', '/api/settings/history', { retentionDays: 'forever' }, { cookie: c })).status, 400);
    assert.deepEqual((await call(s, 'GET', '/api/settings/history', undefined, { cookie: c })).json, { retentionDays: 90 });
    var d = (await call(s, 'POST', '/api/drafts', { text: 'a' }, { cookie: c })).json.draft;
    var v2 = (await call(s, 'POST', '/api/drafts', { id: d.id, base: d.head, text: 'ab' }, { cookie: c })).json.draft;
    var v3 = (await call(s, 'POST', '/api/drafts', { id: d.id, base: v2.head, text: 'abc' }, { cookie: c })).json.draft;
    assert.equal((await call(s, 'DELETE', q('/api/drafts/version', d.id, v3.head), undefined, { cookie: c })).status, 409);
    assert.deepEqual((await call(s, 'DELETE', q('/api/drafts/version', d.id, d.head), undefined, { cookie: c })).json, { deleted: 1 });
    assert.deepEqual((await call(s, 'DELETE', q('/api/drafts/versions', d.id), undefined, { cookie: c })).json, { deleted: 1 });
    assert.equal((await call(s, 'GET', q('/api/drafts/versions', d.id), undefined, { cookie: c })).json.versions.length, 1);
    assert.deepEqual((await call(s, 'DELETE', q('/api/drafts/draft', d.id), undefined, { cookie: c })).json, { deleted: true });
    assert.equal((await call(s, 'GET', q('/api/drafts/draft', d.id), undefined, { cookie: c })).status, 404);
    assert.deepEqual((await call(s, 'GET', '/api/drafts', undefined, { cookie: c })).json, { drafts: [] });
  } finally { await s.running.close(); }
});

test('security: one person can never read, list, change or delete another\'s drafts or versions, even by guessing ids', async function () {
  var s = await h.server();
  try {
    var people = await h.twoPeople(s);
    var ada = people.ada;
    var bo = people.bo;
    var d = (await call(s, 'POST', '/api/drafts', { title: 'Ada\'s', text: 'Ada only' }, { cookie: ada })).json.draft;
    var v2 = (await call(s, 'POST', '/api/drafts', { id: d.id, base: d.head, title: 'Ada\'s', text: 'Ada again' }, { cookie: ada })).json.draft;
    var own = (await call(s, 'POST', '/api/drafts', { text: 'Bo\'s' }, { cookie: bo })).json.draft;
    assert.deepEqual((await call(s, 'GET', '/api/drafts', undefined, { cookie: bo })).json.drafts.map(function (x) { return x.id; }), [own.id]);
    var attempts = [
      ['GET', q('/api/drafts/draft', d.id)], ['DELETE', q('/api/drafts/draft', d.id)],
      ['GET', q('/api/drafts/versions', d.id)], ['DELETE', q('/api/drafts/versions', d.id)],
      ['GET', q('/api/drafts/version', d.id, d.head)], ['DELETE', q('/api/drafts/version', d.id, d.head)],
      ['GET', q('/api/drafts/version', own.id, d.head)], ['DELETE', q('/api/drafts/version', own.id, d.head)],
      ['GET', q('/api/drafts/draft', d.id + '%27%20OR%201%3D1')], ['GET', '/api/drafts/draft?id=' + d.id + '&id=' + own.id]
    ];
    for (var i = 0; i < attempts.length; i += 1) {
      var res = await call(s, attempts[i][0], attempts[i][1], undefined, { cookie: bo });
      assert.equal(res.status, 404, attempts[i].join(' '));
      assert.deepEqual(res.json, { error: 'not_found' });
    }
    var overwrite = await call(s, 'POST', '/api/drafts', { id: d.id, base: v2.head, text: 'Bo was here' }, { cookie: bo });
    assert.equal(overwrite.status, 404, 'not a conflict either, which would say the draft exists');
    var stale = await call(s, 'POST', '/api/drafts', { id: d.id, base: d.head, text: 'Bo was here' }, { cookie: bo });
    assert.equal(stale.status, 404);
    await call(s, 'PUT', '/api/settings/history', { retentionDays: 1 }, { cookie: bo });
    var still = await call(s, 'GET', q('/api/drafts/draft', d.id), undefined, { cookie: ada });
    assert.equal(still.json.draft.text, 'Ada again');
    assert.equal((await call(s, 'GET', q('/api/drafts/versions', d.id), undefined, { cookie: ada })).json.versions.length, 2);
    assert.deepEqual((await call(s, 'GET', '/api/settings/history', undefined, { cookie: ada })).json, { retentionDays: null });
  } finally { await s.running.close(); }
});

test('a draft\'s meta goes in with a save and comes back from read and version read; absent, it is {}', async function () {
  var s = await h.server();
  try {
    var c = (await h.twoPeople(s)).bo;
    var meta = { brief: { audience: 'Board', purpose: 'Decide' }, clearWriting: true, backedClaims: ['all of them'] };
    var made = (await call(s, 'POST', '/api/drafts', { title: 'Essay', text: 'One.', meta: meta }, { cookie: c })).json.draft;
    assert.deepEqual((await call(s, 'GET', q('/api/drafts/draft', made.id), undefined, { cookie: c })).json.draft.meta, meta);
    var next = await call(s, 'POST', '/api/drafts', { id: made.id, base: made.head, title: 'Essay', text: 'One. Two.' }, { cookie: c });
    assert.equal(next.status, 200);
    assert.deepEqual((await call(s, 'GET', q('/api/drafts/draft', made.id), undefined, { cookie: c })).json.draft.meta, {});
    assert.deepEqual((await call(s, 'GET', q('/api/drafts/version', made.id, made.head), undefined, { cookie: c })).json.version.meta, meta);
    var stale = await call(s, 'POST', '/api/drafts', { id: made.id, base: made.head, text: 'x', meta: { clearWriting: false } }, { cookie: c });
    assert.equal(stale.status, 409);
    assert.equal((await call(s, 'POST', '/api/drafts', { text: 'x', meta: [] }, { cookie: c })).status, 400);
  } finally { await s.running.close(); }
});

test('a finished flag and a deleted-at date travel in a draft\'s meta, and an untitled draft keeps an empty title (WH17)', async function () {
  var s = await h.server();
  try {
    var c = (await h.twoPeople(s)).bo;
    var made = (await call(s, 'POST', '/api/drafts', { title: '', text: 'One.', meta: { finished: true } }, { cookie: c })).json.draft;
    var read = (await call(s, 'GET', q('/api/drafts/draft', made.id), undefined, { cookie: c })).json.draft;
    assert.equal(read.title, '');
    assert.deepEqual(read.meta, { finished: true });
    var next = await call(s, 'POST', '/api/drafts', { id: made.id, base: made.head, title: '', text: 'One.', meta: { finished: true, deletedAt: 1765000000000 } }, { cookie: c });
    assert.equal(next.status, 200);
    read = (await call(s, 'GET', q('/api/drafts/draft', made.id), undefined, { cookie: c })).json.draft;
    assert.deepEqual(read.meta, { finished: true, deletedAt: 1765000000000 });
  } finally { await s.running.close(); }
});

test('security: a save with images in its meta may be larger than the text alone, within the meta\'s own limit', async function () {
  var s = await h.server();
  try {
    var c = (await h.twoPeople(s)).ada;
    var image = 'data:image/png;base64,' + 'A'.repeat(16 * 1024 * 1024);
    var ok = await call(s, 'POST', '/api/drafts', { text: 'x'.repeat(4 * 1024 * 1024), meta: { images: { img1: { dataUri: image } } } }, { cookie: c });
    assert.equal(ok.status, 201);
    var back = await call(s, 'GET', q('/api/drafts/draft', ok.json.draft.id), undefined, { cookie: c });
    assert.equal(back.json.draft.meta.images.img1.dataUri, image);
    var big = await call(s, 'POST', '/api/drafts', { text: 'x', meta: { images: { img1: { dataUri: 'A'.repeat(25 * 1024 * 1024) } } } }, { cookie: c });
    assert.equal(big.status, 413);
    var huge = await call(s, 'POST', '/api/drafts', { text: 'x', meta: { a: 'A'.repeat(34 * 1024 * 1024) } }, { cookie: c });
    assert.equal(huge.status, 413);
  } finally { await s.running.close(); }
});

test('security: changes need this app\'s origin and header; bodies have a limit', async function () {
  var s = await h.server();
  try {
    var c = (await h.twoPeople(s)).ada;
    assert.equal((await call(s, 'POST', '/api/drafts', { text: 'x' }, { cookie: c, crossSite: true })).status, 403);
    assert.equal((await call(s, 'PUT', '/api/settings/history', { retentionDays: 1 }, { cookie: c, crossSite: true })).status, 403);
    var big = await call(s, 'POST', '/api/drafts', { text: 'x'.repeat(9 * 1024 * 1024) }, { cookie: c });
    assert.equal(big.status, 413);
    assert.equal((await call(s, 'POST', '/api/drafts', { text: 'x'.repeat(4 * 1024 * 1024) }, { cookie: c })).status, 201);
  } finally { await s.running.close(); }
});

/** Every byte the database keeps on disk: the file, its write-ahead log and shared memory. */
function databaseBytes(dir) {
  return Buffer.concat(fs.readdirSync(dir).filter(function (n) { return n.indexOf('write_on.sqlite') === 0; }).map(function (n) {
    return fs.readFileSync(path.join(dir, n));
  }));
}

test('security: the database file holds no draft text in plain form, and nothing secret is logged', async function () {
  var s = await h.server();
  var title = 'Marmalade-Title-' + Date.now();
  var text = 'Quietly-Unique-Sentence-' + Date.now();
  var brief = 'Secret-Brief-Audience-' + Date.now();
  var c;
  try {
    c = (await h.twoPeople(s)).ada;
    var d = (await call(s, 'POST', '/api/drafts', { title: title, text: text, meta: { brief: { audience: brief } } }, { cookie: c })).json.draft;
    await call(s, 'POST', '/api/drafts', { id: d.id, base: d.head, title: title, text: text + ' more' }, { cookie: c });
    assert.equal(databaseBytes(s.dir).indexOf(text), -1, 'not while running');
  } finally { await s.running.close(); }
  var bytes = databaseBytes(s.dir);
  assert.equal(bytes.indexOf(text), -1);
  assert.equal(bytes.indexOf(title), -1);
  assert.equal(bytes.indexOf(brief), -1);
  assert.equal(bytes.indexOf(Buffer.from(text, 'utf16le')), -1);
  var log = s.lines.join('\n');
  [text, title, brief, s.keys.split(':')[1], c.split('=')[1]].forEach(function (secret) { assert.equal(log.indexOf(secret), -1); });
});

test('security: after a key rotation, old rows stay readable under the old key id until resealed', async function () {
  var oldKey = h.newKey('k2026a');
  var newKey = h.newKey('k2026b');
  var s = await h.server({ keys: oldKey });
  var people = await h.twoPeople(s);
  var d = (await call(s, 'POST', '/api/drafts', { text: 'sealed under a' }, { cookie: people.ada })).json.draft;
  await s.running.close();

  var rotated = await h.server({ dir: s.dir, keys: newKey + ',' + oldKey, device: s.device });
  try {
    assert.equal((await call(rotated, 'GET', q('/api/drafts/draft', d.id), undefined, { cookie: people.ada })).json.draft.text, 'sealed under a');
    var d2 = (await call(rotated, 'POST', '/api/drafts', { id: d.id, base: d.head, text: 'sealed under b' }, { cookie: people.ada })).json.draft;
    assert.notEqual(d2.head, d.head);
  } finally { await rotated.running.close(); }

  var out = [];
  var done = rekey.run(Object.assign({}, rotated.env), function (t) { out.push(t); });
  assert.deepEqual({ resealed: done.resealed, keyId: done.keyId }, { resealed: 1, keyId: 'k2026b' });
  assert.equal(out[0], 'Resealed 1 version under key "k2026b"; none is left under an older key.\n');
  assert.equal(out.join('').indexOf(newKey.split(':')[1]), -1);

  var only = await h.server({ dir: s.dir, keys: newKey, device: s.device });
  try {
    var versions = (await call(only, 'GET', q('/api/drafts/versions', d.id), undefined, { cookie: people.ada })).json.versions;
    assert.equal(versions.length, 2);
    assert.equal((await call(only, 'GET', q('/api/drafts/version', d.id, d.head), undefined, { cookie: people.ada })).json.version.text, 'sealed under a');
  } finally { await only.running.close(); }

  var lost = await h.server({ dir: s.dir, keys: oldKey, device: s.device });
  try {
    var refused = await call(lost, 'GET', q('/api/drafts/draft', d.id), undefined, { cookie: people.ada });
    assert.equal(refused.status, 500, 'without its key a version can\'t be opened');
    assert.match(lost.lines.join('\n'), /"msg":"request failed","method":"GET","path":"\/api\/drafts\/draft"/);
    assert.equal(lost.lines.join('\n').indexOf(oldKey.split(':')[1]), -1);
  } finally { await lost.running.close(); }
});

test('an unknown field in a save or the history setting is refused with the route\'s code, and changes nothing', async function () {
  var s = await h.server();
  try {
    var c = (await h.twoPeople(s)).ada;
    var made = await call(s, 'POST', '/api/drafts', { text: 'x', tags: ['never kept'] }, { cookie: c });
    assert.equal(made.status, 400);
    assert.deepEqual(made.json, { error: 'bad_draft' });
    assert.deepEqual((await call(s, 'GET', '/api/drafts', undefined, { cookie: c })).json, { drafts: [] });
    var d = (await call(s, 'POST', '/api/drafts', { text: 'a' }, { cookie: c })).json.draft;
    var next = await call(s, 'POST', '/api/drafts', { id: d.id, base: d.head, text: 'ab', titel: 'typo' }, { cookie: c });
    assert.deepEqual([next.status, next.json], [400, { error: 'bad_draft' }]);
    assert.equal((await call(s, 'GET', q('/api/drafts/draft', d.id), undefined, { cookie: c })).json.draft.text, 'a');
    var history = await call(s, 'PUT', '/api/settings/history', { retentionDays: 30, keep: 'all' }, { cookie: c });
    assert.deepEqual([history.status, history.json], [400, { error: 'bad_retention' }]);
    assert.deepEqual((await call(s, 'GET', '/api/settings/history', undefined, { cookie: c })).json, { retentionDays: null });
  } finally { await s.running.close(); }
});

test('a writer\'s saves are limited, and what they may store: each refusal has its own answer, and changes nothing', async function () {
  var s = await h.server({ env: { WRITE_ON_SAVES_PER_MINUTE: '3', WRITE_ON_WRITER_STORAGE_MB: '1' } });
  try {
    var people = await h.twoPeople(s);
    var big = 'A'.repeat(1200000);
    var d = (await call(s, 'POST', '/api/drafts', { text: 'kept' }, { cookie: people.bo })).json.draft;
    var full = await call(s, 'POST', '/api/drafts', { id: d.id, base: d.head, text: big }, { cookie: people.bo });
    assert.deepEqual([full.status, full.json], [507, { error: 'storage_full' }]);
    assert.equal((await call(s, 'POST', '/api/drafts', { id: d.id, base: d.head, text: 'still saved' }, { cookie: people.bo })).status, 200);
    var over = await call(s, 'POST', '/api/drafts', { text: big }, { cookie: people.bo });
    assert.deepEqual([over.status, over.json], [429, { error: 'too_many_requests' }]);
    assert.ok(Number(over.headers['retry-after']) > 0 && Number(over.headers['retry-after']) <= 60);
    var list = await call(s, 'GET', '/api/drafts', undefined, { cookie: people.bo });
    assert.equal(list.json.drafts.length, 1, 'reading is not limited');
    assert.equal((await call(s, 'GET', q('/api/drafts/draft', d.id), undefined, { cookie: people.bo })).json.draft.text, 'still saved');
    assert.equal((await call(s, 'POST', '/api/drafts', { text: 'mine' }, { cookie: people.ada })).status, 201, 'each writer has a limit of their own');
    assert.equal((await call(s, 'DELETE', q('/api/drafts/draft', d.id), undefined, { cookie: people.bo })).status, 200, 'deleting to make room is not limited');
  } finally { await s.running.close(); }
});
