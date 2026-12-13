'use strict';

// Reading the page's LaTeX export as a zip (docs/adr/0006, amendment "PDF from LaTeX"; zip.js),
// in the compile worker, before anything is written. The tests named "security:" are the
// archive's attacks: zip-slip (absolute paths, "..", backslashes), symlinks, bombs, lies about
// sizes and checksums, encrypted entries, and too many or too large files.
var test = require('node:test');
var assert = require('node:assert/strict');
var readZip = require('../lib/zip.js').readZip;
var makeZip = require('./helpers/zip.js').makeZip;

var LIMITS = { files: 10, fileBytes: 1000, totalBytes: 2500 };

function refused(entries, reason, limits) {
  assert.throws(function () { readZip(makeZip(entries), limits || LIMITS); }, function (err) {
    assert.equal(err.code, 'bad_zip');
    assert.match(err.reason, reason);
    return true;
  });
}

test('stored and deflated entries come back by name; folders are left out', function () {
  var zip = makeZip([
    { name: 'draft.tex', data: '\\documentclass{article}' },
    { name: 'images/', data: '' },
    { name: 'images/a.png', data: 'x'.repeat(500), deflate: true }
  ]);
  assert.deepEqual(readZip(zip, LIMITS).map(function (e) { return [e.name, e.data.toString()]; }), [
    ['draft.tex', '\\documentclass{article}'],
    ['images/a.png', 'x'.repeat(500)]
  ]);
});

test('something that is not a zip, or a broken one, is refused', function () {
  assert.throws(function () { readZip(Buffer.from('%PDF-1.5 not a zip at all, nothing like one'), LIMITS); }, function (err) { return err.code === 'bad_zip' && /not a zip/.test(err.reason); });
  var zip = makeZip([{ name: 'a.tex', data: 'hello' }]);
  zip.writeUInt32LE(0, zip.length - 6);
  assert.throws(function () { readZip(zip, LIMITS); }, function (err) { return err.code === 'bad_zip' && /broken/.test(err.reason); });
  var cut = makeZip([{ name: 'a.tex', data: 'hello' }]);
  cut.writeUInt32LE(0xdeadbeef, 0);
  assert.throws(function () { readZip(cut, LIMITS); }, function (err) { return err.code === 'bad_zip' && /broken/.test(err.reason); });
});

['/etc/cron.d/x', '../escape.tex', 'images/../../escape.png', 'images\\..\\escape.png', 'C:/escape.tex', 'images/./a.png', ''].forEach(function (name) {
  test('security: zip-slip: an entry named ' + JSON.stringify(name) + ' is refused', function () {
    refused([{ name: name, data: 'x' }], /name/);
  });
});

test('security: a symlink is refused', function () {
  refused([{ name: 'images/a.png', data: '/etc/passwd', symlink: true }], /link/);
});

test('security: an encrypted entry is refused', function () {
  refused([{ name: 'a.tex', data: 'x', encrypted: true }], /encrypted/);
});

test('security: the same name twice is refused', function () {
  refused([{ name: 'a.tex', data: 'x' }, { name: 'a.tex', data: 'y' }], /twice/);
});

test('security: too many files, a file too large, or too much in all is refused before it is unpacked', function () {
  var many = [];
  for (var i = 0; i < 11; i += 1) many.push({ name: 'f' + i + '.png', data: 'x' });
  refused(many, /too many/);
  refused([{ name: 'a.png', data: 'x'.repeat(1001) }], /too large/);
  refused([{ name: 'a.png', data: 'x'.repeat(900) }, { name: 'b.png', data: 'x'.repeat(900) }, { name: 'c.png', data: 'x'.repeat(900) }], /too large/);
});

test('security: a bomb that says it is small is stopped at the file limit', function () {
  refused([{ name: 'a.png', data: 'x'.repeat(100000), deflate: true, size: 10 }], /too large|size/);
  refused([{ name: 'a.png', data: 'x'.repeat(500), deflate: true, size: 10 }], /size/);
});

test('security: a stored entry whose size or checksum lies is refused', function () {
  refused([{ name: 'a.png', data: 'x'.repeat(50), size: 40 }], /size/);
  refused([{ name: 'a.png', data: 'abc', crc: 1 }], /checksum/);
});

test('an entry compressed some other way, or corrupt deflate data, is refused', function () {
  var zip = makeZip([{ name: 'a.png', data: 'abc' }]);
  var central = zip.indexOf(Buffer.from([0x50, 0x4b, 0x01, 0x02]));
  zip.writeUInt16LE(12, central + 10);
  assert.throws(function () { readZip(zip, LIMITS); }, function (err) { return /compressed/.test(err.reason); });
  var bad = makeZip([{ name: 'a.png', data: 'abcdef', deflate: true }]);
  bad.fill(0xff, 30 + 5, 30 + 7);
  assert.throws(function () { readZip(bad, LIMITS); }, function (err) { return err.code === 'bad_zip'; });
});
