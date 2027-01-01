'use strict';

// The habit settings follow the account (issue #23, W12a; docs/adr/0017): signed in on the hosted app,
// Settings › Habits is kept with the account and every signed-in device follows it. Pure:
// the API client is passed in, so Node runs it all. Only the record's fields leave the page: never the
// look and feel, never another setting. In the page: goals-sync.e2e.test.js and
// goals-sync.journey.test.js.
var test = require('node:test');
var assert = require('node:assert/strict');
var GoalsSync = require('../src/goals-sync.js');

function fakeApi(routes) {
  var calls = [];
  function answer(method) {
    return function (route, body) {
      calls.push({ key: method + ' ' + route, body: body });
      var a = routes[method + ' ' + route] || [404, { error: 'not_found' }];
      return Promise.resolve({ status: a[0], json: a[1] });
    };
  }
  return { get: answer('GET'), put: answer('PUT'), calls: calls };
}

var GOALS = {
  dailyGoal: 500, goalBar: true, goalConfetti: false,
  chainCalendar: true, chainRestDays: [0, 6], chainFreezes: 1, chainBy: 'day', chainWeekDays: 5,
  sprints: false, nudge: true, nudgeAfter: 60,
  milestones: false, weeklyRecap: true, leftOff: false, leftOffChosen: true, starter: true
};

test('the record is its own fields only: never the look and feel, a key or another setting', function () {
  assert.deepEqual(GoalsSync.FIELDS.slice().sort(), Object.keys(GOALS).sort());
  var settings = Object.assign({ theme: 'dark', font: 'serif', apiKey: 'never', provider: 'anthropic', proofShelf: [] }, GOALS);
  var picked = GoalsSync.of(settings);
  assert.deepEqual(picked, GOALS);
  picked.chainRestDays.push(3);
  assert.deepEqual(settings.chainRestDays, [0, 6], 'a copy: changing what is sent never changes the settings');
  assert.deepEqual(GoalsSync.of(null), {});
});

test('a cut field the server would refuse takes a new writer\'s value; any it would accept is left as stored', function () {
  var fresh = require('../src/settings.js').defaults();
  var sound = Object.assign({}, GOALS, { chainRestDays: [6, 0, 3], chainFreezes: 0, chainBy: 'week', chainWeekDays: 7, milestones: true });
  var kept = JSON.parse(JSON.stringify(sound));
  GoalsSync.mend(kept, fresh);
  assert.deepEqual(kept, sound);
  var damaged = { dailyGoal: '500', goalBar: 'yes', goalConfetti: 1, chainCalendar: 'yes', chainRestDays: [1, 1], chainFreezes: '2', chainBy: 'month', chainWeekDays: 8, milestones: null, weeklyRecap: 1, nudgeAfter: 'x' };
  GoalsSync.mend(damaged, fresh);
  assert.deepEqual(damaged, {
    dailyGoal: 0, goalBar: false, goalConfetti: false, chainCalendar: false, chainRestDays: [0, 6], chainFreezes: 1, chainBy: 'day', chainWeekDays: 5, milestones: false, weeklyRecap: false, nudgeAfter: 'x'
  }, 'only the cut fields: the others have their own rules');
  [[100000, 100000], [100001, 0], [-1, 0], [2.5, 0]].forEach(function (pair) {
    var one = Object.assign({}, fresh, { dailyGoal: pair[0] });
    GoalsSync.mend(one, fresh);
    assert.equal(one.dailyGoal, pair[1], 'the server\'s ceiling');
  });
  [[7], [-1], 'mon'].forEach(function (days) {
    var one = Object.assign({}, fresh, { chainRestDays: days });
    GoalsSync.mend(one, fresh);
    assert.deepEqual(one.chainRestDays, [0, 6]);
  });
});

test('two sets of goals are the same when every field is', function () {
  assert.equal(GoalsSync.same(GOALS, Object.assign({}, GOALS)), true);
  assert.equal(GoalsSync.same(GOALS, Object.assign({}, GOALS, { dailyGoal: 501 })), false);
  assert.equal(GoalsSync.same(GOALS, Object.assign({}, GOALS, { chainRestDays: [0] })), false);
  assert.equal(GoalsSync.same(null, GOALS), false);
  assert.equal(GoalsSync.same(GOALS, null), false);
});

test('at sign-in the account\'s goals are applied here; with none kept, this device\'s go up', function () {
  assert.deepEqual(GoalsSync.atSignIn(GOALS, Object.assign({}, GOALS, { dailyGoal: 0 })), { apply: GOALS });
  assert.deepEqual(GoalsSync.atSignIn(GOALS, Object.assign({}, GOALS)), {}, 'already the same: nothing to do');
  assert.deepEqual(GoalsSync.atSignIn(null, GOALS), { send: GOALS });
  assert.deepEqual(GoalsSync.atSignIn(null, null), {});
});

test('what is applied from the account is only the goals\' fields it holds', function () {
  assert.deepEqual(GoalsSync.of({ dailyGoal: 800, goalBar: true, theme: 'light', chainRestDays: [1] }), { dailyGoal: 800, goalBar: true, chainRestDays: [1] });
});

test('reading: the account\'s goals, none, or a failure said plainly', async function () {
  var kept = fakeApi({ 'GET /api/settings/goals': [200, { goals: GOALS, updatedAt: 5 }] });
  assert.deepEqual(await GoalsSync.read(kept), { ok: true, goals: GOALS });
  var none = fakeApi({ 'GET /api/settings/goals': [200, { goals: null, updatedAt: null }] });
  assert.deepEqual(await GoalsSync.read(none), { ok: true, goals: null });
  var offline = await GoalsSync.read(fakeApi({ 'GET /api/settings/goals': [0, null] }));
  assert.equal(offline.ok, false);
  assert.equal(offline.signedOut, false);
  assert.match(offline.message, /Can’t reach drafti.ng’s server/);
  var out = await GoalsSync.read(fakeApi({ 'GET /api/settings/goals': [401, { error: 'not_signed_in' }] }));
  assert.equal(out.signedOut, true);
  assert.match(out.message, /signed out/);
  var refused = await GoalsSync.read(fakeApi({ 'GET /api/settings/goals': [500, { error: 'x' }] }));
  assert.equal(refused.signedOut, false);
  assert.match(refused.message, /couldn’t be kept/);
  var odd = await GoalsSync.read(fakeApi({ 'GET /api/settings/goals': [200, { what: 1 }] }));
  assert.equal(odd.ok, false);
});

test('saving sends the goals\' fields alone, wrapped as { goals }', async function () {
  var api = fakeApi({ 'PUT /api/settings/goals': [200, { goals: GOALS, updatedAt: 9 }] });
  var r = await GoalsSync.save(api, Object.assign({ theme: 'dark', apiKey: 'never' }, GOALS));
  assert.deepEqual(r, { ok: true, goals: GOALS });
  assert.deepEqual(api.calls, [{ key: 'PUT /api/settings/goals', body: { goals: GOALS } }]);
  var limited = await GoalsSync.save(fakeApi({ 'PUT /api/settings/goals': [429, { error: 'too_many_requests' }] }), GOALS);
  assert.equal(limited.ok, false);
});

test('the line in Habits: that they follow the account, or why they weren\'t kept', function () {
  assert.equal(GoalsSync.note(false, ''), '');
  assert.equal(GoalsSync.note(false, 'Something'), '', 'signed out, nothing is said');
  assert.match(GoalsSync.note(true, ''), /follow your account/);
  assert.equal(GoalsSync.note(true, 'Couldn’t.'), 'Couldn’t.');
});
