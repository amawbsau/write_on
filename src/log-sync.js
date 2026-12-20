/*
 * Write_On log sync
 * The writing log added up across devices (issue #23, W12b; docs/adr/0017). Signed in on the hosted
 * app, each device keeps writing only its own log (src/writing-log.js), as before, and sends it to
 * the account under a random device id (PUT /api/writing-log); it reads every device's
 * (GET /api/writing-log) and shows them added up: per day the words and each draft's words summed,
 * the sprints of every device, the goal stamped by the device that saved last (this one counting as
 * the latest), and the latest day the goal was celebrated and the recap shown. Since a device only
 * ever sends its own part, nothing is counted twice. Draft ids are this device's; what is sent uses
 * the server's (from the sync book), and a draft not yet synced keeps only its words in the day's
 * total. The offline page, the desktop app and the iPad builds never use this.
 * Pure: the page passes in the API client (WriteOnAccount.client).
 */
(function (root) {
  'use strict';

  var Account = root.WriteOnAccount || (typeof require === 'function' ? require('./account.js') : null);

  var ROUTE = '/api/writing-log';
  var DEVICE_KEY = 'writeon_device_v1';
  var KEEP_DAYS = 400; // server/lib/writing-logs.js
  var MAX_DRAFTS = 200;
  var MAX_SPRINTS = 100;
  var DEVICE = /^[a-z0-9]{16}$/;
  var LETTERS = 'abcdefghijklmnopqrstuvwxyz0123456789';

  var NOTE = 'Words written today, in any draft: what you add counts, and cutting never takes words back off.';
  var HERE = NOTE + ' Kept on this device only.';
  var ADDED_UP = NOTE + ' Signed in, the words you write are added up across every device you sign in on.';

  /** This device's id: the one kept here, or a new one from 16 random bytes. Nothing personal. */
  function deviceId(stored, bytes) {
    if (typeof stored === 'string' && DEVICE.test(stored)) return stored;
    return Array.prototype.map.call(bytes, function (b) { return LETTERS[b % LETTERS.length]; }).join('');
  }

  /** From a sync book ({ map: { localId: { id } } }): this device's draft ids to the server's. */
  function mapOf(book) {
    var out = {};
    var map = (book && book.map) || {};
    Object.keys(map).forEach(function (localId) { out[localId] = map[localId].id; });
    return out;
  }

  function invert(map) {
    var out = {};
    Object.keys(map).forEach(function (k) { out[map[k]] = k; });
    return out;
  }

  /** A day's per-draft words under other ids: `keep` says whether an id with no new name stays. */
  function relabel(drafts, names, keep) {
    var out = {};
    Object.keys(drafts).forEach(function (id) {
      var name = names[id] || (keep ? id : null);
      if (name) out[name] = (out[name] || 0) + drafts[id];
    });
    return out;
  }

  function withRecap(next, log) {
    if (log.recapShown) next.recapShown = log.recapShown;
    return next;
  }

  /** A log with each day changed by `change(day)`, keeping the rest. */
  function eachDay(log, keys, change) {
    var days = {};
    keys.forEach(function (key) { days[key] = change(log.days[key]); });
    return withRecap({ days: days, celebrated: log.celebrated }, log);
  }

  function capped(drafts) {
    var out = {};
    Object.keys(drafts).slice(0, MAX_DRAFTS).forEach(function (id) { out[id] = drafts[id]; });
    return out;
  }

  function sentDay(day, map) {
    var out = Object.assign({}, day, { drafts: capped(relabel(day.drafts, map, false)) });
    if (day.sprints) out.sprints = day.sprints.slice(-MAX_SPRINTS);
    return out;
  }

  /** This device's log as sent: its last 400 days, with the server's draft ids. */
  function outgoing(log, map) {
    var keys = Object.keys(log.days).sort().slice(-KEEP_DAYS);
    return eachDay(log, keys, function (day) { return sentDay(day, map); });
  }

  /** Every other device's log from the account, with this device's draft ids where it has them. */
  function incoming(devices, me, map) {
    var names = invert(map);
    return devices.filter(function (d) { return d.device !== me; }).map(function (d) {
      var log = eachDay(d.log, Object.keys(d.log.days), function (day) {
        return Object.assign({}, day, { drafts: relabel(day.drafts, names, true) });
      });
      return { device: d.device, log: log, updatedAt: d.updatedAt };
    });
  }

  /** The other devices' logs, one each (its latest), the least recently saved first. */
  function latestEach(others) {
    var by = {};
    others.forEach(function (d) {
      if (!by[d.device] || by[d.device].updatedAt < d.updatedAt) by[d.device] = d;
    });
    return Object.keys(by).map(function (k) { return by[k]; }).sort(function (a, b) { return a.updatedAt - b.updatedAt; });
  }

  function addDay(into, day) {
    var out = { words: (into ? into.words : 0) + day.words, drafts: relabel(day.drafts, {}, true) };
    var before = into ? into.drafts : {};
    Object.keys(before).forEach(function (id) { out.drafts[id] = (out.drafts[id] || 0) + before[id]; });
    var sprints = ((into && into.sprints) || []).concat(day.sprints || []);
    if (sprints.length) out.sprints = sprints.sort(function (a, b) { return a.endedAt - b.endedAt; });
    var goal = day.goal !== undefined ? day.goal : into && into.goal;
    if (goal !== undefined) out.goal = goal;
    return out;
  }

  function later(a, b) {
    return (b || '') > (a || '') ? b : a;
  }

  /** The log the page shows: this device's and every other's added up. This device's is untouched. */
  function merge(own, others) {
    var logs = latestEach(others).map(function (d) { return d.log; }).concat([own]);
    var out = { days: {}, celebrated: '' };
    logs.forEach(function (log) {
      Object.keys(log.days).forEach(function (key) { out.days[key] = addDay(out.days[key], log.days[key]); });
      out.celebrated = later(out.celebrated, log.celebrated);
      if (log.recapShown) out.recapShown = later(out.recapShown, log.recapShown);
    });
    return out;
  }

  function answer(result, field) {
    var a = Account.answer(result, 200);
    if (!a.ok || !(field in a.json)) return { ok: false, status: result.status, signedOut: result.status === 401 };
    return { ok: true, devices: a.json.devices || null };
  }

  /** Every device's log: { ok: true, devices: [{ device, log, updatedAt }] }, or { ok: false, status }. */
  function read(api) {
    return api.get(ROUTE).then(function (r) { return answer(r, 'devices'); });
  }

  /** Sends this device's log, replacing what the account holds for it. */
  function save(api, device, log) {
    return api.put(ROUTE, { device: device, log: log }).then(function (r) { return answer(r, 'log'); });
  }

  /** The daily goal's note: signed in on the hosted app, today's words are added up across devices. */
  function goalNote(signedIn) {
    return signedIn ? ADDED_UP : HERE;
  }

  var WriteOnLogSync = {
    DEVICE_KEY: DEVICE_KEY,
    deviceId: deviceId,
    mapOf: mapOf,
    outgoing: outgoing,
    incoming: incoming,
    merge: merge,
    read: read,
    save: save,
    goalNote: goalNote
  };

  root.WriteOnLogSync = WriteOnLogSync;
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = WriteOnLogSync;
  }
})(typeof globalThis !== 'undefined' ? globalThis : this);
