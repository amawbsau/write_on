'use strict';

// The writing log (issue #23, W12b; docs/adr/0017): each device's words written per day, per draft,
// its sprints and the day's goal, as the page keeps it (src/writing-log.js), kept per person and
// device so every device signed in to the account can add them up. Each device sends only its own
// log, which replaces that device's; nothing is added up here. Sealed at rest (encryption.js) under
// the drafts keys and bound to its owner and device, as the goals are (goals.js). At most 400 days a
// device and a hundred devices a person; a device not seen for a long time stays counted. Deleted
// with the person (db.js, ON DELETE CASCADE), in the account export, resealed by rekey.js.
var HttpError = require('./http.js').HttpError;
var encryption = require('./encryption.js');

var DAY = /^\d{4}-\d{2}-\d{2}$/;
var DEVICE = /^[A-Za-z0-9_-]{8,64}$/;
var DRAFT_ID = /^[A-Za-z0-9_-]{1,64}$/; // drafts.js: the server's draft ids
var MAX_DAYS = 400;
var MAX_DRAFTS = 200;
var MAX_SPRINTS = 100;
var MAX_SPRINT_MINUTES = 45; // src/writing-log.js
var MAX_GOAL = 100000;
var MAX_DEVICES = 100;
var RESEAL_BATCH = 500;

var SQL = {
  read: 'SELECT device, updated_at, scheme, key_id, body FROM writing_logs WHERE user_id = ? ORDER BY updated_at, device',
  known: 'SELECT 1 AS n FROM writing_logs WHERE user_id = ? AND device = ?',
  count: 'SELECT COUNT(*) AS n FROM writing_logs WHERE user_id = ?',
  save: 'INSERT INTO writing_logs (user_id, device, updated_at, scheme, key_id, body) VALUES (?, ?, ?, ?, ?, ?) ' +
    'ON CONFLICT (user_id, device) DO UPDATE SET updated_at = excluded.updated_at, scheme = excluded.scheme, key_id = excluded.key_id, body = excluded.body',
  notUnder: 'SELECT user_id, device, updated_at, scheme, key_id, body FROM writing_logs WHERE key_id != ? ORDER BY rowid LIMIT ?',
  countNotUnder: 'SELECT COUNT(*) AS n FROM writing_logs WHERE key_id != ?',
  reseal: 'UPDATE writing_logs SET scheme = ?, key_id = ?, body = ? WHERE user_id = ? AND device = ?'
};

function isObject(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function whole(value, min, max) {
  return Number.isInteger(value) && value >= min && value <= max;
}

/** Only these keys, those in `required` present. */
function shaped(value, allowed, required) {
  if (!isObject(value)) return false;
  var keys = Object.keys(value);
  return keys.every(function (k) { return allowed.indexOf(k) !== -1; }) &&
    required.every(function (k) { return keys.indexOf(k) !== -1; });
}

function isDrafts(value) {
  if (!isObject(value)) return false;
  var ids = Object.keys(value);
  return ids.length <= MAX_DRAFTS && ids.every(function (id) {
    return DRAFT_ID.test(id) && whole(value[id], 1, Number.MAX_SAFE_INTEGER);
  });
}

function isSprint(value) {
  return shaped(value, ['minutes', 'words', 'endedAt'], ['minutes', 'words', 'endedAt']) &&
    whole(value.minutes, 1, MAX_SPRINT_MINUTES) && whole(value.words, 0, Number.MAX_SAFE_INTEGER) &&
    whole(value.endedAt, 1, Number.MAX_SAFE_INTEGER);
}

function isSprints(value) {
  return value === undefined || (Array.isArray(value) && value.length <= MAX_SPRINTS && value.every(isSprint));
}

function isDay(value) {
  return shaped(value, ['words', 'drafts', 'sprints', 'goal'], ['words', 'drafts']) &&
    whole(value.words, 0, Number.MAX_SAFE_INTEGER) && isDrafts(value.drafts) && isSprints(value.sprints) &&
    (value.goal === undefined || whole(value.goal, 0, MAX_GOAL));
}

function isDays(value) {
  if (!isObject(value)) return false;
  var keys = Object.keys(value);
  return keys.length <= MAX_DAYS && keys.every(function (key) { return DAY.test(key) && isDay(value[key]); });
}

function isDate(value, orEmpty) {
  return typeof value === 'string' && (DAY.test(value) || (orEmpty && value === ''));
}

/** A save's log, checked: as the page keeps it ({ days, celebrated, recapShown? }), and nothing else. */
function logOf(value) {
  var ok = shaped(value, ['days', 'celebrated', 'recapShown'], ['days', 'celebrated']) && isDays(value.days) &&
    isDate(value.celebrated, true) && (value.recapShown === undefined || isDate(value.recapShown, false));
  if (!ok) throw new HttpError(400, 'bad_log');
  return value;
}

function deviceOf(value) {
  if (typeof value !== 'string' || !DEVICE.test(value)) throw new HttpError(400, 'bad_device');
  return value;
}

function sealedOf(row) {
  return { scheme: row.scheme, keyId: row.key_id, body: row.body };
}

function context(userId, device, updatedAt) {
  return 'writing-log/' + userId + '/' + device + '/' + updatedAt;
}

function createWritingLogs(options) {
  var db = options.db;
  var sealer = encryption.createSealer(options.keys);
  var clock = options.clock || Date.now;
  var maxDevices = options.maxDevices || MAX_DEVICES;
  var q = {};
  Object.keys(SQL).forEach(function (name) { q[name] = db.prepare(SQL[name]); });

  function opened(userId, row) {
    var log = JSON.parse(sealer.open(sealedOf(row), context(userId, row.device, row.updated_at)));
    return { device: row.device, log: log, updatedAt: row.updated_at };
  }

  function roomFor(userId, device) {
    if (!q.known.get(userId, device) && q.count.get(userId).n >= maxDevices) throw new HttpError(409, 'too_many_devices');
  }

  return {
    /** Every device's log of a person, the least recently saved first: { devices: [{ device, log, updatedAt }] }. */
    read: function (userId) {
      return { devices: q.read.all(userId).map(function (row) { return opened(userId, row); }) };
    },
    /** Keeps `request` as the log of the person's `device`, replacing that device's alone. */
    save: function (userId, device, request) {
      deviceOf(device);
      var log = logOf(request);
      roomFor(userId, device);
      var now = clock();
      var sealed = sealer.seal(JSON.stringify(log), context(userId, device, now));
      q.save.run(userId, device, now, sealed.scheme, sealed.keyId, sealed.body);
      return { device: device, log: log, updatedAt: now };
    },
    /** After a rotation of WRITE_ON_DRAFT_KEYS: reseals up to `limit` logs under the current key. */
    reseal: function (limit) {
      var rows = q.notUnder.all(sealer.current, limit || RESEAL_BATCH);
      db.transaction(function () {
        rows.forEach(function (row) {
          var ctx = context(row.user_id, row.device, row.updated_at);
          var sealed = sealer.seal(sealer.open(sealedOf(row), ctx), ctx);
          q.reseal.run(sealed.scheme, sealed.keyId, sealed.body, row.user_id, row.device);
        });
      });
      return { resealed: rows.length, remaining: q.countNotUnder.get(sealer.current).n };
    }
  };
}

module.exports = { createWritingLogs: createWritingLogs, MAX_DAYS: MAX_DAYS };
