'use strict';

// The rules of whose the drafts on a device are (ADR 0086; src/whose.js): from the sync books, one per
// account, and the one record in each of what the books don't say. The page: whose-drafts.e2e.test.js.
var test = require('node:test');
var assert = require('node:assert/strict');
var Settings = require('../src/settings.js');
var Whose = require('../src/whose.js');

function draft(id, words) { return { id: id, title: words, meta: {}, filePath: '/x.md' }; }
function entry(n, sum) { return { id: 'S' + n, head: 'v' + n, sum: sum || 'sum' }; }
function book(ids) {
  var map = {};
  ids.forEach(function (id, i) { map[id] = entry(i); });
  return { map: map, gone: [] };
}
function log(days, celebrated) { return { days: days || {}, celebrated: celebrated || '' }; }
function day(words, drafts, more) { return Object.assign({ words: words, drafts: drafts || {} }, more); }
/** What is on the device: settings over the defaults, a log and starters. */
function things(settings, aLog, kept) {
  return Whose.thingsOf(Object.assign(Settings.defaults(), settings), aLog || log(), { kept: kept || [] });
}
function words(list) { return list.map(function (text) { return { text: text, addedAt: 1 }; }); }
function texts(list) { return list.map(function (w) { return w.text; }); }

test('a draft is the account’s whose book has it; one in no book is nobody’s and shown to anyone', function () {
  var books = {};
  assert.deepEqual([Whose.turn(books), Whose.noted(books), Whose.shows(books, 'x')], [null, false, true]);
  Whose.arrive(books, 'ann', things(), ['x']);
  assert.deepEqual(Whose.turn(books), { id: 'ann', signedIn: true });
  books.ann.map.a = entry(1);
  Whose.leave(books, 'ann', things(), ['a', 'never-sent']);
  assert.deepEqual(Whose.turn(books), { id: 'ann', signedIn: false });
  assert.deepEqual([Whose.owners(books, 'a'), Whose.owners(books, 'never-sent'), Whose.owners(books, 'later')], [['ann'], ['ann'], []]);
  assert.equal(Whose.shows(books, 'a'), true, 'signed out, they are still here');
  Whose.arrive(books, 'ben', things(), ['a', 'never-sent', 'later']);
  assert.deepEqual(['a', 'never-sent', 'later'].map(function (id) { return Whose.shows(books, id); }), [false, false, true]);
  assert.equal(Whose.leave(books, 'ann', things(), []), false, 'it isn’t her turn to end');
});

test('one account’s turn ends as another’s begins, though no one signed out in between', function () {
  var books = {};
  Whose.arrive(books, 'ann', things(), []);
  Whose.arrive(books, 'ben', things({ customerWords: words(['hers']) }), ['made-by-ann']);
  assert.deepEqual([Whose.owners(books, 'made-by-ann'), texts(books.ann.here.things.settings.customerWords)], [['ann'], ['hers']]);
  assert.deepEqual(Whose.arrive(books, 'ann', things(), []).settings.customerWords, words(['hers']));
});

test('what nobody made goes to the next account, and each account’s own comes back with it', function () {
  var books = {};
  var hers = things({ customerWords: words(['a']), draftFolders: ['Ann'], dailyGoal: 300, provider: 'openai' }, log({ '2026-12-01': day(50, { a: 50 }, { sprints: [{ minutes: 5, words: 5, endedAt: 9 }] }) }, '2026-12-01'), [{ id: 'k1' }]);
  Whose.arrive(books, 'ann', hers, []);
  Whose.leave(books, 'ann', hers, []);
  var since = things({ customerWords: words(['n', 'a']), draftFolders: ['Ann', 'New'], dailyGoal: 300, provider: 'openai', nudgeAfter: 90 },
    Object.assign(log({ '2026-12-01': day(70, { a: 60, n: 10 }, { sprints: [{ minutes: 5, words: 5, endedAt: 9 }] }), '2026-12-02': day(4, { n: 4 }) }, '2026-12-01'), { recapShown: '2026-12-02' }), [{ id: 'k2' }, { id: 'k1' }]);
  var bens = Whose.arrive(books, 'ben', since, []);
  assert.deepEqual([texts(bens.settings.customerWords), bens.settings.draftFolders, bens.settings.dailyGoal, bens.settings.provider, bens.settings.nudgeAfter], [['n'], ['New'], 0, 'none', 90]);
  assert.deepEqual(bens.log, { days: { '2026-12-01': day(20, { a: 10, n: 10 }, { sprints: [] }), '2026-12-02': day(4, { n: 4 }) }, celebrated: '', recapShown: '2026-12-02' });
  assert.deepEqual(bens.starters.kept, [{ id: 'k2' }]);
  Whose.leave(books, 'ben', bens, []);
  var again = Whose.arrive(books, 'ann', bens, []);
  assert.deepEqual(again.settings, hers.settings);
  assert.deepEqual([again.log.days['2026-12-01'].words, again.starters.kept], [50, [{ id: 'k1' }]]);
  assert.equal('things' in books.ann.here, false, 'they are here again, not kept twice');
});

test('the same account back at once keeps what is here; an entry gone from its shelves meanwhile is there again', function () {
  var books = {};
  Whose.arrive(books, 'ann', things(), []);
  Whose.leave(books, 'ann', things({ customerWords: words(['a', 'b']), draftFolders: ['F'] }), []);
  var back = Whose.arrive(books, 'ann', things({ customerWords: words(['b', 'c']), dailyGoal: 9 }), []);
  assert.deepEqual([texts(back.settings.customerWords), back.settings.draftFolders, back.settings.dailyGoal], [['b', 'c', 'a'], [], 9]);
});

test('only the account signed in deletes its draft for good; signed out, the draft waits out of the Library', function () {
  var books = {};
  Whose.arrive(books, 'ann', things(), []);
  books.ann.map.a = entry(1);
  books.ann.map.b = entry(2);
  Whose.claim(books, 'ann', ['unsent']);
  assert.deepEqual([Whose.letGo(books, 'a'), Whose.letGo(books, 'unsent'), books.ann.gone, books.ann.here.drafts], [true, true, ['S1'], []]);
  Whose.leave(books, 'ann', things(), []);
  assert.deepEqual([Whose.letGo(books, 'b'), Whose.shows(books, 'b'), books.ann.gone], [false, false, ['S1']]);
  assert.equal(Whose.letGo(books, 'nobodys'), true);
  Whose.arrive(books, 'ann', things(), []);
  assert.equal(Whose.shows(books, 'b'), true);
  assert.equal(Whose.letGo({}, 'x'), true, 'with no account, as ever');
  var before = { ann: book(['a']) };
  assert.deepEqual([Whose.shows(before, 'a'), Whose.letGo(before, 'a'), Whose.shows(before, 'a')], [true, false, false], 'and with no turn noted');
});

test('a version kept apart is the account’s whose draft it was', function () {
  var books = {};
  Whose.arrive(books, 'ann', things(), []);
  books.ann.map.a = entry(1);
  Whose.copied(books, 'a', 'copy-1');
  assert.deepEqual(Whose.owners(books, 'copy-1'), [], 'shown, it is sent as any new draft is');
  Whose.arrive(books, 'ben', things(), []);
  Whose.copied(books, 'a', 'copy-2');
  assert.deepEqual(Whose.owners(books, 'copy-2'), ['ann']);
});

test('taken off the device: the drafts and the shelves the account has; what only this device had waits', function () {
  var books = {};
  Whose.arrive(books, 'ann', things(), []);
  books.ann.map.a = entry(1);
  books.ann.shelves = { head: 'h', last: {} };
  var hers = things({ customerWords: words(['a']), draftFolders: ['F'], dailyGoal: 5 }, log({ '2026-12-01': day(5, { a: 5 }) }));
  Whose.leave(books, 'ann', hers, []);
  var left = Whose.takeAway(books, 'ann', ['a'], hers);
  assert.deepEqual(left, things());
  assert.deepEqual([books.ann.map, 'shelves' in books.ann, Whose.turn(books), Whose.shows(books, 'a')], [{}, false, null, false]);
  var next = Whose.arrive(books, 'ben', things({}, log({ '2026-12-01': day(3) })), []);
  assert.equal(next.log.days['2026-12-01'].words, 3, 'what nobody wrote since is whole');
  var back = Whose.arrive(books, 'ann', things(), []);
  assert.deepEqual([back.settings.customerWords, back.settings.draftFolders, back.settings.dailyGoal, back.log.days['2026-12-01'].words], [[], ['F'], 5, 5]);
});

/** Books of two accounts with no turn noted yet. */
function together() {
  var books = { ann: book(['a', 'both']), ben: book(['b', 'both']) };
  books.ann.shelves = { head: 1, last: { customerWords: words(['a', 'both']) } };
  books.ben.shelves = { head: 1, last: { customerWords: words(['b', 'both']) } };
  return books;
}
var MIXED = things({ customerWords: words(['a', 'b', 'both', 'new']), dailyGoal: 400 }, log({ '2026-12-01': day(17, { a: 1, b: 2, both: 4, unsent: 10 }) }));

test('the first turn noted: each account with a book has what may be its own, and a new one starts with nothing of theirs', function () {
  assert.equal(Whose.shows(together(), 'a'), true, 'until someone signs in, as before');
  var ann = Whose.arrive(together(), 'ann', MIXED, []);
  assert.deepEqual([texts(ann.settings.customerWords), ann.settings.dailyGoal, ann.log.days['2026-12-01'].words], [['a', 'both', 'new'], 400, 15]);
  var books = together();
  var cat = Whose.arrive(books, 'cat', MIXED, []);
  assert.deepEqual(cat, things());
  assert.deepEqual(['a', 'b', 'both'].map(function (id) { return Whose.shows(books, id); }), [false, false, false]);
  assert.deepEqual(texts(Whose.arrive(books, 'ben', cat, []).settings.customerWords), ['b', 'both', 'new']);
});

test('a draft in two books becomes one account’s: the words as they are stay with whom they are from', function () {
  var ways = { sumOf: function (doc) { return doc.title; }, copyId: function (id, user) { return id + '-' + user; } };
  function shared(hers, his) {
    var books = { ann: book([]), ben: book([]) };
    books.ann.map.d = entry(1, hers);
    books.ben.map.d = entry(2, his);
    return books;
  }
  var sent = shared('now', 'now');
  assert.deepEqual(Whose.unshare(sent, [draft('d', 'now'), draft('e', 'other')], 'ann', ways), []);
  assert.deepEqual([Whose.owners(sent, 'd'), sent.ben.map], [['ann'], {}], 'his comes from the server again');
  var his = shared('before', 'now');
  assert.deepEqual([Whose.unshare(his, [draft('d', 'now')], 'ann', ways), Whose.owners(his, 'd')], [[], ['ben']]);
  var unknown = shared('before', 'earlier');
  var copies = Whose.unshare(unknown, [draft('d', 'now')], 'ann', ways);
  assert.deepEqual(copies, [{ id: 'd-ben', title: 'now', meta: {}, filePath: null }]);
  assert.deepEqual([Whose.owners(unknown, 'd'), Whose.owners(unknown, 'd-ben'), unknown.ben.map['d-ben'].id], [['ann'], ['ben'], 'S2']);
  assert.deepEqual(Whose.unshare(shared('x', 'x'), [draft('d', 'x')], 'cat', ways), [], 'another’s sharing is settled in their own turn');
});

test('a damaged copy is read by the account it is of; of drafts of several, each reads its own', function () {
  var books = {};
  Whose.arrive(books, 'ann', things(), []);
  books.ann.map.aaa = entry(1);
  Whose.arrive(books, 'ben', things(), []);
  books.ben.map.bbb = entry(2);
  function docs(list, who) { return { of: 'docs', raw: JSON.stringify({ docs: list }), who: who }; }
  function read(copy) { return Whose.readable(books, copy); }
  assert.deepEqual([read({ of: 'log', raw: 'x' }), read({ of: 'log', raw: 'x', who: 'ben' }), read({ of: 'log', raw: 'x', who: 'ann' })], ['x', 'x', null]);
  var own = docs([{ id: 'bbb' }, null], 'ben');
  assert.equal(read(own), own.raw);
  assert.equal(read(docs([{ id: 'aaa' }, { id: 'bbb' }, null, { id: 'new' }], 'ben')), '{"docs":[{"id":"bbb"},{"id":"new"}]}');
  assert.equal(read(docs([{ id: 'aaa' }, { id: 'bbb' }, { id: 'new' }], 'ann')), '{"docs":[{"id":"bbb"}]}', 'one that no book has may be hers');
  assert.equal(read({ of: 'docs', raw: '{"docs":[{"id":"aaa"', who: 'ben' }), null, 'cut off, it can’t be told apart');
});

test('what goes with an account is never a credential, and the look of the page stays the device’s', function () {
  var own = Whose.thingsOf(Object.assign(Settings.defaults(), { theme: 'dark', apiKey: 'DUMMY-1', ghost: { siteUrl: 'https://g.example', adminApiKey: 'DUMMY-2' } }), log(), { kept: [] });
  assert.equal(/DUMMY/.test(JSON.stringify(own)), false);
  assert.deepEqual([own.settings.ghost.siteUrl, 'theme' in own.settings, 'apiKey' in own.settings], ['https://g.example', false, false]);
  Whose.LISTS.concat(Whose.CHOICES).forEach(function (name) { assert.ok(name in Settings.DEFAULTS, name); });
});

test('the words: how many, never whose or which', function () {
  assert.equal(Whose.note(0), '');
  assert.equal(Whose.note(1), '1 draft of another account is kept on this device, out of this list. It comes back when that account signs in here.');
  assert.equal(Whose.note(3), '3 drafts of another account are kept on this device, out of this list. They come back when that account signs in here.');
  assert.equal(Whose.backedUp(2, 0), 'Backed up 2 drafts');
  assert.equal(Whose.backedUp(2, 0, 'b.zip'), 'Backed up 2 drafts (b.zip)');
  assert.match(Whose.backedUp(2, 1, 'b.zip'), /\(b\.zip\)\. The 1 draft kept here for another account is not in it\.$/);
  assert.match(Whose.backedUp(2, 4, 'b.zip'), /4 drafts kept here for another account are not in it/);
});
