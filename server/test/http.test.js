'use strict';

// Reading JSON bodies with a size limit, errors with an HTTP status, and who the client is.
var test = require('node:test');
var assert = require('node:assert/strict');
var Readable = require('node:stream').Readable;
var http = require('../lib/http.js');

function request(body, headers) {
  var req = Readable.from(body === null ? [] : [Buffer.from(body)]);
  req.headers = Object.assign({ 'content-type': 'application/json' }, headers);
  return req;
}

test('an HttpError carries a status and a code for the client', function () {
  var err = new http.HttpError(403, 'forbidden');
  assert.ok(err instanceof Error);
  assert.equal(err.status, 403);
  assert.equal(err.code, 'forbidden');
  assert.equal(err.message, 'forbidden');
  assert.equal(err.retryAfter, undefined);
  assert.equal(new http.HttpError(429, 'too_many_requests', 12).retryAfter, 12);
});

test('reads a JSON object body', async function () {
  assert.deepEqual(await http.readJson(request('{"a":1}'), 100), { a: 1 });
  assert.deepEqual(await http.readJson(request('{"a":1}', { 'content-type': 'application/json; charset=utf-8' }), 100), { a: 1 });
});

test('an empty body is an empty object', async function () {
  assert.deepEqual(await http.readJson(request(null, { 'content-type': undefined }), 100), {});
});

test('a body that is not JSON, or not an object, is 400', async function () {
  await assert.rejects(http.readJson(request('{nope'), 100), { status: 400, code: 'bad_json' });
  await assert.rejects(http.readJson(request('[1]'), 100), { status: 400, code: 'bad_json' });
  await assert.rejects(http.readJson(request('null'), 100), { status: 400, code: 'bad_json' });
});

test('a body that says it is something else is 415', async function () {
  await assert.rejects(http.readJson(request('a=1', { 'content-type': 'application/x-www-form-urlencoded' }), 100), { status: 415, code: 'json_only' });
});

test('a body over the limit is 413, whether it says so or not', async function () {
  await assert.rejects(http.readJson(request('{"a":"' + 'x'.repeat(200) + '"}'), 100), { status: 413, code: 'too_large' });
  await assert.rejects(http.readJson(request('{}', { 'content-length': '5000' }), 100), { status: 413, code: 'too_large' });
});

test('a request that fails while it is read rejects', async function () {
  var req = new Readable({ read: function () { this.destroy(new Error('reset')); } });
  req.headers = { 'content-type': 'application/json' };
  await assert.rejects(http.readJson(req, 100), /reset/);
});

test('the client is the socket\'s address, or the proxy\'s last forwarded address when trusted', function () {
  var req = { headers: { 'x-forwarded-for': '1.1.1.1, 2.2.2.2' }, socket: { remoteAddress: '10.0.0.1' } };
  assert.equal(http.clientAddress(req, false), '10.0.0.1');
  assert.equal(http.clientAddress(req, true), '2.2.2.2');
  assert.equal(http.clientAddress({ headers: {}, socket: { remoteAddress: '10.0.0.1' } }, true), '10.0.0.1');
  assert.equal(http.clientAddress({ headers: {}, socket: {} }, false), 'unknown');
});

test('signedIn gives the session\'s person, or is 401 not_signed_in', function () {
  var person = { id: 7 };
  var seen = null;
  var sessions = { user: function (req) { seen = req; return req.who; } };
  var req = { who: person };
  assert.equal(http.signedIn(sessions, req), person);
  assert.equal(seen, req);
  assert.throws(function () { http.signedIn(sessions, { who: null }); }, { status: 401, code: 'not_signed_in' });
});

test('limited passes while the limiter allows, and is 429 with Retry-After once it does not', function () {
  var keys = [];
  var limiter = { take: function (key) { keys.push(key); return key === 'busy' ? 12 : 0; } };
  assert.doesNotThrow(function () { http.limited(limiter, 'calm'); });
  assert.throws(function () { http.limited(limiter, 'busy'); }, function (err) {
    return err.status === 429 && err.code === 'too_many_requests' && err.retryAfter === 12;
  });
  assert.deepEqual(keys, ['calm', 'busy']);
});

test('query reads one parameter of the URL, null when absent', function () {
  assert.equal(http.query({ url: '/api/x?draftId=d1&other=2' }, 'draftId'), 'd1');
  assert.equal(http.query({ url: '/api/x?draftId=d1' }, 'missing'), null);
  assert.equal(http.query({ url: '/api/x' }, 'draftId'), null);
  assert.equal(http.query({ url: '/api/x?a=%20b' }, 'a'), ' b');
});
