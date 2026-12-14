'use strict';

// The Goals & habits API over HTTP, against a running server (issue #23, W12a; docs/adr/0017): a
// signed-in person's goals, kept with the account so every signed-in device follows them. In the
// export, deleted with the account, sealed at rest. The "security:" tests: one person never reads
// or changes another's goals, changes need this origin and X-Write-On, and nothing but the goals'
// fields is accepted or stored.
var test = require('node:test');
var assert = require('node:assert/strict');
var h = require('./helpers/server.js');

var call = h.call;
var ROUTE = '/api/settings/goals';
var SET = {
  dailyGoal: 750, goalBar: true, goalConfetti: false,
  chainCalendar: true, chainRestDays: [0], chainFreezes: 1, chainBy: 'day', chainWeekDays: 5,
  sprints: true, nudge: false, nudgeAfter: 60,
  milestones: true, weeklyRecap: false, leftOff: true, starter: true
};

test('signed out, the goals answer 401', async function () {
  var s = await h.server();
  try {
    assert.equal((await call(s, 'GET', ROUTE)).status, 401);
    var put = await call(s, 'PUT', ROUTE, { goals: SET });
    assert.equal(put.status, 401);
    assert.deepEqual(put.json, { error: 'not_signed_in' });
  } finally { await s.running.close(); }
});

test('a writer keeps their goals, reads them back and changes them', async function () {
  var s = await h.server();
  try {
    var c = (await h.twoPeople(s)).bo;
    var none = await call(s, 'GET', ROUTE, undefined, { cookie: c });
    assert.equal(none.status, 200);
    assert.equal(none.headers['cache-control'], 'no-store');
    assert.deepEqual(none.json, { goals: null, updatedAt: null });
    var saved = await call(s, 'PUT', ROUTE, { goals: SET }, { cookie: c });
    assert.equal(saved.status, 200);
    assert.deepEqual(saved.json.goals, SET);
    assert.equal(typeof saved.json.updatedAt, 'number');
    assert.deepEqual((await call(s, 'GET', ROUTE, undefined, { cookie: c })).json, saved.json);
    var changed = Object.assign({}, SET, { dailyGoal: 0, goalBar: false });
    assert.deepEqual((await call(s, 'PUT', ROUTE, { goals: changed }, { cookie: c })).json.goals, changed);
    assert.deepEqual((await call(s, 'GET', ROUTE, undefined, { cookie: c })).json.goals, changed);
  } finally { await s.running.close(); }
});

test('anything but the goals is refused: other fields, other settings, bad values', async function () {
  var s = await h.server();
  try {
    var c = (await h.twoPeople(s)).bo;
    var bad = [{}, { goals: null }, { goals: SET, theme: 'dark' }, { goals: { theme: 'dark' } }, { goals: { dailyGoal: -5 } }, { goals: { nudgeAfter: 7 } }];
    for (var i = 0; i < bad.length; i += 1) {
      var res = await call(s, 'PUT', ROUTE, bad[i], { cookie: c });
      assert.equal(res.status, 400, JSON.stringify(bad[i]));
      assert.deepEqual(res.json, { error: 'bad_goals' });
    }
    assert.equal((await call(s, 'GET', ROUTE, undefined, { cookie: c })).json.goals, null);
  } finally { await s.running.close(); }
});

test('the goals are in the export, sealed at rest, and deleted with the account', async function () {
  var s = await h.server();
  try {
    var people = await h.twoPeople(s);
    var exported = await call(s, 'GET', '/api/account/export', undefined, { cookie: people.bo });
    assert.equal(exported.json.goals, null, 'none kept, none exported');
    await call(s, 'PUT', ROUTE, { goals: Object.assign({}, SET, { dailyGoal: 86421 }) }, { cookie: people.bo });
    exported = await call(s, 'GET', '/api/account/export', undefined, { cookie: people.bo });
    assert.equal(exported.json.goals.goals.dailyGoal, 86421);
    assert.equal(typeof exported.json.goals.updatedAt, 'number');
    var raw = require('node:fs').readFileSync(s.dbFile).toString('latin1');
    assert.equal(raw.indexOf('86421'), -1, 'sealed: the value isn\'t in the database file');
    assert.equal((await call(s, 'DELETE', '/api/account', { confirm: 'Writer' }, { cookie: people.bo })).status, 200);
    var store = require('../lib/db.js').openDatabase(s.dbFile);
    try {
      assert.equal(store.prepare('SELECT COUNT(*) AS n FROM goals').get().n, 0);
    } finally { store.close(); }
  } finally { await s.running.close(); }
});

test('changes are limited per person: past the limit, 429 with Retry-After', async function () {
  var s = await h.server({ limits: { goals: { max: 2, windowMs: 60000 } } });
  try {
    var people = await h.twoPeople(s);
    var body = { goals: SET };
    assert.equal((await call(s, 'PUT', ROUTE, body, { cookie: people.bo })).status, 200);
    assert.equal((await call(s, 'PUT', ROUTE, body, { cookie: people.bo })).status, 200);
    var third = await call(s, 'PUT', ROUTE, body, { cookie: people.bo });
    assert.equal(third.status, 429);
    assert.ok(Number(third.headers['retry-after']) > 0);
    assert.equal((await call(s, 'PUT', ROUTE, body, { cookie: people.ada })).status, 200, 'another person has their own limit');
    assert.equal((await call(s, 'GET', ROUTE, undefined, { cookie: people.bo })).status, 200, 'reading isn\'t limited');
  } finally { await s.running.close(); }
});

test('security: one person never reads or changes another\'s goals', async function () {
  var s = await h.server();
  try {
    var people = await h.twoPeople(s);
    await call(s, 'PUT', ROUTE, { goals: { dailyGoal: 111 } }, { cookie: people.ada });
    assert.equal((await call(s, 'GET', ROUTE, undefined, { cookie: people.bo })).json.goals, null);
    await call(s, 'PUT', ROUTE, { goals: { dailyGoal: 222 } }, { cookie: people.bo });
    assert.deepEqual((await call(s, 'GET', ROUTE, undefined, { cookie: people.ada })).json.goals, { dailyGoal: 111 });
  } finally { await s.running.close(); }
});

test('security: a change without this origin and X-Write-On is refused and changes nothing', async function () {
  var s = await h.server();
  try {
    var c = (await h.twoPeople(s)).ada;
    var attempts = [{ crossSite: true }, { crossSite: true, headers: { Origin: 'https://evil.example', 'X-Write-On': '1' } }, { crossSite: true, headers: { Origin: h.ORIGIN } }];
    for (var i = 0; i < attempts.length; i += 1) {
      var res = await call(s, 'PUT', ROUTE, { goals: SET }, Object.assign({ cookie: c }, attempts[i]));
      assert.equal(res.status, 403);
    }
    assert.equal((await call(s, 'GET', ROUTE, undefined, { cookie: c })).json.goals, null);
  } finally { await s.running.close(); }
});

test('security: no other setting rides along, and none is stored or logged', async function () {
  var s = await h.server();
  try {
    var c = (await h.twoPeople(s)).ada;
    var key = 'sk-ant-' + require('node:crypto').randomBytes(16).toString('hex');
    var res = await call(s, 'PUT', ROUTE, { goals: Object.assign({ apiKey: key }, SET) }, { cookie: c });
    assert.equal(res.status, 400);
    assert.equal((await call(s, 'GET', ROUTE, undefined, { cookie: c })).json.goals, null);
    var raw = require('node:fs').readFileSync(s.dbFile).toString('latin1');
    assert.equal(raw.indexOf(key), -1);
    assert.equal(s.lines.join('\n').indexOf(key), -1);
  } finally { await s.running.close(); }
});
