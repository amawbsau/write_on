'use strict';

// The database on this device (src/device-db.js, ADR 0080): "nothing stored" and "couldn't be read"
// are never the same answer, and a change is read and written in one transaction.
var test = require('node:test');
var assert = require('node:assert/strict');
var DeviceDb = require('../src/device-db.js');
var memoryIdb = require('./helpers/memory-idb.js').memoryIdb;

function open() {
  var idb = memoryIdb();
  return { idb: idb, db: DeviceDb.create(idb.factory) };
}

test('a value is stored, read and deleted; nothing stored reads as null', async function () {
  var d = open();
  assert.equal(await d.db.get('a'), null);
  assert.equal(await d.db.put('a', 'one'), true);
  assert.equal(await d.db.get('a'), 'one');
  assert.equal(await d.db.remove('a'), true);
  assert.equal(await d.db.get('a'), null);
});

test('a read, an open, a write and a delete that fail each reject; the next try can succeed', async function () {
  var d = open();
  d.idb.data.set('a', 'one');
  d.idb.failOpen = true;
  await assert.rejects(d.db.get('a'), /open failed/);
  d.idb.failOpen = false;
  d.idb.failReads = true;
  await assert.rejects(d.db.get('a'), /read failed/);
  d.idb.failReads = false;
  d.idb.failWrites = true;
  await assert.rejects(d.db.put('a', 'two'), /write failed/);
  await assert.rejects(d.db.remove('a'), /write failed/);
  d.idb.failWrites = false;
  assert.equal(await d.db.get('a'), 'one');
});

test('a change whose read fails, or that throws, writes nothing', async function () {
  var d = open();
  d.idb.data.set('a', 'one');
  d.idb.failReads = true;
  await assert.rejects(d.db.update('a', function () { throw new Error('never asked'); }), /read failed/);
  d.idb.failReads = false;
  assert.equal(await d.db.update('a', function () { return null; }), false);
  assert.deepEqual(d.idb.log, []);
  assert.equal(await d.db.update('a', function (was) { return was + ', two'; }), true);
  assert.equal(d.idb.data.get('a'), 'one, two');
});

test('two windows changing one value at once: both changes are in it', async function () {
  var d = open();
  var other = DeviceDb.create(d.idb.factory);
  function add(name) { return function (was) { return (was || '') + name; }; }
  await Promise.all([d.db.update('a', add('1')), other.update('a', add('2')), d.db.update('a', add('3'))]);
  assert.deepEqual(d.idb.data.get('a').split('').sort(), ['1', '2', '3']);
});

test('without a database nothing is stored and nothing can be', async function () {
  var db = DeviceDb.create(null);
  assert.equal(await db.get('a'), null);
  assert.equal(await db.update('a', function () { return null; }), false);
  await assert.rejects(db.update('a', function () { return 'x'; }), /unavailable/);
  await assert.rejects(db.put('a', 'x'), /unavailable/);
  await assert.rejects(db.remove('a'), /unavailable/);
});

test('a connection the browser closes, asks to upgrade or loses is opened again', async function () {
  var opened = [];
  var idb = memoryIdb();
  var db = DeviceDb.create({ open: function () {
    var req = idb.factory.open();
    setTimeout(function () { opened.push(req.result); }, 1);
    return req;
  } });
  await db.put('a', 'one');
  opened[0].onclose();
  assert.equal(await db.get('a'), 'one');
  opened[1].onversionchange();
  assert.equal(await db.get('a'), 'one');
  opened[2].transaction = function () { throw new Error('connection lost'); };
  await assert.rejects(db.get('a'), /connection lost/);
  assert.equal(await db.get('a'), 'one');
  assert.equal(opened.length, 4);
});

test('the store is made the first time, and an error with no reason still has words', async function () {
  var made = [];
  function factory(has) {
    return { open: function () {
      var req = { result: { objectStoreNames: { contains: function () { return has; } }, createObjectStore: function (n) { made.push(n); } } };
      setTimeout(function () { req.onupgradeneeded(); req.onerror(); }, 0);
      return req;
    } };
  }
  await assert.rejects(DeviceDb.create(factory(false)).get('a'), /IndexedDB open failed/);
  await assert.rejects(DeviceDb.create(factory(true)).get('a'), /IndexedDB open failed/);
  assert.deepEqual(made, ['kv']);
});

test('a change that throws stores nothing and rejects with its own error; the next one succeeds', async function () {
  var d = open();
  await d.db.put('a', 'one');
  await assert.rejects(d.db.update('a', function () { throw new Error('no change made'); }), /no change made/);
  assert.equal(await d.db.get('a'), 'one');
  assert.equal(await d.db.update('a', function (was) { return was + ' and two'; }), true);
  assert.equal(await d.db.get('a'), 'one and two');
});
