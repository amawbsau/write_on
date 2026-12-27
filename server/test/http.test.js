'use strict';

// Reading JSON bodies with a size limit and their fields, errors with an HTTP status, and who the client is.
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

test('isObject is a plain object: not null, not a list, not a value', function () {
  assert.equal(http.isObject({}), true);
  assert.equal(http.isObject({ a: 1 }), true);
  [null, undefined, [], 'x', 1, true].forEach(function (v) { assert.equal(http.isObject(v), false, String(v)); });
});

test('hasFields: an object holding only the allowed fields, every required one present', function () {
  var spec = { required: ['a'], optional: ['b'] };
  assert.equal(http.hasFields({ a: 1 }, spec), true);
  assert.equal(http.hasFields({ a: 1, b: 2 }, spec), true);
  assert.equal(http.hasFields({ b: 2 }, spec), false, 'a required field missing');
  assert.equal(http.hasFields({ a: 1, c: 3 }, spec), false, 'an unknown field');
  assert.equal(http.hasFields(null, spec), false);
  assert.equal(http.hasFields([], spec), false);
  assert.equal(http.hasFields({}, { optional: ['a'] }), true, 'required defaults to none');
  assert.equal(http.hasFields({ a: 1 }, { required: ['a'] }), true, 'optional defaults to none');
  assert.equal(http.hasFields({ a: 1 }, {}), false);
});

test('fields gives the body back when it fits, or is 400 with the route\'s code', function () {
  var body = { slug: 's', hideFromSearch: true };
  assert.equal(http.fields(body, { required: ['slug', 'hideFromSearch'] }, 'bad_page'), body);
  assert.throws(function () { http.fields({ slug: 's' }, { required: ['slug', 'hideFromSearch'] }, 'bad_page'); }, { status: 400, code: 'bad_page' });
  assert.throws(function () { http.fields(Object.assign({ extra: 1 }, body), { required: ['slug', 'hideFromSearch'] }, 'bad_page'); }, { status: 400, code: 'bad_page' });
  assert.throws(function () { http.fields('x', { optional: ['a'] }, 'bad_thing'); }, { status: 400, code: 'bad_thing' });
});

test('a field named like an object\'s own property is still unknown', function () {
  assert.equal(http.hasFields(JSON.parse('{"__proto__":1}'), { optional: ['a'] }), false);
  assert.equal(http.hasFields({ constructor: 1 }, { optional: ['a'] }), false);
});

test('security: rate limits count an IPv6 /64 as one client, and an IPv4 address the same however it is written (ADR 0083)', function () {
  var from = function (address) { return http.clientAddress({ headers: {}, socket: { remoteAddress: address } }, false); };
  ['2001:db8:1:2::1', '2001:0DB8:0001:0002:ffff:ffff:ffff:ffff', '2001:db8:1:2:3:4:5:6'].forEach(function (address) {
    assert.equal(from(address), '2001:db8:1:2::/64', address);
  });
  assert.equal(from('2001:db8:1:3::1'), '2001:db8:1:3::/64');
  assert.equal(from('2001:db8::1'), '2001:db8:0:0::/64');
  assert.equal(from('::1'), '0:0:0:0::/64');
  assert.equal(from('fe80::1%eth0'), 'fe80:0:0:0::/64');
  assert.equal(from('::ffff:192.0.2.1'), '192.0.2.1');
  assert.equal(from('::ffff:c000:0201'), '192.0.2.1');
  assert.equal(from('192.0.2.1'), '192.0.2.1');
  assert.equal(http.clientAddress({ headers: { 'x-forwarded-for': '1.1.1.1, 2001:db8:1:2::9' }, socket: {} }, true), '2001:db8:1:2::/64');
});
