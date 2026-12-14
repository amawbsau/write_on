'use strict';

// Where you left off (slice K5 of the Keep writing stream, issue #26): the place of the last edit in
// each draft, kept on the device only, and the last line written before it.
var test = require('node:test');
var assert = require('node:assert/strict');
var LeftOff = require('../src/left-off.js');

var BLOCKS = [
  { id: 'b1', text: 'Harbour' },
  { id: 'b2', text: 'The boats came in late. Gulls followed them.' },
  { id: 'b3', text: '' }
];

test('an empty or unreadable book holds no places', function () {
  assert.deepEqual(LeftOff.parse(null), { places: {} });
  assert.deepEqual(LeftOff.parse(''), { places: {} });
  assert.deepEqual(LeftOff.parse('{not json'), { places: {} });
  assert.deepEqual(LeftOff.parse('[1,2]'), { places: {} });
  assert.deepEqual(LeftOff.parse('{"places":"no"}'), { places: {} });
});

test('a stored place is kept only with a block id and a whole offset of 0 or more', function () {
  var raw = JSON.stringify({ places: {
    d1: { block: 'b2', offset: 12 },
    d2: { block: '', offset: 3 },
    d3: { block: 'b1', offset: -1 },
    d4: { block: 'b1', offset: 'x' },
    d5: null,
    d6: { block: 'b1', offset: 2.7 }
  } });
  assert.deepEqual(LeftOff.parse(raw), { places: { d1: { block: 'b2', offset: 12 }, d6: { block: 'b1', offset: 2 } } });
});

test('serialize and parse round-trip', function () {
  var book = LeftOff.remember(LeftOff.parse(null), 'd1', 'b2', 5);
  assert.deepEqual(LeftOff.parse(LeftOff.serialize(book)), book);
});

test('remember keeps the last edit\'s place per draft, as a new book; the same place gives back the same book', function () {
  var empty = LeftOff.parse(null);
  var one = LeftOff.remember(empty, 'd1', 'b2', 5);
  assert.deepEqual(empty, { places: {} }, 'the book given is not changed');
  assert.deepEqual(one.places.d1, { block: 'b2', offset: 5 });
  assert.equal(LeftOff.remember(one, 'd1', 'b2', 5), one);
  var two = LeftOff.remember(one, 'd2', 'b9', 0);
  assert.deepEqual(Object.keys(two.places).sort(), ['d1', 'd2']);
  assert.deepEqual(LeftOff.remember(two, 'd1', 'b3', 1).places.d1, { block: 'b3', offset: 1 });
});

test('remember ignores a place with no draft, no block or a bad offset', function () {
  var book = LeftOff.parse(null);
  assert.equal(LeftOff.remember(book, '', 'b1', 1), book);
  assert.equal(LeftOff.remember(book, 'd1', '', 1), book);
  assert.equal(LeftOff.remember(book, 'd1', 'b1', -2), book);
  assert.equal(LeftOff.remember(book, 'd1', 'b1', NaN), book);
});

test('forget drops a draft\'s place; forgetting one not there gives back the same book', function () {
  var book = LeftOff.remember(LeftOff.remember(LeftOff.parse(null), 'd1', 'b1', 1), 'd2', 'b2', 2);
  assert.deepEqual(Object.keys(LeftOff.forget(book, 'd1').places), ['d2']);
  assert.equal(LeftOff.forget(book, 'nope'), book);
});

test('prune keeps only the drafts still here', function () {
  var book = LeftOff.remember(LeftOff.remember(LeftOff.parse(null), 'd1', 'b1', 1), 'd2', 'b2', 2);
  assert.deepEqual(Object.keys(LeftOff.prune(book, ['d2', 'd3']).places), ['d2']);
  assert.equal(LeftOff.prune(book, ['d1', 'd2']), book, 'nothing to drop: the same book');
});

test('the place in a draft: its block and offset, clamped to the block\'s text, with the last line before it', function () {
  var book = LeftOff.remember(LeftOff.parse(null), 'd1', 'b2', 44);
  assert.deepEqual(LeftOff.placeIn(book, 'd1', BLOCKS), { blockId: 'b2', offset: 44, line: 'Gulls followed them.' });
  var past = LeftOff.remember(book, 'd1', 'b2', 999);
  assert.equal(LeftOff.placeIn(past, 'd1', BLOCKS).offset, 44, 'clamped to the text');
  var mid = LeftOff.remember(book, 'd1', 'b2', 22);
  assert.equal(LeftOff.placeIn(mid, 'd1', BLOCKS).line, 'The boats came in late', 'the line runs up to the caret');
});

test('no place for a draft never edited, or whose block has gone', function () {
  var book = LeftOff.remember(LeftOff.parse(null), 'd1', 'gone', 3);
  assert.equal(LeftOff.placeIn(book, 'd1', BLOCKS), null);
  assert.equal(LeftOff.placeIn(book, 'd2', BLOCKS), null);
});

test('at the start of an empty block, the last line is the one in the blocks before it', function () {
  var book = LeftOff.remember(LeftOff.parse(null), 'd1', 'b3', 0);
  assert.equal(LeftOff.placeIn(book, 'd1', BLOCKS).line, 'Gulls followed them.');
  var first = LeftOff.remember(LeftOff.parse(null), 'd1', 'b1', 0);
  assert.equal(LeftOff.placeIn(first, 'd1', BLOCKS).line, '', 'nothing written before the very start');
});

test('the last line: the last sentence or line before the caret, trimmed', function () {
  assert.equal(LeftOff.lastLine('One. Two!  Three?', 17), 'Three?');
  assert.equal(LeftOff.lastLine('First line\nSecond line', 22), 'Second line');
  assert.equal(LeftOff.lastLine('He said "Go." She went.', 23), 'She went.');
  assert.equal(LeftOff.lastLine('Ends here. ', 11), 'Ends here.');
  assert.equal(LeftOff.lastLine('   ', 3), '');
  assert.equal(LeftOff.lastLine('', 0), '');
  assert.equal(LeftOff.lastLine(null, 4), '');
});

test('a long last line keeps its end, cut at a word, after an ellipsis', function () {
  var words = [];
  for (var i = 0; i < 40; i += 1) words.push('word' + i);
  var text = words.join(' ');
  var line = LeftOff.lastLine(text, text.length);
  assert.ok(line.length <= LeftOff.LINE_LIMIT + 1, 'at most the limit and the ellipsis');
  assert.ok(line.indexOf('…') === 0, 'starts with an ellipsis');
  assert.ok(/ word39$/.test(line) || /word39$/.test(line), 'keeps the end');
  assert.ok(/^…word\d+ /.test(line), 'starts on a whole word');
  var unbroken = new Array(200).join('x');
  assert.equal(LeftOff.lastLine(unbroken, unbroken.length).length, LeftOff.LINE_LIMIT + 1, 'one long word is cut at the limit');
});

// K7: the note clears itself (issue #26, the owner's decision of 14 December 2026).

test('the note fades after about 8 seconds, and has no timer while the setting is off', function () {
  assert.equal(LeftOff.FADE_AFTER_MS, 8000);
  assert.equal(LeftOff.fadeDelay(true), 8000);
  assert.equal(LeftOff.fadeDelay(false), null);
  assert.equal(LeftOff.fadeDelay(undefined), null);
});

test('the note clears on the first change to the text, not on a caret move or a selection', function () {
  var shown = 'Harbour\nThe boats came in late.';
  assert.equal(LeftOff.clearsNote(shown, shown), false, 'the text as it was: a caret move or a selection');
  assert.equal(LeftOff.clearsNote(shown, shown + 'x'), true, 'a letter typed');
  assert.equal(LeftOff.clearsNote(shown, 'Harbour\nThe boats came in.'), true, 'a word cut');
  assert.equal(LeftOff.clearsNote(null, shown), false, 'no note shown: nothing to clear');
});
