'use strict';

// The server's history of a draft, as the page shows it on the hosted app (docs/adr/0006,
// decision 6; slice W5): the API's calls, the version list's labels, the comparison of a version
// with the text now, the retention setting, and what each failure says. Pure: the API client is
// passed in, so Node runs it all. In the page: history.e2e.test.js and history.journey.test.js.
var test = require('node:test');
var assert = require('node:assert/strict');
var History = require('../src/history.js');

/** An API client that answers from `routes` ("GET /api/drafts/versions?id=S1": [status, json]). */
function fakeApi(routes) {
  var calls = [];
  function answer(method) {
    return function (route, body) {
      var key = method + ' ' + route;
      calls.push({ key: key, body: body });
      var a = routes[key] || [404, { error: 'not_found' }];
      return Promise.resolve({ status: a[0], json: a[1] });
    };
  }
  return { get: answer('GET'), post: answer('POST'), put: answer('PUT'), del: answer('DELETE'), calls: calls };
}

test('the versions of a draft are listed, newest first as the server gives them; ids are escaped', async function () {
  var versions = [{ id: 'v2', parent: 'v1', createdAt: 2, chars: 20 }, { id: 'v1', parent: null, createdAt: 1, chars: 10 }];
  var api = fakeApi({ 'GET /api/drafts/versions?id=S%201': [200, { versions: versions }] });
  assert.deepEqual(await History.versions(api, 'S 1'), { ok: true, versions: versions });
});

test('one version is read with its text and meta', async function () {
  var version = { id: 'v1', draftId: 'S1', createdAt: 1, title: 'T', text: '# T', meta: {} };
  var api = fakeApi({ 'GET /api/drafts/version?id=S1&version=v1': [200, { version: version }] });
  assert.deepEqual(await History.version(api, 'S1', 'v1'), { ok: true, version: version });
});

test('a version, or every version but the current one, is deleted', async function () {
  var api = fakeApi({
    'DELETE /api/drafts/version?id=S1&version=v1': [200, { deleted: 1 }],
    'DELETE /api/drafts/versions?id=S1': [200, { deleted: 4 }]
  });
  assert.deepEqual(await History.removeVersion(api, 'S1', 'v1'), { ok: true, deleted: 1 });
  assert.deepEqual(await History.removeOlder(api, 'S1'), { ok: true, deleted: 4 });
});

test('the retention setting is read and saved; null keeps everything', async function () {
  var api = fakeApi({
    'GET /api/settings/history': [200, { retentionDays: null }],
    'PUT /api/settings/history': [200, { retentionDays: 30 }]
  });
  assert.deepEqual(await History.retention(api), { ok: true, retentionDays: null });
  assert.deepEqual(await History.setRetention(api, 30), { ok: true, retentionDays: 30 });
  assert.deepEqual(api.calls[1].body, { retentionDays: 30 });
});

test('a failure says what happened; a 401 says the session ended', async function () {
  var api = fakeApi({
    'GET /api/drafts/versions?id=gone': [401, { error: 'not_signed_in' }],
    'DELETE /api/drafts/version?id=S1&version=v9': [409, { error: 'current_version' }],
    'GET /api/settings/history': [429, { error: 'too_many_requests' }],
    'PUT /api/settings/history': [400, { error: 'bad_retention' }],
    'GET /api/drafts/versions?id=odd': [500, null]
  });
  var signedOut = await History.versions(api, 'gone');
  assert.equal(signedOut.ok, false);
  assert.equal(signedOut.signedOut, true);
  assert.match(signedOut.message, /signed out/i);
  assert.match((await History.version(api, 'S1', 'nope')).message, /no longer on the server/);
  assert.match((await History.removeVersion(api, 'S1', 'v9')).message, /current version/);
  assert.match((await History.retention(api)).message, /Too many/);
  assert.match((await History.setRetention(api, 5)).message, /1 to 36500/);
  assert.match((await History.versions(api, 'odd')).message, /\(500\)/);
  assert.equal((await History.versions(api, 'odd')).signedOut, false);
});

test('a call that never reached the server says so', async function () {
  var api = { get: function () { return Promise.resolve({ status: 0, json: null }); } };
  assert.match((await History.versions(api, 'S1')).message, /Can’t reach drafti.ng’s server/);
});

test('an answer without the expected shape is a failure, not a crash', async function () {
  var api = fakeApi({ 'GET /api/drafts/versions?id=S1': [200, { other: true }] });
  assert.equal((await History.versions(api, 'S1')).ok, false);
});

test('rows label each version by day, time and length; the newest is the current one', function () {
  var now = new Date(2026, 11, 13, 15, 0);
  var rows = History.rows([
    { id: 'v4', createdAt: new Date(2026, 11, 13, 14, 5).getTime(), chars: 12345 },
    { id: 'v3', createdAt: new Date(2026, 11, 12, 9, 30).getTime(), chars: 1 },
    { id: 'v2', createdAt: new Date(2026, 10, 2, 23, 59).getTime(), chars: 999 },
    { id: 'v1', createdAt: new Date(2025, 0, 1, 0, 0).getTime(), chars: 1000000 }
  ], now);
  assert.deepEqual(rows.map(function (r) { return r.day; }), ['Today', 'Yesterday', '2 Nov', '1 Jan 2025']);
  assert.deepEqual(rows.map(function (r) { return r.time; }), ['14:05', '09:30', '23:59', '00:00']);
  assert.deepEqual(rows.map(function (r) { return r.current; }), [true, false, false, false]);
  assert.equal(rows[0].label, 'Today at 14:05 · 12,345 characters (current)');
  assert.equal(rows[1].label, 'Yesterday at 09:30 · 1 character');
  assert.equal(rows[3].label, '1 Jan 2025 at 00:00 · 1,000,000 characters');
  assert.equal(rows[0].id, 'v4');
  assert.deepEqual(History.rows([], now), []);
});

test('the comparison marks lines kept, taken out and put in', function () {
  var before = 'Title\n\nOne.\nTwo.\nThree.\n\nEnd.';
  var after = 'Title\n\nOne.\nTwo, better.\nThree.\nFour.\n\nEnd.';
  assert.deepEqual(History.diff(before, after), [
    { type: 'same', text: 'Title' },
    { type: 'same', text: '' },
    { type: 'same', text: 'One.' },
    { type: 'del', text: 'Two.' },
    { type: 'add', text: 'Two, better.' },
    { type: 'same', text: 'Three.' },
    { type: 'add', text: 'Four.' },
    { type: 'same', text: '' },
    { type: 'same', text: 'End.' }
  ]);
});

test('the comparison of the same text is all kept; of nothing with something, all put in', function () {
  assert.deepEqual(History.diff('a\nb', 'a\nb'), [{ type: 'same', text: 'a' }, { type: 'same', text: 'b' }]);
  assert.deepEqual(History.diff('', 'a'), [{ type: 'del', text: '' }, { type: 'add', text: 'a' }]);
  assert.deepEqual(History.diff('a\nb', 'a'), [{ type: 'same', text: 'a' }, { type: 'del', text: 'b' }]);
  assert.deepEqual(History.diff('x\ny', 'y\nx'), [{ type: 'del', text: 'x' }, { type: 'same', text: 'y' }, { type: 'add', text: 'x' }]);
  assert.deepEqual(History.diff(null, undefined), [{ type: 'same', text: '' }]);
});

test('two long texts that differ throughout are compared as taken out then put in, quickly', function () {
  var a = [];
  var b = [];
  for (var i = 0; i < 3000; i += 1) {
    a.push('old ' + i);
    b.push('new ' + i);
  }
  var started = Date.now();
  var out = History.diff(a.join('\n'), b.join('\n'));
  assert.ok(Date.now() - started < 1000);
  assert.equal(out.length, 6000);
  assert.deepEqual(out[0], { type: 'del', text: 'old 0' });
  assert.deepEqual(out[3000], { type: 'add', text: 'new 0' });
});

test('the retention a person types: empty keeps everything, else whole days from 1 to 36500', function () {
  assert.deepEqual(History.parseRetention(''), { ok: true, days: null });
  assert.deepEqual(History.parseRetention('  '), { ok: true, days: null });
  assert.deepEqual(History.parseRetention(undefined), { ok: true, days: null });
  assert.deepEqual(History.parseRetention(' 30 '), { ok: true, days: 30 });
  assert.deepEqual(History.parseRetention('36500'), { ok: true, days: 36500 });
  ['0', '36501', '2.5', 'ten', '-3', '1e3'].forEach(function (bad) {
    var r = History.parseRetention(bad);
    assert.equal(r.ok, false, bad);
    assert.match(r.message, /1 to 36500/);
  });
});

test('the retention is said in words', function () {
  assert.equal(History.retentionText(null), 'Every version is kept.');
  assert.equal(History.retentionText(1), 'Versions older than 1 day are deleted; each draft keeps its current one.');
  assert.equal(History.retentionText(30), 'Versions older than 30 days are deleted; each draft keeps its current one.');
});
