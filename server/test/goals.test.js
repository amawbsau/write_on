'use strict';

// Goals & habits on the server (issue #23, W12a; docs/adr/0017): the daily goal, the chain's
// settings, sprints, the nudge, milestones, the recap, where you left off and the starter, kept per
// person as one record so every signed-in device follows it. Sealed at rest under the drafts keys,
// as the shelves are (ADR 0014), checked as the page's normalisers check them, the last save
// winning, and resealed after a key rotation. HTTP and the rule that one person never reaches
// another's goals are in goals-routes.test.js.
var test = require('node:test');
var assert = require('node:assert/strict');
var crypto = require('node:crypto');
var openDatabase = require('../lib/db.js').openDatabase;
var encryption = require('../lib/encryption.js');
var goalsLib = require('../lib/goals.js');

var createGoals = goalsLib.createGoals;

function newKey(id) {
  return id + ':' + crypto.randomBytes(32).toString('base64');
}

function setup(spec) {
  var db = openDatabase(':memory:');
  db.createUser({ id: 'ada', name: 'Ada', admin: false, now: 1 });
  db.createUser({ id: 'bo', name: 'Bo', admin: false, now: 1 });
  var time = { now: 1000 };
  var keys = encryption.parseKeys(spec || newKey('k1'));
  return { db: db, time: time, goals: createGoals({ db: db, keys: keys, clock: function () { return time.now; } }) };
}

var SET = {
  dailyGoal: 750, goalBar: true, goalConfetti: true,
  chainCalendar: true, chainRestDays: [0, 6], chainFreezes: 2, chainBy: 'week', chainWeekDays: 4,
  sprints: true, nudge: true, nudgeAfter: 120,
  milestones: true, weeklyRecap: true, leftOff: true, leftOffChosen: true, starter: false
};

function rejects(fn, status, code) {
  assert.throws(fn, function (err) {
    assert.equal(err.status, status);
    assert.equal(err.code, code);
    return true;
  });
}

test('the fields are the page\'s Goals & habits, and nothing else', function () {
  assert.deepEqual(goalsLib.FIELDS.slice().sort(), Object.keys(SET).sort());
});

test('with nothing saved, a person\'s goals read as none', function () {
  var s = setup();
  assert.deepEqual(s.goals.read('ada'), { goals: null, updatedAt: null });
});

test('a save replaces the goals whole and reads back; the last save wins', function () {
  var s = setup();
  assert.deepEqual(s.goals.save('ada', SET), { goals: SET, updatedAt: 1000 });
  assert.deepEqual(s.goals.read('ada'), { goals: SET, updatedAt: 1000 });
  s.time.now = 2000;
  var off = Object.assign({}, SET, { dailyGoal: 0, goalBar: false, chainRestDays: [] });
  assert.deepEqual(s.goals.save('ada', off), { goals: off, updatedAt: 2000 });
  assert.deepEqual(s.goals.read('ada').goals, off);
  assert.equal(s.goals.read('bo').goals, null, 'one person\'s goals are theirs alone');
});

test('a save with some fields keeps only those: the page applies what it gets', function () {
  var s = setup();
  assert.deepEqual(s.goals.save('ada', { dailyGoal: 300 }).goals, { dailyGoal: 300 });
});

test('only the known fields, with the values the page itself would keep', function () {
  var s = setup();
  var bad = [
    [undefined, 'bad_goals'], [null, 'bad_goals'], [[], 'bad_goals'], ['goals', 'bad_goals'],
    [{ theme: 'dark' }, 'bad_goals'], [{ dailyGoal: 300, apiKey: 'sk-x' }, 'bad_goals'],
    [{ dailyGoal: -1 }, 'bad_goals'], [{ dailyGoal: 100001 }, 'bad_goals'], [{ dailyGoal: 1.5 }, 'bad_goals'], [{ dailyGoal: '300' }, 'bad_goals'],
    [{ goalBar: 'yes' }, 'bad_goals'], [{ starter: 1 }, 'bad_goals'], [{ leftOff: null }, 'bad_goals'], [{ leftOffChosen: 'yes' }, 'bad_goals'],
    [{ chainRestDays: 'weekends' }, 'bad_goals'], [{ chainRestDays: [7] }, 'bad_goals'], [{ chainRestDays: [1, 1] }, 'bad_goals'], [{ chainRestDays: ['0'] }, 'bad_goals'],
    [{ chainFreezes: 3 }, 'bad_goals'], [{ chainFreezes: -1 }, 'bad_goals'],
    [{ chainBy: 'month' }, 'bad_goals'], [{ chainWeekDays: 0 }, 'bad_goals'], [{ chainWeekDays: 8 }, 'bad_goals'],
    [{ nudgeAfter: 45 }, 'bad_goals'], [{ nudgeAfter: '60' }, 'bad_goals']
  ];
  bad.forEach(function (pair) {
    rejects(function () { s.goals.save('ada', pair[0]); }, 400, pair[1]);
  });
  assert.equal(s.goals.read('ada').goals, null, 'nothing was saved');
  var edges = { dailyGoal: 100000, chainRestDays: [0, 1, 2, 3, 4, 5, 6], chainFreezes: 0, chainWeekDays: 7, nudgeAfter: 30, chainBy: 'day' };
  assert.deepEqual(s.goals.save('ada', edges).goals, edges);
});

test('the goals are sealed at rest, bound to their owner, and deleted with them', function () {
  var s = setup();
  s.goals.save('ada', Object.assign({}, SET, { dailyGoal: 98765 }));
  var row = s.db.prepare('SELECT * FROM goals').get();
  var raw = Buffer.from(row.body).toString('utf8');
  assert.equal(raw.indexOf('98765'), -1, 'no plain value in the database');
  assert.equal(raw.indexOf('chainBy'), -1);
  assert.equal(row.key_id, 'k1');
  s.db.prepare("UPDATE goals SET user_id = 'bo'").run();
  assert.throws(function () { s.goals.read('bo'); }, 'moved to another person, it won\'t open');
  s.db.prepare("UPDATE goals SET user_id = 'ada'").run();
  s.db.prepare("DELETE FROM users WHERE id = 'ada'").run();
  assert.equal(s.db.prepare('SELECT COUNT(*) AS n FROM goals').get().n, 0);
});

test('after a key rotation the goals are resealed under the new key, a batch at a time', function () {
  var oldKey = newKey('k1');
  var s = setup(oldKey);
  s.goals.save('ada', SET);
  s.goals.save('bo', { dailyGoal: 200 });
  var rotated = createGoals({ db: s.db, keys: encryption.parseKeys(newKey('k2') + ',' + oldKey) });
  assert.deepEqual(rotated.reseal(1), { resealed: 1, remaining: 1 });
  assert.deepEqual(rotated.reseal(), { resealed: 1, remaining: 0 });
  assert.deepEqual(s.db.prepare('SELECT DISTINCT key_id FROM goals').all().map(function (r) { return r.key_id; }), ['k2']);
  assert.deepEqual(rotated.read('ada'), { goals: SET, updatedAt: 1000 });
  assert.deepEqual(rotated.read('bo').goals, { dailyGoal: 200 });
});
