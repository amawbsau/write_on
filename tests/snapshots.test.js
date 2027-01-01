'use strict';

// Compare with an earlier snapshot (writing help item 8, issue #22): the word-level comparison
// Time-Lapse shows, the then-and-now table, the snapshot's names, and the rules for keeping every
// snapshot (ADR 0009): the recent ones with the draft, older ones archived, an optional time limit,
// and a warning before storage is full. Times are passed in.
var test = require('node:test');
var assert = require('node:assert/strict');
var Snap = require('../src/snapshots.js');

var DAY = 24 * 60 * 60 * 1000;
var NOW = new Date(2026, 11, 13, 12, 0, 0).getTime();

function block(id, text, extra) {
  return Object.assign({ id: id, type: 'p', ghosted: false, variants: [text], activeVariant: 0 }, extra || {});
}

function snap(id, timestamp, label) {
  return { id: id, label: label || 'Edit milestone', timestamp: timestamp, words: 0, blocksJson: '[]' };
}

function texts(parts) {
  return parts.map(function (p) { return p.type + ':' + p.text; });
}

test('words compare word by word, runs of a kind together', function () {
  assert.deepEqual(texts(Snap.wordDiff('The boats came in late.', 'The fishing boats came in early.')), [
    'same:The', 'add:fishing', 'same:boats came in', 'del:late.', 'add:early.'
  ]);
  assert.deepEqual(Snap.wordDiff('', ''), []);
  assert.deepEqual(texts(Snap.wordDiff('', 'New words')), ['add:New words']);
  assert.deepEqual(texts(Snap.wordDiff('Old words', '  ')), ['del:Old words']);
});

test('paragraphs line up by id: changed, added, taken out (where they stood) and unchanged', function () {
  var then = [block('a', 'One two.'), block('b', 'Gone now.'), block('c', 'Same here.'), block('d', 'Also gone.')];
  var now = [block('n', 'Brand new.'), block('a', 'One three.'), block('c', 'Same here.')];
  var rows = Snap.compareBlocks(then, now);
  assert.deepEqual(rows.map(function (r) { return r.id + ':' + r.status; }), [
    'n:added', 'a:changed', 'b:removed', 'c:same', 'd:removed'
  ]);
  assert.deepEqual(texts(rows[1].parts), ['same:One', 'del:two.', 'add:three.']);
  assert.deepEqual(texts(rows[2].parts), ['del:Gone now.']);
  assert.deepEqual(texts(rows[0].parts), ['add:Brand new.']);
});

test('a paragraph taken out before any kept one goes first; text is read by the reader given', function () {
  var then = [block('x', 'Opening.'), block('a', 'Kept.')];
  var now = [block('a', 'Kept.')];
  assert.deepEqual(Snap.compareBlocks(then, now).map(function (r) { return r.id + ':' + r.status; }), ['x:removed', 'a:same']);
  var upper = function (b) { return b.id === 'a' ? 'KEPT' : 'Opening.'; };
  assert.equal(Snap.compareBlocks(then, now, upper)[1].parts[0].text, 'KEPT');
  var alt = block('q', 'first', { variants: ['first', 'second'], activeVariant: 1 });
  assert.equal(Snap.shownText(alt), 'second');
  assert.equal(Snap.shownText({ id: 'z' }), '');
});

test('the comparison is summed up in words', function () {
  var rows = [{ status: 'changed' }, { status: 'changed' }, { status: 'added' }, { status: 'removed' }, { status: 'same' }];
  assert.equal(Snap.summary(rows), '2 paragraphs changed, 1 added, 1 taken out');
  assert.equal(Snap.summary([{ status: 'changed' }]), '1 paragraph changed');
  assert.equal(Snap.summary([{ status: 'same' }]), 'No change since this snapshot');
  assert.equal(Snap.summary([]), 'No change since this snapshot');
});

test('then and now: words, sentences, average sentence, reading ease and Lab findings, with the change', function () {
  var then = { words: 1200, sentences: 60, average: 20, ease: 55.2, findings: 14 };
  var now = { words: 1104, sentences: 63, average: 17.5, ease: 61, findings: 9 };
  assert.deepEqual(Snap.thenAndNow(then, now), [
    { label: 'Words', then: '1,200', now: '1,104', change: '−96' },
    { label: 'Sentences', then: '60', now: '63', change: '+3' },
    { label: 'Average sentence (words)', then: '20', now: '17.5', change: '−2.5' },
    { label: 'Reading ease', then: '55.2', now: '61', change: '+5.8' },
    { label: 'Lab findings', then: '14', now: '9', change: '−5' }
  ]);
  var empty = { words: 0, sentences: 0, average: 0, ease: null, findings: 0 };
  var rows = Snap.thenAndNow(empty, empty);
  assert.deepEqual(rows[3], { label: 'Reading ease', then: '–', now: '–', change: '' });
  assert.equal(rows[0].change, 'same');
});

test('a revision pass names its snapshot; the session and the pass have their labels', function () {
  assert.equal(Snap.revisionLabel('  Second pass: cut the middle  '), 'Revision pass: Second pass: cut the middle');
  assert.equal(Snap.revisionLabel(''), 'Revision pass');
  assert.equal(Snap.revisionLabel(null), 'Revision pass');
  assert.equal(Snap.revisionLabel('x'.repeat(200)).length, 'Revision pass: '.length + 80);
  assert.equal(Snap.SESSION_LABEL, 'Start of session');
});

test('the history list names a snapshot with its place, label, words and when', function () {
  var s = { label: 'Start of session', words: 1234, timestamp: new Date(2026, 11, 13, 9, 5).getTime() };
  assert.equal(Snap.caption(s, 2, 40, NOW), 'Snapshot 3/40: Start of session (1234w), today at 09:05');
  var old = { label: 'Edit milestone', words: 5, timestamp: new Date(2026, 10, 2, 17, 30).getTime() };
  assert.equal(Snap.caption(old, 0, 1, NOW), 'Snapshot 1/1: Edit milestone (5w), 2 Nov at 17:30');
  assert.equal(Snap.caption({ label: 'x', words: 1 }, 0, 1, NOW), 'Snapshot 1/1: x (1w)');
});

test('the draft keeps its recent snapshots; older ones go to the archive, none dropped', function () {
  var list = [];
  for (var i = 0; i < 33; i += 1) list.push(snap('s' + i, NOW - (33 - i) * 1000));
  var split = Snap.overflow(list);
  assert.equal(Snap.RECENT, 30);
  assert.deepEqual(split.archive.map(function (s) { return s.id; }), ['s0', 's1', 's2']);
  assert.equal(split.recent.length, 30);
  assert.equal(split.recent[0].id, 's3');
  assert.deepEqual(Snap.overflow(list.slice(0, 5), 30).archive, []);
  assert.deepEqual(Snap.overflow(null).recent, []);
});

test('archived and recent snapshots merge in time order, each once', function () {
  var a = [snap('s1', 1), snap('s2', 2)];
  var r = [snap('s2', 2), snap('s3', 3)];
  assert.deepEqual(Snap.merge(a, r).map(function (s) { return s.id; }), ['s1', 's2', 's3']);
  assert.deepEqual(Snap.merge(null, undefined), []);
  assert.deepEqual(Snap.without(r, a).map(function (s) { return s.id; }), ['s3']);
});

test('the archive is stored as JSON under the draft id, and read back safely', function () {
  assert.equal(Snap.archiveKey('doc_1'), 'writeon_snapshots_v1:doc_1');
  var stored = Snap.serialize([snap('s1', 1)]);
  assert.deepEqual(Snap.parse(stored).map(function (s) { return s.id; }), ['s1']);
  [null, undefined, '', '[]'].forEach(function (raw) { assert.deepEqual(Snap.parse(raw), [], 'nothing stored'); });
});

test('what is damaged in an archive is kept in it, once, never shown and never dropped (ADR 0080)', function () {
  function texts(list) { return list.map(function (s) { return s.blocksJson; }); }
  assert.deepEqual(texts(Snap.parse('not json')), ['not json']);
  assert.deepEqual(texts(Snap.parse('{"a":1}')), ['{"a":1}']);
  assert.deepEqual(texts(Snap.parse({ a: 1 })), ['{"a":1}']);
  var list = Snap.parse('[1, {"id":"ok","timestamp":1,"blocksJson":"[]"}, {"id":"x"}, "half"]');
  assert.deepEqual(texts(list), ['1', '[]', '{"id":"x"}', 'half']);
  assert.deepEqual(Snap.readable(list).map(function (s) { return s.id; }), ['ok']);
  var again = Snap.parse(Snap.serialize(Snap.merge(list, [snap('new', NOW)])));
  assert.deepEqual(texts(again).slice(0, 3), ['1', '{"id":"x"}', 'half'], 'first in the list, as they were');
  assert.equal(again.length, 5);
  assert.deepEqual(texts(Snap.prune(again, 7, NOW)), ['1', '{"id":"x"}', 'half', texts([snap('new', NOW)])[0]]);
});

test('every snapshot is kept by default; a time limit drops older ones but never the newest', function () {
  var list = [snap('old', NOW - 40 * DAY), snap('mid', NOW - 10 * DAY), snap('new', NOW - DAY)];
  assert.equal(Snap.prune(list, 0, NOW).length, 3);
  assert.deepEqual(Snap.prune(list, 30, NOW).map(function (s) { return s.id; }), ['mid', 'new']);
  assert.deepEqual(Snap.prune(list.slice(0, 2), 7, NOW).map(function (s) { return s.id; }), ['mid']);
  assert.deepEqual(Snap.prune([], 7, NOW), []);
});

test('the time limit setting is one of the choices, else keep everything', function () {
  assert.deepEqual(Snap.KEEP_CHOICES.map(function (c) { return c.days; }), [0, 7, 30, 90, 365]);
  assert.equal(Snap.storedKeepDays(30), 30);
  assert.equal(Snap.storedKeepDays('90'), 90);
  assert.equal(Snap.storedKeepDays(12), 0);
  assert.equal(Snap.storedKeepDays(undefined), 0);
});

test('storage nearly full is warned about at 80 %, with what to do', function () {
  assert.equal(Snap.fullness(79, 100), 0);
  assert.equal(Snap.fullness(80, 100), 80);
  assert.equal(Snap.fullness(5, 0), 0);
  assert.equal(Snap.fullness(null, 100), 0);
  assert.match(Snap.fullWarning(91, 'device'), /^This device’s storage for drafti.ng is 91 % full\./);
  assert.match(Snap.fullWarning(91, 'device'), /time limit for snapshots in Settings/);
  assert.match(Snap.fullWarning(85, 'drafts'), /^The drafts’ storage is 85 % full\./);
  assert.equal(Snap.fullWarning(0, 'device'), '');
  assert.equal(Snap.LOCAL_LIMIT, 5000000);
});

test('blocksOf reads a snapshot\'s blocks, and gives null for what it can\'t read', function () {
  var blocks = [block('a', 'Then.')];
  assert.deepEqual(Snap.blocksOf({ blocksJson: JSON.stringify(blocks) }), blocks);
  assert.equal(Snap.blocksOf({ blocksJson: '{not json' }), null);
  assert.equal(Snap.blocksOf({ blocksJson: '{"a":1}' }), null, 'not a list of blocks');
  assert.equal(Snap.blocksOf({}), null);
  assert.equal(Snap.blocksOf(null), null);
});

test('blocksOf gives a fresh copy each time, so a reader can\'t change the snapshot', function () {
  var s = { blocksJson: JSON.stringify([block('a', 'Then.')]) };
  Snap.blocksOf(s)[0].variants[0] = 'Changed.';
  assert.equal(Snap.blocksOf(s)[0].variants[0], 'Then.');
});

var NOON = new Date(2026, 11, 13, 12, 0, 0).getTime();
var MIDNIGHT = new Date(2026, 11, 13, 0, 0, 0).getTime();
var YESTERDAY = new Date(2026, 11, 12, 18, 0, 0).getTime();

function dated(label, timestamp) {
  return { id: label + timestamp, label: label, timestamp: timestamp, words: 0, blocksJson: '[]' };
}

test('the day starts at local midnight', function () {
  assert.equal(Snap.dayStart(NOON), MIDNIGHT);
  assert.equal(Snap.dayStart(MIDNIGHT), MIDNIGHT);
  assert.equal(Snap.dayStart(MIDNIGHT - 1), new Date(2026, 11, 12).getTime());
});

test('a Start of day snapshot is needed until today has one', function () {
  assert.equal(Snap.needsStartOfDay([], MIDNIGHT), true);
  assert.equal(Snap.needsStartOfDay(undefined, MIDNIGHT), true);
  assert.equal(Snap.needsStartOfDay([dated(Snap.START_LABEL, YESTERDAY)], MIDNIGHT), true);
  assert.equal(Snap.needsStartOfDay([dated('Current milestone', NOON)], MIDNIGHT), true);
  assert.equal(Snap.needsStartOfDay([dated(Snap.START_LABEL, MIDNIGHT + 1)], MIDNIGHT), false);
});
