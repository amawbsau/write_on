'use strict';

// The network edge (src/transport.js; stream #187, core-split step 3, ADR 0040): the one logic
// module that touches window, fetch and location. An AI request goes through the desktop app's
// bridge or fetch; a publishing request through a passed transport, the desktop app's or the iPad's
// bridge, or fetch, with the writer's proxy or the local relay. No key here is real.
var test = require('node:test');
var assert = require('node:assert/strict');
var fs = require('node:fs');
var path = require('node:path');
var vm = require('node:vm');

var Transport = require('../src/transport.js');

/** Runs `fn` with `window`, `fetch` and `location` as a page would have them, then puts Node's back. */
async function asPage(globals, fn) {
  var names = ['window', 'fetch', 'location'];
  var saved = names.map(function (n) { return Object.getOwnPropertyDescriptor(globalThis, n); });
  names.forEach(function (n) {
    if (n in globals) Object.defineProperty(globalThis, n, { value: globals[n], configurable: true, writable: true });
    else delete globalThis[n];
  });
  try {
    return await fn();
  } finally {
    names.forEach(function (n, i) {
      if (saved[i]) Object.defineProperty(globalThis, n, saved[i]);
      else delete globalThis[n];
    });
  }
}

/** A fetch that records what it was asked and answers `answer(url)`: a reply, or an Error to throw. */
function fakeFetch(seen, answer) {
  return async function (url, options) {
    seen.push({ url: url, options: options });
    var a = answer(url);
    if (a instanceof Error) throw a;
    return { ok: a.ok, status: a.status, headers: new Map(a.headers || []), text: async function () { return a.text; } };
  };
}

var OK = function () { return { ok: true, status: 200, text: 'fine', headers: [['Content-Type', 'text/plain']] }; };
var BLOCKED = function () { return new TypeError('Failed to fetch'); };
var GHOST = 'https://blog.example/ghost/api/admin/site/';

test('an AI request goes through the desktop app’s aiRequest bridge when it has one', async function () {
  var seen = [];
  var reply = await asPage({ window: { electronAPI: { aiRequest: async function (url, options) { seen.push([url, options]); return { ok: true, status: 200, text: 'hi' }; } } } }, function () {
    return Transport.aiRequest('https://api.example/v1', { method: 'POST', body: '{}' });
  });
  assert.deepEqual(reply, { ok: true, status: 200, text: 'hi' });
  assert.deepEqual(seen, [['https://api.example/v1', { method: 'POST', body: '{}' }]]);
});

test('an AI request goes through fetch on a page with no bridge, and reads the reply as text', async function () {
  var seen = [];
  var reply = await asPage({ window: { electronAPI: {} }, fetch: fakeFetch(seen, function () { return { ok: false, status: 429, text: 'slow down' }; }) }, function () {
    return Transport.aiRequest('https://api.example/v1', { method: 'GET', headers: {} });
  });
  assert.deepEqual(reply, { ok: false, status: 429, text: 'slow down' });
  assert.deepEqual(seen, [{ url: 'https://api.example/v1', options: { method: 'GET', headers: {} } }]);
});

test('a passed transport gets the method in capitals, a copy of the headers, and the body and bytes', async function () {
  var headers = { A: '1' };
  var seen;
  var reply = await Transport.httpRequest(GHOST, { method: 'post', headers: headers, body: 'b', bodyBytes: new Uint8Array([1]) }, async function (url, options) {
    seen = { url: url, options: options };
    return { ok: 1, status: 201, text: 42, headers: new Map([['X-A', 'v']]) };
  });
  assert.deepEqual(reply, { ok: true, status: 201, text: '42', headers: { 'x-a': 'v' } });
  assert.deepEqual(seen, { url: GHOST, options: { method: 'POST', headers: { A: '1' }, body: 'b', bodyBytes: new Uint8Array([1]) } });
  assert.notEqual(seen.options.headers, headers);
});

test('no reply from a passed transport reads as a failure with no status, text or headers', async function () {
  assert.deepEqual(await Transport.httpRequest(GHOST, undefined, async function () { return null; }), { ok: false, status: 0, text: '', headers: {} });
});

test('the desktop app’s bridge is used before the iPad’s, and bytes cross it as base64', async function () {
  var seen = [];
  var bridge = function (name) {
    return { httpRequest: async function (url, payload) { seen.push([name, url, payload]); return { ok: true, status: 200, text: 'ok', headers: { 'X-Writeon': 'y' } }; } };
  };
  var reply = await asPage({ window: { electronAPI: bridge('electron'), scriptableAPI: bridge('scriptable') } }, function () {
    return Transport.httpRequest('https://api.linkedin.com/rest/images', { method: 'put', headers: { 'Content-Type': 'image/png' }, bodyBytes: new Uint8Array([0, 1, 2, 250, 255]), proxyUrl: 'http://proxy/' });
  });
  assert.deepEqual(reply, { ok: true, status: 200, text: 'ok', headers: { 'x-writeon': 'y' } });
  assert.deepEqual(seen, [['electron', 'https://api.linkedin.com/rest/images', { method: 'PUT', headers: { 'Content-Type': 'image/png' }, body: undefined, bodyBase64: 'AAEC+v8=' }]]);
});

test('the iPad’s bridge is used when the desktop app has none, with a text body as it is', async function () {
  var seen = [];
  var scriptableAPI = { httpRequest: async function (url, payload) { seen.push(payload); return null; } };
  var reply = await asPage({ window: { electronAPI: {}, scriptableAPI: scriptableAPI } }, function () {
    return Transport.httpRequest(GHOST, { body: '{"a":1}', bodyBytes: new Uint8Array(0) });
  });
  assert.deepEqual(reply, { ok: false, status: 0, text: '', headers: {} });
  assert.deepEqual(seen, [{ method: 'GET', headers: {}, body: '{"a":1}', bodyBase64: undefined }]);
});

test('through fetch, the writer’s proxy takes the address as {url}, after ?url= or =, or as a path; a blank one is no proxy', async function () {
  var forms = [
    ['http://localhost:8787/', 'http://localhost:8787/https://blog.example/a?b=c'],
    ['https://relay.example/?url=', 'https://relay.example/?url=https%3A%2F%2Fblog.example%2Fa%3Fb%3Dc'],
    ['https://relay.example/fetch=', 'https://relay.example/fetch=https%3A%2F%2Fblog.example%2Fa%3Fb%3Dc'],
    ['https://relay.example/go/{url}/now', 'https://relay.example/go/https%3A%2F%2Fblog.example%2Fa%3Fb%3Dc/now'],
    ['  ', 'https://blog.example/a?b=c']
  ];
  for (var i = 0; i < forms.length; i += 1) {
    var seen = [];
    var reply = await asPage({ fetch: fakeFetch(seen, OK) }, function () {
      return Transport.httpRequest('https://blog.example/a?b=c', { method: 'post', body: 'text', proxyUrl: forms[i][0] });
    });
    assert.equal(seen[0].url, forms[i][1]);
    assert.deepEqual(seen[0].options, { method: 'POST', headers: {}, body: 'text' });
    assert.deepEqual(reply, { ok: true, status: 200, text: 'fine', headers: { 'content-type': 'text/plain' } });
  }
});

test('through fetch, bytes are sent over a text body, and a GET sends no body', async function () {
  var seen = [];
  await asPage({ fetch: fakeFetch(seen, OK) }, async function () {
    await Transport.httpRequest('https://blog.example/img', { method: 'POST', bodyBytes: new Uint8Array([7]), body: 'ignored' });
    await Transport.httpRequest('https://blog.example/get');
  });
  assert.deepEqual(seen[0].options, { method: 'POST', headers: {}, body: new Uint8Array([7]) });
  assert.deepEqual(seen[1].options, { method: 'GET', headers: {} });
});

function relaying(headers) {
  return function (url) {
    return String(url).indexOf('/__writeon_proxy?url=') === 0 ? { ok: true, status: 200, text: '{"relayed":true}', headers: headers } : BLOCKED();
  };
}

test('served over http or https, a blocked request goes through the local relay when it answers as one', async function () {
  var protocols = ['http:', 'https:'];
  for (var i = 0; i < protocols.length; i += 1) {
    var seen = [];
    var reply = await asPage({ location: { protocol: protocols[i] }, fetch: fakeFetch(seen, relaying([['X-WriteOn-Proxy', '1']])) }, function () {
      return Transport.httpRequest(GHOST, { headers: { Authorization: 'Ghost t' } });
    });
    assert.deepEqual(reply, { ok: true, status: 200, text: '{"relayed":true}', headers: { 'x-writeon-proxy': '1' } });
    assert.deepEqual(seen.map(function (s) { return s.url; }), [GHOST, '/__writeon_proxy?url=' + encodeURIComponent(GHOST)]);
    assert.deepEqual(seen[0].options.headers, { Authorization: 'Ghost t' }, 'the blog itself never gets the relay\u2019s header');
    assert.deepEqual(seen[1].options, { method: 'GET', headers: { Authorization: 'Ghost t', 'X-WriteOn-Relay': '1' } });
  }
});

/** The browser's workers: each of `list` is { scope, script, state }; removed gets the scopes unregistered. */
function workersWith(list, controller, removed) {
  return {
    controller: controller ? { scriptURL: controller } : null,
    getRegistrations: async function () {
      return list.map(function (w) {
        var r = { scope: w.scope, unregister: async function () { removed.push(w.scope); return true; } };
        r[w.state || 'active'] = { scriptURL: w.script };
        return r;
      });
    }
  };
}

test('on this computer, a service worker over the page that isn\u2019t drafti.ng\u2019s own is removed, and the page it was in charge of is loaded again', async function () {
  var home = 'http://localhost:8080/';
  var own = home + 'sw.js';
  var other = home + '__writeon_proxy?url=x';
  var cases = [
    ['another\u2019s, in charge', [{ scope: home, script: other }], other, [home], true],
    ['another\u2019s, waiting', [{ scope: home, script: home + 'app.js', state: 'waiting' }], null, [home], false],
    ['the relay\u2019s, elsewhere on the address', [{ scope: home + 'x/', script: other }], null, [home + 'x/'], false],
    ['our own', [{ scope: home, script: own }], own, [], false],
    ['our own being installed', [{ scope: home, script: own, state: 'installing' }], null, [], false],
    ['another app\u2019s, elsewhere on the address', [{ scope: home + 'app/', script: home + 'app/sw.js' }], null, [], false],
    ['ours in charge, another\u2019s beside it', [{ scope: home, script: own }, { scope: home + 'index', script: other }], own, [home + 'index'], false]
  ];
  for (var c of cases) {
    var removed = [];
    var again = await Transport.removeOtherWorkers(workersWith(c[1], c[2], removed), { hostname: 'localhost', href: home + 'index.html#a' });
    assert.deepEqual(removed, c[3], c[0]);
    assert.equal(again, c[4], c[0]);
  }
});

test('anywhere else, or where the browser has no service workers, none is looked for', async function () {
  var removed = [];
  var other = 'https://write.example/other.js';
  assert.equal(await Transport.removeOtherWorkers(workersWith([{ scope: 'https://write.example/', script: other }], other, removed), { hostname: 'write.example', href: 'https://write.example/' }), false);
  assert.equal(await Transport.removeOtherWorkers(undefined, { hostname: 'localhost', href: 'http://localhost/' }), false);
  assert.deepEqual(removed, []);
});

var CORS_HELP = 'Failed to fetch (Browsers block cross-origin requests unless CORS is enabled on the destination, served via Start_Write_On_Browser.bat / http://localhost:8765, or via Write_On.exe.)';

async function blockedWith(globals, options) {
  try {
    await asPage(globals, function () { return Transport.httpRequest(GHOST, options || {}); });
  } catch (err) {
    return { message: err.message, cors: err.isCorsLikely };
  }
  return null;
}

test('a blocked request says CORS when no relay answers: a server that isn’t the relay, a relay that fails, or the writer’s proxy set', async function () {
  var plainServer = function (url) {
    return String(url).indexOf('/__writeon_proxy') === 0 ? { ok: false, status: 404, text: 'Not found', headers: [['content-type', 'text/html']] } : BLOCKED();
  };
  assert.deepEqual(await blockedWith({ location: { protocol: 'http:' }, fetch: fakeFetch([], plainServer) }), { message: CORS_HELP, cors: true });
  assert.deepEqual(await blockedWith({ location: { protocol: 'https:' }, fetch: fakeFetch([], BLOCKED) }), { message: CORS_HELP, cors: true });
  var seen = [];
  assert.deepEqual(await blockedWith({ location: { protocol: 'http:' }, fetch: fakeFetch(seen, BLOCKED) }, { proxyUrl: 'http://localhost:8787/' }), { message: CORS_HELP, cors: true });
  assert.equal(seen.length, 1, 'with the writer’s proxy set, the relay isn’t tried');
});

test('ADR 0083: served by the hosted app, a blocked request asks no relay; anywhere else it does, as before', async function () {
  var seen = [];
  var page = { location: { protocol: 'https:' }, fetch: fakeFetch(seen, BLOCKED) };
  Transport.servedByWriteOn(true);
  assert.deepEqual(await blockedWith(page), { message: CORS_HELP, cors: true });
  assert.deepEqual(seen.map(function (s) { return s.url; }), [GHOST]);
  Transport.servedByWriteOn(false);
  await blockedWith(page);
  assert.equal(seen.length, 3, 'the request, then the relay');
});

test('opened from disk, a blocked request says how to serve the page instead, and tries no relay', async function () {
  var seen = [];
  var err = await blockedWith({ location: { protocol: 'file:' }, fetch: fakeFetch(seen, BLOCKED) });
  assert.match(err.message, /^Failed to fetch — Opened as file:\/\/ \(Origin: null\), which Ghost blocks\./);
  assert.equal(err.cors, true);
  assert.equal(seen.length, 1);
});

test('with no page address and an error with no message, it is a blocked network request', async function () {
  var err = await blockedWith({ fetch: fakeFetch([], function () { return new Error(''); }) });
  assert.equal(err.message, CORS_HELP.replace('Failed to fetch', 'Network request blocked'));
});

test('response headers are read from a Map or an object, lower-cased, as strings; none is {}', function () {
  assert.deepEqual(Transport.normalizeHeadersMap(new Map([['X-A', 1]])), { 'x-a': '1' });
  assert.deepEqual(Transport.normalizeHeadersMap({ 'Content-Type': 'x', N: 5 }), { 'content-type': 'x', n: '5' });
  assert.deepEqual(Transport.normalizeHeadersMap(null), {});
  assert.deepEqual(Transport.normalizeHeadersMap('text'), {});
});

test('as a page script it reads bytes.js from the page and answers as WriteOnTransport', async function () {
  var file = path.join(__dirname, '..', 'src', 'transport.js');
  var seen = [];
  var ctx = { WriteOnBytes: require('../src/bytes.js'), window: { electronAPI: { httpRequest: async function (url, payload) { seen.push(payload.bodyBase64); return { ok: true, status: 204 }; } } } };
  ctx.globalThis = ctx;
  vm.runInNewContext(fs.readFileSync(file, 'utf8'), ctx, { filename: file });
  var reply = await ctx.WriteOnTransport.httpRequest(GHOST, { bodyBytes: new Uint8Array([255]) });
  assert.equal(JSON.stringify(reply), '{"ok":true,"status":204,"text":"","headers":{}}');
  assert.deepEqual(seen, ['/w==']);
});
