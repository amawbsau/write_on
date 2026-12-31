'use strict';

// An IndexedDB in memory, as much of it as the page uses (src/device-db.js): one database with one
// key-value store. As in a browser, a transaction ends once nothing in it is waiting, transactions run
// one at a time, a change is kept only when its transaction completes, and a request that fails
// aborts its transaction. Share one between windows by installing the same store in each.
//
//   var idb = memoryIdb();  idb.install(win);
//   idb.data        the stored values, by key
//   idb.log         every write and delete that landed ('put key', 'delete key')
//   idb.failReads   true, or a function of the key: a read ends in an error
//   idb.failOpen    true: the database can't be opened
//   idb.failWrites  true: a transaction that writes ends in an error
//   idb.hold        true: a transaction that writes waits for release()
//   idb.slow        how long each step takes, in ms (0)
//   idb.factory.pending()  how many opens and transactions are still to end; none while one is held
// Its steps run on Node's timers, which closing a window doesn't stop: appDom.closeApp waits on pending().
function memoryIdb() {
  var idb = { data: new Map(), log: [], failReads: false, failOpen: false, failWrites: false, hold: false, slow: 0 };
  var held = [];
  var last = Promise.resolve();
  var pending = 0;

  function later(fn) { setTimeout(fn, idb.slow); }
  function failsRead(key) { return typeof idb.failReads === 'function' ? idb.failReads(key) : idb.failReads; }

  function transaction() {
    var tx = { error: null };
    pending += 1;
    var requests = [];
    var changes = [];
    var over = false;
    var free;
    var turn = last;
    last = new Promise(function (resolve) { free = resolve; });

    function end(name, err) {
      if (over) return;
      over = true;
      pending -= 1;
      tx.error = err || null;
      if (name === 'oncomplete') changes.forEach(function (c) { c(); });
      if (name === 'onabort' && err && tx.onerror) tx.onerror();
      if (tx[name]) tx[name]();
      free();
    }
    function finish() {
      if (idb.failWrites && changes.length) end('onabort', new Error('write failed'));
      else end('oncomplete');
    }
    function step() {
      if (over) return;
      var next = requests.shift();
      if (next) {
        next();
        later(step);
      } else if (idb.hold && changes.length) held.push(finish);
      else finish();
    }
    tx.abort = function () { end('onabort'); };
    tx.objectStore = function () {
      return {
        get: function (key) {
          var req = {};
          requests.push(function () {
            if (failsRead(key)) {
              req.error = new Error('read failed');
              if (req.onerror) req.onerror();
              end('onabort', req.error);
              return;
            }
            req.result = idb.data.get(key);
            if (req.onsuccess) req.onsuccess();
          });
          return req;
        },
        put: function (val, key) { changes.push(function () { idb.data.set(key, val); idb.log.push('put ' + key); }); },
        delete: function (key) { changes.push(function () { idb.data.delete(key); idb.log.push('delete ' + key); }); }
      };
    };
    turn.then(function () { later(step); });
    return tx;
  }

  idb.factory = {
    open: function () {
      var req = { error: null };
      pending += 1;
      later(function () {
        pending -= 1;
        if (idb.failOpen) {
          req.error = new Error('open failed');
          req.onerror();
          return;
        }
        req.result = { objectStoreNames: { contains: function () { return true; } }, createObjectStore: function () {}, transaction: transaction, close: function () {} };
        req.onsuccess();
      });
      return req;
    }
  };
  idb.factory.pending = function () { return held.length ? 0 : pending; };
  idb.install = function (win) { win.indexedDB = idb.factory; };
  idb.release = function () {
    idb.hold = false;
    held.splice(0).forEach(function (f) { f(); });
  };
  return idb;
}

module.exports = { memoryIdb: memoryIdb };
