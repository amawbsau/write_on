'use strict';

// The AI relay's logic (docs/adr/0006, sections 3 and 7): which fixed host and path each call
// goes to, with which headers, and the time and size limits on the way out. Nothing here
// reaches a provider: every outbound request is a stub, and every key is an obvious dummy made
// when the test runs.
var test = require('node:test');
var assert = require('node:assert/strict');
var crypto = require('node:crypto');
var relayLib = require('../lib/ai-relay.js');
var HttpError = require('../lib/http.js').HttpError;

var HOSTS = ['api.anthropic.com', 'api.openai.com', 'generativelanguage.googleapis.com'];

function dummy() {
  return 'DUMMY-NOT-A-KEY-' + crypto.randomBytes(8).toString('hex');
}

/** A stored-keys stand-in holding one person's keys. */
function keysOf(map) {
  return { key: function (userId, provider) { return userId === 'u1' && map[provider] ? map[provider] : null; } };
}

/** A sender that records what it was asked and answers `reply`. */
function recorder(reply) {
  var sent = [];
  var send = async function (url, init) {
    sent.push({ url: url, init: init });
    return reply || { status: 200, text: '{"ok":1}' };
  };
  return { sent: sent, send: send };
}

function logOf() {
  var lines = [];
  return { lines: lines, info: function (msg, fields) { lines.push(JSON.stringify(Object.assign({ msg: msg }, fields))); } };
}

async function rejects(promise, status, code) {
  await assert.rejects(promise, function (err) {
    assert.ok(err instanceof HttpError, String(err));
    assert.equal(err.status, status);
    assert.equal(err.code, code);
    return true;
  });
}

function streamOf(parts, onCancel) {
  return new ReadableStream({
    pull: function (controller) {
      if (parts.length) controller.enqueue(parts.shift());
      else controller.close();
    },
    cancel: onCancel
  });
}

test('anthropic: generate posts the body to /v1/messages with its key and version', async function () {
  var key = dummy();
  var out = recorder();
  var relay = relayLib.createRelay({ aiKeys: keysOf({ anthropic: key }), send: out.send, log: logOf() });
  var body = { model: 'claude-x', max_tokens: 512, system: 's', messages: [{ role: 'user', content: 'u' }] };
  var reply = await relay.relay('u1', { provider: 'anthropic', call: 'generate', body: body });
  assert.deepEqual(reply, { ok: true, status: 200, text: '{"ok":1}' });
  assert.equal(out.sent[0].url, 'https://api.anthropic.com/v1/messages');
  assert.equal(out.sent[0].init.method, 'POST');
  assert.equal(out.sent[0].init.headers['x-api-key'], key);
  assert.equal(out.sent[0].init.headers['anthropic-version'], '2023-06-01');
  assert.equal(out.sent[0].init.headers['content-type'], 'application/json');
  assert.deepEqual(JSON.parse(out.sent[0].init.body), body);
});

test('openai: generate posts to /v1/chat/completions with a bearer key; models lists /v1/models', async function () {
  var key = dummy();
  var out = recorder();
  var relay = relayLib.createRelay({ aiKeys: keysOf({ openai: key }), send: out.send, log: logOf() });
  await relay.relay('u1', { provider: 'openai', call: 'generate', body: { model: 'gpt-x', messages: [] } });
  await relay.relay('u1', { provider: 'openai', call: 'models' });
  assert.equal(out.sent[0].url, 'https://api.openai.com/v1/chat/completions');
  assert.equal(out.sent[0].init.headers.authorization, 'Bearer ' + key);
  assert.equal(out.sent[1].url, 'https://api.openai.com/v1/models');
  assert.equal(out.sent[1].init.method, 'GET');
  assert.equal(out.sent[1].init.body, undefined);
  assert.equal(out.sent[1].init.headers['content-type'], undefined);
});

test('gemini: the model goes in the path and the key in a header, never in the URL', async function () {
  var key = dummy();
  var out = recorder();
  var relay = relayLib.createRelay({ aiKeys: keysOf({ gemini: key }), send: out.send, log: logOf() });
  await relay.relay('u1', { provider: 'gemini', call: 'generate', model: 'gemini-2.5-pro', body: { contents: [] } });
  await relay.relay('u1', { provider: 'gemini', call: 'models' });
  assert.equal(out.sent[0].url, 'https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-pro:generateContent');
  assert.equal(out.sent[0].init.headers['x-goog-api-key'], key);
  assert.equal(out.sent[1].url, 'https://generativelanguage.googleapis.com/v1beta/models');
  out.sent.forEach(function (s) { assert.equal(s.url.indexOf(key), -1); });
});

test('anthropic: models lists /v1/models', async function () {
  var out = recorder();
  var relay = relayLib.createRelay({ aiKeys: keysOf({ anthropic: dummy() }), send: out.send, log: logOf() });
  await relay.relay('u1', { provider: 'anthropic', call: 'models' });
  assert.equal(out.sent[0].url, 'https://api.anthropic.com/v1/models');
});

test('a provider\'s own error comes back as its status and text, not ok', async function () {
  var out = recorder({ status: 401, text: '{"error":"invalid"}' });
  var relay = relayLib.createRelay({ aiKeys: keysOf({ openai: dummy() }), send: out.send, log: logOf() });
  assert.deepEqual(await relay.relay('u1', { provider: 'openai', call: 'models' }), { ok: false, status: 401, text: '{"error":"invalid"}' });
});

test('bad requests are refused before any key is opened or anything is sent', async function () {
  var opened = 0;
  var out = recorder();
  var aiKeys = { key: function () { opened += 1; return dummy(); } };
  var relay = relayLib.createRelay({ aiKeys: aiKeys, send: out.send, log: logOf() });
  await rejects(relay.relay('u1', { provider: 'ollama', call: 'models' }), 400, 'bad_provider');
  await rejects(relay.relay('u1', { provider: 'toString', call: 'models' }), 400, 'bad_provider');
  await rejects(relay.relay('u1', { provider: 'openai', call: 'delete' }), 400, 'bad_call');
  await rejects(relay.relay('u1', { provider: 'openai', call: 'constructor' }), 400, 'bad_call');
  await rejects(relay.relay('u1', { provider: 'openai', call: 'generate' }), 400, 'bad_body');
  await rejects(relay.relay('u1', { provider: 'openai', call: 'generate', body: [] }), 400, 'bad_body');
  await rejects(relay.relay('u1', { provider: 'openai', call: 'generate', body: 'text' }), 400, 'bad_body');
  await rejects(relay.relay('u1', { provider: 'openai', call: 'models', body: {} }), 400, 'bad_body');
  await rejects(relay.relay('u1', { provider: 'gemini', call: 'generate', body: {} }), 400, 'bad_model');
  assert.equal(opened, 0);
  assert.equal(out.sent.length, 0);
});

test('a relay request holds only its own fields: one naming a host, a path or a header is 400 bad_relay, and nothing is sent', async function () {
  var opened = 0;
  var out = recorder();
  var aiKeys = { key: function () { opened += 1; return dummy(); } };
  var relay = relayLib.createRelay({ aiKeys: aiKeys, send: out.send, log: logOf() });
  await rejects(relay.relay('u1', { provider: 'openai', call: 'models', host: 'evil.example' }), 400, 'bad_relay');
  await rejects(relay.relay('u1', { provider: 'openai', call: 'generate', body: {}, headers: { a: 'b' } }), 400, 'bad_relay');
  await rejects(relay.relay('u1', { provider: 'ollama', call: 'models', url: 'http://localhost' }), 400, 'bad_relay');
  assert.equal(opened, 0);
  assert.equal(out.sent.length, 0);
});

test('no stored key for the provider is 409 no_key, and nothing is sent', async function () {
  var out = recorder();
  var relay = relayLib.createRelay({ aiKeys: keysOf({ openai: dummy() }), send: out.send, log: logOf() });
  await rejects(relay.relay('u1', { provider: 'anthropic', call: 'models' }), 409, 'no_key');
  await rejects(relay.relay('u2', { provider: 'openai', call: 'models' }), 409, 'no_key');
  assert.equal(out.sent.length, 0);
});

test('security: whatever is asked, a request goes only to its provider\'s fixed host over HTTPS', async function () {
  var tricks = ['../../evil', 'x@evil.example', 'evil.example/', 'a b', 'models/x', '%2e%2e', 'x?key=1', 'x#y', '', 'é', 'x'.repeat(200)];
  var out = recorder();
  var relay = relayLib.createRelay({ aiKeys: keysOf({ anthropic: dummy(), gemini: dummy(), openai: dummy() }), send: out.send, log: logOf() });
  for (var i = 0; i < tricks.length; i += 1) {
    await rejects(relay.relay('u1', { provider: 'gemini', call: 'generate', model: tricks[i], body: {} }), 400, 'bad_model');
  }
  var asks = [
    [{ provider: 'anthropic', call: 'generate', body: {} }, { url: 'https://evil.example/' }],
    [{ provider: 'openai', call: 'models' }, { baseUrl: 'http://evil.example' }],
    [{ provider: 'gemini', call: 'generate', model: 'gemini-x', body: {} }, { path: '/../../x', host: 'evil.example' }]
  ];
  for (var j = 0; j < asks.length; j += 1) {
    await rejects(relay.relay('u1', Object.assign({}, asks[j][0], asks[j][1])), 400, 'bad_relay');
  }
  assert.equal(out.sent.length, 0, 'a request naming a host, URL or path is refused whole');
  for (var k = 0; k < asks.length; k += 1) await relay.relay('u1', asks[k][0]);
  assert.equal(out.sent.length, asks.length);
  out.sent.forEach(function (s) {
    var url = new URL(s.url);
    assert.equal(url.protocol, 'https:');
    assert.ok(HOSTS.indexOf(url.host) !== -1, url.host);
    assert.equal(url.search, '');
  });
});

test('security: the log names the provider, call and status, never the key, the body or the reply', async function () {
  var key = dummy();
  var secret = 'PROMPT-' + crypto.randomBytes(6).toString('hex');
  var said = 'REPLY-' + crypto.randomBytes(6).toString('hex');
  var log = logOf();
  var relay = relayLib.createRelay({ aiKeys: keysOf({ openai: key }), send: recorder({ status: 200, text: said }).send, log: log });
  await relay.relay('u1', { provider: 'openai', call: 'generate', body: { messages: [{ content: secret }] } });
  var failing = relayLib.createRelay({ aiKeys: keysOf({ openai: key }), send: async function () { throw new HttpError(504, 'provider_timeout'); }, log: log });
  await rejects(failing.relay('u1', { provider: 'openai', call: 'generate', body: { messages: [{ content: secret }] } }), 504, 'provider_timeout');
  var text = log.lines.join('\n');
  assert.match(text, /"msg":"ai relayed","userId":"u1","provider":"openai","call":"generate","status":200/);
  assert.match(text, /"msg":"ai relay failed","userId":"u1","provider":"openai","call":"generate","error":"provider_timeout"/);
  [key, secret, said].forEach(function (s) { assert.equal(text.indexOf(s), -1, s); });
});

test('the sender reads the reply as text, refusing redirects, within the time limit', async function () {
  var seen;
  var send = relayLib.createSender({
    fetch: async function (url, init) {
      seen = { url: url, init: init };
      return new Response('héllo', { status: 201 });
    }
  });
  assert.deepEqual(await send('https://api.openai.com/v1/models', { method: 'GET', headers: { a: 'b' } }), { status: 201, text: 'héllo' });
  assert.equal(seen.init.redirect, 'error');
  assert.equal(seen.init.method, 'GET');
  assert.deepEqual(seen.init.headers, { a: 'b' });
  assert.ok(seen.init.signal instanceof AbortSignal);
});

test('the sender answers an empty reply with empty text', async function () {
  var send = relayLib.createSender({ fetch: async function () { return new Response(null, { status: 204 }); } });
  assert.deepEqual(await send('https://api.openai.com/x', {}), { status: 204, text: '' });
});

test('the sender keeps a character split across chunks whole', async function () {
  var bytes = Buffer.from('aé', 'utf8');
  var send = relayLib.createSender({ fetch: async function () { return new Response(streamOf([bytes.subarray(0, 2), bytes.subarray(2)])); } });
  assert.equal((await send('https://api.openai.com/x', {})).text, 'aé');
});

test('a reply over the size limit is 502 reply_too_large and its stream is cancelled', async function () {
  var cancelled = false;
  var send = relayLib.createSender({
    replyLimit: 10,
    fetch: async function () { return new Response(streamOf([new Uint8Array(6), new Uint8Array(6), new Uint8Array(6)], function () { cancelled = true; })); }
  });
  await rejects(send('https://api.openai.com/x', {}), 502, 'reply_too_large');
  assert.ok(cancelled);
});

test('a provider that doesn\'t answer in time is 504 provider_timeout', async function () {
  var send = relayLib.createSender({
    timeoutMs: 20,
    fetch: function (url, init) {
      return new Promise(function (resolve, reject) {
        init.signal.addEventListener('abort', function () { reject(init.signal.reason); });
      });
    }
  });
  await rejects(send('https://api.openai.com/x', {}), 504, 'provider_timeout');
});

test('a reply that stalls part-way is cut off by the same time limit', async function () {
  var send = relayLib.createSender({
    timeoutMs: 20,
    fetch: async function (url, init) {
      var body = new ReadableStream({
        start: function (controller) {
          controller.enqueue(new Uint8Array(1));
          init.signal.addEventListener('abort', function () { controller.error(init.signal.reason); });
        }
      });
      return new Response(body);
    }
  });
  await rejects(send('https://api.openai.com/x', {}), 504, 'provider_timeout');
});

test('a provider that can\'t be reached is 502 provider_unreachable', async function () {
  var send = relayLib.createSender({ fetch: async function () { throw new TypeError('fetch failed'); } });
  await rejects(send('https://api.openai.com/x', {}), 502, 'provider_unreachable');
});

test('the sender\'s defaults: a minute, 2 MiB, and Node\'s own fetch', function () {
  assert.equal(relayLib.TIMEOUT_MS, 60000);
  assert.equal(relayLib.REPLY_LIMIT, 2 * 1024 * 1024);
  assert.equal(typeof relayLib.createSender({}), 'function');
  assert.deepEqual(Object.keys(relayLib.PROVIDERS).sort(), ['anthropic', 'azure', 'gemini', 'openai']);
  assert.deepEqual(Object.keys(relayLib.PROVIDERS).sort(), require('../lib/ai-keys.js').PROVIDERS);
});

// Azure OpenAI (issue #23, W15): the writer's own resource, so the host comes from the request,
// but only in Azure's two endpoint forms, and only to the chat and deployments paths.
var AZURE = 'https://my-resource.openai.azure.com';

function azureRelay(out) {
  return relayLib.createRelay({ aiKeys: keysOf({ azure: 'DUMMY-AZURE-' + crypto.randomBytes(4).toString('hex') }), send: out.send, log: logOf() });
}

test('azure: generate posts to the deployment\'s chat path with its api-version and an api-key header', async function () {
  var key = dummy();
  var out = recorder();
  var relay = relayLib.createRelay({ aiKeys: keysOf({ azure: key }), send: out.send, log: logOf() });
  var body = { model: 'writer-gpt', messages: [{ role: 'user', content: 'u' }] };
  var reply = await relay.relay('u1', { provider: 'azure', call: 'generate', endpoint: AZURE, apiVersion: '2024-10-21', model: 'writer-gpt', body: body });
  assert.deepEqual(reply, { ok: true, status: 200, text: '{"ok":1}' });
  assert.equal(out.sent[0].url, AZURE + '/openai/deployments/writer-gpt/chat/completions?api-version=2024-10-21');
  assert.equal(out.sent[0].init.method, 'POST');
  assert.equal(out.sent[0].init.headers['api-key'], key);
  assert.equal(out.sent[0].init.headers.authorization, undefined);
  assert.deepEqual(JSON.parse(out.sent[0].init.body), body);
});

test('azure: models lists the resource\'s deployments; a cognitiveservices endpoint and a preview version are accepted', async function () {
  var out = recorder();
  var relay = azureRelay(out);
  await relay.relay('u1', { provider: 'azure', call: 'models', endpoint: 'https://team-2.cognitiveservices.azure.com', apiVersion: '2025-01-01-preview' });
  assert.equal(out.sent[0].url, 'https://team-2.cognitiveservices.azure.com/openai/deployments?api-version=2025-01-01-preview');
  assert.equal(out.sent[0].init.method, 'GET');
});

test('security: azure accepts only https://<name>.openai.azure.com or .cognitiveservices.azure.com, nothing more', async function () {
  var endpoints = [
    'http://my-resource.openai.azure.com', 'https://evil.example', 'https://my-resource.openai.azure.com.evil.example',
    'https://evil.example/my-resource.openai.azure.com', 'https://user@my-resource.openai.azure.com',
    'https://user:pw@my-resource.openai.azure.com', 'https://my-resource.openai.azure.com:8443',
    'https://my-resource.openai.azure.com/', 'https://my-resource.openai.azure.com/openai', 'https://a.b.openai.azure.com',
    'https://x.openai.azure.com', 'https://-bad.openai.azure.com', 'https://My-Resource.openai.azure.com',
    'https://my_resource.openai.azure.com', 'https://' + 'a'.repeat(64) + '.openai.azure.com', 'https://my-resource.azure.com',
    'https://my-resource.openai.azure.com?x=1', 'https://my-resource.openai.azure.com#x', ' https://my-resource.openai.azure.com',
    'https://my-resource.openai.azure.com\n', '', null, 42, ['https://my-resource.openai.azure.com']
  ];
  var out = recorder();
  var relay = azureRelay(out);
  for (var i = 0; i < endpoints.length; i += 1) {
    await rejects(relay.relay('u1', { provider: 'azure', call: 'models', endpoint: endpoints[i], apiVersion: '2024-10-21' }), 400, 'bad_endpoint');
  }
  assert.equal(out.sent.length, 0);
});

test('security: azure\'s deployment and api-version can\'t change the path or add to the query', async function () {
  var out = recorder();
  var relay = azureRelay(out);
  var deployments = ['../models', 'a/b', 'x?api-version=1', 'x#y', '', 'a b', '%2e%2e', 'x'.repeat(65)];
  for (var i = 0; i < deployments.length; i += 1) {
    await rejects(relay.relay('u1', { provider: 'azure', call: 'generate', endpoint: AZURE, apiVersion: '2024-10-21', model: deployments[i], body: {} }), 400, 'bad_model');
  }
  var versions = ['2024-10-21&x=1', '2024-10-21#', 'latest', '', undefined, '2024-1-21', '2024-10-21-beta'];
  for (var j = 0; j < versions.length; j += 1) {
    await rejects(relay.relay('u1', { provider: 'azure', call: 'models', endpoint: AZURE, apiVersion: versions[j] }), 400, 'bad_version');
  }
  assert.equal(out.sent.length, 0);
  var ask = { provider: 'azure', call: 'generate', endpoint: AZURE, apiVersion: '2024-10-21', model: 'gpt-4o.mini_2', body: {} };
  await rejects(relay.relay('u1', Object.assign({ url: 'https://evil.example', path: '/x' }, ask)), 400, 'bad_relay');
  assert.equal(out.sent.length, 0);
  await relay.relay('u1', ask);
  var url = new URL(out.sent[0].url);
  assert.equal(url.origin, AZURE);
  assert.equal(url.pathname, '/openai/deployments/gpt-4o.mini_2/chat/completions');
  assert.equal(url.search, '?api-version=2024-10-21');
});

// Trying a key when it is saved (HO-15, ADR 0050): one models call with the stored key, answered
// as one of four words, never an error and never the provider's reply.

function trier(map, trySend, log) {
  return relayLib.createRelay({ aiKeys: keysOf(map), send: async function () { throw new Error('the relay\'s own sender is not used for a try'); }, trySend: trySend, log: log || logOf() });
}

test('a stored key is tried by listing its provider\'s models once: ready when the provider answers', async function () {
  var key = dummy();
  var out = recorder({ status: 200, text: '{"data":[]}' });
  assert.equal(await trier({ anthropic: key }, out.send).tryKey('u1', { provider: 'anthropic' }), 'ready');
  assert.equal(out.sent.length, 1);
  assert.equal(out.sent[0].url, 'https://api.anthropic.com/v1/models');
  assert.equal(out.sent[0].init.method, 'GET');
  assert.equal(out.sent[0].init.headers['x-api-key'], key);
  assert.equal(out.sent[0].init.body, undefined);
});

test('a key the provider refuses is refused: 401 or 403 anywhere, and Gemini\'s 400', async function () {
  var cases = [['anthropic', 401, 'refused'], ['openai', 403, 'refused'], ['gemini', 400, 'refused'], ['openai', 400, 'unreachable']];
  for (var i = 0; i < cases.length; i += 1) {
    var keys = {};
    keys[cases[i][0]] = dummy();
    assert.equal(await trier(keys, recorder({ status: cases[i][1], text: 'no' }).send).tryKey('u1', { provider: cases[i][0] }), cases[i][2], cases[i].join(' '));
  }
});

test('a provider that can\'t be reached, times out or is busy never calls the key bad: unreachable', async function () {
  var keys = { openai: dummy() };
  var failing = [
    async function () { throw new HttpError(502, 'provider_unreachable'); },
    async function () { throw new HttpError(504, 'provider_timeout'); },
    recorder({ status: 429, text: 'slow down' }).send,
    recorder({ status: 500, text: 'oops' }).send
  ];
  for (var i = 0; i < failing.length; i += 1) {
    assert.equal(await trier(keys, failing[i]).tryKey('u1', { provider: 'openai' }), 'unreachable', String(i));
  }
});

test('azure is tried at the writer\'s endpoint when the save names it, and left untried when it doesn\'t or names another host', async function () {
  var out = recorder({ status: 200, text: '{}' });
  var relay = trier({ azure: dummy() }, out.send);
  assert.equal(await relay.tryKey('u1', { provider: 'azure', endpoint: AZURE, apiVersion: '2024-10-21' }), 'ready');
  assert.equal(out.sent[0].url, AZURE + '/openai/deployments?api-version=2024-10-21');
  assert.equal(await relay.tryKey('u1', { provider: 'azure' }), 'untried');
  assert.equal(await relay.tryKey('u1', { provider: 'azure', endpoint: 'https://evil.example', apiVersion: '2024-10-21' }), 'untried');
  assert.equal(out.sent.length, 1, 'nothing is sent anywhere else');
});

test('security: a try logs the provider and the outcome, never the key or the reply', async function () {
  var key = dummy();
  var said = 'REPLY-' + crypto.randomBytes(6).toString('hex');
  var log = logOf();
  await trier({ gemini: key }, recorder({ status: 400, text: said }).send, log).tryKey('u1', { provider: 'gemini' });
  var text = log.lines.join('\n');
  assert.match(text, /"msg":"ai key tried","userId":"u1","provider":"gemini","outcome":"refused"/);
  [key, said].forEach(function (s) { assert.equal(text.indexOf(s), -1, s); });
});

test('a try waits ten seconds at most, not the relay\'s minute', function () {
  assert.equal(relayLib.TRY_TIMEOUT_MS, 10000);
});
