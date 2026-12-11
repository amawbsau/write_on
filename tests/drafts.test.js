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

test('when it was edited reads as a person would say it', function () {
  assert.equal(Drafts.editedAgo(NOW - 20 * 1000, NOW), 'just now');
  assert.equal(Drafts.editedAgo(NOW + 5 * MIN, NOW), 'just now', 'a clock that ran ahead');
  assert.equal(Drafts.editedAgo(NOW - 5 * MIN, NOW), '5 min ago');
  assert.equal(Drafts.editedAgo(NOW - 3 * HOUR, NOW), '3 h ago');
  assert.equal(Drafts.editedAgo(NOW - 30 * HOUR, NOW), 'yesterday');
  assert.equal(Drafts.editedAgo(NOW - 4 * DAY, NOW), '4 days ago');
  assert.equal(Drafts.editedAgo(new Date(2026, 10, 2, 9).getTime(), NOW), '2026-11-02');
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
    edited: '5 min ago',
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
