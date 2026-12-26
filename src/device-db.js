/*
 * Write_On's database on this device: one IndexedDB store of values by key (ADR 0002, ADR 0009). It
 * says "nothing stored" (null) only when it has looked: an open or a read that fails rejects, so
 * nothing is ever written over a value that couldn't be read (ADR 0080). `update` reads and writes
 * in one transaction, so two windows can't write over each other's changes.
 * The page passes in the browser's IndexedDB; without one there is nothing stored and nothing can be.
 */
(function (root) {
  'use strict';

  var NAME = 'writeon_idb_v1';
  var STORE = 'kv';

  function none() {
    return Promise.reject(new Error('IndexedDB unavailable'));
  }

  function valueOf(req) {
    return req.result === undefined ? null : req.result;
  }

  function create(factory) {
    var connection = null;

    // One connection, opened on first use and reused; dropped if the browser closes it or it fails.
    function open() {
      if (connection) return connection;
      connection = new Promise(function (resolve, reject) {
        var req = factory.open(NAME, 1);
        req.onupgradeneeded = function () {
          var db = req.result;
          if (!db.objectStoreNames.contains(STORE)) db.createObjectStore(STORE);
        };
        req.onsuccess = function () {
          var db = req.result;
          db.onclose = function () { connection = null; };
          db.onversionchange = function () { db.close(); connection = null; };
          resolve(db);
        };
        req.onerror = function () { reject(req.error || new Error('IndexedDB open failed')); };
      });
      connection.catch(function () { connection = null; });
      return connection;
    }

    /** One transaction: `work(store, fail)` asks for what it needs; resolves to what `result()` gives once it is done. */
    function run(mode, work, result) {
      return open().then(function (db) {
        return new Promise(function (resolve, reject) {
          var tx;
          var thrown = null;
          try {
            tx = db.transaction(STORE, mode);
          } catch (err) { // a connection the browser has lost: the next try opens another
            connection = null;
            throw err;
          }
          function failed() { reject(thrown || tx.error || new Error('IndexedDB ' + mode + ' failed')); }
          tx.oncomplete = function () { resolve(result()); };
          tx.onerror = failed;
          tx.onabort = failed;
          work(tx.objectStore(STORE), function (err) { // an error in an answer's own work: nothing is written
            thrown = err;
            tx.abort();
          });
        });
      });
    }

    /** What is stored under `key`, or null when nothing is. Rejects when it can't be read. */
    function get(key) {
      if (!factory) return Promise.resolve(null);
      var req;
      return run('readonly', function (store) { req = store.get(key); }, function () { return valueOf(req); });
    }

    function put(key, value) {
      if (!factory) return none();
      return run('readwrite', function (store) { store.put(value, key); }, function () { return true; });
    }

    function remove(key) {
      if (!factory) return none();
      return run('readwrite', function (store) { store.delete(key); }, function () { return true; });
    }

    /** `change(value)` gives what to store in its place, or null to leave it; read and written in one transaction. */
    function update(key, change) {
      if (!factory) return change(null) === null ? Promise.resolve(false) : none();
      var wrote = false;
      return run('readwrite', function (store, fail) {
        var req = store.get(key);
        req.onsuccess = function () {
          try {
            var next = change(valueOf(req));
            if (next === null) return;
            store.put(next, key);
            wrote = true;
          } catch (err) {
            fail(err);
          }
        };
      }, function () { return wrote; });
    }

    return { get: get, put: put, remove: remove, update: update };
  }

  var WriteOnDeviceDb = { create: create };

  root.WriteOnDeviceDb = WriteOnDeviceDb;
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = WriteOnDeviceDb;
  }
})(typeof globalThis !== 'undefined' ? globalThis : this);
