'use strict';

// The drafts sidebar's pure decisions (slice 4 of docs/reviews/2026-12-11-ui-slices.md): what each
// row says, which drafts a search keeps, and the files in "Back up all drafts (.zip)".
var test = require('node:test');
var assert = require('node:assert/strict');
var Drafts = require('../src/drafts.js');

var NOW = new Date(2026, 11, 11, 15, 0, 0).getTime();
var MIN = 60 * 1000;
var HOUR = 60 * MIN;
var DAY = 24 * HOUR;

test('the first line is the first line of text that is not the title, without Markdown marks', function () {
  assert.equal(Drafts.firstLine('# Harbour\n\nThe *boats* came in late.\nMore.', 'Harbour'), 'The boats came in late.');
  assert.equal(Drafts.firstLine('## A heading\n\n> quoted line', 'Other'), 'A heading');
  assert.equal(Drafts.firstLine('- [the link](http://x) and `code`', ''), 'the link and code');
  assert.equal(Drafts.firstLine('\n\n', 'T'), '');
  assert.equal(Drafts.firstLine(null, null), '');
});

test('when it was edited is said the app\'s one way: minutes ago within the hour, then the moment (ADR 0042)', function () {
  assert.equal(Drafts.editedAgo(NOW - 20 * 1000, NOW), 'just now');
  assert.equal(Drafts.editedAgo(NOW + 5 * MIN, NOW), 'just now', 'a clock that ran ahead');
  assert.equal(Drafts.editedAgo(NOW - MIN, NOW), '1 minute ago');
  assert.equal(Drafts.editedAgo(NOW - 5 * MIN, NOW), '5 minutes ago');
  assert.equal(Drafts.editedAgo(NOW - 3 * HOUR, NOW), 'today at 12:00');
  assert.equal(Drafts.editedAgo(NOW - 30 * HOUR, NOW), 'yesterday at 09:00');
  assert.equal(Drafts.editedAgo(NOW - 4 * DAY, NOW), '7 Dec at 15:00');
  assert.equal(Drafts.editedAgo(new Date(2026, 10, 2, 9).getTime(), NOW), '2 Nov at 09:00');
  assert.equal(Drafts.editedAgo(new Date(2025, 10, 2, 9).getTime(), NOW), '2 Nov 2025 at 09:00', 'another year names it');
  assert.equal(Drafts.editedAgo(0, NOW), '');
  assert.equal(Drafts.editedAgo('nonsense', NOW), '');
});

test('a row has the title, first line, words, when edited, and marks for alternatives and ghosts', function () {
  var row = Drafts.summarize(
    { id: 'doc_1', title: 'Harbour', updatedAt: NOW - 5 * MIN },
    { activeWords: 160, alternativeCount: 2, ghostedWords: 7 },
    '# Harbour\n\nThe boats came in late.',
    NOW
  );
  assert.deepEqual(row, {
    id: 'doc_1',
    title: 'Harbour',
    firstLine: 'The boats came in late.',
    words: '160 words',
    edited: '5 minutes ago',
    alternatives: 2,
    ghosts: true,
    text: '# Harbour\n\nThe boats came in late.'
  });
  var bare = Drafts.summarize({ id: 'doc_2', title: '' }, {}, '', NOW);
  assert.equal(bare.title, 'Untitled');
  assert.equal(bare.words, '0 words');
  assert.equal(bare.alternatives, 0);
  assert.equal(bare.ghosts, false);
  assert.equal(Drafts.summarize({ id: 'd', title: 'One' }, { activeWords: 1 }, 'x', NOW).words, '1 word');
});

test('a row says when the text was last edited, not when the draft was last saved', function () {
  var doc = { id: 'doc_1', title: 'Harbour', updatedAt: NOW, editedAt: NOW - 3 * HOUR };
  assert.equal(Drafts.summarize(doc, {}, '', NOW).edited, 'today at 12:00');
  assert.equal(Drafts.summarize({ id: 'doc_2', title: 'Old', updatedAt: NOW - 5 * MIN }, {}, '', NOW).edited, '5 minutes ago',
    'a draft stored before editedAt falls back to updatedAt');
});

test('when a draft was last edited is its editedAt, or for one stored before, its updatedAt', function () {
  assert.equal(Drafts.editedTime({ editedAt: 200, updatedAt: 900 }), 200);
  assert.equal(Drafts.editedTime({ updatedAt: 900 }), 900);
  assert.equal(Drafts.editedTime({ editedAt: 'soon', updatedAt: 900 }), 900);
  assert.equal(Drafts.editedTime({}), 0);
  assert.equal(Drafts.editedTime(null), 0);
});

test('a save moves "last edited" only when the text differs from the text last seen', function () {
  var doc = { id: 'd', editedAt: 100, updatedAt: 500 };
  assert.equal(Drafts.editedAfterSave(doc, 'same', { text: 'same', at: 100 }, NOW), 100, 'unchanged text keeps the time');
  assert.equal(Drafts.editedAfterSave(doc, 'changed', { text: 'same', at: 100 }, NOW), NOW, 'changed text moves it to now');
  assert.equal(Drafts.editedAfterSave({ id: 'd', updatedAt: NOW }, 'same', { text: 'same', at: 100 }, NOW), 100,
    'the time seen holds even when the draft object was replaced (a Source round trip)');
  assert.equal(Drafts.editedAfterSave(doc, 'any', undefined, NOW), 100, 'not seen before: the draft keeps its own time');
  assert.equal(Drafts.editedAfterSave({ id: 'd', updatedAt: 500 }, 'any', null, NOW), 500, 'or its updatedAt, stored before editedAt');
  assert.equal(Drafts.editedAfterSave({ id: 'd' }, 'any', null, NOW), NOW, 'or, with neither, now');
});

test('search keeps the drafts whose title or text holds every word, ignoring case', function () {
  var rows = [
    { id: 'a', title: 'Harbour notes', text: 'The boats came in late.' },
    { id: 'b', title: 'Letter', text: 'Dear harbour master, the BOATS are fine.' },
    { id: 'c', title: 'Recipes', text: 'Bread.' }
  ];
  var ids = function (list) { return list.map(function (r) { return r.id; }); };
  assert.deepEqual(ids(Drafts.filter(rows, 'harbour')), ['a', 'b']);
  assert.deepEqual(ids(Drafts.filter(rows, '  boats   MASTER ')), ['b']);
  assert.deepEqual(ids(Drafts.filter(rows, 'letter')), ['b'], 'by title');
  assert.deepEqual(ids(Drafts.filter(rows, 'nothing here')), []);
  assert.deepEqual(ids(Drafts.filter(rows, '')), ['a', 'b', 'c'], 'an empty search keeps them all');
  assert.deepEqual(ids(Drafts.filter(rows, null)), ['a', 'b', 'c']);
  assert.deepEqual(ids(Drafts.filter([{ id: 'd' }], 'x')), [], 'a row with no title or text');
});

test('the backup has one .md per draft, named after its title, never twice the same name', function () {
  var files = Drafts.backupFiles([
    { title: 'Harbour Notes!', content: 'one' },
    { title: 'harbour notes', content: 'two' },
    { title: '', content: 'three' },
    { title: 'Harbour notes', content: 'four' },
    { title: 'Harbour notes 2', content: 'five' }
  ]);
  assert.deepEqual(files, [
    { name: 'harbour-notes.md', data: 'one' },
    { name: 'harbour-notes-2.md', data: 'two' },
    { name: 'untitled.md', data: 'three' },
    { name: 'harbour-notes-3.md', data: 'four' },
    { name: 'harbour-notes-2-2.md', data: 'five' }
  ]);
  assert.deepEqual(Drafts.backupFiles([]), []);
});

test('the backup file is named for the day it was made', function () {
  assert.equal(Drafts.backupName(NOW), 'write-on-drafts-2026-12-11.zip');
  assert.equal(Drafts.backupName(new Date(2027, 0, 5).getTime()), 'write-on-drafts-2027-01-05.zip');
});

// One list for the meta a Source round trip keeps (stream #188, slice 4): every field the meta
// ADRs put on a draft, and the five plain fields app.js used to patch inline.
var EVERY_META = {
  finished: true, deletedAt: NOW, // ADR 0012
  folder: 'Poems', // ADR 0013
  tags: ['sea'], // ADR 0015
  pieceKind: 'decision', // ADR 0019
  brief: { oneThing: 'Warm rooms' }, clearWriting: true, // the brief beside it
  experiments: [{ id: 'e1', belief: 'People read', test: 'Ask', result: '' }], // ADR 0020
  readers: [{ role: 'signs', who: 'Ana', cares: 'cost' }], // ADR 0020
  sibling: { group: 'g-a', channel: 'email' }, // ADR 0022
  deletedCards: [{ id: 'ov-1', text: 'Set aside, then deleted.', createdAt: NOW, deletedAt: NOW }], // ADR 0045
  images: { a: { dataUri: 'data:a' } },
  ghostPost: { id: 'p1' },
  featureImageRef: 'wo-img://a',
  wordBudget: 400,
  paragraphNotes: { b1: 'tighten' },
  fileMark: 'abc123', // ADR 0043: the draft as its file has it
  pageMark: 'def456' // ADR 0054: the draft as its published page has it
};

test('a Source round trip keeps every meta field the ADRs name, and the five plain ones', function () {
  var fresh = { overflowNotes: '', images: {}, ghostPost: null };
  var kept = Drafts.keptThroughSource(EVERY_META, fresh);
  Object.keys(EVERY_META).forEach(function (key) {
    assert.ok(key in kept, key + ' survives');
  });
  assert.deepEqual(kept.tags, ['sea']);
  assert.deepEqual(kept.sibling, { group: 'g-a', channel: 'email' });
  assert.equal(kept.deletedAt, NOW);
  assert.equal(kept.wordBudget, 400);
  assert.deepEqual(kept.paragraphNotes, { b1: 'tighten' });
});

test('what the Source text says wins over the old meta, as before', function () {
  var old = { images: { a: 'old', b: 'old' }, ghostPost: { id: 'old' }, featureImageRef: 'old', wordBudget: 400 };
  var fresh = { images: { a: 'new' }, ghostPost: { id: 'new' }, featureImageRef: 'new', wordBudget: 0, overflowNotes: 'n' };
  var kept = Drafts.keptThroughSource(old, fresh);
  assert.deepEqual(kept.images, { a: 'new', b: 'old' });
  assert.deepEqual(kept.ghostPost, { id: 'new' });
  assert.equal(kept.featureImageRef, 'new');
  assert.equal(kept.wordBudget, 0);
  assert.equal(kept.overflowNotes, 'n');
});

test('a round trip leaves out what was empty, and what it is given alone', function () {
  var fresh = { images: {} };
  var kept = Drafts.keptThroughSource({ finished: false, folder: ' ', tags: [], wordBudget: null }, fresh);
  assert.deepEqual(kept, { images: {} });
  assert.deepEqual(fresh, { images: {} });
  assert.deepEqual(Drafts.keptThroughSource(undefined, undefined), { images: {} });
  assert.deepEqual(Drafts.keptThroughSource(null, { overflowNotes: 'x' }), { overflowNotes: 'x', images: {} });
});

test('a channel copy takes the brief, kind, folder and tags, and nothing else (ADR 0022)', function () {
  assert.deepEqual(Drafts.copiedToSibling(EVERY_META), {
    brief: require('../src/brief.js').normalize({ oneThing: 'Warm rooms' }),
    clearWriting: true,
    pieceKind: 'decision',
    folder: 'Poems',
    tags: ['sea']
  });
  assert.deepEqual(Drafts.copiedToSibling(undefined), {});
});

test('a draft with source cards has them beside its .md in the backup, under the same name', function () {
  var files = Drafts.backupFiles([
    { title: 'Walk', content: 'a', sources: '{"cards":[1]}' },
    { title: 'Walk', content: 'b', folder: 'Essays', sources: '{"cards":[2]}' },
    { title: 'Walk', content: 'c', sources: '{"cards":[3]}' },
    { title: 'Plain', content: 'd', sources: '' }
  ]);
  assert.deepEqual(files.map(function (f) { return f.name; }), ['walk.md', 'walk.sources.json', 'Essays/walk.md', 'Essays/walk.sources.json', 'walk-2.md', 'walk-2.sources.json', 'plain.md']);
  assert.equal(files[5].data, '{"cards":[3]}');
});
