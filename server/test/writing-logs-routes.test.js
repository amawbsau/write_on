'use strict';

// The writing log API over HTTP, against a running server (issue #23, W12b; docs/adr/0017): each
// signed-in device sends its own log and reads every device's, so the page can add them up. In the
// export, deleted with the account, sealed at rest, resealed by rekey.js. The "security:" tests: one
// person never reads or changes another's logs, changes need this origin and X-Write-On, and nothing
// but a log is accepted or stored.
var test = require('node:test');
var assert = require('node:assert/strict');
var h = require('./helpers/server.js');

var call = h.call;
var ROUTE = '/api/writing-log';
var LAPTOP = 'laptop-0123456789';
var PHONE = 'phone-0123456789';

function log(words) {
  return { days: { '2026-12-14': { words: words, drafts: {} } }, celebrated: '' };
}

test('signed out, the writing log answers 401', async function () {
  var s = await h.server();
  try {
    assert.equal((await call(s, 'GET', ROUTE)).status, 401);
    var put = await call(s, 'PUT', ROUTE, { device: LAPTOP, log: log(1) });
    assert.equal(put.status, 401);
    assert.deepEqual(put.json, { error: 'not_signed_in' });
  } finally { await s.running.close(); }
});

test('each device sends its own log and reads every device\'s', async function () {
  var s = await h.server();
  try {
    var c = (await h.twoPeople(s)).bo;
    var none = await call(s, 'GET', ROUTE, undefined, { cookie: c });
    assert.equal(none.status, 200);
    assert.equal(none.headers['cache-control'], 'no-store');
    assert.deepEqual(none.json, { devices: [] });
    var saved = await call(s, 'PUT', ROUTE, { device: LAPTOP, log: log(300) }, { cookie: c });
    assert.equal(saved.status, 200);
    assert.deepEqual(saved.json.log, log(300));
    assert.equal(saved.json.device, LAPTOP);
    assert.equal(typeof saved.json.updatedAt, 'number');
    await call(s, 'PUT', ROUTE, { device: PHONE, log: log(200) }, { cookie: c });
    var both = (await call(s, 'GET', ROUTE, undefined, { cookie: c })).json.devices;
    assert.deepEqual(both.map(function (d) { return [d.device, d.log.days['2026-12-14'].words]; }).sort(), [[LAPTOP, 300], [PHONE, 200]]);
  } finally { await s.running.close(); }
});

test('anything but a device and its log is refused', async function () {
  var s = await h.server();
  try {
    var c = (await h.twoPeople(s)).bo;
    var bad = [
      [{}, 'bad_log'], [{ device: LAPTOP }, 'bad_log'], [{ device: LAPTOP, log: log(1), theme: 'dark' }, 'bad_log'],
      [{ device: LAPTOP, log: { days: {}, celebrated: '', apiKey: 'x' } }, 'bad_log'], [{ device: 'no', log: log(1) }, 'bad_device']
    ];
    for (var i = 0; i < bad.length; i += 1) {
      var res = await call(s, 'PUT', ROUTE, bad[i][0], { cookie: c });
      assert.equal(res.status, 400, JSON.stringify(bad[i][0]));
      assert.deepEqual(res.json, { error: bad[i][1] });
    }
    assert.deepEqual((await call(s, 'GET', ROUTE, undefined, { cookie: c })).json, { devices: [] });
  } finally { await s.running.close(); }
});

test('the logs are in the export, sealed at rest, and deleted with the account', async function () {
  var s = await h.server();
  try {
    var people = await h.twoPeople(s);
    var exported = await call(s, 'GET', '/api/account/export', undefined, { cookie: people.bo });
    assert.deepEqual(exported.json.writingLog, [], 'none kept, none exported');
    await call(s, 'PUT', ROUTE, { device: LAPTOP, log: log(86421) }, { cookie: people.bo });
    exported = await call(s, 'GET', '/api/account/export', undefined, { cookie: people.bo });
    assert.equal(exported.json.writingLog.length, 1);
    assert.equal(exported.json.writingLog[0].device, LAPTOP);
    assert.equal(exported.json.writingLog[0].log.days['2026-12-14'].words, 86421);
    var raw = require('node:fs').readFileSync(s.dbFile).toString('latin1');
    assert.equal(raw.indexOf('86421'), -1, 'sealed: the value isn\'t in the database file');
    assert.equal((await call(s, 'DELETE', '/api/account', { confirm: 'Writer' }, { cookie: people.bo })).status, 200);
    var store = require('../lib/db.js').openDatabase(s.dbFile);
    try {
      assert.equal(store.prepare('SELECT COUNT(*) AS n FROM writing_logs').get().n, 0);
    } finally { store.close(); }
  } finally { await s.running.close(); }
});

test('changes are limited per person: past the limit, 429 with Retry-After', async function () {
  var s = await h.server({ limits: { writingLog: { max: 2, windowMs: 60000 } } });
  try {
    var people = await h.twoPeople(s);
    var body = { device: LAPTOP, log: log(5) };
    assert.equal((await call(s, 'PUT', ROUTE, body, { cookie: people.bo })).status, 200);
    assert.equal((await call(s, 'PUT', ROUTE, body, { cookie: people.bo })).status, 200);
    var third = await call(s, 'PUT', ROUTE, body, { cookie: people.bo });
    assert.equal(third.status, 429);
    assert.ok(Number(third.headers['retry-after']) > 0);
    assert.equal((await call(s, 'PUT', ROUTE, body, { cookie: people.ada })).status, 200, 'another person has their own limit');
    assert.equal((await call(s, 'GET', ROUTE, undefined, { cookie: people.bo })).status, 200, 'reading isn\'t limited');
  } finally { await s.running.close(); }
});

test('security: one person never reads or changes another\'s logs, even from the same device id', async function () {
  var s = await h.server();
  try {
    var people = await h.twoPeople(s);
    await call(s, 'PUT', ROUTE, { device: LAPTOP, log: log(111) }, { cookie: people.ada });
    assert.deepEqual((await call(s, 'GET', ROUTE, undefined, { cookie: people.bo })).json, { devices: [] });
    await call(s, 'PUT', ROUTE, { device: LAPTOP, log: log(222) }, { cookie: people.bo });
    var ada = (await call(s, 'GET', ROUTE, undefined, { cookie: people.ada })).json.devices;
    assert.deepEqual(ada.map(function (d) { return d.log.days['2026-12-14'].words; }), [111]);
  } finally { await s.running.close(); }
});

test('security: a change without this origin and X-Write-On is refused and changes nothing', async function () {
  var s = await h.server();
  try {
    var c = (await h.twoPeople(s)).ada;
    var attempts = [{ crossSite: true }, { crossSite: true, headers: { Origin: 'https://evil.example', 'X-Write-On': '1' } }, { crossSite: true, headers: { Origin: h.ORIGIN } }];
    for (var i = 0; i < attempts.length; i += 1) {
      var res = await call(s, 'PUT', ROUTE, { device: LAPTOP, log: log(1) }, Object.assign({ cookie: c }, attempts[i]));
      assert.equal(res.status, 403);
    }
    assert.deepEqual((await call(s, 'GET', ROUTE, undefined, { cookie: c })).json, { devices: [] });
  } finally { await s.running.close(); }
});

test('security: nothing else rides along, and none is stored or logged', async function () {
  var s = await h.server();
  try {
    var c = (await h.twoPeople(s)).ada;
    var key = 'sk-ant-' + require('node:crypto').randomBytes(16).toString('hex');
    var res = await call(s, 'PUT', ROUTE, { device: LAPTOP, log: Object.assign({ apiKey: key }, log(1)) }, { cookie: c });
    assert.equal(res.status, 400);
    assert.deepEqual((await call(s, 'GET', ROUTE, undefined, { cookie: c })).json, { devices: [] });
    var raw = require('node:fs').readFileSync(s.dbFile).toString('latin1');
    assert.equal(raw.indexOf(key), -1);
    assert.equal(s.lines.join('\n').indexOf(key), -1);
  } finally { await s.running.close(); }
});
