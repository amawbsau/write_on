'use strict';

// Writing help, item 4b (issue #22): the author's own watch list (phrases they know they
// overuse, asked about like the lists' entries) and "never check" (phrases, and whole lists,
// not to be asked about), kept as settings and turned into the phrase matcher's options.
var test = require('node:test');
var assert = require('node:assert/strict');
var WatchList = require('../src/watch-list.js');
var PhraseLists = require('../src/phrase-lists.js');

var IDS = PhraseLists.LISTS.map(function (l) { return l.id; });

function para(id, text) {
  return { id: id, text: text };
}

test('phrases are read one a line, trimmed, spaces closed up, blanks and repeats left out', function () {
  assert.deepEqual(WatchList.phrases('  at the end of the day \n\nTo be honest\r\nat  the END of the day\n  \n'),
    ['at the end of the day', 'To be honest']);
  assert.deepEqual(WatchList.phrases(''), []);
  assert.deepEqual(WatchList.phrases(undefined), []);
});

test('a phrase keeps no character the matcher splits its lists on, and needs a letter or a figure', function () {
  assert.deepEqual(WatchList.phrases('this|that\nfoo=bar\n—\n...\n42 ways'), ['this that', 'foo bar', '42 ways']);
});

test('a phrase is cut to a sensible length, and the list to a sensible count', function () {
  var long = new Array(200).join('word ');
  assert.equal(WatchList.phrases(long)[0].length <= WatchList.MAX_LENGTH, true);
  var many = [];
  for (var i = 0; i < WatchList.MAX_PHRASES + 20; i += 1) many.push('phrase ' + i);
  assert.equal(WatchList.phrases(many.join('\n')).length, WatchList.MAX_PHRASES);
});

test('a stored list is read back as phrases, whatever was stored', function () {
  assert.deepEqual(WatchList.stored(['really', ' really ', 7, 'quite']), ['really', '7', 'quite']);
  assert.deepEqual(WatchList.stored('really'), []);
  assert.deepEqual(WatchList.stored(null), []);
});

test('the lists turned off are only lists the app knows, once each', function () {
  assert.deepEqual(WatchList.listsOff(['cliches', 'nope', 'cliches', 'hedges'], IDS), ['cliches', 'hedges']);
  assert.deepEqual(WatchList.listsOff('cliches', IDS), []);
});

test('phrases are written back one a line, for the settings field', function () {
  assert.equal(WatchList.text(['a', 'b c']), 'a\nb c');
  assert.equal(WatchList.text(undefined), '');
});

test('a phrase is added to a list once, whatever its case or spacing', function () {
  assert.deepEqual(WatchList.withPhrase(['in the event of'], 'Experts  agree'), ['in the event of', 'Experts agree']);
  assert.deepEqual(WatchList.withPhrase(['in the event of'], 'In the  EVENT of'), ['in the event of']);
  assert.deepEqual(WatchList.withPhrase(undefined, 'x'), ['x']);
  assert.deepEqual(WatchList.withPhrase(['x'], '  '), ['x']);
});

test('with nothing set, every list is asked and nothing skipped', function () {
  var opts = WatchList.options({}, IDS);
  assert.deepEqual(opts.lists, IDS);
  assert.deepEqual(opts.skip, []);
});

test('the watch list is asked first, in the matcher’s own shape, with its own question', function () {
  var opts = WatchList.options({ phraseWatchList: ['at the end of the day', 'quite'] }, IDS);
  var watch = opts.lists[0];
  assert.equal(watch.id, 'watch');
  assert.equal(watch.label, 'Your watch list');
  assert.deepEqual(watch.entries, [{ source: 'author', phrases: 'at the end of the day|quite' }]);
  assert.deepEqual(opts.lists.slice(1), IDS);
  var found = PhraseLists.find([para('a', 'At the end of the day it was quite good.')], opts);
  assert.deepEqual(found.map(function (f) { return [f.list, f.words, f.source]; }),
    [['watch', 'At the end of the day', 'author'], ['watch', 'quite', 'author']]);
  assert.equal(found[1].question, '“quite”: on your watch list. Is it what you mean here?');
});

test('a watch-list phrase that a list also holds is asked as the author’s', function () {
  var opts = WatchList.options({ phraseWatchList: ['in the event of'] }, IDS);
  var found = PhraseLists.find([para('a', 'We met in the event of rain.')], opts);
  assert.equal(found.length, 1);
  assert.equal(found[0].list, 'watch');
});

test('"never check" skips its phrases, the watch list’s too, and turned-off lists are not asked', function () {
  var settings = {
    phraseWatchList: ['quite'],
    phraseNeverCheck: ['In the event of', 'quite'],
    phraseListsOff: ['weasel']
  };
  var opts = WatchList.options(settings, IDS);
  assert.deepEqual(opts.skip, ['In the event of', 'quite']);
  assert.equal(opts.lists.some(function (l) { return l === 'weasel'; }), false);
  var found = PhraseLists.find([para('a', 'In the event of rain, experts agree it was quite a blessing in disguise.')], opts);
  assert.deepEqual(found.map(function (f) { return f.words; }), ['blessing in disguise']);
});

test('the settings are read as stored, so a bad value asks as if nothing were set', function () {
  var opts = WatchList.options({ phraseWatchList: 'quite', phraseNeverCheck: 3, phraseListsOff: { a: 1 } }, IDS);
  assert.deepEqual(opts, { lists: IDS, skip: [] });
  assert.deepEqual(WatchList.options(undefined, IDS), { lists: IDS, skip: [] });
});

test('what the options were made from, so a change to them asks again', function () {
  var a = WatchList.optionsKey({ phraseWatchList: ['quite'] });
  assert.equal(a, WatchList.optionsKey({ phraseWatchList: ['quite'], other: 1 }));
  assert.notEqual(a, WatchList.optionsKey({ phraseWatchList: ['quite'], phraseNeverCheck: ['quite'] }));
  assert.notEqual(a, WatchList.optionsKey({ phraseWatchList: ['quite'], phraseListsOff: ['wordy'] }));
});
