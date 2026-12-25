'use strict';

// The writing log on the server (issue #23, W12b; docs/adr/0017): each device's words per day, kept
// per person and device so every signed-in device can add them up. Sealed at rest under the drafts
// keys, as the goals and the shelves are, checked as the page's own log is read (src/writing-log.js),
// at most 400 days a device, and resealed after a key rotation. HTTP and the rule that one person
// never reaches another's logs are in writing-logs-routes.test.js.
var test = require('node:test');
var assert = require('node:assert/strict');
var crypto = require('node:crypto');
var openDatabase = require('../lib/db.js').openDatabase;
var encryption = require('../lib/encryption.js');
var logsLib = require('../lib/writing-logs.js');

var createWritingLogs = logsLib.createWritingLogs;

function newKey(id) {
  return id + ':' + crypto.randomBytes(32).toString('base64');
}

function setup(spec, options) {
  var db = openDatabase(':memory:');
  db.createUser({ id: 'ada', name: 'Ada', admin: false, now: 1 });
  db.createUser({ id: 'bo', name: 'Bo', admin: false, now: 1 });
  var time = { now: 1000 };
  var keys = encryption.parseKeys(spec || newKey('k1'));
  var opts = Object.assign({ db: db, keys: keys, clock: function () { return time.now; } }, options);
  return { db: db, time: time, logs: createWritingLogs(opts) };
}

var LAPTOP = 'laptop-0123456789';
var PHONE = 'phone-0123456789';
var LOG = {
  days: {
    '2026-12-13': { words: 300, drafts: { abcDEF_123: 300 }, goal: 500 },
    '2026-12-14': { words: 120, drafts: {}, sprints: [{ minutes: 15, words: 120, endedAt: 1765700000000 }] }
  },
  celebrated: '2026-12-13',
  recapShown: '2026-12-14'
};

function rejects(fn, status, code) {
  assert.throws(fn, function (err) {
    assert.equal(err.status, status);
    assert.equal(err.code, code);
    return true;
  });
}

test('with nothing saved, a person has no devices\' logs', function () {
  var s = setup();
  assert.deepEqual(s.logs.read('ada'), { devices: [] });
});

test('each device keeps its own log; a save replaces that device\'s and reads back with the others', function () {
  var s = setup();
  assert.deepEqual(s.logs.save('ada', LAPTOP, LOG), { device: LAPTOP, log: LOG, updatedAt: 1000 });
  s.time.now = 2000;
  var phone = { days: { '2026-12-14': { words: 200, drafts: {} } }, celebrated: '' };
  s.logs.save('ada', PHONE, phone);
  assert.deepEqual(s.logs.read('ada'), { devices: [
    { device: LAPTOP, log: LOG, updatedAt: 1000 },
    { device: PHONE, log: phone, updatedAt: 2000 }
  ] });
  s.time.now = 3000;
  var more = { days: { '2026-12-14': { words: 450, drafts: {} } }, celebrated: '' };
  s.logs.save('ada', LAPTOP, more);
  assert.deepEqual(s.logs.read('ada').devices.map(function (d) { return [d.device, d.log.days['2026-12-14'].words, d.updatedAt]; }),
    [[PHONE, 200, 2000], [LAPTOP, 450, 3000]], 'the laptop\'s log replaced, the phone\'s kept; the least recently saved first');
  assert.deepEqual(s.logs.read('bo'), { devices: [] }, 'one person\'s logs are theirs alone');
});

test('only a log as the page keeps it, from a device id, is accepted', function () {
  var s = setup();
  var day = function (d) { return { days: { '2026-12-14': d }, celebrated: '' }; };
  var bad = [
    undefined, null, [], 'log', {}, { days: {} }, { days: [], celebrated: '' }, { days: {}, celebrated: 'today' },
    { days: {}, celebrated: '', theme: 'dark' }, { days: {}, celebrated: '', recapShown: 7 },
    { days: { '14/12/2026': { words: 1, drafts: {} } }, celebrated: '' },
    day(null), day({ words: -1, drafts: {} }), day({ words: 1.5, drafts: {} }), day({ words: '3', drafts: {} }),
    day({ words: 1 }), day({ words: 1, drafts: [] }), day({ words: 1, drafts: { 'a b': 1 } }), day({ words: 1, drafts: { a: 0 } }),
    day({ words: 1, drafts: {}, note: 'x' }), day({ words: 1, drafts: {}, goal: -1 }), day({ words: 1, drafts: {}, goal: 100001 }),
    day({ words: 1, drafts: {}, sprints: {} }), day({ words: 1, drafts: {}, sprints: [{ minutes: 91, words: 1, endedAt: 1 }] }),
    day({ words: 1, drafts: {}, sprints: [{ minutes: 5, words: 1, endedAt: 1, text: 'x' }] })
  ];
  bad.forEach(function (log) {
    rejects(function () { s.logs.save('ada', LAPTOP, log); }, 400, 'bad_log');
  });
  ['', 'short', 'has space 12345', 'x'.repeat(65), 7, null].forEach(function (device) {
    rejects(function () { s.logs.save('ada', device, LOG); }, 400, 'bad_device');
  });
  assert.deepEqual(s.logs.read('ada'), { devices: [] }, 'nothing was saved');
});

test('a 90-minute sprint is kept, beside the day\'s shorter ones (T1, ADR 0072)', function () {
  var s = setup();
  var log = { days: { '2026-12-25': { words: 900, drafts: {}, sprints: [{ minutes: 45, words: 300, endedAt: 1 }, { minutes: 90, words: 600, endedAt: 2 }] } }, celebrated: '' };
  s.logs.save('ada', LAPTOP, log);
  assert.deepEqual(s.logs.read('ada').devices[0].log, log);
});

test('at most 400 days a device, 200 drafts and 100 sprints a day', function () {
  var s = setup();
  var many = function (n, make) { var o = {}; for (var i = 0; i < n; i += 1) make(o, i); return o; };
  var date = function (i) { return new Date(Date.UTC(2020, 0, 1) + i * 86400000).toISOString().slice(0, 10); };
  var days = many(400, function (o, i) { o[date(i)] = { words: 1, drafts: {} }; });
  assert.equal(Object.keys(s.logs.save('ada', LAPTOP, { days: days, celebrated: '' }).log.days).length, 400);
  days[date(400)] = { words: 1, drafts: {} };
  rejects(function () { s.logs.save('ada', LAPTOP, { days: days, celebrated: '' }); }, 400, 'bad_log');
  var drafts = many(201, function (o, i) { o['d' + i] = 1; });
  rejects(function () { s.logs.save('ada', LAPTOP, { days: { '2026-12-14': { words: 1, drafts: drafts } }, celebrated: '' }); }, 400, 'bad_log');
  var sprints = [];
  for (var i = 0; i < 101; i += 1) sprints.push({ minutes: 5, words: 1, endedAt: i + 1 });
  rejects(function () { s.logs.save('ada', LAPTOP, { days: { '2026-12-14': { words: 1, drafts: {}, sprints: sprints } }, celebrated: '' }); }, 400, 'bad_log');
});

test('a person keeps at most so many devices; a known device still saves', function () {
  var s = setup(null, { maxDevices: 2 });
  s.logs.save('ada', LAPTOP, LOG);
  s.logs.save('ada', PHONE, LOG);
  rejects(function () { s.logs.save('ada', 'tablet-0123456789', LOG); }, 409, 'too_many_devices');
  assert.equal(s.logs.save('ada', PHONE, LOG).device, PHONE);
  assert.equal(s.logs.save('bo', 'tablet-0123456789', LOG).device, 'tablet-0123456789', 'counted per person');
});

test('the logs are sealed at rest, bound to their owner and device, and deleted with them', function () {
  var s = setup();
  s.logs.save('ada', LAPTOP, { days: { '2026-12-14': { words: 98765, drafts: {} } }, celebrated: '' });
  var row = s.db.prepare('SELECT * FROM writing_logs').get();
  var raw = Buffer.from(row.body).toString('utf8');
  assert.equal(raw.indexOf('98765'), -1, 'no plain value in the database');
  assert.equal(raw.indexOf('2026-12-14'), -1);
  assert.equal(row.key_id, 'k1');
  s.db.prepare("UPDATE writing_logs SET device = 'other-0123456789'").run();
  assert.throws(function () { s.logs.read('ada'); }, 'moved to another device, it won\'t open');
  s.db.prepare('UPDATE writing_logs SET device = ?').run(LAPTOP);
  s.db.prepare("UPDATE writing_logs SET user_id = 'bo'").run();
  assert.throws(function () { s.logs.read('bo'); }, 'moved to another person, it won\'t open');
  s.db.prepare("UPDATE writing_logs SET user_id = 'ada'").run();
  s.db.prepare("DELETE FROM users WHERE id = 'ada'").run();
  assert.equal(s.db.prepare('SELECT COUNT(*) AS n FROM writing_logs').get().n, 0);
});

test('after a key rotation the logs are resealed under the new key, a batch at a time', function () {
  var oldKey = newKey('k1');
  var s = setup(oldKey);
  s.logs.save('ada', LAPTOP, LOG);
  s.logs.save('bo', PHONE, LOG);
  var rotated = createWritingLogs({ db: s.db, keys: encryption.parseKeys(newKey('k2') + ',' + oldKey) });
  assert.deepEqual(rotated.reseal(1), { resealed: 1, remaining: 1 });
  assert.deepEqual(rotated.reseal(), { resealed: 1, remaining: 0 });
  assert.deepEqual(s.db.prepare('SELECT DISTINCT key_id FROM writing_logs').all().map(function (r) { return r.key_id; }), ['k2']);
  assert.deepEqual(rotated.read('ada').devices[0].log, LOG);
});
