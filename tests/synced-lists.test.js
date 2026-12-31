'use strict';

// The six synced lists carried through sync untouched (the cut, P2; stream #420;
// src/synced-lists.js): their names and what makes two entries one live in one small module that
// leans on no screen's module, so a list whose screen is removed is still read from the settings,
// merged and sent back as it was. None of the six has a screen now.
var test = require('node:test');
var assert = require('node:assert/strict');
var fs = require('node:fs');
var path = require('node:path');
var SyncedLists = require('../src/synced-lists.js');
var ShelfSync = require('../src/shelf-sync.js');

var NAMES = ['proofShelf', 'customerWords', 'swipeFile', 'problemLog', 'positioning', 'lawWeek'];

test('the six lists are named here, and sync goes by these names', function () {
  assert.deepEqual(SyncedLists.NAMES, NAMES);
  assert.equal(ShelfSync.NAMES, SyncedLists.NAMES);
  assert.equal(ShelfSync.KEYS, SyncedLists.KEYS);
});

test('a line on a shelf is known by its text, whatever its case', function () {
  var cases = [
    ['proofShelf', { kind: 'result', text: 'Cut Bills', source: 'a' }, 'cut bills'], ['proofShelf', null, ''],
    ['customerWords', 'It Just Works', 'it just works'], ['customerWords', { text: 'Quiet' }, 'quiet'], ['customerWords', undefined, ''],
    ['swipeFile', { text: 'A Line', note: 'n' }, 'a line'], ['swipeFile', { note: 'no text' }, '']
  ];
  cases.forEach(function (c) {
    assert.equal(SyncedLists.KEYS[c[0]](c[1]), c[2], c[0] + ': ' + JSON.stringify(c[1]));
  });
});

test('a list is carried as it is: every entry, in order, a copy; what is not a list is empty', function () {
  var odd = [{ kind: 'note', law: 'a law no longer in the app', text: 'kept', more: 1 }, 'a line', 7, null];
  var carried = SyncedLists.list(odd);
  assert.deepEqual(carried, odd);
  assert.notEqual(carried, odd);
  assert.deepEqual(SyncedLists.list('not a list'), []);
  assert.deepEqual(SyncedLists.list(undefined), []);
});

test('the lists of the settings: each as it is, or as its screen tidies it while it has one', function () {
  var settings = {
    proofShelf: [{ kind: 'result', text: 'A', source: '' }], customerWords: ['b', 'B'], swipeFile: 'damaged',
    problemLog: [{ text: 'P', anything: true }], lawWeek: [{ kind: 'note', law: 'gone', text: 'still here' }],
    theme: 'dark', aiKey: 'DUMMY'
  };
  assert.deepEqual(SyncedLists.stored(settings), {
    proofShelf: [{ kind: 'result', text: 'A', source: '' }], customerWords: ['b', 'B'], swipeFile: [],
    problemLog: [{ text: 'P', anything: true }], positioning: [], lawWeek: [{ kind: 'note', law: 'gone', text: 'still here' }]
  });
  var tidied = SyncedLists.stored(settings, { customerWords: function () { return ['b']; } });
  assert.deepEqual(tidied.customerWords, ['b']);
  assert.deepEqual(tidied.lawWeek, settings.lawWeek, 'a list with no screen is not tidied');
  assert.deepEqual(SyncedLists.stored(null), SyncedLists.stored({}));
});

test('a pass sends back, unchanged, entries no screen of the page would keep', function () {
  var note = { kind: 'note', law: 'a law no longer in the app', text: 'kept' };
  var mine = SyncedLists.stored({ lawWeek: [note], customerWords: ['new here'] });
  var remote = { head: 'h1', shelves: { proofShelf: [], customerWords: [], swipeFile: [], lawWeek: [note], positioning: [{ kind: 'avoid', text: 'eco' }] } };
  var sent = null;
  var api = {
    get: function () { return Promise.resolve({ status: 200, json: remote }); },
    put: function (route, body) { sent = body; return Promise.resolve({ status: 200, json: { head: 'h2' } }); }
  };
  var book = { shelves: { head: 'h1', last: remote.shelves } };
  return ShelfSync.pass(api, book, mine).then(function (done) {
    assert.equal(done.status, 'ok');
    assert.deepEqual(sent.shelves.lawWeek, [note]);
    assert.deepEqual(sent.shelves.customerWords, ['new here']);
    assert.deepEqual(sent.shelves.positioning, [], 'left out of the settings altogether, a list reads as emptied here');
  });
});

test('sync and the lists\' module lean on no screen\'s module', function () {
  ['synced-lists.js', 'shelf-sync.js'].forEach(function (file) {
    var source = fs.readFileSync(path.join(__dirname, '..', 'src', file), 'utf8');
    ['shelves.js', 'problem-log.js', 'positioning.js', 'law-week.js', 'WriteOnShelves', 'WriteOnProblemLog', 'WriteOnPositioning', 'WriteOnLawWeek']
      .forEach(function (name) { assert.ok(source.indexOf(name) === -1, file + ' names ' + name); });
  });
});
