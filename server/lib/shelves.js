'use strict';

// The author's shelves (issue #42, CM12; docs/adr/0014): the proof shelf, customer words and the
// swipe file, which the page keeps as settings, synced to a signed-in person's account as one
// record, with the problem log and positioning card beside them (issue #147, TS3; docs/adr/0021) and a
// law a week's start date and notes (issue #166, ML1; docs/adr/0026). Sealed at rest (encryption.js) under the drafts keys, as the person's writing is, and
// bound to its owner and version, so a sealed record moved to another person won't open. A save
// names the version it was based on (null for the first): based on anything else it is a conflict,
// which changes nothing and says what is current, and the page merges and saves again. Only the
// current record is kept (no history), and it is deleted with the person (db.js, ON DELETE CASCADE).
var tokens = require('./tokens.js');
var HttpError = require('./http.js').HttpError;
var encryption = require('./encryption.js');

// The three shelves, always in the record (a missing one empty), and the problem log and positioning
// card (issue #147, TS3; docs/adr/0021) and a law a week (issue #166, ML1; docs/adr/0026), kept as
// they were when a save leaves them out, so a save from an older page never empties them.
var SHELVES = ['proofShelf', 'customerWords', 'swipeFile'];
var KEPT_IF_LEFT_OUT = ['problemLog', 'positioning', 'lawWeek'];
var NAMES = SHELVES.concat(KEPT_IF_LEFT_OUT);
// What a record on each list may hold: the shelves' { kind, text, source } and { text, note }, a
// problem's { text, who, heard, pain, now, fit } (heard a whole number), the card's { kind, text }
// with its reader's ladders' rivals' names (rungs, a line each) and your rung (you, a whole number;
// issue #166, ML2, docs/adr/0027), and a law a week's start { kind, text } and notes { kind, law, text }.
var SHELF_FIELDS = ['kind', 'text', 'source', 'note'];
var FIELDS = {
  proofShelf: SHELF_FIELDS,
  customerWords: SHELF_FIELDS,
  swipeFile: SHELF_FIELDS,
  problemLog: ['text', 'who', 'heard', 'pain', 'now', 'fit'],
  positioning: ['kind', 'text', 'rungs', 'you'],
  lawWeek: ['kind', 'law', 'text']
};
var COUNTS = { heard: true, you: true };
var COUNT_MAX = 100000;
var ENTRIES_MAX = 100;
var TEXT_MAX = 1000;
var JSON_MAX = 1024 * 1024;
var RESEAL_BATCH = 500;

var SQL = {
  read: 'SELECT head, updated_at, scheme, key_id, body FROM shelves WHERE user_id = ?',
  save: 'INSERT INTO shelves (user_id, head, updated_at, scheme, key_id, body) VALUES (?, ?, ?, ?, ?, ?) ' +
    'ON CONFLICT (user_id) DO UPDATE SET head = excluded.head, updated_at = excluded.updated_at, scheme = excluded.scheme, key_id = excluded.key_id, body = excluded.body',
  notUnder: 'SELECT user_id, head, scheme, key_id, body FROM shelves WHERE key_id != ? ORDER BY rowid LIMIT ?',
  countNotUnder: 'SELECT COUNT(*) AS n FROM shelves WHERE key_id != ?',
  reseal: 'UPDATE shelves SET scheme = ?, key_id = ?, body = ? WHERE user_id = ?'
};

function isObject(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function isText(value) {
  return typeof value === 'string' && value.length <= TEXT_MAX;
}

function isCount(value) {
  return Number.isInteger(value) && value >= 0 && value <= COUNT_MAX;
}

function isValue(field, value) {
  return COUNTS[field] ? isCount(value) : isText(value);
}

/** A list's entry: on a shelf, a line of text; or a flat record of the list's fields, each a line of text (or a count). */
function isEntry(name, entry) {
  if (!isObject(entry)) return SHELVES.indexOf(name) !== -1 && isText(entry);
  return Object.keys(entry).every(function (field) { return FIELDS[name].indexOf(field) !== -1 && isValue(field, entry[field]); });
}

function isShelf(name, list) {
  return list === undefined || (Array.isArray(list) && list.length <= ENTRIES_MAX && list.every(function (e) { return isEntry(name, e); }));
}

function badShelves() {
  return new HttpError(400, 'bad_shelves');
}

/** The lists of a save, checked: nothing else, each a list, a missing shelf empty; 1 MiB at most. */
function shelvesOf(value) {
  if (!isObject(value)) throw badShelves();
  var known = Object.keys(value).every(function (name) { return NAMES.indexOf(name) !== -1; });
  if (!known || !NAMES.every(function (name) { return isShelf(name, value[name]); })) throw badShelves();
  var out = {};
  SHELVES.forEach(function (name) { out[name] = value[name] || []; });
  KEPT_IF_LEFT_OUT.forEach(function (name) { if (value[name]) out[name] = value[name]; });
  return sized(out);
}

function sized(record) {
  if (Buffer.byteLength(JSON.stringify(record), 'utf8') > JSON_MAX) throw new HttpError(413, 'too_large');
  return record;
}

/** The lists to keep: the save's, with the problem log and card it left out taken from the current record. */
function withKept(shelves, current) {
  var out = Object.assign({}, shelves);
  KEPT_IF_LEFT_OUT.forEach(function (name) {
    if (!(name in out) && current && current[name]) out[name] = current[name];
  });
  return sized(out);
}

function sealedOf(row) {
  return { scheme: row.scheme, keyId: row.key_id, body: row.body };
}

function context(userId, head) {
  return 'shelves/' + userId + '/' + head;
}

function createShelves(options) {
  var db = options.db;
  var sealer = encryption.createSealer(options.keys);
  var clock = options.clock || Date.now;
  var q = {};
  Object.keys(SQL).forEach(function (name) { q[name] = db.prepare(SQL[name]); });

  function open(userId, row) {
    return JSON.parse(sealer.open(sealedOf(row), context(userId, row.head)));
  }

  return {
    /** A person's shelves and their version ({ shelves, head, updatedAt }); all null when none is saved. */
    read: function (userId) {
      var row = q.read.get(userId);
      if (!row) return { shelves: null, head: null, updatedAt: null };
      return { shelves: open(userId, row), head: row.head, updatedAt: row.updated_at };
    },
    /** Saves `shelves` on version `base`: { conflict, head, updatedAt }, the new version or, on a conflict, the current one. */
    save: function (userId, request) {
      var value = isObject(request) ? request : {};
      if (value.base !== null && typeof value.base !== 'string') throw new HttpError(400, 'base_required');
      var shelves = shelvesOf(value.shelves);
      return db.transaction(function () {
        var row = q.read.get(userId);
        var current = row || { head: null, updated_at: null };
        if (value.base !== current.head) return { conflict: true, head: current.head, updatedAt: current.updated_at };
        var kept = withKept(shelves, row && open(userId, row));
        var head = tokens.randomToken(16);
        var now = clock();
        var sealed = sealer.seal(JSON.stringify(kept), context(userId, head));
        q.save.run(userId, head, now, sealed.scheme, sealed.keyId, sealed.body);
        return { conflict: false, head: head, updatedAt: now };
      });
    },
    /** After a rotation of WRITE_ON_DRAFT_KEYS: reseals up to `limit` records under the current key. */
    reseal: function (limit) {
      var rows = q.notUnder.all(sealer.current, limit || RESEAL_BATCH);
      db.transaction(function () {
        rows.forEach(function (row) {
          var ctx = context(row.user_id, row.head);
          var sealed = sealer.seal(sealer.open(sealedOf(row), ctx), ctx);
          q.reseal.run(sealed.scheme, sealed.keyId, sealed.body, row.user_id);
        });
      });
      return { resealed: rows.length, remaining: q.countNotUnder.get(sealer.current).n };
    }
  };
}

module.exports = { createShelves: createShelves, NAMES: NAMES };
