'use strict';

// The truth about a draft's file (stream #259, slice D2: EL-02, EL-03; ADR 0043's amendment): what
// the save status and the window title say for a draft kept in a file, and a failed open, save or
// export in plain words.
var test = require('node:test');
var assert = require('node:assert/strict');
var FileStatus = require('../src/file-status.js');

function draft(filePath, meta) {
  return { id: 'd1', title: 'Report', filePath: filePath, meta: meta || {} };
}

test('a fingerprint is short, the same for the same words and different for others', function () {
  var a = FileStatus.fingerprint('# Report\n\nAs it is on disk.\n');
  assert.equal(a, FileStatus.fingerprint('# Report\n\nAs it is on disk.\n'));
  assert.notEqual(a, FileStatus.fingerprint('# Report\n\nAs it is on disk!\n'));
  assert.match(a, /^[0-9a-f]{2,16}$/);
  assert.match(FileStatus.fingerprint(''), /^[0-9a-f]+$/);
  assert.equal(FileStatus.fingerprint(null), FileStatus.fingerprint(''));
});

test('a draft with no file says nothing about one', function () {
  assert.deepEqual(FileStatus.status(draft(null), 'words', ''), { file: '', fileBehind: '' });
  assert.deepEqual(FileStatus.status(null, 'words', ''), { file: '', fileBehind: '' });
});

test('written, the draft is in step with its file until its words change (EL-02)', function () {
  var doc = draft('/home/ann/report.md');
  FileStatus.written(doc, 'as written');
  assert.equal(doc.meta.fileMark, FileStatus.fingerprint('as written'));
  assert.deepEqual(FileStatus.status(doc, 'as written', ''), { file: 'report.md', fileBehind: '' });
  assert.deepEqual(FileStatus.status(doc, 'as written, and more', ''), { file: 'report.md', fileBehind: 'not updated' });
});

test('a draft whose file was never marked (stored before this) is not said to be in its file', function () {
  assert.deepEqual(FileStatus.status(draft('C:\\Users\\ann\\report.md'), 'words', ''), { file: 'report.md', fileBehind: 'not updated' });
  assert.deepEqual(FileStatus.status({ filePath: '/x/report.md' }, 'words', ''), { file: 'report.md', fileBehind: 'not updated' });
});

test('a write that failed is said as not written, by the name it was meant for (EL-03)', function () {
  var doc = draft('/home/ann/report.md');
  FileStatus.written(doc, 'words');
  assert.deepEqual(FileStatus.status(doc, 'words', 'copy.md'), { file: 'copy.md', fileBehind: 'not written' });
  assert.deepEqual(FileStatus.status(draft(null), 'words', 'new.md'), { file: 'new.md', fileBehind: 'not written' });
});

test('written makes a meta for a draft without one, and leaves the rest of it alone', function () {
  var bare = { filePath: '/x/a.md' };
  FileStatus.written(bare, 'a');
  assert.deepEqual(Object.keys(bare.meta), ['fileMark']);
  var doc = draft('/x/a.md', { finished: true });
  FileStatus.written(doc, 'a');
  assert.equal(doc.meta.finished, true);
  assert.equal(FileStatus.written(null, 'a'), null);
});

test('the mark is the draft\'s own meta field, kept through Source view', function () {
  var doc = draft('/x/a.md', {});
  FileStatus.written(doc, 'abc');
  var kept = require('../src/drafts.js').keptThroughSource(doc.meta, {});
  assert.equal(kept.fileMark, doc.meta.fileMark);
  assert.equal(FileStatus.holds({ meta: kept }, 'abc'), true);
  assert.equal(FileStatus.holds({ meta: { fileMark: 7 } }, 'abc'), false);
});

test('the window title carries a mark while the file is behind, and loses it after', function () {
  assert.equal(FileStatus.windowTitle('Report — drafti.ng', true), '● Report — drafti.ng');
  assert.equal(FileStatus.windowTitle('● Report — drafti.ng', true), '● Report — drafti.ng');
  assert.equal(FileStatus.windowTitle('● Report — drafti.ng', false), 'Report — drafti.ng');
  assert.equal(FileStatus.windowTitle('Report — drafti.ng', false), 'Report — drafti.ng');
  assert.equal(FileStatus.windowTitle(null, true), '● ');
});

test('baseName is the last part of a path, either slash', function () {
  assert.equal(FileStatus.baseName('/home/ann/report.md'), 'report.md');
  assert.equal(FileStatus.baseName('C:\\Users\\ann\\report.md'), 'report.md');
  assert.equal(FileStatus.baseName('report.md'), 'report.md');
  assert.equal(FileStatus.baseName(null), '');
});

test('a failed open is said in plain words (EL-03)', function () {
  assert.equal(FileStatus.failureWords('open', { reason: 'ENOENT', filePath: '/x/report.md' }),
    'Couldn\'t open report.md: it is no longer there.');
  assert.equal(FileStatus.failureWords('open', { reason: 'EACCES', filePath: '/x/report.md' }),
    'Couldn\'t open report.md: drafti.ng isn\'t allowed to read it.');
  assert.equal(FileStatus.failureWords('open', { reason: 'EBUSY', filePath: '/x/report.md' }),
    'Couldn\'t open report.md: another program is using it.');
  assert.equal(FileStatus.failureWords('open', { reason: 'EISDIR', filePath: '/x/notes.md' }),
    'Couldn\'t open notes.md: it is a folder, not a file.');
});

test('a failed save or export says why, and that the draft is safe (EL-03)', function () {
  var safe = ' Your draft is still safe in drafti.ng.';
  assert.equal(FileStatus.failureWords('save', { reason: 'ENOENT', filePath: '/gone/report.md' }),
    'Couldn\'t save report.md: its folder is no longer there.' + safe);
  assert.equal(FileStatus.failureWords('save', { reason: 'EACCES', filePath: '/x/report.md' }),
    'Couldn\'t save report.md: it can\'t be written to there.' + safe);
  assert.equal(FileStatus.failureWords('save', { reason: 'EPERM', filePath: '/x/report.md' }),
    'Couldn\'t save report.md: it can\'t be written to there.' + safe);
  assert.equal(FileStatus.failureWords('save', { reason: 'EROFS', filePath: '/x/report.md' }),
    'Couldn\'t save report.md: it can\'t be written to there.' + safe);
  assert.equal(FileStatus.failureWords('export', { reason: 'ENOSPC', filePath: '/x/report.docx' }),
    'Couldn\'t export report.docx: the disk is full.' + safe);
  assert.equal(FileStatus.failureWords('save', { reason: 'EBUSY', filePath: '/x/report.md' }),
    'Couldn\'t save report.md: another program is using it.' + safe);
  assert.equal(FileStatus.failureWords('save', { reason: 'EISDIR', filePath: '/x/report.md' }),
    'Couldn\'t save report.md: a folder has that name.' + safe);
  assert.equal(FileStatus.failureWords('save', { reason: 'ENAMETOOLONG', filePath: '/x/report.md' }),
    'Couldn\'t save report.md: its name is too long.' + safe);
});

test('a reason nobody listed is still said, with its code; a reply without a name says "the file"', function () {
  assert.equal(FileStatus.failureWords('save', { reason: 'EIO', filePath: '/x/report.md' }),
    'Couldn\'t save report.md: the system refused (EIO). Your draft is still safe in drafti.ng.');
  assert.equal(FileStatus.failureWords('open', { reason: '<b>', filePath: '' }), 'Couldn\'t open the file: the system refused.');
  assert.equal(FileStatus.failureWords('open', null), 'Couldn\'t open the file: the system refused.');
  assert.equal(FileStatus.failureWords('export', {}), 'Couldn\'t export the file: the system refused. Your draft is still safe in drafti.ng.');
  // A name nobody wrote as a property is not a reason either.
  assert.equal(FileStatus.failureWords('open', { reason: 'constructor', filePath: 'a.md' }), 'Couldn\'t open a.md: the system refused.');
});

test('a file that changed outside drafti.ng: the draft\'s mark goes, so the status stops saying the file holds its words (EE-03)', function () {
  var doc = FileStatus.written({ filePath: '/a/report.md', meta: {} }, 'words');
  assert.equal(FileStatus.status(doc, 'words', '').fileBehind, '');
  assert.equal(FileStatus.stale(doc), doc);
  assert.equal(FileStatus.status(doc, 'words', '').fileBehind, 'not updated');
  assert.deepEqual(FileStatus.stale({ filePath: '/a/x.md' }), { filePath: '/a/x.md' }, 'a draft with no meta is left alone');
  assert.equal(FileStatus.stale(null), null);
});

test('the change is said in plain words, and what Load will do: bring the draft up to date, or open a new one beside changes of its own (EE-03, EL-05)', function () {
  assert.equal(FileStatus.changedWords('/home/ann/report.md', false),
    'report.md changed outside drafti.ng. Load brings this draft up to date with it; Keep mine leaves the draft as it is.');
  assert.equal(FileStatus.changedWords('C:\\Users\\ann\\report.md', true),
    'report.md changed outside drafti.ng, and this draft has changes it doesn\'t hold. Load opens what it holds now as a new draft; this draft stays in your library.');
  assert.match(FileStatus.changedWords('', false), /^The file changed outside drafti.ng\./);
});

test('a file opened again that differs from its draft is said so, in the same two ways (EL-05)', function () {
  assert.equal(FileStatus.openedWords('/home/ann/report.md', false),
    'report.md is already this draft, and it has changed on disk since. Load brings this draft up to date with it; Keep mine leaves the draft as it is.');
  assert.equal(FileStatus.openedWords('/home/ann/report.md', true),
    'report.md is already this draft, and the draft has changes the file doesn\'t hold. Load opens the file as a new draft; this draft stays in your library.');
  assert.match(FileStatus.openedWords('', false), /^The file is already this draft/);
});

test('the draft a file is kept in: the first with that path that is not deleted (EL-05)', function () {
  var gone = { id: 'a', filePath: '/home/ann/report.md', meta: { deletedAt: 5 } };
  var kept = { id: 'b', filePath: '/home/ann/report.md', meta: {} };
  var other = { id: 'c', filePath: '/home/ann/notes.md' };
  assert.equal(FileStatus.draftOf([gone, other, kept], '/home/ann/report.md'), kept);
  assert.equal(FileStatus.draftOf([gone, other], '/home/ann/report.md'), null);
  assert.equal(FileStatus.draftOf([other, { id: 'd', filePath: null }], ''), null, 'no path is no file');
  assert.equal(FileStatus.draftOf(null, '/home/ann/report.md'), null);
});

test('a draft holds its file\'s words while its mark is theirs (EL-05)', function () {
  var doc = FileStatus.written({ filePath: '/home/ann/report.md' }, 'as written');
  assert.equal(FileStatus.holds(doc, 'as written'), true);
  assert.equal(FileStatus.holds(doc, 'moved on'), false);
  assert.equal(FileStatus.holds({ filePath: '/home/ann/report.md' }, 'as written'), false, 'no mark is never guessed');
  assert.equal(FileStatus.holds(null, ''), false);
});
