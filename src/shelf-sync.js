/*
 * Write_On Shelf Sync
 * The proof shelf, customer words and swipe file synced with a signed-in author's account on the
 * hosted app (issue #42, CM12; docs/adr/0014), beside the drafts' sync (src/sync.js), and with them
 * the problem log and positioning card (issue #147, TS3; docs/adr/0021) and a law a week's start and
 * notes (issue #166, ML1; docs/adr/0026). Only these six lists
 * leave the device, never the rest of the settings: the AI switches (aiSendShelves),
 * keys, the glossary and pasted notes stay here. The account keeps one record, saved on the version
 * it was read at; the book (src/sync.js's, under `shelves`) keeps the version and the lists last
 * synced, so a three-way merge can tell an entry added on one side from one deleted on the other.
 * Nothing kept on either side is lost: an entry goes only when one side deleted it and the other
 * left it as it was. Pure: the page passes in the API client (WriteOnAccount.client).
 */
(function (root) {
  'use strict';

  var Account = root.WriteOnAccount || (typeof require === 'function' ? require('./account.js') : null);

  var ROUTE = '/api/shelves';
  // The three shelves (CM12), the problem log and positioning card (#147 TS3, docs/adr/0021), and a
  // law a week (#166 ML1, docs/adr/0026).
  var NAMES = ['proofShelf', 'customerWords', 'swipeFile', 'problemLog', 'positioning', 'lawWeek'];
  // A save that meets another device's save reads, merges and saves once more; then the next pass.
  var TRIES = 2;

  /** The lists of `settings` that sync, copied: a list that isn't one is empty. */
  function pick(settings) {
    var own = settings || {};
    var out = {};
    NAMES.forEach(function (name) { out[name] = Array.isArray(own[name]) ? own[name].slice() : []; });
    return out;
  }

  /** An entry's identity, as the shelves keep each once (src/shelves.js): its text, whatever its case. */
  function keyOf(entry) {
    return String(typeof entry === 'string' ? entry : (entry && entry.text) || '').toLowerCase();
  }

  /** The positioning card's entry is known by its kind too (src/positioning.js): a word may be both used and avoided. */
  function kindKeyOf(entry) {
    return String((entry && entry.kind) || '') + '\n' + keyOf(entry);
  }

  /** A law a week's entry is known by its kind and law (src/law-week.js): one start, one note a law. */
  function lawKeyOf(entry) {
    return String((entry && entry.kind) || '') + '\n' + String((entry && entry.law) || '');
  }

  var KEYS = { positioning: kindKeyOf, lawWeek: lawKeyOf };

  function same(a, b) {
    return JSON.stringify(a) === JSON.stringify(b);
  }

  function byKey(list, key) {
    var out = {};
    list.forEach(function (entry) {
      var k = key(entry);
      if (!Object.prototype.hasOwnProperty.call(out, k)) out[k] = entry;
    });
    return out;
  }

  function has(index, key) {
    return Object.prototype.hasOwnProperty.call(index, key);
  }

  /** Kept from a side that has an entry the other hasn't: added there, or changed there since. */
  function keptAlone(entry, base, key) {
    var k = key(entry);
    return !has(base, k) || !same(entry, base[k]);
  }

  /** One shelf merged: the other side's additions first, then this side's list in its order. */
  function mergeList(baseList, mineList, theirsList, keyFn) {
    var key = keyFn || keyOf;
    var base = byKey(baseList, key);
    var mine = byKey(mineList, key);
    var theirs = byKey(theirsList, key);
    var out = theirsList.filter(function (entry) { return !has(mine, key(entry)) && keptAlone(entry, base, key); });
    mineList.forEach(function (entry) {
      var k = key(entry);
      if (!has(theirs, k)) {
        if (keptAlone(entry, base, key)) out.push(entry);
        return;
      }
      var unchangedHere = has(base, k) && same(entry, base[k]);
      out.push(unchangedHere ? theirs[k] : entry);
    });
    return out;
  }

  /** The lists merged against what was last synced (`base`; null for nothing yet). */
  function merge(base, mine, theirs) {
    var b = pick(base);
    var m = pick(mine);
    var t = pick(theirs);
    var out = {};
    NAMES.forEach(function (name) { out[name] = mergeList(b[name], m[name], t[name], KEYS[name]); });
    return out;
  }

  /** A call's answer that ends the pass: 'offline', 'signedOut' or null. */
  var halt = Account.halt;

  function isRecord(json) {
    return Boolean(json) && typeof json === 'object' && 'head' in json;
  }

  /** What this book last synced, to merge from; nothing when the account holds no shelves (a new or restored account). */
  function baseFor(b, remote) {
    var last = b.shelves;
    return remote.shelves && last && typeof last === 'object' ? last.last : null;
  }

  function save(api, b, remote, merged, tries, mine) {
    return api.put(ROUTE, { base: remote.head, shelves: merged }).then(function (r) {
      if (r.status === 200 && isRecord(r.json)) {
        b.shelves = { head: r.json.head, last: merged };
        return { status: 'ok', shelves: merged };
      }
      if (r.status === 409 && tries > 1) return attempt(api, b, mine, tries - 1);
      return { status: halt(r) || 'failed', shelves: null };
    });
  }

  function attempt(api, b, mine, tries) {
    return api.get(ROUTE).then(function (r) {
      if (halt(r)) return { status: halt(r), shelves: null };
      if (r.status !== 200 || !isRecord(r.json)) return { status: 'failed', shelves: null };
      var remote = r.json;
      var merged = merge(baseFor(b, remote), mine, remote.shelves);
      if (same(merged, pick(remote.shelves))) {
        b.shelves = { head: remote.head, last: merged };
        return { status: 'ok', shelves: merged };
      }
      return save(api, b, remote, merged, tries, mine);
    });
  }

  /**
   * One pass: reads the account's shelves, merges them with `mine` (this device's, from `pick`)
   * against the book's last synced copy, and saves the result when the account's differs. Resolves
   * to { status ('ok', 'offline', 'signedOut' or 'failed'), shelves (the merged lists, or null) }.
   */
  function pass(api, b, mine) {
    return attempt(api, b, pick(mine), TRIES);
  }

  var WriteOnShelfSync = {
    ROUTE: ROUTE,
    NAMES: NAMES,
    pick: pick,
    merge: merge,
    same: same,
    pass: pass
  };

  root.WriteOnShelfSync = WriteOnShelfSync;
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = WriteOnShelfSync;
  }
})(typeof globalThis !== 'undefined' ? globalThis : this);
