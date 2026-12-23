'use strict';

// The AI relay over HTTP, against a running server (docs/adr/0006, sections 3 and 7). The
// providers are a stub handed to the server: no test reaches one, and the helper's default
// refuses every outbound request. The tests named "security:" hold the owner's rules: only the
// signed-in person's own stored key is used, only towards the provider's fixed host, the key
// never comes back, and nothing of the request, the reply or the key is logged. Every key here
// is an obvious dummy made when the test runs.
var test = require('node:test');
var assert = require('node:assert/strict');
var crypto = require('node:crypto');
var h = require('./helpers/server.js');

var call = h.call;
var RELAY = '/api/ai/relay';

function dummy() {
  return 'DUMMY-NOT-A-KEY-' + crypto.randomBytes(8).toString('hex');
}

/** A stand-in for the providers: records each request and answers `reply`. */
function providers(reply) {
  var sent = [];
  var fetch = async function (url, init) {
    sent.push({ url: url, init: init });
    var r = reply || { status: 200, text: '{"content":[{"text":"fine"}]}' };
    return new Response(r.text, { status: r.status });
  };
  return { sent: sent, fetch: fetch };
}

/** Saves a key, and forgets the one models call that tries it (ADR 0050): these tests count the relay's own. */
async function withKey(s, cookie, provider, key, p) {
  var saved = await call(s, 'PUT', '/api/ai-keys', { provider: provider, key: key }, { cookie: cookie });
  assert.equal(saved.status, 200);
  if (p) p.sent.length = 0;
}

test('signed out, the relay answers 401 and sends nothing', async function () {
  var p = providers();
  var s = await h.server({ aiFetch: p.fetch });
  try {
    var res = await call(s, 'POST', RELAY, { provider: 'openai', call: 'models' });
    assert.equal(res.status, 401);
    assert.deepEqual(res.json, { error: 'not_signed_in' });
    assert.equal(p.sent.length, 0);
  } finally { await s.running.close(); }
});

test('a signed-in writer\'s call goes to the provider with their stored key; the reply comes back as status and text', async function () {
  var p = providers({ status: 200, text: '{"content":[{"text":"a better line"}]}' });
  var s = await h.server({ aiFetch: p.fetch });
  try {
    var c = (await h.twoPeople(s)).bo;
    var key = dummy();
    await withKey(s, c, 'anthropic', key, p);
    var body = { model: 'claude-x', max_tokens: 512, system: 'Be brief.', messages: [{ role: 'user', content: 'Say it better.' }] };
    var res = await call(s, 'POST', RELAY, { provider: 'anthropic', call: 'generate', body: body }, { cookie: c });
    assert.equal(res.status, 200);
    assert.equal(res.headers['cache-control'], 'no-store');
    assert.deepEqual(res.json, { ok: true, status: 200, text: '{"content":[{"text":"a better line"}]}' });
    assert.equal(p.sent.length, 1);
    assert.equal(p.sent[0].url, 'https://api.anthropic.com/v1/messages');
    assert.equal(p.sent[0].init.headers['x-api-key'], key);
    assert.deepEqual(JSON.parse(p.sent[0].init.body), body);
  } finally { await s.running.close(); }
});

test('a provider\'s refusal comes back as its status, with ok false, not as the relay\'s error', async function () {
  var p = providers({ status: 401, text: '{"error":{"message":"invalid x-api-key"}}' });
  var s = await h.server({ aiFetch: p.fetch });
  try {
    var c = (await h.twoPeople(s)).bo;
    await withKey(s, c, 'openai', dummy(), p);
    var res = await call(s, 'POST', RELAY, { provider: 'openai', call: 'models' }, { cookie: c });
    assert.equal(res.status, 200);
    assert.deepEqual(res.json, { ok: false, status: 401, text: '{"error":{"message":"invalid x-api-key"}}' });
  } finally { await s.running.close(); }
});

test('without a stored key for the provider the relay answers 409 no_key', async function () {
  var p = providers();
  var s = await h.server({ aiFetch: p.fetch });
  try {
    var c = (await h.twoPeople(s)).bo;
    var res = await call(s, 'POST', RELAY, { provider: 'gemini', call: 'models' }, { cookie: c });
    assert.equal(res.status, 409);
    assert.deepEqual(res.json, { error: 'no_key' });
    assert.equal(p.sent.length, 0);
  } finally { await s.running.close(); }
});

test('bad requests are 400, a body over 2 MiB is 413, and nothing is sent', async function () {
  var p = providers();
  var s = await h.server({ aiFetch: p.fetch });
  try {
    var c = (await h.twoPeople(s)).bo;
    await withKey(s, c, 'gemini', dummy(), p);
    var asks = [
      [{ provider: 'ollama', call: 'models' }, 'bad_provider'],
      [{ provider: 'gemini', call: 'tags' }, 'bad_call'],
      [{ provider: 'gemini', call: 'generate', model: '../x', body: {} }, 'bad_model'],
      [{ provider: 'gemini', call: 'generate', model: 'gemini-x' }, 'bad_body']
    ];
    for (var i = 0; i < asks.length; i += 1) {
      var res = await call(s, 'POST', RELAY, asks[i][0], { cookie: c });
      assert.equal(res.status, 400);
      assert.deepEqual(res.json, { error: asks[i][1] });
    }
    var big = await call(s, 'POST', RELAY, { provider: 'gemini', call: 'generate', model: 'gemini-x', body: { text: 'x'.repeat(2 * 1024 * 1024) } }, { cookie: c });
    assert.equal(big.status, 413);
    assert.equal(p.sent.length, 0);
  } finally { await s.running.close(); }
});

test('a provider that can\'t be reached is 502; the tests\' default refuses every outbound request', async function () {
  var s = await h.server();
  try {
    var c = (await h.twoPeople(s)).bo;
    await withKey(s, c, 'openai', dummy());
    var res = await call(s, 'POST', RELAY, { provider: 'openai', call: 'models' }, { cookie: c });
    assert.equal(res.status, 502);
    assert.deepEqual(res.json, { error: 'provider_unreachable' });
  } finally { await s.running.close(); }
});

test('security: the relay needs this origin and X-Write-On, like every other change', async function () {
  var p = providers();
  var s = await h.server({ aiFetch: p.fetch });
  try {
    var c = (await h.twoPeople(s)).bo;
    await withKey(s, c, 'openai', dummy(), p);
    var res = await call(s, 'POST', RELAY, { provider: 'openai', call: 'models' }, { cookie: c, crossSite: true });
    assert.equal(res.status, 403);
    assert.equal((await call(s, 'GET', RELAY, undefined, { cookie: c })).status, 405);
    assert.equal(p.sent.length, 0);
  } finally { await s.running.close(); }
});

test('security: one person\'s call never uses another\'s key', async function () {
  var p = providers();
  var s = await h.server({ aiFetch: p.fetch });
  try {
    var people = await h.twoPeople(s);
    await withKey(s, people.ada, 'openai', dummy(), p);
    var res = await call(s, 'POST', RELAY, { provider: 'openai', call: 'models' }, { cookie: people.bo });
    assert.equal(res.status, 409);
    assert.equal(p.sent.length, 0);
  } finally { await s.running.close(); }
});

test('security: the relay is rate-limited per person, with Retry-After', async function () {
  var p = providers();
  var s = await h.server({ aiFetch: p.fetch, limits: { aiRelay: { max: 2, windowMs: 60000 } } });
  try {
    var people = await h.twoPeople(s);
    await withKey(s, people.bo, 'openai', dummy(), p);
    await withKey(s, people.ada, 'openai', dummy(), p);
    var ask = { provider: 'openai', call: 'models' };
    assert.equal((await call(s, 'POST', RELAY, ask, { cookie: people.bo })).status, 200);
    assert.equal((await call(s, 'POST', RELAY, ask, { cookie: people.bo })).status, 200);
    var third = await call(s, 'POST', RELAY, ask, { cookie: people.bo });
    assert.equal(third.status, 429);
    assert.ok(Number(third.headers['retry-after']) > 0);
    assert.equal((await call(s, 'POST', RELAY, ask, { cookie: people.ada })).status, 200, 'another person has their own count');
    assert.equal(p.sent.length, 3);
  } finally { await s.running.close(); }
});

test('security: the default limit is thirty calls a minute per person', function () {
  assert.deepEqual(require('../main.js').LIMITS.aiRelay, { max: 30, windowMs: 60000 });
});

test('security: no key, prompt or reply appears in the log or the response; only the provider\'s fixed host is reached', async function () {
  var said = 'REPLY-' + crypto.randomBytes(6).toString('hex');
  var p = providers({ status: 200, text: '{"choices":[{"message":{"content":"' + said + '"}}]}' });
  var s = await h.server({ aiFetch: p.fetch });
  try {
    var c = (await h.twoPeople(s)).bo;
    var keys = { anthropic: dummy(), gemini: dummy(), openai: dummy() };
    var prompt = 'PROMPT-' + crypto.randomBytes(6).toString('hex');
    var responses = [];
    for (var provider of Object.keys(keys)) {
      await withKey(s, c, provider, keys[provider]); // its try goes to the same host, and is counted here
      var generate = await call(s, 'POST', RELAY, { provider: provider, call: 'generate', model: 'm-1', body: { messages: [{ content: prompt }] } }, { cookie: c });
      var models = await call(s, 'POST', RELAY, { provider: provider, call: 'models' }, { cookie: c });
      [generate, models].forEach(function (res) {
        assert.equal(res.status, 200);
        responses.push(JSON.stringify(res.headers) + JSON.stringify(res.json));
      });
    }
    assert.deepEqual(p.sent.map(function (x) { return new URL(x.url).host; }), [
      'api.anthropic.com', 'api.anthropic.com', 'api.anthropic.com',
      'generativelanguage.googleapis.com', 'generativelanguage.googleapis.com', 'generativelanguage.googleapis.com',
      'api.openai.com', 'api.openai.com', 'api.openai.com'
    ]);
    var log = s.lines.join('\n');
    assert.match(log, /"msg":"ai relayed","userId":"[^"]+","provider":"gemini","call":"generate","status":200/);
    Object.keys(keys).forEach(function (name) {
      assert.equal(log.indexOf(keys[name]), -1, 'a key was logged');
      responses.forEach(function (text) { assert.equal(text.indexOf(keys[name]), -1, 'a key was sent back'); });
    });
    assert.equal(log.indexOf(prompt), -1, 'the prompt was logged');
    assert.equal(log.indexOf(said), -1, 'the reply was logged');
  } finally { await s.running.close(); }
});

test('security: an Azure OpenAI call (W15) goes only to the writer\'s resource in Azure\'s form, never elsewhere', async function () {
  var p = providers({ status: 200, text: '{"choices":[{"message":{"content":"fine"}}]}' });
  var s = await h.server({ aiFetch: p.fetch });
  try {
    var c = (await h.twoPeople(s)).bo;
    var key = dummy();
    await withKey(s, c, 'azure', key, p);
    var ask = { provider: 'azure', call: 'generate', endpoint: 'https://bo-writes.openai.azure.com', apiVersion: '2024-10-21', model: 'writer', body: { messages: [] } };
    var res = await call(s, 'POST', RELAY, ask, { cookie: c });
    assert.equal(res.status, 200);
    assert.equal(p.sent[0].url, 'https://bo-writes.openai.azure.com/openai/deployments/writer/chat/completions?api-version=2024-10-21');
    assert.equal(p.sent[0].init.headers['api-key'], key);
    assert.equal(p.sent[0].init.redirect, 'error', 'redirects are never followed');
    var elsewhere = await call(s, 'POST', RELAY, Object.assign({}, ask, { endpoint: 'https://bo-writes.openai.azure.com@evil.example' }), { cookie: c });
    assert.equal(elsewhere.status, 400);
    assert.deepEqual(elsewhere.json, { error: 'bad_endpoint' });
    assert.equal(p.sent.length, 1);
    assert.equal(JSON.stringify(res.json).indexOf(key), -1, 'the key never comes back');
  } finally { await s.running.close(); }
});
