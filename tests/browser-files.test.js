'use strict';

// The files of a browser that can write them (stream #259, slice K5: EN-02; ADR 0078), over a small
// disk of handles: what is read before it is written, a changed file never written over, each refusal
// as a reason the page has words for, and one file known by its handle, not its name.
var test = require('node:test');
var assert = require('node:assert/strict');
var BrowserFiles = require('../src/browser-files.js');
var FileStatus = require('../src/file-status.js');
var disk = require('./helpers/disk-file.js');

var fileOf = disk.fileOf;
var named = disk.named;

/** The module over pickers that give `file`, or throw the error named. */
function over(file, error) {
  function answer() { return error ? Promise.reject(named(error)) : Promise.resolve(file.handle()); }
  return BrowserFiles.create({ open: function () { return answer().then(function (h) { return [h]; }); }, save: answer });
}

async function opened(file) {
  var files = over(file);
  files.keep('d1', await files.open());
  return files;
}

test('it is offered only where the browser has both pickers', function () {
  assert.equal(BrowserFiles.create({}).offered(), false);
  assert.equal(BrowserFiles.create({ open: function () {} }).offered(), false);
  assert.equal(over(fileOf('a.md', '')).offered(), true);
});

test('a file opened is held for its draft, and Save writes back to it', async function () {
  var file = fileOf('report.md', 'one');
  var files = over(file);
  var res = await files.open();
  assert.deepEqual([res.ok, res.canceled, res.filePath, res.content], [true, false, 'report.md', 'one']);
  assert.equal(files.holds('d1'), false);
  assert.deepEqual([files.nameOf('d1'), files.mark('d1', 'x')], ['', null], 'nothing is held for a draft of no file');
  files.keep('d1', res);
  assert.deepEqual([files.holds('d1'), files.nameOf('d1'), files.mark('d1')], [true, 'report.md', null]);
  assert.equal(files.mark('d1', 'abc'), 'abc');
  assert.deepEqual(await files.save('d1', 'two'), { ok: true, canceled: false, filePath: 'report.md' });
  assert.deepEqual([file.text, file.asked], ['two', ['readwrite']]);
  assert.equal((await files.save('d1', 'three')).changed, undefined, 'its own save is not a change');
  assert.equal((await files.read('d1')).content, 'three');
});

test('two saves at once: the second waits, and is not taken for a change', async function () {
  var file = fileOf('report.md', 'one');
  var files = await opened(file);
  var both = await Promise.all([files.save('d1', 'two'), files.save('d1', 'three')]);
  assert.deepEqual(both.map(function (r) { return Boolean(r.changed); }), [false, false]);
  assert.equal(file.text, 'three');
});

test('a file changed outside is not written over: it is said once, and the next Save writes', async function () {
  var file = fileOf('report.md', 'one');
  var files = await opened(file);
  file.text = 'uno'; // the same size, and the time not moved: its words are still read before a write
  assert.deepEqual(await files.save('d1', 'mine'), { ok: true, changed: true, filePath: 'report.md' });
  assert.deepEqual([file.text, file.writes], ['uno', 0]);
  assert.equal((await files.save('d1', 'mine')).canceled, false);
  assert.equal(file.text, 'mine');
});

test('on coming back a change is noticed once, and an untouched file is not read', async function () {
  var file = fileOf('report.md', 'one');
  var files = await opened(file);
  file.reads = 0;
  assert.equal(await files.changed('d1'), false);
  assert.equal(file.reads, 0);
  file.at += 1;
  assert.equal(await files.changed('d1'), false, 'touched, its words the same');
  file.outside('two');
  assert.equal(await files.changed('d1'), true);
  assert.equal(await files.changed('d1'), false);
  file.fail.getFile = 'NotFoundError';
  assert.equal(await files.changed('d1'), false, 'one that has gone is Save\'s to say');
  assert.equal(await files.changed('other'), false);
});

test('every refusal is a reason with words, and the file is as it was', async function () {
  var cases = [
    ['permission', 'denied', 'the browser wasn\'t given leave to write to it'],
    ['createWritable', 'NotAllowedError', 'the browser wasn\'t given leave to write to it'],
    ['getFile', 'NotFoundError', 'it is no longer there'],
    ['write', 'QuotaExceededError', 'the disk is full'],
    ['createWritable', 'NoModificationAllowedError', 'another program is using it'],
    ['write', 'SomethingElse', 'the system refused']
  ];
  for (var i = 0; i < cases.length; i += 1) {
    var file = fileOf('report.md', 'one');
    var files = await opened(file);
    file.fail[cases[i][0]] = cases[i][1];
    var res = await files.save('d1', 'two');
    assert.equal(res.ok, false);
    assert.equal(FileStatus.failureWords('save', res), 'Couldn\'t save report.md: ' + cases[i][2] + '. Your draft is still safe in Write_On.');
    assert.equal(file.text, 'one');
    assert.equal(file.aborted, cases[i][0] === 'write' ? 1 : 0);
  }
  var gone = fileOf('b.md', '');
  gone.fail.getFile = 'NotAllowedError';
  assert.equal(FileStatus.failureWords('open', await over(gone).open()), 'Couldn\'t open b.md: the browser wasn\'t given leave to read it.');
});

test('a browser with fewer parts still saves: no permission to ask for, no abort', async function () {
  var file = fileOf('a.md', 'one');
  var make = file.handle;
  file.handle = function () {
    var h = make();
    delete h.requestPermission;
    h.createWritable = function () { return Promise.resolve({ write: function () { return Promise.reject(null); } }); };
    return h;
  };
  var files = await opened(file);
  assert.deepEqual(await files.save('d1', 'two'), { ok: false, reason: '', filePath: 'a.md' });
});

test('Save as… keeps the draft in the file chosen; closed, nothing changes; where no picker shows, null', async function () {
  var file = fileOf('new.md', 'old words');
  var files = over(file);
  assert.deepEqual(await files.saveAs('d1', 'draft.md', 'mine'), { ok: true, canceled: false, filePath: 'new.md' });
  assert.deepEqual([file.text, files.nameOf('d1')], ['mine', 'new.md']);
  file.fail.write = 'QuotaExceededError';
  assert.equal((await files.saveAs('d2', 'draft.md', 'mine')).reason, 'ENOSPC');
  assert.equal(files.holds('d2'), false);
  assert.deepEqual(await over(file, 'AbortError').saveAs('d1', 'a.md', ''), { ok: true, canceled: true });
  assert.deepEqual(await over(file, 'AbortError').open(), { ok: true, canceled: true });
  assert.equal(await over(file, 'SecurityError').open(), null);
});

test('a file is known by its handle, not its name', async function () {
  var one = fileOf('report.md', 'one');
  var other = fileOf('report.md', 'other');
  var files = await opened(one);
  assert.deepEqual(await files.draftsIn(one.handle()), ['d1']);
  assert.deepEqual(await files.draftsIn(other.handle()), []);
});
