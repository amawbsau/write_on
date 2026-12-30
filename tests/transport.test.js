'use strict';

// The network edge (src/transport.js; stream #187, core-split step 3, ADR 0040): the one logic
// module that touches window and fetch. An AI request goes through the desktop app's bridge or
// fetch; and on this computer a service worker that isn't Write_On's own is removed. No key here is real.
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

test('on this computer, a service worker over the page that isn\u2019t Write_On\u2019s own is removed, and the page it was in charge of is loaded again', async function () {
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

test('as a page script it needs no other module and answers as WriteOnTransport', async function () {
  var file = path.join(__dirname, '..', 'src', 'transport.js');
  var seen = [];
  var ctx = { window: { electronAPI: { aiRequest: async function (url) { seen.push(url); return { ok: true, status: 204, text: '' }; } } } };
  ctx.globalThis = ctx;
  vm.runInNewContext(fs.readFileSync(file, 'utf8'), ctx, { filename: file });
  var reply = await ctx.WriteOnTransport.aiRequest('https://api.example/v1', {});
  assert.equal(JSON.stringify(reply), '{"ok":true,"status":204,"text":""}');
  assert.deepEqual(seen, ['https://api.example/v1']);
});
