'use strict';

// Goals & habits (issue #23, W12a; docs/adr/0017): the page's Settings › Goals & habits (the daily
// goal, goal bar, confetti, chain calendar and its rest days, freezes and how it counts, sprints,
// the nudge and its pause, milestones, the weekly recap, where you left off, the starter), kept
// per person so every device they sign in on follows them. One record, the last save winning, as
// the AI choice (ai-choice.js). Not secret, but it shows how someone writes, so it is sealed at rest
// (encryption.js) under the drafts keys and bound to its owner, as the shelves are (shelves.js).
// Only these fields, each with a value the page itself would keep; anything else is refused.
// Deleted with the person (db.js, ON DELETE CASCADE), in the account export, resealed by rekey.js.
var HttpError = require('./http.js').HttpError;
var encryption = require('./encryption.js');

var FLAGS = ['goalBar', 'goalConfetti', 'chainCalendar', 'sprints', 'nudge', 'milestones', 'weeklyRecap', 'leftOff', 'starter'];
var MAX_GOAL = 100000; // src/writing-log.js
var RESEAL_BATCH = 500;

function isFlag(value) {
  return typeof value === 'boolean';
}

function within(min, max) {
  return function (value) { return Number.isInteger(value) && value >= min && value <= max; };
}

function oneOf(list) {
  return function (value) { return list.indexOf(value) !== -1; };
}

function isRestDays(value) {
  return Array.isArray(value) && value.length <= 7 && value.every(within(0, 6)) &&
    value.every(function (day, i) { return value.indexOf(day) === i; });
}

// Each field's check, as the page's normalisers keep it (src/writing-log.js, writing-chain.js, sprints.js).
var CHECKS = {
  dailyGoal: within(0, MAX_GOAL),
  chainRestDays: isRestDays,
  chainFreezes: within(0, 2),
  chainBy: oneOf(['day', 'week']),
  chainWeekDays: within(1, 7),
  nudgeAfter: oneOf([30, 60, 120])
};
FLAGS.forEach(function (name) { CHECKS[name] = isFlag; });
var FIELDS = Object.keys(CHECKS);

var SQL = {
  read: 'SELECT updated_at, scheme, key_id, body FROM goals WHERE user_id = ?',
  save: 'INSERT INTO goals (user_id, updated_at, scheme, key_id, body) VALUES (?, ?, ?, ?, ?) ' +
    'ON CONFLICT (user_id) DO UPDATE SET updated_at = excluded.updated_at, scheme = excluded.scheme, key_id = excluded.key_id, body = excluded.body',
  notUnder: 'SELECT user_id, updated_at, scheme, key_id, body FROM goals WHERE key_id != ? ORDER BY rowid LIMIT ?',
  countNotUnder: 'SELECT COUNT(*) AS n FROM goals WHERE key_id != ?',
  reseal: 'UPDATE goals SET scheme = ?, key_id = ?, body = ? WHERE user_id = ?'
};

function isObject(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

/** A save's goals, checked: only the known fields, each with a value the page would keep. */
function goalsOf(value) {
  var ok = isObject(value) && Object.keys(value).every(function (name) {
    return FIELDS.indexOf(name) !== -1 && CHECKS[name](value[name]);
  });
  if (!ok) throw new HttpError(400, 'bad_goals');
  var out = {};
  FIELDS.forEach(function (name) { if (name in value) out[name] = value[name]; });
  return out;
}

function sealedOf(row) {
  return { scheme: row.scheme, keyId: row.key_id, body: row.body };
}

function context(userId, updatedAt) {
  return 'goals/' + userId + '/' + updatedAt;
}

function createGoals(options) {
  var db = options.db;
  var sealer = encryption.createSealer(options.keys);
  var clock = options.clock || Date.now;
  var q = {};
  Object.keys(SQL).forEach(function (name) { q[name] = db.prepare(SQL[name]); });

  function read(userId) {
    var row = q.read.get(userId);
    if (!row) return { goals: null, updatedAt: null };
    return { goals: JSON.parse(sealer.open(sealedOf(row), context(userId, row.updated_at))), updatedAt: row.updated_at };
  }

  return {
    /** A person's goals and when they were saved ({ goals, updatedAt }); both null when none is kept. */
    read: read,
    /** Keeps `request` as the person's goals, replacing any; answers them as read does. */
    save: function (userId, request) {
      var goals = goalsOf(request);
      var now = clock();
      var sealed = sealer.seal(JSON.stringify(goals), context(userId, now));
      q.save.run(userId, now, sealed.scheme, sealed.keyId, sealed.body);
      return { goals: goals, updatedAt: now };
    },
    /** After a rotation of WRITE_ON_DRAFT_KEYS: reseals up to `limit` records under the current key. */
    reseal: function (limit) {
      var rows = q.notUnder.all(sealer.current, limit || RESEAL_BATCH);
      db.transaction(function () {
        rows.forEach(function (row) {
          var ctx = context(row.user_id, row.updated_at);
          var sealed = sealer.seal(sealer.open(sealedOf(row), ctx), ctx);
          q.reseal.run(sealed.scheme, sealed.keyId, sealed.body, row.user_id);
        });
      });
      return { resealed: rows.length, remaining: q.countNotUnder.get(sealer.current).n };
    }
  };
}

module.exports = { createGoals: createGoals, FIELDS: FIELDS };
