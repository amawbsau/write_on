'use strict';

// Syncing the shelves with the hosted app (issue #42, CM12; docs/adr/0014; src/shelf-sync.js):
// only the three shelves are picked from the settings; a three-way merge against what was last
// synced keeps every entry added on either side and drops one only when it was deleted on one side
// and left alone on the other; a pass reads the account's record, merges, saves it on the version
// it read, and tries again once after a conflict. The page's wiring: shelf-sync.e2e.test.js.
var test = require('node:test');
var assert = require('node:assert/strict');
var ShelfSync = require('../src/shelf-sync.js');

var EMPTY = { proofShelf: [], customerWords: [], swipeFile: [], problemLog: [], positioning: [], lawWeek: [] };

function shelves(words, proof, swipe, problems, positioning, lawWeek) {
  return {
    proofShelf: proof || [], customerWords: words || [], swipeFile: swipe || [], problemLog: problems || [], positioning: positioning || [],
    lawWeek: lawWeek || []
  };
}

var PROBLEM = { text: 'Overheating in the loft', who: 'self-builders', heard: 7, pain: 'costly', now: '', fit: 'fits' };

test('only the shelves, the problem log and the positioning card are picked from the settings: the AI switch, keys and the rest stay here', function () {
  var settings = {
    proofShelf: [{ kind: 'result', text: 'A', source: '' }], customerWords: ['b'], swipeFile: [{ text: 'C', note: '' }],
    problemLog: [PROBLEM], positioning: [{ kind: 'avoid', text: 'eco' }],
    aiSendShelves: true, aiKey: 'DUMMY', glossary: [{ term: 'MVHR' }], theme: 'dark'
  };
  assert.deepEqual(ShelfSync.pick(settings), shelves(['b'], [{ kind: 'result', text: 'A', source: '' }], [{ text: 'C', note: '' }], [PROBLEM], [{ kind: 'avoid', text: 'eco' }]));
  assert.deepEqual(ShelfSync.pick({ customerWords: 'not a list' }), EMPTY);
  assert.deepEqual(ShelfSync.pick(null), EMPTY);
  var picked = ShelfSync.pick(settings);
  picked.customerWords.push('changed');
  assert.deepEqual(settings.customerWords, ['b'], 'a copy, not the settings\' own lists');
});

test('a merge keeps what either side added, and what the other side edited', function () {
  var base = shelves(['warm', 'quiet']);
  var mine = shelves(['mine new', 'warm', 'quiet']);
  var theirs = shelves(['theirs new', 'warm', 'quiet']);
  assert.deepEqual(ShelfSync.merge(base, mine, theirs).customerWords, ['theirs new', 'mine new', 'warm', 'quiet']);
  var proofBase = shelves([], [{ kind: 'result', text: 'Measured', source: '' }]);
  var proofTheirs = shelves([], [{ kind: 'result', text: 'Measured', source: 'PHPP' }]);
  assert.deepEqual(ShelfSync.merge(proofBase, proofBase, proofTheirs).proofShelf, [{ kind: 'result', text: 'Measured', source: 'PHPP' }], 'their edit wins over no change here');
  var proofMine = shelves([], [{ kind: 'testimonial', text: 'Measured', source: '' }]);
  assert.deepEqual(ShelfSync.merge(proofBase, proofMine, proofTheirs).proofShelf, [{ kind: 'testimonial', text: 'Measured', source: '' }], 'edited on both sides, this side\'s stays');
});

test('a merge drops an entry deleted on one side and left alone on the other, matching text whatever its case', function () {
  var base = shelves(['Warm', 'quiet', 'dry']);
  assert.deepEqual(ShelfSync.merge(base, shelves(['Warm', 'dry']), shelves(['warm', 'quiet'])).customerWords, ['warm'], 'their change of case is an edit');
  var swipeBase = shelves([], [], [{ text: 'Think small.', note: '' }]);
  assert.deepEqual(ShelfSync.merge(swipeBase, swipeBase, EMPTY).swipeFile, [], 'deleted there');
  assert.deepEqual(ShelfSync.merge(swipeBase, EMPTY, shelves([], [], [{ text: 'Think small.', note: 'edited' }])).swipeFile, [{ text: 'Think small.', note: 'edited' }], 'deleted here but edited there: kept');
  assert.deepEqual(ShelfSync.merge(null, shelves(['a']), null).customerWords, ['a'], 'with nothing before, nothing is deleted');
});

test('the problem log merges as a shelf: a problem heard again on one side takes that count, one added on each side is kept', function () {
  var base = shelves([], [], [], [PROBLEM]);
  var heard = Object.assign({}, PROBLEM, { heard: 8 });
  var added = { text: 'Mould behind wardrobes', who: '', heard: 1, pain: 'severe', now: '', fit: 'partly' };
  assert.deepEqual(ShelfSync.merge(base, shelves([], [], [], [PROBLEM, added]), shelves([], [], [], [heard])).problemLog, [heard, added]);
  assert.deepEqual(ShelfSync.merge(base, base, shelves()).problemLog, [], 'deleted there, untouched here: gone');
});

test('the positioning card knows an entry by its kind and text: a word both used and avoided stays twice', function () {
  var base = shelves([], [], [], [], [{ kind: 'who', text: 'builders' }]);
  var mine = shelves([], [], [], [], [{ kind: 'who', text: 'builders' }, { kind: 'use', text: 'measured' }]);
  var theirs = shelves([], [], [], [], [{ kind: 'who', text: 'builders' }, { kind: 'avoid', text: 'Measured' }]);
  assert.deepEqual(ShelfSync.merge(base, mine, theirs).positioning, [
    { kind: 'avoid', text: 'Measured' }, { kind: 'who', text: 'builders' }, { kind: 'use', text: 'measured' }
  ]);
});

test('a record saved by an older page, with no problem log or card, deletes nothing here', function () {
  var old = { proofShelf: [], customerWords: ['a'], swipeFile: [] };
  var here = shelves(['a'], [], [], [PROBLEM], [{ kind: 'avoid', text: 'eco' }]);
  var merged = ShelfSync.merge(shelves(['a']), here, old);
  assert.deepEqual(merged.problemLog, [PROBLEM]);
  assert.deepEqual(merged.positioning, [{ kind: 'avoid', text: 'eco' }]);
});

// A law a week (issue #166, ML1; docs/adr/0026): its start date and notes ride in the same record.
var START = { kind: 'start', text: '2026-12-14' };

test('a law a week is picked with the shelves, and kept when a record from an older page leaves it out', function () {
  assert.deepEqual(ShelfSync.pick({ lawWeek: [START] }).lawWeek, [START]);
  var here = shelves([], [], [], [], [], [START]);
  assert.deepEqual(ShelfSync.merge(shelves(), here, { proofShelf: [], customerWords: [], swipeFile: [] }).lawWeek, [START]);
});

test('a law a week knows an entry by its kind and law: one start, one note a law, edited on either side', function () {
  var note = { kind: 'note', law: 'focus', text: 'Measured.' };
  var base = shelves([], [], [], [], [], [START, note]);
  var restarted = { kind: 'start', text: '2027-05-17' };
  var edited = { kind: 'note', law: 'focus', text: 'Measured, not modelled.' };
  var ladder = { kind: 'note', law: 'ladder', text: 'Third.' };
  assert.deepEqual(ShelfSync.merge(base, shelves([], [], [], [], [], [START, edited]), shelves([], [], [], [], [], [restarted, note, ladder])).lawWeek,
    [ladder, restarted, edited], 'their restart and new note, my edit: one start, one note on Focus');
  assert.deepEqual(ShelfSync.merge(base, shelves([], [], [], [], [], [note]), shelves([], [], [], [], [], [START, note])).lawWeek, [note], 'turned off here');
});

function fakeApi(record) {
  var api = { record: record || { shelves: null, head: null, updatedAt: null }, calls: [], next: 1, replies: {} };
  api.get = function (route) {
    api.calls.push('GET ' + route);
    return Promise.resolve(api.replies.get || { status: 200, json: JSON.parse(JSON.stringify(api.record)) });
  };
  api.put = function (route, body) {
    api.calls.push('PUT ' + route);
    if (api.replies.put) return Promise.resolve(api.replies.put);
    if (api.beforePut) api.beforePut();
    if (body.base !== api.record.head) return Promise.resolve({ status: 409, json: { error: 'conflict', head: api.record.head } });
    api.record = { shelves: body.shelves, head: 'h' + api.next++, updatedAt: 1 };
    return Promise.resolve({ status: 200, json: { head: api.record.head, updatedAt: 1 } });
  };
  return api;
}

test('the first pass sends this device\'s shelves and notes what was synced in the book', async function () {
  var api = fakeApi();
  var book = { map: {}, gone: [] };
  var run = await ShelfSync.pass(api, book, shelves(['warm feet']));
  assert.equal(run.status, 'ok');
  assert.deepEqual(run.shelves, shelves(['warm feet']));
  assert.deepEqual(api.record.shelves, shelves(['warm feet']));
  assert.deepEqual(book.shelves, { head: 'h1', last: shelves(['warm feet']) });
  api.calls = [];
  await ShelfSync.pass(api, book, shelves(['warm feet']));
  assert.deepEqual(api.calls, ['GET /api/shelves'], 'nothing changed, nothing is sent');
});

test('with nothing on either side, nothing is sent', async function () {
  var api = fakeApi();
  var book = { map: {}, gone: [] };
  var run = await ShelfSync.pass(api, book, EMPTY);
  assert.deepEqual(run, { status: 'ok', shelves: EMPTY });
  assert.deepEqual(api.calls, ['GET /api/shelves']);
  assert.deepEqual(book.shelves, { head: null, last: EMPTY });
});

test('another device\'s shelves come in, merged with this one\'s; a deletion here goes out', async function () {
  var api = fakeApi({ shelves: shelves(['from the phone']), head: 'p1', updatedAt: 1 });
  var book = { map: {}, gone: [] };
  var run = await ShelfSync.pass(api, book, shelves(['from the laptop']));
  assert.deepEqual(run.shelves.customerWords, ['from the phone', 'from the laptop']);
  assert.deepEqual(api.record.shelves.customerWords, ['from the phone', 'from the laptop']);
  run = await ShelfSync.pass(api, book, shelves(['from the laptop']));
  assert.deepEqual(api.record.shelves.customerWords, ['from the laptop'], 'deleted here, deleted there');
  assert.deepEqual(run.shelves.customerWords, ['from the laptop']);
});

test('the account\'s record gone (a restore, a new account) is filled again from here, not emptied here', async function () {
  var api = fakeApi();
  var book = { map: {}, gone: [], shelves: { head: 'old', last: shelves(['kept here']) } };
  var run = await ShelfSync.pass(api, book, shelves(['kept here']));
  assert.deepEqual(run.shelves.customerWords, ['kept here']);
  assert.deepEqual(api.record.shelves.customerWords, ['kept here']);
});

test('a save that meets another device\'s save merges again and saves once more', async function () {
  var api = fakeApi({ shelves: shelves(['one']), head: 'p1', updatedAt: 1 });
  var book = { map: {}, gone: [], shelves: { head: 'p1', last: shelves(['one']) } };
  api.beforePut = function () {
    api.beforePut = null;
    api.record = { shelves: shelves(['one', 'from the phone meanwhile']), head: 'p2', updatedAt: 2 };
  };
  var run = await ShelfSync.pass(api, book, shelves(['mine', 'one']));
  assert.equal(run.status, 'ok');
  assert.deepEqual(api.record.shelves.customerWords, ['from the phone meanwhile', 'mine', 'one']);
  assert.deepEqual(run.shelves, api.record.shelves);
});

test('offline, signed out, or a server that keeps refusing: the pass says so and the book is unchanged', async function () {
  var book = { map: {}, gone: [] };
  var api = fakeApi();
  api.replies.get = { status: 0, json: null };
  assert.equal((await ShelfSync.pass(api, book, shelves(['a']))).status, 'offline');
  api.replies.get = { status: 401, json: null };
  assert.equal((await ShelfSync.pass(api, book, shelves(['a']))).status, 'signedOut');
  api.replies.get = { status: 500, json: null };
  assert.equal((await ShelfSync.pass(api, book, shelves(['a']))).status, 'failed');
  api.replies.get = { status: 200, json: null };
  assert.equal((await ShelfSync.pass(api, book, shelves(['a']))).status, 'failed');
  delete api.replies.get;
  api.replies.put = { status: 0, json: null };
  assert.equal((await ShelfSync.pass(api, book, shelves(['a']))).status, 'offline');
  api.replies.put = { status: 413, json: { error: 'too_large' } };
  assert.equal((await ShelfSync.pass(api, book, shelves(['a']))).status, 'failed');
  api.replies.put = { status: 409, json: { error: 'conflict', head: 'x' } };
  var stuck = await ShelfSync.pass(api, book, shelves(['a']));
  assert.equal(stuck.status, 'failed', 'two conflicts in a row: it tries again at the next pass');
  assert.equal('shelves' in book, false);
});

// Each synced list owns its identity (ADR 0014/0021/0026): the merge's key is the list's own key.
var Shelves = require('../src/shelves.js');
var ProblemLog = require('../src/problem-log.js');
var Positioning = require('../src/positioning.js');
var LawWeek = require('../src/law-week.js');

test('the merge keys each list by the list module\'s own keyOf', function () {
  assert.equal(ShelfSync.KEYS.proofShelf, Shelves.keyOf);
  assert.equal(ShelfSync.KEYS.customerWords, Shelves.keyOf);
  assert.equal(ShelfSync.KEYS.swipeFile, Shelves.keyOf);
  assert.equal(ShelfSync.KEYS.problemLog, ProblemLog.keyOf);
  assert.equal(ShelfSync.KEYS.positioning, Positioning.keyOf);
  assert.equal(ShelfSync.KEYS.lawWeek, LawWeek.keyOf);
  assert.deepEqual(Object.keys(ShelfSync.KEYS).sort(), ShelfSync.NAMES.slice().sort());
});

test('each list\'s key is its entry\'s identity: text in any case; kind and text; kind and law', function () {
  assert.equal(Shelves.keyOf('Warm Room'), 'warm room');
  assert.equal(Shelves.keyOf({ kind: 'result', text: 'Warm Room' }), 'warm room');
  assert.equal(Shelves.keyOf({}), '');
  assert.equal(ProblemLog.keyOf({ text: 'Overheating' }), 'overheating');
  assert.equal(Positioning.keyOf({ kind: 'avoid', text: 'Eco' }), 'avoid\neco');
  assert.equal(Positioning.keyOf(null), '\n');
  assert.equal(LawWeek.keyOf({ kind: 'note', law: 'leadership', text: 'x' }), 'note\nleadership');
  assert.equal(LawWeek.keyOf({ kind: 'start', text: '2026-01-05' }), 'start\n');
});

test('keptList makes each entry, keeps the first of each key and stops at the cap', function () {
  var made = Shelves.keptList(['a', 'A', null, 'b', 'c'], function (x) { return x; }, Shelves.keyOf, 2);
  assert.deepEqual(made, ['a', 'b']);
  assert.deepEqual(Shelves.keptList('nope', String, String, 5), []);
});
