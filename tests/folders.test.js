'use strict';

// Folders (writing help WH18, #91 item 1): a draft lives in one folder, stored as a path in
// doc.meta.folder (one level to start); the list of folders, so one can be empty, is a setting.
// Pure rules here; the sidebar is in tests/folders.e2e.test.js.
var test = require('node:test');
var assert = require('node:assert/strict');
var Folders = require('../src/folders.js');
var Drafts = require('../src/drafts.js');

function doc(id, folder, extra) {
  var meta = Object.assign({}, extra || {});
  if (folder !== undefined) meta.folder = folder;
  return { id: id, title: id, meta: meta };
}

test('a folder name is trimmed, one line, one level and at most 60 characters', function () {
  assert.equal(Folders.cleanName('  Clients  '), 'Clients');
  assert.equal(Folders.cleanName('Big\n  ideas'), 'Big ideas');
  assert.equal(Folders.cleanName('Clients/Acme'), 'Clients-Acme', 'one level to start: no path separators');
  assert.equal(Folders.cleanName('a\\b'), 'a-b');
  assert.equal(Folders.cleanName('x'.repeat(80)).length, 60);
  assert.equal(Folders.cleanName(''), '');
  assert.equal(Folders.cleanName(null), '');
  assert.equal(Folders.cleanName(' / '), '-');
});

test('a draft\'s folder is its meta.folder, or none', function () {
  assert.equal(Folders.folderOf(doc('a', 'Clients')), 'Clients');
  assert.equal(Folders.folderOf(doc('a', '  Clients ')), 'Clients');
  assert.equal(Folders.folderOf(doc('a')), '');
  assert.equal(Folders.folderOf(doc('a', 42)), '');
  assert.equal(Folders.folderOf({ id: 'x' }), '');
  assert.equal(Folders.folderOf(null), '');
});

test('moving a draft sets or clears meta.folder and leaves the rest of meta alone', function () {
  var d = doc('a', undefined, { finished: true });
  Folders.moveTo(d, ' Poems ');
  assert.deepEqual(d.meta, { finished: true, folder: 'Poems' });
  Folders.moveTo(d, '');
  assert.deepEqual(d.meta, { finished: true });
  var bare = { id: 'b' };
  Folders.moveTo(bare, 'Poems');
  assert.deepEqual(bare.meta, { folder: 'Poems' });
});

test('the stored list is clean names, each once, in the author\'s order', function () {
  assert.deepEqual(Folders.stored(['Poems', ' Clients ', 'Poems', '', 7, null]), ['Poems', 'Clients', '7']);
  assert.deepEqual(Folders.stored('Poems'), []);
  assert.deepEqual(Folders.stored(undefined), []);
});

test('the folders shown are the stored ones in order, then any a draft uses, sorted', function () {
  var docs = [doc('a', 'Zebra'), doc('b', 'apples'), doc('c', 'Poems'), doc('d'), doc('e', 'Zebra')];
  assert.deepEqual(Folders.list(['Poems', 'Empty'], docs), ['Poems', 'Empty', 'apples', 'Zebra']);
  assert.deepEqual(Folders.list([], []), []);
});

test('adding a folder puts it at the end, once; a blank name adds nothing', function () {
  assert.deepEqual(Folders.add(['Poems'], ' Clients '), { folders: ['Poems', 'Clients'], name: 'Clients' });
  assert.deepEqual(Folders.add(['Poems'], 'Poems'), { folders: ['Poems'], name: 'Poems' });
  assert.deepEqual(Folders.add(['Poems'], '   '), { folders: ['Poems'], name: '' });
});

test('deleting a folder moves its drafts to the top level and never deletes a draft', function () {
  var docs = [doc('a', 'Poems'), doc('b', 'Clients'), doc('c', 'Poems', { deletedAt: 5 }), doc('d')];
  var out = Folders.remove(['Clients', 'Poems'], docs, 'Poems');
  assert.deepEqual(out.folders, ['Clients']);
  assert.deepEqual(out.moved, ['a', 'c']);
  assert.equal(docs.length, 4);
  assert.deepEqual(docs.map(Folders.folderOf), ['', 'Clients', '', '']);
  assert.equal(docs[2].meta.deletedAt, 5, 'a deleted draft stays deleted');
});

test('closing and opening a folder in the list', function () {
  assert.deepEqual(Folders.toggleClosed([], 'Poems'), ['Poems']);
  assert.deepEqual(Folders.toggleClosed(['Poems', 'Clients'], 'Poems'), ['Clients']);
  assert.deepEqual(Folders.toggleClosed('nonsense', 'Poems'), ['Poems']);
});

function row(id, folder) {
  return { id: id, doc: doc(id, folder) };
}

test('the list groups rows: unfiled at the top, then each folder in order, empty ones too', function () {
  var rows = [row('a', 'Poems'), row('b'), row('c', 'Clients'), row('d', 'Poems')];
  var out = Folders.group(rows, ['Clients', 'Poems', 'Empty'], { closed: ['Poems'], showEmpty: true });
  assert.deepEqual(out.loose.map(function (r) { return r.id; }), ['b']);
  assert.deepEqual(out.groups.map(function (g) { return [g.name, g.rows.map(function (r) { return r.id; }), g.open]; }), [
    ['Clients', ['c'], true],
    ['Poems', ['a', 'd'], false],
    ['Empty', [], true]
  ]);
});

test('empty folders are left out where asked (other lists), and while searching every folder with a match is open', function () {
  var rows = [row('a', 'Poems')];
  var quiet = Folders.group(rows, ['Poems', 'Empty'], { closed: ['Poems'], showEmpty: false });
  assert.deepEqual(quiet.groups.map(function (g) { return g.name; }), ['Poems']);
  var found = Folders.group(rows, ['Poems', 'Empty'], { closed: ['Poems'], showEmpty: true, searching: true });
  assert.deepEqual(found.groups.map(function (g) { return [g.name, g.open]; }), [['Poems', true]]);
  var bare = Folders.group([row('b')], [], undefined);
  assert.deepEqual(bare.groups, []);
  assert.deepEqual(bare.loose.map(function (r) { return r.id; }), ['b']);
});

test('a draft in a folder the list doesn\'t hold stays at the top level', function () {
  var out = Folders.group([row('a', 'Gone')], [], { showEmpty: true });
  assert.deepEqual(out.loose.map(function (r) { return r.id; }), ['a']);
});

test('the folder field survives a Source round trip', function () {
  assert.deepEqual(Folders.metaFields({ folder: 'Poems', other: 1 }), { folder: 'Poems' });
  assert.deepEqual(Folders.metaFields({ folder: '  ' }), {});
  assert.deepEqual(Folders.metaFields(undefined), {});
});

test('a folder\'s name in the backup zip is safe on every system', function () {
  assert.equal(Folders.zipDir('Clients'), 'Clients');
  assert.equal(Folders.zipDir('What? "Now": <yes>|*'), 'What- -Now-- -yes---');
  assert.equal(Folders.zipDir('..hidden'), 'hidden');
  assert.equal(Folders.zipDir('...'), 'folder');
  assert.equal(Folders.zipDir(''), '');
});

test('"Back up all drafts" puts each draft in its folder inside the zip', function () {
  var files = Drafts.backupFiles([
    { title: 'Harbour', content: 'a' },
    { title: 'Harbour', content: 'b', folder: 'Poems' },
    { title: 'Harbour', content: 'c', folder: 'Poems' },
    { title: 'Harbour', content: 'd' }
  ]);
  assert.deepEqual(files.map(function (f) { return f.name; }), ['harbour.md', 'Poems/harbour.md', 'Poems/harbour-2.md', 'harbour-2.md']);
});
