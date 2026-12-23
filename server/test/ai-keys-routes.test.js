'use strict';

// Stored AI keys over HTTP, against a running server (docs/adr/0006, section 7). The tests named
// "security:" hold the owner's rules: a key is saved only by its signed-in owner, never sent back
// in any response, never in the log or the database file in plain form, left out of the account
// export, removed with the account, and the routes are rate-limited like sign-in. Every key here
// is an obvious dummy made when the test runs.
var test = require('node:test');
var assert = require('node:assert/strict');
var crypto = require('node:crypto');
var fs = require('node:fs');
var h = require('./helpers/server.js');

var call = h.call;

function dummy() {
  return 'DUMMY-NOT-A-KEY-' + crypto.randomBytes(8).toString('hex');
}

function del(provider) {
  return '/api/ai-keys/key?provider=' + encodeURIComponent(provider);
}

/** Every byte of the live database files. */
function databaseBytes(s) {
  return Buffer.concat(['', '-wal', '-shm'].map(function (suffix) {
    var file = s.dbFile + suffix;
    return fs.existsSync(file) ? fs.readFileSync(file) : Buffer.alloc(0);
  }));
}

test('signed out, every AI keys route answers 401', async function () {
  var s = await h.server();
  try {
    var routes = [['GET', '/api/ai-keys'], ['PUT', '/api/ai-keys'], ['DELETE', del('anthropic')]];
    for (var i = 0; i < routes.length; i += 1) {
      var res = await call(s, routes[i][0], routes[i][1], routes[i][0] === 'GET' ? undefined : { provider: 'anthropic', key: dummy() });
      assert.equal(res.status, 401, routes[i].join(' '));
      assert.deepEqual(res.json, { error: 'not_signed_in' });
    }
  } finally { await s.running.close(); }
});

test('a writer saves, lists and deletes their keys; the list names providers and times only', async function () {
  var s = await h.server();
  try {
    var c = (await h.twoPeople(s)).bo;
    assert.deepEqual((await call(s, 'GET', '/api/ai-keys', undefined, { cookie: c })).json, { keys: [] });
    var saved = await call(s, 'PUT', '/api/ai-keys', { provider: 'anthropic', key: dummy() }, { cookie: c });
    assert.equal(saved.status, 200);
    assert.equal(saved.headers['cache-control'], 'no-store');
    assert.deepEqual(Object.keys(saved.json.key).sort(), ['provider', 'savedAt', 'tried']);
    assert.equal(saved.json.key.provider, 'anthropic');
    await call(s, 'PUT', '/api/ai-keys', { provider: 'openai', key: dummy() }, { cookie: c });
    var list = await call(s, 'GET', '/api/ai-keys', undefined, { cookie: c });
    assert.deepEqual(list.json.keys.map(function (k) { return k.provider; }), ['anthropic', 'openai']);
    assert.deepEqual((await call(s, 'DELETE', del('anthropic'), undefined, { cookie: c })).json, { deleted: true });
    assert.equal((await call(s, 'DELETE', del('anthropic'), undefined, { cookie: c })).status, 404);
    assert.deepEqual((await call(s, 'GET', '/api/ai-keys', undefined, { cookie: c })).json.keys.map(function (k) { return k.provider; }), ['openai']);
  } finally { await s.running.close(); }
});

test('a bad provider or key is 400 and stores nothing', async function () {
  var s = await h.server();
  try {
    var c = (await h.twoPeople(s)).bo;
    assert.deepEqual((await call(s, 'PUT', '/api/ai-keys', { provider: 'elsewhere', key: dummy() }, { cookie: c })).json, { error: 'bad_provider' });
    assert.deepEqual((await call(s, 'PUT', '/api/ai-keys', { provider: 'gemini', key: 'no' }, { cookie: c })).json, { error: 'bad_key' });
    assert.deepEqual((await call(s, 'GET', '/api/ai-keys', undefined, { cookie: c })).json, { keys: [] });
  } finally { await s.running.close(); }
});

test('security: one person never sees or deletes another\'s key', async function () {
  var s = await h.server();
  try {
    var people = await h.twoPeople(s);
    await call(s, 'PUT', '/api/ai-keys', { provider: 'gemini', key: dummy() }, { cookie: people.ada });
    assert.deepEqual((await call(s, 'GET', '/api/ai-keys', undefined, { cookie: people.bo })).json, { keys: [] });
    assert.equal((await call(s, 'DELETE', del('gemini'), undefined, { cookie: people.bo })).status, 404);
    assert.equal((await call(s, 'GET', '/api/ai-keys', undefined, { cookie: people.ada })).json.keys.length, 1);
  } finally { await s.running.close(); }
});

test('security: saving or deleting a key needs this origin and X-Write-On', async function () {
  var s = await h.server();
  try {
    var c = (await h.twoPeople(s)).bo;
    var put = await call(s, 'PUT', '/api/ai-keys', { provider: 'openai', key: dummy() }, { cookie: c, crossSite: true });
    assert.equal(put.status, 403);
    assert.deepEqual((await call(s, 'GET', '/api/ai-keys', undefined, { cookie: c })).json, { keys: [] });
  } finally { await s.running.close(); }
});

test('security: saving and deleting keys are rate-limited per client like sign-in, with Retry-After', async function () {
  var s = await h.server({ limits: { aiKeys: { max: 2, windowMs: 60000 } } });
  try {
    var c = (await h.twoPeople(s)).bo;
    assert.equal((await call(s, 'PUT', '/api/ai-keys', { provider: 'openai', key: dummy() }, { cookie: c })).status, 200);
    assert.equal((await call(s, 'DELETE', del('openai'), undefined, { cookie: c })).status, 200);
    var third = await call(s, 'PUT', '/api/ai-keys', { provider: 'openai', key: dummy() }, { cookie: c });
    assert.equal(third.status, 429);
    assert.ok(Number(third.headers['retry-after']) > 0);
    assert.equal((await call(s, 'GET', '/api/ai-keys', undefined, { cookie: c })).status, 200, 'listing is not limited');
  } finally { await s.running.close(); }
});

test('security: the default limit is ten saves or deletes a minute, as for sign-in', function () {
  var main = require('../main.js');
  assert.deepEqual(main.LIMITS.aiKeys, { max: 10, windowMs: 60000 });
  assert.deepEqual(main.LIMITS.aiKeys, main.LIMITS.signin);
});

test('security: a key never appears in the database file, the log or any response, nor in the export', async function () {
  var s = await h.server();
  try {
    var c = (await h.twoPeople(s)).bo;
    var keys = [dummy(), dummy()];
    var responses = [];
    async function record(method, route, body) {
      var res = await call(s, method, route, body, { cookie: c });
      responses.push(JSON.stringify(res.headers) + JSON.stringify(res.json));
      return res;
    }
    await record('PUT', '/api/ai-keys', { provider: 'anthropic', key: keys[0] });
    await record('PUT', '/api/ai-keys', { provider: 'anthropic', key: keys[1] });
    await record('PUT', '/api/ai-keys', { provider: 'gemini', key: keys[0] });
    await record('PUT', '/api/ai-keys', { provider: 'nowhere', key: keys[1] });
    await record('GET', '/api/ai-keys');
    await record('GET', '/api/me');
    await record('GET', '/api/account');
    await record('POST', '/api/drafts', { title: 'T', text: 'words' });
    var exported = await record('GET', '/api/account/export');
    assert.equal(exported.status, 200);
    assert.equal(exported.json.drafts.length, 1);
    assert.deepEqual(Object.keys(exported.json).sort(), ['aiChoice', 'drafts', 'exportedAt', 'format', 'goals', 'pages', 'shelves', 'user', 'version', 'writingLog']);
    await record('DELETE', del('gemini'));
    var log = s.lines.join('\n');
    assert.match(log, /"msg":"ai key saved","userId":"[^"]+","provider":"anthropic"/);
    assert.match(log, /"msg":"ai key deleted"/);
    var bytes = databaseBytes(s);
    keys.forEach(function (key) {
      assert.equal(bytes.indexOf(key), -1, 'a key is in the database file');
      assert.equal(log.indexOf(key), -1, 'a key was logged');
      responses.forEach(function (text) { assert.equal(text.indexOf(key), -1, 'a key was sent back'); });
    });
  } finally { await s.running.close(); }
});

test('security: deleting the account deletes its keys', async function () {
  var s = await h.server();
  try {
    var people = await h.twoPeople(s);
    await call(s, 'PUT', '/api/ai-keys', { provider: 'openai', key: dummy() }, { cookie: people.bo });
    await call(s, 'PUT', '/api/ai-keys', { provider: 'openai', key: dummy() }, { cookie: people.ada });
    assert.equal((await call(s, 'DELETE', '/api/account', { confirm: 'Writer' }, { cookie: people.bo })).status, 200);
    var store = require('../lib/db.js').openDatabase(s.dbFile);
    try {
      assert.equal(store.prepare('SELECT COUNT(*) AS n FROM ai_keys').get().n, 1, 'only the admin\'s key is left');
    } finally { store.close(); }
  } finally { await s.running.close(); }
});

test('the keys survive a restart and still open under the configured AI keys', async function () {
  var s = await h.server();
  var c = (await h.twoPeople(s)).bo;
  await call(s, 'PUT', '/api/ai-keys', { provider: 'openai', key: dummy() }, { cookie: c });
  await s.running.close();
  var again = await h.server({ dir: s.dir, keys: s.keys, aiKeys: s.aiKeys });
  try {
    assert.deepEqual((await call(again, 'GET', '/api/ai-keys', undefined, { cookie: c })).json.keys.map(function (k) { return k.provider; }), ['openai']);
  } finally { await again.running.close(); }
});

test('an unknown field beside the provider and key is refused as bad_key, and nothing is stored', async function () {
  var s = await h.server();
  try {
    var c = (await h.twoPeople(s)).bo;
    var res = await call(s, 'PUT', '/api/ai-keys', { provider: 'gemini', key: dummy(), label: 'work' }, { cookie: c });
    assert.deepEqual([res.status, res.json], [400, { error: 'bad_key' }]);
    assert.deepEqual((await call(s, 'GET', '/api/ai-keys', undefined, { cookie: c })).json, { keys: [] });
  } finally { await s.running.close(); }
});

/** A provider stand-in: answers every request with `status`, and records what it was asked. */
function provider(status) {
  var asked = [];
  var fetch = async function (url, init) {
    asked.push({ url: String(url), headers: init.headers });
    return new Response('{"data":[]}', { status: status });
  };
  return { asked: asked, fetch: fetch };
}

test('saving a key tries it once with the provider: ready, kept in the list (HO-15)', async function () {
  var anthropic = provider(200);
  var s = await h.server({ aiFetch: anthropic.fetch });
  try {
    var c = (await h.twoPeople(s)).bo;
    var key = dummy();
    var saved = await call(s, 'PUT', '/api/ai-keys', { provider: 'anthropic', key: key }, { cookie: c });
    assert.equal(saved.json.key.tried, 'ready');
    assert.equal(anthropic.asked.length, 1, 'one request to the provider');
    assert.equal(anthropic.asked[0].url, 'https://api.anthropic.com/v1/models');
    assert.equal(anthropic.asked[0].headers['x-api-key'], key);
    assert.equal((await call(s, 'GET', '/api/ai-keys', undefined, { cookie: c })).json.keys[0].tried, 'ready');
    assert.equal(JSON.stringify(saved.json).indexOf(key), -1);
    assert.match(s.lines.join('\n'), /"msg":"ai key tried","userId":"[^"]+","provider":"anthropic","outcome":"ready"/);
    assert.equal(s.lines.join('\n').indexOf(key), -1);
  } finally { await s.running.close(); }
});

test('a key the provider refuses is still stored, and said to be refused', async function () {
  var s = await h.server({ aiFetch: provider(401).fetch });
  try {
    var c = (await h.twoPeople(s)).bo;
    var saved = await call(s, 'PUT', '/api/ai-keys', { provider: 'openai', key: dummy() }, { cookie: c });
    assert.deepEqual([saved.status, saved.json.key.tried], [200, 'refused']);
    assert.deepEqual((await call(s, 'GET', '/api/ai-keys', undefined, { cookie: c })).json.keys.map(function (k) { return [k.provider, k.tried]; }), [['openai', 'refused']]);
  } finally { await s.running.close(); }
});

test('a provider that can\'t be reached loses no key and calls none bad: saved, unreachable', async function () {
  var s = await h.server();
  try {
    var c = (await h.twoPeople(s)).bo;
    var saved = await call(s, 'PUT', '/api/ai-keys', { provider: 'gemini', key: dummy() }, { cookie: c });
    assert.deepEqual([saved.status, saved.json.key.tried], [200, 'unreachable']);
    assert.deepEqual((await call(s, 'GET', '/api/ai-keys', undefined, { cookie: c })).json.keys.map(function (k) { return [k.provider, k.tried]; }), [['gemini', 'unreachable']]);
  } finally { await s.running.close(); }
});

test('an Azure key is tried at the endpoint the save names, and left untried without one; a key that isn\'t stored is never tried', async function () {
  var azure = provider(200);
  var s = await h.server({ aiFetch: azure.fetch });
  try {
    var c = (await h.twoPeople(s)).bo;
    var bare = await call(s, 'PUT', '/api/ai-keys', { provider: 'azure', key: dummy() }, { cookie: c });
    assert.equal(bare.json.key.tried, 'untried');
    assert.equal(azure.asked.length, 0);
    var named = await call(s, 'PUT', '/api/ai-keys', { provider: 'azure', key: dummy(), endpoint: 'https://my-resource.openai.azure.com', apiVersion: '2024-10-21' }, { cookie: c });
    assert.equal(named.json.key.tried, 'ready');
    assert.equal(azure.asked[0].url, 'https://my-resource.openai.azure.com/openai/deployments?api-version=2024-10-21');
    assert.equal((await call(s, 'PUT', '/api/ai-keys', { provider: 'openai', key: 'short' }, { cookie: c })).status, 400);
    assert.equal((await call(s, 'PUT', '/api/ai-keys', { provider: 'openai', key: dummy() })).status, 401);
    assert.equal(azure.asked.length, 1, 'a refused save sends nothing');
  } finally { await s.running.close(); }
});
