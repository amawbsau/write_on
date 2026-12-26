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

// The meta of a draft brought up to date from its text (ADR 0035's amendment): everything is kept
// but what the text says and now says otherwise. tests/source-text.test.js has every stored field.
test('the meta is kept whole, a field nobody lists and an empty one too, and what it is given left alone', function () {
  var old = { folder: ' ', tags: [], wordBudget: null, targetWords: 750, ghostPost: { id: 'old' }, later: { deep: [1] }, overflowNotes: 'Ring. ', images: {} };
  var was = { overflowNotes: 'Ring.', targetWords: 0, ghostPost: null, images: {} };
  var given = JSON.stringify([old, was]);
  assert.deepEqual(Drafts.keptThroughSource(old, Object.assign({}, was), was), old);
  assert.equal(JSON.stringify([old, was]), given);
  assert.deepEqual(Drafts.keptThroughSource(undefined, { overflowNotes: 'x' }), { images: {}, overflowNotes: 'x' });
});

test('overflow notes and references changed in the text are the text\'s; taken out of it, they go', function () {
  var old = { overflowNotes: 'Ring.', references: '@misc{a}', images: {} };
  var was = { overflowNotes: 'Ring.', references: '@misc{a}' };
  assert.deepEqual(Drafts.keptThroughSource(old, { overflowNotes: 'Write.', references: '@misc{b}' }, was), { overflowNotes: 'Write.', references: '@misc{b}', images: {} });
  assert.deepEqual(Drafts.keptThroughSource(old, { overflowNotes: '' }, was), { overflowNotes: '', images: {} });
});

test('the text\'s pictures are added to the draft\'s, and one it has keeps what the text doesn\'t say of it', function () {
  var old = { images: { a: { dataUri: 'old', alt: 'A quay' }, b: { dataUri: 'b' } } };
  assert.deepEqual(Drafts.keptThroughSource(old, { images: { a: { dataUri: 'new' }, c: { dataUri: 'c' } } }).images,
    { a: { dataUri: 'new', alt: 'A quay' }, b: { dataUri: 'b' }, c: { dataUri: 'c' } });
  assert.equal(old.images.a.dataUri, 'old');
});

test('an older draft put back brings its words, and keeps the file, the marks and all else the draft has now', function () {
  var words = ['overflowNotes', 'references', 'images', 'botOptions', 'paragraphNotes', 'deletedCards', 'deletedAt'];
  function draft(at) {
    var meta = { fileMark: at, board: { at: at }, sourceCards: { at: at }, ghostPost: { id: at }, historySnapshots: [at], aFieldOfALaterVersion: at };
    words.forEach(function (key) { meta[key] = at; });
    return { id: 'd1', title: at, blocks: [at], overflow: [at], filePath: '/' + at + '.md', meta: meta };
  }
  var now = draft('now');
  var was = JSON.stringify(now);
  var got = Drafts.keptThroughUndo(draft('then'), now);
  assert.deepEqual([got.id, got.title, got.blocks, got.overflow, got.filePath], ['d1', 'then', ['then'], ['then'], '/now.md']);
  Object.keys(now.meta).forEach(function (key) {
    assert.deepEqual(got.meta[key], words.indexOf(key) === -1 ? now.meta[key] : 'then', key);
  });
  assert.deepEqual(Object.keys(got.meta), Object.keys(now.meta), 'in the order they were, so a sync finds nothing changed');
  assert.equal(JSON.stringify(now), was);
});

test('what only one of the two drafts has: the words\' fields as then, the rest as now', function () {
  var then = { id: 'd1', filePath: null, meta: { board: {}, sourceCards: {}, tags: ['a'], references: '@misc{a}' } };
  assert.deepEqual(Drafts.keptThroughUndo(then, { id: 'd1', filePath: '/a.md', meta: { fileMark: 'm', paragraphNotes: [1] } }),
    { id: 'd1', filePath: '/a.md', meta: { fileMark: 'm', references: '@misc{a}' } });
  assert.deepEqual(Drafts.keptThroughUndo({ id: 'd1', filePath: null }, { id: 'd1', filePath: null }), { id: 'd1', filePath: null, meta: {} });
});

test('a draft gone for good comes back whole, but nobody knows what its file holds now', function () {
  assert.deepEqual(Drafts.keptThroughUndo({ id: 'd1', filePath: '/a.md', meta: { fileMark: 'm', tags: ['a'] } }, null), { id: 'd1', filePath: '/a.md', meta: { tags: ['a'] } });
});

/** The meta and Overflow an Undo leaves: `then` before the step, `left` as the step left it, `now` typed in since. */
function undone(then, left, now) {
  function draft(at) { return { id: 'd1', overflow: at.overflow || [], meta: at.meta || {} }; }
  var before = JSON.stringify([then, left, now]);
  var got = Drafts.keptThroughUndo(draft(then), draft(now), draft(left));
  assert.equal(JSON.stringify([then, left, now]), before, 'none of the three is changed');
  return got;
}

test('scratch notes typed since the step stay through its Undo; those the step changed go back', function () {
  function scratch(then, left, now) {
    return undone({ meta: { overflowNotes: then } }, { meta: { overflowNotes: left } }, { meta: { overflowNotes: now } }).meta.overflowNotes;
  }
  assert.equal(scratch('a', 'a', 'a b'), 'a b', 'the step left them alone');
  assert.equal(scratch('a', 'a', ''), '', 'emptied by the writer');
  assert.equal(scratch('a', 'z', 'z'), 'a', 'the step changed them, nothing typed');
  assert.equal(scratch('a', 'z', 'z\n\nmine\n\n\nand this'), 'a\n\nmine\n\nand this', 'both: the lines typed since are put below');
  assert.equal(scratch('a', 'z', 'z more'), 'a\n\nz more', 'a line edited since is kept whole');
  assert.equal(scratch('a', 'y\nz', 'y'), 'a', 'only taken away since: nothing to keep');
  assert.equal(scratch('a', 'z', 'z\na'), 'a', 'a line that comes back is not said twice');
  assert.equal(scratch('', 'z', 'z\nmine'), 'mine');
  assert.equal('overflowNotes' in undone({}, {}, {}).meta, false);
  assert.equal(undone({}, {}, { meta: { overflowNotes: 'typed' } }).meta.overflowNotes, 'typed');
  assert.equal(undone({}, { meta: { overflowNotes: 'z' } }, { meta: { overflowNotes: 'z\nmine' } }).meta.overflowNotes, 'mine');
});

test('a paragraph\'s note typed, changed or removed since the step stays so; the rest are as before the step', function () {
  function note(id, text, lead) { return { blockId: id, lead: lead || id, note: text }; }
  function notes(then, left, now) {
    return undone({ meta: { paragraphNotes: then } }, { meta: { paragraphNotes: left } }, { meta: { paragraphNotes: now } }).meta.paragraphNotes;
  }
  assert.deepEqual(notes(undefined, undefined, [note('p', 'typed')]), [note('p', 'typed')]);
  assert.deepEqual(notes([note('p', 'a')], [note('p', 'a')], [note('p', 'b'), note('q', 'c')]), [note('q', 'c'), note('p', 'b')]);
  assert.equal(notes([note('p', 'a')], [note('p', 'a')], undefined), undefined, 'removed since');
  assert.deepEqual(notes([note('p', 'a')], [note('new', 'z')], [note('new', 'z'), note('p', 'mine')]), [note('p', 'mine')], 'the step\'s own note goes');
  assert.deepEqual(notes([note('p', 'a')], [note('new', 'z')], [note('new', 'z mine')]), [note('new', 'z mine'), note('p', 'a')], 'words typed in it stay');
  assert.deepEqual(notes([note('p', 'a')], [note('p', 'z')], []), [note('p', 'a')], 'what the step replaced comes back');
  assert.deepEqual(notes([note('p', 'a', 'old words')], [note('p', 'a', 'new words')], [note('p', 'a', 'newer words')]), [note('p', 'a', 'old words')], 'a note follows its words back');
});

test('an Overflow card written, edited or deleted since the step stays so; the step\'s own card goes', function () {
  function card(id, text) { return { id: id, text: text, createdAt: 1 }; }
  function gone(id, text) { return Object.assign(card(id, text), { deletedAt: 2 }); }
  var old = card('o', 'old');
  var swept = card('s', 'swept');
  function cards(then, left, now, deleted) {
    var got = undone({ overflow: then }, { overflow: left }, { overflow: now, meta: deleted ? { deletedCards: deleted } : {} });
    return [got.overflow, got.meta.deletedCards];
  }
  assert.deepEqual(cards([old], [swept, old], [card('n', 'new'), swept, old]), [[card('n', 'new'), old], undefined]);
  assert.deepEqual(cards([old], [swept, old], [swept, card('o', 'edited')]), [[card('o', 'edited')], undefined]);
  assert.deepEqual(cards([old], [swept, old], [card('s', 'swept, edited'), old]), [[card('s', 'swept, edited'), old], undefined]);
  assert.deepEqual(cards([old], [swept, old], [swept], [gone('o', 'old')]), [[], [gone('o', 'old')]], 'deleted: in Recently deleted, once');
  assert.deepEqual(cards([old], [swept, old], [old], [gone('s', 'swept')]), [[old], undefined], 'its words are back on the page');
  assert.deepEqual(cards([old], [], []), [[old], undefined], 'the step used it up');
  assert.deepEqual(cards([], [], [], [gone('n', 'new')]), [[], [gone('n', 'new')]], 'written and deleted since');
  assert.deepEqual(cards([card(undefined, 'a'), card('d', 'b'), card('d', 'c')], [card(undefined, 'a'), card('d', 'b'), card('d', 'c')],
    [card('n', 'new'), card(undefined, 'a'), card('d', 'b'), card('d', 'c')])[0].map(function (c) { return c.text; }), ['new', 'a', 'b', 'c'], 'no id, or one id twice: none is lost');
  assert.deepEqual(undone({ meta: { deletedCards: [gone('g', 'g')] } }, { meta: { deletedCards: [gone('g', 'g')] } }, {}).meta, {}, 'deleted for good stays gone');
});

test('a step nobody typed after, or one with no record of how it left the draft, is undone whole', function () {
  var then = { id: 'd1', overflow: [], meta: { overflowNotes: 'a', references: '@misc{a}', images: { x: 1 } } };
  var now = { id: 'd1', overflow: [{ id: 'o', text: 'o' }], meta: { overflowNotes: 'z', references: '@misc{z}', images: { y: 1 }, tags: ['t'] } };
  var whole = { id: 'd1', filePath: undefined, overflow: [], meta: Object.assign({}, then.meta, { tags: ['t'] }) };
  assert.deepEqual(Drafts.keptThroughUndo(then, now), whole);
  assert.deepEqual(Drafts.keptThroughUndo(then, now, now), whole);
  assert.deepEqual(Drafts.keptThroughUndo(then, null, now).meta, then.meta, 'a draft gone for good comes back as it was');
});

test('a channel copy takes the brief, kind, folder and tags, and nothing else (ADR 0022)', function () {
  assert.deepEqual(Drafts.copiedToSibling({
    brief: { oneThing: 'Warm rooms' }, clearWriting: true, pieceKind: 'decision', folder: 'Poems', tags: ['sea'],
    finished: true, sibling: { group: 'g-a', channel: 'email' }, ghostPost: { id: 'p1' }, fileMark: 'abc123', paragraphNotes: [1]
  }), {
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

/* Restore from a backup (stream #259, slice Q4; OQ-25) --------------------------------------- */

test('the files of a backup pair each draft\'s .md with its .sources.json, in its folder', function () {
  var plan = Drafts.restorePlan([
    { name: 'essay.md', text: '# Essay\n' },
    { name: 'essay.sources.json', text: '{"cards":1}' },
    { name: 'Notes/walk.md', text: '# Walk\n' },
    { name: 'Notes/walk.sources.json', text: '{"cards":2}' },
    { name: 'Notes/alone.MD', text: '# Alone\n' },
    { name: 'walk.sources.json', text: '{"cards":3}' },
    { name: 'picture.png', text: 'png' },
    { name: '__MACOSX/._essay.md', text: 'junk' },
    { name: 'Notes/.DS_Store', text: 'junk' }
  ]);
  assert.deepEqual(plan.drafts, [
    { name: 'essay.md', folder: '', text: '# Essay\n', sources: '{"cards":1}' },
    { name: 'Notes/walk.md', folder: 'Notes', text: '# Walk\n', sources: '{"cards":2}' },
    { name: 'Notes/alone.MD', folder: 'Notes', text: '# Alone\n', sources: '' }
  ]);
  assert.deepEqual(plan.cards, [{ name: 'walk.sources.json', text: '{"cards":3}' }], 'cards with no draft beside them are for the open draft');
  assert.equal(plan.other, 1, 'what is neither is counted, a computer\'s own hidden files are not');
  assert.deepEqual(Drafts.restorePlan([]), { drafts: [], cards: [], other: 0 });
});

test('a restore says what it took and what it made', function () {
  function words(made) {
    return Drafts.restoredWords(Object.assign({ drafts: [], cards: 0, joined: [], already: 0, unread: 0, compressed: false }, made));
  }
  assert.equal(words({ drafts: ['Essay'], cards: 3 }), 'Restored \u201cEssay\u201d with 3 cards');
  assert.equal(words({ drafts: ['Essay'], cards: 1 }), 'Restored \u201cEssay\u201d with 1 card');
  assert.equal(words({ drafts: ['Essay'] }), 'Restored \u201cEssay\u201d');
  assert.equal(words({ drafts: ['Essay', 'Walk'], cards: 4 }), 'Restored 2 drafts and 4 cards');
  assert.equal(words({ drafts: ['Essay', 'Walk'], already: 5 }), 'Restored 2 drafts \u00b7 5 were already here');
  assert.equal(words({ joined: [{ title: 'Walk', cards: 2 }] }), 'Added 2 cards to \u201cWalk\u201d');
  assert.equal(words({ drafts: ['Essay'], joined: [{ title: 'Walk', cards: 1 }], unread: 1 }), 'Restored \u201cEssay\u201d \u00b7 Added 1 card to \u201cWalk\u201d \u00b7 1 file could not be read');
  assert.equal(words({ already: 3 }), 'Everything in that backup is already here');
  assert.equal(words({}), 'Nothing to restore there: choose a backup\u2019s .zip, or a draft\u2019s .md with its .sources.json');
  assert.equal(words({ unread: 2 }), 'Nothing was restored \u00b7 2 files could not be read');
  assert.equal(words({ unread: 4, compressed: true }), 'Nothing was restored \u00b7 That .zip was compressed by another program: unzip it and choose the files inside');
});

test('sameToUndo: whether what Undo puts back is as it was, the writer\'s notes and cards aside (stream #188, sync-keeps)', function () {
  function doc(more, meta) {
    return Object.assign({ title: 'T', blocks: [{ id: 'a', variants: ['One.'] }], overflow: [], meta: Object.assign({ images: {} }, meta) }, more);
  }
  [[{ overflow: [{ id: 'k', text: 'x' }] }], [{ createdAt: 4 }], [{}, { tags: ['a'] }], [{}, { overflowNotes: 'n' }],
    [{}, { paragraphNotes: [{ blockId: 'a', note: 'n' }] }], [{}, { deletedCards: [{ id: 'k' }] }]].forEach(function (c) {
    assert.equal(Drafts.sameToUndo(doc(), doc(c[0], c[1])), true, JSON.stringify(c));
  });
  [[{ title: 'U' }], [{ blocks: [{ id: 'a', variants: ['Two.'] }] }], [{ blocks: [{ id: 'b', variants: ['One.'] }] }], [{}, { images: { p: {} } }],
    [{}, { references: 'r' }], [{}, { deletedAt: 3 }]].forEach(function (c) {
    assert.equal(Drafts.sameToUndo(doc(), doc(c[0], c[1])), false, JSON.stringify(c));
  });
});
