'use strict';

// The writing log added up across devices (issue #23, W12b; docs/adr/0017): each device writes and
// sends only its own log; the page shows every device's added up, so nothing is counted twice.
var test = require('node:test');
var assert = require('node:assert/strict');
var LogSync = require('../src/log-sync.js');

function day(words, drafts, extra) {
  return Object.assign({ words: words, drafts: drafts || {} }, extra);
}

function log(days, extra) {
  return Object.assign({ days: days, celebrated: '' }, extra);
}

test('two devices\' days are added up: words and each draft\'s words', function () {
  var own = log({ '2026-12-14': day(300, { a: 300 }) });
  var phone = log({ '2026-12-14': day(200, { a: 150, b: 50 }) });
  var merged = LogSync.merge(own, [{ device: 'phone-1234', log: phone, updatedAt: 5 }]);
  assert.deepEqual(merged.days['2026-12-14'], day(500, { a: 450, b: 50 }));
  assert.deepEqual(own.days['2026-12-14'], day(300, { a: 300 }), 'this device\'s own log is untouched');
});

test('a day written on one device only is kept as it is', function () {
  var own = log({ '2026-12-13': day(40) });
  var merged = LogSync.merge(own, [{ device: 'phone-1234', log: log({ '2026-12-14': day(60) }), updatedAt: 5 }]);
  assert.deepEqual(merged.days, { '2026-12-13': day(40), '2026-12-14': day(60) });
});

test('sprints from every device, in the order they ended', function () {
  var s1 = { minutes: 10, words: 100, endedAt: 300 };
  var s2 = { minutes: 15, words: 90, endedAt: 100 };
  var s3 = { minutes: 5, words: 20, endedAt: 200 };
  var own = log({ '2026-12-14': day(100, {}, { sprints: [s1] }) });
  var phone = log({ '2026-12-14': day(110, {}, { sprints: [s2, s3] }) });
  var merged = LogSync.merge(own, [{ device: 'phone-1234', log: phone, updatedAt: 5 }]);
  assert.deepEqual(merged.days['2026-12-14'].sprints, [s2, s3, s1]);
  assert.equal('sprints' in LogSync.merge(log({ x: day(1) }), []).days.x, false, 'no sprints, no list');
});

test('the day\'s goal comes from the device that saved last, this one counting as the latest', function () {
  var older = { device: 'tablet-1234', log: log({ d: day(1, {}, { goal: 300 }) }), updatedAt: 1 };
  var newer = { device: 'phone-1234', log: log({ d: day(1, {}, { goal: 500 }) }), updatedAt: 9 };
  assert.equal(LogSync.merge(log({ d: day(1) }), [newer, older]).days.d.goal, 500);
  assert.equal(LogSync.merge(log({ d: day(1, {}, { goal: 0 }) }), [newer, older]).days.d.goal, 0, 'this device\'s stamp wins');
  assert.equal('goal' in LogSync.merge(log({ d: day(1) }), []).days.d, false, 'none stamped, none shown');
});

test('celebrated and the recap shown: the latest of any device', function () {
  var own = log({}, { celebrated: '2026-12-13' });
  var phone = log({}, { celebrated: '2026-12-14', recapShown: '2026-12-14' });
  var merged = LogSync.merge(own, [{ device: 'phone-1234', log: phone, updatedAt: 5 }]);
  assert.equal(merged.celebrated, '2026-12-14');
  assert.equal(merged.recapShown, '2026-12-14');
  assert.equal('recapShown' in LogSync.merge(own, []), false);
  assert.equal(LogSync.merge(log({}, { celebrated: '2026-12-15' }), [{ device: 'p-12345678', log: phone, updatedAt: 1 }]).celebrated, '2026-12-15');
});

test('the same device merged twice counts once: its latest log', function () {
  var own = log({ d: day(10) });
  var first = { device: 'phone-1234', log: log({ d: day(5) }), updatedAt: 1 };
  var later = { device: 'phone-1234', log: log({ d: day(7) }), updatedAt: 2 };
  assert.equal(LogSync.merge(own, [first, later, first]).days.d.words, 17);
  var once = LogSync.merge(own, [later]);
  assert.deepEqual(LogSync.merge(own, [later, later]), once);
});

test('what is sent: the server\'s draft ids, drafts not yet synced left out, the last 400 days', function () {
  var days = {};
  for (var i = 0; i < 405; i += 1) days[new Date(Date.UTC(2025, 0, 1) + i * 86400000).toISOString().slice(0, 10)] = day(1);
  days['2026-12-14'] = day(70, { local1: 50, local2: 20 }, { goal: 500 });
  var out = LogSync.outgoing(log(days, { celebrated: '2026-12-14', recapShown: '2026-12-14' }), { local1: 'SrvA' });
  assert.equal(Object.keys(out.days).length, 400);
  assert.equal('2025-01-01' in out.days, false, 'the oldest days left out');
  assert.deepEqual(out.days['2026-12-14'], day(70, { SrvA: 50 }, { goal: 500 }), 'the day keeps its words; an unsynced draft\'s count is left out');
  assert.equal(out.celebrated, '2026-12-14');
  assert.equal(out.recapShown, '2026-12-14');
  assert.equal('recapShown' in LogSync.outgoing(log({}), {}), false);
});

test('what comes in: this device\'s own left out, the server\'s draft ids read as this device\'s', function () {
  var devices = [
    { device: 'me-12345678', log: log({ d: day(9) }), updatedAt: 1 },
    { device: 'phone-1234', log: log({ d: day(5, { SrvA: 3, SrvZ: 2 }) }), updatedAt: 2 }
  ];
  var got = LogSync.incoming(devices, 'me-12345678', { local1: 'SrvA' });
  assert.equal(got.length, 1);
  assert.equal(got[0].device, 'phone-1234');
  assert.deepEqual(got[0].log.days.d.drafts, { local1: 3, SrvZ: 2 }, 'a draft not here keeps the server\'s id');
});

test('the map from this device\'s draft ids to the server\'s, from the sync book', function () {
  assert.deepEqual(LogSync.mapOf({ map: { a: { id: 'S1', head: 'h' }, b: { id: 'S2' } }, gone: [] }), { a: 'S1', b: 'S2' });
  assert.deepEqual(LogSync.mapOf(null), {});
});

test('a device id: the one kept here, or a new random one', function () {
  var bytes = new Uint8Array(16).map(function (_, i) { return i * 17; });
  var made = LogSync.deviceId(null, bytes);
  assert.match(made, /^[a-z0-9]{16}$/);
  assert.equal(LogSync.deviceId(made, new Uint8Array(16)), made, 'kept');
  assert.notEqual(LogSync.deviceId('bad id!', bytes), 'bad id!', 'a damaged one is replaced');
});

test('read and save: the routes, the answers and the failures', async function () {
  var calls = [];
  function api(status, json) {
    var reply = function (method, path, body) { calls.push([method, path, body]); return Promise.resolve({ status: status, json: json }); };
    return { get: function (p) { return reply('GET', p); }, put: function (p, b) { return reply('PUT', p, b); } };
  }
  var devices = [{ device: 'phone-1234', log: log({}), updatedAt: 1 }];
  assert.deepEqual(await LogSync.read(api(200, { devices: devices })), { ok: true, devices: devices });
  assert.deepEqual(await LogSync.save(api(200, { device: 'me-12345678', log: log({}), updatedAt: 3 }), 'me-12345678', log({})), { ok: true, devices: null });
  assert.deepEqual(calls, [['GET', '/api/writing-log', undefined], ['PUT', '/api/writing-log', { device: 'me-12345678', log: log({}) }]]);
  assert.deepEqual(await LogSync.read(api(0, null)), { ok: false, status: 0, signedOut: false });
  assert.deepEqual(await LogSync.read(api(401, { error: 'not_signed_in' })), { ok: false, status: 401, signedOut: true });
  assert.deepEqual(await LogSync.read(api(200, {})), { ok: false, status: 200, signedOut: false });
});

test('the daily goal\'s note: this device only, unless signed in on the hosted app', function () {
  assert.match(LogSync.goalNote(false), /Kept on this device only\.$/);
  assert.match(LogSync.goalNote(true), /added up across every device you sign in on/);
  assert.doesNotMatch(LogSync.goalNote(true), /this device only/);
});
