'use strict';

// The network edge (src/transport.js; stream #187, core-split step 3, ADR 0040): the one logic
// module that calls fetch. No key here is real.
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

test('an AI request goes through fetch, and reads the reply as text', async function () {
  var seen = [];
  var reply = await asPage({ fetch: fakeFetch(seen, function () { return { ok: false, status: 429, text: 'slow down' }; }) }, function () {
    return Transport.aiRequest('https://api.example/v1', { method: 'GET', headers: {} });
  });
  assert.deepEqual(reply, { ok: false, status: 429, text: 'slow down' });
  assert.deepEqual(seen, [{ url: 'https://api.example/v1', options: { method: 'GET', headers: {} } }]);
});

test('as a page script it needs no other module and answers as WriteOnTransport', async function () {
  var file = path.join(__dirname, '..', 'src', 'transport.js');
  var seen = [];
  var ctx = { fetch: async function (url) { seen.push(url); return { ok: true, status: 204, text: async function () { return ''; } }; } };
  ctx.globalThis = ctx;
  vm.runInNewContext(fs.readFileSync(file, 'utf8'), ctx, { filename: file });
  var reply = await ctx.WriteOnTransport.aiRequest('https://api.example/v1', {});
  assert.equal(JSON.stringify(reply), '{"ok":true,"status":204,"text":""}');
  assert.deepEqual(seen, ['https://api.example/v1']);
});
